// End-to-end test of sub folders on the canvas and in the breadcrumb. Everything is inside one temp folder.
const { _electron } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const EXE = process.env.CP_EXE;
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpc-'));
const CONF = path.join(ROOT, 'conf'), DIR = path.join(ROOT, 'Job 5');
const sheet = t => `<!doctype html><html><body><script type="application/json" id="calcpad-source">${JSON.stringify(t)}</script></body></html>`;
for (const d of ['Calcs/Deck', 'Drawings']) fs.mkdirSync(path.join(DIR, d), { recursive: true });
fs.mkdirSync(CONF);
fs.writeFileSync(path.join(DIR, 'A.calc.html'), sheet('@title A\n\na = 1 m\n'));
fs.writeFileSync(path.join(DIR, 'Calcs/B.calc.html'), sheet('@title B\n\nb = 2 m\n'));
fs.writeFileSync(path.join(DIR, 'Calcs/Deck/Slab.calc.html'), sheet('@title Slab\n\ns = 3 m\n'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
async function launch() {
  const app = await _electron.launch({ executablePath: EXE || require('electron'), args: EXE ? ['--no-sandbox'] : [path.join(__dirname, '..'), '--no-sandbox'], env: { ...process.env, XDG_CONFIG_HOME: CONF, CANVAS_USER_DATA: path.join(CONF, 'Canvas') } });
  const w = await app.firstWindow();
  w.errs = [];
  w.on('pageerror', e => w.errs.push(String(e)));
  w.on('console', m => m.type() === 'error' && w.errs.push(m.text()));
  await w.waitForLoadState('load');
  await sleep(1500);
  return { app, w };
}
const cards = w => w.evaluate(() => [...document.querySelectorAll('#cvPane .wtc-card')].map(c => (c.classList.contains('cv-folder') ? 'folder:' : 'calc:') + c.querySelector('.wtc-name').textContent + ' [' + (c.querySelector('.wtc-sub')?.textContent || '') + '] ' + (c.querySelector('.wtc-open')?.textContent || '')));
const crumb = w => w.evaluate(() => { const c = document.getElementById('crumb'); return getComputedStyle(c).display === 'none' || c.hidden ? null : [...c.querySelectorAll('button, .crumb-calc')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.textContent); });
const shown = w => w.evaluate(() => FHSidebar.list().projects.find(p => p.id === FHSidebar.activeProjectId())?.name);
const cardOf = (w, name) => w.locator('#cvPane .wtc-card', { has: w.locator('.wtc-name', { hasText: new RegExp('^' + name + '$') }) });
(async () => {
  let { app, w } = await launch();
  await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }); }, DIR);
  await w.click('[data-act="openFolder"]');
  await sleep(1000);
  let c = await cards(w);
  check('the picked folder\'s canvas shows its sub folders as cards', c.includes('folder:Calcs [1 calc, 1 folder] Open') && c.includes('folder:Drawings [0 calcs] Open') && c.some(x => x.startsWith('calc:A ')), c);
  check('no breadcrumb on the picked folder\'s own canvas', (await crumb(w)) === null, await crumb(w));
  await sleep(600);
  check('a folder card lists what is inside', (await cardOf(w, 'Calcs').locator('.cv-folder-body').innerText()).replace(/\s+/g, ' ').trim() === 'Deck B', await cardOf(w, 'Calcs').locator('.wtc-body').innerText());
  await w.screenshot({ path: path.join(ROOT, 'canvas-root.png') });

  // open a folder from its card
  await cardOf(w, 'Calcs').locator('.wtc-open').click();
  await sleep(600);
  check('Open goes to the folder\'s canvas', (await shown(w)) === 'Calcs', await shown(w));
  c = await cards(w);
  check('which shows its own folder and calc', c.length === 2 && c.includes('folder:Deck [1 calc] Open') && c.some(x => x.startsWith('calc:B ')), c);
  check('breadcrumb on the canvas: the folder above, then this one', JSON.stringify(await crumb(w)) === '["Job 5","Calcs"]', await crumb(w));
  check('the list shows only the picked folder, still marked', await w.evaluate(() => document.querySelector('#sideList .it.active .it-name').textContent === 'Job 5' && document.querySelectorAll('#sideList .it').length === 2));

  // double-click a folder card
  await cardOf(w, 'Deck').locator('.wtc-hdr').dblclick();
  await sleep(600);
  check('double-click opens a folder card', (await shown(w)) === 'Deck' && JSON.stringify(await crumb(w)) === '["Job 5","Calcs","Deck"]', [await shown(w), await crumb(w)]);
  await w.screenshot({ path: path.join(ROOT, 'canvas-deep.png') });

  // a calc deep down: the whole path, then the calc
  await cardOf(w, 'Slab').locator('.wtc-open').click();
  await sleep(1200);
  check('breadcrumb in the editor: every folder, then the calc', JSON.stringify(await crumb(w)) === '["Job 5","Calcs","Deck","Slab"]', await crumb(w));
  await w.screenshot({ path: path.join(ROOT, 'editor-deep.png') });
  // a folder above, from the editor
  await w.locator('#crumbUp button', { hasText: 'Calcs' }).click();
  await sleep(700);
  check('a folder in the breadcrumb goes to its canvas', (await shown(w)) === 'Calcs' && await w.evaluate(() => document.body.classList.contains('canvas-mode')), await shown(w));
  await w.locator('#crumbUp button', { hasText: 'Job 5' }).click();
  await sleep(700);
  check('and to the top', (await shown(w)) === 'Job 5' && (await crumb(w)) === null, [await shown(w), await crumb(w)]);

  // New folder on the canvas toolbar
  await w.locator('#cvPane .wtc-bar button', { hasText: 'New folder' }).click();
  await sleep(200); await w.fill('#nameIn', 'Reports'); await w.keyboard.press('Enter'); await sleep(700);
  check('New folder on the canvas makes one inside and shows it', fs.existsSync(path.join(DIR, 'Reports')) && (await shown(w)) === 'Reports' && JSON.stringify(await crumb(w)) === '["Job 5","Reports"]', [await shown(w), await crumb(w)]);
  await w.locator('#crumbUp button', { hasText: 'Job 5' }).click();
  await sleep(700);
  c = await cards(w);
  check('the new folder has a card', c.includes('folder:Reports [0 calcs] Open'), c);

  // where folder cards sit is kept in the folder's layout file
  await sleep(1200);
  const pid = await w.evaluate(() => FHSidebar.list().projects.find(p => p.name === 'Drawings').id);
  await w.evaluate(id => FHSidebar.placeFolder(id, { x: 640, y: 480 }), pid);
  await sleep(1200);
  const meta = JSON.parse(fs.readFileSync(path.join(DIR, '.calcpad.json'), 'utf8'));
  check('a folder card\'s place is in the layout file', meta.folders?.Drawings?.canvas?.x === 640, meta.folders);
  check('the New folder button is only for folder projects', await w.evaluate(() => { const local = FHSidebar.list().projects.find(p => !p.folder); FHSidebar.showProject(local.id); return new Promise(r => setTimeout(() => r([...document.querySelectorAll('#cvPane .wtc-bar button')].find(b => b.textContent === 'New folder').hidden), 300)); }));
  check('no page errors', w.errs.length === 0, w.errs);
  await app.close();

  ({ app, w } = await launch());
  check('next run keeps a folder card\'s place', await w.evaluate(() => FHSidebar.list().projects.find(p => p.name === 'Drawings')?.canvas?.x === 640));
  check('no page errors on second run', w.errs.length === 0, w.errs);
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
