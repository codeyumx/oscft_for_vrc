// @ts-check
// Live: eye gaze / openness, mouth and all expression weights, fed by `frame` events (~20 Hz) while this page is open.

import { api } from '../api.js';
import { h, toast, errMsg } from '../dom.js';
import { t } from '../i18n.js';
import { clamp, createFaceGraphic, mouthPose } from '../face.js';
import { expressionNames, lastFrame, onFrame, state } from '../store.js';

/** @typedef {import('../types.js').EyeFrame} EyeFrame */
/** @typedef {import('../types.js').FrameView} FrameView */

const GROUPS = ['Eye', 'Brow', 'Nose', 'Cheek', 'Jaw', 'Mouth', 'Lip', 'Tongue'];
/** A weight at or below this counts as "inactive" for the filter. */
const ACTIVE_THRESHOLD = 0.01;
/** With the filter on, a shape stays shown this long after its last active frame, then fades out. */
const HOLD_MS = 5000;
/** Must match the `.shape-row` opacity transition in styles.css. */
const FADE_MS = 800;

/** @param {number} v */
const pct = (v) => `${Math.round(v * 100)}%`;

/** @typedef {import('../types.js').PartData} PartData */

/** Badge for a part whose values are not module data; `live` parts get none. */
const PART_BADGES = /** @type {Record<PartData, { label: string, cls: string, title: string } | null>} */ ({
  live: null,
  noData: { label: t('No data received'), cls: 'warn', title: t('A module provides this part, but its values have not changed in the last few seconds: nothing was sent, or the headset is not tracking it (for example mouth tracking is turned off).') },
  notProvided: { label: t('Not provided by module'), cls: '', title: t('No running module sends this part. The values are placeholders, not measurements.') },
});

/** @param {HTMLElement} badge @param {PartData} part */
function setPartBadge(badge, part) {
  const info = PART_BADGES[part];
  badge.hidden = !info;
  if (!info) return;
  badge.className = `badge ${info.cls}`;
  badge.textContent = info.label;
  badge.title = info.title;
}

const DASH = '\u2013';

/** The numbers behind the face preview, grouped by part, each marked when it is not module data. */
function createReadout() {
  const dd = () => h('dd', { class: 'mono' });
  const eye = () => ({ gaze: dd(), open: dd(), pupil: dd(), badge: h('span', { hidden: true }) });
  const left = eye();
  const right = eye();
  const m = { open: dd(), smile: dd(), pucker: dd(), tongue: dd(), badge: h('span', { hidden: true }) };
  const head = { rot: dd(), badge: h('span', { hidden: true }) };
  /** @param {string} title @param {HTMLElement} badge @param {[string, HTMLElement][]} rows */
  const group = (title, badge, rows) => {
    const dl = h('dl', { class: 'kv' });
    for (const [label, el] of rows) dl.append(h('dt', null, label), el);
    return h('div', { class: 'readout-group' }, h('h3', null, title, badge), dl);
  };
  /** @param {typeof left} e */
  const eyeRows = (e) => /** @type {[string, HTMLElement][]} */ ([[t('Gaze'), e.gaze], [t('Openness'), e.open], [t('Pupil'), e.pupil]]);
  const el = h(
    'section',
    { class: 'card preview readout', 'aria-label': t('Values') },
    h('h2', null, t('Values')),
    h(
      'div',
      { class: 'readout-grid' },
      group(t('Left eye'), left.badge, eyeRows(left)),
      group(t('Right eye'), right.badge, eyeRows(right)),
      group(t('Mouth'), m.badge, [[t('Open'), m.open], [t('Smile'), m.smile], [t('Pucker'), m.pucker], [t('Tongue out'), m.tongue]]),
      group(t('Head'), head.badge, [[t('Rotation'), head.rot]]),
    ),
  );
  /** @param {typeof left} e @param {EyeFrame} f @param {PartData} part */
  const setEye = (e, f, part) => {
    setPartBadge(e.badge, part);
    const live = part === 'live';
    e.gaze.textContent = live ? `x ${f.gazeX.toFixed(2)}, y ${f.gazeY.toFixed(2)}` : DASH;
    e.open.textContent = live ? pct(clamp(f.openness, 0, 1)) : DASH;
    e.pupil.textContent = live && f.pupilDiameterMm > 0 ? `${f.pupilDiameterMm.toFixed(1)} mm` : DASH;
  };
  return {
    el,
    /** @param {FrameView} f */
    update(f) {
      setEye(left, f.left, f.data.eye);
      setEye(right, f.right, f.data.eye);
      setPartBadge(m.badge, f.data.expression);
      if (f.data.expression === 'live') {
        const p = mouthPose(f.shapes);
        m.open.textContent = pct(p.open);
        m.smile.textContent = `L ${p.smileLeft.toFixed(2)}, R ${p.smileRight.toFixed(2)}`;
        m.pucker.textContent = pct(Math.max(p.pucker, p.funnel));
        m.tongue.textContent = pct(p.tongue);
      } else {
        for (const v of [m.open, m.smile, m.pucker, m.tongue]) v.textContent = DASH;
      }
      setPartBadge(head.badge, f.data.head);
      head.rot.textContent =
        f.data.head === 'live'
          ? t('yaw {yaw}, pitch {pitch}, roll {roll}', { yaw: f.head.yaw.toFixed(2), pitch: f.head.pitch.toFixed(2), roll: f.head.roll.toFixed(2) })
          : DASH;
    },
  };
}

/** @param {string} name */
function groupOf(name) {
  return GROUPS.find((g) => name.startsWith(g)) ?? 'Other';
}

/**
 * @param {HTMLElement} root
 * @returns {import('../main.js').PageHandle}
 */
export function mountLive(root) {
  const face = createFaceGraphic(t('Face preview'));
  const readout = createReadout();
  const status = h('div', { class: 'banner info', role: 'status' });
  const onlyActive = h('input', { type: 'checkbox', id: 'only-active' });
  const filter = h('label', { class: 'switch', for: 'only-active' }, onlyActive, h('span', { class: 'track', 'aria-hidden': 'true' }), h('span', null, t('Only active shapes')));
  const sourceSelect = h('select', { id: 'live-source', 'aria-label': t('Frame source') }, h('option', { value: 'output' }, t('Output')), h('option', { value: 'raw' }, t('Raw')));
  const shapesHost = h('div', { class: 'section' });
  const shapesBadge = h('span', { hidden: true });

  /** @type {{ row: HTMLElement, fill: HTMLElement, bar: HTMLElement, val: HTMLElement, lastActive: number }[]} */
  let rows = [];
  let builtFor = 0;

  function buildShapes() {
    builtFor = expressionNames.length;
    rows = [];
    /** @type {Map<string, HTMLElement>} */
    const groups = new Map();
    expressionNames.forEach((name, index) => {
      const g = groupOf(name);
      let grid = groups.get(g);
      if (!grid) {
        grid = h('div', { class: 'shape-grid' });
        groups.set(g, grid);
      }
      const fill = h('i');
      const bar = h('div', { class: 'bar', role: 'presentation' }, fill);
      const val = h('span', { class: 'val' }, '0.00');
      const row = h('div', { class: 'shape-row inactive', 'data-index': index }, h('span', { class: 'name', title: name }, name), bar, val);
      grid.append(row);
      rows[index] = { row, fill, bar, val, lastActive: -Infinity };
    });
    const order = [...GROUPS, 'Other'].filter((g) => groups.has(g));
    shapesHost.replaceChildren(
      ...order.map((g) => h('div', { class: 'shape-group' }, h('h3', null, t(g)), /** @type {HTMLElement} */ (groups.get(g)))),
    );
  }

  /** @param {FrameView} f */
  function render(f) {
    face.update(f);
    readout.update(f);
    setPartBadge(shapesBadge, f.data.expression);
    const hideInactive = onlyActive.checked;
    const now = performance.now();
    const n = Math.min(rows.length, f.shapes.length);
    for (let i = 0; i < n; i++) {
      const w = f.shapes[i];
      const r = rows[i];
      if (!r) continue;
      const active = Math.abs(w) > ACTIVE_THRESHOLD;
      if (active) r.lastActive = now;
      r.fill.style.setProperty('--v', String(clamp(Math.abs(w), 0, 1)));
      r.bar.classList.toggle('neg', w < 0);
      r.val.textContent = w.toFixed(2);
      r.row.classList.toggle('inactive', !active);
      const idle = now - r.lastActive;
      r.row.classList.toggle('fading', hideInactive && idle >= HOLD_MS);
      r.row.hidden = hideInactive && idle >= HOLD_MS + FADE_MS;
    }
  }

  function updateStatus() {
    const modules = state.snapshot?.modules ?? [];
    const eye = modules.find((m) => m.claims.eye);
    const face = modules.find((m) => m.claims.expression);
    if (state.phase !== 'running') {
      status.textContent = t('The engine is not running, so there is no tracking data.');
    } else if (!eye && !face) {
      status.textContent = t('No module is providing tracking data yet. Enable a module on the Modules page.');
    } else {
      status.textContent = t('Eye tracking: {eye}. Face tracking: {face}.', { eye: eye ? eye.name : t('no module'), face: face ? face.name : t('no module') });
    }
  }

  sourceSelect.addEventListener('change', () => {
    const raw = sourceSelect.value === 'raw';
    api
      .setLiveRaw(raw)
      .then(() => (raw ? api.latestRawFrame() : api.latestFrame()))
      .then(render)
      .catch((e) => toast(errMsg(e), 'error'));
  });

  onlyActive.addEventListener('change', () => {
    if (lastFrame) render(lastFrame);
  });

  root.append(
    h(
      'div',
      { class: 'page' },
      h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('Live')), h('p', { class: 'sub' }, t('Output is what OSCFT sends to VRChat; Raw is the merged module data before the Tracking adjustments.'))), h('label', { class: 'live-source' }, h('span', { class: 'muted small' }, t('Show') + ' '), sourceSelect)),
      status,
      h('div', { class: 'previews' }, h('section', { class: 'card preview face-card', 'aria-label': t('Face preview') }, h('h2', null, t('Face')), /** @type {any} */ (face.el)), readout.el),
      h('section', { class: 'section', 'aria-labelledby': 'shapes-h' }, h('div', { class: 'card-head' }, h('h2', { id: 'shapes-h' }, t('Expressions'), shapesBadge), filter), shapesHost),
    ),
  );

  // Frames are pushed by the backend only while the page is open and the window visible.
  const stop = onFrame(render);
  api.setLiveRaw(false).catch(() => {});
  api.setLive(true).catch((e) => toast(errMsg(e), 'error'));
  api
    .latestFrame()
    .then((f) => {
      if (expressionNames.length !== builtFor) buildShapes();
      render(f);
    })
    .catch(() => {});

  return {
    update() {
      if (expressionNames.length !== builtFor) buildShapes();
      updateStatus();
      if (lastFrame) render(lastFrame);
    },
    destroy() {
      stop();
      api.setLive(false).catch(() => {});
      // The sidebar preview keeps receiving frames; it shows the output, not the Raw view chosen here.
      api.setLiveRaw(false).catch(() => {});
    },
  };
}
