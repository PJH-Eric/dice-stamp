// 解答器：廣度優先搜尋最短步數（離線出題、遊戲中提示、星等基準共用）
import { DIRS, move, cloneState } from './rules.js';

export function stateKey(s) {
  const a = s.at;
  let ink = '';
  for (let p = 1; p <= 6; p++) ink += s.ink[p];
  return s.x + ',' + s.y + ',' + a.U + a.N + a.E + ink + ',' + s.mask;
}

// 回傳 { solvable, optimal, path, nodes, capped }
export function solve(board, start, maxNodes = 400000) {
  const root = cloneState(start);
  root.marks = [];
  if (root.status === 'won') return { solvable: true, optimal: 0, path: [], nodes: 1, capped: false };
  const seen = new Map();
  const rootKey = stateKey(root);
  seen.set(rootKey, null);
  let frontier = [root];
  let nodes = 1;
  while (frontier.length) {
    const next = [];
    for (const s of frontier) {
      for (const dir of DIRS) {
        const r = move(board, s, dir);
        if (!r.moved || r.state.status === 'failed') continue;
        const ns = r.state;
        ns.marks = [];
        const k = stateKey(ns);
        if (seen.has(k)) continue;
        seen.set(k, { prev: stateKey(s), dir });
        if (ns.status === 'won') {
          const path = [];
          let cur = k;
          while (cur !== rootKey) {
            const link = seen.get(cur);
            path.push(link.dir);
            cur = link.prev;
          }
          path.reverse();
          return { solvable: true, optimal: path.length, path, nodes, capped: false };
        }
        next.push(ns);
        nodes++;
        if (nodes > maxNodes) return { solvable: false, optimal: 0, path: [], nodes, capped: true };
      }
    }
    frontier = next;
  }
  return { solvable: false, optimal: 0, path: [], nodes, capped: false };
}
