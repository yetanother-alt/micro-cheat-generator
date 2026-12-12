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

function replaceSelection(ta, str, caret) {
  ta.value = ta.value.substring(0, ta.selectionStart) + str + ta.value.substring(ta.selectionEnd);
  if (caret !== undefined) ta.selectionStart = ta.selectionEnd = caret;
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}

/** Wraps the selected text in [TAG]...[/TAG]. */
export function wrapText(tag) {
  const ta = getEditTarget();
  if (!ta) return;
  const selected = ta.value.substring(ta.selectionStart, ta.selectionEnd);
  if (!selected) return;
  replaceSelection(ta, `[${tag}]${selected}[/${tag}]`);
}

/** Inserts `str` at the cursor (replacing any selection). */
export function insertText(str) {
  const ta = getEditTarget();
  if (!ta) return;
  replaceSelection(ta, str, ta.selectionStart + str.length);
}
