// Pictures and PDFs dropped on the canvas are added to the folder, where they were dropped
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpd-'));
const JOB = path.join(ROOT, 'Job 9'), ELSE = path.join(ROOT, 'Downloads');
fs.mkdirSync(JOB);
fs.mkdirSync(ELSE);
const SVG = c => `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="${c}"/></svg>`;
const PDF = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] >>\nendobj\ntrailer\n<< /Size 4 /Root 1 0 R >>\n%%EOF\n';
fs.writeFileSync(path.join(JOB, 'here.svg'), SVG('#cde'));
fs.writeFileSync(path.join(ELSE, 'photo.svg'), SVG('#fc9'));
fs.writeFileSync(path.join(ELSE, 'here.svg'), SVG('#9c9'));
fs.writeFileSync(path.join(ELSE, 'Report.pdf'), PDF);
fs.writeFileSync(path.join(ELSE, 'notes.docx'), 'not for the canvas');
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
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(1500);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1500);
  // files from disk, as the file manager hands them over: through a file input, then a drop
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = 'tDrop'; i.style.display = 'none'; document.body.append(i); });
  async function drop(files, x, y, made) {
    await page.setInputFiles('#tDrop', files);
    await page.evaluate(({ x, y, made }) => {
      const dt = new DataTransfer();
      for (const f of document.querySelector('#tDrop').files) dt.items.add(f);
      for (const m of made || []) dt.items.add(new File([m.text], m.name, { type: m.type }));
      const at = document.elementFromPoint(x, y);
      for (const type of ['dragenter', 'dragover', 'drop']) at.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    }, { x, y, made });
    await wait(1800);
  }
  const names = () => page.locator('#cvPane .wtc-card .wtc-name').allTextContents();
  const card = name => page.locator('#cvPane .wtc-card', { has: page.locator('.wtc-name', { hasText: name }) });
  const pane = await page.locator('#cvPane').boundingBox();
  const X = Math.round(pane.x + pane.width * 0.7), Y = Math.round(pane.y + pane.height * 0.7);
  await drop([path.join(ELSE, 'photo.svg')], X, Y);
  ok(fs.existsSync(path.join(JOB, 'photo.svg')) && fs.existsSync(path.join(ELSE, 'photo.svg')), 'a picture dropped on the canvas is copied into the folder, and stays where it came from');
  ok((await names()).includes('photo.svg'), 'it shows as a card: ' + (await names()).join(', '));
  let b = await card('photo.svg').boundingBox();
  ok(Math.abs(b.x - X) < 40 && Math.abs(b.y - Y) < 40, `the card is where it was dropped: ${Math.round(b.x)},${Math.round(b.y)} for ${X},${Y}`);
  ok(/Added photo\.svg/.test(await page.locator('body').innerText()), 'the app says what it added');
  // a PDF, a file with a name that is taken, and one the canvas has no use for
  await drop([path.join(ELSE, 'Report.pdf'), path.join(ELSE, 'here.svg'), path.join(ELSE, 'notes.docx')], pane.x + 200, pane.y + pane.height - 120);
  const dir = fs.readdirSync(JOB).filter(n => !n.startsWith('.')).sort();
  ok(dir.join('|') === 'Report.pdf|here (2).svg|here.svg|photo.svg', 'a PDF is added too, a taken name gets a number, other files are left out: ' + dir.join(', '));
  ok(fs.readFileSync(path.join(JOB, 'here.svg'), 'utf8').includes('#cde') && fs.readFileSync(path.join(JOB, 'here (2).svg'), 'utf8').includes('#9c9'), 'the file that was there is not written over');
  ok(await page.locator('#cvPane .wtc-card.cv-pdf').count() === 1, 'the PDF has its card');
  // something that is not a file on disk (dragged out of a web page)
  await drop([], pane.x + 300, pane.y + 200, [{ name: 'from web.svg', type: 'image/svg+xml', text: SVG('#c9c') }]);
  ok(fs.existsSync(path.join(JOB, 'from web.svg')) && fs.readFileSync(path.join(JOB, 'from web.svg'), 'utf8').includes('#c9c'), 'a picture that is not a file on disk is written into the folder');
  // a file of this folder dropped on its own canvas is not copied again
  await drop([path.join(JOB, 'photo.svg')], pane.x + 300, pane.y + 200);
  ok(!fs.existsSync(path.join(JOB, 'photo (2).svg')), 'a file dragged from the folder itself is not doubled');
  await wait(1200);
  const m = JSON.parse(fs.readFileSync(path.join(JOB, '.calcpad.json'), 'utf8'));
  ok(m.images && m.images['photo.svg'] && m.images['photo.svg'].canvas, 'where it was dropped is kept in the layout file: ' + JSON.stringify(m.images));
  // dropped on top of a card: the cards that are there stay put, and nothing overlaps
  const boxes = async () => Object.fromEntries(await page.locator('#cvPane .wtc-card').evaluateAll(cs => cs.map(c => { const r = c.getBoundingClientRect(); return [c.querySelector('.wtc-name').textContent, [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]]; })));
  const before = await boxes();
  for (const n of ['one', 'two', 'three']) fs.writeFileSync(path.join(ELSE, n + '.svg'), SVG('#ccf'));
  b = await card('photo.svg').boundingBox();
  await drop(['one', 'two', 'three'].map(n => path.join(ELSE, n + '.svg')), b.x + 30, b.y + 30);
  await wait(1500);
  const after = await boxes();
  ok(Object.keys(before).every(n => Math.abs(after[n][0] - before[n][0]) < 2 && Math.abs(after[n][1] - before[n][1]) < 2), 'files dropped on top of a card do not push any card that was there');
  const all = Object.entries(after), hits = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const [p, q] = [all[i][1], all[j][1]]; if (p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]) hits.push(all[i][0] + ' & ' + all[j][0]); }
  ok(['one.svg', 'two.svg', 'three.svg'].every(n => after[n]) && hits.length === 0, 'each lands in a space of its own, on no other card: ' + (hits.join(', ') || 'none overlap'));
  const near = ['one.svg', 'two.svg', 'three.svg'].map(n => Math.round(Math.hypot(after[n][0] - b.x, after[n][1] - b.y)));
  ok(Math.max(...near) < 900, 'and close to where they were dropped: ' + near.join(', ') + ' px away');
  // in the editor a dropped picture still goes into the calc, not the folder
  await page.click('.cv-pane button:has-text("New calc")');
  await page.fill('dialog[open] input', 'Slab');
  await page.keyboard.press('Enter');
  await page.waitForSelector('body:not(.canvas-mode)');
  await wait(800);
  fs.writeFileSync(path.join(ELSE, 'detail.svg'), SVG('#999'));
  await drop([path.join(ELSE, 'detail.svg')], 600, 400);
  ok(!fs.existsSync(path.join(JOB, 'detail.svg')), 'a picture dropped on an open calc is not added to the folder');
  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await app.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
