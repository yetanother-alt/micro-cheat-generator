// Sidebar tabs, mobile view switching, column count buttons and preview zoom.

import { $, els, state, isMobile, clamp, A4_WIDTH_PX } from './state.js';
import { renderBoxEditor } from './box-editor.js';
import { schedulePreview, renderNow } from './scheduler.js';

// Tailwind class sets for selected / unselected buttons.
const TAB_BTN = {
  base: 'flex-1 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition',
  active: 'text-[#0d3b66] dark:text-amber-400 border-[#0d3b66] dark:border-amber-400 bg-blue-50/50 dark:bg-amber-500/10',
  inactive:
    'text-zinc-500 hover:text-[#0d3b66] dark:hover:text-zinc-200 border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
};

const COL_BTN = {
  base: 'p-2.5 rounded-lg border text-xs transition-colors',
  active: 'border-[#0d3b66] dark:border-amber-400 bg-blue-50 dark:bg-amber-500/10 text-[#0d3b66] dark:text-amber-400 font-bold',
  inactive:
    'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:border-[#0d3b66] dark:hover:border-amber-400 hover:text-[#0d3b66] dark:hover:text-amber-400 font-medium text-zinc-700 dark:text-zinc-300'
};

const MOBILE_BTN = {
  base: 'w-12 h-12 rounded-full flex items-center justify-center active:scale-95 transition-all duration-300',
  active:
    'bg-[#0d3b66] dark:bg-amber-500 text-white dark:text-black font-bold shadow-md shadow-[#0d3b66]/30 dark:shadow-amber-500/20 hover:scale-105',
  inactive:
    'bg-transparent text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-[#0d3b66] dark:hover:text-amber-400'
};

const styleBtn = (el, classes, active) => {
  el.className = `${classes.base} ${active ? classes.active : classes.inactive}`;
};

export function switchTab(name) {
  document.querySelectorAll('.tab-content').forEach((el) => el.classList.toggle('active', el.id === `tab-${name}`));
  document.querySelectorAll('[data-tab]').forEach((btn) => styleBtn(btn, TAB_BTN, btn.dataset.tab === name));
}

/** Mobile only: 'tabs' shows the editor, 'preview' shows the pages. */
export function setMobileMode(mode) {
  document.body.classList.remove('mobile-view-tabs', 'mobile-view-preview');
  document.body.classList.add(`mobile-view-${mode}`);
  document.querySelectorAll('[data-mobile-mode]').forEach((btn) =>
    styleBtn(btn, MOBILE_BTN, btn.dataset.mobileMode === mode)
  );
  if (mode === 'preview') renderNow();
}

export function setColumns(num, shouldSave = true) {
  state.cols = num;
  document.querySelectorAll('[data-cols]').forEach((btn) => styleBtn(btn, COL_BTN, Number(btn.dataset.cols) === num));
  if (state.boxMode) renderBoxEditor();
  if (shouldSave) schedulePreview();
}

// ---------- Zoom ----------

export function applyZoom() {
  els.zoom.style.transform = `scale(${state.zoom})`;
  els.zoom.style.transformOrigin = isMobile() && state.zoom > 1 ? 'top left' : 'top center';
}

export function changeZoom(delta) {
  state.zoom = clamp(state.zoom + delta, 0.2, 2.5);
  applyZoom();
}

export function fitWidth() {
  state.zoom = Math.min(2, ($('previewScrollArea').clientWidth - 40) / A4_WIDTH_PX);
  applyZoom();
}
