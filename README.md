# Micro Cheat Sheet Generator

A client-side, multi-column A4 exam cheat sheet & micro-notes generator ready.

## Features

- **Auto-Paginating A4 Layout**: Automatically overflows content across multiple A4 sheets (`210mm × 297mm`) with 1–4 columns.
- **Inline Formatting Tags**: Bold (`[B]...[/B]`), Yellow Highlight (`[HL]...[/HL]`), Red (`[RED]...[/RED]`), Blue (`[BLUE]...[/BLUE]`), bullet points, and dashed dividers (`---`).
- **Separate Box per Column**: Optional mode with one expandable text box per column per A4 page; text that does not fit its column is cut off. Add more pages, move the overflow to the same column on the next page, or delete it in one click.
- **Image Insertion & Scaling**: Embed diagrams or equations (`[IMG:N]`) with per-image layout-aware width sliders (`20%` – `100%` of column width).
- **Micro Typography & Margins**: Configurable font family (`Arial`, `Inter`, `Times New Roman`, `Roboto Mono`), font size (`4pt` – `12pt`), line height (`0.8` – `1.5`), duplex-safe border margin (`2mm` – `25mm`), column gap (`2mm` – `15mm`), and dashed print cut lines.
- **Print-Ready A4 PDF Export**: Renders all A4 pages into a single multi-page `CheatSheet.pdf` via `html2canvas` + `jsPDF` (`3×` scale on desktop, `2×` on mobile), and includes `@media print` A4 rules for native browser printing.
