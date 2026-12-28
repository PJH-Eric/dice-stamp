// 骰子蓋印章：畫面流程
import { parseLevel, createState, move, cloneState, starsFor, DIRS, DELTA, slotOf, hashSeed } from './rules.js';
import { BoardView } from './board.js';
import { DIFFICULTIES } from './generator.js';
import { WORLDS, PER_WORLD, SEG_SIZE, SEGS, TOTAL_LEVELS, UNLOCK_AT, WORLD_DIFF } from './campaign.js';
import {
  icon, starIcon, dieFace, worldScene, sticker, logoSvg, tileSvg, stampShape, WORLD_THEME, INK
} from './art.js';
import { t, setLang, getLang, onLang, LANGS, detectLang, applyDom, shareLang, storedLang, updateUrlLang, onSharedLang } from './i18n.js';
import { store, taipeiDay, dpadOn } from './storage.js';
import { unlockAudio, sfx, setAudioSettings, playBgm, stopBgm } from './audio.js';
import { $, h, scrollArea, openModal, anyModalOpen, closeAllModals, switchControl, sliderControl, dropdown, closeDropdowns, toast } from './ui.js';

const LOBBY_URL = 'https://pjh-eric.github.io/game-lobby/';
const SPONSOR_URL = 'https://portaly.cc/pjh-eric/support';
const SEG_LIST = Array.from({ length: SEGS }, (_, i) => i);
const segOf = n => Math.floor((n - 1) / SEG_SIZE);
const worldLabel = w => `${t('diff.' + WORLD_DIFF[w])}・${t('world.' + w)}`;
const GA = () => window.GameAnalytics;

const app = $('#app');
let screen = 'home';
let screenArgs = {};
let session = null;
let boardView = null;
const levelCache = {};
let resultModal = null;
let pauseModal = null, settingsModal = null;

// ---------- 背景執行緒 ----------
let worker = null;
let reqId = 0;
const pending = new Map();
function work(msg) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = e => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      e.data.ok ? p.resolve(e.data) : p.reject(new Error(e.data.error));
    };
    // 執行緒本身掛掉時，讓等待中的請求全部失敗，下次再重開一個
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      for (const p of pending.values()) p.reject(new Error('worker'));
      pending.clear();
    };
  }
  const id = ++reqId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ ...msg, id });
  });
}

async function loadWorld(w) {
  if (!levelCache[w]) {
    const res = await fetch(`data/levels/world${w}.json?v=500`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    levelCache[w] = await res.json();
  }
  return levelCache[w];
}

// ---------- 進度與解鎖 ----------
const isCleared = id => !!store.level(id);
const worldUnlocked = w => w === 1 || isCleared(`${w - 1}-${UNLOCK_AT}`);
const levelUnlocked = (w, n) => worldUnlocked(w) && (n === 1 || isCleared(`${w}-${n - 1}`));

// ---------- 全域：設定與語言按鈕 ----------
function mountChrome() {
  const bar = $('#top-right');
  bar.innerHTML = '';
  const langBtn = h('button', { class: 'icon-btn chrome-btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': t('common.language') }, icon('globe') + `<span class="lang-code">${langShort()}</span>`);
  langBtn.addEventListener('click', () => {
    sfx('click');
    if (document.querySelector('.dropdown')) { closeDropdowns(); return; }
    dropdown(langBtn, LANGS.map(l => ({ value: l, label: t('lang.' + l) })), getLang(), l => changeLang(l));
  });
  const setBtn = h('button', { class: 'icon-btn chrome-btn', 'aria-label': t('common.settings') }, icon('gear'));
  setBtn.addEventListener('click', () => { sfx('click'); openSettings(); });
  bar.append(langBtn, setBtn);
}

const langShort = () => ({ 'zh-TW': '繁', 'zh-CN': '简', en: 'EN' }[getLang()]);

function changeLang(l) {
  store.setSetting('lang', l);
  shareLang(l);
  setLang(l);
}

// 跟上別的分頁換的語言。暫停與設定視窗用新語言重開；骰子滾動中或其他視窗開著時先等一下（計時迴圈會再試）
let langPending = false;
function syncLang() {
  langPending = false;
  const next = storedLang();
  if (!next || next === getLang()) return;
  const reopen = pauseModal && !settingsModal ? openPause : settingsModal && !pauseModal ? openSettings : null;
  if ((session && session.busy) || (anyModalOpen() && !reopen)) { langPending = true; return; }
  if (reopen) (pauseModal || settingsModal).close('lang');
  closeDropdowns();
  store.setSetting('lang', next);
  updateUrlLang(next);
  setLang(next);
  if (reopen) reopen();
}
onSharedLang(syncLang);

onLang(() => {
  mountChrome();
  rerender();
});

// ---------- 畫面切換 ----------
let navDepth = 0;          // 首頁之上疊了幾層畫面（也存在 history.state.depth，上一頁／下一頁才分得出來）
let lastCampaign = null;   // 離開關卡時記住在第幾段，回選關時停在那一段

function go(name, args = {}, push = true) {
  closeDropdowns();
  if (screen === 'game' && name !== 'game') leaveGame();
  screen = name;
  screenArgs = args;
  if (push) { navDepth++; history.pushState({ screen: name, args, depth: navDepth }, ''); }
  rerender();
  GA() && GA().pageView(name);
}

window.addEventListener('popstate', e => {
  const st = e.state;
  closeAllModals('nav');
  closeDropdowns();
  if (!st || st.root) {
    // 首頁按上一頁：回遊戲大廳
    location.href = LOBBY_URL;
    return;
  }
  navDepth = st.depth || 0;
  let args = st.args || {};
  if (st.screen === 'levels' && lastCampaign && lastCampaign.world === args.world) args = { ...args, seg: lastCampaign.seg };
  if (st.screen === 'game' && !session) { history.back(); return; }
  go(st.screen, args, false);
});

function rerender() {
  app.innerHTML = '';
  app.dataset.screen = screen;
  const fn = {
    home: renderHome, worlds: renderWorlds, levels: renderLevels, random: renderRandom,
    daily: renderDaily, records: renderRecords, howto: renderHowto, game: renderGame
  }[screen] || renderHome;
  fn(screenArgs);
  app.querySelectorAll('.scroll').forEach(scrollArea);
  document.body.dataset.world = screen === 'game' && session ? session.world : (screenArgs.world || '');
}

function header(titleKey, backTo, extra = '') {
  const hd = h('header', { class: 'screen-head' });
  const back = h('button', { class: 'icon-btn back-btn', 'aria-label': t('common.back') }, icon('back'));
  back.addEventListener('click', () => { sfx('click'); history.back(); });
  hd.appendChild(back);
  hd.appendChild(h('h1', {}, titleKey));
  if (extra) hd.insertAdjacentHTML('beforeend', extra);
  return hd;
}

// ---------- 首頁 ----------
function renderHome() {
  const s = h('section', { class: 'screen home' });
  // .home-in 是共用廣告（/game-menu-ads.js）的掛載點，廣告會接在 .home-main 下方
  const scroller = h('div', { class: 'scroll home-scroll' });
  const inner = h('div', { class: 'home-in' });
  const main = h('div', { class: 'home-main' });
  const lobby = h('a', { class: 'lobby-btn', href: LOBBY_URL }, icon('home', 20) + `<span>${t('home.lobby')}</span>`);
  const sponsor = h('a', { class: 'lobby-btn sponsor-btn', href: SPONSOR_URL, target: '_blank', rel: 'noopener noreferrer', 'aria-label': t('home.sponsor') }, icon('heart', 20) + `<span>${t('home.sponsor')}</span>`);
  lobby.setAttribute('aria-label', t('home.lobby'));
  const links = h('div', { class: 'home-links' });
  links.append(lobby, sponsor);
  inner.appendChild(links);
  const hero = h('div', { class: 'hero' });
  hero.innerHTML = `${logoSvg()}<h1 class="title">${t('app.title')}</h1><p class="tagline">${t('app.tagline')}</p>`;
  main.appendChild(hero);
  const menu = h('nav', { class: 'home-menu' });
  const items = [
    ['campaign', 'grid', 'home.campaign', 'home.campaignSub', () => go('worlds')],
    ['random', 'dice', 'home.random', 'home.randomSub', () => go('random')],
    ['daily', 'calendar', 'home.daily', 'home.dailySub', () => go('daily')]
  ];
  for (const [k, ic, a, b, fn] of items) {
    const btn = h('button', { class: 'big-btn btn-' + k }, `<span class="bb-icon">${icon(ic, 28)}</span><span class="bb-text"><b>${t(a)}</b><small>${t(b)}</small></span>`);
    btn.addEventListener('click', () => { sfx('click'); fn(); });
    menu.appendChild(btn);
  }
  const row = h('div', { class: 'home-row' });
  const rec = h('button', { class: 'btn' }, icon('trophy', 20) + `<span>${t('home.records')}</span>`);
  rec.addEventListener('click', () => { sfx('click'); go('records'); });
  const how = h('button', { class: 'btn' }, icon('book', 20) + `<span>${t('home.howto')}</span>`);
  how.addEventListener('click', () => { sfx('click'); go('howto'); });
  row.append(rec, how);
  menu.appendChild(row);
  main.appendChild(menu);
  inner.appendChild(main);
  scroller.appendChild(inner);
  s.appendChild(scroller);
  app.appendChild(s);
  playBgm(1);
}

// ---------- 世界選擇 ----------
function renderWorlds() {
  const s = h('section', { class: 'screen worlds' });
  s.appendChild(header(t('world.title')));
  const body = h('div', { class: 'scroll screen-body' });
  const grid = h('div', { class: 'world-grid' });
  for (const w of WORLDS) {
    const open = worldUnlocked(w);
    const { stars } = store.worldStars(w);
    const got = SEG_LIST.filter(seg => store.hasSticker(w, seg));
    const stk = `${sticker(w, got.length ? got[got.length - 1] : 0, got.length > 0, 26)}<span>${got.length}/${SEGS}</span>`;
    const card = h('button', { class: 'world-card' + (open ? '' : ' locked'), 'aria-disabled': String(!open) },
      `<div class="wc-art">${worldScene(w)}<span class="wc-num">${w}</span><span class="wc-diff">${t('diff.' + WORLD_DIFF[w])}</span></div>
       <div class="wc-info"><b>${t('world.' + w)}</b><small>${open ? t('world.mech.' + w) : t('world.unlockHint')}</small>
       <div class="wc-meta">${open ? `<span class="wc-stars">${starIcon(true, 18)} ${stars}/${PER_WORLD * 3}</span><span class="wc-stk">${stk}</span>` : `<span class="wc-lock">${icon('lock', 18)} ${t('common.locked')}</span>`}</div></div>`);
    card.addEventListener('click', () => {
      if (!open) { sfx('bump'); toast(t('world.unlockHint')); return; }
      sfx('click');
      go('levels', { world: w, seg: defaultSeg(w) });
    });
    grid.appendChild(card);
  }
  body.appendChild(grid);
  s.appendChild(body);
  app.appendChild(s);
  playBgm(1);
}

function defaultSeg(w) {
  for (let n = 1; n <= PER_WORLD; n++) if (!isCleared(`${w}-${n}`)) return segOf(n);
  return 0;
}

// ---------- 選關 ----------
function renderLevels({ world, seg = 0 }) {
  const s = h('section', { class: 'screen levels' });
  s.style.setProperty('--accent', WORLD_THEME[world].accent);
  const { stars } = store.worldStars(world);
  s.appendChild(header(worldLabel(world), null, `<span class="head-stars">${starIcon(true, 20)} ${stars}/${PER_WORLD * 3}</span>`));
  const tabs = h('div', { class: 'seg-tabs', role: 'tablist' });
  for (const i of SEG_LIST) {
    const tb = h('button', { class: 'seg-tab' + (i === seg ? ' on' : ''), role: 'tab', 'aria-selected': String(i === seg) },
      `<span class="seg-stk">${sticker(world, i, store.hasSticker(world, i), 22)}</span><span>${i * SEG_SIZE + 1}–${(i + 1) * SEG_SIZE}</span>`);
    tb.addEventListener('click', () => {
      sfx('click');
      screenArgs = { world, seg: i };
      history.replaceState({ screen: 'levels', args: screenArgs, depth: navDepth }, '');
      lastCampaign = null;
      rerender();
    });
    tabs.appendChild(tb);
  }
  s.appendChild(tabs);
  const body = h('div', { class: 'scroll screen-body' });
  const grid = h('div', { class: 'level-grid' });
  for (let i = 1; i <= SEG_SIZE; i++) {
    const n = seg * SEG_SIZE + i;
    const id = `${world}-${n}`;
    const rec = store.level(id);
    const open = levelUnlocked(world, n);
    const boss = n % SEG_SIZE === 0;
    const btn = h('button', {
      class: 'level-btn' + (open ? '' : ' locked') + (rec ? ' cleared' : '') + (boss ? ' boss' : ''),
      'aria-label': t('game.level', { n }) + (boss ? '・' + t('levels.boss') : '') + (open ? '' : '・' + t('common.locked'))
    }, `${boss ? `<span class="boss-tag">${t('levels.boss')}</span>` : ''}<span class="ln">${open ? n : icon('lock', 22)}</span><span class="lstars">${[1, 2, 3].map(k => starIcon(rec && rec.stars >= k, 16)).join('')}</span>`);
    btn.addEventListener('click', () => {
      if (!open) { sfx('bump'); return; }
      sfx('click');
      startCampaign(world, n);
    });
    grid.appendChild(btn);
  }
  body.appendChild(grid);
  s.appendChild(body);
  app.appendChild(s);
  playBgm(world);
}

// ---------- 隨機挑戰 ----------
function renderRandom() {
  const s = h('section', { class: 'screen random' });
  s.appendChild(header(t('random.title'), null, `<span class="head-stars">${t('random.streak', { n: store.random.streak })}</span>`));
  const body = h('div', { class: 'scroll screen-body' });
  const list = h('div', { class: 'diff-list' });
  for (const d of DIFFICULTIES) {
    const c = store.random.cleared[d] || 0;
    const b = h('button', { class: 'diff-card d-' + d }, `<span class="dc-badge">${diffBadge(d)}</span><span class="dc-text"><b>${t('diff.' + d)}</b><small>${t('diff.' + d + 'Sub')}</small></span><span class="dc-count">${t('random.cleared', { n: c })}</span>`);
    b.addEventListener('click', () => { sfx('click'); startGenerated('random', d, (Math.random() * 2 ** 31) >>> 0); });
    list.appendChild(b);
  }
  body.appendChild(list);
  s.appendChild(body);
  app.appendChild(s);
  playBgm(1);
}

function diffBadge(d) {
  const n = DIFFICULTIES.indexOf(d) + 1;
  return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect x="3" y="3" width="34" height="34" rx="9" fill="#fffaf0" stroke="#3b2a20" stroke-width="2.5"/>${
    { 1: [[20, 20]], 2: [[13, 13], [27, 27]], 3: [[12, 12], [20, 20], [28, 28]], 4: [[13, 13], [27, 13], [13, 27], [27, 27]], 5: [[12, 12], [28, 12], [20, 20], [12, 28], [28, 28]] }[n]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="${n === 5 ? INK[1] : '#4a3a30'}"/>`).join('')}</svg>`;
}

// ---------- 每日挑戰 ----------
function renderDaily() {
  const day = taipeiDay();
  const s = h('section', { class: 'screen daily' });
  s.appendChild(header(t('daily.title'), null, `<span class="head-stars">${t('daily.streak', { n: store.dailyStreak(day) })}</span>`));
  const body = h('div', { class: 'scroll screen-body' });
  body.appendChild(h('p', { class: 'daily-date' }, t('daily.date', { date: day })));
  const list = h('div', { class: 'diff-list' });
  for (const d of DIFFICULTIES) {
    const r = store.dailyResult(day, d);
    const b = h('button', { class: 'diff-card d-' + d + (r != null ? ' done' : '') }, `<span class="dc-badge">${diffBadge(d)}</span><span class="dc-text"><b>${t('diff.' + d)}</b><small>${t('diff.' + d + 'Sub')}</small></span><span class="dc-count">${r != null ? icon('check', 18) + ' ' + t('daily.done', { n: r }) : t('daily.todo')}</span>`);
    b.addEventListener('click', () => { sfx('click'); startGenerated('daily', d, hashSeed(day + ':' + d), day); });
    list.appendChild(b);
  }
  body.appendChild(list);
  s.appendChild(body);
  app.appendChild(s);
  playBgm(1);
}

// ---------- 我的紀錄 ----------
function renderRecords() {
  const s = h('section', { class: 'screen records' });
  s.appendChild(header(t('records.title')));
  const body = h('div', { class: 'scroll screen-body' });
  let totalStars = 0, totalCleared = 0;
  for (const w of WORLDS) { const r = store.worldStars(w); totalStars += r.stars; totalCleared += r.cleared; }
  const day = taipeiDay();
  body.innerHTML = `
    <div class="rec-cards">
      <div class="rec-card"><span>${t('records.stars')}</span><b>${totalStars}<small>/${TOTAL_LEVELS * 3}</small></b></div>
      <div class="rec-card"><span>${t('records.levels')}</span><b>${totalCleared}<small>/${TOTAL_LEVELS}</small></b></div>
      <div class="rec-card"><span>${t('records.stickers')}</span><b>${store.stickerCount()}<small>/${WORLDS.length * SEGS}</small></b></div>
    </div>
    <h2 class="rec-h">${t('records.stickers')}</h2>
    <div class="rec-worlds">${WORLDS.map(w => {
      const r = store.worldStars(w);
      return `<div class="rec-world"><div class="rw-head"><b>${w}. ${worldLabel(w)}</b><span>${starIcon(true, 16)} ${r.stars}/${PER_WORLD * 3}</span></div><div class="rw-stk">${SEG_LIST.map(seg => sticker(w, seg, store.hasSticker(w, seg), 44)).join('')}</div></div>`;
    }).join('')}</div>
    <h2 class="rec-h">${t('records.random')}</h2>
    <div class="rec-line">${DIFFICULTIES.map(d => `<span class="chip">${t('diff.' + d)} ${store.random.cleared[d] || 0}</span>`).join('')}<span class="chip strong">${t('records.bestStreak', { n: store.random.bestStreak })}</span></div>
    <h2 class="rec-h">${t('records.daily')}</h2>
    <div class="rec-line"><span class="chip strong">${t('records.dailyDays', { n: store.dailyCount(), s: store.dailyStreak(day) })}</span></div>`;
  s.appendChild(body);
  app.appendChild(s);
}

// ---------- 怎麼玩 ----------
function renderHowto() {
  const s = h('section', { class: 'screen howto' });
  s.appendChild(header(t('howto.title')));
  const body = h('div', { class: 'scroll screen-body' });
  const tile = (ch, key) => `<li><span class="ht-tile">${ch === '#' ? '<span class="ht-rock"></span>' : tileSvg(ch)}</span><span>${t(key)}</span></li>`;
  body.innerHTML = `<div class="howto-wrap">
    <div class="ht-steps">
      <div class="ht-step"><div class="ht-pic">${dieFace(5, 0)}</div><p>${t('howto.p1')}</p></div>
      <div class="ht-step"><div class="ht-pic">${dieFace(3, 1)}</div><p>${t('howto.p2')}</p></div>
      <div class="ht-step"><div class="ht-pic ht-tg">${stampShape(1, 64)}${stampShape(2, 64)}</div><p>${t('howto.p3')}</p></div>
      <div class="ht-step"><div class="ht-pic">${netSvg({ U: 1, D: 6, N: 2, S: 5, E: 3, W: 4 }, [0, 0, 0, 1, 0, 0, 0])}</div><p>${t('howto.p4')}</p></div>
    </div>
    <h2 class="rec-h">${t('howto.tiles')}</h2>
    <ul class="ht-tiles">${tile('#', 'howto.rock')}${tile('o', 'howto.hole')}${tile('i', 'howto.ice')}${tile('R', 'howto.pool')}${tile('w', 'howto.wash')}${tile('c', 'howto.carpet')}${tile('>', 'howto.arrow')}</ul>
    <p class="ht-note">${t('howto.stars')}</p><p class="ht-note">${t('howto.keys')}</p></div>`;
  s.appendChild(body);
  app.appendChild(s);
}

// ---------- 骰子六面展開圖 ----------
function netSvg(at, ink) {
  // 十字展開：上排北、中排西上東、下排南、最下排下
  const cells = { N: [1, 0], W: [0, 1], U: [1, 1], E: [2, 1], S: [1, 2], D: [1, 3] };
  const S = 34;
  let out = `<svg viewBox="0 0 ${S * 3 + 40} ${S * 4 + 8}" class="net-svg" role="img" aria-label="${t('game.net')}">`;
  for (const [slot, [cx, cy]] of Object.entries(cells)) {
    const pip = at[slot];
    const x = 20 + cx * S, y = 4 + cy * S;
    out += `<g transform="translate(${x} ${y})"><rect x="0" y="0" width="${S - 3}" height="${S - 3}" rx="6" fill="#fffaf0" stroke="#3b2a20" stroke-opacity=".35" stroke-width="1.5"/><svg width="${S - 3}" height="${S - 3}" viewBox="0 0 100 100">${dieFace(pip, ink[pip]).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>${slot === 'U' ? `<rect x="-1" y="-1" width="${S - 1}" height="${S - 1}" rx="7" fill="none" stroke="#3b2a20" stroke-width="2.4"/>` : ''}${slot === 'D' ? `<rect x="-1" y="-1" width="${S - 1}" height="${S - 1}" rx="7" fill="none" stroke="${ink[pip] ? INK[ink[pip]] : '#9b8a78'}" stroke-width="2.4" stroke-dasharray="4 3"/>` : ''}</g>`;
  }
  const lab = (slot, x, y, anchor = 'middle') => `<text x="${x}" y="${y}" class="net-lab" text-anchor="${anchor}">${t('game.dir' + slot)}</text>`;
  out += lab('N', 20 + S * 2 + 4, 4 + S * 0.6, 'start') + lab('W', 10, 4 + S * 1.6) + lab('E', 20 + S * 3 + 10, 4 + S * 1.6) + lab('S', 20 + S * 2 + 4, 4 + S * 2.6, 'start') + lab('D', 20 + S * 2 + 4, 4 + S * 3.6, 'start') + lab('U', 20 + S * 0.35, 4 + S * 0.45);
  // 「上」的標籤離中央格較遠，用一條短線指過去
  out += `<path d="M${20 + S * 0.62} ${4 + S * 0.55} L${20 + S - 1} ${4 + S - 1}" stroke="#3b2a20" stroke-width="2" stroke-linecap="round"/>`;
  return out + '</svg>';
}

// ---------- 開局 ----------
async function startCampaign(world, n) {
  let levels;
  try {
    levels = await loadWorld(world);
  } catch (e) {
    toast(t('common.loadFail'));
    return;
  }
  const lv = levels[n - 1];
  session = {
    mode: 'campaign', world, n, levelData: lv, diff: null,
    title: `${t('world.' + world)}・${t('game.level', { n })}`
  };
  beginSession();
}

async function startGenerated(mode, diff, seed, day) {
  // 先切到遊戲畫面顯示「產生題目中」
  session = { mode, diff, seed, day, world: 1 + DIFFICULTIES.indexOf(diff), levelData: null, loading: true };
  const own = session;
  if (screen !== 'game') go('game', { mode }); else rerender();
  try {
    const { level } = await work({ type: 'generate', diff, seed });
    if (session !== own) return;
    session.levelData = level;
    session.loading = false;
    beginSession(false);
  } catch (e) {
    if (session !== own) return;
    toast(t('common.loadFail'));
    backToMenu();
  }
}

function beginSession(navigate = true) {
  const s = session;
  s.board = parseLevel(s.levelData);
  s.state = createState(s.board);
  s.history = [];
  s.elapsed = 0;
  s.usedHint = false;
  s.hinting = false;
  s.hintsLeft = s.diff === 'tiny' || WORLD_DIFF[s.mode === 'campaign' ? s.world : 0] === 'tiny' ? Infinity : 3;
  s.busy = false;
  s.queued = null;
  s.optimal = s.levelData.optimal;
  s.finished = false;
  if (navigate && screen !== 'game') go('game', { mode: s.mode });
  else rerender();
  GA() && GA().start({ variant: s.mode, difficulty: s.diff || WORLD_DIFF[s.world] });
}

function leaveGame() {
  if (session && session.mode === 'random' && !session.finished && !session.loading && !session.replay) store.randomBreak();
  if (session && session.mode === 'campaign') lastCampaign = { world: session.world, seg: segOf(session.n) };
  session = null;
  boardView = null;
}

// ---------- 計時：每 10ms 一個 tick ----------
// 用實際經過的時間累加，計時器晚到也不會變慢；開視窗、切到背景、過關時停住
const TICK = 10;
let lastTick = performance.now();
const timeText = ms => (Math.floor(ms / TICK) * TICK / 1000).toFixed(2);

function showTime() {
  const el = $('.g-timer b');
  if (el && session) el.textContent = timeText(session.elapsed || 0);
}

setInterval(() => {
  const now = performance.now();
  const delta = now - lastTick;
  lastTick = now;
  if (langPending) syncLang();
  const s = session;
  if (!s || s.loading || !s.state || s.state.status === 'won' || document.hidden || anyModalOpen()) return;
  if (delta > 2000) return; // 電腦睡眠後醒來，不把睡著的時間算進去
  s.elapsed += delta;
  showTime();
}, TICK);
document.addEventListener('visibilitychange', () => { lastTick = performance.now(); });

// ---------- 遊戲畫面 ----------
function renderGame() {
  const s = session;
  const scr = h('section', { class: 'screen game' });
  if (!s) { go('home', {}, false); return; }
  scr.style.setProperty('--accent', WORLD_THEME[s.world].accent);
  const titleText = s.mode === 'campaign'
    ? `<b>${t('world.' + s.world)}</b><span>${t('diff.' + WORLD_DIFF[s.world])}・${t('game.level', { n: s.n })}${s.levelData && s.levelData.boss ? '・' + t('levels.boss') : ''}</span>`
    : `<b>${t(s.mode === 'daily' ? 'daily.title' : 'random.title')}</b><span>${t('diff.' + s.diff)}${s.mode === 'daily' ? '・' + s.day : ''}</span>`;
  const top = h('div', { class: 'g-top' });
  const back = h('button', { class: 'icon-btn back-btn', 'aria-label': t('game.pause') }, icon('pause'));
  back.addEventListener('click', () => { sfx('click'); if (session && session.loading) backToMenu(); else openPause(); });
  top.appendChild(back);
  top.appendChild(h('div', { class: 'g-title' }, titleText));
  top.appendChild(h('div', { class: 'g-stats', 'aria-live': 'polite' }));
  scr.appendChild(top);
  scr.appendChild(h('div', { class: 'g-timer', role: 'timer', 'aria-live': 'off' }, `<small>${t('common.time')}</small><b>${timeText(s.elapsed || 0)}</b>`));

  const stage = h('main', { class: 'g-stage' });
  const boardRoot = h('div', { class: 'board-root', role: 'application', 'aria-label': t('aria.board') });
  stage.appendChild(boardRoot);
  if (dpadOn()) scr.appendChild(makeRudder());
  scr.appendChild(stage);

  const tools = h('div', { class: 'g-tools' });
  const netBox = h('div', { class: 'net-box' + (store.settings.net ? '' : ' hidden') });
  netBox.innerHTML = `<div class="net-head"><b>${t('game.net')}</b><small>${t('game.netHelp')}</small></div><div class="net-art"></div>`;
  tools.appendChild(netBox);
  const acts = h('div', { class: 'g-actions' });
  const mk = (cls, ic, key, fn) => {
    const b = h('button', { class: 'tool-btn ' + cls, 'aria-label': t(key) }, icon(ic, 22) + `<span>${t(key)}</span>`);
    b.addEventListener('click', fn);
    acts.appendChild(b);
    return b;
  };
  mk('b-undo', 'undo', 'game.undo', undo);
  mk('b-restart', 'restart', 'game.restart', restart);
  mk('b-hint', 'bulb', 'game.hint', hint);
  tools.appendChild(acts);
  tools.appendChild(h('p', { class: 'g-tip' }, t('game.controls')));
  scr.appendChild(tools);
  app.appendChild(scr);

  if (s.loading) {
    boardRoot.innerHTML = `<div class="loading"><div class="spin-die">${dieFace(5, 1)}</div><p>${t('common.loading')}</p></div>`;
    acts.querySelectorAll('button').forEach(b => { b.disabled = true; });
    return;
  }
  const view = boardView = new BoardView(boardRoot);
  view.reduceMotion = store.settings.reduceMotion;
  view.build(s.board, s.state, s.world); // 立即建好，避免盤面還沒出來就收到操作
  refreshHud();
  bindBoardInput(stage);
  playBgm(s.world);
}

function refreshHud() {
  const s = session;
  if (!s || s.loading || !boardView || screen !== 'game') return;
  const stats = $('.g-stats');
  const done = countBits(s.state.mask);
  if (stats) {
    stats.innerHTML = `<span class="st"><small>${t('common.steps')}</small><b>${s.state.steps}</b></span>
      <span class="st"><small>${t('game.targets', { a: '', b: '' }).replace(/\s*\/\s*$/, '').trim()}</small><b>${done}/${s.board.targets.length}</b></span>
      ${s.diff === 'tiny' ? '' : `<span class="st par"><small>${t('common.best')}</small><b>${s.optimal}</b></span>`}`;
  }
  const net = $('.net-art');
  if (net) net.innerHTML = netSvg(s.state.at, s.state.ink);
  const undoB = $('.b-undo'), hintB = $('.b-hint'), rsB = $('.b-restart');
  if (undoB) undoB.disabled = !s.history.length;
  if (rsB) rsB.disabled = !s.history.length;
  if (hintB) {
    hintB.disabled = s.hinting || s.hintsLeft <= 0 || s.state.status !== 'playing';
    hintB.querySelector('span').textContent = s.hintsLeft === Infinity ? t('game.hint') : t('game.hintLeft', { n: s.hintsLeft });
  }
  if (store.settings.preview || s.hintsLeft === Infinity) boardView.showPreview(s.state);
  showFailBanner();
}

function countBits(m) { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; }

function showFailBanner() {
  const s = session;
  const old = $('.fail-banner');
  if (old) old.remove();
  if (!s || s.state.status !== 'failed') return;
  // 骰子在下半部時橫幅改放上面，才看得到失敗的位置
  const b = h('div', { class: 'fail-banner' + (s.state.y >= s.board.h / 2 ? ' at-top' : ''), role: 'alert' }, `<b>${t(s.state.fail === 'hole' ? 'game.failHole' : 'game.failCarpet')}</b><small>${t('game.failTip')}</small>`);
  const row = h('div', { class: 'fb-row' });
  const u = h('button', { class: 'btn primary' }, icon('undo', 20) + `<span>${t('game.undo')}</span>`);
  u.addEventListener('click', undo);
  const r = h('button', { class: 'btn' }, icon('restart', 20) + `<span>${t('game.restart')}</span>`);
  r.addEventListener('click', restart);
  row.append(u, r);
  b.appendChild(row);
  $('.g-stage').appendChild(b);
  u.focus({ preventScroll: true });
}

// ---------- 操作 ----------
function tryMove(dir) {
  const s = session;
  if (!s || s.loading || !boardView || s.state.status !== 'playing' || anyModalOpen()) return;
  unlockAudio();
  if (s.busy) { s.queued = dir; return; }
  const prev = s.state;
  const r = move(s.board, prev, dir);
  boardView.clearHints();
  if (!r.moved) {
    s.busy = true;
    boardView.animate(prev, r.events, prev, sfx).then(() => {
      s.busy = false;
      if (session !== s) return;
      refreshHud(); // 撞牆後把方向預覽補回來
      flushQueue();
    });
    return;
  }
  s.history.push(prev);
  s.state = r.state;
  s.busy = true;
  refreshHudLight();
  boardView.animate(prev, r.events, r.state, sfx).then(() => {
    if (session !== s) return;
    s.busy = false;
    refreshHud();
    if (s.state.status === 'won') onWin();
    else flushQueue();
  });
}

function refreshHudLight() {
  const st = $('.g-stats .st b');
  if (st && session) st.textContent = session.state.steps;
}

function flushQueue() {
  const s = session;
  if (s && s.queued) { const d = s.queued; s.queued = null; tryMove(d); }
}

function undo() {
  const s = session;
  if (!s || s.loading || !s.history.length || s.busy || s.state.status === 'won') return;
  sfx('undo');
  s.state = s.history.pop();
  boardView.clearHints();
  boardView.sync(s.state, true);
  refreshHud();
}

function restart() {
  const s = session;
  if (!s || s.loading || s.busy || s.state.status === 'won') return;
  if (!s.history.length) return;
  sfx('undo');
  s.state = createState(s.board);
  s.history = [];
  s.elapsed = 0;
  showTime();
  boardView.clearHints();
  boardView.sync(s.state, true);
  refreshHud();
}

async function hint() {
  const s = session;
  if (!s || s.loading || s.busy || s.hinting || s.hintsLeft <= 0 || s.state.status !== 'playing') return;
  s.hinting = true;
  const hb = $('.b-hint');
  if (hb) { hb.disabled = true; hb.querySelector('span').textContent = t('game.solving'); }
  try {
    const st = cloneState(s.state);
    const { res } = await work({ type: 'solve', level: s.levelData, state: st });
    s.hinting = false;
    if (session !== s || s.state.steps !== st.steps || s.state.x !== st.x || s.state.y !== st.y) { refreshHud(); return; }
    if (res.solvable && res.path.length) {
      if (s.hintsLeft !== Infinity) s.hintsLeft -= 1;
      s.usedHint = true;
      sfx('hint');
      refreshHud();
      boardView.showHint(res.path[0]);
    } else {
      refreshHud();
      toast(t('game.failTip'));
    }
  } catch (e) {
    s.hinting = false;
    refreshHud();
  }
}

function bindBoardInput(stage) {
  let start = null;
  stage.addEventListener('pointerdown', e => {
    if (start || !e.isPrimary || e.button !== 0 || e.target.closest('button')) return;
    stage.setPointerCapture(e.pointerId);
    unlockAudio();
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, tile: e.target.closest('.tile, .target, .preview, .hint, .mark') };
  });
  stage.addEventListener('pointerup', e => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    const dist = Math.hypot(dx, dy);
    const st = start;
    start = null;
    if (dist >= 22) {
      tryMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N'));
      return;
    }
    // 點相鄰格
    const el = st.tile || document.elementFromPoint(e.clientX, e.clientY)?.closest('.tile, .target, .preview, .hint');
    if (!el || !session) return;
    const x = Math.floor(parseFloat(el.style.left.match(/calc\(([-\d.]+)/)?.[1] ?? el.dataset.x));
    const y = Math.floor(parseFloat(el.style.top.match(/calc\(([-\d.]+)/)?.[1] ?? el.dataset.y));
    const s = session.state;
    for (const d of DIRS) {
      const [ddx, ddy] = DELTA[d];
      if (s.x + ddx === x && s.y + ddy === y) { tryMove(d); return; }
    }
  });
  stage.addEventListener('lostpointercapture', e => {
    if (start?.id === e.pointerId) start = null;
  });
}

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || anyModalOpen() || document.querySelector('.dropdown')) return;
  if (screen !== 'game' || !session) return;
  const k = e.key.toLowerCase();
  const map = { arrowup: 'N', w: 'N', arrowdown: 'S', s: 'S', arrowleft: 'W', a: 'W', arrowright: 'E', d: 'E' };
  // 瀏覽器快捷鍵（Ctrl+R、Ctrl+S…）不攔截，只留 Ctrl／Cmd+Z 撤銷
  if ((e.ctrlKey || e.metaKey || e.altKey) && !(k === 'z' && !e.altKey)) return;
  if (map[k]) { e.preventDefault(); tryMove(map[k]); return; }
  if (k === 'z') { e.preventDefault(); undo(); return; }
  if (k === 'r') { e.preventDefault(); restart(); return; }
  if (k === 'h') { e.preventDefault(); hint(); return; }
  if (k === 'escape') { e.preventDefault(); if (session.loading) backToMenu(); else openPause(); }
});

// ---------- 方向舵（手機用）：按住往一個方向推就滾，按著不放會連續滾 ----------
function makeRudder() {
  const wrap = h('div', { class: 'rudder', role: 'group', 'aria-label': t('game.rudder') });
  wrap.innerHTML = `<svg class="rd-base" viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="100" cy="100" r="96" fill="#fffaf0" stroke="#3b2a20" stroke-width="6"/>
    <circle cx="100" cy="100" r="62" fill="none" stroke="#3b2a20" stroke-opacity=".12" stroke-width="2" stroke-dasharray="5 7"/>
    ${[0, 90, 180, 270].map(r => `<g transform="rotate(${r} 100 100)"><path class="rd-arrow" data-r="${r}" d="M100 14 L126 46 H112 V62 H88 V46 H74 Z" fill="#3b2a20"/></g>`).join('')}
  </svg><div class="rd-knob" aria-hidden="true"></div>`;
  for (const d of DIRS) {
    const b = h('button', { class: 'rd-btn rd-' + d, 'aria-label': t('aria.dir.' + d) });
    b.addEventListener('click', e => { if (e.detail === 0) tryMove(d); }); // 鍵盤／讀屏用
    wrap.appendChild(b);
  }
  const knob = wrap.querySelector('.rd-knob');
  let active = null;
  const dirAt = e => {
    const r = wrap.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const dist = Math.hypot(dx, dy);
    const max = r.width / 2;
    const k = Math.min(1, dist / max) * 0.42;
    knob.style.transform = `translate(${dist ? dx / dist * k * r.width : 0}px, ${dist ? dy / dist * k * r.width : 0}px)`;
    if (dist < r.width * 0.12) return null; // 中間是死區
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
  };
  const light = d => wrap.querySelectorAll('.rd-arrow').forEach(a => a.classList.toggle('on', d && +a.dataset.r === { N: 0, E: 90, S: 180, W: 270 }[d]));
  const fire = () => {
    if (!active || !active.dir) return;
    tryMove(active.dir);
    if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) { /* 不支援就略過 */ }
  };
  const stop = () => {
    if (!active) return;
    clearTimeout(active.timer);
    active = null;
    knob.style.transform = '';
    light(null);
    wrap.classList.remove('held');
  };
  const schedule = first => {
    clearTimeout(active.timer);
    active.timer = setTimeout(() => {
      if (!wrap.isConnected) { stop(); return; } // 按著時換了畫面，不要繼續滾
      if (active) { fire(); schedule(false); }
    }, first ? 420 : 260);
  };
  wrap.addEventListener('pointerdown', e => {
    e.preventDefault();
    e.stopPropagation();
    if (active) return; // 已經有一根手指按著
    unlockAudio();
    wrap.setPointerCapture(e.pointerId);
    active = { id: e.pointerId, dir: dirAt(e), timer: 0 };
    wrap.classList.add('held');
    light(active.dir);
    fire();
    schedule(true);
  });
  wrap.addEventListener('pointermove', e => {
    if (!active || e.pointerId !== active.id) return;
    const d = dirAt(e);
    if (d !== active.dir) {
      active.dir = d;
      light(d);
      if (d) { fire(); schedule(true); }
    }
  });
  const release = e => { if (active && e.pointerId === active.id) stop(); };
  wrap.addEventListener('pointerup', release);
  wrap.addEventListener('pointercancel', release);
  wrap.addEventListener('lostpointercapture', release);
  return wrap;
}

// ---------- 暫停 ----------
function openPause() {
  if (!session || session.loading || session.finished || anyModalOpen()) return;
  const body = h('div', { class: 'pause-body' });
  const mk = (cls, key, ic, fn) => {
    const b = h('button', { class: 'btn ' + cls }, icon(ic, 20) + `<span>${t(key)}</span>`);
    b.addEventListener('click', () => { if (!pauseModal) return; sfx('click'); pauseModal.close('action'); fn(); });
    body.appendChild(b);
  };
  mk('primary', 'pause.resume', 'arrowUp', () => {});
  mk('', 'pause.restart', 'restart', () => restart());
  mk('', 'pause.levels', 'grid', () => backToMenu());
  mk('', 'common.home', 'home', () => goHome());
  pauseModal = openModal({ title: t('pause.title'), body, className: 'pause', onClose: () => { pauseModal = null; } });
}

function backToMenu() {
  // 遊戲畫面一定是從選單進來的：上一頁就是對應的選關／難度清單
  if (navDepth > 1) { history.back(); return; }
  const s = session;
  if (s && s.mode === 'campaign') go('levels', { world: s.world, seg: segOf(s.n) });
  else go(s ? s.mode : 'home');
}

function goHome() {
  // 回到首頁：退回首頁那一筆歷史，首頁再按上一頁就回遊戲大廳
  if (navDepth > 0) history.go(-navDepth);
  else go('home', {}, false);
}

// ---------- 過關 ----------
function onWin() {
  const s = session;
  s.finished = true;
  sfx('win');
  const steps = s.state.steps;
  let stars = starsFor(steps, s.optimal);
  if (s.usedHint) stars = Math.min(stars, 2);
  const extra = [];
  let isBest = false;
  if (s.mode === 'campaign') {
    const wasWorldOpen = s.world < WORLDS.length && worldUnlocked(s.world + 1);
    const r = store.recordLevel(s.levelData.id, steps, stars);
    isBest = r.isBest;
    if (s.levelData.boss && store.giveSticker(s.world, segOf(s.n))) {
      extra.push(`<div class="res-sticker">${sticker(s.world, segOf(s.n), true, 72)}<b>${t('result.sticker')}</b></div>`);
    }
    if (s.world < WORLDS.length && !wasWorldOpen && worldUnlocked(s.world + 1)) extra.push(`<p class="res-note">${t('result.worldOpen', { world: t('world.' + (s.world + 1)) })}</p>`);
  } else if (s.mode === 'random') {
    if (!s.replay) store.randomClear(s.diff); // 重玩同一題不重複計數
    extra.push(`<p class="res-note">${t('result.streak', { n: store.random.streak })}</p>`);
  } else if (s.mode === 'daily') {
    store.dailyClear(s.day, s.diff, steps);
    extra.push(`<p class="res-note">${t('result.dailyDone', { diff: t('diff.' + s.diff) })}</p>`);
  }
  if (s.usedHint && s.diff !== 'tiny') extra.push(`<p class="res-note muted">${t('result.hintUsed')}</p>`);
  GA() && GA().end({ result: 'win', score: steps });

  setTimeout(() => {
    if (session !== s) return;
    closeAllModals('nav');
    const body = h('div', { class: 'result' });
    const titleId = 'res-title';
    const card = h('div', { class: 'res-card', 'data-result-share': '', 'aria-labelledby': titleId });
    const label = s.mode === 'campaign' ? `${worldLabel(s.world)}・${t('game.level', { n: s.n })}` : `${t(s.mode === 'daily' ? 'daily.title' : 'random.title')}・${t('diff.' + s.diff)}${s.mode === 'daily' ? '・' + s.day : ''}`;
    card.innerHTML = `<div class="res-stamp">${stampShape(1, 70)}</div>
      <h2 id="${titleId}" class="res-title">${t('result.clear')}</h2>
      <p class="res-label">${label}</p>
      ${s.diff === 'tiny' ? '' : `<div class="res-stars">${[1, 2, 3].map(k => `<span class="rs ${stars >= k ? 'on' : ''}" style="--d:${k * 0.15}s">${starIcon(stars >= k, 46)}</span>`).join('')}</div>`}
      <div class="res-nums"><span><small>${t('common.steps')}</small><b>${steps}</b></span>${s.diff === 'tiny' ? '' : `<span><small>${t('common.best')}</small><b>${s.optimal}</b></span>`}<span><small>${t('common.time')}</small><b class="res-time">${timeText(s.elapsed)}</b></span></div>
      ${isBest ? `<p class="res-best">${t('result.newBest')}</p>` : ''}
      ${extra.join('')}`;
    body.appendChild(card);
    const acts = h('div', { class: 'res-actions' });
    const mk = (cls, key, ic, fn) => {
      const b = h('button', { class: 'btn ' + cls }, icon(ic, 20) + `<span>${t(key)}</span>`);
      b.addEventListener('click', () => { if (!resultModal) return; sfx('click'); resultModal.close('action'); fn(); });
      acts.appendChild(b);
      return b;
    };
    if (s.mode === 'campaign') {
      const next = s.n < PER_WORLD ? s.n + 1 : null;
      if (next) mk('primary', 'result.next', 'arrowUp', () => startCampaign(s.world, next)).setAttribute('data-autofocus', '');
      mk(next ? '' : 'primary', 'result.again', 'restart', () => startCampaign(s.world, s.n));
      mk('', 'result.levels', 'grid', () => backToMenu());
    } else if (s.mode === 'random') {
      mk('primary', 'result.newPuzzle', 'dice', () => startGenerated('random', s.diff, (Math.random() * 2 ** 31) >>> 0)).setAttribute('data-autofocus', '');
      mk('', 'result.again', 'restart', () => { session = { ...s, replay: true }; beginSession(false); });
      mk('', 'result.levels', 'list', () => backToMenu());
    } else {
      mk('primary', 'result.levels', 'calendar', () => backToMenu()).setAttribute('data-autofocus', '');
      mk('', 'result.again', 'restart', () => { session = { ...s }; beginSession(false); });
    }
    mk('', 'common.home', 'home', () => goHome());
    resultModal = openModal({ body, footer: acts, className: 'result-layer', closable: false, labelledBy: titleId, onClose: () => { resultModal = null; } });
    // 動態加入的分享按鈕需要重新掃描
  }, 450);
}

// ---------- 設定 ----------
function openSettings() {
  const st = store.settings;
  const body = h('div', { class: 'settings' });
  const apply = () => {
    setAudioSettings(store.settings);
    if (boardView) { boardView.reduceMotion = store.settings.reduceMotion; }
    document.body.classList.toggle('reduce-motion', store.settings.reduceMotion);
  };
  const audioRow = (key, volKey, label) => {
    const box = h('div', { class: 'set-group' });
    const sw = switchControl(label, st[key], v => { store.setSetting(key, v); unlockAudio(); apply(); });
    const sl = sliderControl(label, st[volKey], v => { store.setSetting(volKey, v); apply(); });
    box.append(sw, sl);
    return box;
  };
  body.appendChild(audioRow('bgm', 'bgmVol', t('settings.bgm')));
  body.appendChild(audioRow('sfx', 'sfxVol', t('settings.sfx')));
  const g = h('div', { class: 'set-group' });
  const rerenderGame = () => { if (screen === 'game' && session && !session.loading) refreshGameChrome(); };
  g.appendChild(switchControl(t('settings.net'), st.net, v => { store.setSetting('net', v); rerenderGame(); }));
  g.appendChild(switchControl(t('settings.preview'), st.preview, v => { store.setSetting('preview', v); rerenderGame(); }, t('settings.previewSub')));
  g.appendChild(switchControl(t('settings.dpad'), dpadOn(), v => { store.setSetting('dpad', v); rerenderGame(); }));
  g.appendChild(switchControl(t('settings.motion'), st.reduceMotion, v => { store.setSetting('reduceMotion', v); apply(); }));
  body.appendChild(g);
  const langRow = h('div', { class: 'set-row' });
  langRow.innerHTML = `<div class="set-label"><span>${t('settings.language')}</span></div>`;
  const seg = h('div', { class: 'seg-btns', role: 'radiogroup', 'aria-label': t('settings.language') });
  for (const l of LANGS) {
    const b = h('button', { class: 'seg-btn' + (getLang() === l ? ' on' : ''), role: 'radio', 'aria-checked': String(getLang() === l) }, t('lang.' + l));
    b.addEventListener('click', () => { modal.close(); changeLang(l); openSettings(); });
    seg.appendChild(b);
  }
  langRow.appendChild(seg);
  body.appendChild(langRow);
  const reset = h('button', { class: 'btn reset-btn' }, icon('restart', 18) + `<span>${t('settings.reset')}</span>`);
  reset.addEventListener('click', () => { store.resetSettings(); apply(); modal.close(); rerenderGame(); openSettings(); });
  body.appendChild(reset);
  const modal = openModal({ title: t('settings.title'), body, className: 'settings-layer', onClose: () => { settingsModal = null; } });
  settingsModal = modal;
}

// 設定改變時只重畫遊戲畫面的外框，保留盤面狀態
function refreshGameChrome() {
  rerender();
}

// ---------- 啟動 ----------
function boot() {
  const lang = detectLang(store.settings.lang);
  setLang(lang);
  setAudioSettings(store.settings);
  document.body.classList.toggle('reduce-motion', store.settings.reduceMotion);
  mountChrome();
  history.replaceState({ root: true }, '');
  history.pushState({ screen: 'home', depth: 0 }, '');
  rerender();
  const unlock = () => { unlockAudio(); };
  document.addEventListener('pointerdown', unlock, { once: true });
  document.addEventListener('keydown', unlock, { once: true });
  // 測試用：?play=1-5 直接開關卡
  const q = new URLSearchParams(location.search);
  if (q.get('play')) {
    const [w, n] = q.get('play').split('-').map(Number);
    if (w && n) startCampaign(w, n);
  }
  window.__dice = { get session() { return session; }, tryMove, store, go, startCampaign, startGenerated, undo };
}

boot();
applyDom(document);
