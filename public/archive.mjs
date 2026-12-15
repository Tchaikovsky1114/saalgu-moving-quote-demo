const $ = (selector) => document.querySelector(selector);
const list = $('section'),
  login = $('#login'),
  access = $('#access'),
  notice = $('#notice'),
  more = $('#more'),
  search = $('#search'),
  review = $('#review'),
  count = $('#count');
const date = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
let secret = '',
  cursor,
  active,
  timer;
function node(tag, text, ...children) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  el.append(...children);
  return el;
}
const receiptKey = 'saalgu-receipt-access-v1';
const viewer = $('#photo-view'),
  full = $('#photo-full'),
  caption = $('#photo-title');
let ignoreReceipt = false;
function credentials() {
  if (secret) return { Authorization: 'Bearer ' + secret };
  if (!ignoreReceipt) {
    try {
      const key = localStorage.getItem(receiptKey);
      if (key) return { Authorization: 'Receipt ' + key };
    } catch {}
  }
  return {};
}
function closePhoto() {
  viewer.close();
  full.removeAttribute('src');
  full.alt = '';
  caption.textContent = '';
}
$('#photo-close').onclick = closePhoto;
viewer.oncancel = (event) => {
  event.preventDefault();
  closePhoto();
};
viewer.onclick = (event) => {
  if (event.target === viewer) closePhoto();
};

const releases = new Set();
function attachPhoto(details, target, item) {
  const label = item.name + ' ' + item.quantity + '개';
  const slot = node('div');
  target.append(slot);
  let request, blobUrl;
  function release() {
    request?.abort();
    if (blobUrl) {
      if (full.getAttribute('src') === blobUrl) closePhoto();
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
    }
    slot.replaceChildren();
    releases.delete(release);
  }
  details.addEventListener('toggle', async () => {
    release();
    if (!details.open || !details.isConnected) return;
    const controller = (request = new AbortController());
    releases.add(release);
    const status = node('p', '사진 불러오는 중');
    status.className = 'photo-status';
    slot.append(status);
    try {
      const response = await fetch(item.photoUrl, { cache: 'no-store', signal: controller.signal });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg')) throw Error();
      const blob = await response.blob();
      if (controller.signal.aborted || !details.open || !details.isConnected) return;
      blobUrl = URL.createObjectURL(blob);
      const image = node('img');
      image.alt = label;
      image.src = blobUrl;
      const button = node('button', null, image);
      button.type = 'button';
      button.className = 'archive-photo';
      button.setAttribute('aria-label', label + ' 사진 확대');
      button.onclick = () => {
        if (!blobUrl || !details.open) return;
        full.src = blobUrl;
        full.alt = label;
        caption.textContent = label;
        viewer.showModal();
      };
      slot.replaceChildren(button);
    } catch {
      if (!controller.signal.aborted) status.textContent = '사진을 불러오지 못했습니다.';
    }
  });
}

function receipt(entry) {
  const time = node('time', date.format(new Date(entry.savedAt)));
  time.dateTime = entry.savedAt;
  const ref = node('span', entry.id, time);
  ref.className = 'ref';
  const flag = node('span', entry.pending ? '확인 필요 ' + entry.pending + '건' : '추가 확인 없음');
  flag.className = entry.pending ? 'flag pending' : 'flag';
  const summary = node(
    'summary',
    null,
    ref,
    node(
      'strong',
      entry.move,
      node(
        'small',
        [entry.size, '짐 ' + entry.quantity + '개', entry.photoCount ? '사진 ' + entry.photoCount + '장' : '']
          .filter(Boolean)
          .join(' · '),
      ),
    ),
    flag,
    node('b', entry.amount.toLocaleString('ko-KR') + '원'),
  );
  const info = node('dl');
  const details = node('details', null, summary, info);
  function row(label, text, extra) {
    if (!text) return;
    const value = node('dd', text);
    if (extra) value.append(node('small', extra));
    info.append(node('dt', label), value);
    return value;
  }
  row('출발지', entry.origin);
  row('도착지', entry.destination);
  row(entry.delivery ? '출발 일시' : '이사 일시', entry.pickup);
  row('도착 일시', entry.delivery);
  if (typeof entry.contactSame === 'boolean') row('당일 연락', entry.contactSame ? '신청자' : '별도 연락처');
  for (const item of entry.items ?? []) {
    const value = row(
      item.group || '이삿짐',
      [item.name + ' ' + item.quantity + '개', ...(item.actions ?? [])].join(' · '),
      item.review?.join(' · '),
    );
    if (item.photoUrl) attachPhoto(details, value, item);
  }
  row('잔짐 박스', entry.boxes + '개');
  row('예시 견적', entry.amount.toLocaleString('ko-KR') + '원');
  return details;
}
function message(text) {
  notice.textContent = text;
  notice.hidden = !text;
}
function clear() {
  clearTimeout(timer);
  closePhoto();
  for (const release of releases) release();
  active?.abort();
  cursor = null;
  list.replaceChildren();
  more.hidden = true;
  count.replaceChildren();
  message('');
}
function setLogin(open) {
  login.hidden = !open;
  login.reset();
  $('#error').textContent = '';
  access.setAttribute('aria-expanded', String(open));
  access.textContent = open ? '닫기' : secret ? '관리자 종료' : '관리자 조회';
  if (open) $('#token').focus();
}
async function load(append = false) {
  if (!append) clear();
  const request = (active = new AbortController());
  more.disabled = true;
  const url = new URL('/api/archive', location.origin);
  const term = search.value.trim().toUpperCase();
  if (term) url.searchParams.set('search', term);
  if (review.checked) url.searchParams.set('review', '1');
  if (cursor) url.searchParams.set('before', cursor);
  message('접수 내역을 불러오는 중입니다.');
  try {
    const response = await fetch(url, { cache: 'no-store', signal: request.signal, headers: credentials() });
    if (request.signal.aborted) return;
    if (!secret && [401, 403].includes(response.status) && !ignoreReceipt) {
      ignoreReceipt = true;
      return load();
    }
    if (response.status === 401 && secret) {
      secret = '';
      setLogin(true);
      $('#error').textContent = '관리자 키를 확인해 주세요.';
      return load();
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    if (request.signal.aborted) return;
    count.replaceChildren(
      term || review.checked ? '결과 ' : '전체 ',
      node('b', data.total.toLocaleString('ko-KR') + '건'),
    );
    list.append(...data.entries.map(receipt));
    if (!append && term.length === 4 && term === initialSearch && data.total === 1)
      list.querySelector('details').open = true;
    cursor = data.next;
    more.hidden = !cursor;
    more.textContent = '더 보기';
    message(
      list.childElementCount
        ? ''
        : term || review.checked
          ? '조건에 맞는 견적이 없습니다.'
          : '아직 접수한 견적이 없습니다.',
    );
  } catch {
    if (request.signal.aborted) return;
    message('접수 내역을 불러오지 못했습니다.');
    more.hidden = false;
    more.textContent = '다시 시도';
  } finally {
    if (active === request) more.disabled = false;
  }
}
login.onsubmit = (event) => {
  event.preventDefault();
  secret = $('#token').value.trim();
  setLogin(false);
  load();
};
access.onclick = () => {
  if (secret) {
    secret = '';
    setLogin(false);
    load();
  } else setLogin(login.hidden);
};
search.oninput = () => {
  clear();
  timer = setTimeout(() => load(), 220);
};
search.onkeydown = (event) => {
  if (event.key === 'Enter') load();
};
review.onchange = () => load();
$('#refresh').onclick = () => load();
more.onclick = () => load(!!cursor);
window.addEventListener('storage', (event) => {
  if (!secret && (event.key === receiptKey || event.key === null)) {
    ignoreReceipt = false;
    load();
  }
});
window.addEventListener('pagehide', () => {
  clear();
  secret = '';
  setLogin(false);
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) load();
});
const initialSearch = new URLSearchParams(location.search).get('search')?.toUpperCase();
if (/^[a-f0-9]{4}$/i.test(initialSearch || '')) search.value = initialSearch;
load();
