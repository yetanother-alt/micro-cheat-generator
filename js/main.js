// Entry point: wires the page's controls to the feature modules and starts the app.
//
// Modules:
//   state.js       shared state, DOM refs, helpers
//   scheduler.js   debounced preview rendering
//   markup.js      [B]/[HL]/[RED]/[BLUE]/[SUP]/[SUB]/[IMG:n]/---/# headings/$math$ -> HTML, tag-safe line splitting
//   layout.js      builds the A4 preview pages (flow mode and box mode)
//   box-editor.js  "separate box per column" editor
//   drag.js        column drag and drop
//   editor.js      toolbar actions on the active textarea
//   images.js      image upload and width controls
//   source-jump.js click in preview -> select in editor
//   ui.js          tabs, mobile view, column buttons, zoom
//   print.js       PDF export via print dialog
//   autofit.js     largest font size that fits the pages / columns
//   storage.js     localStorage save/load

import { $, els, state, isMobile, newBoxPage } from './state.js';
import { initScheduler, schedulePreview, renderNow } from './scheduler.js';
import { renderPages, invalidateLayout } from './layout.js';
import { renderBoxEditor, setBoxMode } from './box-editor.js';
import { isEditorInput, trackActiveInput, initShortcuts, wrapText, wrapMath, insertText } from './editor.js';
import { handleImageUpload, resetImages } from './images.js';
import { initSourceJump } from './source-jump.js';
import { switchTab, setMobileMode, setColumns, applyZoom, changeZoom, fitWidth } from './ui.js';
import { downloadPDF, initPrintEvents } from './print.js';
import { autoFit, updateAutoFitMode } from './autofit.js';
import { saveState, loadState } from './storage.js';

function clearAll() {
  if (!confirm('Are you sure you want to clear all notes?')) return;
  els.text.value = '';
  state.boxPages = [newBoxPage()];
  if (state.boxMode) renderBoxEditor();
  resetImages();
  schedulePreview();
}

/** Range slider with a value label next to it, e.g. "10mm". */
function bindRange(id, labelId, unit) {
  $(id).addEventListener('input', (e) => {
    if (labelId) $(labelId).innerText = e.target.value + unit;
    schedulePreview();
  });
}

/** Mobile: hide chrome while the keyboard is up. */
function initMobileTypingMode() {
  if (!isMobile()) return;
  document.addEventListener('focusin', (e) => {
    if (isEditorInput(e.target)) document.body.classList.add('typing-mode');
  });
  document.addEventListener('focusout', (e) => {
    if (isEditorInput(e.target)) setTimeout(() => document.body.classList.remove('typing-mode'), 200);
  });
}

function bindControls() {
  // header
  $('clearBtn').addEventListener('click', clearAll);
  $('downloadBtn').addEventListener('click', downloadPDF);

  // sidebar tabs
  document.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  // editor + toolbar
  els.text.addEventListener('input', schedulePreview);
  document.querySelectorAll('[data-wrap]').forEach((btn) => btn.addEventListener('click', () => wrapText(btn.dataset.wrap)));
  document.querySelectorAll('[data-math]').forEach((btn) =>
    btn.addEventListener('click', () => wrapMath(btn.dataset.math === 'display'))
  );
  document.querySelectorAll('[data-insert]').forEach((btn) =>
    btn.addEventListener('click', () => insertText(btn.dataset.insert))
  );
  $('insertImgBtn').addEventListener('click', () => $('insertImgInput').click());
  $('insertImgInput').addEventListener('change', handleImageUpload);

  // layout tab
  document.querySelectorAll('[data-cols]').forEach((btn) => btn.addEventListener('click', () => setColumns(Number(btn.dataset.cols))));
  bindRange('pageMargin', 'marginVal', 'mm');
  bindRange('columnGap', 'gapVal', 'mm');
  $('cutLinesToggle').addEventListener('change', schedulePreview);
  $('boxModeToggle').addEventListener('change', (e) => {
    setBoxMode(e.target.checked);
    updateAutoFitMode();
  });

  // style tab
  $('fontFamily').addEventListener('change', schedulePreview);
  bindRange('fontSize', 'fontSizeVal', 'pt');
  bindRange('lineHeight');
  $('autoFitBtn').addEventListener('click', autoFit);
  $('fitPages').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') autoFit();
  });

  // preview
  $('fitWidthChip').addEventListener('click', fitWidth);
  $('zoomInBtn').addEventListener('click', () => changeZoom(0.1));
  $('zoomOutBtn').addEventListener('click', () => changeZoom(-0.1));

  // mobile nav
  document.querySelectorAll('[data-mobile-mode]').forEach((btn) =>
    btn.addEventListener('click', () => setMobileMode(btn.dataset.mobileMode))
  );
}

initScheduler({ render: renderPages, save: saveState });
bindControls();
trackActiveInput();
initShortcuts();
initSourceJump();
initPrintEvents();
applyZoom();

// A web font (Inter, Roboto Mono, KaTeX's math fonts) only downloads once a page uses it, and the layout
// measured with the fallback font is wrong (page breaks, "words cut"): measure again.
document.fonts?.addEventListener('loadingdone', () => {
  invalidateLayout(); // same text and settings, but every line may now measure differently
  renderNow();
});

window.addEventListener('load', async () => {
  initMobileTypingMode();
  // offline support (sw.js); service workers need http(s), not file://
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  loadState();
  updateAutoFitMode();
  if (document.fonts?.ready) await document.fonts.ready;
  renderNow();
});
