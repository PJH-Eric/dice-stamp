// 骰子蓋印章：規則核心（純資料，瀏覽器與 Node 共用，不碰畫面）
// 座標：x 往東、y 往南；方向 N/S/E/W 為平面，U/D 為上下。

export const DIRS = ['N', 'E', 'S', 'W'];
export const DELTA = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
export const VEC = { E: [1, 0, 0], W: [-1, 0, 0], S: [0, 1, 0], N: [0, -1, 0], U: [0, 0, 1], D: [0, 0, -1] };
export const FACE_SLOTS = ['U', 'D', 'N', 'S', 'E', 'W'];
export const ARROW_DIR = { '^': 'N', 'v': 'S', '>': 'E', '<': 'W' };

// 顏色：0 無、1 紅（貓掌）、2 藍（星星）
export const RED = 1;
export const BLUE = 2;

// 地形字元
// . 地板  # 石頭  o 坑洞  r 紅目標  b 藍目標  i 冰面
// R 紅顏料池  B 藍顏料池  w 洗澡池  c 白地毯  ^ v < > 單行箭頭
export const TILE = {
  FLOOR: '.', ROCK: '#', HOLE: 'o', RED_T: 'r', BLUE_T: 'b', ICE: 'i',
  RED_POOL: 'R', BLUE_POOL: 'B', WASH: 'w', CARPET: 'c'
};

// 標準骰子：1 朝上、2 朝北、3 朝東（對面相加為 7）
export function standardOrientation() {
  return { U: 1, D: 6, N: 2, S: 5, E: 3, W: 4 };
}

// 翻滾一格後的方位（上方那面倒向移動方向）
export function rollOrientation(at, dir) {
  const o = { ...at };
  if (dir === 'E') { o.E = at.U; o.D = at.E; o.W = at.D; o.U = at.W; }
  else if (dir === 'W') { o.W = at.U; o.D = at.W; o.E = at.D; o.U = at.E; }
  else if (dir === 'N') { o.N = at.U; o.D = at.N; o.S = at.D; o.U = at.S; }
  else if (dir === 'S') { o.S = at.U; o.D = at.S; o.N = at.D; o.U = at.N; }
  return o;
}

// 某一面（點數）目前朝哪個方向
export function slotOf(at, pip) {
  for (const k of FACE_SLOTS) if (at[k] === pip) return k;
  return null;
}

export function parseLevel(level) {
  const grid = level.grid.map(row => row.split(''));
  const h = grid.length;
  const w = grid[0].length;
  const targets = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = grid[y][x];
      if (t === TILE.RED_T) targets.push({ x, y, color: RED });
      else if (t === TILE.BLUE_T) targets.push({ x, y, color: BLUE });
    }
  }
  const ink = [0, 0, 0, 0, 0, 0, 0]; // 以點數 1～6 為索引
  for (const [pip, color] of level.ink) ink[pip] = color;
  return { w, h, grid, targets, start: { x: level.start[0], y: level.start[1] }, ink };
}

export function tileAt(board, x, y) {
  if (x < 0 || y < 0 || x >= board.w || y >= board.h) return null;
  return board.grid[y][x];
}

export function createState(board) {
  return {
    x: board.start.x,
    y: board.start.y,
    at: standardOrientation(),
    ink: board.ink.slice(),
    mask: 0,
    steps: 0,
    status: 'playing', // playing | won | failed
    fail: null,        // hole | carpet
    marks: []          // 地板上的裝飾印子 {x,y,color}
  };
}

export function cloneState(s) {
  return { ...s, at: { ...s.at }, ink: s.ink.slice(), marks: s.marks.slice() };
}

export function bottomColor(state) {
  return state.ink[state.at.D] || 0;
}

export function isWon(board, mask) {
  return board.targets.length > 0 && mask === (1 << board.targets.length) - 1;
}

function targetIndex(board, x, y) {
  for (let i = 0; i < board.targets.length; i++) {
    if (board.targets[i].x === x && board.targets[i].y === y) return i;
  }
  return -1;
}

// 能不能朝 dir 動（不能時骰子原地晃一下、不算步數）
export function canMove(board, state, dir) {
  if (state.status !== 'playing') return false;
  const here = tileAt(board, state.x, state.y);
  if (ARROW_DIR[here] && ARROW_DIR[here] !== dir) return false;
  const [dx, dy] = DELTA[dir];
  const t = tileAt(board, state.x + dx, state.y + dy);
  return t !== null && t !== TILE.ROCK;
}

// 執行一步；回傳 { state, events }，events 給畫面播動畫與音效
// events: {type:'roll',from,to,dir} {type:'slide',from,to,dir} {type:'stamp',x,y,color,target}
//         {type:'mark',x,y,color} {type:'paint',color} {type:'wash'} {type:'fail',reason} {type:'win'}
export function move(board, prev, dir, opts = {}) {
  if (!canMove(board, prev, dir)) return { state: prev, events: [{ type: 'bump', dir }], moved: false };
  const s = opts.mutate ? prev : cloneState(prev);
  const events = [];
  const [dx, dy] = DELTA[dir];
  const from = { x: s.x, y: s.y };
  s.x += dx; s.y += dy;
  s.at = rollOrientation(s.at, dir);
  s.steps += 1;
  events.push({ type: 'roll', from, to: { x: s.x, y: s.y }, dir });

  let tile = tileAt(board, s.x, s.y);
  if (tile === TILE.HOLE) return fail(s, events, 'hole');

  // 冰面：一路滑到底，不翻面，途中不蓋章
  if (tile === TILE.ICE) {
    const slideFrom = { x: s.x, y: s.y };
    for (;;) {
      const nt = tileAt(board, s.x + dx, s.y + dy);
      if (nt === null || nt === TILE.ROCK) break;
      s.x += dx; s.y += dy;
      if (nt === TILE.HOLE) {
        events.push({ type: 'slide', from: slideFrom, to: { x: s.x, y: s.y }, dir });
        return fail(s, events, 'hole');
      }
      if (nt !== TILE.ICE) break;
    }
    if (s.x !== slideFrom.x || s.y !== slideFrom.y) {
      events.push({ type: 'slide', from: slideFrom, to: { x: s.x, y: s.y }, dir });
    }
    tile = tileAt(board, s.x, s.y);
  }

  const bottom = s.at.D;
  if (tile === TILE.RED_POOL || tile === TILE.BLUE_POOL) {
    const color = tile === TILE.RED_POOL ? RED : BLUE;
    s.ink[bottom] = color;
    events.push({ type: 'paint', color, x: s.x, y: s.y });
    return finish(board, s, events);
  }
  if (tile === TILE.WASH) {
    if (s.ink[bottom]) events.push({ type: 'wash', x: s.x, y: s.y });
    s.ink[bottom] = 0;
    return finish(board, s, events);
  }
  const color = s.ink[bottom] || 0;
  if (tile === TILE.CARPET && color) return fail(s, events, 'carpet');
  if (color) {
    const ti = targetIndex(board, s.x, s.y);
    if (ti >= 0 && board.targets[ti].color === color) {
      const already = (s.mask >> ti) & 1;
      s.mask |= 1 << ti;
      events.push({ type: 'stamp', x: s.x, y: s.y, color, target: true, fresh: !already });
    } else if (ti < 0 && tile !== TILE.ICE) {
      if (!opts.mutate) s.marks.push({ x: s.x, y: s.y, color });
      events.push({ type: 'mark', x: s.x, y: s.y, color });
    } else if (ti >= 0) {
      events.push({ type: 'mark', x: s.x, y: s.y, color, wrong: true });
    }
  }
  return finish(board, s, events);
}

function finish(board, s, events) {
  if (isWon(board, s.mask)) {
    s.status = 'won';
    events.push({ type: 'win' });
  }
  return { state: s, events, moved: true };
}

function fail(s, events, reason) {
  s.status = 'failed';
  s.fail = reason;
  events.push({ type: 'fail', reason });
  return { state: s, events, moved: true };
}

// 往 dir 滾之後，顏料面會不會壓在地上（給幼幼班提示與影子預覽）
export function previewMove(board, state, dir) {
  if (!canMove(board, state, dir)) return null;
  const r = move(board, state, dir);
  return {
    x: r.state.x, y: r.state.y,
    color: r.state.status === 'failed' ? 0 : (r.state.ink[r.state.at.D] || 0),
    stampsTarget: r.events.some(e => e.type === 'stamp' && e.fresh),
    fails: r.state.status === 'failed',
    wins: r.state.status === 'won'
  };
}

export function starsFor(steps, optimal) {
  if (!optimal) return 1;
  if (steps <= optimal) return 3;
  if (steps <= Math.ceil(optimal * 1.5)) return 2;
  return 1;
}

// 可重現的亂數
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
