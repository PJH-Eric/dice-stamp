import { ZH_TW, EN } from './locales.js';
import { ZH_CN } from './locales-cn.js';

const DICTS = { 'zh-TW': ZH_TW, 'zh-CN': ZH_CN, en: EN };
export const LANGS = ['zh-TW', 'zh-CN', 'en'];
let lang = 'zh-TW';
const listeners = new Set();

export function t(key, vars) {
  let s = (DICTS[lang] && DICTS[lang][key]) ?? ZH_TW[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

export function getLang() { return lang; }

export function setLang(next) {
  if (!DICTS[next]) next = 'zh-TW';
  lang = next;
  document.documentElement.lang = next === 'en' ? 'en' : next;
  applyDom(document);
  listeners.forEach(fn => fn(next));
}

export function onLang(fn) { listeners.add(fn); }

export function applyDom(root) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  root.querySelectorAll('[data-i18n-content]').forEach(el => { el.setAttribute('content', t(el.dataset.i18nContent)); });
  if (root === document) {
    const title = t('app.title');
    document.title = title + (lang === 'en' ? ' | Free dice puzzle game' : '｜免費骰子益智解謎');
  }
}

export function detectLang(saved) {
  if (saved && DICTS[saved]) return saved;
  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('zh-cn') || nav.startsWith('zh-sg') || nav === 'zh-hans') return 'zh-CN';
  if (nav.startsWith('zh')) return 'zh-TW';
  if (nav.startsWith('en')) return 'en';
  return 'zh-TW';
}
