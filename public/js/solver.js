// 解答器：廣度優先搜尋最短步數（離線出題、遊戲中提示、星等基準共用）
// 規則仍以 rules.js 的 move() 為準：先用它把「每格 × 方向 × 朝下那面的顏色」的結果查好表，
// 搜尋時只查表並把狀態壓成一個整數，比每一步都複製狀態快很多。
import { DIRS, move, createState, rollOrientation, standardOrientation, isWon } from './rules.js';

// 24 種方位與翻滾表（與盤面無關，只算一次）
const orientKey = at => at.U * 36 + at.N * 6 + at.E;
const ORIENTS = [standardOrientation()];
const ORIENT_ID = new Map([[orientKey(ORIENTS[0]), 0]]);
const ROLL = []; // ROLL[方位 * 4 + 方向] = 新方位
for (let i = 0; i < ORIENTS.length; i++) {
  DIRS.forEach((dir, d) => {
    const o = rollOrientation(ORIENTS[i], dir);
    const k = orientKey(o);
    if (!ORIENT_ID.has(k)) { ORIENT_ID.set(k, ORIENTS.length); ORIENTS.push(o); }
    ROLL[i * 4 + d] = ORIENT_ID.get(k);
  });
}
const BOTTOM = ORIENTS.map(o => o.D);
const POW3 = [0, 1, 3, 9, 27, 81, 243]; // 以點數 1～6 為索引，每面顏料 0～2
const INKS = 729;

// 每格 × 方向 × 顏色 → 落點、那一面的新顏色、蓋到的目標；走不動或失敗為 -1
function buildMoves(board) {
  const cells = board.w * board.h;
  const to = new Int32Array(cells * 12).fill(-1);
  const inkAfter = new Uint8Array(cells * 12);
  const stamped = new Int32Array(cells * 12);
  const base = createState(board);
  for (let c = 0; c < cells; c++) {
    DIRS.forEach((dir, d) => {
      const pip = rollOrientation(base.at, dir).D;
      for (let color = 0; color < 3; color++) {
        const ink = [0, 0, 0, 0, 0, 0, 0];
        ink[pip] = color;
        const r = move(board, { ...base, x: c % board.w, y: Math.floor(c / board.w), ink }, dir);
        if (!r.moved || r.state.status === 'failed') continue;
        const i = (c * 4 + d) * 3 + color;
        to[i] = r.state.y * board.w + r.state.x;
        inkAfter[i] = r.state.ink[pip];
        stamped[i] = r.state.mask;
      }
    });
  }
  return { to, inkAfter, stamped };
}

// 回傳 { solvable, optimal, path, nodes, capped }
export function solve(board, start, maxNodes = 400000) {
  if (start.status === 'won') return { solvable: true, optimal: 0, path: [], nodes: 1, capped: false };
  if (start.status === 'failed') return { solvable: false, optimal: 0, path: [], nodes: 1, capped: false };
  const { to, inkAfter, stamped } = buildMoves(board);
  const cells = board.w * board.h;

  // 佇列（依走到的順序）與開放定址雜湊表，不夠大時加倍
  let cap = 4096;
  let codes = new Float64Array(cap), parent = new Int32Array(cap), dirs = new Uint8Array(cap);
  let bits = 13;
  let table = new Int32Array(1 << bits);
  const slotFor = code => {
    const size = table.length - 1;
    const low = code % 4294967296;
    let i = Math.imul((low ^ ((code - low) / 4294967296)) | 0, 0x9E3779B1) >>> (32 - bits);
    while (table[i] && codes[table[i] - 1] !== code) i = (i + 1) & size;
    return i;
  };
  let count = 0;
  const push = (code, from, d, slot) => {
    codes[count] = code; parent[count] = from; dirs[count] = d;
    table[slot] = ++count;
    if (count < cap) return;
    cap *= 2;
    const c2 = new Float64Array(cap), p2 = new Int32Array(cap), d2 = new Uint8Array(cap);
    c2.set(codes); p2.set(parent); d2.set(dirs);
    codes = c2; parent = p2; dirs = d2;
    bits++;
    table = new Int32Array(1 << bits);
    for (let i = 0; i < count; i++) table[slotFor(codes[i])] = i + 1;
  };

  let ink0 = 0;
  for (let p = 1; p <= 6; p++) ink0 += (start.ink[p] || 0) * POW3[p];
  const root = ((start.mask * INKS + ink0) * 24 + ORIENT_ID.get(orientKey(start.at))) * cells + start.y * board.w + start.x;
  push(root, -1, 0, slotFor(root));

  for (let head = 0; head < count; head++) {
    let rest = codes[head];
    const cell = rest % cells; rest = (rest - cell) / cells;
    const at = rest % 24; rest = (rest - at) / 24;
    const ink = rest % INKS;
    const mask = (rest - ink) / INKS;
    for (let d = 0; d < 4; d++) {
      const nat = ROLL[at * 4 + d];
      const unit = POW3[BOTTOM[nat]];
      const color = Math.floor(ink / unit) % 3;
      const i = (cell * 4 + d) * 3 + color;
      if (to[i] < 0) continue;
      const nmask = mask | stamped[i];
      const code = ((nmask * INKS + ink + (inkAfter[i] - color) * unit) * 24 + nat) * cells + to[i];
      const slot = slotFor(code);
      if (table[slot]) continue;
      if (isWon(board, nmask)) {
        const path = [DIRS[d]];
        for (let k = head; parent[k] >= 0; k = parent[k]) path.push(DIRS[dirs[k]]);
        path.reverse();
        return { solvable: true, optimal: path.length, path, nodes: count, capped: false };
      }
      push(code, head, d, slot);
      if (count > maxNodes) return { solvable: false, optimal: 0, path: [], nodes: count, capped: true };
    }
  }
  return { solvable: false, optimal: 0, path: [], nodes: count, capped: false };
}
