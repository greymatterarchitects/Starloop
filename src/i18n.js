import { useEffect, useState } from 'react';

/* Tiny i18n: the English text is the key, so anything not yet translated falls back to English.
   Each language file is loaded only when a fan picks that language (keeps the main bundle small). */
export const LANGS = [
  ['en', 'English'], ['hi', 'हिन्दी'], ['te', 'తెలుగు'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം'],
];
const LOADERS = {
  hi: () => import('./locales/hi.js'),
  te: () => import('./locales/te.js'),
  ta: () => import('./locales/ta.js'),
  kn: () => import('./locales/kn.js'),
  ml: () => import('./locales/ml.js'),
};
const KEY = 'starloop:lang';
let lang = (() => { try { return localStorage.getItem(KEY) || 'en'; } catch { return 'en'; } })();
let dict = {};
const listeners = new Set();

async function load(code) {
  dict = LOADERS[code] ? (await LOADERS[code]()).default : {};
  document.documentElement.lang = code;
  listeners.forEach((l) => l(code));
}
if (lang !== 'en') load(lang);

export async function setLang(code) {
  lang = LOADERS[code] ? code : 'en';
  localStorage.setItem(KEY, lang);
  await load(lang);
}

/** Translate outside React (share-card text, etc.). "{name}" placeholders are filled from vars. */
export function t(text, vars) {
  const s = dict[text] ?? text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s;
}

/** Re-renders the component when the language changes; returns { t, lang }. */
export function useT() {
  const [, set] = useState(lang);
  useEffect(() => { listeners.add(set); return () => listeners.delete(set); }, []);
  return { t, lang };
}
