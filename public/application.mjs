import * as D from './domain.mjs';
import { reconcileInventory } from './inventory-state.mjs';
import { prepareSubmission } from './photo-input.mjs';

const STORAGE = 'saalgu-demo-draft-v1';
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// A separate tab may have saved another draft, even at the same revision.
let lastSaved = null;
let restoredSnapshot = null;

// Loading the catalog can delay the first render while another tab edits the draft.
export function canPersistInitialView() {
  try {
    return localStorage.getItem(STORAGE) === restoredSnapshot;
  } catch {
    return false;
  }
}

export function saveDraft(draft) {
  const serialized = JSON.stringify(draft);
  localStorage.setItem(STORAGE, serialized);
  lastSaved = serialized;
}

export function clearSubmittedDraft() {
  try {
    if (lastSaved === null || localStorage.getItem(STORAGE) !== lastSaved) return false;
    localStorage.removeItem(STORAGE);
    lastSaved = null;
    return true;
  } catch {
    // A storage failure must not turn an accepted submission into a failed one.
    return false;
  }
}

export function restoreDraft() {
  let saved;
  try {
    restoredSnapshot = localStorage.getItem(STORAGE);
    saved = JSON.parse(restoredSnapshot);
  } catch {
    return D.blank();
  }
  const draft = D.blank();
  if (!record(saved) || typeof saved.id !== 'string' || !saved.id || saved.status === 'submitted')
    return draft;
  if (!Array.isArray(saved.items) || !saved.items.every(record)) return draft;
  // Older drafts predate contact and absence confirmations. Migrate them before
  // applying current defaults so missing answers remain unanswered.
  const restored = { ...draft, ...saved, status: 'draft' };
  for (const k of [
    'origin',
    'destination',
    'schedule',
    'categoryAnswers',
    'omissions',
    'siteContact',
    'quote',
  ]) {
    restored[k] = { ...draft[k], ...(record(saved[k]) ? saved[k] : {}) };
  }
  for (const k of ['origin', 'destination']) {
    const helpers = saved[k]?.helpers;
    restored[k].helpers = { ...draft[k].helpers, ...(record(helpers) ? helpers : {}) };
  }
  if (!Number.isInteger(restored.revision) || restored.revision < 0) restored.revision = 0;
  restored.uiAbsenceVersion = saved.uiAbsenceVersion;
  restored.uiContactVersion = saved.uiContactVersion;
  D.migrateCatalogRows(restored);
  D.upgradeAbsenceDraft(restored);
  D.upgradeContactDraft(restored);
  return reconcileInventory(restored);
}

export async function sendApplication(draft) {
  const payload = D.clone(draft);
  for (const key of Object.keys(payload)) if (/^ui[A-Z]/.test(key)) delete payload[key];
  for (const side of ['origin', 'destination']) delete payload[side].floorSource;
  D.enrich(payload);
  payload.status = 'submitted';
  const headers = {
    'Content-Type': 'application/json',
    'Idempotency-Key': payload.id + '-' + payload.revision,
  };
  await prepareSubmission(payload, headers);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch('/api/applications', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw Error(result?.errors?.join(' · ') || result?.error || '저장에 실패했어요.');
    if (!result?.id || !result.savedAt) throw Error('접수 결과를 확인할 수 없어요.');
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw Error('응답이 늦어 접수 결과를 확인하지 못했어요.');
    if (error instanceof TypeError) throw Error('네트워크 연결을 확인해 주세요.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
