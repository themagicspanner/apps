// The app is called Canvas, and what it kept as Calc pad comes along
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpr-'));
const CFG = path.join(ROOT, 'cfg'), JOB = path.join(ROOT, 'Job 3');
fs.mkdirSync(JOB);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const launch = async () => {
  const app = await electron.launch({
    ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
    env: { ...process.env, XDG_CONFIG_HOME: CFG, CANVAS_USER_DATA: path.join(CFG, 'Canvas') }
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await wait(1500);
  return { app, page };
};
(async () => {
  let { app, page } = await launch();
  ok(await app.evaluate(({ app }) => app.getName()) === 'Canvas', 'the app is called Canvas');
  ok(path.basename(await app.evaluate(({ app }) => app.getPath('userData'))) === 'Canvas', 'and keeps its things under that name');
  ok((await page.locator('.brand').innerText()).startsWith('Canvas'), 'the title bar says Canvas: ' + await page.locator('.brand').innerText());
  ok(/Canvas$/.test(await page.title()), 'so does the window title: ' + await page.title());
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1000);
  await page.click('.cv-pane button:has-text("New calc")');
  await page.fill('dialog[open] input', 'Beam');
  await page.keyboard.press('Enter');
  await wait(2500);
  await app.close();
  await wait(500);
  // as it would be found by someone who had the app when it was Calc pad
  fs.renameSync(path.join(CFG, 'Canvas'), path.join(CFG, 'Calc pad'));
  ({ app, page } = await launch());
  await wait(1500);
  ok(fs.existsSync(path.join(CFG, 'Canvas', 'folders.json')) && !fs.existsSync(path.join(CFG, 'Calc pad')), 'what Calc pad kept is moved to Canvas');
  const rows = await page.evaluate(() => [...document.querySelectorAll('#sideList .it-name')].map(e => e.textContent));
  ok(rows.includes('Job 3'), 'the folder opened before is still a project: ' + JSON.stringify(rows));
  ok(await page.evaluate(() => FHSidebar.list().docs.some(d => d.file === 'Beam.calc.html')), 'and its calc is read');
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
