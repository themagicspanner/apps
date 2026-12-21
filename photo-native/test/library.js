// End-to-end test of the app with a folder of photos: picking the folder in the real folder
// dialog, naming it, an edit reaching disk as the window closes, and the folder opening
// again by itself after a restart. Everything is inside one temp folder.
//
// The folder dialog is the system's own (GTK), so it is driven with xdotool: run under
// xvfb-run, with xdotool installed (apt-get install xdotool).
const { _electron } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const EXE = process.env.PE_EXE; // an unpacked build's photo-editor binary, to test the packaged app
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-'));
const CONF = path.join(ROOT, 'conf'), DIR = path.join(ROOT, 'Holiday 2026');
fs.mkdirSync(CONF);
fs.mkdirSync(DIR);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
const xdo = (...a) => execFileSync('xdotool', a).toString().trim();

async function launch() {
  const app = await _electron.launch({
    executablePath: EXE || require('electron'),
    args: EXE ? ['--no-sandbox'] : [path.join(__dirname, '..'), '--no-sandbox'],
    env: { ...process.env, XDG_CONFIG_HOME: CONF, PHOTO_USER_DATA: path.join(CONF, 'Photo Editor') }
  });
  const w = await app.firstWindow();
  w.errs = [];
  w.on('pageerror', e => w.errs.push(String(e)));
  w.on('console', m => m.type() === 'error' && w.errs.push(m.text()));
  await w.waitForLoadState('load');
  await sleep(1500);
  return { app, w };
}
// Waits for the system folder dialog, types a path into it and presses its Open button
async function pickInDialog(dir) {
  let id = '';
  for (let i = 0; i < 40 && !id; i++) {
    await sleep(250);
    try { id = xdo('search', '--onlyvisible', '--name', 'Select where').split('\n')[0]; } catch {}
  }
  if (!id) throw new Error('No folder dialog');
  await sleep(500);
  xdo('windowfocus', '--sync', id);
  xdo('key', 'ctrl+l');
  await sleep(300);
  xdo('type', '--delay', '15', dir);
  await sleep(600);
  const g = /Position: (\d+),(\d+)[^]*Geometry: (\d+)x(\d+)/.exec(xdo('getwindowgeometry', id));
  const [x, y, wd, ht] = g.slice(1).map(Number);
  xdo('mousemove', String(x + wd - 49), String(y + ht - 24), 'click', '1'); // the Open button
}
const sources = w => w.evaluate(() => library.sources.map(s => s.displayName + ':' + s.perm));
const photos = w => w.evaluate(() => [...document.querySelectorAll('.dir-item:not(.dir-item-folder)')].map(e => e.dataset.filename).filter(Boolean).sort());

(async () => {
  // three small photos, made by the page's own canvas so the test needs nothing else
  {
    const { app, w } = await launch();
    for (const [n, c] of [['a.jpg', '#c33'], ['b.jpg', '#3c3'], ['c.jpg', '#33c']]) {
      const b64 = await w.evaluate(c => { const k = document.createElement('canvas'); k.width = 320; k.height = 240; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 320, 240); return k.toDataURL('image/jpeg').split(',')[1]; }, c);
      fs.writeFileSync(path.join(DIR, n), Buffer.from(b64, 'base64'));
    }
    check('the page loads with no errors', w.errs.length === 0, w.errs);
    check('the fonts come from the app\'s own copies', await w.evaluate(async () => (await Promise.all(['500 16px Orbitron', '700 16px Orbitron', '900 16px Orbitron', '12px "Share Tech Mono"'].map(f => document.fonts.load(f)))).every(l => l.length === 1)));
    await app.close();
  }

  let { app, w } = await launch();
  const told = [];
  await app.evaluate(({ dialog }) => { global.__told = []; dialog.showMessageBoxSync = (_, o) => { global.__told.push(o.message); return 0; }; });

  // The whole home folder is refused with a word of why, and the dialog comes back
  await w.click('#btn-add-source');
  await pickInDialog(os.homedir());
  await sleep(1500);
  told.push(...await app.evaluate(() => global.__told));
  check('the home folder is refused with a message', told.length === 1 && /can’t be used as a whole/.test(told[0]), told);
  await pickInDialog(DIR);
  await sleep(2500);
  check('the folder is added under its own name', JSON.stringify(await sources(w)) === JSON.stringify(['Holiday 2026:granted']), await sources(w));
  check('its name field is open to change it', await w.evaluate(() => document.activeElement && document.activeElement.classList.contains('source-rename-input')));
  await w.keyboard.press('Control+A');
  await w.keyboard.type('Summer');
  await w.keyboard.press('Enter');
  await sleep(500);
  check('and Enter keeps the new name', JSON.stringify(await sources(w)) === JSON.stringify(['Summer:granted']), await sources(w));
  check('the photos are listed', JSON.stringify(await photos(w)) === '["a.jpg","b.jpg","c.jpg"]', await photos(w));

  // An edit made just before closing reaches disk
  await w.locator('.dir-item[data-filename="b.jpg"]').first().click();
  await sleep(1500);
  await w.evaluate(() => { const s = document.getElementById('exposure'); s.value = 37; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(100);
  await w.screenshot({ path: path.join(ROOT, 'edit.png') });

  // Export opens the Save dialog with the page's file name in it
  const OUT = path.join(ROOT, 'out');
  fs.mkdirSync(OUT);
  await w.evaluate(() => exportImage('jpeg'));
  let sid = '';
  for (let i = 0; i < 40 && !sid; i++) {
    await sleep(250);
    try { sid = xdo('search', '--onlyvisible', '--name', 'Export photo').split('\n')[0]; } catch {}
  }
  check('Export opens the Save dialog', !!sid);
  if (sid) {
    await sleep(500);
    xdo('windowfocus', '--sync', sid);
    xdo('key', 'ctrl+a');
    xdo('type', '--delay', '15', path.join(OUT, 'b_edit.jpg'));
    await sleep(300);
    const g = /Position: (\d+),(\d+)[^]*Geometry: (\d+)x(\d+)/.exec(xdo('getwindowgeometry', sid)).slice(1).map(Number);
    xdo('mousemove', String(g[0] + g[2] - 49), String(g[1] + g[3] - 24), 'click', '1'); // the Save button
    await sleep(1500);
  }
  const out = path.join(OUT, 'b_edit.jpg');
  check('and the exported photo is saved where chosen', fs.existsSync(out) && fs.readFileSync(out).subarray(0, 2).toString('hex') === 'ffd8');
  const errs = w.errs.slice();
  await app.close();
  const sidecar = path.join(DIR, '.photo_editor_edits.json');
  const edits = fs.existsSync(sidecar) ? fs.readFileSync(sidecar, 'utf8') : '';
  check('the edit made just before closing is in the folder\'s edits file', /"exposure":\s*37\b/.test(edits), edits.slice(0, 300));
  check('no errors while editing', errs.length === 0, errs);

  // After a restart the folder opens by itself, with no reopen button to press
  ({ app, w } = await launch());
  await sleep(1000);
  check('after a restart the folder is still allowed', JSON.stringify(await sources(w)) === JSON.stringify(['Summer:granted']), await sources(w));
  check('and its photos show straight away', JSON.stringify(await photos(w)) === '["a.jpg","b.jpg","c.jpg"]', await photos(w));
  check('the update check (for the web page) is not shown', await w.evaluate(() => !document.querySelector('.wtu-update')));
  await w.screenshot({ path: path.join(ROOT, 'restart.png') });

  // A star list exports as JPEGs, edits included, into a folder picked in the folder dialog
  const BULK = path.join(ROOT, 'starred');
  fs.mkdirSync(BULK);
  await w.evaluate(() => { const id = library.activeSourceId; toggleStar(id, [], 'a.jpg'); toggleStar(id, [], 'b.jpg'); });
  await w.locator('.star-row').first().click();
  await sleep(500);
  await w.locator('#btn-export-stars').click();
  await pickInDialog(BULK);
  for (let i = 0; i < 80 && !(await w.evaluate(() => /EXPORTED \d+ OF/.test(document.getElementById("dir-status").textContent))); i++) await sleep(250);
  const made = fs.readdirSync(BULK).sort();
  check('the star list is exported to the chosen folder', JSON.stringify(made) === '["a_edit.jpg","b_edit.jpg"]' && made.every(f => fs.readFileSync(path.join(BULK, f)).subarray(0, 2).toString('hex') === 'ffd8'), [made, await w.evaluate(() => document.getElementById('dir-status').textContent)]);
  check('and the edited photo is exported with its edit', made.length === 2 && fs.statSync(path.join(BULK, 'b_edit.jpg')).size !== fs.statSync(path.join(BULK, 'a_edit.jpg')).size && await w.evaluate(async () => {
    const dir = await starDirHandle(currentStarList()[1]);
    const snap = activeSnapFor((await starFolderEdits(dir))['b.jpg']);
    return !!snap && snap.adj.exposure === 37;
  }));
  await w.screenshot({ path: path.join(ROOT, 'starred.png') });
  check('no errors after the restart', w.errs.length === 0, w.errs);
  await app.close();

  console.log(fails ? `${fails} failed (screenshots in ${ROOT})` : 'all passed');
  if (!fails) fs.rmSync(ROOT, { recursive: true, force: true });
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
