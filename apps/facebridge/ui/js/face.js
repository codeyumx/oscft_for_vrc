// @ts-check
// Animated eye and mouth graphics drawn from tracking frames, shared by the Live page and the sidebar preview.
// Left/right are the user's own sides, drawn mirror-like: the user's left is on the viewer's left.

import { expressionNames } from './store.js';

/** @typedef {import('./types.js').EyeFrame} EyeFrame */
/** @typedef {import('./types.js').FrameView} FrameView */

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Mouth resting line in the mouth viewBox (0 0 100 64). */
const MOUTH_Y = 24;

/** @param {number} v @param {number} lo @param {number} hi */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

let svgUid = 0;

/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @param {...SVGElement} children
 * @returns {SVGElement}
 */
function svg(tag, attrs, ...children) {
  const el = /** @type {SVGElement} */ (document.createElementNS(SVG_NS, tag));
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/**
 * @param {string} cls
 * @param {string} viewBox
 * @param {string} label  accessible name; empty hides the graphic from assistive technology
 */
function rootAttrs(cls, viewBox, label) {
  return label ? { class: cls, viewBox, role: 'img', 'aria-label': label } : { class: cls, viewBox, 'aria-hidden': 'true' };
}

/**
 * One eye: lids open by `openness`, iris follows gaze.
 * @param {string} label
 */
export function createEyeGraphic(label) {
  const clipId = `eye-clip-${svgUid++}`;
  const lens = svg('ellipse', { cx: 50, cy: 30, rx: 40, ry: 22 });
  const iris = svg('circle', { class: 'iris', cx: 50, cy: 30, r: 13 });
  const pupil = svg('circle', { class: 'pupil', cx: 50, cy: 30, r: 5 });
  const sclera = svg('ellipse', { class: 'sclera', cx: 50, cy: 30, rx: 40, ry: 22 });
  const lid = svg('ellipse', { class: 'lid', cx: 50, cy: 30, rx: 40, ry: 22 });
  const el = svg(
    'svg',
    rootAttrs('eye-svg', '0 0 100 60', label),
    svg('defs', {}, svg('clipPath', { id: clipId }, lens)),
    sclera,
    svg('g', { 'clip-path': `url(#${clipId})` }, iris, pupil),
    lid,
  );
  return {
    el,
    /** @param {EyeFrame} e */
    update(e) {
      // Eyelid opening shrinks both the clip window and the lid outline.
      const ry = Math.max(1.2, 22 * clamp(e.openness, 0, 1));
      for (const node of [lens, sclera, lid]) node.setAttribute('ry', String(ry));
      const cx = 50 + clamp(e.gazeX, -1, 1) * 22;
      const cy = 30 - clamp(e.gazeY, -1, 1) * 10;
      for (const node of [iris, pupil]) {
        node.setAttribute('cx', cx.toFixed(2));
        node.setAttribute('cy', cy.toFixed(2));
      }
    },
  };
}

/** @type {readonly string[] | null} */
let indexedNames = null;
/** @type {Map<string, number>} */
let shapeIndex = new Map();

/**
 * Mouth-related weights of a frame, each 0..1 unless noted.
 * @param {number[]} shapes  one weight per expression, in `expressionNames` order
 */
export function mouthPose(shapes) {
  if (indexedNames !== expressionNames) {
    indexedNames = expressionNames;
    shapeIndex = new Map(expressionNames.map((n, i) => [n, i]));
  }
  /** @param {string[]} names */
  const s = (...names) => {
    let sum = 0;
    for (const n of names) {
      const i = shapeIndex.get(n);
      if (i !== undefined) sum += clamp(shapes[i] ?? 0, 0, 1);
    }
    return sum / names.length;
  };
  /** @param {'Left'|'Right'} side */
  const smile = (side) => s(`MouthCornerPull${side}`, `MouthCornerSlant${side}`) - s(`MouthFrown${side}`);
  return {
    open: clamp(s('JawOpen') - s('MouthClosed'), 0, 1),
    /** -1 (frown) .. 1 (smile) */
    smileLeft: smile('Left'),
    smileRight: smile('Right'),
    stretchLeft: s('MouthStretchLeft'),
    stretchRight: s('MouthStretchRight'),
    pucker: s('LipPuckerUpperRight', 'LipPuckerUpperLeft', 'LipPuckerLowerRight', 'LipPuckerLowerLeft'),
    funnel: s('LipFunnelUpperRight', 'LipFunnelUpperLeft', 'LipFunnelLowerRight', 'LipFunnelLowerLeft'),
    upperUp: s('MouthUpperUpRight', 'MouthUpperUpLeft'),
    lowerDown: s('MouthLowerDownRight', 'MouthLowerDownLeft'),
    /** -1 (user's left) .. 1 (user's right) */
    jawSide: s('JawRight') - s('JawLeft'),
    tongue: s('TongueOut'),
  };
}

/**
 * Mouth outline: corners lift with smiles and spread with stretch, lips part with the jaw, pucker/funnel narrow it,
 * the lower lip follows the jaw sideways, and the tongue shows when stuck out.
 * @param {string} label
 */
export function createMouthGraphic(label) {
  const inside = svg('path', { class: 'mouth-inside' });
  const tongue = svg('ellipse', { class: 'tongue', rx: 9, ry: 3 });
  const lips = svg('path', { class: 'mouth-lips' });
  const el = svg('svg', rootAttrs('mouth-svg', '0 0 100 64', label), inside, lips, tongue);
  const graphic = {
    el,
    /** @param {number[]} shapes */
    update(shapes) {
      const p = mouthPose(shapes);
      const narrow = 1 - 0.45 * Math.max(p.pucker, p.funnel);
      const lx = 50 - 28 * narrow * (1 + 0.2 * p.stretchLeft);
      const rx = 50 + 28 * narrow * (1 + 0.2 * p.stretchRight);
      const ly = MOUTH_Y - 9 * p.smileLeft;
      const ry = MOUTH_Y - 9 * p.smileRight;
      const jx = 8 * p.jawSide;
      const upperY = MOUTH_Y - 1 - 6 * p.upperUp - 6 * p.open - 3 * p.funnel;
      const lowerY = MOUTH_Y + 1 + 15 * p.open + 5 * p.lowerDown + 3 * p.funnel;
      // Quadratic control points that make each lip pass through its middle point.
      const midX = (lx + rx) / 2;
      const midY = (ly + ry) / 2;
      const f = (/** @type {number} */ v) => v.toFixed(2);
      const d =
        `M${f(lx)} ${f(ly)}Q${f(100 - midX)} ${f(2 * upperY - midY)} ${f(rx)} ${f(ry)}` +
        `Q${f(2 * (50 + jx) - midX)} ${f(2 * lowerY - midY)} ${f(lx)} ${f(ly)}Z`;
      inside.setAttribute('d', d);
      lips.setAttribute('d', d);
      tongue.setAttribute('cx', f(50 + jx));
      tongue.setAttribute('cy', f(lowerY - 2 + 6 * p.tongue));
      tongue.setAttribute('ry', f(3 + 4 * p.tongue));
      tongue.setAttribute('opacity', f(clamp(p.tongue * 3, 0, 1)));
    },
  };
  graphic.update([]);
  return graphic;
}

/** Head turn shown at full strength; module head rotation is treated as -1..1 and clamped. */
const HEAD_ROLL_DEG = 30;
const HEAD_YAW_SHIFT = 26;
const HEAD_PITCH_SHIFT = 20;

/**
 * A basic face: an oval head that turns with yaw/pitch/roll, with both eyes and the mouth placed inside it. Parts
 * whose values are not module data are dimmed, and the head stays still (dashed outline) without head data.
 * @param {string} label  accessible name; empty hides the graphic from assistive technology
 */
export function createFaceGraphic(label) {
  const left = createEyeGraphic('');
  const right = createEyeGraphic('');
  const mouth = createMouthGraphic('');
  // Nested <svg>s keep each part's own viewBox; x/y/width/height place it on the head (viewBox 0 0 200 240).
  for (const [part, x, y, w, hgt] of /** @type {[SVGElement, number, number, number, number][]} */ ([
    [left.el, 36, 86, 58, 35],
    [right.el, 106, 86, 58, 35],
    [mouth.el, 60, 148, 80, 51],
  ])) {
    part.setAttribute('x', String(x));
    part.setAttribute('y', String(y));
    part.setAttribute('width', String(w));
    part.setAttribute('height', String(hgt));
  }
  const eyes = svg('g', {}, left.el, right.el);
  const features = svg('g', {}, eyes, mouth.el);
  const head = svg('ellipse', { class: 'head', cx: 100, cy: 124, rx: 80, ry: 104 });
  const turned = svg('g', {}, head, features);
  const el = svg('svg', rootAttrs('face-svg', '0 0 200 240', label), turned);
  return {
    el,
    /** @param {FrameView} frame */
    update(frame) {
      left.update(frame.left);
      right.update(frame.right);
      mouth.update(frame.shapes);
      eyes.classList.toggle('unclaimed', frame.data.eye !== 'live');
      mouth.el.classList.toggle('unclaimed', frame.data.expression !== 'live');
      const headLive = frame.data.head === 'live';
      head.classList.toggle('no-data', !headLive);
      const yaw = headLive ? clamp(frame.head.yaw, -1, 1) : 0;
      const pitch = headLive ? clamp(frame.head.pitch, -1, 1) : 0;
      const roll = headLive ? clamp(frame.head.roll, -1, 1) : 0;
      // Turning narrows the oval and slides the features toward the turn; nodding slides them up/down.
      head.setAttribute('rx', (80 * (1 - 0.12 * Math.abs(yaw))).toFixed(2));
      features.setAttribute('transform', `translate(${(yaw * HEAD_YAW_SHIFT).toFixed(2)} ${(-pitch * HEAD_PITCH_SHIFT).toFixed(2)})`);
      turned.setAttribute('transform', `rotate(${(roll * HEAD_ROLL_DEG).toFixed(2)} 100 124)`);
    },
  };
}
