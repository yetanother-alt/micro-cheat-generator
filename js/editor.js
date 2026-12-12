// Toolbar actions on the active editor textarea (flow textarea or the open column box).

import { els, state } from './state.js';
import { boxInput, boxInputByKey, toggleBox } from './box-editor.js';

export function isEditorInput(el) {
  return el === els.text || !!el?.classList?.contains('col-box-input');
}

export function trackActiveInput() {
  document.addEventListener('focusin', (e) => {
    if (isEditorInput(e.target)) state.activeInput = e.target;
  });
}

/** The textarea toolbar actions apply to; in box mode it also makes sure its box is open. */
function getEditTarget() {
  if (!state.boxMode) return els.text;
  const active = state.activeInput;
  let ta = active?.classList?.contains('col-box-input') && document.body.contains(active) ? active : null;
  ta ??= boxInputByKey(state.openKey) || boxInput(0, 0);
  if (!ta) return null;
  const key = ta.closest('.col-box').dataset.key;
  if (state.openKey !== key) toggleBox(key);
  return ta;
}

/** Replaces the selection with `str` as a native edit, so Ctrl+Z can undo it. Leaves the caret after it. */
function replaceSelection(ta, str) {
  ta.focus();
  // execCommand is deprecated but still the only way to keep the textarea's undo history
  if (document.execCommand?.('insertText', false, str)) return; // fires 'input' itself
  ta.setRangeText(str, ta.selectionStart, ta.selectionEnd, 'end');
  ta.dispatchEvent(new Event('input'));
}

/** Wraps the selected text in [TAG]...[/TAG], line by line (tags can't span lines). */
export function wrapText(tag) {
  const ta = getEditTarget();
  if (!ta) return;
  const selected = ta.value.substring(ta.selectionStart, ta.selectionEnd);
  if (!selected) return;
  const wrapped = selected
    .split('\n')
    .map((line) => {
      // keep surrounding spaces outside the tags; leave blank lines alone
      const m = line.match(/^(\s*)(.*?)(\s*)$/);
      return m[2] ? `${m[1]}[${tag}]${m[2]}[/${tag}]${m[3]}` : line;
    })
    .join('\n');
  replaceSelection(ta, wrapped);
}

/** Wraps the selection in $...$ (or $$...$$ for display math); with no selection, puts the caret between them. */
export function wrapMath(display) {
  const ta = getEditTarget();
  if (!ta) return;
  const d = display ? '$$' : '$';
  const selected = ta.value.substring(ta.selectionStart, ta.selectionEnd);
  replaceSelection(ta, d + selected + d);
  if (!selected) ta.selectionStart = ta.selectionEnd = ta.selectionStart - d.length;
}

/** Inserts `str` at the cursor (replacing any selection). */
export function insertText(str) {
  const ta = getEditTarget();
  if (!ta) return;
  replaceSelection(ta, str);
}
