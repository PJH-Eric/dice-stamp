// 全部自繪 SVG（不用 emoji、不用圖片檔）
export const INK = { 1: '#d8433b', 2: '#2c62c4' };
export const INK_DARK = { 1: '#9e2620', 2: '#1b3f86' };

// 貓掌（紅）
export function paw(color = INK[1], size = 100, opacity = 1) {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" style="opacity:${opacity}">
  <g fill="${color}">
    <ellipse cx="50" cy="64" rx="21" ry="17"/>
    <ellipse cx="25" cy="42" rx="9" ry="11" transform="rotate(-18 25 42)"/>
    <ellipse cx="41" cy="27" rx="9" ry="12" transform="rotate(-6 41 27)"/>
    <ellipse cx="59" cy="27" rx="9" ry="12" transform="rotate(6 59 27)"/>
    <ellipse cx="75" cy="42" rx="9" ry="11" transform="rotate(18 75 42)"/>
  </g></svg>`;
}

// 星星（藍）
export function star(color = INK[2], size = 100, opacity = 1) {
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" style="opacity:${opacity}">
  <path fill="${color}" stroke="${color}" stroke-width="6" stroke-linejoin="round"
    d="M50 12 L61 37 L88 40 L67 58 L73 85 L50 71 L27 85 L33 58 L12 40 L39 37 Z"/></svg>`;
}

export function stampShape(colorId, size = 100, opacity = 1, color) {
  return colorId === 2 ? star(color || INK[2], size, opacity) : paw(color || INK[1], size, opacity);
}

// 目標圈：虛線圈＋淡淡的形狀浮水印；蓋好後變實心印章
export function targetSvg(colorId, done) {
  const c = INK[colorId];
  if (done) {
    return `<svg viewBox="0 0 100 100" class="tg done" aria-hidden="true">
      <circle cx="50" cy="50" r="40" fill="${c}" opacity=".16"/>
      <circle cx="50" cy="50" r="40" fill="none" stroke="${c}" stroke-width="6"/>
      <g transform="translate(20 20) scale(.6)">${stampInner(colorId, c, 1)}</g></svg>`;
  }
  return `<svg viewBox="0 0 100 100" class="tg" aria-hidden="true">
    <circle cx="50" cy="50" r="40" fill="#fff" fill-opacity=".35" stroke="${c}" stroke-width="5" stroke-dasharray="11 8" stroke-linecap="round"/>
    <g transform="translate(26 26) scale(.48)">${stampInner(colorId, c, .45)}</g></svg>`;
}

function stampInner(colorId, c, op) {
  if (colorId === 2) {
    return `<path fill="${c}" opacity="${op}" stroke="${c}" stroke-width="6" stroke-linejoin="round" d="M50 12 L61 37 L88 40 L67 58 L73 85 L50 71 L27 85 L33 58 L12 40 L39 37 Z"/>`;
  }
  return `<g fill="${c}" opacity="${op}"><ellipse cx="50" cy="64" rx="21" ry="17"/><ellipse cx="25" cy="42" rx="9" ry="11"/><ellipse cx="41" cy="27" rx="9" ry="12"/><ellipse cx="59" cy="27" rx="9" ry="12"/><ellipse cx="75" cy="42" rx="9" ry="11"/></g>`;
}

// 骰子點數
const PIPS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]]
};

export function dieFace(pip, inkColor) {
  const dots = PIPS[pip].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${pip === 1 ? 11 : 8.5}" fill="${pip === 1 ? '#c2453b' : '#4a3a30'}"/>`).join('');
  let ink = '';
  if (inkColor) {
    const c = INK[inkColor];
    ink = `<path d="M18 30 C10 14 34 8 46 14 C58 4 86 10 84 30 C96 40 92 66 84 74 C88 92 60 94 50 86 C38 96 12 90 16 72 C4 62 8 40 18 30 Z" fill="${c}"/>
      <path d="M26 26 C34 18 44 22 40 30" stroke="#fff" stroke-opacity=".45" stroke-width="5" fill="none" stroke-linecap="round"/>
      <g transform="translate(25 25) scale(.5)">${inkColor === 2
        ? `<path fill="#fff" fill-opacity=".92" d="M50 12 L61 37 L88 40 L67 58 L73 85 L50 71 L27 85 L33 58 L12 40 L39 37 Z"/>`
        : `<g fill="#fff" fill-opacity=".92"><ellipse cx="50" cy="64" rx="21" ry="17"/><ellipse cx="25" cy="42" rx="9" ry="11"/><ellipse cx="41" cy="27" rx="9" ry="12"/><ellipse cx="59" cy="27" rx="9" ry="12"/><ellipse cx="75" cy="42" rx="9" ry="11"/></g>`}</g>`;
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="3" y="3" width="94" height="94" rx="18" fill="#fffaf0"/>${inkColor ? ink : dots}</svg>`;
}

// 地形圖示
export function tileSvg(ch, world) {
  switch (ch) {
    case 'o':
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="52" rx="44" ry="42" fill="#2a1d17"/><ellipse cx="50" cy="56" rx="34" ry="30" fill="#0f0a08"/><path d="M12 42 Q50 20 88 42" stroke="#5a4334" stroke-width="5" fill="none"/></svg>`;
    case 'i':
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#bfe7fb"/><path d="M8 30 L34 8 M20 70 L70 18 M60 92 L92 60" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".85"/><rect x="2" y="2" width="96" height="96" fill="none" stroke="#86c8ea" stroke-width="4"/></svg>`;
    case 'R': case 'B': {
      const c = ch === 'R' ? INK[1] : INK[2];
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M20 22 C40 6 72 10 84 26 C98 44 92 76 74 86 C56 98 24 94 14 74 C4 56 6 34 20 22 Z" fill="${c}"/><ellipse cx="38" cy="34" rx="12" ry="6" fill="#fff" opacity=".45"/>${ch === 'R' ? `<g transform="translate(30 34) scale(.42)">${stampInner(1, '#fff', .75)}</g>` : `<g transform="translate(30 34) scale(.42)">${stampInner(2, '#fff', .75)}</g>`}</svg>`;
    }
    case 'w':
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="6" y="6" width="88" height="88" rx="26" fill="#7fd0f0"/><rect x="14" y="14" width="72" height="72" rx="20" fill="#bfeaff"/><circle cx="34" cy="38" r="10" fill="#fff" opacity=".9"/><circle cx="58" cy="30" r="7" fill="#fff" opacity=".85"/><circle cx="64" cy="58" r="12" fill="#fff" opacity=".8"/><circle cx="38" cy="66" r="6" fill="#fff" opacity=".9"/></svg>`;
    case 'c':
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="4" y="4" width="92" height="92" rx="8" fill="#fffdf8" stroke="#e3d6c3" stroke-width="3"/><path d="M14 30 H86 M14 50 H86 M14 70 H86" stroke="#eadfcf" stroke-width="4" stroke-dasharray="3 6" stroke-linecap="round"/><path d="M4 18 h92 M4 82 h92" stroke="#f0b7c0" stroke-width="3"/></svg>`;
    case '^': case 'v': case '<': case '>': {
      const rot = { '^': 0, '>': 90, 'v': 180, '<': 270 }[ch];
      return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="8" y="8" width="84" height="84" rx="14" fill="#ffd34d" stroke="#c48a00" stroke-width="4"/><g transform="rotate(${rot} 50 50)"><path d="M50 18 L78 50 H60 V82 H40 V50 H22 Z" fill="#3b2a20"/></g></svg>`;
    }
    default:
      return '';
  }
}

// 圖示（細線）
const ICONS = {
  gear: '<path d="M10.3 4.3c.4-1.8 2.9-1.8 3.4 0a1.7 1.7 0 002.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 001 2.5c1.8.4 1.8 2.9 0 3.4a1.7 1.7 0 00-1 2.6c.9 1.5-.8 3.3-2.4 2.4a1.7 1.7 0 00-2.6 1c-.4 1.8-2.9 1.8-3.4 0a1.7 1.7 0 00-2.5-1c-1.6.9-3.3-.9-2.4-2.4a1.7 1.7 0 00-1.1-2.6c-1.8-.4-1.8-2.9 0-3.4a1.7 1.7 0 001.1-2.5c-.9-1.6.8-3.3 2.4-2.4a1.7 1.7 0 002.5-1.1z"/><circle cx="12" cy="12" r="3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  restart: '<path d="M20 12a8 8 0 11-2.3-5.6"/><path d="M20 4v5h-5"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0012 3z"/>',
  heart: '<path d="M12 20C5 15 3 11.500 3 8.500a4.500 4.500 0 019-1.500 4.500 4.500 0 019 1.500c0 3-2 6.500-9 11.500z"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="12" cy="12" r="1.2"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4M12 13v4M8 20h8"/>',
  book: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'
};

export function icon(name, size = 22) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

export function starIcon(filled, size = 22) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="M12 2.6l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 16.8l-5.8 3.3 1.4-6.4L2.7 9.3l6.5-.7z" fill="${filled ? '#f6b51e' : 'none'}" stroke="${filled ? '#b8790a' : '#c9b9a3'}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

// 世界主題
export const WORLD_THEME = {
  1: { name: 'meadow', bg: '#bfe39a', bg2: '#a3d47b', tile: '#d7efb5', tile2: '#c9e8a2', edge: '#7cb158', rock: '#9c8f80', accent: '#4f9a3a' },
  2: { name: 'snow', bg: '#d9ecfa', bg2: '#c3dff4', tile: '#f7fbff', tile2: '#eaf3fb', edge: '#a8c6de', rock: '#8798aa', accent: '#3d84c4' },
  3: { name: 'candy', bg: '#ffd9e4', bg2: '#ffc6d6', tile: '#fff1f5', tile2: '#ffe3ec', edge: '#e79ab2', rock: '#c27b9b', accent: '#d64f86' },
  4: { name: 'forest', bg: '#8fbf8a', bg2: '#77ad72', tile: '#cfe4b8', tile2: '#bfd9a5', edge: '#5f8d4f', rock: '#7a6a58', accent: '#2f6b3a' },
  5: { name: 'bath', bg: '#cdeff3', bg2: '#b5e4ea', tile: '#ffffff', tile2: '#e9f7fa', edge: '#8ccfd8', rock: '#9fb4bb', accent: '#1f9bb0' },
  6: { name: 'space', bg: '#2b2350', bg2: '#221b42', tile: '#5b5490', tile2: '#4e4882', edge: '#8c84d6', rock: '#8a83a8', accent: '#b89cff' }
};

// 世界卡片／首頁插畫
export function worldScene(id) {
  const t = WORLD_THEME[id];
  const deco = {
    1: `<circle cx="160" cy="26" r="14" fill="#ffe27a"/><path d="M0 70 Q50 48 100 66 T200 60 V100 H0Z" fill="${t.bg2}"/><g fill="#fff" opacity=".9"><circle cx="40" cy="30" r="8"/><circle cx="50" cy="26" r="10"/><circle cx="62" cy="31" r="8"/></g>`,
    2: `<path d="M0 64 L40 30 L70 56 L110 18 L150 54 L200 34 V100 H0Z" fill="#fff"/><g fill="#fff">${[20, 60, 120, 170, 90].map((x, i) => `<circle cx="${x}" cy="${12 + (i * 9) % 30}" r="3"/>`).join('')}</g>`,
    3: `<g>${[30, 80, 130, 175].map((x, i) => `<circle cx="${x}" cy="${68 - i % 2 * 8}" r="16" fill="${['#ff8fb1', '#ffd166', '#8fd6ff', '#b69cff'][i]}"/><path d="M${x} ${84 - i % 2 * 8} v16" stroke="#fff" stroke-width="4"/>`).join('')}</g>`,
    4: `<g fill="#3f7a3a">${[20, 60, 110, 160, 190].map(x => `<path d="M${x} 20 L${x + 22} 80 H${x - 22}Z"/>`).join('')}</g><g fill="#6a4a2f">${[20, 60, 110, 160, 190].map(x => `<rect x="${x - 3}" y="80" width="6" height="14"/>`).join('')}</g>`,
    5: `<g fill="#fff" opacity=".9">${[[30, 60, 12], [60, 40, 8], [120, 70, 16], [160, 36, 10], [180, 70, 7]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g><path d="M0 84 Q50 74 100 84 T200 84 V100 H0Z" fill="#7fd0f0"/>`,
    6: `<g fill="#fff">${[[20, 20], [60, 50], [100, 14], [150, 40], [180, 16], [40, 80], [130, 82]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8"/>`).join('')}</g><circle cx="150" cy="70" r="20" fill="#ff9a62"/><ellipse cx="150" cy="70" rx="32" ry="7" fill="none" stroke="#ffd2a8" stroke-width="3"/>`
  }[id];
  return `<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="100" fill="${t.bg}"/>${deco}</svg>`;
}

// 大印章收集貼紙：六種動物
const ANIMALS = ['cat', 'dog', 'rabbit', 'bear', 'penguin', 'frog'];
export function sticker(world, seg, unlocked = true, size = 64) {
  const kind = ANIMALS[(world - 1 + seg) % 6];
  const t = WORLD_THEME[world];
  if (!unlocked) {
    return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="#c9b9a3" stroke-width="4" stroke-dasharray="8 7"/><text x="50" y="62" text-anchor="middle" font-size="34" font-weight="700" fill="#c9b9a3">?</text></svg>`;
  }
  const face = {
    cat: `<path d="M22 40 L26 12 L44 30 Z M78 40 L74 12 L56 30 Z" fill="#f2a65a"/><circle cx="50" cy="56" r="30" fill="#f2a65a"/>`,
    dog: `<ellipse cx="22" cy="44" rx="11" ry="20" fill="#8a5a3a"/><ellipse cx="78" cy="44" rx="11" ry="20" fill="#8a5a3a"/><circle cx="50" cy="56" r="30" fill="#d9a46c"/>`,
    rabbit: `<ellipse cx="38" cy="20" rx="8" ry="20" fill="#f4f0ec"/><ellipse cx="62" cy="20" rx="8" ry="20" fill="#f4f0ec"/><ellipse cx="38" cy="22" rx="4" ry="13" fill="#f6b8c6"/><ellipse cx="62" cy="22" rx="4" ry="13" fill="#f6b8c6"/><circle cx="50" cy="58" r="28" fill="#f4f0ec"/>`,
    bear: `<circle cx="26" cy="32" r="11" fill="#8b6040"/><circle cx="74" cy="32" r="11" fill="#8b6040"/><circle cx="50" cy="56" r="30" fill="#8b6040"/><ellipse cx="50" cy="66" rx="14" ry="10" fill="#d8b08a"/>`,
    penguin: `<circle cx="50" cy="54" r="32" fill="#2e3440"/><ellipse cx="50" cy="60" rx="22" ry="24" fill="#fff"/>`,
    frog: `<circle cx="32" cy="30" r="12" fill="#6cc04a"/><circle cx="68" cy="30" r="12" fill="#6cc04a"/><ellipse cx="50" cy="60" rx="34" ry="26" fill="#6cc04a"/>`
  }[kind];
  const eyesY = kind === 'frog' ? 30 : 52;
  const eyesX = kind === 'frog' ? [32, 68] : [39, 61];
  const eyes = `<circle cx="${eyesX[0]}" cy="${eyesY}" r="4.5" fill="#2a1d17"/><circle cx="${eyesX[1]}" cy="${eyesY}" r="4.5" fill="#2a1d17"/><circle cx="${eyesX[0] + 1.5}" cy="${eyesY - 1.5}" r="1.4" fill="#fff"/><circle cx="${eyesX[1] + 1.5}" cy="${eyesY - 1.5}" r="1.4" fill="#fff"/>`;
  const mouth = kind === 'penguin'
    ? `<path d="M44 62 L56 62 L50 70 Z" fill="#f5a623"/>`
    : `<ellipse cx="50" cy="64" rx="4" ry="3" fill="#3b2a20"/><path d="M42 70 Q50 76 58 70" stroke="#3b2a20" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  const cheeks = `<circle cx="30" cy="66" r="5" fill="#ff8fa3" opacity=".55"/><circle cx="70" cy="66" r="5" fill="#ff8fa3" opacity=".55"/>`;
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="${t.tile}" stroke="${t.accent}" stroke-width="4"/>${face}${eyes}${mouth}${cheeks}</svg>`;
}

export function logoSvg() {
  return `<svg viewBox="0 0 360 150" class="logo-art" aria-hidden="true">
    <ellipse cx="180" cy="132" rx="150" ry="14" fill="#000" opacity=".08"/>
    <g opacity=".95">${[[40, 108, -14], [82, 112, 8], [124, 104, -6], [166, 112, 12]].map(([x, y, r]) => `<g transform="translate(${x - 16} ${y - 16}) rotate(${r} 16 16) scale(.32)">${stampInner(1, INK[1], .9)}</g>`).join('')}</g>
    <g transform="translate(212 22) rotate(-10 58 58)">
      <rect x="6" y="14" width="104" height="104" rx="22" fill="#e9dcc3"/>
      <rect x="0" y="0" width="104" height="104" rx="22" fill="#fffaf0" stroke="#3b2a20" stroke-width="5"/>
      <circle cx="30" cy="30" r="9" fill="#4a3a30"/><circle cx="52" cy="52" r="9" fill="#4a3a30"/><circle cx="74" cy="74" r="9" fill="#4a3a30"/>
      <path d="M104 22 C120 30 118 70 106 86 L104 86 Z" fill="${INK[1]}"/>
    </g>
  </svg>`;
}
