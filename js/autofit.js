// Auto-fit: picks the largest font size (and, if needed, the tightest line spacing) at which
// the notes fit. Flow mode: on the chosen number of pages. Box mode: with no words cut.

import { $, els, state, hasContent, clamp } from './state.js';
import { renderNow, schedulePreview } from './scheduler.js';

/** All values a range input can take, smallest first. */
function rangeSteps(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const step = Number(input.step);
  const n = Math.round((max - min) / step);
  return Array.from({ length: n + 1 }, (_, i) => Number((min + i * step).toFixed(4)));
}

function setFontSize(v) {
  $('fontSize').value = v;
  $('fontSizeVal').innerText = v + 'pt';
}

function setLineHeight(v) {
  $('lineHeight').value = v;
}

/** Renders with the current settings and reports how it went. */
function measure() {
  renderNow();
  const pages = els.wrap.querySelectorAll('.a4-sheet').length;
  const cut = state.boxMode ? state.colFit.flat().reduce((sum, f) => sum + (f?.cut || 0), 0) : 0;
  return { pages, cut };
}

/** Largest value in `steps` for which apply(value) + measure() passes `ok`, or null. Assumes smaller values fit better. */
function largestFitting(steps, apply, ok) {
  let lo = 0;
  let hi = steps.length - 1;
  let best = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    apply(steps[mid]);
    if (ok(measure())) {
      best = steps[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function showMessage(text, warning = false) {
  const el = $('autoFitMsg');
  el.textContent = text;
  el.classList.toggle('is-warning', warning);
}

/** Box mode has a fixed number of pages: the pages input only applies to flow mode. */
export function updateAutoFitMode() {
  $('autoFitPagesWrap').style.display = state.boxMode ? 'none' : '';
  $('autoFitHint').textContent = state.boxMode
    ? 'Picks the largest font size at which no words are cut from any column.'
    : 'Picks the largest font size that fits your notes on this many pages.';
  showMessage('');
}

export async function autoFit() {
  if (!hasContent()) return showMessage('Add some notes first.', true);
  const btn = $('autoFitBtn');
  btn.disabled = true;
  try {
    if (document.fonts?.ready) await document.fonts.ready;

    const pagesInput = $('fitPages');
    const target = clamp(Math.round(Number(pagesInput.value)) || 1, 1, 50);
    pagesInput.value = target;
    const ok = (m) => (state.boxMode ? m.cut === 0 : m.pages <= target);
    const goal = state.boxMode ? 'with no words cut' : `on ${target} page${target > 1 ? 's' : ''}`;

    const sizes = rangeSteps($('fontSize'));
    const userLineHeight = Number($('lineHeight').value);

    const size = largestFitting(sizes, setFontSize, ok);
    if (size !== null) {
      setFontSize(size);
      showMessage(`Fits ${goal} at ${size}pt.`);
      return;
    }

    // even the smallest font is too big: squeeze the line spacing too
    setFontSize(sizes[0]);
    const heights = rangeSteps($('lineHeight')).filter((h) => h <= userLineHeight);
    const lineHeight = largestFitting(heights, setLineHeight, ok);
    if (lineHeight !== null) {
      setLineHeight(lineHeight);
      showMessage(`Fits ${goal} at ${sizes[0]}pt with line spacing ${lineHeight}.`);
      return;
    }

    setLineHeight(heights[0]);
    const m = measure();
    showMessage(
      state.boxMode
        ? `Doesn't fit even at ${sizes[0]}pt with the tightest spacing: ${m.cut} word${m.cut > 1 ? 's' : ''} still cut. Move text to another page.`
        : `Doesn't fit ${goal} even at ${sizes[0]}pt with the tightest spacing: it needs ${m.pages} pages.`,
      true
    );
  } finally {
    schedulePreview(); // save the new settings
    btn.disabled = false;
  }
}
