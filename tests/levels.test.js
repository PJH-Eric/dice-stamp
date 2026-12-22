import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseLevel, createState, move } from '../public/js/rules.js';
import { WORLDS, PER_WORLD, SEG_SIZE, TOTAL_LEVELS, WORLD_DIFF, STEP_RANGE } from '../public/js/campaign.js';
import { generateByDifficulty, DIFFICULTIES } from '../public/js/generator.js';

const ROOT = new URL('../public/data/levels/', import.meta.url);

test('闖關共 500 關，每個世界對應一段難度且步數範圍不重疊', () => {
  assert.equal(TOTAL_LEVELS, 500);
  assert.deepEqual(WORLDS.map(w => WORLD_DIFF[w]), DIFFICULTIES);
  for (let i = 1; i < DIFFICULTIES.length; i++) assert.ok(STEP_RANGE[DIFFICULTIES[i]][0] > STEP_RANGE[DIFFICULTIES[i - 1]][1]);
});

for (const w of WORLDS) {
  test(`世界 ${w}：100 關都存在、難度正確、解答照走一定過關、步數等於最佳解`, () => {
    const levels = JSON.parse(fs.readFileSync(new URL(`world${w}.json`, ROOT), 'utf8'));
    assert.equal(levels.length, PER_WORLD);
    const [lo, hi] = STEP_RANGE[WORLD_DIFF[w]];
    const seen = new Set();
    levels.forEach((lv, i) => {
      assert.equal(lv.id, `${w}-${i + 1}`);
      assert.equal(lv.boss, (i + 1) % SEG_SIZE === 0);
      assert.ok(lv.optimal >= lo && lv.optimal <= hi, `${lv.id} 步數 ${lv.optimal} 不在難度範圍`);
      const key = lv.grid.join('/');
      assert.ok(!seen.has(key), `${lv.id} 盤面重複`);
      seen.add(key);
      const board = parseLevel(lv);
      assert.ok(board.targets.length >= 1);
      let s = createState(board);
      for (const d of lv.solution) {
        const r = move(board, s, d);
        assert.ok(r.moved, `${lv.id} 解答走不動`);
        s = r.state;
        assert.notEqual(s.status, 'failed', `${lv.id} 解答會失敗`);
      }
      assert.equal(s.status, 'won', `${lv.id} 解答沒有過關`);
      assert.equal(lv.solution.length, lv.optimal);
    });
  });
}

// 每題各自一項測試，需要時可用 --test-name-pattern 分批平行跑
const range = { tiny: [2, 5], easy: [5, 10], normal: [10, 16], hard: [16, 24], myth: [16, 40] };
for (const d of DIFFICULTIES) {
  for (const seed of [1, 22, 333]) {
    test(`隨機出題 ${d}/${seed}：有解且步數在範圍內`, () => {
      const lv = generateByDifficulty(d, seed);
      assert.ok(lv && lv.optimal >= range[d][0] - 0 && lv.optimal <= range[d][1], `${d}/${seed} 步數 ${lv && lv.optimal}`);
      const board = parseLevel(lv);
      let s = createState(board);
      for (const dir of lv.solution) s = move(board, s, dir).state;
      assert.equal(s.status, 'won');
    });
  }
}

test('同一個種子產生同一題（每日挑戰全世界相同）', () => {
  const a = generateByDifficulty('normal', 20261221);
  const b = generateByDifficulty('normal', 20261221);
  assert.deepEqual(a.grid, b.grid);
});
