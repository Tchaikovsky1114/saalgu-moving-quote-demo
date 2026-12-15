import { restoreDraft } from '../application.mjs';

const draft = restoreDraft();
const session = {
  draft,
  category: 'large_appliance',
  editor: null,
  errors: [],
  busy: false,
  receipt: null,
  addressSide: draft.currentStep === 1 && draft.uiAddressSide === 'destination' ? 'destination' : 'origin',
  editLocation: 'origin',
  view: '',
  historyIndex: 0,
  modalPopPending: false,
  modalAnimation: null,
};

const methodGuideState = new Map();
const active = () => (session.editor?.kind === 'section' ? session.editor.buffer : session.draft);
export { session, active, methodGuideState };
