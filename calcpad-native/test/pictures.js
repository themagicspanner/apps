// Pictures in a folder show as cards on its canvas
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpp-'));
const JOB = path.join(ROOT, 'Job 9 & co');
fs.mkdirSync(path.join(JOB, 'Site photos'), { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#cde"/><circle cx="150" cy="100" r="60" fill="#36c"/></svg>';
fs.writeFileSync(path.join(JOB, 'sketch #1.svg'), SVG);
fs.writeFileSync(path.join(JOB, 'dot.PNG'), PNG);
fs.writeFileSync(path.join(JOB, '.hidden.png'), PNG);
fs.writeFileSync(path.join(JOB, 'notes.txt'), 'not a picture');
fs.writeFileSync(path.join(JOB, 'Site photos', 'pier.png'), PNG);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const launch = () => electron.launch({
  ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
  env: { ...process.env, CANVAS_SUBFOLDERS: '1', XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(path.join(ROOT, 'cfg'), 'Canvas') }
});
(async () => {
  let app = await launch();
  let page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(1500);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1500);
  const names = () => page.evaluate(() => [...document.querySelectorAll('#cvPane .wtc-card.cv-pic .wtc-name')].map(e => e.textContent).sort());
  ok(JSON.stringify(await names()) === '["dot.PNG","pier.png","sketch #1.svg"]', 'the pictures in the folder and in the folders inside it are cards (hidden and other files are not): ' + JSON.stringify(await names()));
  const drawn = () => page.evaluate(() => [...document.querySelectorAll('#cvPane .cv-pic-body img')].map(im => im.complete && im.naturalWidth > 0));
  await wait(800);
  ok((await drawn()).length === 3 && (await drawn()).every(Boolean), 'and each one is drawn');
  ok(await page.evaluate(() => document.querySelector('#cvPane .wtc-card.cv-pic .wtc-open').textContent === 'Open'), 'a picture card has Open, not Edit');
  await page.click('.cv-pane button:has-text("Fit")');
  await wait(600);
  await page.screenshot({ path: path.join(ROOT, 'pictures.png') });
  // opening goes to the system, not the editor
  await app.evaluate(({ shell }) => { global.__opened = []; shell.openPath = async p => { global.__opened.push(p); return ''; }; });
  await page.locator('.wtc-card.cv-pic', { has: page.locator('.wtc-name', { hasText: 'dot.PNG' }) }).locator('.wtc-open').click();
  await wait(500);
  ok(JSON.stringify(await app.evaluate(() => global.__opened)) === JSON.stringify([path.join(JOB, 'dot.PNG')]), 'Open hands the picture to its usual app');
  ok(await page.evaluate(() => document.body.classList.contains('canvas-mode')), 'and the canvas stays');
  // moving a card is remembered in the layout file
  await page.evaluate(() => { const id = document.querySelector('#cvPane .wtc-card.cv-pic').dataset.id; FHSidebar.placePicture(id, { x: 1234, y: 567 }); });
  await wait(1200);
  const meta = JSON.parse(fs.readFileSync(path.join(JOB, '.calcpad.json'), 'utf8'));
  ok(meta.images && Object.values(meta.images).some(v => v.canvas.x === 1234 && v.canvas.y === 567), 'where a picture card sits goes in the layout file');
  // a picture added outside appears; one removed goes
  fs.writeFileSync(path.join(JOB, 'new.jpg'), PNG);
  fs.unlinkSync(path.join(JOB, 'sketch #1.svg'));
  await wait(2500);
  ok(JSON.stringify(await names()) === '["dot.PNG","new.jpg","pier.png"]', 'pictures added and removed outside the app follow: ' + JSON.stringify(await names()));
  // the folder inside has its own
  ok(await page.evaluate(() => { const c = [...document.querySelectorAll('#cvPane .wtc-card.cv-pic')].find(x => x.querySelector('.wtc-name').textContent === 'pier.png'), f = document.querySelector('#cvPane .cv-frame'); return !!c && !!f && c.offsetLeft > f.offsetLeft && c.offsetTop > f.offsetTop && c.offsetLeft + c.offsetWidth < f.offsetLeft + f.offsetWidth; }), 'a folder inside shows its own pictures in its frame');
  // delete
  page.once('dialog', d => d.accept());
  await app.evaluate(({ shell }) => { global.__binned = []; shell.trashItem = async p => { global.__binned.push(p); }; });
  const pid = await page.evaluate(() => [...document.querySelectorAll('#cvPane .wtc-card.cv-pic')].find(x => x.querySelector('.wtc-name').textContent === 'pier.png').dataset.id);
  page.evaluate(id => FHSidebar.pictureAct(id, 'trash'), pid);
  await wait(600);
  await page.locator('dialog[open] button', { hasText: 'Delete' }).click();
  await wait(1200);
  ok(JSON.stringify(await app.evaluate(() => global.__binned)) === JSON.stringify([path.join(JOB, 'Site photos', 'pier.png')]) && !(await names()).includes('pier.png'), 'Delete moves the picture to the wastebasket and its card goes');
  // restart: the place is kept
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(3000);
  const places = await page.evaluate(() => FHSidebar.list().projects.filter(p => p.folder && !p.root).flatMap(p => FHSidebar.pictures(p.id)).map(x => x.canvas));
  ok(places.some(c => c && c.x === 1234 && c.y === 567), 'after a restart the card is where it was put');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
