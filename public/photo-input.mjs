// Draft records keep only opaque IDs. Images never enter localStorage or history.
const maxBytes = 210000;
const keyName = 'saalgu-receipt-access-v1';
const accessError = '사진 보관함을 사용하려면 브라우저 저장 공간을 허용해 주세요.';
const missing = '사진을 불러올 수 없어요. 해당 짐에서 사진을 다시 선택하거나 삭제해 주세요.';
const hex = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) => v.toString(16).padStart(2, '0')).join('');
const references = (items) => [...new Set(items.map((i) => i.photoId).filter(Boolean))];

function accessKey(required = true) {
  try {
    let key = localStorage.getItem(keyName);
    if (!/^[a-f0-9]{64}$/.test(key || '')) {
      key = hex();
      localStorage.setItem(keyName, key);
      key = localStorage.getItem(keyName);
    }
    if (/^[a-f0-9]{64}$/.test(key)) return key;
  } catch {}
  if (required) throw Error(accessError);
  return null;
}

let database;
function open() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open('saalgu-draft-photos', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('photos', { keyPath: 'id' });
      req.onerror = () => reject(Error(accessError));
      req.onsuccess = () => resolve(req.result);
    }).catch((err) => {
      database = null;
      throw err;
    });
  return database;
}
async function transaction(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', mode);
    const request = work(tx.objectStore('photos'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(Error(accessError));
  });
}

export function cleanupPhotos(items, finished = false) {
  const ids = new Set(references(items));
  const cutoff = Date.now() - 86400000;
  return transaction('readwrite', (store) => {
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (ids.has(cursor.key) ? finished : cursor.value.time < cutoff) cursor.delete();
      cursor.continue();
    };
  }).catch(() => {});
}

async function compress(file) {
  if (!file || file.size === 0 || file.size > 40 * 1024 * 1024)
    throw Error('40MB 이하의 사진을 선택해 주세요.');
  if (file.type && (!file.type.startsWith('image/') || file.type.includes('svg')))
    throw Error('사진 파일을 선택해 주세요.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(Error('사진을 읽지 못했어요. 다른 사진을 선택해 주세요.'));
      image.src = url;
    });
    const ctx = canvas.getContext('2d', { alpha: false });
    for (const limit of [1280, 960, 720, 480]) {
      const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.65]) {
        const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (jpeg?.type === 'image/jpeg' && jpeg.size <= maxBytes) return jpeg;
      }
    }
    throw Error('사진 크기를 줄이지 못했어요. 다른 사진을 선택해 주세요.');
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

// Some WebKit canvas encoders add EXIF even to a fresh canvas.
// Remove APP1/APP13 segments before storage. Keep color profiles and scan data.
function stripMetadata(buffer) {
  const bytes = new Uint8Array(buffer);
  let read = 2,
    write = 2;
  while (read + 4 <= bytes.length && bytes[read] === 255) {
    const marker = bytes[read + 1];
    if (marker === 218) break;
    const length = 2 + bytes[read + 2] * 256 + bytes[read + 3];
    if (length < 4 || read + length > bytes.length) throw Error('다른 사진을 선택해 주세요.');
    if (marker !== 225 && marker !== 237) {
      bytes.copyWithin(write, read, read + length);
      write += length;
    }
    read += length;
  }
  if (read === write) return buffer;
  bytes.copyWithin(write, read);
  return buffer.slice(0, write + bytes.length - read);
}

export async function savePhoto(file, items, editId) {
  if (references(items.filter((i) => i.id !== editId)).length >= 10)
    throw Error('신청 한 건에 사진을 10장까지 첨부할 수 있어요.');
  accessKey();
  // WebKit private contexts may reject Blob values in IndexedDB.
  const bytes = stripMetadata(await (await compress(file)).arrayBuffer());
  const id = crypto.randomUUID();
  try {
    await transaction('readwrite', (store) => store.add({ id, bytes, time: Date.now() }));
  } catch {
    throw Error('사진을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
  }
  return id;
}

async function readPhoto(id) {
  const record = await transaction('readonly', (store) => store.get(id)).catch(() => null);
  if (!record) throw Error(missing);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error(missing));
    reader.readAsDataURL(record.blob || new Blob([record.bytes], { type: 'image/jpeg' }));
  });
}

export async function prepareSubmission(payload, headers) {
  const ids = references(payload.items);
  const key = accessKey(ids.length > 0);
  if (key) headers.Authorization = 'Receipt ' + key;
  if (!ids.length) return;
  payload.photos = await Promise.all(ids.map(async (id) => ({ id, data: await readPhoto(id) })));
}

export function photoThumbnail(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return '';
  return '<img class="item-photo" alt="첨부 사진" data-draft-photo="' + id + '">';
}
export function showPhotos(root) {
  for (const img of root.querySelectorAll('img[data-draft-photo]:not([src])')) {
    const id = img.dataset.draftPhoto;
    readPhoto(id)
      .then((data) => {
        if (img.isConnected && img.dataset.draftPhoto === id) img.src = data;
      })
      .catch(() => {
        if (!img.isConnected || img.dataset.draftPhoto !== id) return;
        const error = img.closest('.item-photo-field')?.querySelector('#photo-error');
        if (error) error.textContent = missing;
      });
  }
}

const camera = '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>';
const album =
  '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 17 5-5 4 4 5-6 4 5"/>';
export function photoField({ row, photoBusy }) {
  const pick = (kind, title, icon) =>
    `<label class="photo-picker"><input type="file" id="photo-${kind}" accept="image/*" ${kind === 'camera' ? 'capture="environment"' : ''} ${photoBusy ? 'disabled' : ''} aria-label="${title}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">${icon}</svg>${title}</label>`;
  return `<div class="item-photo-field"><span class="field-title">사진 (선택)</span><p class="photo-notice">첨부한 사진은 보관함에서 누구나 볼 수 있어요.</p>
 ${row.photoId ? `<div id="photo-preview">${photoThumbnail(row.photoId)}<button type="button" id="photo-remove" ${photoBusy ? 'disabled' : ''}>삭제</button></div>` : ''}
 <div class="photo-pickers">${pick('camera', '카메라로 촬영', camera)}${pick('library', '사진에서 선택', album)}</div>
 <div id="photo-error" role="status">${photoBusy ? '사진을 준비하고 있어요.' : ''}</div></div>`;
}
