// End-to-end tests for the micro cheat sheet generator, driven with Puppeteer.
// Serves the app from this repo on a local port and checks it in headless Chrome.
//
//   npm install && npm test
//
// Set CHROME_PATH to use an installed Chrome/Chromium instead of Puppeteer's own.
// KaTeX and the web fonts load from their CDNs, so the tests need internet access.
import puppeteer from 'puppeteer';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http
  .createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const p = path.join(root, rel === '/' ? 'index.html' : rel);
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
      res.end(data);
    });
  })
  .listen(0);
const URL = `http://localhost:${server.address().port}/`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true
});

let failures = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : '  -> ' + extra}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function openApp({ blockKatex = false } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (blockKatex) {
    await page.setRequestInterception(true);
    page.on('request', (r) => (r.url().includes('katex') ? r.abort() : r.continue()));
  }
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(300);
  return { page, errors };
}

// helpers running in the page
const setText = (page, value) =>
  page.evaluate((v) => {
    const t = document.getElementById('textInput');
    t.value = v;
    t.dispatchEvent(new Event('input'));
  }, value);
const select = (page, sel, a, b) =>
  page.evaluate((s, a, b) => { const t = document.querySelector(s); t.focus(); t.setSelectionRange(a, b); }, sel, a, b);
const value = (page, sel = '#textInput') => page.$eval(sel, (t) => t.value);
const rendered = (page) => sleep(400); // render debounce is 150 ms
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('microCheatGenerator_state')));
const bigPng = (page, w, h) =>
  page.evaluate((w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    for (let i = 0; i < w; i += 7) { g.fillStyle = `hsl(${i % 360},80%,50%)`; g.fillRect(i, (i * 13) % h, 50, 400); }
    return c.toDataURL('image/png');
  }, w, h);
async function upload(page, name, mime, buffer) {
  const file = path.join(os.tmpdir(), `e2e-${Date.now()}-${name}`);
  fs.writeFileSync(file, buffer);
  const input = await page.$('#insertImgInput');
  await input.uploadFile(file);
  await sleep(1500);
  fs.unlinkSync(file);
}

// ---------------------------------------------------------------------------
console.log('\n# 2 + 4: toolbar formatting and undo');
{
  const { page, errors } = await openApp();
  check('KaTeX loaded', await page.evaluate(() => !!window.katex));

  await setText(page, 'alpha one\n\n  beta two  \ngamma');
  await select(page, '#textInput', 0, 29);
  await page.click('[data-wrap="B"]');
  check('bold wraps each line', (await value(page)) === '[B]alpha one[/B]\n\n  [B]beta two[/B]  \n[B]gamma[/B]', await value(page));
  await rendered(page);
  const prev = await page.$eval('#pdfExportWrap', (w) => ({ raw: w.innerText.includes('[B]'), strong: w.querySelectorAll('strong').length }));
  check('preview shows bold, no raw tags', !prev.raw && prev.strong === 3, JSON.stringify(prev));

  await page.focus('#textInput');
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  check('Ctrl+Z undoes toolbar edit', (await value(page)) === 'alpha one\n\n  beta two  \ngamma', await value(page));

  await select(page, '#textInput', 5, 5);
  await page.click('button[title="Bullet Point"]');
  check('bullet inserted, caret after it', (await value(page)).startsWith('alpha\n• ') && (await page.$eval('#textInput', (t) => t.selectionStart)) === 8);

  await setText(page, 'Tom & Jerry &lt;b&gt;');
  await rendered(page);
  check('& is shown literally', (await page.$eval('#pdfExportWrap .cs-line', (l) => l.textContent)) === 'Tom & Jerry &lt;b&gt;');
  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
console.log('\n# 1 + 5: images, storage quota');
{
  const { page, errors } = await openApp();
  await setText(page, 'before ');
  await select(page, '#textInput', 7, 7);
  const png = await bigPng(page, 4000, 3000);
  await upload(page, 'big.png', 'image/png', Buffer.from(png.split(',')[1], 'base64'));
  let img = (await saved(page)).insertedImages['[IMG:1]'];
  check('big image downscaled to 1600px WebP', img.width === 1600 && img.height === 1200 && img.src.startsWith('data:image/webp') && img.src.length < png.length / 2,
    `${img.width}x${img.height} ${img.src.slice(0, 20)} ${img.src.length} vs ${png.length}`);
  check('tag inserted at caret', (await value(page)) === 'before [IMG:1]');
  await rendered(page);
  check('image shown in preview', (await page.$$('#pdfExportWrap img.cs-img')).length === 1);

  const small = await bigPng(page, 120, 80);
  await upload(page, 'small.png', 'image/png', Buffer.from(small.split(',')[1], 'base64'));
  img = (await saved(page)).insertedImages['[IMG:2]'];
  check('small PNG kept as is', img.src === small);

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>' + ' '.repeat(200000);
  await upload(page, 'vec.svg', 'image/svg+xml', Buffer.from(svg));
  img = (await saved(page)).insertedImages['[IMG:3]'];
  check('SVG kept as vector', img.src.startsWith('data:image/svg'), img.src.slice(0, 30));

  await page.click('.img-control[data-tag="[IMG:1]"] .img-remove');
  await rendered(page);
  check('removing an image removes its tag', (await value(page)) === 'before [IMG:2][IMG:3]', await value(page));
  check('preview has no raw [IMG:1]', !(await page.$eval('#pdfExportWrap', (w) => w.innerText.includes('[IMG'))));

  // fill storage: any save bigger than 2 KB fails
  await page.evaluate(() => {
    window.__set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (v.length > 2000) throw new DOMException('full', 'QuotaExceededError');
      return window.__set.call(this, k, v);
    };
  });
  await page.focus('#textInput');
  await page.keyboard.type('!');
  let banner = await page.$eval('#saveWarning', (b) => b.textContent).catch(() => null);
  check('warning banner when storage is full', banner?.includes('text is saved'), banner);
  check('text still saved without images', (await saved(page)).text.endsWith('!'));
  await page.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await page.keyboard.type('?');
  check('banner hides after a good save', !(await page.$('#saveWarning')));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
console.log('\n# 3: web fonts');
{
  const { page, errors } = await openApp();
  await setText(page, Array.from({ length: 500 }, (_, i) => `line ${i} some words here to fill the column $x_${i}^2$`).join('\n'));
  await page.click('[data-tab="style"]');
  await page.select('#fontFamily', "'Roboto Mono', monospace");
  await sleep(2500);
  const before = await page.$eval('#pdfExportWrap', (w) => w.innerHTML);
  const loaded = await page.evaluate(() => document.fonts.check("6pt 'Roboto Mono'"));
  await page.evaluate(() => document.getElementById('textInput').dispatchEvent(new Event('input')));
  await rendered(page);
  const after = await page.$eval('#pdfExportWrap', (w) => w.innerHTML);
  check('Roboto Mono loaded', loaded);
  check('preview already laid out with the loaded font', before === after);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
console.log('\n# Math, headings, sup/sub');
{
  const { page, errors } = await openApp();
  await setText(page, [
    '# Physics',
    'Energy: $E = mc^2$ always',
    'costs $5 and $10',
    '$$\\int_0^1 x\\,dx = \\tfrac12$$',
    'H[SUB]2[/SUB]O and x[SUP]2[/SUP]',
    '## Sub heading',
    'bad $\\frac{1}{$ here'
  ].join('\n'));
  await rendered(page);
  const r = await page.$$eval('#pdfExportWrap .cs-line', (ls) => ls.map((l) => ({
    cls: l.className, text: l.textContent, math: l.querySelectorAll('.cs-math').length,
    display: l.querySelectorAll('.katex-display').length, katex: l.querySelectorAll('.katex').length,
    sub: l.querySelectorAll('sub').length, sup: l.querySelectorAll('sup').length
  })));
  check('# heading styled, # hidden', r[0].cls.includes('cs-h1') && r[0].text === 'Physics', JSON.stringify(r[0]));
  check('inline math rendered by KaTeX', r[1].math === 1 && r[1].katex === 1);
  check('$5 and $10 stays plain text', r[2].math === 0 && r[2].text === 'costs $5 and $10', JSON.stringify(r[2]));
  check('display math rendered centered', r[3].display === 1);
  check('sub and sup', r[4].sub === 1 && r[4].sup === 1 && !r[4].text.includes('['));
  check('## heading', r[5].cls.includes('cs-h2'));
  check('bad LaTeX does not break the page', errors.length === 0, errors.join(' | '));

  // click a formula -> its source is selected
  const el = await page.$('#pdfExportWrap .cs-line:nth-child(2) .cs-math');
  await el.click();
  await sleep(300);
  const sel = await page.$eval('#textInput', (t) => t.value.slice(t.selectionStart, t.selectionEnd));
  check('clicking a formula selects its source', sel === '$E = mc^2$', sel);

  // click a word after a formula
  const word = await page.evaluateHandle(() => {
    const line = document.querySelectorAll('#pdfExportWrap .cs-line')[1];
    return [...line.childNodes].find((n) => n.nodeType === 3 && n.textContent.includes('always'));
  });
  const box = await page.evaluate((n) => {
    const r = document.createRange(); const i = n.textContent.indexOf('always');
    r.setStart(n, i + 1); r.setEnd(n, i + 2); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, word);
  await page.mouse.click(box.x, box.y);
  await sleep(300);
  const sel2 = await page.$eval('#textInput', (t) => t.value.slice(t.selectionStart, t.selectionEnd));
  check('clicking a word after a formula selects that word', sel2 === 'always', sel2);

  // math toolbar buttons
  await setText(page, 'x^2 \na+b\nz');
  await select(page, '#textInput', 0, 8);
  await page.click('[data-math="inline"]');
  check('math button: per line, spaces outside', (await value(page)) === '$x^2$ \n$a+b$\nz', JSON.stringify(await value(page)));
  await select(page, '#textInput', 14, 14);
  await page.click('[data-math="display"]');
  const v = await value(page);
  const caret = await page.$eval('#textInput', (t) => t.selectionStart);
  check('display math button with no selection: caret inside $$|$$', v.endsWith('z$$$$') && caret === 16, `${JSON.stringify(v)} caret=${caret}`);

  // formulas are never split across pages/columns
  const mathLine = (n) => Array.from({ length: n }, (_, i) => `word${i} $a_{${i}} + b_{${i}} = c$ more text`).join(' ');
  // varied lengths make page ends fall mid-line; equal lengths happen to end each page on a whole line
  for (const [label, words] of [['varied lines', (k) => 20 + ((k * 37) % 70)], ['equal lines', () => 60]]) {
    await setText(page, Array.from({ length: 40 }, (_, k) => mathLine(words(k))).join('\n'));
    await rendered(page);
    const split = await page.$$eval('#pdfExportWrap .cs-line', (ls) => {
      let pieces = 0; let broken = 0;
      for (const l of ls) {
        if (l.dataset.off) pieces++;
        const c = l.cloneNode(true); c.querySelectorAll('.cs-math').forEach((m) => m.remove());
        if (c.textContent.includes('$')) broken++;
      }
      return { pieces, broken, pages: document.querySelectorAll('#pdfExportWrap .a4-sheet').length };
    });
    check(`${label}: long lines are split, but never inside a formula`, (split.pieces > 0 || label === 'equal lines') && split.broken === 0, JSON.stringify(split));
    const outside = await page.$$eval('#pdfExportWrap .a4-sheet-content', (cs) => {
      let n = 0;
      for (const c of cs) {
        const b = c.getBoundingClientRect(); const s = b.width / c.offsetWidth;
        for (const l of c.children) for (const r of l.getClientRects())
          if ((r.left - b.left) / s >= c.clientWidth - 1 || (r.bottom - b.top) / s > c.clientHeight + 1) n++;
      }
      return n;
    });
    check(`${label}: no line is placed outside its page`, outside === 0, `${outside} line pieces outside`);
    // every page but the last must be used to (nearly) the bottom of its last column
    const gaps = await page.$$eval('#pdfExportWrap .a4-sheet-content', (cs) =>
      cs.slice(0, -1).map((c) => {
        const b = c.getBoundingClientRect(); const s = b.width / c.offsetWidth;
        const rs = [...c.lastElementChild.getClientRects()]; const r = rs[rs.length - 1];
        const lastColLeft = c.clientWidth * (1 - 1 / Number(c.style.columnCount)) - 20;
        return (r.left - b.left) / s >= lastColLeft ? Math.round(c.clientHeight - (r.bottom - b.top) / s) : 9999;
      })
    );
    check(`${label}: pages are filled to the bottom (no gaps from formulas)`, gaps.every((g) => g < 25), `unused px at page ends: ${gaps}`);
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
console.log('\n# Box mode');
{
  const { page, errors } = await openApp();
  await page.click('[data-tab="layout"]');
  await page.click('#boxModeToggle');
  await page.click('[data-tab="write"]');
  const ta = '.col-box[data-key="0:0"] .col-box-input';
  await page.$eval(ta, (t) => { t.value = 'one\ntwo'; t.dispatchEvent(new Event('input')); });
  await select(page, ta, 0, 7);
  await page.click('[data-wrap="RED"]');
  check('wrap in a column box', (await value(page, ta)) === '[RED]one[/RED]\n[RED]two[/RED]');
  await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
  check('undo in a column box', (await value(page, ta)) === 'one\ntwo', await value(page, ta));

  const heading = '## ' + Array.from({ length: 3000 }, (_, i) => `w${i}`).join(' ');
  await page.$eval(ta, (t, v) => { t.value = v; t.dispatchEvent(new Event('input')); }, heading);
  await rendered(page);
  check('overflow detected', await page.$eval('.col-box[data-key="0:0"]', (b) => b.classList.contains('has-overflow')));
  await page.click('.col-box[data-key="0:0"] .col-box-move');
  await rendered(page);
  const s = (await saved(page)).boxPages;
  check('moved overflow keeps heading level', s.length === 2 && s[0][0].startsWith('## w0') && s[1][0].startsWith('## w'), s[1]?.[0]?.slice(0, 20));
  check('second page heading styled', await page.$eval('#pdfExportWrap .a4-sheet:nth-child(2) .cs-line', (l) => l.classList.contains('cs-h2')));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
console.log('\n# KaTeX unavailable (offline)');
{
  const { page, errors } = await openApp({ blockKatex: true });
  await setText(page, 'Energy $E = mc^2$');
  await rendered(page);
  const raw = await page.$eval('#pdfExportWrap .cs-math', (m) => m.textContent).catch(() => null);
  check('formula falls back to raw LaTeX', raw === 'E = mc^2', raw);
  check('no JS errors (only blocked requests)', errors.every((e) => /Failed to load resource|ERR_FAILED/.test(e)), errors.join(' | '));
  await page.close();
}

// ---------------------------------------------------------------------------
console.log('\n# Print / PDF');
{
  const { page, errors } = await openApp();
  const long = Array.from({ length: 900 }, (_, i) => `line ${i}: $\\sqrt{${i}}$ [B]bold[/B] text`).join('\n');
  await setText(page, long);
  await rendered(page);
  const pages = await page.$$eval('#pdfExportWrap .a4-sheet', (s) => s.length);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const copies = await page.$$eval('#printRoot .a4-sheet', (s) => s.length);
  check('print copy has every page', pages > 1 && copies === pages, `${copies}/${pages}`);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pdfPages = (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  check('PDF has one A4 page per sheet', pdfPages === pages, `${pdfPages} vs ${pages}`);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  check('print copy cleared after print', (await page.$$('#printRoot .a4-sheet')).length === 0);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await page.close();
}

await browser.close();
server.close();
console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
process.exit(failures ? 1 : 0);
