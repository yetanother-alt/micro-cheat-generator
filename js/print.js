// PDF export via the browser's print dialog ("Save as PDF"): text stays real vector text.
// Only #printRoot (a copy of the A4 sheets) is visible when printing, see styles.css.

import { els, hasContent, isMobile } from './state.js';
import { renderNow } from './scheduler.js';
import { setMobileMode } from './ui.js';

const PRINT_TITLE = 'CheatSheet'; // default file name in "Save as PDF"
let titleBeforePrint = null;

function getPrintRoot() {
  let root = document.getElementById('printRoot');
  if (!root) {
    root = document.createElement('div');
    root.id = 'printRoot';
    document.body.appendChild(root);
  }
  return root;
}

function buildPrintRoot() {
  renderNow();
  const root = getPrintRoot();
  root.innerHTML = '';
  els.wrap.querySelectorAll('.a4-sheet').forEach((sheet) => root.appendChild(sheet.cloneNode(true)));
  if (titleBeforePrint === null) {
    titleBeforePrint = document.title;
    document.title = PRINT_TITLE;
  }
  return root;
}

function clearPrintRoot() {
  getPrintRoot().innerHTML = '';
  if (titleBeforePrint !== null) {
    document.title = titleBeforePrint;
    titleBeforePrint = null;
  }
}

export async function downloadPDF() {
  if (!hasContent()) return alert('Please enter some text first.');

  if (isMobile()) {
    // preview must be visible so columns/pages are measured correctly
    setMobileMode('preview');
    await new Promise((r) => setTimeout(r, 300));
  }

  if (document.fonts?.ready) await document.fonts.ready;
  const root = buildPrintRoot();
  await Promise.all([...root.querySelectorAll('img')].map((img) => img.decode?.().catch(() => {})));
  window.print();
}

/** Ctrl+P / browser menu print also gets the clean A4 pages. */
export function initPrintEvents() {
  window.addEventListener('beforeprint', () => {
    if (!getPrintRoot().children.length) buildPrintRoot();
  });
  window.addEventListener('afterprint', clearPrintRoot);
}
