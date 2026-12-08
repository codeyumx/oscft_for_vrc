// @ts-check
// Entry point: routing, sidebar, and wiring the store to the active page.

import { api } from './api.js';
import { errMsg, h, toast } from './dom.js';
import { createFaceGraphic } from './face.js';
import { moduleStateBadge } from './pages/module-ui.js';
import { initPopups } from './popups.js';
import { LANGS, lang, setLang, t } from './i18n.js';
import { backendError, init, lastFrame, onFrame, onState, state } from './store.js';
import { mountHome } from './pages/home.js';
import { mountLive } from './pages/live.js';
import { mountModules } from './pages/modules.js';
import { mountOutput } from './pages/output.js';
import { mountTracking } from './pages/tracking.js';
import { mountSettings } from './pages/settings.js';

/**
 * @typedef {object} PageHandle
 * @property {() => void} update  called on every store change
 * @property {() => void} [destroy]
 */

/** @type {{ id: string, label: string, mount: (root: HTMLElement) => PageHandle }[]} */
const PAGES = [
  { id: 'home', label: t('Home'), mount: mountHome },
  { id: 'modules', label: t('Modules'), mount: mountModules },
  { id: 'live', label: t('Live'), mount: mountLive },
  { id: 'tracking', label: t('Tracking'), mount: mountTracking },
  { id: 'output', label: t('Output'), mount: mountOutput },
  { id: 'settings', label: t('Settings'), mount: mountSettings },
];

const main = /** @type {HTMLElement} */ (document.getElementById('main'));
const nav = /** @type {HTMLElement} */ (document.getElementById('nav'));
const sidebarStatus = /** @type {HTMLElement} */ (document.getElementById('sidebar-status'));
const brandVersion = /** @type {HTMLElement} */ (document.getElementById('brand-version'));
const appUpdate = /** @type {HTMLButtonElement} */ (document.getElementById('app-update'));
const faceMiniHost = /** @type {HTMLAnchorElement} */ (document.getElementById('face-mini'));
const langButton = /** @type {HTMLButtonElement} */ (document.getElementById('lang-button'));
const langMenu = /** @type {HTMLElement} */ (document.getElementById('lang-menu'));
const partBadges = /** @type {HTMLElement} */ (document.getElementById('part-badges'));
const faceMini = createFaceGraphic('');

/** Sidebar status badge per tracked part: ✓ changing data, › provided but not arriving, – not provided. */
const PART_ICONS = /** @type {Record<import('./types.js').PartData, { icon: string, cls: string, state: string }>} */ ({
  live: { icon: '\u2713', cls: 'ok', state: t('Receiving tracking data') },
  noData: { icon: '\u203A', cls: 'warn', state: t('Supported, but no data is arriving') },
  notProvided: { icon: '\u2013', cls: 'off', state: t('Not available from the module') },
});

/** @param {string} label */
function createPartBadge(label) {
  const icon = h('span', { class: 'part-icon', 'aria-hidden': 'true' });
  const el = h('span', { class: 'part-badge' }, icon, label);
  return {
    el,
    /** @param {import('./types.js').PartData} part */
    set(part) {
      const info = PART_ICONS[part];
      el.className = `part-badge ${info.cls}`;
      icon.textContent = info.icon;
      el.title = `${label}: ${info.state}`;
    },
  };
}

const eyeBadge = createPartBadge(t('Eye'));
const mouthBadge = createPartBadge(t('Mouth'));
partBadges.append(eyeBadge.el, mouthBadge.el);
/** Tracking badges; shown whether or not the face preview is on. @param {import('./types.js').FrameView | null} frame */
function updatePartBadges(frame) {
  const running = frame !== null && !backendError && state.phase === 'running';
  eyeBadge.set(running ? frame.data.eye : 'notProvided');
  mouthBadge.set(running ? frame.data.mouth : 'notProvided');
}
updatePartBadges(null);
const faceBox = h('div', { class: 'face-mini-face' }, /** @type {any} */ (faceMini.el));
const moduleInfo = h('div', { class: 'side-modules' });
faceMiniHost.append(faceBox, moduleInfo);

/** @type {PageHandle | null} */
let current = null;
let currentId = '';
/** @type {Map<string, HTMLAnchorElement>} */
const navLinks = new Map();
/** @type {HTMLSpanElement | null} */
let homeBadge = null;

function routeId() {
  const id = location.hash.replace(/^#\/?/, '');
  return PAGES.some((p) => p.id === id) ? id : 'home';
}

function navigate() {
  const id = routeId();
  if (id === currentId) return;
  current?.destroy?.();
  current = null;
  currentId = id;
  main.replaceChildren();
  const page = /** @type {typeof PAGES[number]} */ (PAGES.find((p) => p.id === id));
  document.title = `${page.label} - OSCFT for VRC`;
  for (const [pid, link] of navLinks) {
    if (pid === id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  current = page.mount(main);
  current.update();
  main.scrollTop = 0;
}

/** Translates the static markup in index.html (kept in English there as the fallback). */
function translateStatic() {
  const skip = document.querySelector('.skip-link');
  if (skip) skip.textContent = t('Skip to content');
  document.querySelector('nav')?.setAttribute('aria-label', t('Main'));
  appUpdate.textContent = t('Update');
}

/** Most modules the sidebar box lists before summarizing the rest. */
const SIDE_MODULES_MAX = 3;

/**
 * The sidebar box: the tiny face while a module provides tracking data, otherwise the enabled modules and their
 * state (so it is clear why nothing moves).
 */
function updateSideBox() {
  faceMiniHost.hidden = !state.facePreview;
  if (faceMiniHost.hidden) return;
  const modules = state.snapshot?.modules ?? [];
  const connected = !backendError && state.phase === 'running' && modules.some((m) => m.claims.eye || m.claims.expression);
  faceBox.hidden = !connected;
  moduleInfo.hidden = connected;
  if (connected) {
    faceMiniHost.href = '#/live';
    faceMiniHost.title = t('Tracking preview. Click to open the Live page.');
    faceMiniHost.setAttribute('aria-label', t('Tracking preview, open the Live page'));
    if (lastFrame) faceMini.update(lastFrame);
    return;
  }
  faceMiniHost.href = '#/modules';
  faceMiniHost.title = t('No tracking data yet. Click to open the Modules page.');
  faceMiniHost.removeAttribute('aria-label');
  const enabled = modules.filter((m) => m.enabled);
  /** @type {HTMLElement[]} */
  const rows = [h('div', { class: 'side-modules-title' }, t('No tracking data'))];
  if (state.phase === 'starting') {
    rows.push(h('div', { class: 'muted' }, t('The engine is starting\u2026')));
  } else if (state.phase !== 'running') {
    rows.push(h('div', { class: 'muted' }, t('The engine is not running.')));
  } else if (enabled.length === 0) {
    rows.push(h('div', { class: 'muted' }, modules.length ? t('No module is enabled.') : t('No module is installed.')));
  } else {
    for (const m of enabled.slice(0, SIDE_MODULES_MAX)) {
      rows.push(h('div', { class: 'side-module' }, h('span', { class: 'name', title: m.name }, m.name), moduleStateBadge(m)));
    }
    if (enabled.length > SIDE_MODULES_MAX) rows.push(h('div', { class: 'muted' }, t('+{n} more', { n: enabled.length - SIDE_MODULES_MAX })));
  }
  moduleInfo.replaceChildren(...rows);
}

function buildLangMenu() {
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 16 16', width: '16', height: '16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const [tag, attrs] of /** @type {[string, Record<string, string>][]} */ ([
    ['circle', { cx: '8', cy: '8', r: '6.5' }],
    ['ellipse', { cx: '8', cy: '8', rx: '3', ry: '6.5' }],
    ['path', { d: 'M1.5 8h13M2.5 4.75h11M2.5 11.25h11' }],
  ])) {
    const el = document.createElementNS(svgNs, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.append(el);
  }
  const current = LANGS.find((l) => l.id === lang);
  // A short code keeps the button narrow next to the status lines; the menu shows the full language names.
  langButton.replaceChildren(svg, h('span', null, lang.toUpperCase()));
  const label = `${t('Language')}: ${current?.label ?? lang}`;
  langButton.setAttribute('aria-label', label);
  langButton.title = label;
  langMenu.setAttribute('aria-label', t('Language'));
  /** @param {boolean} open */
  function setOpen(open) {
    langMenu.hidden = !open;
    langButton.setAttribute('aria-expanded', String(open));
    if (open) /** @type {HTMLElement | null} */ (langMenu.querySelector('[aria-checked="true"]'))?.focus({ preventScroll: true });
  }
  langMenu.replaceChildren(
    ...LANGS.map((l) =>
      h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(l.id === lang), lang: l.id, onclick: () => { setOpen(false); setLang(l.id); } }, l.label),
    ),
  );
  langButton.addEventListener('click', () => setOpen(langMenu.hidden));
  document.addEventListener('click', (e) => {
    if (!langMenu.hidden && !(e.target instanceof Node && langButton.parentElement?.contains(e.target))) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !langMenu.hidden) {
      setOpen(false);
      langButton.focus();
    }
  });
}

function buildNav() {
  for (const page of PAGES) {
    const link = h('a', { href: `#/${page.id}` }, h('span', null, page.label));
    if (page.id === 'home') {
      homeBadge = h('span', { class: 'nav-badge', hidden: true, 'aria-label': t('messages') });
      link.append(homeBadge);
    }
    navLinks.set(page.id, link);
    nav.append(h('li', null, link));
  }
}

function updateChrome() {
  brandVersion.textContent = state.version ? `v${state.version}` : '';
  const update = state.appUpdate;
  appUpdate.hidden = !update;
  if (update) {
    const text = t('OSCFT for VRC {version} is available. Open the release page to download it.', { version: update.latestVersion });
    appUpdate.title = text;
    appUpdate.setAttribute('aria-label', text);
  }
  const snapshot = state.snapshot;

  updateSideBox();
  updatePartBadges(lastFrame);

  const notifications = snapshot?.notifications ?? [];
  if (homeBadge) {
    homeBadge.hidden = notifications.length === 0;
    homeBadge.textContent = String(notifications.length);
    const severe = notifications.some((n) => n.level === 'error' || n.level === 'critical');
    homeBadge.classList.toggle('error', severe);
  }

  /** @type {[string, string][]} */
  const rows = [];
  if (backendError) rows.push(['danger', t('Backend unreachable')]);
  else if (state.phase === 'running') rows.push(['ok', t('Engine running')]);
  else if (state.phase === 'starting') rows.push(['warn pulse', t('Engine starting')]);
  else if (state.phase === 'failed') rows.push(['danger', t('Engine failed')]);
  else rows.push(['', t('Engine stopped')]);
  if (snapshot) {
    rows.push(snapshot.osc.sending ? ['ok', t('OSC {n} msg/s', { n: snapshot.osc.messagesPerSecond })] : ['warn', t('OSC idle')]);
  }
  sidebarStatus.replaceChildren(
    ...rows.map(([cls, text]) => h('div', null, h('span', { class: `dot ${cls}` }), ` ${text}`)),
  );
}

translateStatic();
buildLangMenu();
buildNav();
appUpdate.addEventListener('click', () => {
  if (state.appUpdate) api.openUrl(state.appUpdate.releaseUrl).catch((e) => toast(errMsg(e), 'error'));
});
window.addEventListener('hashchange', navigate);
onFrame((frame) => {
  updatePartBadges(frame);
  if (!faceMiniHost.hidden && !faceBox.hidden) faceMini.update(frame);
});
onState(() => {
  updateChrome();
  current?.update();
});
initPopups();
// Block navigation away from the app (e.g. a dropped file or a stray link) so the webview never leaves the UI.
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

navigate();
updateChrome();
void init();
