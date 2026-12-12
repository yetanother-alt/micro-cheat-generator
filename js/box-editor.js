// "Separate box per column" mode: one collapsible textarea per column per page,
// with page add/remove, overflow handling and column reordering.

import { $, els, state, toKey, parseKey, newBoxPage } from './state.js';
import { openTagsAt, openTags, closeTags, headingLevel } from './markup.js';
import { makeDragSource, makeDropTarget } from './drag.js';
import { schedulePreview } from './scheduler.js';

// ---------- Lookups ----------

export function boxEl(p, k) {
  return els.boxEditor.querySelector(`.col-box[data-key="${toKey(p, k)}"]`);
}

export function boxInput(p, k) {
  const box = boxEl(p, k);
  return box ? box.querySelector('.col-box-input') : null;
}

export const boxInputByKey = (key) => (key ? boxInput(...parseKey(key)) : null);

// ---------- Rendering ----------

function clampOpenKey() {
  if (!state.openKey) return;
  const [p, k] = parseKey(state.openKey);
  if (p >= state.boxPages.length || k >= state.cols) {
    state.openKey = toKey(Math.min(p, state.boxPages.length - 1), Math.min(k, state.cols - 1));
  }
}

function createColumnBox(p, k) {
  const key = toKey(p, k);
  const box = document.createElement('div');
  box.className = 'col-box' + (key === state.openKey ? ' open' : '');
  box.dataset.key = key;
  box.innerHTML = `
    <button type="button" class="col-box-head" title="Click to open, drag to move this column">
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
  ta.value = state.boxPages[p][k] || '';
  ta.addEventListener('input', () => {
    state.boxPages[p][k] = ta.value;
    schedulePreview();
  });

  const head = box.querySelector('.col-box-head');
  head.addEventListener('click', () => toggleBox(key));
  makeDragSource(head, key);
  makeDropTarget(box, key, moveColumn);

  box.querySelector('.col-box-trim').addEventListener('click', () => trimOverflow(p, k));
  box.querySelector('.col-box-move').addEventListener('click', () => moveOverflowToNextPage(p, k));
  return box;
}

function createPageSection(p) {
  const section = document.createElement('div');
  section.className = 'box-page';
  section.innerHTML = `
    <div class="box-page-head">
      <span><i class="ri-file-text-line"></i> Page ${p + 1}</span>
      ${state.boxPages.length > 1 ? '<button type="button" class="box-page-remove" title="Remove this page"><i class="ri-delete-bin-line"></i> Remove</button>' : ''}
    </div>`;
  section.querySelector('.box-page-remove')?.addEventListener('click', () => removeBoxPage(p));
  for (let k = 0; k < state.cols; k++) section.appendChild(createColumnBox(p, k));
  return section;
}

function createAddPageButton() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'box-add-page';
  btn.innerHTML = '<i class="ri-add-line"></i> Add Page';
  btn.addEventListener('click', addBoxPage);
  return btn;
}

export function renderBoxEditor() {
  clampOpenKey();
  els.boxEditor.innerHTML = '';
  const note = document.createElement('div');
  note.className = 'hidden-cols-note';
  els.boxEditor.appendChild(note);
  state.boxPages.forEach((_, p) => els.boxEditor.appendChild(createPageSection(p)));
  els.boxEditor.appendChild(createAddPageButton());
  updateBoxInfo();
  updateHiddenColsNote();
}

/** Text in columns beyond the current column count is kept but not shown or printed: say so. */
function updateHiddenColsNote() {
  const hidden = [];
  if (state.boxMode) {
    state.boxPages.forEach((pg, p) => {
      for (let k = state.cols; k < pg.length; k++) if (pg[k].trim()) hidden.push(`column ${k + 1} of page ${p + 1}`);
    });
  }
  const where = hidden.length > 3 ? `${hidden.length} hidden columns` : hidden.join(', ');
  const maxCol = Math.max(...state.boxPages.flatMap((pg) => pg.map((t, k) => (t.trim() ? k + 1 : 0))));
  const msg = hidden.length
    ? `Text in ${where} is hidden and won't print with ${state.cols} column${state.cols > 1 ? 's' : ''}. Choose ${maxCol} columns to see it.`
    : '';
  document.querySelectorAll('.hidden-cols-note').forEach((el) => {
    el.textContent = msg;
    el.style.display = msg ? '' : 'none';
  });
}

/** Refresh each box header ("12 lines" / "5 words cut") from the last layout pass. */
export function updateBoxInfo() {
  els.boxEditor.querySelectorAll('.col-box').forEach((box) => {
    const [p, k] = parseKey(box.dataset.key);
    const fit = state.colFit[p]?.[k] || { pos: 0, cut: 0 };
    const text = state.boxPages[p]?.[k] || '';
    const infoEl = box.querySelector('.col-box-info');
    box.classList.toggle('has-overflow', fit.cut > 0);

    if (fit.cut > 0) {
      const n = `${fit.cut} word${fit.cut > 1 ? 's' : ''}`;
      infoEl.textContent = `${n} cut`;
      box.querySelector('.col-box-overflow-msg').textContent = `${n} don't fit in this column and won't print.`;
    } else {
      const lineCount = text ? text.split('\n').length : 0;
      infoEl.textContent = lineCount ? `${lineCount} line${lineCount > 1 ? 's' : ''}` : 'empty';
    }
  });
}

// ---------- Open / close boxes ----------

export function toggleBox(key) {
  state.openKey = state.openKey === key ? '' : key;
  els.boxEditor.querySelectorAll('.col-box').forEach((box) => {
    box.classList.toggle('open', box.dataset.key === state.openKey);
  });
  if (state.openKey === key) {
    const ta = boxInputByKey(key);
    state.activeInput = ta;
    ta.focus();
  }
}

export function setBoxMode(on, shouldSave = true) {
  state.boxMode = !!on;
  $('boxModeToggle').checked = state.boxMode;
  els.flowEditor.style.display = state.boxMode ? 'none' : '';
  els.boxEditor.style.display = state.boxMode ? 'flex' : 'none';
  if (state.boxMode) {
    renderBoxEditor();
    state.activeInput = boxInputByKey(state.openKey) || boxInput(0, 0) || els.text;
  } else {
    state.activeInput = els.text;
  }
  updateHiddenColsNote();
  if (shouldSave) schedulePreview();
}

// ---------- Pages ----------

function addBoxPage() {
  state.boxPages.push(newBoxPage());
  const p = state.boxPages.length - 1;
  state.openKey = toKey(p, 0);
  renderBoxEditor();
  schedulePreview();
  const ta = boxInput(p, 0);
  if (ta) {
    ta.focus();
    ta.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}

function removeBoxPage(p) {
  if (state.boxPages.length <= 1) return;
  const hasText = state.boxPages[p].slice(0, state.cols).some((t) => t.trim());
  if (hasText && !confirm(`Remove page ${p + 1} and all its text?`)) return;
  state.boxPages.splice(p, 1);
  state.colFit.splice(p, 1);
  state.openKey = toKey(Math.max(0, p - 1), 0);
  renderBoxEditor();
  schedulePreview();
}

// ---------- Overflow ----------

// fit.pos is the character offset in the column text where the overflow starts
// (it can be in the middle of a line). Formatting tags open at the cut are closed in
// the kept part and reopened in the rest.
function splitOverflow(p, k) {
  const fit = state.colFit[p]?.[k];
  if (!fit || fit.cut === 0) return null;
  const text = state.boxPages[p][k] || '';
  const lineStart = text.lastIndexOf('\n', fit.pos - 1) + 1;
  let lineEnd = text.indexOf('\n', fit.pos);
  if (lineEnd < 0) lineEnd = text.length;
  const line = text.slice(lineStart, lineEnd);
  const open = openTagsAt(line, fit.pos - lineStart);
  // a heading cut mid-line continues as the same heading level
  const level = fit.pos > lineStart ? headingLevel(line) : 0;
  return {
    kept: text.slice(0, fit.pos).replace(/\s+$/, '') + closeTags(open),
    rest: (level ? '#'.repeat(level) + ' ' : '') + openTags(open) + text.slice(fit.pos).replace(/^\s+/, '')
  };
}

function trimOverflow(p, k) {
  const parts = splitOverflow(p, k);
  if (!parts) return;
  state.boxPages[p][k] = parts.kept;
  const ta = boxInput(p, k);
  if (ta) ta.value = parts.kept;
  schedulePreview();
}

function moveOverflowToNextPage(p, k) {
  const parts = splitOverflow(p, k);
  if (!parts) return;
  state.boxPages[p][k] = parts.kept;
  if (p + 1 >= state.boxPages.length) state.boxPages.push(newBoxPage());
  const next = state.boxPages[p + 1][k] || '';
  state.boxPages[p + 1][k] = parts.rest + (next ? '\n' + next : '');
  state.openKey = toKey(p + 1, k);
  renderBoxEditor();
  schedulePreview();
  boxInput(p + 1, k)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ---------- Reordering ----------

/** Same page: move the column to the new position. Different pages: swap the two columns. */
export function moveColumn(fromKey, toKeyStr) {
  if (!fromKey || !toKeyStr || fromKey === toKeyStr) return;
  const [fp, fk] = parseKey(fromKey);
  const [tp, tk] = parseKey(toKeyStr);
  const pages = state.boxPages;
  if (!pages[fp] || !pages[tp]) return;

  if (fp === tp) {
    const visible = pages[fp].slice(0, state.cols);
    const [moved] = visible.splice(fk, 1);
    visible.splice(tk, 0, moved);
    pages[fp] = visible.concat(pages[fp].slice(state.cols));
  } else {
    [pages[fp][fk], pages[tp][tk]] = [pages[tp][tk], pages[fp][fk]];
  }
  if (state.openKey === fromKey) state.openKey = toKeyStr;
  renderBoxEditor();
  schedulePreview();
}
