// Preview -> editor: clicking (or selecting) text in the preview selects the same text in the editor.

import { els, state, isMobile, parseKey } from './state.js';
import { plainToSourceMap, mathRanges } from './markup.js';
import { boxInput, toggleBox } from './box-editor.js';
import { switchTab, setMobileMode } from './ui.js';

const isWordChar = (ch) => /[\p{L}\p{N}_]/u.test(ch || '');

/** Text of a range, leaving out rendered formulas (their glyphs don't match the source). */
function textWithoutMath(range) {
  const frag = range.cloneContents();
  frag.querySelectorAll('.cs-math').forEach((m) => m.remove());
  return frag.textContent;
}

/** Number of visible characters in lineEl before (node, offset). */
function offsetInLine(lineEl, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(lineEl);
  try {
    r.setEnd(node, offset);
  } catch (e) {
    return 0;
  }
  return textWithoutMath(r).length;
}

function lineText(lineEl) {
  const r = document.createRange();
  r.selectNodeContents(lineEl);
  return textWithoutMath(r);
}

/** Scrolls a textarea so character `pos` is about a third of the way down. */
function scrollTextareaTo(ta, pos) {
  const cs = getComputedStyle(ta);
  const mirror = document.createElement('div');
  ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'tabSize', 'paddingTop', 'paddingRight',
    'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'overflowWrap', 'wordBreak'].forEach((p) => { mirror.style[p] = cs[p]; });
  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    top: '-99999px',
    whiteSpace: 'pre-wrap',
    borderStyle: 'solid',
    width: ta.clientWidth + 'px',
    boxSizing: 'border-box'
  });
  mirror.textContent = ta.value.substring(0, pos);
  const marker = document.createElement('span');
  marker.textContent = '​';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const y = marker.offsetTop;
  mirror.remove();
  ta.scrollTop = Math.max(0, y - ta.clientHeight / 3);
}

/** Visible-text range [start, end) of the selection within lineEl; a plain click selects the word under it. */
function visibleRange(lineEl, range) {
  const shown = lineText(lineEl);
  let start = offsetInLine(lineEl, range.startContainer, range.startOffset);
  let end = lineEl.contains(range.endContainer)
    ? offsetInLine(lineEl, range.endContainer, range.endOffset)
    : shown.length;
  if (start === end) {
    while (start > 0 && isWordChar(shown[start - 1])) start--;
    while (end < shown.length && isWordChar(shown[end])) end++;
  }
  return { shown, start, end };
}

/** Maps a visible range to a range in the source line (which also contains markup tags). */
function toSourceRange(line, shown, start, end, atStart) {
  const map = plainToSourceMap(line, atStart);
  if (map.length >= shown.length && shown.split('').every((ch, i) => line[map[i]] === ch)) {
    const sStart = start < map.length ? map[start] : line.length;
    return [sStart, end > start ? map[end - 1] + 1 : sStart];
  }
  // unusual markup: fall back to finding the selected text in the line
  const word = shown.slice(start, end);
  const at = word ? line.indexOf(word) : -1;
  return at >= 0 ? [at, at + word.length] : [0, 0];
}

function jumpToSource(fromTouch) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  if (fromTouch && range.collapsed) return;

  const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const lineEl = startEl?.closest('.cs-line');
  if (!lineEl || !els.wrap.contains(lineEl)) return;

  const colEl = lineEl.closest('.cs-box-col');
  const ta = colEl ? boxInput(...parseKey(colEl.dataset.key)) : els.text;
  if (!ta) return;

  const lineIdx = Number(lineEl.dataset.line);
  const lines = ta.value.split('\n');
  if (lines[lineIdx] === undefined) return;

  // a preview line can be just a piece of a long source line (split at a page/column end)
  const off = Number(lineEl.dataset.off) || 0;
  let lineStart = off;
  for (let i = 0; i < lineIdx; i++) lineStart += lines[i].length + 1;

  const src = lines[lineIdx].slice(off);
  let sStart;
  let sEnd;
  const mathEl = startEl.closest('.cs-math');
  if (mathEl && lineEl.contains(mathEl)) {
    // clicked a formula: select its whole $...$ source
    const n = [...lineEl.querySelectorAll('.cs-math')].indexOf(mathEl);
    [sStart, sEnd] = mathRanges(src)[n] || [0, 0];
  } else {
    const { shown, start, end } = visibleRange(lineEl, range);
    [sStart, sEnd] = toSourceRange(src, shown, start, end, off === 0);
  }

  if (isMobile()) setMobileMode('tabs');
  switchTab('write');
  if (colEl && state.openKey !== colEl.dataset.key) toggleBox(colEl.dataset.key);
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(lineStart + sStart, lineStart + sEnd);
  ta.scrollIntoView({ block: 'nearest' });
  scrollTextareaTo(ta, lineStart + sStart);
}

export function initSourceJump() {
  els.wrap.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || e.target.closest('.cs-col-handle')) return;
    setTimeout(() => jumpToSource(false), 0);
  });

  // touch: wait until the user stops adjusting the selection
  let touchTimer = null;
  document.addEventListener('selectionchange', () => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    clearTimeout(touchTimer);
    touchTimer = setTimeout(() => jumpToSource(true), 700);
  });
}
