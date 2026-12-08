// As the app is built: only what is directly in an opened folder shows. Folders inside it are
// left out for the time being (the tests that set CANVAS_SUBFOLDERS cover that work).
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpl-'));
const JOB = path.join(ROOT, 'Job 8'), SUB = path.join(JOB, 'Calcs');
const sheet = t => `<!doctype html><html><body><script type="application/json" id="calcpad-source">${JSON.stringify(t)}</script></body></html>`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
fs.mkdirSync(SUB, { recursive: true });
fs.writeFileSync(path.join(JOB, 'A.calc.html'), sheet('@title A\n\na = 1 m\n'));
fs.writeFileSync(path.join(JOB, 'top.png'), PNG);
fs.writeFileSync(path.join(SUB, 'B.calc.html'), sheet('@title B\n\nb = 2 m\n'));
fs.writeFileSync(path.join(SUB, 'inner.png'), PNG);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const env = { ...process.env, XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(ROOT, 'cfg', 'Canvas') };
  delete env.CANVAS_SUBFOLDERS;
  const app = await electron.launch({
    ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
    env
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(1500);
  let pick = JOB;
  await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [global.__pick] }); });
  const open = async dir => { await app.evaluate((_, d) => { global.__pick = d; }, dir); await page.click('[data-act="openFolder"]'); await wait(1500); };
  const cards = () => page.evaluate(() => [...document.querySelectorAll('#cvPane .wtc-card .wtc-name')].map(e => e.textContent).sort());
  await open(JOB);
  ok(JSON.stringify(await cards()) === '["A","top.png"]', 'an opened folder shows only what is directly in it: ' + JSON.stringify(await cards()));
  ok(await page.evaluate(() => FHSidebar.list().projects.length === 1 && !document.querySelector('#cvPane .cv-frame') && !document.querySelector('#cvPane .wtc-card.cv-folder')), 'a folder inside it is not shown, as a card or a frame');
  ok(await page.evaluate(() => [...document.querySelectorAll('#cvPane .wtc-bar button')].filter(b => b.textContent === 'New folder').every(b => b.hidden)), 'and there is no New folder button');
  ok((await page.textContent('#sideList')).includes('1 calc'), 'the list counts the calcs directly in the folder');
  // a file added in the folder appears; one added in the folder inside does not
  fs.writeFileSync(path.join(JOB, 'C.calc.html'), sheet('@title C\n'));
  fs.writeFileSync(path.join(SUB, 'D.calc.html'), sheet('@title D\n'));
  await wait(2000);
  ok(JSON.stringify(await cards()) === '["A","C","top.png"]', 'files added outside the app in the folder appear, those in a folder inside it do not: ' + JSON.stringify(await cards()));
  ok(fs.existsSync(path.join(SUB, 'B.calc.html')) && fs.existsSync(path.join(SUB, 'inner.png')), 'what is in the folder inside is left alone');
  // the folder inside can be opened as a folder in its own right
  await open(SUB);
  ok(JSON.stringify(await cards()) === '["B","D","inner.png"]' && (await page.textContent('#sideList')).includes('Calcs'), 'a folder inside can be opened as a folder of its own: ' + JSON.stringify(await cards()));
  // and a calc can be moved between the two
  await page.evaluate(() => { const d = FHSidebar.list().docs.find(x => x.name === 'B'), to = FHSidebar.list().projects.find(p => p.name === 'Job 8'); return FHSidebar.moveDocTo(d.id, to.id); });
  await wait(2000);
  ok(fs.existsSync(path.join(JOB, 'B.calc.html')) && !fs.existsSync(path.join(SUB, 'B.calc.html')), 'a calc moves between two opened folders as a file');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
