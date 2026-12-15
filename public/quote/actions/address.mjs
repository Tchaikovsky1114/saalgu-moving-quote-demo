import { guideKey, dismissMethodTooltips, positionMethodTooltip, applyFloor } from '../address.mjs';
import { methodGuideState, session } from '../session.mjs';
import { dialog, di, main } from '../dom.mjs';
import * as D from '../../domain.mjs';
import { focusBinding } from '../focus.mjs';
export function createAddressActions({ refresh, openModal, updateTarget, refreshAddress }) {
  return {
    'helper-info'({ button }) {
      const key = guideKey(button.dataset.location) + ':helper';
      methodGuideState.set(key, methodGuideState.get(key) !== true);
      refresh();
    },
    'search-address'({ button, draft }) {
      const k = button.dataset.location;
      openModal({
        kind: 'address-search',
        parent: dialog.open ? session.editor : null,
        target: draft,
        location: k,
      });
    },
    'method-info'({ button, id }) {
      const k = button.dataset.location,
        key = guideKey(k),
        g = methodGuideState.get(key),
        wasOpen = g?.open && g.method === id;
      dismissMethodTooltips();
      if (wasOpen) return;
      const wrap = button.closest('.method-pair'),
        tip = wrap.querySelector('.method-tooltip');
      methodGuideState.set(key, { method: id, open: true, above: false });
      tip.classList.remove('above');
      tip.classList.add('is-open');
      tip.setAttribute('aria-hidden', 'false');
      wrap.classList.add('tooltip-open');
      button.classList.add('active');
      button.setAttribute('aria-expanded', 'true');
      button.setAttribute('aria-describedby', tip.id);
      positionMethodTooltip();
    },
    'infer-floor'({ button, draft }) {
      const k = button.dataset.location,
        f = D.inferFloor(draft[k].detail);
      if (f) {
        applyFloor(draft[k], f);
        updateTarget(draft);
        refreshAddress(k);
      }
    },
    'example-addresses'({ button, draft }) {
      const k = button.dataset.location || session.addressSide;
      draft[k].label =
        k === 'origin' ? '서울시청 · 서울 중구 세종대로 110' : '송파구청 · 서울 송파구 올림픽로 326';
      Object.assign(draft[k], {
        roadAddress: draft[k].label.split(' · ')[1],
        jibunAddress: '',
        buildingName: draft[k].label.split(' · ')[0],
        zonecode: '',
        buildingCode: '',
        addressSource: 'example',
      });
      if (!D.isTransport(draft)) {
        draft[k].floorKind = 'ground';
        draft[k].floor = '3';
        draft[k].floorHalf = null;
        draft[k].floorSource = 'example';
        draft[k].method = 'elevator';
      }
      updateTarget(draft);
      refresh();
      focusBinding(session.editor ? di : main, k + '.detail');
    },
  };
}
