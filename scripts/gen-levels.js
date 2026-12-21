// 離線產生闖關 300 關（6 世界 × 50 關），輸出 public/data/levels/worldN.json
// 用法：node scripts/gen-levels.js [世界編號...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../public/js/generator.js';
import { mulberry32 } from '../public/js/rules.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data', 'levels');

// 每個世界：盤面範圍、主機制、可以混入的舊機制
export const WORLDS = [
  { id: 1, size: [4, 7], main: null, extra: [], holesFrom: 11 },
  { id: 2, size: [5, 8], main: 'ice', extra: ['holes'] },
  { id: 3, size: [5, 8], main: 'dual', extra: ['holes', 'ice'] },
  { id: 4, size: [6, 8], main: 'pools', extra: ['holes', 'ice', 'dual'] },
  { id: 5, size: [6, 8], main: 'wash', extra: ['holes', 'ice', 'dual', 'pools'] },
  { id: 6, size: [6, 8], main: 'arrows', extra: ['holes', 'ice', 'dual', 'pools', 'wash'] }
];

const lerp = (a, b, t) => a + (b - a) * t;

export function paramsFor(world, n, rng) {
  const t = (n - 1) / 49;
  const tutorial = n <= 5;
  const boss = n % 10 === 0;
  let size = Math.round(lerp(world.size[0], world.size[1], Math.pow(t, 0.85)));
  if (tutorial) size = world.size[0];
  const w = size;
  const h = size;
  const mechs = new Set();
  if (world.main) mechs.add(world.main);
  if (world.main === 'pools' && rng() < 0.5) mechs.add('dual');
  if (world.id === 1 && n >= world.holesFrom) mechs.add('holes');
  if (!tutorial && world.extra.length) {
    // 第 6～30 關混一種舊機制，31 關以後混一到兩種
    const cnt = n <= 30 ? (rng() < 0.6 ? 1 : 0) : (rng() < 0.5 ? 2 : 1);
    const pool = world.extra.slice().sort(() => rng() - 0.5);
    for (let i = 0; i < cnt; i++) mechs.add(pool[i]);
  }
  let tMin = Math.min(7, 1 + Math.floor(t * 5));
  let tMax = Math.min(8, tMin + 1 + (t > 0.5 ? 1 : 0));
  if (tutorial) { tMin = 1; tMax = 2; }
  if (boss) { tMin = Math.min(7, tMin + 2); tMax = Math.min(world.id >= 4 ? 6 : 8, tMax + 2); tMin = Math.min(tMin, tMax); }
  let sMin = Math.round(lerp(3, 20, t) + (world.id - 1) * 0.8);
  let sMax = sMin + Math.round(lerp(5, 14, t));
  if (tutorial) { sMin = 2 + Math.floor(n / 2); sMax = sMin + 5; }
  if (boss) { sMin += 3; sMax += 6; }
  return {
    w, h, targets: [tMin, tMax], steps: [sMin, sMax], mechs,
    require: world.main && world.main !== 'dual' && !boss ? world.main : null,
    rocks: 0.1, maxNodes: world.id >= 4 ? 160000 : 300000
  };
}

function canonical(grid) {
  const h = grid.length, w = grid[0].length;
  const at = (x, y) => grid[y][x];
  const variants = [];
  const tf = [
    (x, y) => [x, y], (x, y) => [w - 1 - x, y], (x, y) => [x, h - 1 - y], (x, y) => [w - 1 - x, h - 1 - y],
    (x, y) => [y, x], (x, y) => [h - 1 - y, x], (x, y) => [y, w - 1 - x], (x, y) => [h - 1 - y, w - 1 - x]
  ];
  for (const f of tf) {
    const swap = f(0, 0).length && (f === tf[4] || f === tf[5] || f === tf[6] || f === tf[7]);
    const W = swap ? h : w, H = swap ? w : h;
    const out = Array.from({ length: H }, () => Array(W).fill('?'));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [nx, ny] = f(x, y);
      out[ny][nx] = at(x, y);
    }
    variants.push(out.map(r => r.join('')).join('/'));
  }
  return variants.sort()[0];
}

function genWorld(world) {
  const levels = [];
  const seen = new Set();
  for (let n = 1; n <= 50; n++) {
    const rng = mulberry32(world.id * 100000 + n * 131);
    let lv = null;
    for (let attempt = 0; attempt < 40 && !lv; attempt++) {
      const p = paramsFor(world, n, rng);
      if (attempt >= 20) { p.steps = [Math.max(2, p.steps[0] - 3), p.steps[1] + 4]; p.require = attempt < 30 ? p.require : null; }
      const cand = generate(p, (world.id * 7777 + n * 97 + attempt * 13) >>> 0, world.id >= 4 ? 25 : 50);
      if (!cand) continue;
      const key = canonical(cand.grid);
      if (seen.has(key)) continue;
      seen.add(key);
      lv = { ...cand, mechs: [...p.mechs] };
    }
    if (!lv) throw new Error(`世界 ${world.id} 第 ${n} 關產生失敗`);
    levels.push(lv);
    process.stdout.write(`W${world.id}-${n}:${lv.optimal} `);
  }
  // 每段 10 關內依最佳步數由短到長排（大印章關固定在第 10 關）
  const out = [];
  for (let seg = 0; seg < 5; seg++) {
    const part = levels.slice(seg * 10, seg * 10 + 9).sort((a, b) => a.optimal - b.optimal);
    out.push(...part, levels[seg * 10 + 9]);
  }
  return out.map((lv, i) => ({ id: `${world.id}-${i + 1}`, boss: (i + 1) % 10 === 0, ...lv }));
}

if (process.argv[1] && process.argv[1].endsWith('gen-levels.js')) {
  fs.mkdirSync(OUT, { recursive: true });
  const which = process.argv.slice(2).map(Number);
  for (const world of WORLDS) {
    if (which.length && !which.includes(world.id)) continue;
    const t = Date.now();
    const levels = genWorld(world);
    fs.writeFileSync(path.join(OUT, `world${world.id}.json`), JSON.stringify(levels));
    console.log(`\n世界 ${world.id} 完成，用時 ${((Date.now() - t) / 1000).toFixed(1)} 秒`);
  }
}
