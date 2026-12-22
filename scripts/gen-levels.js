// 離線產生闖關 500 關（5 個世界＝5 段難度，各 100 關），輸出 public/data/levels/worldN.json
// 用法：node scripts/gen-levels.js [世界編號...]（多執行緒，同樣的程式一定產生同樣的關卡）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { generate } from '../public/js/generator.js';
import { mulberry32 } from '../public/js/rules.js';
import { WORLDS, PER_WORLD, SEG_SIZE, WORLD_DIFF, STEP_RANGE } from '../public/js/campaign.js';

const FILE = fileURLToPath(import.meta.url);
const OUT = path.join(path.resolve(path.dirname(FILE), '..'), 'public', 'data', 'levels');

// 每個世界：盤面大小、目標數、主機制、可以混入的舊機制
const SPEC = {
  1: { size: [4, 5], targets: [1, 2], main: [], extra: [], mix: 0 },
  2: { size: [5, 6], targets: [2, 3], main: ['ice'], extra: ['holes'], mix: 1 },
  3: { size: [6, 6], targets: [3, 4], main: ['dual'], extra: ['holes', 'ice'], mix: 1 },
  4: { size: [6, 7], targets: [3, 6], main: ['pools'], extra: ['holes', 'ice', 'dual'], mix: 2 },
  5: { size: [7, 8], targets: [4, 7], main: ['wash', 'arrows'], extra: ['holes', 'ice', 'dual', 'pools'], mix: 2 }
};

const lerp = (a, b, t) => a + (b - a) * t;

export function paramsFor(world, n, rng) {
  const sp = SPEC[world];
  const [lo, hi] = STEP_RANGE[WORLD_DIFF[world]];
  const t = (n - 1) / (PER_WORLD - 1);
  const intro = n <= 5;                 // 前 5 關只放這個世界的新機制
  const boss = n % SEG_SIZE === 0;
  const size = Math.round(lerp(sp.size[0], sp.size[1], t));
  const mechs = new Set();
  // 有兩個主機制的世界輪流當主角，大印章關與後半段一起上
  const main = sp.main.length ? sp.main[n % sp.main.length] : null;
  if (main) mechs.add(main);
  if (sp.main.length > 1 && (boss || t > 0.5)) sp.main.forEach(m => mechs.add(m));
  if (!intro && sp.extra.length) {
    const pool = sp.extra.slice();
    const cnt = n <= PER_WORLD * 0.3 ? 1 : sp.mix;
    for (let i = 0; i < cnt; i++) mechs.add(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  // 步數與目標數在這段難度的範圍內逐漸往上，大印章關取偏難的一端
  const span = hi - lo;
  const from = lo + Math.round(span * (boss ? Math.min(0.7, t * 0.6 + 0.2) : t * 0.6));
  const to = boss ? hi : Math.min(hi, from + Math.max(1, Math.ceil(span * 0.4)));
  const [a, b] = sp.targets;
  const tFrom = Math.min(b, a + Math.floor((b - a) * t * 0.7));
  return {
    w: size, h: size, targets: [tFrom, Math.min(b, tFrom + 1 + (boss ? 1 : 0))], steps: [from, to], mechs,
    require: main && main !== 'dual' && !boss ? main : null,
    rocks: world === 1 ? 0.08 : 0.1, maxNodes: 400000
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


// 產生一關；步數一定落在該難度的範圍，試不到就把這一關的步數區間放寬到整段難度
function genLevel({ world, n, from }) {
  const [lo, hi] = STEP_RANGE[WORLD_DIFF[world]];
  for (let attempt = from; attempt < from + 300; attempt++) {
    const rng = mulberry32((world * 1000003 + n * 7919 + attempt * 104729) >>> 0);
    const p = paramsFor(world, n, rng);
    if (attempt - from >= 25) p.steps = [Math.max(lo, p.steps[0] - 2), Math.min(hi, p.steps[1] + 2)];
    if (attempt - from >= 60) { p.steps = [lo, hi]; p.require = null; }
    const lv = generate(p, (rng() * 2 ** 32) >>> 0, 12);
    if (lv) return { world, n, attempt, key: canonical(lv.grid), level: { ...lv, mechs: [...p.mechs] } };
  }
  throw new Error(`世界 ${world} 第 ${n} 關產生失敗`);
}

function runAll(jobs, workers, done) {
  return new Promise((resolve, reject) => {
    if (!jobs.length) return resolve();
    let left = jobs.length;
    const next = w => { const j = jobs.shift(); if (j) w.postMessage(j); };
    for (const w of workers) {
      w.removeAllListeners('message');
      w.removeAllListeners('error');
      w.on('error', reject);
      w.on('message', r => { done(r); if (--left === 0) resolve(); else next(w); });
      next(w);
    }
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const which = process.argv.slice(2).map(Number);
  const list = WORLDS.filter(w => !which.length || which.includes(w));
  const workers = Array.from({ length: Math.max(1, Math.min(8, os.cpus().length - 4)) }, () => new Worker(FILE));
  for (const world of list) {
    const t = Date.now();
    const got = new Map();
    let jobs = Array.from({ length: PER_WORLD }, (_, i) => ({ world, n: i + 1, from: 0 }));
    // 全部產生後依關號順序去重，重複的關換一批種子重做，結果和執行緒先後無關
    while (jobs.length) {
      await runAll(jobs, workers, r => got.set(r.n, r));
      const seen = new Set();
      jobs = [];
      for (let n = 1; n <= PER_WORLD; n++) {
        const r = got.get(n);
        if (seen.has(r.key)) jobs.push({ world, n, from: r.attempt + 1 });
        else seen.add(r.key);
      }
    }
    // 每段內依最佳步數由短到長排，大印章關固定在該段最後
    const out = [];
    for (let s = 0; s < PER_WORLD; s += SEG_SIZE) {
      const part = Array.from({ length: SEG_SIZE }, (_, i) => got.get(s + i + 1).level);
      const boss = part.pop();
      out.push(...part.sort((a, b) => a.optimal - b.optimal), boss);
    }
    const levels = out.map((lv, i) => ({ id: `${world}-${i + 1}`, boss: (i + 1) % SEG_SIZE === 0, ...lv }));
    fs.writeFileSync(path.join(OUT, `world${world}.json`), JSON.stringify(levels));
    console.log(`世界 ${world} 完成，用時 ${((Date.now() - t) / 1000).toFixed(1)} 秒`);
  }
  await Promise.all(workers.map(w => w.terminate()));
}

if (!isMainThread) parentPort.on('message', j => parentPort.postMessage(genLevel(j)));
else if (process.argv[1] && path.resolve(process.argv[1]) === FILE) await main();
