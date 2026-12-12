// Shared app state, DOM references and tiny helpers used by every module.

export const STORAGE_KEY = 'microCheatGenerator_state';
export const MAX_COLS = 4;
export const A4_WIDTH_MM = 210;
export const A4_WIDTH_PX = 793;

export const $ = (id) => document.getElementById(id);
export const isMobile = () => window.innerWidth < 768;
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

// A column box is identified by a "page:column" key, e.g. "1:2" = page 2, column 3.
export const toKey = (p, k) => `${p}:${k}`;
export const parseKey = (key) => key.split(':').map(Number);

export const els = {
  text: $('textInput'),
  wrap: $('pdfExportWrap'),
  zoom: $('zoomContainer'),
  pageCount: $('pcDisplay'),
  boxEditor: $('boxEditor'),
  flowEditor: $('flowEditor'),
  imgList: $('imageControlsArea'),
  imgListEmpty: $('imgListEmpty')
};

export const newBoxPage = () => Array(MAX_COLS).fill('');

export const state = {
  cols: 3,
  boxMode: false,
  boxPages: [newBoxPage()], // box mode text: boxPages[page][column]
  colFit: [], // box mode fit result: colFit[page][column] = { pos, cut }
  openKey: '0:0', // expanded column box ('' = none)
  activeInput: els.text, // last focused editor textarea (toolbar target)
  images: {}, // '[IMG:n]' -> { src, scale, width, height }
  imgCounter: 0,
  zoom: isMobile() ? 0.5 : 0.8
};

export function hasContent() {
  return state.boxMode
    ? state.boxPages.some((pg) => pg.slice(0, state.cols).some((t) => t.trim()))
    : !!els.text.value.trim();
}
