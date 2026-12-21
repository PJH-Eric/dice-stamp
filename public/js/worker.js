// 背景執行緒：產生隨機／每日題目、算提示，避免卡住畫面
import { generateByDifficulty } from './generator.js';
import { parseLevel } from './rules.js';
import { solve } from './solver.js';

self.onmessage = e => {
  const { id, type } = e.data;
  try {
    if (type === 'generate') {
      const level = generateByDifficulty(e.data.diff, e.data.seed);
      self.postMessage({ id, ok: true, level });
    } else if (type === 'solve') {
      const board = parseLevel(e.data.level);
      const res = solve(board, e.data.state, 600000);
      self.postMessage({ id, ok: true, res: { solvable: res.solvable, optimal: res.optimal, path: res.path } });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
