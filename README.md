# Micro Cheat Sheet Generator

A client-side, multi-column A4 exam cheat sheet & micro-notes generator ready.

## Features

- **Auto-Paginating A4 Layout**: Automatically overflows content across multiple A4 sheets (`210mm × 297mm`) with 1–4 columns.
- **Inline Formatting Tags**: Bold (`[B]...[/B]`), Yellow Highlight (`[HL]...[/HL]`), Red (`[RED]...[/RED]`), Blue (`[BLUE]...[/BLUE]`), bullet points, and dashed dividers (`---`).
- **Separate Box per Column**: Optional mode with one expandable text box per column per A4 page; text that does not fit its column is cut off. Add more pages, move the overflow to the same column on the next page, or delete it in one click.
- **Click-to-Source**: Click (or select) any word in the preview and the editor jumps to it with the same text selected, including in column box mode.
- **Draggable Columns**: In column box mode, drag a column (by its editor header or the handle on the preview column) to reorder it on the page, or drop it on another page's column to swap them.
- **Image Insertion & Scaling**: Embed diagrams or equations (`[IMG:N]`) with per-image layout-aware width sliders (`20%` – `100%` of column width).
- **Micro Typography & Margins**: Configurable font family (`Arial`, `Inter`, `Times New Roman`, `Roboto Mono`), font size (`4pt` – `12pt`), line height (`0.8` – `1.5`), duplex-safe border margin (`2mm` – `25mm`), column gap (`2mm` – `15mm`), and dashed print cut lines.
- **Vector A4 PDF Export**: "Download PDF" opens the browser's print dialog with only the A4 pages (`@page` A4, zero margin). Choose **Save as PDF** to get `CheatSheet.pdf` with real, sharp, selectable text instead of a rasterized image. `Ctrl+P` gives the same output.
