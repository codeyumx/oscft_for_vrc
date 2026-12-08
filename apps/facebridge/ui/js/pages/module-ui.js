// @ts-check
// Small pieces shared by the Home and Modules pages.

import { h } from '../dom.js';
import { t } from '../i18n.js';

/** @typedef {import('../types.js').ModuleView} ModuleView */

/** @type {Record<string, { label: string, cls: string }>} */
const STATE_BADGES = {
  stopped: { label: t('Stopped'), cls: '' },
  starting: { label: t('Starting'), cls: 'warn' },
  initializing: { label: t('Initializing'), cls: 'warn' },
  running: { label: t('Running'), cls: 'ok' },
  unclaimed: { label: t('Not needed'), cls: 'info' },
  nodata: { label: t('No data'), cls: 'warn' },
  failed: { label: t('Failed'), cls: 'danger' },
  exited: { label: t('Exited'), cls: 'danger' },
};

/** @param {ModuleView} m */
export function moduleStateBadge(m) {
  const info = STATE_BADGES[m.state] ?? { label: m.state, cls: '' };
  const label = m.enabled || m.state !== 'stopped' ? info.label : t('Disabled');
  const title =
    m.state === 'unclaimed'
      ? t('Everything this module can track is already provided by a module with higher priority.')
      : m.state === 'nodata'
        ? t('The module claimed tracking but sent no live data while modules were starting, so its claim was offered to the next module. Restart modules to try again.')
        : m.status === 1
          ? t('Module reports: active')
          : m.status === 0
            ? t('Module reports: idle')
            : '';
  return h('span', { class: `badge ${info.cls}`, title }, label);
}

/** Which tracking data a module supports and which part of it is actually in use. @param {ModuleView} m */
export function claimChips(m) {
  /**
   * @param {string} label
   * @param {boolean} supported
   * @param {boolean} claimed
   */
  const chip = (label, supported, claimed) =>
    h(
      'span',
      { class: `chip${claimed ? ' on' : ''}`, title: claimed ? t('{label} tracking in use', { label }) : supported ? t('{label} supported, not in use', { label }) : t('{label} not supported', { label }) },
      t('{label}: {status}', { label, status: claimed ? t('in use') : supported ? t('available') : t('n/a') }),
    );
  return h('div', { class: 'chips' }, chip(t('Eye'), m.supports.eye, m.claims.eye), chip(t('Face'), m.supports.expression, m.claims.expression));
}
