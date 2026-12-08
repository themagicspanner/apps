// Several windows of the one app
const { _electron: electron } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpm-'));
const CFG = path.join(ROOT, 'cfg'), JOB = path.join(ROOT, 'Job 4');
fs.mkdirSync(JOB);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.CP_EXE || require(path.join(APP, 'node_modules/electron'));
const ARGS = process.env.CP_EXE ? ['--no-sandbox'] : [APP, '--no-sandbox'];
const ENV = { ...process.env, XDG_CONFIG_HOME: CFG, CANVAS_USER_DATA: path.join(CFG, 'Canvas') };
const textOf = (w, file) => w.evaluate(f => FHSidebar.list().docs.find(d => d.file === f)?.data.text ?? null, file);
const files = w => w.evaluate(() => FHSidebar.list().docs.filter(d => d.file).map(d => d.file).sort());
(async () => {
  const app = await electron.launch({ executablePath: EXE, args: ARGS, env: ENV });
  const w1 = await app.firstWindow();
  const errors = [];
  w1.on('pageerror', e => errors.push('w1 ' + e.message));
  await w1.waitForLoadState('load');
  await wait(1500);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await w1.click('[data-act="openFolder"]');
  await wait(1000);
  await w1.click('.cv-pane button:has-text("New calc")');
  await w1.fill('dialog[open] input', 'A');
  await w1.keyboard.press('Enter');
  await w1.waitForSelector('body:not(.canvas-mode)');
  await w1.keyboard.type('a = 1 m');
  await wait(2200);

  // starting the app again opens a second window of the same app
  const next = app.waitForEvent('window');
  const second = spawn(EXE, ARGS, { env: ENV, stdio: 'ignore' });
  const exited = new Promise(r => second.on('exit', r));
  const w2 = await next;
  w2.on('pageerror', e => errors.push('w2 ' + e.message));
  await w2.waitForLoadState('load');
  await wait(2000);
  await Promise.race([exited, wait(5000)]);
  ok(second.exitCode !== null, 'starting the app again hands over to the one running');
  ok(app.windows().length === 2, 'and that opens a second window');
  ok(JSON.stringify(await files(w2)) === '["A.calc.html"]', 'the second window has the folder and its calc');
  ok((await textOf(w2, 'A.calc.html')).includes('a = 1 m'), 'with the text typed in the first');

  // typing in one shows in the other
  await w1.keyboard.type('\nb = 2 m');
  await wait(3000);
  ok((await textOf(w2, 'A.calc.html')).includes('b = 2 m'), 'a change saved in one window reaches the other');

  // the same calc opened in the second window is a read-only copy
  await w2.evaluate(() => { const d = FHSidebar.list().docs.find(x => x.file === 'A.calc.html'); FHSidebar.showProject(d.projectId); });
  await wait(600);
  await w2.click('.cv-pane button:has-text("Fit")');
  await wait(500);
  await w2.locator('.wtc-card .wtc-open').first().click();
  await w2.waitForSelector('body:not(.canvas-mode)');
  await wait(800);
  ok(await w2.locator('#roBar').isVisible(), 'a calc being edited in one window opens read-only in the other');
  await w1.keyboard.type('\nc = 3 m');
  await wait(3000);
  ok((await w2.locator('textarea').first().inputValue()).includes('c = 3 m'), 'and the read-only copy follows the typing');
  await w2.keyboard.press('Escape');
  await w2.waitForSelector('body.canvas-mode');

  // a new file made in the second window appears in the first
  await w2.click('.cv-pane button:has-text("New document")');
  await w2.fill('dialog[open] input', 'Note');
  await w2.keyboard.press('Enter');
  await w2.waitForSelector('body.md-mode:not(.canvas-mode)');
  const g2 = w2.frameLocator('#mdPane iframe');
  await g2.locator('#editor').click();
  await wait(1200);
  await w2.keyboard.press('Control+End');
  await w2.keyboard.type('From window two.');
  await wait(3500);
  ok(JSON.stringify(await files(w1)) === '["A.calc.html","Note.md.html"]', 'a file made in one window appears in the other: ' + JSON.stringify(await files(w1)));
  ok(((await textOf(w1, 'Note.md.html')) || '').includes('From window two.'), 'with its text');

  // the document opened in the first window while the second edits it: read-only there
  await w1.keyboard.press('Escape');
  await w1.waitForSelector('body.canvas-mode');
  await wait(800);
  await w1.click('.cv-pane button:has-text("Fit")');
  await wait(500);
  await w1.locator('.wtc-card:has(.cv-mdcard) .wtc-open').click();
  await w1.waitForSelector('body.md-mode:not(.canvas-mode)');
  const g1 = w1.frameLocator('#mdPane iframe');
  await wait(1500);
  ok(await w1.locator('#roBar').isVisible() && await g1.locator('#editor').evaluate(e => e.readOnly), 'a document being edited in one window is read-only in the other');
  await w1.click('#btnTakeOver');
  await wait(2000);
  ok(!(await g1.locator('#editor').evaluate(e => e.readOnly)) && !(await w1.locator('#roBar').isVisible()), 'Edit here instead makes it editable here');
  ok(await g2.locator('#editor').evaluate(e => e.readOnly), 'and read-only in the window it was taken from');
  await g1.locator('#editor').click();
  await w1.keyboard.press('Control+End');
  await w1.keyboard.type(' And from one.');
  await wait(3500);
  const raw = fs.readFileSync(path.join(JOB, 'Note.md.html'), 'utf8');
  ok(raw.includes('From window two.') && raw.includes('And from one.'), 'the file holds both windows\' typing');
  ok((await g2.locator('#editor').inputValue()).includes('And from one.'), 'and the read-only copy shows it');

  // New window from the page
  const third = app.waitForEvent('window');
  await w1.evaluate(() => calcpadNative.newWindow());
  const w3 = await third;
  await w3.waitForLoadState('load');
  ok(app.windows().length === 3, 'New window opens another');
  await w3.close();
  await w2.close();
  await wait(500);
  ok(app.windows().length === 1, 'closing the others leaves the first running');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
