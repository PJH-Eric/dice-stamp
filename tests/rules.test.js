import test from 'node:test';
import assert from 'node:assert/strict';
import {
  standardOrientation, rollOrientation, parseLevel, createState, move, previewMove,
  starsFor, slotOf, RED, BLUE
} from '../public/js/rules.js';
import { solve } from '../public/js/solver.js';

const play = (board, s, dirs) => {
  for (const d of dirs) s = move(board, s, d).state;
  return s;
};

test('同方向連翻四次回到原方位，對面相加為 7', () => {
  for (const d of ['N', 'E', 'S', 'W']) {
    let at = standardOrientation();
    for (let i = 0; i < 4; i++) {
      at = rollOrientation(at, d);
      assert.equal(at.U + at.D, 7);
      assert.equal(at.N + at.S, 7);
      assert.equal(at.E + at.W, 7);
    }
    assert.deepEqual(at, standardOrientation());
  }
});

test('往東翻：上面倒到東邊、東面朝下', () => {
  const at = rollOrientation(standardOrientation(), 'E');
  assert.equal(at.E, 1);
  assert.equal(at.D, 3);
  assert.equal(slotOf(at, 4), 'U');
});

test('24 種方位都走得到', () => {
  const seen = new Set();
  const stack = [standardOrientation()];
  while (stack.length) {
    const at = stack.pop();
    const k = JSON.stringify(at);
    if (seen.has(k)) continue;
    seen.add(k);
    for (const d of ['N', 'E', 'S', 'W']) stack.push(rollOrientation(at, d));
  }
  assert.equal(seen.size, 24);
});

test('顏料面朝下壓在目標圈才算蓋到，蓋到全部過關', () => {
  // 東面（3）沾紅色，往東滾一格就朝下
  const board = parseLevel({ grid: ['.r'], start: [0, 0], ink: [[3, RED]] });
  const r = move(board, createState(board), 'E');
  assert.equal(r.state.status, 'won');
  assert.ok(r.events.some(e => e.type === 'stamp' && e.fresh));
});

test('顏色不對不能蓋，壓到地板只留裝飾印子', () => {
  const board = parseLevel({ grid: ['.b.r'], start: [0, 0], ink: [[3, RED]] });
  let s = move(board, createState(board), 'E').state;
  assert.equal(s.mask, 0);
  assert.equal(s.status, 'playing');
  const board2 = parseLevel({ grid: ['..r'], start: [0, 0], ink: [[3, RED]] });
  s = move(board2, createState(board2), 'E').state;
  assert.equal(s.marks.length, 1);
});

test('石頭與邊界撞到不動、不算步數', () => {
  const board = parseLevel({ grid: ['.#r'], start: [0, 0], ink: [[3, RED]] });
  const s0 = createState(board);
  const r = move(board, s0, 'E');
  assert.equal(r.moved, false);
  assert.equal(r.state.steps, 0);
  assert.equal(move(board, s0, 'W').moved, false);
});

test('掉進坑洞失敗', () => {
  const board = parseLevel({ grid: ['.or'], start: [0, 0], ink: [[3, RED]] });
  const s = move(board, createState(board), 'E').state;
  assert.equal(s.status, 'failed');
  assert.equal(s.fail, 'hole');
});

test('冰面滑到底不翻面，停下的格子才判定', () => {
  // 往東滾進冰：東面（3）朝下，滑過兩格冰後停在目標上蓋章
  const board = parseLevel({ grid: ['.iir#'], start: [0, 0], ink: [[3, RED]] });
  const r = move(board, createState(board), 'E');
  assert.equal(r.state.x, 3);
  assert.equal(r.state.steps, 1);
  assert.equal(r.state.status, 'won');
  assert.ok(r.events.some(e => e.type === 'slide'));
});

test('冰面滑到牆前停在冰上', () => {
  const board = parseLevel({ grid: ['.ii#r'], start: [0, 0], ink: [[3, RED]] });
  const s = move(board, createState(board), 'E').state;
  assert.equal(s.x, 2);
  assert.equal(s.status, 'playing');
});

test('冰面滑進坑洞失敗', () => {
  const board = parseLevel({ grid: ['.iio.r'], start: [0, 0], ink: [[3, RED]] });
  const s = move(board, createState(board), 'E').state;
  assert.equal(s.status, 'failed');
});

test('顏料池讓朝下那面沾色，洗澡池洗掉', () => {
  const board = parseLevel({ grid: ['.B.w.'], start: [0, 0], ink: [] });
  let s = move(board, createState(board), 'E').state; // 3 朝下沾藍
  assert.equal(s.ink[3], BLUE);
  s = play(board, s, ['E', 'E']); // 到洗澡池時朝下的是 1（3 已翻到西邊之後…）
  const bottom = s.at.D;
  assert.equal(s.ink[bottom], 0);
});

test('白地毯被顏料壓到就失敗，沒顏料可以走', () => {
  const board = parseLevel({ grid: ['.c.'], start: [0, 0], ink: [[3, RED]] });
  assert.equal(move(board, createState(board), 'E').state.fail, 'carpet');
  const board2 = parseLevel({ grid: ['.c.'], start: [0, 0], ink: [[2, RED]] });
  assert.equal(move(board2, createState(board2), 'E').state.status, 'playing');
});

test('單行箭頭只能順著箭頭方向離開', () => {
  const board = parseLevel({ grid: ['.>.', '...'], start: [0, 0], ink: [] });
  const s = move(board, createState(board), 'E').state;
  assert.equal(move(board, s, 'S').moved, false);
  assert.equal(move(board, s, 'W').moved, false);
  assert.equal(move(board, s, 'E').moved, true);
});

test('預覽：幼幼班提示用', () => {
  const board = parseLevel({ grid: ['.r', '..'], start: [0, 0], ink: [[3, RED]] });
  const p = previewMove(board, createState(board), 'E');
  assert.equal(p.color, RED);
  assert.ok(p.stampsTarget && p.wins);
  assert.equal(previewMove(board, createState(board), 'N'), null);
});

test('解答器找最短步數', () => {
  // 3 沾紅，目標在正南兩格：需要繞路讓東面轉到朝下
  const board = parseLevel({ grid: ['...', '...', '.r.'], start: [0, 0], ink: [[3, RED]] });
  const res = solve(board, createState(board));
  assert.ok(res.solvable);
  let s = createState(board);
  for (const d of res.path) s = move(board, s, d).state;
  assert.equal(s.status, 'won');
  assert.equal(res.optimal, res.path.length);
});

test('解答器判斷無解', () => {
  const board = parseLevel({ grid: ['.#r'], start: [0, 0], ink: [[3, RED]] });
  assert.equal(solve(board, createState(board)).solvable, false);
});

test('星等', () => {
  assert.equal(starsFor(10, 10), 3);
  assert.equal(starsFor(15, 10), 2);
  assert.equal(starsFor(16, 10), 1);
});
