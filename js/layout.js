// Builds the A4 preview pages from the editor text.
// Flow mode: text flows through CSS columns and spills onto new pages.
// Box mode: each column has its own text; whatever doesn't fit is cut (and reported).
//
// Speed: measuring forces the browser to lay out the page, which is the slow part. So lines
// are added a batch at a time and measured once. After an edit, flow mode keeps the pages
// that end before the first changed line, lays out from there, and stops as soon as a page
// starts at the same place in the unchanged rest of the text as before: from there on the
// old pages are reused as they are.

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

// New sheets go before this one (old pages still waiting to be replaced or reused), or at the end.
let insertPoint = null;

/** Adds a new blank A4 sheet to the preview and returns its content element. */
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

  els.wrap.insertBefore(page, insertPoint);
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
    if (!img.complete) img.addEventListener('load', onImageLoad, { once: true });
  });
  return el;
}

function onImageLoad() {
  invalidateLayout(); // the size may have changed without any change to the text
  schedulePreview();
}

/** Index of the first element for which test() is true, or -1. Assumes false...false true...true. */
function firstPassing(items, test) {
  let lo = 0;
  let hi = items.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (test(items[mid])) {
      found = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return found;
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

// What the last flow layout was made from, and where each of its pages starts.
let flowCache = null; // { key, text, sheets: [element], starts: [{ line, off }] }

/** Forget cached layouts (fonts or image sizes changed): the next render starts from scratch. */
export function invalidateLayout() {
  flowCache = null;
  boxCache = null;
}

/** Everything besides the text that changes how lines lay out. */
function layoutKey(opts) {
  const images = Object.entries(state.images).map(([tag, img]) => [tag, img.scale, img.width, img.height, img.src?.length]);
  return JSON.stringify([opts, state.cols, !!window.katex, images]);
}

/** Offset in `text` where each line starts. */
function lineOffsets(text) {
  const offs = [0];
  for (let j = text.indexOf('\n'); j !== -1; j = text.indexOf('\n', j + 1)) offs.push(j + 1);
  return offs;
}

/** How `b` differs from `a`: same text up to `prefix`, same text again from `aSuffix` in a (to the end). */
function textDiff(a, b) {
  let prefix = 0;
  const n = Math.min(a.length, b.length);
  while (prefix < n && a.charCodeAt(prefix) === b.charCodeAt(prefix)) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && a.charCodeAt(a.length - 1 - suffix) === b.charCodeAt(b.length - 1 - suffix)) suffix++;
  return { prefix, aSuffix: a.length - suffix };
}

/** The cached layout, if it can be reused for `key` and is still what the preview shows. */
function usableCache(key, text) {
  const c = flowCache;
  if (!c || c.key !== key || !c.text || !text) return null;
  // the preview must still hold exactly those sheets (box mode or a full render replaces them)
  if (els.wrap.children.length !== c.sheets.length || c.sheets.some((sh, k) => els.wrap.children[k] !== sh)) return null;
  return c;
}

/** Characters of source text from page start `a` to page start `b`. */
function charsBetween(lines, a, b) {
  if (a.line === b.line) return b.off - a.off;
  let n = lines[a.line].length - a.off + 1 + b.off;
  for (let i = a.line + 1; i < b.line; i++) n += lines[i].length + 1;
  return n;
}

/**
 * What the cached layout `old` offers for `text`:
 * - keep: how many leading pages stay. A page stays when the line after its end (the one
 *   that didn't fit on it) comes before the first changed line.
 * - reuse: old pages whose first line starts inside the unchanged end of the text. They lay
 *   out the same wherever that text now is, so when a new page starts at the same place,
 *   that old page and all after it can stay (see placeOldPages).
 */
function planReuse(old, text) {
  const diff = textDiff(old.text, text);
  const oldOffs = lineOffsets(old.text);
  let changedLine = 0;
  while (changedLine + 1 < oldOffs.length && oldOffs[changedLine + 1] <= diff.prefix) changedLine++;
  let keep = 0;
  while (keep + 1 < old.starts.length && old.starts[keep + 1].line < changedLine) keep++;

  const byStart = new Map(); // "offset of the page's first line in the old text:off" -> page
  for (let k = keep + 1; k < old.starts.length; k++) {
    const pos = oldOffs[old.starts[k].line];
    if (pos > diff.aSuffix) byStart.set(`${pos}:${old.starts[k].off}`, k);
  }
  if (!byStart.size) return { keep, reuse: null };
  const offs = lineOffsets(text);
  return { keep, reuse: { byStart, offs, shift: text.length - old.text.length, lineShift: offs.length - oldOffs.length } };
}

/** Returns the number of pages. */
function runFlowLayout(opts) {
  const text = els.text.value;
  const key = layoutKey(opts);
  const old = usableCache(key, text);
  if (old && old.text === text) return old.sheets.length; // nothing changed

  const { keep, reuse } = old ? planReuse(old, text) : { keep: 0, reuse: null };
  const layout = { key, text, sheets: old ? old.sheets.slice(0, keep) : [], starts: old ? old.starts.slice(0, keep) : [] };
  flowCache = layout;

  // The old pages from `keep` on stay in the preview while the new ones are made in front of
  // them: taking them out and putting them back would make the browser lay them out again.
  const oldTail = old ? old.sheets.slice(keep) : [];
  if (!old) els.wrap.innerHTML = '';
  insertPoint = oldTail[0] || null;
  try {
    const start = keep ? old.starts[keep] : { line: 0, off: 0 };
    const prevPageChars = keep ? charsBetween(text.split('\n'), old.starts[keep - 1], start) : 0;
    const reused = layoutFlowPages(opts, text, layout, start, prevPageChars, (line, off) => {
      // an old page starts where the next new page would: keep it and every page after it
      const k = reuse?.byStart.get(`${reuse.offs[line] - reuse.shift}:${off}`);
      if (k === undefined) return false;
      for (let q = keep; q < k; q++) old.sheets[q].remove(); // redone as new pages
      placeOldPages(old, k, reuse.lineShift, layout);
      return true;
    });
    if (!reused) oldTail.forEach((sheet) => sheet.remove()); // all replaced by new pages
  } finally {
    insertPoint = null;
  }
  return layout.sheets.length;
}

/** Keeps old pages k... (already in place in the preview), renumbering their lines. */
function placeOldPages(old, k, lineShift, layout) {
  for (let q = k; q < old.sheets.length; q++) {
    const sheet = old.sheets[q];
    if (lineShift) {
      sheet.querySelectorAll('.cs-line').forEach((el) => {
        el.dataset.line = Number(el.dataset.line) + lineShift;
      });
    }
    layout.sheets.push(sheet);
    layout.starts.push({ line: old.starts[q].line + lineShift, off: old.starts[q].off });
  }
}

/**
 * Lays out `text` from `start` ({ line, off }) onto new pages, recording them in `layout`.
 * Before each new page, tryReuse(line, off) may take over (returns true): then this stops
 * and returns true.
 */
function layoutFlowPages(opts, text, layout, start, prevPageChars, tryReuse) {
  let content;
  let maxW = 0;
  let maxH = 0;
  let box = null; // content's position and zoom, for the batch overflow test
  // Batch sizes, in characters of source text. Measuring costs about as much as the text
  // measured, while one more line on an already measured page is cheap. So a page gets one
  // big batch a little smaller than the previous page, then small top-ups until it is full.
  let perPage = prevPageChars; // characters on the previous page (0 = no estimate yet)
  let onPage = 0; // characters added to the current page so far

  const newPage = (line, off) => {
    content = createSheet(opts);
    content.style.columnCount = state.cols;
    content.style.columnGap = opts.gap;
    content.style.columnRule = 'none';
    maxW = Math.ceil(content.clientWidth) + 1;
    maxH = Math.ceil(content.clientHeight) + 1;
    const r = content.getBoundingClientRect();
    box = { left: r.left, top: r.top, scale: r.width / content.offsetWidth || 1 };
    layout.sheets.push(content.parentElement);
    layout.starts.push({ line, off });
    onPage = 0;
  };
  // exact test, as always: nothing spills into an extra column or below the page
  const fits = () => content.scrollWidth <= maxW && content.scrollHeight <= maxH;
  // quick test for one line after a batch: does it reach an extra column or below the page?
  const overflows = (el) => {
    for (const r of el.getClientRects()) {
      if ((r.left - box.left) / box.scale >= maxW - 2 || (r.bottom - box.top) / box.scale > maxH) return true;
    }
    return false;
  };

  newPage(start.line, start.off);
  if (!text) {
    content.innerHTML = FLOW_PLACEHOLDER;
    return false;
  }

  const lines = text.split('\n');
  let i = start.line;
  let off = start.off;
  const charsFrom = (k) => lines[k].length + 1 - (k === i ? off : 0); // source chars of line k still to place

  while (i < lines.length) {
    // 1. add a batch of lines and measure once: usually they all fit
    let budget;
    if (!perPage) budget = Math.max(1500, onPage); // no estimate yet: double each time
    else budget = onPage ? perPage * 0.04 : perPage * 0.92;
    const batch = [];
    for (let j = i, chars = 0; j < lines.length && (chars < budget || !batch.length); j++) {
      const el = makeLineEl(lines[j], j, j === i ? off : 0);
      content.appendChild(el);
      batch.push(el);
      chars += charsFrom(j);
    }
    let bad = firstPassing(batch, overflows);
    if (bad === -1 && fits()) bad = batch.length;
    else {
      if (bad === -1) bad = batch.length - 1;
      for (const el of batch.slice(bad)) el.remove();
      // the quick test is a shortcut: confirm with the exact one (it can differ for tall images)
      while (bad > 0 && !fits()) batch[--bad].remove();
    }
    for (let j = 0; j < bad; j++) onPage += charsFrom(i + j);
    if (bad > 0) {
      i += bad;
      off = 0;
    }
    if (bad === batch.length) continue;

    // 2. line i is where the page fills up: split it word by word if needed, as before
    const line = lines[i];
    const el = makeLineEl(line, i, off);
    content.appendChild(el);
    if (fits()) {
      onPage += charsFrom(i);
      i++;
      off = 0;
      continue;
    }
    const alone = content.childNodes.length === 1;
    const end = fitLinePiece(el, line, off, fits, alone);
    if (end === off) {
      if (alone) {
        // nothing fits even on an empty page: keep it whole
        el.innerHTML = makeLineEl(line, i, off).innerHTML;
        i++;
        off = 0;
        continue;
      }
      el.remove();
    } else {
      off = skipSpaces(line, end);
      if (off >= line.length) {
        i++;
        off = 0;
        continue;
      }
    }
    if (tryReuse(i, off)) return true;
    perPage = charsBetween(lines, layout.starts[layout.starts.length - 1], { line: i, off });
    newPage(i, off);
  }
  return false;
}

// ---------- Box mode ----------

// Characters of source text that fit in a column, from the last column that overflowed:
// sizes the first batch of lines for the next one (0 = no estimate yet).
let colCapacity = 0;

/** Fills one column with `text`; returns { pos, cut }: where the overflow starts and how many words it has. */
function layoutBoxColumn(colEl, text) {
  if (!text) return { pos: 0, cut: 0 };
  const fits = () => colEl.scrollHeight <= colEl.clientHeight + 1;
  const limit = colEl.clientHeight + 1; // .cs-box-col is the lines' offsetParent
  const overflows = (el) => el.offsetTop + el.offsetHeight > limit;
  const lines = text.split('\n');

  // add lines in batches (about a column's worth, then small top-ups), measuring once per
  // batch, until one doesn't fit; then find the first line that doesn't
  let i = 0;
  let lineStart = 0; // offset of line i in text
  let budget = colCapacity ? colCapacity * 0.92 : 1500;
  while (i < lines.length) {
    const batch = [];
    let chars = 0;
    for (let j = i; j < lines.length && (chars < budget || !batch.length); j++) {
      const el = makeLineEl(lines[j], j);
      colEl.appendChild(el);
      batch.push(el);
      chars += lines[j].length + 1;
    }
    let first = batch.length;
    if (!fits()) {
      first = firstPassing(batch, overflows);
      if (first === -1) first = batch.length - 1;
      for (const el of batch.slice(first)) el.remove();
      while (first > 0 && !fits()) batch[--first].remove();
    }
    for (let j = 0; j < first; j++) lineStart += lines[i + j].length + 1;
    i += first;
    if (first < batch.length) break;
    budget = colCapacity ? colCapacity * 0.04 : budget * 2;
  }

  // from there, line by line as before
  for (; i < lines.length; i++) {
    const el = makeLineEl(lines[i], i);
    colEl.appendChild(el);
    if (!fits()) {
      // keep as many words of this line as fit, cut the rest
      const end = fitLinePiece(el, lines[i], 0, fits, colEl.childNodes.length === 1);
      if (end === 0) el.remove();
      const pos = lineStart + end;
      colCapacity = Math.max(pos, 200);
      return { pos, cut: countWords(text.slice(pos)) };
    }
    lineStart += lines[i].length + 1;
  }
  return { pos: text.length, cut: 0 };
}

// added after measuring so it never affects fitting
function addColumnHandle(colEl) {
  const handle = document.createElement('div');
  handle.className = 'cs-col-handle';
  handle.title = 'Drag to move this column';
  handle.innerHTML = '<i class="ri-draggable"></i>';
  makeDragSource(handle, colEl.dataset.key);
  colEl.appendChild(handle);
}

// What the last box layout was made from: an edit only redoes the columns whose text changed.
let boxCache = null; // { key, sheets: [element], cols: [[{ el, text, fit }]] }

/** Appends a new box-mode sheet for page p; returns its column cache entries. */
function createBoxSheet(opts, p) {
  const content = createSheet(opts);
  content.classList.add('cs-box-layout');
  content.style.gap = opts.gap;
  const cols = [];
  for (let k = 0; k < state.cols; k++) {
    const colEl = document.createElement('div');
    colEl.className = 'cs-box-col';
    colEl.dataset.key = toKey(p, k);
    makeDropTarget(colEl, colEl.dataset.key, moveColumn);
    content.appendChild(colEl);
    cols.push({ el: colEl, text: null, fit: null });
  }
  return { sheet: content.parentElement, cols };
}

/** Returns the number of pages. */
function runBoxLayout(opts) {
  const key = layoutKey(opts);
  const c = boxCache;
  const reusable =
    c && c.key === key && els.wrap.children.length === c.sheets.length && c.sheets.every((sh, k) => els.wrap.children[k] === sh);
  const cache = reusable ? c : { key, sheets: [], cols: [] };
  if (!reusable) els.wrap.innerHTML = '';

  colCapacity = 0;
  state.colFit = [];
  state.boxPages.forEach((pg, p) => {
    if (!cache.sheets[p]) {
      const made = createBoxSheet(opts, p);
      cache.sheets[p] = made.sheet;
      cache.cols[p] = made.cols;
    }
    state.colFit[p] = cache.cols[p].map((col, k) => {
      const text = pg[k] || '';
      if (col.text !== text) {
        col.el.replaceChildren();
        col.fit = layoutBoxColumn(col.el, text);
        addColumnHandle(col.el);
        col.text = text;
      }
      return col.fit;
    });
  });
  // pages removed since last time
  cache.sheets.splice(state.boxPages.length).forEach((sheet) => sheet.remove());
  cache.cols.length = state.boxPages.length;

  if (hasContent()) {
    boxCache = cache;
  } else {
    // the hint replaces the first column's content, so nothing can be reused next time
    cache.cols[0][0].el.innerHTML = BOX_PLACEHOLDER;
    boxCache = null;
  }
  return state.boxPages.length;
}

// ---------- Entry point ----------

export function renderPages() {
  const opts = getLayoutOpts();
  let pages;
  if (state.boxMode) {
    flowCache = null;
    pages = runBoxLayout(opts);
  } else {
    boxCache = null;
    pages = runFlowLayout(opts);
  }
  els.pageCount.innerText = `Pages: ${pages}`;
  if (state.boxMode) updateBoxInfo();
}
