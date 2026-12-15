const identifier = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const prefix = 'data:image/jpeg;base64,';
function invalid() {
  throw Object.assign(new Error('첨부한 사진을 확인해 주세요. 사진을 다시 선택한 뒤 접수할 수 있습니다.'), {
    status: 400,
  });
}
// The client re-encodes photos via canvas. Reject metadata-bearing files and
// oversized frames rather than retaining originals or location tags.
function jpeg(encoded) {
  if (typeof encoded !== 'string' || !encoded.startsWith(prefix) || encoded.length > 280000 + prefix.length)
    invalid();
  let raw;
  try {
    raw = atob(encoded.slice(prefix.length));
  } catch {
    invalid();
  }
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  if (
    bytes.length < 10 ||
    bytes.length > 210000 ||
    bytes[0] !== 255 ||
    bytes[1] !== 216 ||
    bytes.at(-2) !== 255 ||
    bytes.at(-1) !== 217
  )
    invalid();
  const u16 = (i) => bytes[i] * 256 + bytes[i + 1];
  let frame = false;
  for (let i = 2; i + 4 < bytes.length;) {
    if (bytes[i++] !== 255) invalid();
    const marker = bytes[i++],
      len = u16(i);
    if (len < 2 || i + len > bytes.length || marker === 225 || marker === 237) invalid();
    if (marker === 192 || marker === 194) {
      if (len < 8 || !u16(i + 3) || !u16(i + 5) || Math.max(u16(i + 3), u16(i + 5)) > 1280) invalid();
      frame = true;
    }
    if (marker === 218 && frame) return bytes;
    i += len;
  }
  invalid();
}
export function takePhotos(payload, access) {
  const photos = payload.photos === undefined ? [] : payload.photos;
  delete payload.photos;
  const ids = new Set();
  for (const item of payload.items) {
    if (item.photoId == null) continue;
    if (typeof item.photoId !== 'string' || !identifier.test(item.photoId)) invalid();
    ids.add(item.photoId);
  }
  if (
    !Array.isArray(photos) ||
    photos.length > 10 ||
    photos.length !== ids.size ||
    (!access && photos.length)
  )
    invalid();
  return photos.map((photo) => {
    if (!photo || !ids.delete(photo.id)) invalid();
    return { id: photo.id, bytes: jpeg(photo.data) };
  });
}
export function photoInsert(db, applicationId, photo) {
  // A concurrent identical retry may have won the application's unique key.
  return db
    .prepare(
      'INSERT INTO application_photos(application_id,photo_id,jpeg) SELECT id,?,? FROM applications WHERE id=?',
    )
    .bind(photo.id, photo.bytes, applicationId);
}
