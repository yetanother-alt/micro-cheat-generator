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

/** Wraps each line of `text` in open...close (markup can't span lines); surrounding spaces stay outside, blank lines are left alone. */
function wrapLines(text, open, close) {
  return text
    .split('\n')
    .map((line) => {
      const m = line.match(/^(\s*)(.*?)(\s*)$/);
      return m[2] ? `${m[1]}${open}${m[2]}${close}${m[3]}` : line;
    })
    .join('\n');
}

/** Wraps the selected text in [TAG]...[/TAG]; with no selection, inserts the pair with the caret between. */
export function wrapText(tag) {
  const ta = getEditTarget();
  if (!ta) return;
  const selected = ta.value.substring(ta.selectionStart, ta.selectionEnd);
  const close = `[/${tag}]`;
  if (!selected.trim()) {
    replaceSelection(ta, `[${tag}]${close}`);
    ta.selectionStart = ta.selectionEnd = ta.selectionStart - close.length;
    return;
  }
  replaceSelection(ta, wrapLines(selected, `[${tag}]`, close));
}

/** Wraps the selection in $...$ (or $$...$$ for display math); with no selection, puts the caret between them. */
export function wrapMath(display) {
  const ta = getEditTarget();
  if (!ta) return;
  const d = display ? '$$' : '$';
  const selected = ta.value.substring(ta.selectionStart, ta.selectionEnd);
  // "$x $" is not math (no space allowed inside the $), so spaces stay outside
  replaceSelection(ta, selected.trim() ? wrapLines(selected, d, d) : d + d);
  if (!selected.trim()) ta.selectionStart = ta.selectionEnd = ta.selectionStart - d.length;
}

// Ctrl (Cmd on Mac) shortcuts in the editor textareas. Ctrl+H would open the history in
// some browsers and Ctrl+M minimizes on Mac: preventDefault stops both while typing here.
const SHORTCUTS = {
  b: () => wrapText('B'),
  h: () => wrapText('HL'),
  '.': () => wrapText('SUP'),
  ',': () => wrapText('SUB'),
  m: () => wrapMath(false),
  'shift+m': () => wrapMath(true)
};

export function initShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || !isEditorInput(e.target)) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const action = SHORTCUTS[(e.shiftKey ? 'shift+' : '') + key];
    if (!action) return;
    e.preventDefault();
    action();
  });
}

/** Inserts `str` at the cursor (replacing any selection). */
export function insertText(str) {
  const ta = getEditTarget();
  if (!ta) return;
  replaceSelection(ta, str);
}
