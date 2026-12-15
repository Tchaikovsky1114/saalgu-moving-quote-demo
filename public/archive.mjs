const select = (s) => document.querySelector(s);
const list = select('section'),
  form = select('form'),
  more = select('#more'),
  notice = select('#notice'),
  access = select('#access');
const when = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'medium',
  timeStyle: 'short',
});
let cursor, secret, active;
function node(tag, value, ...children) {
  const element = document.createElement(tag);
  if (value != null) element.textContent = value;
  element.append(...children);
  return element;
}
function receipt(entry) {
  const toggle = node('span', '상세');
  const summary = node(
    'summary',
    null,
    node('div', null, node('strong', entry.move), node('time', when.format(new Date(entry.savedAt)))),
    node('div', null, node('small', entry.id), toggle),
  );
  const details = node('details', null, summary);
  details.ontoggle = () => (toggle.textContent = details.open ? '접기' : '상세');
  const info = node('dl');
  function row(label, text, extra) {
    const value = node('dd', text);
    if (extra) value.append(node('small', extra));
    info.append(node('dt', label), value);
  }
  row('이사 조건', entry.size);
  row('출발지', entry.origin);
  row('도착지', entry.destination);
  row(entry.delivery ? '출발 일시' : '이사 일시', entry.pickup);
  if (entry.delivery) row('도착 일시', entry.delivery);
  row('당일 연락', entry.contactSame ? '신청자' : '별도 연락처');
  for (const item of entry.items)
    row(
      item.group,
      [item.name + ' ' + item.quantity + '개', ...item.actions].join(' · '),
      item.review.join(' · '),
    );
  row('잔짐 박스', entry.boxes + '개');
  row('예시 견적', entry.amount.toLocaleString('ko-KR') + '원');
  details.append(info);
  return details;
}
async function load() {
  active?.abort();
  const request = (active = new AbortController());
  more.disabled = true;
  notice.textContent = '내역을 불러오는 중입니다.';
  try {
    const url = new URL('/api/archive', location.origin);
    if (cursor) url.searchParams.set('before', cursor);
    const response = await fetch(url, {
      cache: 'no-store',
      signal: request.signal,
      headers: secret ? { Authorization: 'Bearer ' + secret } : {},
    });
    if (request.signal.aborted) return;
    if (response.status === 401) {
      reset();
      notice.textContent = '관리자 키를 확인해 주세요.';
      return;
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    if (request.signal.aborted) return;
    list.append(...data.entries.map(receipt));
    cursor = data.next;
    more.hidden = !cursor;
    more.textContent = '더 보기';
    notice.textContent = list.childElementCount ? '' : '아직 접수한 견적이 없습니다.';
    if (secret) form.hidden = true;
  } catch {
    if (request.signal.aborted) return;
    notice.textContent = '내역을 불러오지 못했습니다.';
    more.hidden = false;
    more.textContent = '다시 시도';
  } finally {
    if (active === request) more.disabled = false;
  }
}
function reset() {
  active?.abort();
  cursor = null;
  secret = '';
  list.replaceChildren();
  form.reset();
  more.hidden = true;
  notice.textContent = '';
  const admin = location.hash === '#admin';
  form.hidden = !admin;
  select('#scope').textContent = admin
    ? '최근 14일 동안 접수된 전체 내역입니다.'
    : '이 브라우저에서 접수한 최근 14일 내역입니다.';
  access.href = admin ? '#mine' : '#admin';
  access.textContent = admin ? '내 보관함으로 돌아가기' : '관리자 조회';
  if (!admin) load();
}
form.onsubmit = (event) => {
  event.preventDefault();
  const value = select('#token').value.trim();
  if (!value) return;
  reset();
  secret = value;
  load();
};
more.onclick = load;
window.addEventListener('hashchange', reset);
window.addEventListener('pagehide', () => {
  active?.abort();
  secret = '';
  list.replaceChildren();
  form.reset();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) reset();
});
reset();
access.onclick = (event) => {
  event.preventDefault();
  history.replaceState(null, '', access.href);
  reset();
};
