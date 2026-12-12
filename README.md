# Micro Cheat Sheet Generator

A client-side, multi-column A4 exam cheat sheet & micro-notes generator ready.

## Features

- **Auto-Paginating A4 Layout**: Automatically overflows content across multiple A4 sheets (`210mm × 297mm`) with 1–4 columns.
- **Inline Formatting Tags**: Bold (`[B]...[/B]`), Yellow Highlight (`[HL]...[/HL]`), Red (`[RED]...[/RED]`), Blue (`[BLUE]...[/BLUE]`), bullet points, and dashed dividers (a line starting with `---`).
- **Formula Sheets**:
  - Superscript `[SUP]...[/SUP]` and subscript `[SUB]...[/SUB]` (e.g. `H[SUB]2[/SUB]O`, `x[SUP]2[/SUP]`).
  - Headings: start a line with `# `, `## ` or `### `.
  - LaTeX equations rendered by [KaTeX](https://katex.org): inline `$E = mc^2$` or centered `$$\int_0^1 x\,dx = \tfrac12$$`. A `$` only opens a formula when no space follows it, so prices like `$5 and $10` stay plain text. Formulas are never split across columns or pages; clicking one in the preview selects its source.
- **Separate Box per Column**: Optional mode with one expandable text box per column per A4 page; text that does not fit its column is cut off. Add more pages, move the overflow to the same column on the next page, or delete it in one click.
- **Click-to-Source**: Click (or select) any word in the preview and the editor jumps to it with the same text selected, including in column box mode.
- **Draggable Columns**: In column box mode, drag a column (by its editor header or the handle on the preview column) to reorder it on the page, or drop it on another page's column to swap them.
- **Image Insertion & Scaling**: Embed diagrams or equations (`[IMG:N]`) with per-image layout-aware width sliders (`20%` – `100%` of column width).
- **Micro Typography & Margins**: Configurable font family (`Arial`, `Inter`, `Times New Roman`, `Roboto Mono`), font size (`4pt` – `12pt`), line height (`0.8` – `1.5`), duplex-safe border margin (`2mm` – `25mm`), column gap (`2mm` – `15mm`), and dashed print cut lines.
- **Auto-Fit**: In the Style tab, pick how many pages the notes should take and Auto-Fit chooses the largest font size that fits (tightening the line spacing only if even 4pt is too big). In column box mode it picks the largest size at which no words are cut.
- **Vector A4 PDF Export**: "Download PDF" opens the browser's print dialog with only the A4 pages (`@page` A4, zero margin). Choose **Save as PDF** to get `CheatSheet.pdf` with real, sharp, selectable text instead of a rasterized image. `Ctrl+P` gives the same output.
- **Keyboard Shortcuts**: `Ctrl+B` bold, `Ctrl+H` highlight, `Ctrl+.` superscript, `Ctrl+,` subscript, `Ctrl+M` inline formula, `Ctrl+Shift+M` centered formula (`Cmd` on Mac). With nothing selected, the tags are inserted with the cursor between them.
- **Works Offline**: After one visit online, a service worker (`sw.js`) keeps the app, KaTeX, the icons and the fonts cached, so it opens and renders formulas with no internet. KaTeX and Remix Icon are served from `vendor/` (MIT and Apache-2.0 licenses included there).

## Tests

End-to-end tests in [`tests/e2e.mjs`](tests/e2e.mjs) serve the app locally and drive it in headless Chrome with [Puppeteer](https://pptr.dev): formatting, shortcuts and undo, image upload and storage limits, saving, fonts, math and headings, box mode, auto-fit, offline use and PDF output.

```sh
npm install
npm test
```

If npm skipped Puppeteer's install script and no Chrome was downloaded, run `npx puppeteer browsers install chrome`, or point `CHROME_PATH` at an installed Chrome or Chromium. The web fonts come from Google Fonts, so the tests need internet access.
