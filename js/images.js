// Image upload ([IMG:n] tags) and the per-image width controls in the sidebar.

import { els, state } from './state.js';
import { clampImgScale } from './markup.js';
import { insertText } from './editor.js';
import { schedulePreview } from './scheduler.js';

function setEmptyHintVisible(visible) {
  if (els.imgListEmpty) els.imgListEmpty.style.display = visible ? 'block' : 'none';
}

/** Reads a file as a data URL and measures its natural size (0 x 0 if it can't be decoded). */
function readImage(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result;
      const probe = new Image();
      probe.onload = () => resolve({ src, width: probe.naturalWidth, height: probe.naturalHeight });
      probe.onerror = () => resolve({ src, width: 0, height: 0 });
      probe.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export async function handleImageUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const { src, width, height } = await readImage(file);
  state.imgCounter++;
  const tag = `[IMG:${state.imgCounter}]`;
  state.images[tag] = { src, scale: 1, width, height };
  insertText(tag);
  createImageControl(tag, state.imgCounter, src, 1);
  schedulePreview();
}

export function createImageControl(tag, id, src, scale = 1) {
  setEmptyHintVisible(false);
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
      <button type="button" class="img-remove text-red-500 dark:text-red-400" title="Remove">
        <i class="ri-delete-bin-line"></i>
      </button>
    </div>
    <div class="flex items-center gap-2">
      <span class="text-zinc-600 dark:text-zinc-500">Width:</span>
      <input type="range" min="0.2" max="1" step="0.05" value="${clampImgScale(scale)}" class="flex-1">
    </div>`;

  div.querySelector('.img-remove').addEventListener('click', () => removeImage(tag, div));
  div.querySelector('input[type="range"]').addEventListener('input', (e) => setImageScale(tag, e.target.value));
  els.imgList.appendChild(div);
}

function removeImage(tag, controlEl) {
  delete state.images[tag];
  controlEl.remove();
  if (Object.keys(state.images).length === 0) setEmptyHintVisible(true);
  schedulePreview();
}

function setImageScale(tag, value) {
  if (!state.images[tag]) return;
  state.images[tag].scale = value;
  schedulePreview();
}

export function resetImages() {
  state.images = {};
  state.imgCounter = 0;
  els.imgList.querySelectorAll('.img-control').forEach((el) => el.remove());
  setEmptyHintVisible(true);
}

export function restoreImages(images, counter) {
  state.images = images;
  state.imgCounter = counter || 0;
  Object.entries(images).forEach(([tag, img]) => {
    img.scale = clampImgScale(img.scale);
    createImageControl(tag, tag.match(/\d+/)?.[0] || '0', img.src, img.scale);
  });
}
