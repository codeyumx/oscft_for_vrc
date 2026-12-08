// @ts-check
// UI translations. The English text is the key: `t('Restart modules')` returns it unchanged in English and looks it up
// in the active locale otherwise (falling back to English when missing). `{name}` placeholders are filled from
// `params`. The language is chosen once per page load (saved choice, else the system language); switching reloads.

import { ja } from './locales/ja.js';

const STORAGE_KEY = 'oscft-lang';

/** @type {{ id: string, label: string }[]} */
export const LANGS = [
  { id: 'en', label: 'English' },
  { id: 'ja', label: '日本語' },
];

/** @type {Record<string, Record<string, string>>} */
const TABLES = { ja };

function initialLang() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && LANGS.some((l) => l.id === saved)) return saved;
  return navigator.language.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

export const lang = initialLang();
document.documentElement.lang = lang;
const table = TABLES[lang] ?? null;

/**
 * @param {string} text  English source text
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(text, params) {
  const s = table?.[text] ?? text;
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s;
}

/** Saves the language and reloads the UI in it. @param {string} id */
export function setLang(id) {
  if (id === lang) return;
  localStorage.setItem(STORAGE_KEY, id);
  location.reload();
}
