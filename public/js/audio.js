// 音效與背景音樂：全部用 Web Audio 即時合成（沒有外部音檔，授權單純）
let ctx = null;
let master = null, sfxGain = null, bgmGain = null;
let settings = { bgm: true, bgmVol: 0.5, sfx: true, sfxVol: 0.8 };
let bgmTimer = null, bgmStep = 0, bgmWorld = 1, bgmWanted = false;

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.connect(ctx.destination);
  sfxGain = ctx.createGain();
  bgmGain = ctx.createGain();
  sfxGain.connect(master);
  bgmGain.connect(master);
  applyVolumes();
  if (bgmWanted) startLoop();
}

// 切到別的分頁或鎖螢幕時安靜下來
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
}

export function setAudioSettings(s) {
  settings = { ...settings, ...s };
  applyVolumes();
  if (settings.bgm && bgmWanted) startLoop(); else stopLoop();
}

function applyVolumes() {
  if (!ctx) return;
  sfxGain.gain.value = settings.sfx ? settings.sfxVol * 0.9 : 0;
  bgmGain.gain.value = settings.bgm ? settings.bgmVol * 0.22 : 0;
}

function tone(freq, dur, { type = 'sine', vol = 0.5, at = 0, slide = 0, dest } = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(dest || sfxGain);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur, { vol = 0.3, at = 0, freq = 800 } = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(sfxGain);
  src.start(t0);
}

export function sfx(name) {
  if (!ctx || !settings.sfx) return;
  switch (name) {
    case 'roll': tone(150, 0.09, { type: 'triangle', vol: 0.5, slide: 0.6 }); noise(0.06, { vol: 0.18, freq: 500 }); break;
    case 'slide': noise(0.35, { vol: 0.12, freq: 2600 }); tone(900, 0.3, { type: 'sine', vol: 0.06, slide: 1.4 }); break;
    case 'bump': tone(90, 0.12, { type: 'square', vol: 0.12, slide: 0.7 }); break;
    case 'stamp': tone(520, 0.08, { type: 'sine', vol: 0.5, slide: 1.8 }); tone(1046, 0.18, { type: 'triangle', vol: 0.25, at: 0.06 }); break;
    case 'mark': tone(330, 0.07, { type: 'sine', vol: 0.25, slide: 1.4 }); break;
    case 'paint': noise(0.18, { vol: 0.2, freq: 1200 }); tone(400, 0.15, { type: 'sine', vol: 0.2, slide: 1.5 }); break;
    case 'wash': for (let i = 0; i < 4; i++) tone(700 + i * 160, 0.08, { type: 'sine', vol: 0.15, at: i * 0.05, slide: 1.6 }); break;
    case 'fall': tone(700, 0.5, { type: 'sine', vol: 0.3, slide: 0.15 }); break;
    case 'fail': tone(220, 0.25, { type: 'sawtooth', vol: 0.12, slide: 0.8 }); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, { type: 'triangle', vol: 0.35, at: i * 0.1 })); break;
    case 'hint': tone(880, 0.12, { type: 'sine', vol: 0.25 }); tone(1320, 0.14, { type: 'sine', vol: 0.18, at: 0.08 }); break;
    case 'click': tone(660, 0.05, { type: 'triangle', vol: 0.2 }); break;
    case 'undo': tone(500, 0.08, { type: 'triangle', vol: 0.2, slide: 0.7 }); break;
    default: break;
  }
}

// 同一主旋律，每個世界換樂器音色
const MELODY = [72, 76, 79, 76, 74, 77, 81, 77, 76, 79, 84, 79, 77, 74, 72, null,
  72, 74, 76, 72, 77, 76, 74, 71, 72, 76, 79, 84, 83, 79, 76, null];
const BASS = [48, 48, 53, 53, 55, 55, 48, 48];
const VOICE = {
  1: { type: 'triangle', dur: 0.22 }, // 木琴
  2: { type: 'sine', dur: 0.4 },      // 鐘琴
  3: { type: 'square', dur: 0.12 },   // 玩具琴
  4: { type: 'triangle', dur: 0.32 }, // 木笛
  5: { type: 'sine', dur: 0.18 },     // 泡泡
  6: { type: 'sawtooth', dur: 0.2 }   // 電子
};
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

export function playBgm(world = 1) {
  bgmWorld = world;
  bgmWanted = true;
  if (settings.bgm) startLoop();
}

export function stopBgm() {
  bgmWanted = false;
  stopLoop();
}

function startLoop() {
  if (!ctx || bgmTimer) return;
  const beat = 0.26;
  bgmTimer = setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    const v = VOICE[bgmWorld] || VOICE[1];
    const note = MELODY[bgmStep % MELODY.length];
    if (note) tone(midi(note), v.dur, { type: v.type, vol: v.type === 'sawtooth' || v.type === 'square' ? 0.12 : 0.3, dest: bgmGain });
    if (bgmStep % 4 === 0) tone(midi(BASS[(bgmStep / 4) % BASS.length]), 0.5, { type: 'sine', vol: 0.35, dest: bgmGain });
    bgmStep++;
  }, beat * 1000);
}

function stopLoop() {
  if (bgmTimer) clearInterval(bgmTimer);
  bgmTimer = null;
}
