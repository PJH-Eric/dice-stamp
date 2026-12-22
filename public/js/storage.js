// 本機紀錄（localStorage，全部 try/catch，壞掉或被停用也能玩）
import { PER_WORLD } from './campaign.js';

const KEY = 'dicestamp:v1';
const CAMPAIGN = 2; // 闖關題目的版本：1＝舊 300 關，2＝500 關（5 段難度各 100 關）

export const DEFAULT_SETTINGS = {
  bgm: true, bgmVol: 0.5, sfx: true, sfxVol: 0.8,
  net: true, preview: false, dpad: null, reduceMotion: false, lang: null
};

function blank() {
  return {
    settings: { ...DEFAULT_SETTINGS },
    campaign: CAMPAIGN,
    levels: {},          // '1-1': { stars, best }
    stickers: {},        // '1-0': true（世界-段）
    random: { cleared: {}, streak: 0, bestStreak: 0 },
    daily: { done: {}, lastDay: null, streak: 0 } // done['2026-12-21:easy'] = steps
  };
}

let data = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const d = JSON.parse(raw);
    const b = blank();
    // 舊 300 關的題目已經換掉，成績對不上新關卡：移到 oldCampaign 保存，闖關從頭開始
    if (d.campaign !== CAMPAIGN) {
      d.oldCampaign = { levels: d.levels || {}, stickers: d.stickers || {} };
      d.levels = {};
      d.stickers = {};
      d.campaign = CAMPAIGN;
    }
    return {
      ...b, ...d,
      settings: { ...b.settings, ...(d.settings || {}) },
      random: { ...b.random, ...(d.random || {}) },
      daily: { ...b.daily, ...(d.daily || {}) }
    };
  } catch (e) {
    return blank();
  }
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 存不了也不影響遊玩 */ }
}

// 方向舵：沒設定過時，觸控裝置預設開啟
export function dpadOn() {
  const v = data.settings.dpad;
  if (v === true || v === false) return v;
  try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
}

export const store = {
  get settings() { return data.settings; },
  setSetting(k, v) { data.settings[k] = v; save(); },
  resetSettings() { data.settings = { ...DEFAULT_SETTINGS, lang: data.settings.lang }; save(); },
  level(id) { return data.levels[id] || null; },
  recordLevel(id, steps, stars) {
    const prev = data.levels[id];
    const isBest = !prev || steps < prev.best;
    data.levels[id] = { stars: Math.max(stars, prev ? prev.stars : 0), best: prev ? Math.min(prev.best, steps) : steps };
    save();
    return { isBest: isBest && !!prev, first: !prev };
  },
  worldStars(world) {
    let s = 0, c = 0;
    for (let n = 1; n <= PER_WORLD; n++) {
      const r = data.levels[`${world}-${n}`];
      if (r) { s += r.stars; c++; }
    }
    return { stars: s, cleared: c };
  },
  hasSticker(world, seg) { return !!data.stickers[`${world}-${seg}`]; },
  giveSticker(world, seg) {
    const k = `${world}-${seg}`;
    if (data.stickers[k]) return false;
    data.stickers[k] = true;
    save();
    return true;
  },
  stickerCount() { return Object.keys(data.stickers).length; },
  get random() { return data.random; },
  randomClear(diff) {
    data.random.cleared[diff] = (data.random.cleared[diff] || 0) + 1;
    data.random.streak += 1;
    data.random.bestStreak = Math.max(data.random.bestStreak, data.random.streak);
    save();
  },
  randomBreak() { if (data.random.streak) { data.random.streak = 0; save(); } },
  get daily() { return data.daily; },
  dailyResult(day, diff) { return data.daily.done[`${day}:${diff}`] ?? null; },
  dailyClear(day, diff, steps) {
    const k = `${day}:${diff}`;
    if (data.daily.done[k] != null) return false; // 只記第一次
    data.daily.done[k] = steps;
    const last = data.daily.lastDay;
    // 跨過午夜才完成昨天的題目時，不能把連續天數往回改
    if (!last || day > last) {
      data.daily.streak = last && dayDiff(last, day) === 1 ? data.daily.streak + 1 : 1;
      data.daily.lastDay = day;
    }
    save();
    return true;
  },
  dailyCount() { return Object.keys(data.daily.done).length; },
  // 目前連續天數（今天或昨天有完成才算還在連續）
  dailyStreak(today) {
    const last = data.daily.lastDay;
    if (!last) return 0;
    return dayDiff(last, today) <= 1 ? data.daily.streak : 0;
  },
  _reset() { data = blank(); save(); }
};

function dayDiff(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

// 台北時間的日期字串
export function taipeiDay(now = Date.now()) {
  return new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
}
