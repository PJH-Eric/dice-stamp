import { ZH_TW, EN } from './locales.js';
import { ZH_CN } from './locales-cn.js';

const DICTS = { 'zh-TW': ZH_TW, 'zh-CN': ZH_CN, en: EN };
export const LANGS = ['zh-TW', 'zh-CN', 'en'];
let lang = 'zh-TW';
// 和遊戲大廳、其他遊戲共用同一個語言設定
const SHARED_KEY = 'game-island-lang';
const SHARED = { 'zh-TW': 'zh-Hant', 'zh-CN': 'zh-Hans', en: 'en' };
function normalize(v) {
  const s = String(v || '').toLowerCase().replace(/_/g, '-');
  if (s === 'en' || s.startsWith('en-')) return 'en';
  if (s.startsWith('zh')) return /^zh-(hans|cn|sg)/.test(s) ? 'zh-CN' : 'zh-TW';
  return null;
}
// 共用的 GA4 程式從這裡讀目前語言
if (typeof window !== 'undefined') window.I18N = { get lang() { return SHARED[lang]; } };

// 玩家自己選語言時才寫入共用設定
export function shareLang(next) {
  try { localStorage.setItem(SHARED_KEY, SHARED[next]); } catch (e) { /* 存不了也不影響遊玩 */ }
  updateUrlLang(next);
}

// 網址帶 ?lang= 時一起改，重新整理才不會跳回舊語言
export function updateUrlLang(next) {
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('lang')) {
      u.searchParams.set('lang', SHARED[next]);
      history.replaceState(history.state, '', u);
    }
  } catch (e) { /* 沒有網址就略過 */ }
}

export function sharedLang() {
  try {
    const q = normalize(new URLSearchParams(location.search).get('lang'));
    if (q) return q;
  } catch (e) { /* 沒有網址就略過 */ }
  return storedLang();
}

export function storedLang() {
  try { return normalize(localStorage.getItem(SHARED_KEY)); } catch (e) { return null; }
}

// 大廳或其他遊戲在別的分頁換了語言，或從瀏覽器快取返回這一頁
export function onSharedLang(fn) {
  window.addEventListener('storage', e => { if (e.key === SHARED_KEY) fn(); });
  window.addEventListener('pageshow', e => { if (e.persisted) fn(); });
}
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
    document.title = title + (lang === 'en' ? ' | Free Online Dice Puzzle Game with 500 Levels' : lang === 'zh-CN' ? '｜免费在线骰子解谜游戏，500 关益智挑战' : '｜免費線上骰子解謎遊戲，500 關益智挑戰');
  }
}

export function detectLang(saved) {
  const shared = sharedLang();
  if (shared) return shared;
  if (saved && DICTS[saved]) return saved;
  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('zh-cn') || nav.startsWith('zh-sg') || nav === 'zh-hans') return 'zh-CN';
  if (nav.startsWith('zh')) return 'zh-TW';
  if (nav.startsWith('en')) return 'en';
  return 'zh-TW';
}
