// 自訂元件：Modal、捲動區＋自繪捲軸、開關、滑桿、下拉選單、提示
import { icon } from './art.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const h = (tag, attrs = {}, html = '') => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (html) el.innerHTML = html;
  return el;
};

// ---- 捲動區：隱藏原生捲軸，自己畫一條可拖曳的捲軸 ----
export function scrollArea(el) {
  if (el._sa) { el._sa.update(); return el._sa; }
  el.classList.add('sa');
  const view = h('div', { class: 'sa-view', tabindex: '-1' });
  while (el.firstChild) view.appendChild(el.firstChild);
  const bar = h('div', { class: 'sa-bar', 'aria-hidden': 'true' });
  const thumb = h('div', { class: 'sa-thumb' });
  bar.appendChild(thumb);
  el.append(view, bar);
  const update = () => {
    const ratio = view.clientHeight / view.scrollHeight;
    const need = ratio < 0.995;
    el.classList.toggle('sa-active', need);
    if (!need) return;
    const th = Math.max(28, bar.clientHeight * ratio);
    const max = view.scrollHeight - view.clientHeight;
    const y = max ? (view.scrollTop / max) * (bar.clientHeight - th) : 0;
    thumb.style.height = th + 'px';
    thumb.style.transform = `translateY(${y}px)`;
  };
  view.addEventListener('scroll', update, { passive: true });
  let drag = null;
  thumb.addEventListener('pointerdown', e => {
    e.preventDefault();
    thumb.setPointerCapture(e.pointerId);
    drag = { y: e.clientY, top: view.scrollTop };
    el.classList.add('sa-drag');
  });
  thumb.addEventListener('pointermove', e => {
    if (!drag) return;
    const th = thumb.offsetHeight;
    const max = view.scrollHeight - view.clientHeight;
    view.scrollTop = drag.top + (e.clientY - drag.y) * max / Math.max(1, bar.clientHeight - th);
  });
  const end = () => { drag = null; el.classList.remove('sa-drag'); };
  thumb.addEventListener('pointerup', end);
  thumb.addEventListener('pointercancel', end);
  bar.addEventListener('pointerdown', e => {
    if (e.target !== bar) return;
    const r = bar.getBoundingClientRect();
    view.scrollTop += (e.clientY < r.top + thumb.offsetTop ? -1 : 1) * view.clientHeight * 0.8;
  });
  const ro = new ResizeObserver(update);
  ro.observe(view);
  const mo = new MutationObserver(update);
  mo.observe(view, { childList: true, subtree: true });
  el._sa = { view, update };
  requestAnimationFrame(update);
  return el._sa;
}

// ---- Modal：遮罩、焦點鎖定、Esc 關閉、關閉後焦點回原處 ----
const modalStack = [];
export function openModal({ title, body, footer, onClose, className = '', closable = true, labelledBy }) {
  const prev = document.activeElement;
  const layer = h('div', { class: 'modal-layer ' + className });
  const dlg = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  const titleId = 'm' + Math.random().toString(36).slice(2, 8);
  if (title) {
    const head = h('div', { class: 'modal-head' });
    head.appendChild(h('h2', { id: titleId }, title));
    if (closable) {
      head.appendChild(h('button', { class: 'icon-btn', 'aria-label': 'close', 'data-close': '1', onclick: () => close() }, icon('close')));
    }
    dlg.appendChild(head);
    dlg.setAttribute('aria-labelledby', titleId);
  } else if (labelledBy) dlg.setAttribute('aria-labelledby', labelledBy);
  const content = h('div', { class: 'modal-body scroll' });
  if (typeof body === 'string') content.innerHTML = body; else content.appendChild(body);
  dlg.appendChild(content);
  if (footer) { footer.classList.add('modal-foot'); dlg.appendChild(footer); }
  layer.appendChild(dlg);
  document.getElementById('overlay-root').appendChild(layer);
  layer.addEventListener('pointerdown', e => { if (e.target === layer && closable) close(); });
  const onKey = e => {
    if (modalStack[modalStack.length - 1] !== api) return;
    if (document.querySelector('.result-share-dialog-layer')) return;
    if (e.key === 'Escape' && closable) { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Tab') {
      const f = [...dlg.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')].filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  let closed = false;
  function close(reason) {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    layer.classList.add('closing');
    setTimeout(() => layer.remove(), 140);
    modalStack.splice(modalStack.indexOf(api), 1);
    if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true });
    onClose && onClose(reason);
  }
  const api = { layer, dlg, content, close };
  modalStack.push(api);
  requestAnimationFrame(() => {
    const f = dlg.querySelector('[data-autofocus]') || dlg.querySelector('button:not([data-close])') || dlg.querySelector('button');
    f && f.focus({ preventScroll: true });
    dlg.querySelectorAll('.scroll').forEach(scrollArea);
  });
  return api;
}

export function closeAllModals(reason) { [...modalStack].reverse().forEach(m => m.close(reason)); }

export function anyModalOpen() { return modalStack.length > 0; }

// ---- 開關 ----
export function switchControl(label, value, onChange, sub) {
  const row = h('div', { class: 'set-row' });
  const id = 's' + Math.random().toString(36).slice(2, 8);
  row.innerHTML = `<div class="set-label"><span id="${id}">${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const btn = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!!value), 'aria-labelledby': id }, '<span class="knob"></span>');
  btn.addEventListener('click', () => {
    const v = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(v));
    onChange(v);
  });
  row.appendChild(btn);
  row.set = v => btn.setAttribute('aria-checked', String(!!v));
  return row;
}

// ---- 滑桿 ----
export function sliderControl(label, value, onChange) {
  const wrap = h('div', { class: 'slider-wrap' });
  const sl = h('div', { class: 'slider', role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100' });
  sl.innerHTML = '<div class="slider-track"><div class="slider-fill"></div></div><div class="slider-thumb"></div>';
  const set = (v, emit) => {
    v = Math.max(0, Math.min(1, v));
    sl.style.setProperty('--v', v);
    sl.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    if (emit) onChange(v);
  };
  set(value, false);
  const fromEvent = e => {
    const r = sl.getBoundingClientRect();
    set((e.clientX - r.left) / r.width, true);
  };
  sl.addEventListener('pointerdown', e => { sl.setPointerCapture(e.pointerId); fromEvent(e); sl.dataset.drag = '1'; });
  sl.addEventListener('pointermove', e => { if (sl.dataset.drag) fromEvent(e); });
  sl.addEventListener('pointerup', () => { delete sl.dataset.drag; });
  sl.addEventListener('keydown', e => {
    const cur = +sl.getAttribute('aria-valuenow') / 100;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); set(cur + 0.1, true); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); set(cur - 0.1, true); }
  });
  wrap.appendChild(sl);
  wrap.set = v => set(v, false);
  return wrap;
}

// ---- 下拉選單（語言） ----
export function dropdown(anchor, items, current, onPick) {
  closeDropdowns();
  const menu = h('div', { class: 'dropdown', role: 'listbox' });
  for (const it of items) {
    const b = h('button', { class: 'dd-item' + (it.value === current ? ' on' : ''), role: 'option', 'aria-selected': String(it.value === current) }, `<span>${it.label}</span>${it.value === current ? icon('check', 18) : ''}`);
    b.addEventListener('click', () => { closeDropdowns(); onPick(it.value); anchor.focus(); });
    menu.appendChild(b);
  }
  document.getElementById('overlay-root').appendChild(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.top = r.bottom + 6 + 'px';
  menu.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
  anchor.setAttribute('aria-expanded', 'true');
  const off = e => {
    if (!menu.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closeDropdowns();
  };
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); closeDropdowns(); anchor.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const list = [...menu.querySelectorAll('button')];
      const i = list.indexOf(document.activeElement);
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus();
    }
  };
  setTimeout(() => document.addEventListener('pointerdown', off), 0);
  document.addEventListener('keydown', key, true);
  menu._cleanup = () => {
    document.removeEventListener('pointerdown', off);
    document.removeEventListener('keydown', key, true);
    anchor.setAttribute('aria-expanded', 'false');
  };
  (menu.querySelector('.on') || menu.querySelector('button')).focus();
}

export function closeDropdowns() {
  document.querySelectorAll('.dropdown').forEach(m => { m._cleanup && m._cleanup(); m.remove(); });
}

// ---- 提示訊息 ----
export function toast(text, ms = 1800) {
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.getElementById('overlay-root').appendChild(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 300);
}
