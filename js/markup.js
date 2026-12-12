// The note markup: [B] [HL] [RED] [BLUE] formatting tags, [IMG:n] images and --- dividers.
// Converts source lines to HTML and helps split lines without breaking tags.

import { state, clamp } from './state.js';

const PAIR_TAG_RE = /\[(\/?)(B|HL|RED|BLUE)\]/g;
const ANY_TAG_RE = /\[(?:\/?(?:B|HL|RED|BLUE)|IMG:\d+)\]|---/g;

export const clampImgScale = (scale) => clamp(Number(scale) || 1, 0.2, 1);

const escapeHtml = (s) => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');

function imageHTML(match, id) {
  const img = state.images[`[IMG:${id}]`];
  if (!img || !img.src) return match;
  const widthPct = Math.round(clampImgScale(img.scale) * 100);
  const ratio = img.width && img.height ? ` aspect-ratio: ${img.width} / ${img.height};` : '';
  return `<img src="${img.src}" alt="IMG ${id}" class="cs-img" style="width: ${widthPct}%; height: auto;${ratio}">`;
}

export function parseLineToHTML(line) {
  return escapeHtml(line)
    .replace(/\[B\](.*?)\[\/B\]/g, '<strong>$1</strong>')
    .replace(/\[HL\](.*?)\[\/HL\]/g, '<span class="cs-hl">$1</span>')
    .replace(/\[RED\](.*?)\[\/RED\]/g, '<span class="cs-red">$1</span>')
    .replace(/\[BLUE\](.*?)\[\/BLUE\]/g, '<span class="cs-blue">$1</span>')
    .replace(/---/g, '<hr class="cs-divider">')
    .replace(/\[IMG:(\d+)\]/g, imageHTML);
}

/** Formatting tags still open at `pos` in a line (outermost first). */
export function openTagsAt(line, pos) {
  const stack = [];
  for (const m of line.matchAll(PAIR_TAG_RE)) {
    if (m.index >= pos) break;
    if (m[1]) {
      const i = stack.lastIndexOf(m[2]);
      if (i >= 0) stack.splice(i, 1);
    } else {
      stack.push(m[2]);
    }
  }
  return stack;
}

export const openTags = (stack) => stack.map((t) => `[${t}]`).join('');
export const closeTags = (stack) => stack.slice().reverse().map((t) => `[/${t}]`).join('');

/** Source of line[start, end) with formatting tags balanced, so a piece renders like the full line. */
export function lineSegment(line, start, end) {
  return openTags(openTagsAt(line, start)) + line.slice(start, end) + closeTags(openTagsAt(line, end));
}

export function countWords(text) {
  return text.replace(PAIR_TAG_RE, ' ').split(/\s+/).filter(Boolean).length;
}

export function skipSpaces(line, pos) {
  while (pos < line.length && /\s/.test(line[pos])) pos++;
  return pos;
}

/** Positions strictly inside a tag (a line must never be split there). */
export function tagInteriorPositions(line) {
  const inside = new Set();
  for (const m of line.matchAll(ANY_TAG_RE)) {
    for (let j = m.index + 1; j < m.index + m[0].length; j++) inside.add(j);
  }
  return inside;
}

/** map[i] = index in the source line of the i-th visible character (tags are invisible in the preview). */
export function plainToSourceMap(line) {
  const map = [];
  let last = 0;
  for (const m of line.matchAll(ANY_TAG_RE)) {
    for (let j = last; j < m.index; j++) map.push(j);
    last = m.index + m[0].length;
  }
  for (let j = last; j < line.length; j++) map.push(j);
  return map;
}
