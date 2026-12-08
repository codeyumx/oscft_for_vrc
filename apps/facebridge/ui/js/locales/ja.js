// @ts-check
// Japanese UI strings, keyed by the English source text (see i18n.js). Split by area so each stays manageable.

import { modules } from './ja/modules.js';
import { live } from './ja/live.js';
import { shell } from './ja/shell.js';

/** @type {Record<string, string>} */
export const ja = { ...shell, ...modules, ...live };
