// @ts-check
// Live: eye gaze / openness, mouth and all expression weights, fed by `frame` events (~20 Hz) while this page is open.

import { api } from '../api.js';
import { h, toast, errMsg } from '../dom.js';
import { clamp, createEyeGraphic, createMouthGraphic, mouthPose } from '../face.js';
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

/**
 * A preview card: title, graphic and its readout side by side.
 * @param {string} title
 * @param {SVGElement} graphic
 * @param {[string, HTMLElement][]} rows
 * @param {string} [extraClass]
 */
function previewCard(title, graphic, rows, extraClass = '') {
  const readout = h('dl', { class: 'kv' });
  for (const [label, dd] of rows) readout.append(h('dt', null, label), dd);
  return h('section', { class: `card preview ${extraClass}`.trim(), 'aria-label': title }, h('h2', null, title), h('div', { class: 'preview-body' }, /** @type {any} */ (graphic), readout));
}

/** @param {string} title */
function createEyeWidget(title) {
  const graphic = createEyeGraphic(title);
  const gaze = h('dd', { class: 'mono' });
  const open = h('dd', { class: 'mono' });
  const pupilMm = h('dd', { class: 'mono' });
  return {
    el: previewCard(title, graphic.el, [['Gaze', gaze], ['Openness', open], ['Pupil', pupilMm]]),
    /** @param {EyeFrame} e */
    update(e) {
      graphic.update(e);
      gaze.textContent = `x ${e.gazeX.toFixed(2)}, y ${e.gazeY.toFixed(2)}`;
      open.textContent = pct(clamp(e.openness, 0, 1));
      pupilMm.textContent = e.pupilDiameterMm > 0 ? `${e.pupilDiameterMm.toFixed(1)} mm` : '\u2013';
    },
  };
}

function createMouthWidget() {
  const graphic = createMouthGraphic('Mouth');
  const jaw = h('dd', { class: 'mono' });
  const smile = h('dd', { class: 'mono' });
  const pucker = h('dd', { class: 'mono' });
  const tongue = h('dd', { class: 'mono' });
  return {
    el: previewCard('Mouth', graphic.el, [['Open', jaw], ['Smile', smile], ['Pucker', pucker], ['Tongue out', tongue]]),
    /** @param {number[]} shapes */
    update(shapes) {
      graphic.update(shapes);
      const p = mouthPose(shapes);
      jaw.textContent = pct(p.open);
      smile.textContent = `L ${p.smileLeft.toFixed(2)}, R ${p.smileRight.toFixed(2)}`;
      pucker.textContent = pct(Math.max(p.pucker, p.funnel));
      tongue.textContent = pct(p.tongue);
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
  const left = createEyeWidget('Left eye');
  const right = createEyeWidget('Right eye');
  const mouth = createMouthWidget();
  const status = h('div', { class: 'banner info', role: 'status' });
  const onlyActive = h('input', { type: 'checkbox', id: 'only-active' });
  const filter = h('label', { class: 'switch', for: 'only-active' }, onlyActive, h('span', { class: 'track', 'aria-hidden': 'true' }), h('span', null, 'Only active shapes'));
  const sourceSelect = h('select', { id: 'live-source', 'aria-label': 'Frame source' }, h('option', { value: 'output' }, 'Output'), h('option', { value: 'raw' }, 'Raw'));
  const head = h('dd', { class: 'mono' });
  const shapesHost = h('div', { class: 'section' });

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
      ...order.map((g) => h('div', { class: 'shape-group' }, h('h3', null, g), /** @type {HTMLElement} */ (groups.get(g)))),
    );
  }

  /** @param {FrameView} f */
  function render(f) {
    left.update(f.left);
    right.update(f.right);
    mouth.update(f.shapes);
    head.textContent = `yaw ${f.head.yaw.toFixed(2)}, pitch ${f.head.pitch.toFixed(2)}, roll ${f.head.roll.toFixed(2)}`;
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
      status.textContent = 'The engine is not running, so there is no tracking data.';
    } else if (!eye && !face) {
      status.textContent = 'No module is providing tracking data yet. Enable a module on the Modules page.';
    } else {
      status.textContent = `Eye tracking: ${eye ? eye.name : 'no module'}. Face tracking: ${face ? face.name : 'no module'}.`;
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
      h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Live'), h('p', { class: 'sub' }, 'Output is what OSCFT sends to VRChat; Raw is the merged module data before the Tracking adjustments.')), h('label', { class: 'live-source' }, h('span', { class: 'muted small' }, 'Show '), sourceSelect)),
      status,
      h('div', { class: 'previews' }, left.el, right.el, mouth.el, h('section', { class: 'card preview', 'aria-label': 'Head pose' }, h('h2', null, 'Head'), h('dl', { class: 'kv' }, h('dt', null, 'Rotation'), head))),
      h('section', { class: 'section', 'aria-labelledby': 'shapes-h' }, h('div', { class: 'card-head' }, h('h2', { id: 'shapes-h' }, 'Expressions'), filter), shapesHost),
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
