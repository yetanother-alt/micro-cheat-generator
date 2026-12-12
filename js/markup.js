// The note markup: [B] [HL] [RED] [BLUE] [SUP] [SUB] formatting tags, [IMG:n] images,
// "---" dividers and "# ", "## ", "### " headings (both only at the start of a line)
// and KaTeX math: $inline$ and $$display$$.
// Converts source lines to HTML and helps split lines without breaking tags.

import { state, clamp } from './state.js';

const PAIR_TAGS = ['B', 'HL', 'RED', 'BLUE', 'SUP', 'SUB'];
const TAG_HTML = {
  B: ['<strong>', '</strong>'],
  HL: ['<span class="cs-hl">', '</span>'],
  RED: ['<span class="cs-red">', '</span>'],
  BLUE: ['<span class="cs-blue">', '</span>'],
  SUP: ['<sup>', '</sup>'],
  SUB: ['<sub>', '</sub>']
};

const PAIR_TAG_RE = new RegExp(`\\[(\\/?)(${PAIR_TAGS.join('|')})\\]`, 'g');

// $$display$$, or $inline$ (pandoc rule: no space right inside the $ and no digit right after,
// so "costs $5 and $10" stays plain text).
const MATH_SRC = String.raw`\$\$[^$]+?\$\$|\$(?=[^\s$])[^$]*?[^\s$\\]\$(?!\d)`;
const MATH_RE = new RegExp(MATH_SRC, 'g');
const HEADING_RE = /^(#{1,3}) (?=\S)/;
const DIVIDER_RE = /^---/; // "1990---2000" is not a divider

// Everything that is not shown as-is in the preview (and must never be split).
// The heading and divider parts only count at the start of a line.
const ANY_TAG_RE = new RegExp(
  `^#{1,3} (?=\\S)|^---|${MATH_SRC}|\\[(?:\\/?(?:${PAIR_TAGS.join('|')})|IMG:\\d+)\\]`,
  'g'
);
const LINE_START_RE = /^(?:#|-)/;

/** ANY_TAG_RE matches; `atStart` false = the text is a piece from the middle of a line (no heading / divider). */
function tagMatches(text, atStart) {
  return [...text.matchAll(ANY_TAG_RE)].filter((m) => atStart || m.index > 0 || !LINE_START_RE.test(m[0]));
}

export const clampImgScale = (scale) => clamp(Number(scale) || 1, 0.2, 1);

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s) => escapeHtml(s).replace(/"/g, '&quot;');

function imageHTML(match, id) {
  const img = state.images[`[IMG:${id}]`];
  if (!img || !img.src) return match;
  const widthPct = Math.round(clampImgScale(img.scale) * 100);
  const ratio = img.width && img.height ? ` aspect-ratio: ${img.width} / ${img.height};` : '';
  return `<img src="${img.src}" alt="IMG ${id}" class="cs-img" style="width: ${widthPct}%; height: auto;${ratio}">`;
}

/** Heading level (1-3) of a source line, or 0. */
export function headingLevel(line) {
  const m = HEADING_RE.exec(line);
  return m ? m[1].length : 0;
}

const mathCache = new Map();

function mathHTML(src) {
  const display = src.startsWith('$$');
  const tex = display ? src.slice(2, -2) : src.slice(1, -1);
  const key = (display ? 'D' : 'I') + tex;
  if (mathCache.has(key)) return mathCache.get(key);

  const cls = display ? 'cs-math cs-math-display' : 'cs-math';
  const wrap = (inner) => `<span class="${cls}" data-tex="${escapeAttr(tex)}">${inner}</span>`;
  if (!window.katex) return wrap(`<code class="cs-math-raw">${escapeHtml(tex)}</code>`); // KaTeX not loaded (yet / offline)

  const html = wrap(
    window.katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      output: 'html' // no hidden MathML copy: keeps text selection / click-to-source clean
    })
  );
  if (mathCache.size > 2000) mathCache.clear();
  mathCache.set(key, html);
  return html;
}

/** HTML for a source line; `atStart` false = a piece from the middle of a line (no heading / divider). */
export function parseLineToHTML(line, atStart = true) {
  // a leading divider is swapped for a placeholder so the tag replacements can't touch it
  let divider = false;
  if (atStart) {
    line = line.replace(HEADING_RE, '');
    if (DIVIDER_RE.test(line)) {
      divider = true;
      line = line.slice(3);
    }
  }
  // math is rendered first and protected from the other replacements by placeholders
  const math = [];
  let html = line.replace(MATH_RE, (m) => `\u0001${math.push(mathHTML(m)) - 1}\u0001`);

  html = escapeHtml(html);
  for (const tag of PAIR_TAGS) {
    const [open, close] = TAG_HTML[tag];
    html = html.replace(new RegExp(`\\[${tag}\\](.*?)\\[\\/${tag}\\]`, 'g'), `${open}$1${close}`);
  }
  return (divider ? '<hr class="cs-divider">' : '') + html
    .replace(/\[IMG:(\d+)\]/g, imageHTML)
    .replace(/\u0001(\d+)\u0001/g, (_, i) => math[i]);
}

/** Source ranges [start, end) of the math spans in a line, in order. */
export function mathRanges(line) {
  return [...line.matchAll(MATH_RE)].map((m) => [m.index, m.index + m[0].length]);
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
  for (const m of tagMatches(line, true)) {
    for (let j = m.index + 1; j < m.index + m[0].length; j++) inside.add(j);
  }
  return inside;
}

/** map[i] = index in the source line of the i-th visible character (tags are invisible in the preview). */
export function plainToSourceMap(line, atStart = true) {
  const map = [];
  let last = 0;
  for (const m of tagMatches(line, atStart)) {
    for (let j = last; j < m.index; j++) map.push(j);
    last = m.index + m[0].length;
  }
  for (let j = last; j < line.length; j++) map.push(j);
  return map;
}
