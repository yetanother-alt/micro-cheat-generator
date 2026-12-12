// Saves / restores everything in localStorage.

import { $, els, state, clamp, MAX_COLS, STORAGE_KEY } from './state.js';
import { setColumns } from './ui.js';
import { setBoxMode } from './box-editor.js';
import { restoreImages } from './images.js';

export function saveState() {
  const data = {
    text: els.text.value,
    font: $('fontFamily').value,
    cols: state.cols,
    fontSize: $('fontSize').value,
    lineHeight: $('lineHeight').value,
    marginTop: $('pageMargin').value,
    gap: $('columnGap').value,
    cutLines: $('cutLinesToggle').checked,
    insertedImages: state.images,
    imgCounter: state.imgCounter,
    boxMode: state.boxMode,
    boxPages: state.boxPages
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    showSaveWarning(null);
    return;
  } catch (e) {
    // usually the storage quota (~5 MB), filled by embedded images
  }
  // the text matters most: keep it saved even if the images don't fit
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, insertedImages: {} }));
    showSaveWarning('Browser storage is full: your text is saved, but images will be lost on reload. Remove some images.');
  } catch (e) {
    showSaveWarning('Could not save your notes in this browser. Copy your text somewhere safe before closing the page.');
  }
}

/** Shows (or with null, hides) a banner about a failed save. */
function showSaveWarning(msg) {
  let el = document.getElementById('saveWarning');
  if (!msg) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'saveWarning';
    el.setAttribute('role', 'alert');
    document.body.appendChild(el);
  }
  el.textContent = msg;
}

/** Sets a range input and its "10mm"-style label. */
function setRange(id, value, labelId, unit) {
  $(id).value = value;
  if (labelId) $(labelId).innerText = value + unit;
}

/** Always 4 strings, whatever was stored. */
const cleanPage = (pg) =>
  Array.from({ length: MAX_COLS }, (_, i) => (Array.isArray(pg) && typeof pg[i] === 'string' ? pg[i] : ''));

export function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;
  try {
    const data = JSON.parse(saved);
    if (data.text !== undefined) els.text.value = data.text;
    if (data.font) $('fontFamily').value = data.font;

    if (Array.isArray(data.boxPages) && data.boxPages.length) {
      state.boxPages = data.boxPages.map(cleanPage);
    } else if (Array.isArray(data.colTexts)) {
      state.boxPages = [cleanPage(data.colTexts)]; // older single-page format
    }
    if (data.cols) setColumns(data.cols, false);
    if (data.boxMode) setBoxMode(true, false);

    if (data.fontSize !== undefined) setRange('fontSize', data.fontSize, 'fontSizeVal', 'pt');
    if (data.lineHeight !== undefined) setRange('lineHeight', data.lineHeight);
    if (data.marginTop !== undefined) setRange('pageMargin', clamp(Number(data.marginTop) || 10, 2, 25), 'marginVal', 'mm');
    if (data.gap !== undefined) setRange('columnGap', clamp(Number(data.gap) || 5, 2, 15), 'gapVal', 'mm');
    if (data.cutLines !== undefined) $('cutLinesToggle').checked = data.cutLines;
    if (data.insertedImages) restoreImages(data.insertedImages, data.imgCounter);
  } catch (e) {
    // ignore malformed saved state
  }
}
