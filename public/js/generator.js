// 關卡產生器：隨機盤面 → 隨機走一段路 → 把顏料蓋過的格子設成目標 → 解答器量最佳步數
// 因為目標是沿著實際走得通的路線挑出來的，產生的關卡一定有解。
import {
  parseLevel, createState, move, DIRS, RED, BLUE, mulberry32, TILE
} from './rules.js';
import { solve } from './solver.js';

export const MECHS = ['holes', 'ice', 'dual', 'pools', 'wash', 'arrows'];

const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const randInt = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));

function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 產生單一關卡；失敗回傳 null
// p: { w, h, targets:[min,max], steps:[min,max], mechs:Set, require: 機制名或 null, rocks: 0~1 }
export function tryGenerate(p, rng) {
  const { w, h } = p;
  const grid = Array.from({ length: h }, () => Array(w).fill(TILE.FLOOR));
  const start = [randInt(rng, 0, w - 1), randInt(rng, 0, h - 1)];
  const isStart = (x, y) => x === start[0] && y === start[1];
  const freeCells = () => {
    const out = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!isStart(x, y) && grid[y][x] === TILE.FLOOR) out.push([x, y]);
    }
    return shuffle(rng, out);
  };
  const area = w * h;
  const place = (ch, count) => {
    const cells = freeCells();
    for (let i = 0; i < count && i < cells.length; i++) grid[cells[i][1]][cells[i][0]] = ch;
  };

  place(TILE.ROCK, Math.round(area * (p.rocks ?? 0.1) * (0.6 + rng() * 0.8)));
  const m = p.mechs;
  if (m.has('holes')) place(TILE.HOLE, Math.max(1, Math.round(area * (0.04 + rng() * 0.05))));
  if (m.has('ice')) {
    const strips = randInt(rng, 1, Math.max(1, Math.round(area / 18)));
    for (let k = 0; k < strips; k++) {
      const horiz = rng() < 0.5;
      const len = randInt(rng, 2, Math.min(4, (horiz ? w : h) - 1));
      const sx = randInt(rng, 0, horiz ? w - len : w - 1);
      const sy = randInt(rng, 0, horiz ? h - 1 : h - len);
      for (let i = 0; i < len; i++) {
        const x = horiz ? sx + i : sx;
        const y = horiz ? sy : sy + i;
        if (!isStart(x, y)) grid[y][x] = TILE.ICE;
      }
    }
  }
  if (m.has('pools')) {
    const n = randInt(rng, 1, 2);
    for (let i = 0; i < n; i++) place(m.has('dual') && rng() < 0.5 ? TILE.BLUE_POOL : (m.has('dual') ? TILE.RED_POOL : pick(rng, [TILE.RED_POOL, TILE.BLUE_POOL])), 1);
  }
  if (m.has('wash')) {
    place(TILE.WASH, randInt(rng, 1, 2));
    place(TILE.CARPET, Math.max(2, Math.round(area * (0.08 + rng() * 0.08))));
  }
  if (m.has('arrows')) {
    const n = Math.max(2, Math.round(area * (0.06 + rng() * 0.06)));
    const cells = freeCells();
    for (let i = 0; i < n && i < cells.length; i++) grid[cells[i][1]][cells[i][0]] = pick(rng, ['^', 'v', '<', '>']);
  }

  // 顏料面：一般一面紅色；雙色多一面藍；顏料池關卡也可能一開始沒有藍色
  const pips = shuffle(rng, [2, 3, 4, 5, 1]);
  const ink = [[pips[0], RED]];
  if (m.has('dual')) ink.push([pips[1], BLUE]);
  if (m.has('wash') && rng() < 0.6) ink.push([pips[2], m.has('dual') ? pick(rng, [RED, BLUE]) : RED]);

  const level = { grid: grid.map(r => r.join('')), start, ink };
  let board = parseLevel(level);

  // 隨機走：避開失敗，記下顏料壓到地板的位置
  let s = createState(board);
  const cand = new Map();
  const walkLen = Math.round(p.steps[1] * (1.6 + rng()));
  let last = null;
  for (let i = 0; i < walkLen; i++) {
    const opts = shuffle(rng, DIRS.slice()).filter(d => {
      const r = move(board, s, d);
      return r.moved && r.state.status !== 'failed';
    });
    if (!opts.length) break;
    // 少走回頭路，路線比較長
    const back = { N: 'S', S: 'N', E: 'W', W: 'E' }[last];
    const d = opts.length > 1 && opts[0] === back ? opts[1] : opts[0];
    s = move(board, s, d).state;
    last = d;
    const c = s.ink[s.at.D];
    if (c && board.grid[s.y][s.x] === TILE.FLOOR && !(s.x === start[0] && s.y === start[1])) {
      cand.set(s.x + ',' + s.y, { x: s.x, y: s.y, c, order: i });
    }
  }
  const list = [...cand.values()];
  if (list.length < p.targets[0]) return null;
  // 偏好走得比較後面的位置，目標才會散開
  list.sort((a, b) => b.order - a.order + (rng() - 0.5) * walkLen * 0.6);
  const k = Math.min(list.length, randInt(rng, p.targets[0], p.targets[1]));
  const chosen = list.slice(0, k);
  if (m.has('dual') && k >= 2) {
    const colors = new Set(chosen.map(t => t.c));
    if (colors.size < 2) {
      const other = list.find(t => !chosen.includes(t) && !colors.has(t.c));
      if (!other) return null;
      chosen[chosen.length - 1] = other;
    }
  }
  for (const t of chosen) grid[t.y][t.x] = t.c === RED ? TILE.RED_T : TILE.BLUE_T;
  level.grid = grid.map(r => r.join(''));
  board = parseLevel(level);

  const res = solve(board, createState(board), p.maxNodes || 250000);
  if (!res.solvable) return null;
  if (res.optimal < p.steps[0] || res.optimal > p.steps[1]) return null;

  // 新機制要真的有作用：把它拿掉後若一樣走得完、而且不更長，就不要這一題
  if (p.require) {
    const strip = stripMech(level, p.require);
    if (strip) {
      const sb = parseLevel(strip);
      const r2 = solve(sb, createState(sb), p.maxNodes || 250000);
      if (r2.solvable && r2.optimal <= res.optimal) return null;
    }
  }
  level.optimal = res.optimal;
  level.solution = res.path.join('');
  return level;
}

function stripMech(level, mech) {
  const map = {
    ice: { i: '.' },
    pools: { R: '.', B: '.' },
    wash: { w: '.', c: '.' },
    arrows: { '^': '.', 'v': '.', '<': '.', '>': '.' },
    holes: { o: '.' }
  }[mech];
  if (!map) return null;
  return { ...level, grid: level.grid.map(r => r.split('').map(ch => map[ch] || ch).join('')) };
}

export function generate(p, seed, maxTries = 400) {
  const rng = mulberry32(seed);
  for (let i = 0; i < maxTries; i++) {
    const lv = tryGenerate(p, rng);
    if (lv) return lv;
  }
  return null;
}

// 隨機挑戰／每日挑戰的五段難度
export const DIFFICULTIES = ['tiny', 'easy', 'normal', 'hard', 'myth'];

export function difficultyParams(diff, rng) {
  switch (diff) {
    case 'tiny': return { w: 4, h: 4, targets: [1, 2], steps: [2, 5], mechs: new Set(), rocks: 0.08 };
    case 'easy': return { w: 5, h: 5, targets: [2, 3], steps: [5, 10], mechs: new Set(['holes']), rocks: 0.1 };
    case 'normal': {
      const one = rng() < 0.5 ? 'ice' : 'dual';
      return { w: 6, h: 6, targets: [3, 4], steps: [10, 16], mechs: new Set(['holes', one]), require: one === 'ice' ? 'ice' : null, rocks: 0.1 };
    }
    case 'hard': {
      const two = shuffle(rng, ['ice', 'dual', 'pools', 'wash', 'arrows']).slice(0, 2);
      return { w: 7, h: 7, targets: [4, 6], steps: [16, 24], mechs: new Set(['holes', ...two]), rocks: 0.1, maxNodes: 300000 };
    }
    default: {
      const three = shuffle(rng, ['ice', 'dual', 'pools', 'wash', 'arrows']).slice(0, 3);
      return { w: 8, h: 8, targets: [5, 7], steps: [24, 40], mechs: new Set(['holes', ...three]), rocks: 0.1, maxNodes: 400000 };
    }
  }
}

export function generateByDifficulty(diff, seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  for (let round = 0; round < 12; round++) {
    const p = difficultyParams(diff, rng);
    const lv = generate(p, (seed + round * 7919) >>> 0, 60);
    if (lv) return { ...lv, mechs: [...p.mechs] };
  }
  // 保底：退一階的參數一定很快產生
  const fallback = difficultyParams(diff === 'myth' ? 'hard' : 'easy', rng);
  return { ...generate(fallback, seed, 400), mechs: [...fallback.mechs] };
}
