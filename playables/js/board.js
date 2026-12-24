import { isPaused } from './playables.js';
// 盤面繪製：CSS 3D 斜俯視盤面＋真正的立方體骰子（自己算 matrix3d，邏輯方位和畫面一定一致）
import { VEC, DELTA, TILE, previewMove, DIRS, bottomColor } from './rules.js';
import { dieFace, tileSvg, targetSvg, stampShape, INK, WORLD_THEME } from './art.js';

// ---- 4×4 矩陣（CSS matrix3d 的欄優先順序）----
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const cols = (u, v, n, t = [0, 0, 0]) => [u[0], u[1], u[2], 0, v[0], v[1], v[2], 0, n[0], n[1], n[2], 0, t[0], t[1], t[2], 1];
function rot(axis, th) {
  const [x, y, z] = axis;
  const c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [
    c + x * x * C, y * x * C + z * s, z * x * C - y * s, 0,
    x * y * C - z * s, c + y * y * C, z * y * C + x * s, 0,
    x * z * C + y * s, y * z * C - x * s, c + z * z * C, 0,
    0, 0, 0, 1
  ];
}
const css = m => `matrix3d(${m.map(v => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(5))).join(',')})`;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// 每個面朝外法向量對應的平面座標軸（u×v＝n，行列式為 +1，不會鏡射）
const FACE_BASIS = {
  U: [[1, 0, 0], [0, 1, 0]],
  D: [[-1, 0, 0], [0, 1, 0]],
  E: [[0, 0, -1], [0, 1, 0]],
  W: [[0, 0, 1], [0, 1, 0]],
  S: [[1, 0, 0], [0, 0, -1]],
  N: [[1, 0, 0], [0, 0, 1]]
};
// 骰子本身的座標：點數 1 在 +Z、5 在 +Y、3 在 +X
const LOCAL_SLOT = { 1: 'U', 6: 'D', 2: 'N', 5: 'S', 3: 'E', 4: 'W' };

function orientationMatrix(at) {
  const dirOf = pip => VEC[Object.keys(at).find(k => at[k] === pip)];
  return cols(dirOf(3), dirOf(5), dirOf(1));
}

function faceMatrix(slot, half) {
  const [u, v] = FACE_BASIS[slot];
  const n = VEC[slot];
  return cols(u, v, n, [n[0] * half, n[1] * half, n[2] * half]);
}

const SHADE = { U: 1, S: 0.86, N: 0.7, E: 0.8, W: 0.8, D: 0.6 };

export class BoardView {
  constructor(root, opts = {}) {
    this.root = root;
    this.opts = opts;
    this.reduceMotion = false;
    this.queue = Promise.resolve();
    // 展開圖等內容填進來後舞台會變矮，不只視窗縮放時要重排
    new ResizeObserver(() => this.layout()).observe(root);
  }

  build(board, state, world) {
    this.board = board;
    this.world = world;
    const th = WORLD_THEME[world] || WORLD_THEME[1];
    this.root.innerHTML = '';
    this.root.style.setProperty('--tile', th.tile);
    this.root.style.setProperty('--tile2', th.tile2);
    this.root.style.setProperty('--edge', th.edge);
    this.root.style.setProperty('--rock', th.rock);
    this.root.dataset.world = world;
    const scene = document.createElement('div');
    scene.className = 'scene';
    const plane = document.createElement('div');
    plane.className = 'plane';
    scene.appendChild(plane);
    this.root.appendChild(scene);
    this.scene = scene;
    this.plane = plane;

    this.tiles = [];
    for (let y = 0; y < board.h; y++) {
      for (let x = 0; x < board.w; x++) {
        const ch = board.grid[y][x];
        const el = document.createElement('div');
        el.className = 'tile t-' + tileClass(ch) + ((x + y) % 2 ? ' alt' : '');
        el.dataset.x = x;
        el.dataset.y = y;
        el.style.left = `calc(${x} * var(--cell))`;
        el.style.top = `calc(${y} * var(--cell))`;
        const art = tileSvg(ch, world);
        if (art) el.innerHTML = `<div class="tile-art">${art}</div>`;
        plane.appendChild(el);
        this.tiles.push(el);
      }
    }
    // 目標圈
    this.targetEls = board.targets.map((t, i) => {
      const el = document.createElement('div');
      el.className = 'target';
      el.style.left = `calc(${t.x} * var(--cell))`;
      el.style.top = `calc(${t.y} * var(--cell))`;
      el.innerHTML = targetSvg(t.color, false);
      el.dataset.i = i;
      plane.appendChild(el);
      return el;
    });
    // 地上的裝飾印子
    this.markLayer = document.createElement('div');
    this.markLayer.className = 'marks';
    plane.appendChild(this.markLayer);
    // 提示層
    this.hintLayer = document.createElement('div');
    this.hintLayer.className = 'hints';
    plane.appendChild(this.hintLayer);
    // 石頭：小立方體
    for (let y = 0; y < board.h; y++) {
      for (let x = 0; x < board.w; x++) {
        if (board.grid[y][x] === TILE.ROCK) plane.appendChild(this.makeRock(x, y));
      }
    }
    // 骰子
    this.die = document.createElement('div');
    this.die.className = 'die';
    this.faceEls = {};
    for (let pip = 1; pip <= 6; pip++) {
      const f = document.createElement('div');
      f.className = 'face';
      f.dataset.pip = pip;
      this.die.appendChild(f);
      this.faceEls[pip] = f;
    }
    this.shadow = document.createElement('div');
    this.shadow.className = 'die-shadow';
    plane.appendChild(this.shadow);
    plane.appendChild(this.die);
    this.layout();
    this.sync(state, true);
  }

  makeRock(x, y) {
    const r = document.createElement('div');
    r.className = 'rock';
    r.dataset.x = x;
    r.dataset.y = y;
    for (const slot of ['U', 'S', 'E', 'W', 'N']) {
      const f = document.createElement('div');
      f.className = 'rock-face';
      f.dataset.slot = slot;
      f.style.filter = `brightness(${SHADE[slot]})`;
      r.appendChild(f);
    }
    return r;
  }

  // 依容器大小算格子大小
  layout() {
    if (!this.board) return;
    const rect = this.root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const { w, h } = this.board;
    // 用和 CSS 相同的透視投影算出實際外框，取放得下的最大格子
    let cell = 120, box;
    for (; cell > 16; cell--) {
      box = projectedBox(w, h, cell, rect.height);
      if (box.width <= rect.width - 8 && box.bottom - box.top <= rect.height - 8) break;
    }
    this.scene.style.transform = `translateY(${Math.round((rect.height - box.top - box.bottom) / 2)}px)`;
    this.cell = cell;
    this.size = Math.round(cell * 0.84);
    this.root.style.setProperty('--cell', cell + 'px');
    this.root.style.setProperty('--die', this.size + 'px');
    this.plane.style.width = w * cell + 'px';
    this.plane.style.height = h * cell + 'px';
    this.scene.style.perspective = perspectiveOf(w, h, cell) + 'px';
    const half = this.size / 2;
    for (let pip = 1; pip <= 6; pip++) {
      this.faceEls[pip].style.transform = css(faceMatrix(LOCAL_SLOT[pip], half));
    }
    this.plane.querySelectorAll('.rock').forEach(r => {
      const rx = +r.dataset.x, ry = +r.dataset.y;
      const s = cell * 0.78, hh = s * 0.55;
      r.style.width = s + 'px';
      r.style.height = s + 'px';
      r.style.transform = css(T((rx + 0.5) * cell - s / 2, (ry + 0.5) * cell - s / 2, hh / 2));
      r.querySelectorAll('.rock-face').forEach(f => {
        const slot = f.dataset.slot;
        const n = VEC[slot];
        const [u, v] = FACE_BASIS[slot];
        // 石頭是扁的：上下厚度 hh
        const sx = slot === 'U' ? 1 : 1;
        const tz = slot === 'U' ? hh / 2 : 0;
        const off = slot === 'U' ? [0, 0, hh / 2] : [n[0] * s / 2, n[1] * s / 2, 0];
        const scaleV = slot === 'U' ? 1 : hh / s;
        const m = cols(u, [v[0] * scaleV, v[1] * scaleV, v[2] * scaleV], n, off);
        f.style.transform = css(m);
        void sx; void tz;
      });
    });
    if (this.state) this.placeDie(this.state);
  }

  dieMatrix(x, y, at, extra) {
    const half = this.size / 2;
    const base = T((x + 0.5) * this.cell - half, (y + 0.5) * this.cell - half, half);
    const R = orientationMatrix(at);
    return extra ? mul(base, mul(extra, R)) : mul(base, R);
  }

  placeDie(state) {
    this.die.style.transform = css(this.dieMatrix(state.x, state.y, state.at));
    this.die.style.opacity = '';
    this.shadow.style.transform = `translate(${state.x * this.cell}px, ${state.y * this.cell}px)`;
    this.shadow.style.opacity = '';
    this.shadeFaces(state.at);
  }

  shadeFaces(at) {
    for (const slot of Object.keys(at)) {
      this.faceEls[at[slot]].style.filter = `brightness(${SHADE[slot]})`;
    }
  }

  paintFaces(ink) {
    for (let pip = 1; pip <= 6; pip++) this.faceEls[pip].innerHTML = dieFace(pip, ink[pip]);
  }

  // 立即同步（撤銷、重來、建盤）
  sync(state, rebuildMarks = true) {
    this.state = state;
    this.paintFaces(state.ink);
    this.placeDie(state);
    this.targetEls.forEach((el, i) => {
      const done = (state.mask >> i) & 1;
      if (el.dataset.done !== String(done)) {
        el.innerHTML = targetSvg(this.board.targets[i].color, !!done);
        el.dataset.done = String(done);
      }
    });
    if (rebuildMarks) {
      this.markLayer.innerHTML = '';
      for (const m of state.marks) this.addMark(m.x, m.y, m.color, false);
    }
    this.die.classList.toggle('fallen', state.status === 'failed' && state.fail === 'hole');
    if (state.status === 'failed' && state.fail === 'hole') {
      this.die.style.opacity = '0';
      this.shadow.style.opacity = '0';
    }
    this.root.classList.toggle('carpet-fail', state.status === 'failed' && state.fail === 'carpet');
  }

  addMark(x, y, color, animate) {
    const el = document.createElement('div');
    el.className = 'mark' + (animate ? ' pop' : '');
    el.style.left = `calc(${x} * var(--cell))`;
    el.style.top = `calc(${y} * var(--cell))`;
    el.innerHTML = stampShape(color, 100, 0.32);
    this.markLayer.appendChild(el);
  }

  splash(x, y, color) {
    const el = document.createElement('div');
    el.className = 'splash';
    el.style.left = `calc(${x} * var(--cell))`;
    el.style.top = `calc(${y} * var(--cell))`;
    el.style.setProperty('--ink', INK[color]);
    el.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>';
    this.hintLayer.appendChild(el);
    setTimeout(() => el.remove(), 700);
  }

  // 依事件播放動畫；回傳 Promise
  animate(prevState, events, nextState, sfx) {
    const run = async () => {
      let cur = prevState;
      for (const ev of events) {
        if (ev.type === 'roll') {
          sfx && sfx('roll');
          await this.animRoll(cur, ev.dir);
          cur = { ...cur, x: ev.to.x, y: ev.to.y, at: rollAt(cur.at, ev.dir) };
          this.placeDie(cur);
        } else if (ev.type === 'slide') {
          sfx && sfx('slide');
          await this.animSlide(cur, ev.from, ev.to);
          cur = { ...cur, x: ev.to.x, y: ev.to.y };
          this.placeDie(cur);
        } else if (ev.type === 'bump') {
          sfx && sfx('bump');
          await this.animBump(cur, ev.dir);
        } else if (ev.type === 'stamp') {
          sfx && sfx(ev.fresh ? 'stamp' : 'mark');
          this.splash(ev.x, ev.y, ev.color);
        } else if (ev.type === 'mark') {
          sfx && sfx('mark');
          this.addMark(ev.x, ev.y, ev.color, true);
        } else if (ev.type === 'paint') {
          sfx && sfx('paint');
          this.paintFaces(nextState.ink);
          this.splash(ev.x, ev.y, ev.color);
        } else if (ev.type === 'wash') {
          sfx && sfx('wash');
          this.paintFaces(nextState.ink);
        } else if (ev.type === 'fail') {
          sfx && sfx(ev.reason === 'hole' ? 'fall' : 'fail');
          if (ev.reason === 'hole') await this.animFall(cur);
        }
      }
      this.sync(nextState, false);
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }

  frames(ms, fn) {
    if (this.reduceMotion) ms = Math.min(ms, 80);
    return new Promise(resolve => {
      let t0 = performance.now(), last = t0;
      const step = now => {
        if (isPaused()) {
          t0 += now - last;
          last = now;
          requestAnimationFrame(step);
          return;
        }
        last = now;
        const p = Math.min(1, (now - t0) / ms);
        fn(p);
        if (p < 1) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  animRoll(s, dir) {
    const half = this.size / 2;
    const d = VEC[dir];
    const pivot = [d[0] * half, d[1] * half, -half];
    const axis = cross([0, 0, 1], d);
    const gap = this.cell - this.size;
    const [dx, dy] = DELTA[dir];
    return this.frames(180, p => {
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const th = e * Math.PI / 2;
      const lift = this.reduceMotion ? 0 : Math.sin(Math.PI * e) * this.size * 0.06;
      const extra = mul(T(pivot[0] + dx * gap * e, pivot[1] + dy * gap * e, pivot[2] + lift), mul(rot(axis, th), T(-pivot[0], -pivot[1], -pivot[2])));
      this.die.style.transform = css(this.dieMatrix(s.x, s.y, s.at, extra));
      this.shadow.style.transform = `translate(${(s.x + dx * e) * this.cell}px, ${(s.y + dy * e) * this.cell}px)`;
    });
  }

  animSlide(s, from, to) {
    const dist = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    return this.frames(110 + dist * 70, p => {
      const e = 1 - Math.pow(1 - p, 2);
      const x = from.x + (to.x - from.x) * e, y = from.y + (to.y - from.y) * e;
      this.die.style.transform = css(this.dieMatrix(x, y, s.at));
      this.shadow.style.transform = `translate(${x * this.cell}px, ${y * this.cell}px)`;
    });
  }

  animBump(s, dir) {
    const [dx, dy] = DELTA[dir];
    return this.frames(160, p => {
      const k = Math.sin(p * Math.PI) * 0.12;
      this.die.style.transform = css(this.dieMatrix(s.x + dx * k, s.y + dy * k, s.at));
    }).then(() => this.placeDie(s));
  }

  animFall(s) {
    return this.frames(420, p => {
      const half = this.size / 2;
      const m = mul(T((s.x + 0.5) * this.cell - half, (s.y + 0.5) * this.cell - half, half - p * p * this.size * 2.2), orientationMatrix(s.at));
      this.die.style.transform = css(m);
      this.die.style.opacity = String(1 - p);
      this.shadow.style.opacity = String(1 - p);
    });
  }

  // ---- 提示層 ----
  clearHints() {
    this.hintLayer.querySelectorAll('.hint, .preview').forEach(e => e.remove());
  }

  showHint(dir) {
    this.clearHints();
    const s = this.state;
    const [dx, dy] = DELTA[dir];
    const el = document.createElement('div');
    el.className = 'hint';
    el.style.left = `calc(${s.x + dx} * var(--cell))`;
    el.style.top = `calc(${s.y + dy} * var(--cell))`;
    const rotDeg = { N: 0, E: 90, S: 180, W: 270 }[dir];
    el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" fill="#fff6c8" stroke="#f0a500" stroke-width="6"/><g transform="rotate(${rotDeg} 50 50)"><path d="M50 20 L74 50 H59 V78 H41 V50 H26 Z" fill="#c27400"/></g></svg>`;
    this.hintLayer.appendChild(el);
  }

  // 方向預覽：四周每一格標出滾過去後朝下的顏料
  showPreview(state) {
    this.hintLayer.querySelectorAll('.preview').forEach(e => e.remove());
    if (state.status !== 'playing') return;
    for (const dir of DIRS) {
      const p = previewMove(this.board, state, dir);
      if (!p) continue;
      const [dx, dy] = DELTA[dir];
      const el = document.createElement('div');
      el.className = 'preview' + (p.stampsTarget ? ' good' : '') + (p.fails ? ' bad' : '');
      el.style.left = `calc(${state.x + dx} * var(--cell))`;
      el.style.top = `calc(${state.y + dy} * var(--cell))`;
      if (p.fails) {
        el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="30" fill="none" stroke="#b3261e" stroke-width="8"/><path d="M30 30 L70 70" stroke="#b3261e" stroke-width="8"/></svg>`;
      } else if (p.color) {
        el.innerHTML = stampShape(p.color, 100, p.stampsTarget ? 0.95 : 0.4);
      } else {
        el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="7" fill="#3b2a20" opacity=".25"/></svg>`;
      }
      this.hintLayer.appendChild(el);
    }
  }
}

const perspectiveOf = (w, h, cell) => Math.round(Math.max(w, h) * cell * 2.6 + 400);

// 盤面（含外框、厚度與最後一排的骰子高度）投影到畫面後的範圍
// 數值要和 style.css 的 .scene（perspective-origin 50% 20%）與 .plane（34 度、上移 0.25 格）一致
function projectedBox(w, h, cell, viewH) {
  const P = perspectiveOf(w, h, cell), a = 34 * Math.PI / 180, oy = viewH * 0.2;
  const at = (y, z) => {
    const yy = y - cell * 0.25;
    const k = P / (P - (yy * Math.sin(a) + z * Math.cos(a)));
    return { k, y: oy + (viewH / 2 + yy * Math.cos(a) - z * Math.sin(a) - oy) * k };
  };
  const top = at(-h * cell / 2, cell), front = at((h / 2 + 0.14) * cell, 0), foot = at((h / 2 + 0.14) * cell, -0.3 * cell);
  return { width: (w + 0.28) * cell * front.k, top: Math.min(top.y, at(-(h / 2 + 0.14) * cell, 0).y), bottom: Math.max(front.y, foot.y) };
}

function tileClass(ch) {
  return {
    '.': 'floor', '#': 'floor', 'o': 'hole', 'r': 'floor', 'b': 'floor', 'i': 'ice', 'R': 'pool', 'B': 'pool',
    'w': 'wash', 'c': 'carpet', '^': 'arrow', 'v': 'arrow', '<': 'arrow', '>': 'arrow'
  }[ch] || 'floor';
}

function rollAt(at, dir) {
  const o = { ...at };
  if (dir === 'E') { o.E = at.U; o.D = at.E; o.W = at.D; o.U = at.W; }
  else if (dir === 'W') { o.W = at.U; o.D = at.W; o.E = at.D; o.U = at.E; }
  else if (dir === 'N') { o.N = at.U; o.D = at.N; o.S = at.D; o.U = at.S; }
  else if (dir === 'S') { o.S = at.U; o.D = at.S; o.N = at.D; o.U = at.N; }
  return o;
}

export { bottomColor };
