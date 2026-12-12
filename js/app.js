const STORAGE_KEY = 'microCheatGenerator_state';

const els = {
  text: document.getElementById('textInput'),
  wrap: document.getElementById('pdfExportWrap'),
  zoom: document.getElementById('zoomContainer'),
  pc: document.getElementById('pcDisplay'),
  loader: document.getElementById('loaderOverlay'),
  loaderText: document.getElementById('loaderText'),
  loaderSub: document.getElementById('loaderSubText'),
  imgList: document.getElementById('imageControlsArea'),
  imgListEmpty: document.getElementById('imgListEmpty')
};

let zoomLevel = window.innerWidth < 768 ? 0.5 : 0.8;
let cols = 3;
let insertedImages = {};
let imgCounter = 0;
let renderTimeout = null;
let boxMode = false;
let boxPages = [newBoxPage()];
let colFit = [];
let openKey = '0:0';
let activeInput = els.text;

function newBoxPage() {
  return ['', '', '', ''];
}

function hasContent() {
  return boxMode
    ? boxPages.some((pg) => pg.slice(0, cols).some((t) => t.trim()))
    : !!els.text.value.trim();
}

function isEditorInput(el) {
  return el === els.text || (el && el.classList && el.classList.contains('col-box-input'));
}

document.addEventListener('focusin', (e) => {
  if (isEditorInput(e.target)) activeInput = e.target;
});

function boxEl(p, k) {
  return document.querySelector(`#boxEditor .col-box[data-key="${p}:${k}"]`);
}

function boxInput(p, k) {
  const box = boxEl(p, k);
  return box ? box.querySelector('.col-box-input') : null;
}

function renderBoxEditor() {
  const wrap = document.getElementById('boxEditor');
  wrap.innerHTML = '';
  const [op, ok] = openKey.split(':').map(Number);
  if (op >= boxPages.length || ok >= cols) openKey = `${Math.min(op, boxPages.length - 1)}:${Math.min(ok, cols - 1)}`;

  boxPages.forEach((pg, p) => {
    const pageWrap = document.createElement('div');
    pageWrap.className = 'box-page';
    pageWrap.innerHTML = `
      <div class="box-page-head">
        <span><i class="ri-file-text-line"></i> Page ${p + 1}</span>
        ${boxPages.length > 1 ? '<button type="button" class="box-page-remove" title="Remove this page"><i class="ri-delete-bin-line"></i> Remove</button>' : ''}
      </div>`;
    const removeBtn = pageWrap.querySelector('.box-page-remove');
    if (removeBtn) removeBtn.addEventListener('click', () => removeBoxPage(p));

    for (let k = 0; k < cols; k++) {
      const key = `${p}:${k}`;
      const box = document.createElement('div');
      box.className = 'col-box' + (key === openKey ? ' open' : '');
      box.dataset.key = key;
      box.innerHTML = `
        <button type="button" class="col-box-head">
          <i class="ri-draggable col-box-grip"></i>
          <i class="ri-arrow-right-s-line col-box-chev"></i>
          <span class="col-box-title">Column ${k + 1}</span>
          <span class="col-box-info"></span>
        </button>
        <div class="col-box-body">
          <textarea class="col-box-input" spellcheck="false" placeholder="Page ${p + 1}, column ${k + 1} notes..."></textarea>
          <div class="col-box-overflow">
            <span class="col-box-overflow-msg"></span>
            <div class="col-box-actions">
              <button type="button" class="col-box-move">Move to next page</button>
              <button type="button" class="col-box-trim">Delete overflow</button>
            </div>
          </div>
        </div>`;
      const ta = box.querySelector('textarea');
      ta.value = pg[k] || '';
      ta.addEventListener('input', () => {
        boxPages[p][k] = ta.value;
        schedulePreview();
      });
      const head = box.querySelector('.col-box-head');
      head.addEventListener('click', () => toggleBox(key));
      head.title = 'Click to open, drag to move this column';
      makeDragSource(head, () => key);
      makeDropTarget(box, () => key);
      box.querySelector('.col-box-trim').addEventListener('click', () => trimOverflow(p, k));
      box.querySelector('.col-box-move').addEventListener('click', () => moveOverflowToNextPage(p, k));
      pageWrap.appendChild(box);
    }
    wrap.appendChild(pageWrap);
  });

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'box-add-page';
  addBtn.innerHTML = '<i class="ri-add-line"></i> Add Page';
  addBtn.addEventListener('click', addBoxPage);
  wrap.appendChild(addBtn);

  updateBoxInfo();
}

function toggleBox(key) {
  openKey = openKey === key ? '' : key;
  document.querySelectorAll('#boxEditor .col-box').forEach((box) => {
    box.classList.toggle('open', box.dataset.key === openKey);
  });
  if (openKey === key) {
    const ta = boxEl(...key.split(':')).querySelector('.col-box-input');
    activeInput = ta;
    ta.focus();
  }
}

function addBoxPage() {
  boxPages.push(newBoxPage());
  openKey = `${boxPages.length - 1}:0`;
  renderBoxEditor();
  schedulePreview();
  const ta = boxInput(boxPages.length - 1, 0);
  if (ta) {
    ta.focus();
    ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

function removeBoxPage(p) {
  if (boxPages.length <= 1) return;
  const hasText = boxPages[p].slice(0, cols).some((t) => t.trim());
  if (hasText && !confirm(`Remove page ${p + 1} and all its text?`)) return;
  boxPages.splice(p, 1);
  colFit.splice(p, 1);
  openKey = `${Math.max(0, p - 1)}:0`;
  renderBoxEditor();
  schedulePreview();
}

function updateBoxInfo() {
  document.querySelectorAll('#boxEditor .col-box').forEach((box) => {
    const [p, k] = box.dataset.key.split(':').map(Number);
    const info = (colFit[p] && colFit[p][k]) || { pos: 0, cut: 0 };
    const text = (boxPages[p] && boxPages[p][k]) || '';
    const lineCount = text ? text.split('\n').length : 0;
    const infoEl = box.querySelector('.col-box-info');
    box.classList.toggle('has-overflow', info.cut > 0);
    if (info.cut > 0) {
      const n = `${info.cut} word${info.cut > 1 ? 's' : ''}`;
      infoEl.textContent = `${n} cut`;
      box.querySelector('.col-box-overflow-msg').textContent = `${n} don't fit in this column and won't print.`;
    } else {
      infoEl.textContent = lineCount ? `${lineCount} line${lineCount > 1 ? 's' : ''}` : 'empty';
    }
  });
}

// info.pos is the character offset in the column text where the overflow starts
// (it can be in the middle of a line). Formatting tags open at the cut are closed in
// the kept part and reopened in the rest.
function splitOverflow(p, k) {
  const info = colFit[p] && colFit[p][k];
  if (!info || info.cut === 0) return null;
  const text = boxPages[p][k] || '';
  const lineStart = text.lastIndexOf('\n', info.pos - 1) + 1;
  let lineEnd = text.indexOf('\n', info.pos);
  if (lineEnd < 0) lineEnd = text.length;
  const line = text.slice(lineStart, lineEnd);
  const open = openTagsAt(line, info.pos - lineStart);
  const kept = text.slice(0, info.pos).replace(/\s+$/, '') + closeTags(open);
  const rest = openTags(open) + text.slice(info.pos).replace(/^\s+/, '');
  return { kept, rest };
}

function trimOverflow(p, k) {
  const parts = splitOverflow(p, k);
  if (!parts) return;
  boxPages[p][k] = parts.kept;
  const ta = boxInput(p, k);
  if (ta) ta.value = boxPages[p][k];
  schedulePreview();
}

function moveOverflowToNextPage(p, k) {
  const parts = splitOverflow(p, k);
  if (!parts) return;
  boxPages[p][k] = parts.kept;
  if (p + 1 >= boxPages.length) boxPages.push(newBoxPage());
  const next = boxPages[p + 1][k] || '';
  boxPages[p + 1][k] = parts.rest + (next ? '\n' + next : '');
  openKey = `${p + 1}:${k}`;
  renderBoxEditor();
  schedulePreview();
  const ta = boxInput(p + 1, k);
  if (ta) ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function setBoxMode(on, shouldSave = true) {
  boxMode = !!on;
  document.getElementById('boxModeToggle').checked = boxMode;
  document.getElementById('flowEditor').style.display = boxMode ? 'none' : '';
  document.getElementById('boxEditor').style.display = boxMode ? 'flex' : 'none';
  if (boxMode) {
    renderBoxEditor();
    activeInput = (openKey && boxInput(...openKey.split(':'))) || boxInput(0, 0) || els.text;
  } else {
    activeInput = els.text;
  }
  if (shouldSave) schedulePreview();
}

function parseLineToHTML(line) {
  let html = line
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\[B\](.*?)\[\/B\]/g, '<strong>$1</strong>')
    .replace(/\[HL\](.*?)\[\/HL\]/g, '<span class="cs-hl">$1</span>')
    .replace(/\[RED\](.*?)\[\/RED\]/g, '<span class="cs-red">$1</span>')
    .replace(/\[BLUE\](.*?)\[\/BLUE\]/g, '<span class="cs-blue">$1</span>')
    .replace(/---/g, '<hr style="border-top:1px dashed #ccc; margin: 4px 0;">');

  html = html.replace(/\[IMG:(\d+)\]/g, (match, id) => {
    const tag = `[IMG:${id}]`;
    if (insertedImages[tag] && insertedImages[tag].src) {
      const imgData = insertedImages[tag];
      const scaleNum = Math.max(0.2, Math.min(1, Number(imgData.scale) || 1));
      const widthPct = Math.round(scaleNum * 100);
      const ratioStyle =
        imgData.width && imgData.height ? ` aspect-ratio: ${imgData.width} / ${imgData.height};` : '';
      return `<img src="${imgData.src}" alt="IMG ${id}" class="cs-img" style="width: ${widthPct}%; height: auto;${ratioStyle}">`;
    }
    return match;
  });

  return html;
}

function getLayoutOpts() {
  const marginNum = Math.max(2, parseFloat(document.getElementById('pageMargin').value) || 10);
  const gapNum = Math.max(2, parseFloat(document.getElementById('columnGap').value) || 5);
  return {
    marginNum,
    gapNum,
    margin: marginNum + 'mm',
    gap: gapNum + 'mm',
    cutLines: document.getElementById('cutLinesToggle').checked,
    fontSize: document.getElementById('fontSize').value + 'pt',
    lineHeight: document.getElementById('lineHeight').value,
    fontFamily: document.getElementById('fontFamily').value
  };
}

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

  if (opts.cutLines && cols > 1) {
    const contentWidth = 210 - 2 * opts.marginNum;
    const colWidth = (contentWidth - (cols - 1) * opts.gapNum) / cols;
    for (let k = 1; k < cols; k++) {
      const xPos = opts.marginNum + k * colWidth + (k - 0.5) * opts.gapNum;
      const line = document.createElement('div');
      line.className = 'a4-cut-line';
      line.setAttribute('data-html2canvas-ignore', 'true');
      line.style.position = 'absolute';
      line.style.top = opts.margin;
      line.style.bottom = opts.margin;
      line.style.left = `${xPos}mm`;
      line.style.width = '0';
      line.style.borderLeft = '1px dashed #999';
      line.style.pointerEvents = 'none';
      page.appendChild(line);
    }
  }

  els.wrap.appendChild(page);
  return { page, content };
}

// ---------- Word-level splitting of long lines ----------
const PAIR_TAG_RE = /\[(\/?)(B|HL|RED|BLUE)\]/g;
const ANY_TAG_RE = /\[(?:\/?(?:B|HL|RED|BLUE)|IMG:\d+)\]|---/g;

// formatting tags still open at `pos` in a line (outermost first)
function openTagsAt(line, pos) {
  const stack = [];
  let m;
  PAIR_TAG_RE.lastIndex = 0;
  while ((m = PAIR_TAG_RE.exec(line)) && m.index < pos) {
    if (m[1]) {
      const i = stack.lastIndexOf(m[2]);
      if (i >= 0) stack.splice(i, 1);
    } else {
      stack.push(m[2]);
    }
  }
  return stack;
}

const openTags = (stack) => stack.map((t) => `[${t}]`).join('');
const closeTags = (stack) => stack.slice().reverse().map((t) => `[/${t}]`).join('');

function countWords(text) {
  return text.replace(PAIR_TAG_RE, ' ').split(/\s+/).filter(Boolean).length;
}

// source of line[start, end) with formatting tags balanced, so a piece renders like the full line
function lineSegment(line, start, end) {
  return openTags(openTagsAt(line, start)) + line.slice(start, end) + closeTags(openTagsAt(line, end));
}

function skipSpaces(line, pos) {
  while (pos < line.length && /\s/.test(line[pos])) pos++;
  return pos;
}

// Largest end (> start) such that line[start, end) rendered into `el` still fits().
// Breaks at word boundaries; if not even one word fits and allowCharBreak is set,
// breaks inside the word (never inside a tag). Returns start if nothing fits.
function fitLinePiece(el, line, start, fits, allowCharBreak) {
  const tryEnd = (end) => {
    el.innerHTML = parseLineToHTML(lineSegment(line, start, end)) || '<br>';
    return fits();
  };
  const search = (cands) => {
    let lo = 0;
    let hi = cands.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (tryEnd(cands[mid])) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best >= 0 ? cands[best] : start;
  };

  const words = [];
  for (let i = start + 1; i < line.length; i++) {
    if (/\s/.test(line[i]) && !/\s/.test(line[i - 1])) words.push(i);
  }
  words.push(line.length);
  let end = search(words);

  if (end === start && allowCharBreak) {
    const inTag = new Set();
    let m;
    ANY_TAG_RE.lastIndex = 0;
    while ((m = ANY_TAG_RE.exec(line))) {
      for (let j = m.index + 1; j < m.index + m[0].length; j++) inTag.add(j);
    }
    const chars = [];
    for (let i = start + 1; i <= words[0]; i++) if (!inTag.has(i)) chars.push(i);
    end = search(chars);
  }

  el.innerHTML = parseLineToHTML(lineSegment(line, start, end)) || '<br>';
  return end;
}

function makeLineEl(line, lineIdx, start = 0, end = line.length) {
  const src = start === 0 && end === line.length ? line : lineSegment(line, start, end);
  let htmlLine = parseLineToHTML(src);
  if (htmlLine.trim() === '') htmlLine = '<br>';

  const p = document.createElement('div');
  p.className = 'cs-line';
  p.style.margin = '0';
  p.style.padding = '0';
  p.style.minHeight = '1em';
  p.innerHTML = htmlLine;
  p.dataset.line = lineIdx;
  if (start > 0) p.dataset.off = start;
  p.querySelectorAll('img').forEach((img) => {
    if (!img.complete) {
      img.addEventListener('load', schedulePreview, { once: true });
    }
  });
  return p;
}

function runBoxLayout(opts) {
  colFit = [];
  let firstCol = null;

  boxPages.forEach((pg, p) => {
    const { content } = createSheet(opts);
    content.classList.add('cs-box-layout');
    content.style.gap = opts.gap;
    colFit[p] = [];

    for (let k = 0; k < cols; k++) {
      const colEl = document.createElement('div');
      colEl.className = 'cs-box-col';
      colEl.dataset.key = `${p}:${k}`;
      content.appendChild(colEl);
      if (!firstCol) firstCol = colEl;
    }

    const colEls = content.querySelectorAll('.cs-box-col');
    for (let k = 0; k < cols; k++) {
      const colEl = colEls[k];
      const text = pg[k] || '';
      colFit[p][k] = { pos: text.length, cut: 0 };
      if (!text) continue;

      const fits = () => colEl.scrollHeight <= colEl.clientHeight + 1;
      const lines = text.split('\n');
      let pos = text.length;
      let lineStart = 0;
      for (let i = 0; i < lines.length; i++) {
        const el = makeLineEl(lines[i], i);
        colEl.appendChild(el);
        if (!fits()) {
          // keep as many words of this line as fit, cut the rest
          const end = fitLinePiece(el, lines[i], 0, fits, colEl.childNodes.length === 1);
          if (end === 0) el.remove();
          pos = lineStart + end;
          break;
        }
        lineStart += lines[i].length + 1;
      }
      colFit[p][k] = { pos, cut: countWords(text.slice(pos)) };
    }

    // drag handle on each column (added after measuring so it never affects fitting)
    colEls.forEach((colEl) => {
      const key = colEl.dataset.key;
      const handle = document.createElement('div');
      handle.className = 'cs-col-handle';
      handle.title = 'Drag to move this column';
      handle.innerHTML = '<i class="ri-draggable"></i>';
      makeDragSource(handle, () => key);
      makeDropTarget(colEl, () => key);
      colEl.appendChild(handle);
    });
  });

  if (!hasContent() && firstCol) {
    firstCol.innerHTML =
      "<p style='color:#ccc; text-align:center; margin-top:50px;'>Open a column box in the Write tab and start typing...</p>";
  }

  els.pc.innerText = `Pages: ${boxPages.length}`;
  updateBoxInfo();
}

function runPaginator() {
  const opts = getLayoutOpts();
  els.wrap.innerHTML = '';

  if (boxMode) {
    runBoxLayout(opts);
    return;
  }

  const text = els.text.value;
  let pageCount = 0;
  let currentContent;
  let maxW = 0;
  let maxH = 0;

  function createNewPage() {
    pageCount++;
    currentContent = createSheet(opts).content;
    currentContent.style.columnCount = cols;
    currentContent.style.columnGap = opts.gap;
    currentContent.style.columnRule = 'none';

    maxW = Math.ceil(currentContent.clientWidth) + 1;
    maxH = Math.ceil(currentContent.clientHeight) + 1;
  }

  createNewPage();

  if (!text) {
    currentContent.innerHTML =
      "<p style='color:#ccc; text-align:center; margin-top:50px;'>Start typing...<br><br>As your text grows, new pages will be added automatically!</p>";
    els.pc.innerText = 'Pages: 1';
    return;
  }

  const lines = text.split('\n');
  const fits = () => currentContent.scrollWidth <= maxW && currentContent.scrollHeight <= maxH;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let start = 0;
    // a long line (e.g. one huge paragraph) is split word by word across pages
    for (;;) {
      const p = makeLineEl(line, i, start);
      currentContent.appendChild(p);
      if (fits()) break;

      const alone = currentContent.childNodes.length === 1;
      const end = fitLinePiece(p, line, start, fits, alone);
      if (end === start) {
        if (alone) {
          // nothing fits even on an empty page: keep it whole, as before
          p.innerHTML = makeLineEl(line, i, start).innerHTML;
          break;
        }
        p.remove();
        createNewPage();
        continue;
      }
      start = skipSpaces(line, end);
      if (start >= line.length) break;
      createNewPage();
    }
  }
  els.pc.innerText = `Pages: ${pageCount}`;
}

// ---------- Preview -> editor: clicking / selecting text in the preview selects it in the editor ----------
const TAG_RE = /\[(?:\/?(?:B|HL|RED|BLUE)|IMG:\d+)\]|---/g;

// map[i] = index in the source line of the i-th visible character (tags are invisible in the preview)
function plainToSourceMap(line) {
  const map = [];
  let last = 0;
  let m;
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(line))) {
    for (let j = last; j < m.index; j++) map.push(j);
    last = m.index + m[0].length;
  }
  for (let j = last; j < line.length; j++) map.push(j);
  return map;
}

function offsetInLine(lineEl, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(lineEl);
  try {
    r.setEnd(node, offset);
  } catch (e) {
    return 0;
  }
  return r.toString().length;
}

function scrollTextareaTo(ta, pos) {
  const cs = getComputedStyle(ta);
  const mirror = document.createElement('div');
  ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'tabSize', 'paddingTop', 'paddingRight',
    'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'boxSizing', 'overflowWrap', 'wordBreak'].forEach((p) => { mirror.style[p] = cs[p]; });
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.top = '-99999px';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.borderStyle = 'solid';
  mirror.style.width = ta.clientWidth + 'px';
  mirror.style.boxSizing = 'border-box';
  mirror.textContent = ta.value.substring(0, pos);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const y = marker.offsetTop;
  mirror.remove();
  ta.scrollTop = Math.max(0, y - ta.clientHeight / 3);
}

function jumpToSource(fromTouch) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  if (fromTouch && range.collapsed) return;
  const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const lineEl = startEl && startEl.closest('.cs-line');
  if (!lineEl || !els.wrap.contains(lineEl)) return;

  const shown = lineEl.textContent;
  let start = offsetInLine(lineEl, range.startContainer, range.startOffset);
  let end = lineEl.contains(range.endContainer) ? offsetInLine(lineEl, range.endContainer, range.endOffset) : shown.length;
  if (start === end) {
    // plain click: take the whole word under the cursor
    const isWord = (ch) => /[\p{L}\p{N}_]/u.test(ch || '');
    while (start > 0 && isWord(shown[start - 1])) start--;
    while (end < shown.length && isWord(shown[end])) end++;
  }

  const lineIdx = Number(lineEl.dataset.line);
  const colEl = lineEl.closest('.cs-box-col');
  let ta;
  if (colEl) {
    const [p, k] = colEl.dataset.key.split(':').map(Number);
    ta = boxInput(p, k);
  } else {
    ta = els.text;
  }
  if (!ta) return;

  const lines = ta.value.split('\n');
  if (lines[lineIdx] === undefined) return;
  // a preview line can be just a piece of a long source line (split at a page/column end)
  const off = Number(lineEl.dataset.off) || 0;
  const line = lines[lineIdx].slice(off);
  let lineStart = off;
  for (let i = 0; i < lineIdx; i++) lineStart += lines[i].length + 1;

  let sStart;
  let sEnd;
  const map = plainToSourceMap(line);
  if (map.length >= shown.length && shown.split('').every((ch, i) => line[map[i]] === ch)) {
    sStart = start < map.length ? map[start] : line.length;
    sEnd = end > start ? map[end - 1] + 1 : sStart;
  } else {
    // unusual markup: fall back to finding the selected text in the line
    const word = shown.slice(start, end);
    const at = word ? line.indexOf(word) : -1;
    sStart = at >= 0 ? at : 0;
    sEnd = at >= 0 ? at + word.length : 0;
  }

  if (window.innerWidth < 768) setMobileMode('tabs');
  switchTab('write');
  if (colEl) {
    const key = colEl.dataset.key;
    if (openKey !== key) toggleBox(key);
  }
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(lineStart + sStart, lineStart + sEnd);
  ta.scrollIntoView({ block: 'nearest' });
  scrollTextareaTo(ta, lineStart + sStart);
}

els.wrap.addEventListener('mouseup', (e) => {
  if (e.button !== 0 || e.target.closest('.cs-col-handle')) return;
  setTimeout(() => jumpToSource(false), 0);
});

let touchSelTimer = null;
document.addEventListener('selectionchange', () => {
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  clearTimeout(touchSelTimer);
  touchSelTimer = setTimeout(() => jumpToSource(true), 700);
});

// ---------- Draggable columns (box mode) ----------
const DRAG_TYPE = 'text/x-cheat-col';
let dragFromKey = null;

function moveColumn(fromKey, toKey) {
  if (!fromKey || !toKey || fromKey === toKey) return;
  const [fp, fk] = fromKey.split(':').map(Number);
  const [tp, tk] = toKey.split(':').map(Number);
  if (!boxPages[fp] || !boxPages[tp]) return;
  if (fp === tp) {
    const row = boxPages[fp];
    const visible = row.slice(0, cols);
    const [moved] = visible.splice(fk, 1);
    visible.splice(tk, 0, moved);
    boxPages[fp] = visible.concat(row.slice(cols));
  } else {
    const tmp = boxPages[fp][fk];
    boxPages[fp][fk] = boxPages[tp][tk];
    boxPages[tp][tk] = tmp;
  }
  if (openKey === fromKey) openKey = toKey;
  renderBoxEditor();
  schedulePreview();
}

function makeDragSource(el, getKey) {
  el.setAttribute('draggable', 'true');
  el.addEventListener('dragstart', (e) => {
    dragFromKey = getKey();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_TYPE, dragFromKey);
    e.dataTransfer.setData('text/plain', '');
    document.body.classList.add('col-dragging');
  });
  el.addEventListener('dragend', () => {
    dragFromKey = null;
    document.body.classList.remove('col-dragging');
    document.querySelectorAll('.drop-target').forEach((x) => x.classList.remove('drop-target'));
  });
}

function makeDropTarget(el, getKey) {
  el.addEventListener('dragover', (e) => {
    if (!dragFromKey) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.classList.add('drop-target');
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('drop-target');
  });
  el.addEventListener('drop', (e) => {
    if (!dragFromKey) return;
    e.preventDefault();
    el.classList.remove('drop-target');
    const from = e.dataTransfer.getData(DRAG_TYPE) || dragFromKey;
    moveColumn(from, getKey());
  });
}

function schedulePreview() {
  clearTimeout(renderTimeout);
  saveState();
  renderTimeout = setTimeout(runPaginator, 150);
}

els.text.addEventListener('input', schedulePreview);

function getEditTarget() {
  if (!boxMode) return els.text;
  let ta = activeInput && activeInput.classList && activeInput.classList.contains('col-box-input')
    && document.body.contains(activeInput) ? activeInput : null;
  if (!ta) ta = (openKey && boxInput(...openKey.split(':'))) || boxInput(0, 0);
  if (!ta) return null;
  const key = ta.closest('.col-box').dataset.key;
  if (openKey !== key) toggleBox(key);
  return ta;
}

function wrapText(tag) {
  const ta = getEditTarget();
  if (!ta) return;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const val = ta.value;
  const selected = val.substring(start, end);
  if (!selected) return;
  ta.value = val.substring(0, start) + `[${tag}]${selected}[/${tag}]` + val.substring(end);
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

function insertText(str) {
  const ta = getEditTarget();
  if (!ta) return;
  const start = ta.selectionStart;
  const val = ta.value;
  ta.value = val.substring(0, start) + str + val.substring(ta.selectionEnd);
  ta.selectionStart = ta.selectionEnd = start + str.length;
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

function clearText() {
  if (confirm('Are you sure you want to clear all notes?')) {
    els.text.value = '';
    boxPages = [newBoxPage()];
    if (boxMode) renderBoxEditor();
    insertedImages = {};
    imgCounter = 0;
    document.querySelectorAll('.img-control').forEach((el) => el.remove());
    if (els.imgListEmpty) els.imgListEmpty.style.display = 'block';
    schedulePreview();
  }
}

function setColumns(num, shouldSave = true) {
  cols = num;
  [1, 2, 3, 4].forEach((i) => {
    document.getElementById(`col-btn-${i}`).className =
      'p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:border-[#0d3b66] dark:hover:border-amber-400 hover:text-[#0d3b66] dark:hover:text-amber-400 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-colors';
  });
  document.getElementById(`col-btn-${num}`).className =
    'p-2.5 rounded-lg border border-[#0d3b66] dark:border-amber-400 bg-blue-50 dark:bg-amber-500/10 text-[#0d3b66] dark:text-amber-400 text-xs font-bold transition-colors';
  if (boxMode) renderBoxEditor();
  if (shouldSave) {
    schedulePreview();
  }
}

function updateZoomDisplay() {
  els.zoom.style.transform = `scale(${zoomLevel})`;
  els.zoom.style.transformOrigin = window.innerWidth < 768 && zoomLevel > 1 ? 'top left' : 'top center';
}

function changeZoom(delta) {
  zoomLevel = Math.max(0.2, Math.min(2.5, zoomLevel + delta));
  updateZoomDisplay();
}

function resetZoom() {
  zoomLevel = window.innerWidth < 768 ? 0.5 : 0.8;
  updateZoomDisplay();
}

function fitWidth() {
  zoomLevel = Math.min(2, (document.getElementById('previewScrollArea').clientWidth - 40) / 793);
  updateZoomDisplay();
}

const PRINT_TITLE = 'CheatSheet';
let titleBeforePrint = null;

function buildPrintRoot() {
  clearTimeout(renderTimeout);
  runPaginator();
  let root = document.getElementById('printRoot');
  if (!root) {
    root = document.createElement('div');
    root.id = 'printRoot';
    document.body.appendChild(root);
  }
  root.innerHTML = '';
  els.wrap.querySelectorAll('.a4-sheet').forEach((sheet) => root.appendChild(sheet.cloneNode(true)));
  if (titleBeforePrint === null) {
    titleBeforePrint = document.title;
    document.title = PRINT_TITLE; // default file name in "Save as PDF"
  }
  return root;
}

function clearPrintRoot() {
  const root = document.getElementById('printRoot');
  if (root) root.innerHTML = '';
  if (titleBeforePrint !== null) {
    document.title = titleBeforePrint;
    titleBeforePrint = null;
  }
}

// Ctrl+P / browser menu print also gets the clean A4 pages
window.addEventListener('beforeprint', () => {
  const root = document.getElementById('printRoot');
  if (!root || !root.children.length) buildPrintRoot();
});
window.addEventListener('afterprint', clearPrintRoot);

// Opens the browser's print dialog ("Save as PDF"): text stays as real vector text, not an image.
async function downloadPDF() {
  if (!hasContent()) return alert('Please enter some text first.');

  if (window.innerWidth < 768) {
    // preview must be visible so columns/pages are measured correctly
    setMobileMode('preview');
    await new Promise((r) => setTimeout(r, 300));
  }

  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const root = buildPrintRoot();
  await Promise.all(
    Array.from(root.querySelectorAll('img')).map((img) => (img.decode ? img.decode().catch(() => {}) : null))
  );
  window.print();
}

function setMobileMode(mode) {
  document.body.classList.remove('mobile-view-tabs', 'mobile-view-preview');
  document.body.classList.add(`mobile-view-${mode}`);

  const baseClass =
    'w-12 h-12 rounded-full flex items-center justify-center active:scale-95 transition-all duration-300';
  const activeClass =
    'bg-[#0d3b66] dark:bg-amber-500 text-white dark:text-black font-bold shadow-md shadow-[#0d3b66]/30 dark:shadow-amber-500/20 hover:scale-105';
  const inactiveClass =
    'bg-transparent text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-[#0d3b66] dark:hover:text-amber-400';

  document.getElementById('btn-tabs').className = `${baseClass} ${mode === 'tabs' ? activeClass : inactiveClass}`;
  document.getElementById('btn-preview').className = `${baseClass} ${mode === 'preview' ? activeClass : inactiveClass}`;

  if (mode === 'preview') {
    runPaginator();
  }
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-content').forEach((el) => el.classList.remove('active'));
  document.querySelectorAll('[id^="tab-btn-"]').forEach((btn) => {
    btn.className =
      'flex-1 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500 hover:text-[#0d3b66] dark:hover:text-zinc-200 border-b-2 border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition';
  });

  document.getElementById(`tab-${tabName}`).classList.add('active');
  document.getElementById(`tab-btn-${tabName}`).className =
    'flex-1 py-3 text-xs font-bold uppercase tracking-wider text-[#0d3b66] dark:text-amber-400 border-b-2 border-[#0d3b66] dark:border-amber-400 bg-blue-50/50 dark:bg-amber-500/10 transition';
}

document.getElementById('insertImgInput').addEventListener('change', function (e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    const src = ev.target.result;
    const probe = new Image();
    const finalizeInsert = (width, height) => {
      imgCounter++;
      const tag = `[IMG:${imgCounter}]`;
      insertedImages[tag] = { src: src, scale: 1, width: width || 0, height: height || 0 };
      insertText(tag);
      createImageControl(tag, imgCounter, src, 1);
      saveState();
    };
    probe.onload = () => finalizeInsert(probe.naturalWidth, probe.naturalHeight);
    probe.onerror = () => finalizeInsert(0, 0);
    probe.src = src;
  };
  reader.readAsDataURL(file);
  e.target.value = '';
});

function createImageControl(tag, id, src, initialScale = 1) {
  if (els.imgListEmpty) els.imgListEmpty.style.display = 'none';
  const clampedScale = Math.max(0.2, Math.min(1, Number(initialScale) || 1));
  const div = document.createElement('div');
  div.className =
    'img-control bg-zinc-50 dark:bg-[#27272a] border border-zinc-200 dark:border-[#3f3f46] p-2 rounded text-xs mb-2 flex flex-col gap-2 transition-colors';
  div.dataset.tag = tag;
  div.innerHTML = `
    <div class="flex justify-between items-center">
      <div class="flex items-center gap-2">
        <img src="${src}" alt="IMG" class="w-8 h-8 rounded border border-zinc-300 dark:border-zinc-600 object-cover">
        <span class="text-indigo-600 dark:text-indigo-400 font-bold">IMG ${id}</span>
      </div>
      <button onclick="removeImage('${tag}', this)" class="text-red-500 dark:text-red-400" title="Remove">
        <i class="ri-delete-bin-line"></i>
      </button>
    </div>
    <div class="flex items-center gap-2">
      <span class="text-zinc-600 dark:text-zinc-500">Width:</span>
      <input type="range" min="0.2" max="1" step="0.05" value="${clampedScale}" class="flex-1" oninput="updateImgScale('${tag}', this.value)">
    </div>
  `;
  els.imgList.appendChild(div);
}

function removeImage(tag, btn) {
  delete insertedImages[tag];
  btn.closest('.img-control')?.remove();
  if (Object.keys(insertedImages).length === 0 && els.imgListEmpty) {
    els.imgListEmpty.style.display = 'block';
  }
  schedulePreview();
  saveState();
}

function updateImgScale(tag, val) {
  if (insertedImages[tag]) {
    insertedImages[tag].scale = val;
    schedulePreview();
    saveState();
  }
}

function saveState() {
  const state = {
    text: els.text.value,
    font: document.getElementById('fontFamily').value,
    cols: cols,
    fontSize: document.getElementById('fontSize').value,
    lineHeight: document.getElementById('lineHeight').value,
    marginTop: document.getElementById('pageMargin').value,
    gap: document.getElementById('columnGap').value,
    cutLines: document.getElementById('cutLinesToggle').checked,
    insertedImages: insertedImages,
    imgCounter: imgCounter,
    boxMode: boxMode,
    boxPages: boxPages
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    // Ignore storage quota errors (e.g., large embedded images)
  }
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;
  try {
    const state = JSON.parse(saved);
    if (state.text !== undefined) els.text.value = state.text;
    if (state.font) document.getElementById('fontFamily').value = state.font;
    const cleanPage = (pg) => [0, 1, 2, 3].map((i) => (Array.isArray(pg) && typeof pg[i] === 'string' ? pg[i] : ''));
    if (Array.isArray(state.boxPages) && state.boxPages.length) {
      boxPages = state.boxPages.map(cleanPage);
    } else if (Array.isArray(state.colTexts)) {
      boxPages = [cleanPage(state.colTexts)];
    }
    if (state.cols) setColumns(state.cols, false);
    if (state.boxMode) setBoxMode(true, false);
    if (state.fontSize !== undefined) {
      document.getElementById('fontSize').value = state.fontSize;
      document.getElementById('fontSizeVal').innerText = state.fontSize + 'pt';
    }
    if (state.lineHeight !== undefined) {
      document.getElementById('lineHeight').value = state.lineHeight;
    }
    if (state.marginTop !== undefined) {
      const safeMargin = Math.max(2, Math.min(25, Number(state.marginTop) || 10));
      document.getElementById('pageMargin').value = safeMargin;
      document.getElementById('marginVal').innerText = safeMargin + 'mm';
    }
    if (state.gap !== undefined) {
      const safeGap = Math.max(2, Math.min(15, Number(state.gap) || 5));
      document.getElementById('columnGap').value = safeGap;
      document.getElementById('gapVal').innerText = safeGap + 'mm';
    }
    if (state.cutLines !== undefined) {
      document.getElementById('cutLinesToggle').checked = state.cutLines;
    }
    if (state.insertedImages) {
      insertedImages = state.insertedImages;
      imgCounter = state.imgCounter || 0;
      const entries = Object.entries(insertedImages);
      if (entries.length > 0) {
        if (els.imgListEmpty) els.imgListEmpty.style.display = 'none';
        entries.forEach(([tag, imgData]) => {
          imgData.scale = Math.max(0.2, Math.min(1, Number(imgData.scale) || 1));
          createImageControl(tag, tag.match(/\d+/)?.[0] || '0', imgData.src, imgData.scale);
        });
      }
    }
  } catch (e) {
    // Ignore malformed saved state
  }
}

updateZoomDisplay();

window.addEventListener('load', () => {
  setTimeout(() => {
    loadState();
    runPaginator();
  }, 100);

  if (window.innerWidth < 768) {
    document.addEventListener('focusin', (e) => {
      if (isEditorInput(e.target)) document.body.classList.add('typing-mode');
    });
    document.addEventListener('focusout', (e) => {
      if (isEditorInput(e.target)) setTimeout(() => document.body.classList.remove('typing-mode'), 200);
    });
  }
});
