// Builds the A4 preview pages from the editor text.
// Flow mode: text flows through CSS columns and spills onto new pages.
// Box mode: each column has its own text; whatever doesn't fit is cut (and reported).

import { $, els, state, toKey, hasContent, A4_WIDTH_MM } from './state.js';
import { parseLineToHTML, headingLevel, lineSegment, countWords, skipSpaces, tagInteriorPositions } from './markup.js';
import { makeDragSource, makeDropTarget } from './drag.js';
import { moveColumn, updateBoxInfo } from './box-editor.js';
import { schedulePreview } from './scheduler.js';

const FLOW_PLACEHOLDER =
  "<p class='cs-placeholder'>Start typing...<br><br>As your text grows, new pages will be added automatically!</p>";
const BOX_PLACEHOLDER = "<p class='cs-placeholder'>Open a column box in the Write tab and start typing...</p>";

function getLayoutOpts() {
  const marginMm = Math.max(2, parseFloat($('pageMargin').value) || 10);
  const gapMm = Math.max(2, parseFloat($('columnGap').value) || 5);
  return {
    marginMm,
    gapMm,
    margin: marginMm + 'mm',
    gap: gapMm + 'mm',
    cutLines: $('cutLinesToggle').checked,
    fontSize: $('fontSize').value + 'pt',
    lineHeight: $('lineHeight').value,
    fontFamily: $('fontFamily').value
  };
}

// ---------- Sheets and lines ----------

function addCutLines(page, opts) {
  const contentWidth = A4_WIDTH_MM - 2 * opts.marginMm;
  const colWidth = (contentWidth - (state.cols - 1) * opts.gapMm) / state.cols;
  for (let k = 1; k < state.cols; k++) {
    const line = document.createElement('div');
    line.className = 'a4-cut-line';
    line.style.top = opts.margin;
    line.style.bottom = opts.margin;
    line.style.left = `${opts.marginMm + k * colWidth + (k - 0.5) * opts.gapMm}mm`;
    page.appendChild(line);
  }
}

/** Appends a new blank A4 sheet to the preview and returns its content element. */
function createSheet(opts) {
  const page = document.createElement('div');
  page.className = 'a4-sheet';
  page.style.padding = opts.margin;

  const content = document.createElement('div');
  content.className = 'a4-sheet-content';
  content.style.fontSize = opts.fontSize;
  content.style.lineHeight = opts.lineHeight;
  content.style.fontFamily = opts.fontFamily;
  page.appendChild(content);

  if (opts.cutLines && state.cols > 1) addCutLines(page, opts);

  els.wrap.appendChild(page);
  return content;
}

/** One preview line for source line `lineIdx` (or the piece [start, end) of it). */
function makeLineEl(line, lineIdx, start = 0, end = line.length) {
  const src = start === 0 && end === line.length ? line : lineSegment(line, start, end);
  const html = parseLineToHTML(src, start === 0);

  const el = document.createElement('div');
  el.className = 'cs-line';
  const level = headingLevel(line); // from the full line: a later piece keeps the heading style
  if (level) el.classList.add(`cs-h${level}`);
  el.innerHTML = html.trim() === '' ? '<br>' : html;
  el.dataset.line = lineIdx; // used by click-to-source
  if (start > 0) el.dataset.off = start;
  // re-layout once images know their real size
  el.querySelectorAll('img').forEach((img) => {
    if (!img.complete) img.addEventListener('load', schedulePreview, { once: true });
  });
  return el;
}

function renderPiece(el, line, start, end) {
  el.innerHTML = parseLineToHTML(lineSegment(line, start, end), start === 0) || '<br>';
}

/** Binary search: last candidate for which test() is true, or -1. Assumes test is monotonic. */
function lastPassing(cands, test) {
  let lo = 0;
  let hi = cands.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (test(cands[mid])) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

// Largest end (> start) such that line[start, end) rendered into `el` still fits().
// Breaks at word boundaries; if not even one word fits and allowCharBreak is set,
// breaks inside the word (never inside a tag or formula). Returns start if nothing fits.
// Leaves `el` showing the chosen piece.
function fitLinePiece(el, line, start, fits, allowCharBreak) {
  const test = (end) => {
    renderPiece(el, line, start, end);
    return fits();
  };
  const search = (cands) => {
    const i = lastPassing(cands, test);
    return i >= 0 ? cands[i] : start;
  };

  // never break inside a tag, a heading prefix or a formula
  const inTag = tagInteriorPositions(line);
  const wordEnds = [];
  for (let i = start + 1; i < line.length; i++) {
    if (/\s/.test(line[i]) && !/\s/.test(line[i - 1]) && !inTag.has(i)) wordEnds.push(i);
  }
  wordEnds.push(line.length);
  let end = search(wordEnds);

  if (end === start && allowCharBreak) {
    const charEnds = [];
    for (let i = start + 1; i <= wordEnds[0]; i++) if (!inTag.has(i)) charEnds.push(i);
    end = search(charEnds);
  }

  renderPiece(el, line, start, end);
  return end;
}

// ---------- Flow mode ----------

/** Returns the number of pages created. */
function runFlowLayout(opts) {
  const text = els.text.value;
  let pageCount = 0;
  let content;
  let maxW = 0;
  let maxH = 0;

  const newPage = () => {
    pageCount++;
    content = createSheet(opts);
    content.style.columnCount = state.cols;
    content.style.columnGap = opts.gap;
    content.style.columnRule = 'none';
    maxW = Math.ceil(content.clientWidth) + 1;
    maxH = Math.ceil(content.clientHeight) + 1;
  };
  const fits = () => content.scrollWidth <= maxW && content.scrollHeight <= maxH;

  newPage();
  if (!text) {
    content.innerHTML = FLOW_PLACEHOLDER;
    return pageCount;
  }

  text.split('\n').forEach((line, i) => {
    // a long line (e.g. one huge paragraph) is split word by word across pages
    let start = 0;
    for (;;) {
      const el = makeLineEl(line, i, start);
      content.appendChild(el);
      if (fits()) break;

      const alone = content.childNodes.length === 1;
      const end = fitLinePiece(el, line, start, fits, alone);
      if (end === start) {
        if (alone) {
          // nothing fits even on an empty page: keep it whole
          el.innerHTML = makeLineEl(line, i, start).innerHTML;
          break;
        }
        el.remove();
        newPage();
        continue;
      }
      start = skipSpaces(line, end);
      if (start >= line.length) break;
      newPage();
    }
  });
  return pageCount;
}

// ---------- Box mode ----------

/** Fills one column with `text`; returns { pos, cut }: where the overflow starts and how many words it has. */
function layoutBoxColumn(colEl, text) {
  if (!text) return { pos: 0, cut: 0 };
  const fits = () => colEl.scrollHeight <= colEl.clientHeight + 1;
  const lines = text.split('\n');
  let lineStart = 0;

  for (let i = 0; i < lines.length; i++) {
    const el = makeLineEl(lines[i], i);
    colEl.appendChild(el);
    if (!fits()) {
      // keep as many words of this line as fit, cut the rest
      const end = fitLinePiece(el, lines[i], 0, fits, colEl.childNodes.length === 1);
      if (end === 0) el.remove();
      const pos = lineStart + end;
      return { pos, cut: countWords(text.slice(pos)) };
    }
    lineStart += lines[i].length + 1;
  }
  return { pos: text.length, cut: 0 };
}

// added after measuring so it never affects fitting
function addColumnHandle(colEl) {
  const key = colEl.dataset.key;
  const handle = document.createElement('div');
  handle.className = 'cs-col-handle';
  handle.title = 'Drag to move this column';
  handle.innerHTML = '<i class="ri-draggable"></i>';
  makeDragSource(handle, key);
  makeDropTarget(colEl, key, moveColumn);
  colEl.appendChild(handle);
}

/** Returns the number of pages created. */
function runBoxLayout(opts) {
  state.colFit = [];
  let firstCol = null;

  state.boxPages.forEach((pg, p) => {
    const content = createSheet(opts);
    content.classList.add('cs-box-layout');
    content.style.gap = opts.gap;

    const colEls = [];
    for (let k = 0; k < state.cols; k++) {
      const colEl = document.createElement('div');
      colEl.className = 'cs-box-col';
      colEl.dataset.key = toKey(p, k);
      content.appendChild(colEl);
      colEls.push(colEl);
    }
    firstCol ??= colEls[0];

    state.colFit[p] = colEls.map((colEl, k) => layoutBoxColumn(colEl, pg[k] || ''));
    colEls.forEach(addColumnHandle);
  });

  if (!hasContent() && firstCol) firstCol.innerHTML = BOX_PLACEHOLDER;
  return state.boxPages.length;
}

// ---------- Entry point ----------

export function renderPages() {
  const opts = getLayoutOpts();
  els.wrap.innerHTML = '';
  const pages = state.boxMode ? runBoxLayout(opts) : runFlowLayout(opts);
  els.pageCount.innerText = `Pages: ${pages}`;
  if (state.boxMode) updateBoxInfo();
}
