// Debounced preview rendering. main.js plugs in the real render/save functions,
// so feature modules can request a re-render without importing the layout code.

const RENDER_DELAY_MS = 150;

let renderFn = () => {};
let saveFn = () => {};
let timer = null;

export function initScheduler({ render, save }) {
  renderFn = render;
  saveFn = save;
}

/** Save state now and re-render the preview shortly (coalesces fast typing). */
export function schedulePreview() {
  clearTimeout(timer);
  saveFn();
  timer = setTimeout(renderFn, RENDER_DELAY_MS);
}

/** Render the preview right away, cancelling any pending render. */
export function renderNow() {
  clearTimeout(timer);
  renderFn();
}
