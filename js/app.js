const STORAGE_KEY = 'microCheatGenerator_state';

const els = {
  text: document.getElementById('textInput'),
  wrap: document.getElementById('pdfExportWrap'),
  zoom: document.getElementById('zoomContainer'),
  pc: document.getElementById('pcDisplay'),
  loader: document.getElementById('loaderOverlay'),
  loaderText: document.getElementById('loaderText'),
  loaderSub: document.getElementById('loaderSubText'),
  imgList: document.getElementById('imageControlsArea'),
  imgListEmpty: document.getElementById('imgListEmpty')
};

let zoomLevel = window.innerWidth < 768 ? 0.5 : 0.8;
let cols = 3;
let insertedImages = {};
let imgCounter = 0;
let renderTimeout = null;

function parseLineToHTML(line) {
  let html = line
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\[B\](.*?)\[\/B\]/g, '<strong>$1</strong>')
    .replace(/\[HL\](.*?)\[\/HL\]/g, '<span class="cs-hl">$1</span>')
    .replace(/\[RED\](.*?)\[\/RED\]/g, '<span class="cs-red">$1</span>')
    .replace(/\[BLUE\](.*?)\[\/BLUE\]/g, '<span class="cs-blue">$1</span>')
    .replace(/---/g, '<hr style="border-top:1px dashed #ccc; margin: 4px 0;">');

  html = html.replace(/\[IMG:(\d+)\]/g, (match, id) => {
    const tag = `[IMG:${id}]`;
    if (insertedImages[tag] && insertedImages[tag].src) {
      const imgData = insertedImages[tag];
      const scaleNum = Math.max(0.2, Math.min(1, Number(imgData.scale) || 1));
      const widthPct = Math.round(scaleNum * 100);
      const ratioStyle =
        imgData.width && imgData.height ? ` aspect-ratio: ${imgData.width} / ${imgData.height};` : '';
      return `<img src="${imgData.src}" alt="IMG ${id}" class="cs-img" style="width: ${widthPct}%; height: auto;${ratioStyle}">`;
    }
    return match;
  });

  return html;
}

function runPaginator() {
  const text = els.text.value;
  const marginNum = Math.max(5, parseFloat(document.getElementById('pageMargin').value) || 10);
  const gapNum = Math.max(4, parseFloat(document.getElementById('columnGap').value) || 5);
  const margin = marginNum + 'mm';
  const gap = gapNum + 'mm';
  const cutLines = document.getElementById('cutLinesToggle').checked;
  const fontSize = document.getElementById('fontSize').value + 'pt';
  const lineHeight = document.getElementById('lineHeight').value;
  const fontFamily = document.getElementById('fontFamily').value;

  els.wrap.innerHTML = '';

  let pageCount = 0;
  let currentPage;
  let currentContent;
  let maxW = 0;
  let maxH = 0;

  function createNewPage() {
    pageCount++;
    currentPage = document.createElement('div');
    currentPage.className = 'a4-sheet';
    currentPage.style.padding = margin;

    currentContent = document.createElement('div');
    currentContent.className = 'a4-sheet-content';
    currentContent.style.columnCount = cols;
    currentContent.style.columnGap = gap;
    currentContent.style.columnRule = 'none';
    currentContent.style.fontSize = fontSize;
    currentContent.style.lineHeight = lineHeight;
    currentContent.style.fontFamily = fontFamily;

    currentPage.appendChild(currentContent);

    if (cutLines && cols > 1) {
      const contentWidth = 210 - 2 * marginNum;
      const colWidth = (contentWidth - (cols - 1) * gapNum) / cols;
      for (let k = 1; k < cols; k++) {
        const xPos = marginNum + k * colWidth + (k - 0.5) * gapNum;
        const line = document.createElement('div');
        line.className = 'a4-cut-line';
        line.setAttribute('data-html2canvas-ignore', 'true');
        line.style.position = 'absolute';
        line.style.top = margin;
        line.style.bottom = margin;
        line.style.left = `${xPos}mm`;
        line.style.width = '0';
        line.style.borderLeft = '1px dashed #999';
        line.style.pointerEvents = 'none';
        currentPage.appendChild(line);
      }
    }

    els.wrap.appendChild(currentPage);

    maxW = Math.ceil(currentContent.clientWidth) + 1;
    maxH = Math.ceil(currentContent.clientHeight) + 1;
  }

  createNewPage();

  if (!text) {
    currentContent.innerHTML =
      "<p style='color:#ccc; text-align:center; margin-top:50px;'>Start typing...<br><br>As your text grows, new pages will be added automatically!</p>";
    els.pc.innerText = 'Pages: 1';
    return;
  }

  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    let htmlLine = parseLineToHTML(lines[i]);
    if (htmlLine.trim() === '') htmlLine = '<br>';

    const p = document.createElement('div');
    p.style.margin = '0';
    p.style.padding = '0';
    p.style.minHeight = '1em';
    p.innerHTML = htmlLine;
    p.querySelectorAll('img').forEach((img) => {
      if (!img.complete) {
        img.addEventListener('load', schedulePreview, { once: true });
      }
    });
    currentContent.appendChild(p);

    if (currentContent.scrollWidth > maxW || currentContent.scrollHeight > maxH) {
      p.remove();
      if (currentContent.childNodes.length === 0) {
        currentContent.appendChild(p);
        if (i < lines.length - 1) {
          createNewPage();
        }
      } else {
        createNewPage();
        currentContent.appendChild(p);
      }
    }
  }
  els.pc.innerText = `Pages: ${pageCount}`;
}

function schedulePreview() {
  clearTimeout(renderTimeout);
  saveState();
  renderTimeout = setTimeout(runPaginator, 150);
}

els.text.addEventListener('input', schedulePreview);

function wrapText(tag) {
  const start = els.text.selectionStart;
  const end = els.text.selectionEnd;
  const val = els.text.value;
  const selected = val.substring(start, end);
  if (!selected) return;
  els.text.value = val.substring(0, start) + `[${tag}]${selected}[/${tag}]` + val.substring(end);
  els.text.focus();
  schedulePreview();
}

function insertText(str) {
  const start = els.text.selectionStart;
  const val = els.text.value;
  els.text.value = val.substring(0, start) + str + val.substring(els.text.selectionEnd);
  els.text.focus();
  schedulePreview();
}

function clearText() {
  if (confirm('Are you sure you want to clear all notes?')) {
    els.text.value = '';
    insertedImages = {};
    imgCounter = 0;
    document.querySelectorAll('.img-control').forEach((el) => el.remove());
    if (els.imgListEmpty) els.imgListEmpty.style.display = 'block';
    schedulePreview();
  }
}

function setColumns(num, shouldSave = true) {
  cols = num;
  [1, 2, 3, 4].forEach((i) => {
    document.getElementById(`col-btn-${i}`).className =
      'p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 hover:border-[#0d3b66] dark:hover:border-amber-400 hover:text-[#0d3b66] dark:hover:text-amber-400 text-xs font-medium text-zinc-700 dark:text-zinc-300 transition-colors';
  });
  document.getElementById(`col-btn-${num}`).className =
    'p-2.5 rounded-lg border border-[#0d3b66] dark:border-amber-400 bg-blue-50 dark:bg-amber-500/10 text-[#0d3b66] dark:text-amber-400 text-xs font-bold transition-colors';
  if (shouldSave) {
    schedulePreview();
  }
}

function updateZoomDisplay() {
  els.zoom.style.transform = `scale(${zoomLevel})`;
  els.zoom.style.transformOrigin = window.innerWidth < 768 && zoomLevel > 1 ? 'top left' : 'top center';
}

function changeZoom(delta) {
  zoomLevel = Math.max(0.2, Math.min(2.5, zoomLevel + delta));
  updateZoomDisplay();
}

function resetZoom() {
  zoomLevel = window.innerWidth < 768 ? 0.5 : 0.8;
  updateZoomDisplay();
}

function fitWidth() {
  zoomLevel = Math.min(2, (document.getElementById('previewScrollArea').clientWidth - 40) / 793);
  updateZoomDisplay();
}

async function downloadPDF() {
  if (!els.text.value.trim()) return alert('Please enter some text first.');
  if (!window.jspdf || !window.jspdf.jsPDF || typeof html2canvas === 'undefined') {
    return alert('PDF export libraries are still loading. Please try again in a moment.');
  }

  if (window.innerWidth < 768) {
    setMobileMode('preview');
    await new Promise((r) => setTimeout(r, 600));
  }

  els.loader.style.opacity = '1';
  els.loaderText.innerText = 'Generating Print-Ready PDF...';
  els.loaderSub.innerText = 'Processing... (This ensures crisp A4 print quality)';
  els.loader.style.pointerEvents = 'auto';

  const currentTransform = els.zoom.style.transform;
  els.zoom.style.transform = 'scale(1)';
  await new Promise((r) => setTimeout(r, 300));

  const pages = document.querySelectorAll('.a4-sheet');
  const marginNum = Math.max(5, parseFloat(document.getElementById('pageMargin').value) || 10);
  const gapNum = Math.max(4, parseFloat(document.getElementById('columnGap').value) || 5);
  const cutLines = document.getElementById('cutLinesToggle').checked;
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  try {
    for (let i = 0; i < pages.length; i++) {
      els.loaderSub.innerText = `Exporting Page ${i + 1} of ${pages.length}...`;
      const page = pages[i];

      page.style.boxShadow = 'none';
      page.style.border = 'none';

      try {
        const exportScale = window.innerWidth < 768 ? 2 : 3;
        const canvas = await html2canvas(page, {
          scale: exportScale,
          useCORS: true,
          logging: false,
          allowTaint: true,
          backgroundColor: '#ffffff'
        });

        const imgData = canvas.toDataURL('image/png');
        if (i > 0) {
          pdf.addPage('a4', 'portrait');
        }
        pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');

        if (cutLines && cols > 1) {
          const contentWidth = 210 - 2 * marginNum;
          const colWidth = (contentWidth - (cols - 1) * gapNum) / cols;
          pdf.setDrawColor(153, 153, 153);
          pdf.setLineWidth(0.2);
          if (typeof pdf.setLineDashPattern === 'function') {
            pdf.setLineDashPattern([1.5, 1.5], 0);
          } else if (typeof pdf.setLineDash === 'function') {
            pdf.setLineDash([1.5, 1.5], 0);
          }
          for (let k = 1; k < cols; k++) {
            const xPos = marginNum + k * colWidth + (k - 0.5) * gapNum;
            pdf.line(xPos, marginNum, xPos, 297 - marginNum);
          }
          if (typeof pdf.setLineDashPattern === 'function') {
            pdf.setLineDashPattern([], 0);
          } else if (typeof pdf.setLineDash === 'function') {
            pdf.setLineDash([], 0);
          }
        }
      } finally {
        page.style.boxShadow = '0 10px 25px rgba(0,0,0,0.5)';
      }

      await new Promise((r) => setTimeout(r, 150));
    }

    const blob = pdf.output('blob');
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = url;
    link.download = 'CheatSheet.pdf';

    document.body.appendChild(link);
    link.click();

    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    }, 1000);
  } catch (e) {
    console.error('PDF error', e);
    alert('An error occurred while exporting the PDF.');
  } finally {
    els.zoom.style.transform = currentTransform;
    els.loader.style.opacity = '0';
    els.loader.style.pointerEvents = 'none';
  }
}

function setMobileMode(mode) {
  document.body.classList.remove('mobile-view-tabs', 'mobile-view-preview');
  document.body.classList.add(`mobile-view-${mode}`);

  const baseClass =
    'w-12 h-12 rounded-full flex items-center justify-center active:scale-95 transition-all duration-300';
  const activeClass =
    'bg-[#0d3b66] dark:bg-amber-500 text-white dark:text-black font-bold shadow-md shadow-[#0d3b66]/30 dark:shadow-amber-500/20 hover:scale-105';
  const inactiveClass =
    'bg-transparent text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-[#0d3b66] dark:hover:text-amber-400';

  document.getElementById('btn-tabs').className = `${baseClass} ${mode === 'tabs' ? activeClass : inactiveClass}`;
  document.getElementById('btn-preview').className = `${baseClass} ${mode === 'preview' ? activeClass : inactiveClass}`;

  if (mode === 'preview') {
    runPaginator();
  }
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-content').forEach((el) => el.classList.remove('active'));
  document.querySelectorAll('[id^="tab-btn-"]').forEach((btn) => {
    btn.className =
      'flex-1 py-3 text-xs font-bold uppercase tracking-wider text-zinc-500 hover:text-[#0d3b66] dark:hover:text-zinc-200 border-b-2 border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition';
  });

  document.getElementById(`tab-${tabName}`).classList.add('active');
  document.getElementById(`tab-btn-${tabName}`).className =
    'flex-1 py-3 text-xs font-bold uppercase tracking-wider text-[#0d3b66] dark:text-amber-400 border-b-2 border-[#0d3b66] dark:border-amber-400 bg-blue-50/50 dark:bg-amber-500/10 transition';
}

document.getElementById('insertImgInput').addEventListener('change', function (e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    const src = ev.target.result;
    const probe = new Image();
    const finalizeInsert = (width, height) => {
      imgCounter++;
      const tag = `[IMG:${imgCounter}]`;
      insertedImages[tag] = { src: src, scale: 1, width: width || 0, height: height || 0 };
      insertText(tag);
      createImageControl(tag, imgCounter, src, 1);
      saveState();
    };
    probe.onload = () => finalizeInsert(probe.naturalWidth, probe.naturalHeight);
    probe.onerror = () => finalizeInsert(0, 0);
    probe.src = src;
  };
  reader.readAsDataURL(file);
  e.target.value = '';
});

function createImageControl(tag, id, src, initialScale = 1) {
  if (els.imgListEmpty) els.imgListEmpty.style.display = 'none';
  const clampedScale = Math.max(0.2, Math.min(1, Number(initialScale) || 1));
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
      <button onclick="removeImage('${tag}', this)" class="text-red-500 dark:text-red-400" title="Remove">
        <i class="ri-delete-bin-line"></i>
      </button>
    </div>
    <div class="flex items-center gap-2">
      <span class="text-zinc-600 dark:text-zinc-500">Width:</span>
      <input type="range" min="0.2" max="1" step="0.05" value="${clampedScale}" class="flex-1" oninput="updateImgScale('${tag}', this.value)">
    </div>
  `;
  els.imgList.appendChild(div);
}

function removeImage(tag, btn) {
  delete insertedImages[tag];
  btn.closest('.img-control')?.remove();
  if (Object.keys(insertedImages).length === 0 && els.imgListEmpty) {
    els.imgListEmpty.style.display = 'block';
  }
  schedulePreview();
  saveState();
}

function updateImgScale(tag, val) {
  if (insertedImages[tag]) {
    insertedImages[tag].scale = val;
    schedulePreview();
    saveState();
  }
}

function saveState() {
  const state = {
    text: els.text.value,
    font: document.getElementById('fontFamily').value,
    cols: cols,
    fontSize: document.getElementById('fontSize').value,
    lineHeight: document.getElementById('lineHeight').value,
    marginTop: document.getElementById('pageMargin').value,
    gap: document.getElementById('columnGap').value,
    cutLines: document.getElementById('cutLinesToggle').checked,
    insertedImages: insertedImages,
    imgCounter: imgCounter
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    // Ignore storage quota errors (e.g., large embedded images)
  }
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return;
  try {
    const state = JSON.parse(saved);
    if (state.text !== undefined) els.text.value = state.text;
    if (state.font) document.getElementById('fontFamily').value = state.font;
    if (state.cols) setColumns(state.cols, false);
    if (state.fontSize !== undefined) {
      document.getElementById('fontSize').value = state.fontSize;
      document.getElementById('fontSizeVal').innerText = state.fontSize + 'pt';
    }
    if (state.lineHeight !== undefined) {
      document.getElementById('lineHeight').value = state.lineHeight;
    }
    if (state.marginTop !== undefined) {
      const safeMargin = Math.max(5, Math.min(25, Number(state.marginTop) || 10));
      document.getElementById('pageMargin').value = safeMargin;
      document.getElementById('marginVal').innerText = safeMargin + 'mm';
    }
    if (state.gap !== undefined) {
      const safeGap = Math.max(4, Math.min(15, Number(state.gap) || 5));
      document.getElementById('columnGap').value = safeGap;
      document.getElementById('gapVal').innerText = safeGap + 'mm';
    }
    if (state.cutLines !== undefined) {
      document.getElementById('cutLinesToggle').checked = state.cutLines;
    }
    if (state.insertedImages) {
      insertedImages = state.insertedImages;
      imgCounter = state.imgCounter || 0;
      const entries = Object.entries(insertedImages);
      if (entries.length > 0) {
        if (els.imgListEmpty) els.imgListEmpty.style.display = 'none';
        entries.forEach(([tag, imgData]) => {
          imgData.scale = Math.max(0.2, Math.min(1, Number(imgData.scale) || 1));
          createImageControl(tag, tag.match(/\d+/)?.[0] || '0', imgData.src, imgData.scale);
        });
      }
    }
  } catch (e) {
    // Ignore malformed saved state
  }
}

updateZoomDisplay();

window.addEventListener('load', () => {
  setTimeout(() => {
    loadState();
    runPaginator();
  }, 100);

  if (window.innerWidth < 768) {
    els.text.addEventListener('focus', () => document.body.classList.add('typing-mode'));
    els.text.addEventListener('blur', () => setTimeout(() => document.body.classList.remove('typing-mode'), 200));
  }
});
