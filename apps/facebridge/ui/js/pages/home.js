// @ts-check
// Home: engine problems, module messages, OSC / avatar status and a compact module overview. Only messages are
// listed here; informational notices just pop up (popups.js).

import { api } from '../api.js';
import { append, fmtTime, h, runButton } from '../dom.js';
import { t } from '../i18n.js';
import { refresh, state } from '../store.js';
import { moduleStateBadge, claimChips } from './module-ui.js';

/** @typedef {import('../types.js').NotificationView} NotificationView */
/** @typedef {import('../types.js').ModuleView} ModuleView */

const LEVEL_LABEL = /** @type {Record<string, string>} */ ({
  trace: t('Trace'),
  debug: t('Debug'),
  information: t('Info'),
  warning: t('Warning'),
  error: t('Error'),
  critical: t('Critical'),
});

/** @param {NotificationView} n */
function notificationBanner(n) {
  const level = n.level.toLowerCase();
  const dismiss = h('button', { type: 'button', class: 'icon', 'aria-label': t('Dismiss message from {name}', { name: n.moduleName }) }, '\u2715');
  dismiss.addEventListener('click', () => runButton(dismiss, () => api.dismissNotification(n.id).then(() => refresh())));
  return h(
    'div',
    { class: `banner ${level}`, role: level === 'error' || level === 'critical' ? 'alert' : 'status' },
    h(
      'div',
      { class: 'body' },
      h('div', { class: 'title' }, n.moduleName, h('span', { class: 'meta' }, `  ${LEVEL_LABEL[level] ?? n.level} \u00b7 ${fmtTime(n.timeMs)}`)),
      h('div', { class: 'msg' }, n.message),
    ),
    dismiss,
  );
}

/**
 * Messages, newest first, in a list of bounded height that scrolls, so many messages never push the rest of Home
 * out of view.
 * @param {NotificationView[]} messages
 * @param {number} scrollTop  restored after a re-render
 */
function messagesSection(messages, scrollTop) {
  const dismissAll = h('button', { type: 'button', class: 'small' }, t('Dismiss all'));
  dismissAll.addEventListener('click', () =>
    runButton(dismissAll, () => Promise.all(messages.map((n) => api.dismissNotification(n.id))).then(() => refresh())),
  );
  const list = h('div', { class: 'banner-list message-list', tabindex: '0', 'aria-label': t('Messages') }, ...[...messages].reverse().map(notificationBanner));
  requestAnimationFrame(() => (list.scrollTop = scrollTop));
  return h(
    'section',
    { class: 'section', 'aria-labelledby': 'notif-h' },
    h('div', { class: 'card-head' }, h('h2', { id: 'notif-h' }, t('Messages ({n})', { n: messages.length })), messages.length > 1 ? dismissAll : null),
    list,
  );
}

function engineBanner() {
  if (state.phase === 'failed') {
    const retry = h('button', { type: 'button', class: 'primary' }, t('Retry'));
    retry.addEventListener('click', () => runButton(retry, () => api.restartEngine()));
    return h(
      'div',
      { class: 'banner error', role: 'alert' },
      h(
        'div',
        { class: 'body' },
        h('div', { class: 'title' }, t('The engine could not start')),
        h('div', { class: 'msg' }, state.error ?? t('Unknown error')),
        h('div', { class: 'meta' }, t('Check the Output page and the Settings page (OSC address, module host), then retry.')),
      ),
      retry,
    );
  }
  if (state.phase === 'starting') {
    return h('div', { class: 'banner info', role: 'status' }, h('div', { class: 'body' }, h('div', { class: 'title' }, t('Starting the engine\u2026'))));
  }
  return null;
}

/** @param {string} source */
function avatarSource(source) {
  return source.toLowerCase().includes('query') ? 'OSCQuery' : t('Config file');
}

function oscCard() {
  const snap = state.snapshot;
  if (!snap) return h('section', { class: 'card', 'aria-labelledby': 'osc-h' }, h('h2', { id: 'osc-h' }, t('OSC output')), h('p', { class: 'muted' }, t('Not running.')));
  const { osc, oscConfig } = snap;
  const status = osc.sending ? h('span', { class: 'badge ok' }, t('Sending')) : h('span', { class: 'badge warn' }, t('Idle'));
  return h(
    'section',
    { class: 'card', 'aria-labelledby': 'osc-h' },
    h('div', { class: 'card-head' }, h('h2', { id: 'osc-h' }, t('OSC output')), status),
    h(
      'dl',
      { class: 'kv' },
      h('dt', null, t('Sending to')),
      h('dd', { class: 'mono' }, osc.sendAddr),
      h('dt', null, t('Rate')),
      h('dd', null, t('{n} messages/s (target {hz} Hz)', { n: osc.messagesPerSecond, hz: oscConfig.rateHz })),
      h('dt', null, 'VRChat'),
      h('dd', null, osc.vrchatDetected ? t('Detected') : t('Not detected')),
      h('dt', null, t('Discovery')),
      h('dd', null, oscConfig.oscquery ? 'OSCQuery' : t('Legacy only'), oscConfig.listenPort ? t(', listening on UDP {port}', { port: oscConfig.listenPort }) : ''),
    ),
    osc.lastError ? h('p', { class: 'err-text' }, osc.lastError) : null,
  );
}

function avatarCard() {
  const avatar = state.snapshot?.avatar ?? null;
  const body = avatar
    ? h(
        'dl',
        { class: 'kv' },
        h('dt', null, t('Name')),
        h('dd', null, avatar.name ?? t('Unknown')),
        h('dt', null, 'ID'),
        h('dd', { class: 'mono' }, avatar.id),
        h('dt', null, t('Parameters')),
        h('dd', null, t('{matched} matched of {total} on the avatar', { matched: avatar.matchedParameterCount, total: avatar.parameterCount })),
        h('dt', null, t('Source')),
        h('dd', null, avatarSource(avatar.source)),
      )
    : h('p', { class: 'muted' }, t('No avatar reported yet. OSCFT falls back to its default parameter set until VRChat announces one.'));
  return h(
    'section',
    { class: 'card', 'aria-labelledby': 'avatar-h' },
    h('div', { class: 'card-head' }, h('h2', { id: 'avatar-h' }, t('Avatar')), avatar ? h('span', { class: 'badge info' }, t('Active')) : h('span', { class: 'badge' }, t('None'))),
    body,
  );
}

/** @param {ModuleView} m */
function moduleSummary(m) {
  return h(
    'article',
    { class: 'card', 'aria-label': m.name },
    h('div', { class: 'card-head' }, h('h3', null, m.name, m.version ? h('span', { class: 'muted' }, ` v${m.version}`) : null), moduleStateBadge(m)),
    claimChips(m),
    m.lastError ? h('p', { class: 'err-text small' }, m.lastError) : null,
  );
}

/**
 * @param {HTMLElement} root
 * @returns {import('../main.js').PageHandle}
 */
export function mountHome(root) {
  const page = h('div', { class: 'page' });
  // Built once and moved into each re-render; `restarting` keeps it disabled until the restart call returns, even
  // when module events re-render the page meanwhile.
  const restart = h('button', { type: 'button', class: 'primary' }, `\u21BB ${t('Restart modules')}`);
  let restarting = false;
  restart.addEventListener('click', async () => {
    restarting = true;
    try {
      await runButton(restart, async () => { await api.restartModules(); await refresh(); }, t('Modules restarting'));
    } finally {
      restarting = false;
      update();
    }
  });
  root.append(page);

  function update() {
    const snap = state.snapshot;
    const modules = snap?.modules ?? [];
    const notifications = snap?.notifications ?? [];
    const enabled = modules.filter((m) => m.enabled);
    const banner = engineBanner();
    const scrollTop = page.querySelector('.message-list')?.scrollTop ?? 0;

    page.replaceChildren();
    restart.disabled = restarting || !(state.phase === 'running' && snap !== null);
    append(
      page,
      [
      h('div', { class: 'page-head' }, h('div', null, h('h1', null, t('Home')), h('p', { class: 'sub' }, t('Tracking status at a glance.'))), restart),
      banner,
      notifications.length ? messagesSection(notifications, scrollTop) : null,
      h('div', { class: 'grid-2' }, oscCard(), avatarCard()),
      h(
        'section',
        { class: 'section', 'aria-labelledby': 'mods-h' },
        h('h2', { id: 'mods-h' }, t('Modules')),
        modules.length === 0
          ? h(
              'div',
              { class: 'empty' },
              t('No tracking modules installed yet. '),
              h('a', { href: '#/modules' }, t('Install or import one')),
              t(' to start tracking.'),
            )
          : h(
              'div',
              { class: 'grid-2' },
              ...(enabled.length ? enabled : modules).map(moduleSummary),
            ),
      ),
      ],
    );
  }

  return { update };
}
