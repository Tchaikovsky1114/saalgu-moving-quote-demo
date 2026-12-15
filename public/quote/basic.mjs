import { phaseOf, phases } from './steps.mjs';
import { session } from './session.mjs';
import { question, choice, chip, completedQuestion, e, card, input, addCardAction } from './ui.mjs';
import * as D from '../domain.mjs';

function head(step) {
  const phase = phaseOf(step);
  return (
    '<div class="stephead flow-heading" data-flow-key="heading"><h1>' +
    (session.view === 'route-review' ? '이동 경로 확인' : phases[phase]) +
    '</h1><span class="step-count">' +
    String(phase + 1).padStart(2, '0') +
    ' / 04</span></div>'
  );
}
function basicQuestions(x) {
  const questions = [
    question(
      'q-size',
      `<div class="section-head"><h2>현재 집은 몇 평인가요?</h2></div><div class="choice-grid">` +
        `${D.sizeBands.map((s) => choice(s.label, s.sub, 'sizeBand', s.id, x.sizeBand === s.id, s.id === 'small_cargo' ? 'wide' : '')).join('')}</div>`,
    ),
  ];
  if (x.sizeBand && x.sizeBand !== 'small_cargo') {
    questions.unshift(
      question(
        'q-move',
        `<div class="section-head"><h2>어떤 이사를 원하시나요?</h2></div><div class="choice-grid">` +
          `${D.moveTypes.map((v) => choice(v.label, v.desc, 'moveType', v.id, x.moveType === v.id, v.id === 'storage' ? 'wide' : '')).join('')}</div>`,
      ),
    );
    if (x.moveType === 'storage')
      questions.unshift(
        question(
          'q-storage',
          `<h2>보관이사의 포장 방식</h2><div class="group"><div class="chips">${D.moveTypes
            .slice(0, 3)
            .map((v) => chip(v.label, 'storagePacking', v.id, x.storagePacking === v.id))
            .join('')}</div></div>`,
        ),
      );
    if (x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing'))
      questions.unshift(
        question(
          'q-packer',
          `<h2>주방·의류 포장 전담 인력이 필요한가요?</h2><div class="group"><div class="choice-grid">` +
            `${choice('전담 인력 포함', '주방 짐과 옷 포장', 'dedicatedPacker', true, x.dedicatedPacker === true)}` +
            `${choice('전담 인력 없이', '일반 포장 인력', 'dedicatedPacker', false, x.dedicatedPacker === false)}</div></div>`,
        ),
      );
  }
  return questions;
}
function basicFull(x) {
  return basicQuestions(x)
    .reverse()
    .map((q) => q.html)
    .join('');
}
function basicSummary(x) {
  return completedQuestion(
    '이사 조건',
    e(
      D.sizeLabel(x.sizeBand) +
        ' · ' +
        D.moveLabel(x.moveType) +
        (x.moveType === 'storage' ? ' · ' + D.moveLabel(x.storagePacking) : '') +
        (x.dedicatedPacker !== null ? ' · 전담 인력 ' + (x.dedicatedPacker ? '포함' : '미포함') : ''),
    ),
    0,
  );
}
function basic(x) {
  if (session.editor?.kind === 'section') return basicFull(x);
  // Only the next unanswered question is expanded; completed answers stay below it.
  const parts = basicQuestions(x);
  const need = !x.sizeBand
    ? 'q-size'
    : x.sizeBand === 'small_cargo'
      ? null
      : !x.moveType
        ? 'q-move'
        : x.moveType === 'storage' && !x.storagePacking
          ? 'q-storage'
          : (x.moveType === 'packing' || (x.moveType === 'storage' && x.storagePacking === 'packing')) &&
              x.dedicatedPacker === null
            ? 'q-packer'
            : null;
  let out = need ? parts.find((m) => m.key === need)?.html || '' : '';
  if (x.dedicatedPacker !== null && need !== 'q-packer')
    out += completedQuestion(
      '전담 인력',
      x.dedicatedPacker ? '포함' : '미포함',
      0,
      'data-edit-view="packer"',
    );
  if (x.moveType === 'storage' && x.storagePacking && need !== 'q-storage')
    out += completedQuestion(
      '보관 포장 방식',
      e(D.moveLabel(x.storagePacking)),
      0,
      'data-edit-view="storage-packing"',
    );
  if (x.moveType && need !== 'q-move')
    out += completedQuestion('이사 종류', e(D.moveLabel(x.moveType)), 0, 'data-edit-view="move"');
  if (x.sizeBand && need !== 'q-size')
    out += completedQuestion('현재 집', e(D.sizeLabel(x.sizeBand)), 0, 'data-edit-view="size"');
  return out;
}

function applicantCard(x) {
  return card(
    `<h2>신청자 정보</h2><dl class="fixed-applicant"><div><dt>이름</dt><dd>${e(x.applicant.name)}</dd></div>` +
      `<div><dt>휴대전화 번호</dt><dd>${e(x.applicant.phone)}</dd></div></dl><div class="divider"></div><h3>이사 당일 연락받을 분이 같나요?</h3>` +
      `<div class="group"><div class="choice-grid">${choice('신청자와 같아요', '', 'contactSame', true, x.contactSame === true)}` +
      `${choice('다른 분이에요', '', 'contactSame', false, x.contactSame === false)}</div></div>`,
    'question-card q-applicant',
  );
}
function siteContactCard(x) {
  return card(
    `<h2>이사 당일 연락처</h2><div class="group">${input('이름', 'siteContact.name', x.siteContact.name, '이름을 입력해 주세요', 'text', 'maxlength="50" autocomplete="off"')}` +
      `${input('휴대전화 번호', 'siteContact.phone', x.siteContact.phone, '010-0000-0000', 'tel', 'maxlength="13" autocomplete="off" inputmode="tel"')}</div>`,
    'question-card q-site',
  );
}
function contact(x) {
  return (x.contactSame === false ? siteContactCard(x) : '') + applicantCard(x);
}
function contactQuestion(x, v) {
  if (v === 'site') return addCardAction(siteContactCard(x), v, '연락처 적용');
  return applicantCard(x);
}
export {
  head,
  basicSummary,
  basic,
  contact,
  basicQuestions,
  siteContactCard,
  applicantCard,
  contactQuestion,
};
