// PDFs in a folder: a card with the first page, sheets behind it for more pages, and a viewer
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpv-'));
const JOB = path.join(ROOT, 'Job 9');
fs.mkdirSync(JOB);
// a small PDF of n pages, each saying which page it is
function pdf(n, w = 595, h = 842) {
  const objs = [];
  const kids = Array.from({ length: n }, (_, i) => `${4 + i * 2} 0 R`).join(' ');
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  for (let i = 0; i < n; i++) {
    const text = `BT /F1 48 Tf 72 ${h - 140} Td (Page ${i + 1} of ${n}) Tj ET\n0.2 0.4 0.8 rg 72 ${h - 400} 300 180 re f`;
    objs[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`;
    objs[5 + i * 2] = `<< /Length ${text.length} >>\nstream\n${text}\nendstream`;
  }
  let out = '%PDF-1.4\n';
  const at = [];
  for (let i = 1; i < objs.length; i++) { at[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + at.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
fs.writeFileSync(path.join(JOB, 'one.pdf'), pdf(1));
fs.writeFileSync(path.join(JOB, 'two.pdf'), pdf(2));
fs.writeFileSync(path.join(JOB, 'Drawings set.PDF'), pdf(7, 1191, 842));
fs.writeFileSync(path.join(JOB, 'broken.pdf'), 'this is not a pdf');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const app = await electron.launch({
    ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
    env: { ...process.env, XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(ROOT, 'cfg', 'Canvas') }
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message)); if (process.env.DBG) { page.on('console', m => console.log('CON', m.text().slice(0, 300))); page.on('requestfailed', r => console.log('REQFAIL', r.url().slice(0, 120), r.failure()?.errorText)); }
  await page.waitForLoadState('load');
  await wait(1500);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1500);
  await page.click('.cv-pane button:has-text("Fit")');
  await page.waitForFunction(() => document.querySelectorAll('#cvPane .cv-pdf-body img').length === 3 && [...document.querySelectorAll('#cvPane .cv-pdf-body img')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 20000 }).catch(() => {});
  await wait(800);
  const card = name => page.locator('#cvPane .wtc-card.cv-pdf', { has: page.locator('.wtc-name', { hasText: name }) });
  const info = name => card(name).evaluate(c => ({ sub: c.querySelector('.wtc-sub').textContent, cls: (c.querySelector('.cv-pdf-body') || {}).className || '', img: (i => (i ? [i.naturalWidth, i.naturalHeight] : null))(c.querySelector('.cv-pdf-body img')), btn: c.querySelector('.wtc-open').textContent, text: c.querySelector('.wtc-body').textContent }));
  ok(await page.locator('#cvPane .wtc-card.cv-pdf').count() === 4, 'each PDF in the folder is a card');
  let a = await info('one.pdf');
  ok(a.img && a.img[0] > 300 && a.img[1] > a.img[0] && a.sub === 'PDF · 1 page' && a.cls === 'cv-pdf-body', 'a one-page PDF shows its page, and no sheets behind: ' + JSON.stringify(a));
  a = await info('two.pdf');
  ok(a.img && a.sub === 'PDF · 2 pages' && a.cls.includes('cv-leaves1'), 'two pages: one sheet shows behind the first: ' + JSON.stringify(a));
  a = await info('Drawings set.PDF');
  ok(a.img && a.img[0] > a.img[1] && a.sub === 'PDF · 7 pages' && a.cls.includes('cv-leaves2'), 'more pages: two sheets behind, and a wide page is drawn wide: ' + JSON.stringify(a));
  ok(await card('Drawings set.PDF').locator('.cv-pdf-body img').evaluate(i => getComputedStyle(i).boxShadow.split('rgb').length > 4), 'the sheets behind are drawn');
  a = await info('broken.pdf');
  ok(!a.img && /couldn.t be shown/.test(a.text), 'a file that is not really a PDF says so: ' + JSON.stringify(a.text));
  ok(a.btn === 'View', 'a PDF card has View');
  // the first page really was drawn: it is not a blank sheet
  ok(await card('one.pdf').locator('.cv-pdf-body img').evaluate(async i => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 200 || d[k + 1] < 200 || d[k + 2] < 200) ink++; return ink > 2000; }), 'the first page is drawn with what is on it');
  await page.screenshot({ path: path.join(ROOT, 'pdf-cards.png') });

  // the viewer
  await card('Drawings set.PDF').locator('.wtc-open').evaluate(b => b.click());
  await wait(2500);
  ok(await page.evaluate(() => { const v = document.querySelector('#cvPane .cv-pdfview'); return !!v && v.querySelector('b').textContent === 'Drawings set.PDF' && /Drawings%20set\.PDF/.test(v.querySelector('iframe').src); }), 'View shows the PDF in the app, over the canvas');
  const frames = page.frames().map(f => f.url());
  ok(frames.some(u => /Drawings%20set\.PDF/.test(u)), 'the PDF is loaded in the viewer: ' + JSON.stringify(frames.slice(1)));
  await page.screenshot({ path: path.join(ROOT, 'pdf-view.png') });
  await app.evaluate(({ shell }) => { global.__opened = []; shell.openPath = async p => { global.__opened.push(p); return ''; }; });
  await page.click('.cv-pdfview [data-a="out"]');
  await wait(500);
  ok(JSON.stringify(await app.evaluate(() => global.__opened)) === JSON.stringify([path.join(JOB, 'Drawings set.PDF')]), 'Open in usual app hands the PDF to the system');
  await page.click('.cv-pdfview [data-a="back"]');
  await wait(300);
  ok(await page.evaluate(() => !document.querySelector('.cv-pdfview') && document.body.classList.contains('canvas-mode')), 'the way back returns to the canvas');
  await card('two.pdf').locator('.wtc-hdr').dblclick();
  await wait(1200);
  ok(await page.evaluate(() => !!document.querySelector('.cv-pdfview')), 'a double-click opens the viewer too');
  await page.keyboard.press('Escape');
  await wait(300);
  ok(await page.evaluate(() => !document.querySelector('.cv-pdfview')), 'and Esc closes it');
  // the files are untouched, and one added outside appears
  ok(fs.readFileSync(path.join(JOB, 'two.pdf')).equals(pdf(2)), 'the app does not change a PDF');
  fs.writeFileSync(path.join(JOB, 'late.pdf'), pdf(3));
  await wait(3500);
  a = await info('late.pdf').catch(() => null);
  ok(a && a.sub === 'PDF · 3 pages', 'a PDF added outside the app appears, with its pages counted: ' + JSON.stringify(a));
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
