// End-to-end test of sub folders. Everything happens inside one temporary folder.
const { _electron } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const EXE = process.env.CP_EXE, ARGS = EXE ? ['--no-sandbox'] : [require('path').join(__dirname, '..'), '--no-sandbox'];
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpt-'));
const CONF = path.join(ROOT, 'conf'), DIR = path.join(ROOT, 'Job 77');
// a throwaway folder beside the picked one stands for 'somewhere else on the disk'
const OUT = path.join(ROOT, 'elsewhere');
const sheet = t => `<!doctype html><html><body><script type="application/json" id="calcpad-source">${JSON.stringify(t)}</script></body></html>`;
for (const d of ['', 'Sub1', 'Sub1/Deep', 'Empty', '.hidden', 'Docs/Photos/2026']) fs.mkdirSync(path.join(DIR, d), { recursive: true });
fs.mkdirSync(CONF);
fs.mkdirSync(OUT);
fs.writeFileSync(path.join(OUT, 'x.calc.html'), sheet('@title private\n'));
fs.writeFileSync(path.join(DIR, 'A.calc.html'), sheet('@title A\n\na = 1 m\n'));
fs.writeFileSync(path.join(DIR, 'Sub1/B.calc.html'), sheet('@title B\n\nb = 2 m\n'));
fs.writeFileSync(path.join(DIR, 'Sub1/Deep/C.calc.html'), sheet('@title C\n\nc = 3 m\n'));
fs.writeFileSync(path.join(DIR, '.hidden/X.calc.html'), sheet('@title X\n'));
fs.writeFileSync(path.join(DIR, 'Sub1/drawing.pdf'), 'pdf');
fs.symlinkSync(OUT, path.join(DIR, 'link'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const has = p => fs.existsSync(path.join(DIR, p));
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
async function launch() {
  const app = await _electron.launch({ executablePath: EXE || require('electron'), args: ARGS, env: { ...process.env, XDG_CONFIG_HOME: CONF } });
  const w = await app.firstWindow();
  w.errs = [];
  w.on('pageerror', e => w.errs.push(String(e)));
  w.on('console', m => m.type() === 'error' && w.errs.push(m.text()));
  await w.waitForLoadState('load');
  await w.waitForTimeout(1500);
  return { app, w };
}
const rows = w => w.evaluate(() => [...document.querySelectorAll('#sideList .it')].map(li => (li.style.paddingLeft || '0') + ' ' + li.querySelector('.it-name').textContent + ' [' + li.querySelector('.it-sub').textContent + ']' + (li.classList.contains('active') ? ' *' : '')));
const tree = w => w.evaluate(() => { const { projects, docs } = FHSidebar.list(); return projects.filter(p => p.folder).map(p => p.folder.split('/Job 77')[1] + ':' + docs.filter(d => d.projectId === p.id).map(d => d.name).sort().join(',')).sort(); });
const pidOf = (w, rel) => w.evaluate(rel => FHSidebar.list().projects.find(p => p.folder && p.folder.endsWith('/Job 77' + rel))?.id, rel);
const act = (w, id, a) => w.evaluate(([id, a]) => document.querySelector(`#sideList .it[data-id="${id}"] [data-act="${a}"]`).click(), [id, a]);
(async () => {
  let { app, w } = await launch();
  await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }); }, DIR);
  await w.click('[data-act="openFolder"]');
  await sleep(800);
  let t = await tree(w);
  check('tree read: sub folders are projects, hidden and linked ones are not', JSON.stringify(t) === JSON.stringify(['/Docs/Photos/2026:', '/Docs/Photos:', '/Docs:', '/Empty:', '/Sub1/Deep:C', '/Sub1:B', ':A']), t);
  let r = await rows(w);
  check('list: folders with calcs inside are opened out, others closed', r.length === 6 && r.some(x => x.startsWith('28px Deep')) && !r.some(x => x.includes('Photos')), r);

  // the app shell must refuse anything outside the picked folder
  const bad = await w.evaluate(async ([dir, out]) => {
    const f = calcpadNative.folders, res = {};
    const t = async (k, fn) => { try { await fn(); res[k] = 'ALLOWED'; } catch (e) { res[k] = 'refused'; } };
    await t('read outside', () => f.read(out, 'x.calc.html'));
    await t('read via link', () => f.read(dir + '/link', 'x.calc.html'));
    await t('read up', () => f.read(dir + '/Sub1/..', 'A.calc.html'));
    await t('write non-calc', () => f.write(dir, 'notes.txt', 'x'));
    await t('write hidden', () => f.write(dir, '.x.calc.html', 'x'));
    await t('mkdir up', () => f.mkdir(dir, '../x'));
    await t('rename picked folder', () => f.renameDir(dir, 'Other'));
    await t('delete picked folder', () => f.trashDir(dir));
    await t('delete outside', () => f.trashDir(out));
    await t('move out', () => f.move(dir, 'A.calc.html', out, 'A.calc.html'));
    await t('load outside', async () => { const r = await f.load(out); if (!r.ok) throw new Error(r.error); });
    return res;
  }, [DIR, OUT]);
  check('the shell refuses everything outside the picked folder', Object.values(bad).every(v => v === 'refused'), bad);
  check('and nothing outside was touched', fs.readdirSync(OUT).join() === 'x.calc.html' && has('A.calc.html') && !has('notes.txt') && !fs.existsSync(path.join(ROOT, 'x')), fs.readdirSync(OUT));

  // new folder inside Sub1, from its row
  const sub1 = await pidOf(w, '/Sub1');
  await act(w, sub1, 'newFolder');
  await sleep(200); await w.fill('#nameIn', 'Deck: slab'); await w.keyboard.press('Enter'); await sleep(500);
  check('new folder made on disk', has('Sub1/Deck slab'), fs.readdirSync(path.join(DIR, 'Sub1')));
  r = await rows(w);
  check('new folder is in the list and showing', r.some(x => x.startsWith('28px Deck slab') && x.endsWith('*')), r);
  // a new calc there
  await w.getByRole('button', { name: 'New calc' }).first().click();
  await sleep(200); await w.fill('#nameIn', 'Slab'); await w.keyboard.press('Enter'); await sleep(300);
  await w.evaluate(() => { const ta = document.querySelector('textarea'); ta.value = '@title Slab\n\ns = 4 m\n'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(2200);
  check('new calc is a file in the sub folder', has('Sub1/Deck slab/Slab.calc.html') && fs.readFileSync(path.join(DIR, 'Sub1/Deck slab/Slab.calc.html'), 'utf8').includes('class="paper printfit"'));
  check('status bar names the sub folder', (await w.textContent('#statusRight')).endsWith('/Sub1/Deck slab'), await w.textContent('#statusRight'));

  // move B from Sub1 into Deep: the file itself moves
  const bId = await w.evaluate(() => FHSidebar.list().docs.find(d => d.name === 'B').id);
  const deep = await pidOf(w, '/Sub1/Deep');
  await w.evaluate(id => FHSidebar.moveOrCopy(id, document.body), bId);
  const labels = await w.evaluate(() => [...document.querySelectorAll('.move-menu [data-mv="move"]')].map(b => b.textContent));
  check('move menu names folders by their place', labels.includes('Job 77 / Sub1 / Deep'), labels);
  await w.evaluate(p => document.querySelector(`.move-menu [data-mv="move"][data-p="${p}"]`).click(), deep);
  await sleep(1500);
  check('move between folders moves the file', !has('Sub1/B.calc.html') && has('Sub1/Deep/B.calc.html'), await tree(w));
  await w.evaluate(() => document.querySelector('#toast button')?.click());
  await sleep(1500);
  check('undo moves it back', has('Sub1/B.calc.html') && !has('Sub1/Deep/B.calc.html'), await tree(w));

  // rename Sub1 while a calc inside it is open in the editor
  await act(w, sub1, 'rename');
  await sleep(200);
  await w.evaluate(() => { const i = document.querySelector('#sideList input'); i.value = 'Calcs'; });
  await w.keyboard.press('Enter');
  await sleep(1200);
  check('rename renames the folder on disk', has('Calcs/Deck slab/Slab.calc.html') && has('Calcs/Deep/C.calc.html') && !has('Sub1'), fs.readdirSync(DIR));
  t = await tree(w);
  check('tree follows the rename', t.includes('/Calcs/Deck slab:Slab') && t.includes('/Calcs/Deep:C') && t.includes('/Calcs:B') && !t.some(x => x.includes('Sub1')), t);
  check('the open calc is still open', (await w.evaluate(() => FHSidebar.getActiveDoc()?.name)) === 'Slab' && await w.evaluate(() => FHSidebar.canEdit()));
  await w.evaluate(() => { const ta = document.querySelector('textarea'); ta.value += 'after = 5 m\n'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(2200);
  check('and saves to its new place', fs.readFileSync(path.join(DIR, 'Calcs/Deck slab/Slab.calc.html'), 'utf8').includes('after = 5 m') && !has('Sub1'));

  // folders made and removed outside the app
  fs.mkdirSync(path.join(DIR, 'Outside/Inner'), { recursive: true });
  fs.writeFileSync(path.join(DIR, 'Outside/Inner/O.calc.html'), sheet('@title O\n'));
  fs.rmSync(path.join(DIR, 'Docs'), { recursive: true });
  await w.evaluate(() => window.dispatchEvent(new Event('focus')));
  await sleep(900);
  t = await tree(w);
  check('outside folders appear and go', t.includes('/Outside/Inner:O') && !t.some(x => x.startsWith('/Docs')), t);

  // delete: the question says what goes
  fs.writeFileSync(path.join(DIR, 'Calcs/Deep/photo.jpg'), 'x');
  const calcs = await pidOf(w, '/Calcs');
  await act(w, calcs, 'delete');
  await sleep(400);
  const q = await w.textContent('#dlgMsg');
  check('delete says what is inside', /2 folders, 3 calcs and 2 other files/.test(q), q);
  await w.evaluate(() => document.getElementById('dlg').close('cancel'));
  await sleep(200);
  check('cancel leaves it', has('Calcs/B.calc.html'));
  const empty = await pidOf(w, '/Empty');
  await act(w, empty, 'delete');
  await sleep(400);
  check('an empty folder says so', /It is empty/.test(await w.textContent('#dlgMsg')), await w.textContent('#dlgMsg'));
  await w.click('#dlgOk'); await sleep(800);
  check('folder deleted to the wastebasket', !has('Empty') && !(await tree(w)).includes('/Empty:'), fs.readdirSync(DIR));
  const deep2 = await pidOf(w, '/Calcs/Deep');
  await act(w, deep2, 'delete'); await sleep(400); await w.click('#dlgOk'); await sleep(800);
  check('folder with calcs deleted', !has('Calcs/Deep') && !(await w.evaluate(() => FHSidebar.list().docs.some(d => d.name === 'C'))));

  // the twisty (the picked folder is chosen first, so nothing below Calcs is showing)
  await act(w, await pidOf(w, ''), 'open'); await sleep(300);
  r = await rows(w);
  const wasShown = r.some(x => x.includes('Deck slab'));
  await act(w, calcs, 'fold'); await sleep(200);
  const r2 = await rows(w);
  check('the twisty hides and shows the folders inside', wasShown !== r2.some(x => x.includes('Deck slab')), [r, r2]);
  await act(w, calcs, 'fold'); await sleep(200);
  await act(w, calcs, 'fold'); await sleep(200);
  const foldState = (await rows(w)).some(x => x.includes('Deck slab'));
  check('no page errors', w.errs.length === 0, w.errs);
  await app.close();

  ({ app, w } = await launch());
  t = await tree(w);
  check('next run reads the tree', t.includes('/Calcs/Deck slab:Slab') && t.includes('/Outside/Inner:O') && t.includes(':A'), t);
  check('next run keeps the twisty', (await w.evaluate(id => JSON.parse(localStorage.getItem('calcpad_folds'))[id], calcs)) === !foldState, await w.evaluate(() => localStorage.getItem('calcpad_folds')));
  check('no page errors on second run', w.errs.length === 0, w.errs);
  // taking the picked folder off the list takes the whole tree off and leaves the files
  await act(w, await pidOf(w, ''), 'delete'); await sleep(300); await w.click('#dlgOk'); await sleep(900);
  check('removing the picked folder leaves everything on disk', has('Calcs/Deck slab/Slab.calc.html') && has('A.calc.html') && await w.evaluate(() => !FHSidebar.list().projects.some(p => p.folder) && !FHSidebar.list().docs.some(d => d.file)));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
})().catch(e => { console.error(e); process.exit(1); });
