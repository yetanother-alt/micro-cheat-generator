// Debounced preview rendering and saving. main.js plugs in the real render/save functions,
// so feature modules can request a re-render without importing the layout code.

const RENDER_DELAY_MS = 150;

let renderFn = () => {};
let saveFn = () => {};
let timer = null;
let savePending = false;

function flushSave() {
  if (!savePending) return;
  savePending = false;
  saveFn();
}

export function initScheduler({ render, save }) {
  renderFn = render;
  saveFn = save;
  // the debounced save must not be lost when the tab is closed or put in the background
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
}

/** Save and re-render the preview shortly (coalesces fast typing). */
export function schedulePreview() {
  clearTimeout(timer);
  savePending = true;
  timer = setTimeout(() => {
    flushSave();
    renderFn();
  }, RENDER_DELAY_MS);
}

/** Render the preview right away (saving any pending change), cancelling any pending render. */
export function renderNow() {
  clearTimeout(timer);
  flushSave();
  renderFn();
}
