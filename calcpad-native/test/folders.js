const { _electron } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
const CONF = path.join(ROOT, 'conf'), DIR = path.join(ROOT, 'Job 1234 Bridge');
fs.mkdirSync(CONF); fs.mkdirSync(DIR);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ls = () => fs.readdirSync(DIR).sort();
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
async function launch() {
  const app = await _electron.launch({
    executablePath: process.env.CP_EXE || require('electron'),
    args: process.env.CP_EXE ? ['--no-sandbox'] : [require('path').join(__dirname, '..'), '--no-sandbox'],
    env: { ...process.env, XDG_CONFIG_HOME: CONF, CANVAS_USER_DATA: path.join(CONF, 'Canvas') }
  });
  const w = await app.firstWindow();
  w.errs = [];
  w.on('pageerror', e => w.errs.push(String(e)));
  w.on('console', m => m.type() === 'error' && w.errs.push(m.text()));
  await w.waitForLoadState('load');
  await w.waitForTimeout(1500);
  return { app, w };
}
(async () => {
  let { app, w } = await launch();
  await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }); }, DIR);
  check('the app starts with no project of its own, and no New project button', await w.evaluate(() => FHSidebar.list().projects.length === 0 && FHSidebar.list().docs.length === 0) && await w.locator('[data-act="newProject"]').count() === 0);
  // calcs kept in the app itself by an earlier version are still listed
  await w.evaluate(() => {
    const now = Date.now();
    localStorage.setItem('calcpad_p_old1', JSON.stringify({ id: 'old1', name: 'Old calcs', created: now, updated: now, linkChecked: true }));
    localStorage.setItem('calcpad_d_olddoc', JSON.stringify({ id: 'olddoc', projectId: 'old1', name: 'Rising main check', created: now, updated: now, data: { text: '@title Rising main\n\nq = 5 kN\n' }, info: {} }));
  });
  await w.reload();
  await w.waitForLoadState('load');
  await w.waitForTimeout(1500);
  check('calcs kept in the app from before are listed, as not in a folder', (await w.textContent('#sideList')).includes('not in a folder'));
  check('Open folder button', await w.locator('[data-act="openFolder"]').count() === 1);
  await w.click('[data-act="openFolder"]');
  await w.waitForTimeout(600);
  const pid = await w.evaluate(() => FHSidebar.list().projects.find(p => p.folder)?.id);
  check('folder is a project', !!pid, await w.evaluate(() => document.getElementById('sideList').innerText));
  check('status bar says where', (await w.textContent('#statusRight')).includes(DIR), await w.textContent('#statusRight'));

  // a new calc through the canvas's own door: asks for a file name
  await w.getByRole('button', { name: 'New calc' }).first().click();
  await w.waitForTimeout(200);
  let asked = await w.evaluate(() => document.getElementById('nameDlg').open);
  check('New calc asks for a file name', asked);
  if (asked) { await w.fill('#nameIn', 'Deck slab: check?'); await w.keyboard.press('Enter'); }
  await w.waitForTimeout(400);
  let d = await w.evaluate(() => { const a = FHSidebar.getActiveDoc(); return a && { id: a.id, file: a.file, name: a.name, pid: a.projectId }; });
  check('calc created in folder project', d && d.pid === pid && d.file === 'Deck slab check.calc.html', d);
  // type in the editor
  await w.evaluate(() => { const ta = document.querySelector('textarea'); ta.value = '@title Deck slab\n@calc C-001\n\n# Loads\na = 2 m\nb = a*3\n'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(2200);
  check('file written', ls().includes('Deck slab check.calc.html'), ls());
  let raw = fs.existsSync(path.join(DIR, 'Deck slab check.calc.html')) ? fs.readFileSync(path.join(DIR, 'Deck slab check.calc.html'), 'utf8') : '';
  check('file is a full sheet with the source', raw.includes('class="paper printfit"') && raw.includes('b = a*3') && !raw.includes('calcpad-stub'), raw.length);
  check('no temp files left', !ls().some(n => n.endsWith('.tmp')));
  check('name stayed the file name', (await w.evaluate(() => FHSidebar.getActiveDoc().name)) === 'Deck slab check');

  // Ctrl+S
  await w.evaluate(() => { const ta = document.querySelector('textarea'); ta.value += 'c = b + 1 m\n'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await w.keyboard.press('Control+s');
  await sleep(500);
  check('Ctrl+S writes the file at once', fs.readFileSync(path.join(DIR, 'Deck slab check.calc.html'), 'utf8').includes('c = b + 1 m'), await w.evaluate(() => document.querySelector('.toast')?.textContent));

  // a file added outside, and one that isn't Calc pad's
  fs.writeFileSync(path.join(DIR, 'From outside.calc.html'), raw.replace('@title Deck slab', '@title Outside'));
  fs.writeFileSync(path.join(DIR, 'Other.calc.html'), '<html><body>not ours</body></html>');
  fs.writeFileSync(path.join(DIR, 'notes.pdf'), 'x');
  fs.mkdirSync(path.join(DIR, 'Sub'));
  await w.evaluate(() => window.dispatchEvent(new Event('focus')));
  await sleep(700);
  let names = await w.evaluate(pid => FHSidebar.list().docs.filter(d => d.projectId === pid).map(d => d.name).sort(), pid);
  check('outside file appears, others ignored', JSON.stringify(names) === JSON.stringify(['Deck slab check', 'From outside']), names);

  // a calc that isn't open is drawn out of sight: copy to the folder from the starter project
  const localId = await w.evaluate(() => FHSidebar.list().docs.find(d => !d.file).id);
  await w.evaluate(id => FHSidebar.moveOrCopy(id, document.body), localId);
  await w.evaluate(pid => document.querySelector(`.move-menu [data-mv="copy"][data-p="${pid}"]`).click(), pid);
  await sleep(4000);
  const copied = ls().filter(n => !['Deck slab check.calc.html', 'From outside.calc.html', 'Other.calc.html', '.calcpad.json', 'notes.pdf', 'Sub'].includes(n));
  check('copy into folder made a file', copied.length === 1, copied);
  if (copied[0]) { const r = fs.readFileSync(path.join(DIR, copied[0]), 'utf8'); check('copied file is a drawn sheet', r.includes('class="paper printfit"') && !r.includes('calcpad-stub') && r.includes('Rising main'), r.length); }

  // changed outside while not being edited here
  await w.keyboard.press('Escape'); await sleep(300);
  fs.writeFileSync(path.join(DIR, 'From outside.calc.html'), raw.replace('@title Deck slab', '@title Outside two'));
  await w.evaluate(() => window.dispatchEvent(new Event('focus')));
  await sleep(700);
  check('outside change read', await w.evaluate(() => FHSidebar.list().docs.find(d => d.name === 'From outside').data.text.includes('Outside two')));

  // rename
  const oid = await w.evaluate(() => FHSidebar.list().docs.find(d => d.name === 'From outside').id);
  await w.evaluate(id => { FHSidebar.renameItem('doc', id); }, oid);
  await sleep(200); await w.fill('#nameIn', 'Renamed here'); await w.keyboard.press('Enter'); await sleep(600);
  check('rename renames the file', ls().includes('Renamed here.calc.html') && !ls().includes('From outside.calc.html'), ls());
  // rename onto an existing name is refused
  const rid = await w.evaluate(() => FHSidebar.list().docs.find(d => d.name === 'Renamed here').id);
  await w.evaluate(id => { FHSidebar.renameItem('doc', id); }, rid);
  await sleep(200); await w.fill('#nameIn', 'other'); await w.keyboard.press('Enter'); await sleep(500);
  check('rename onto another file refused', ls().includes('Renamed here.calc.html') && fs.readFileSync(path.join(DIR, 'Other.calc.html'), 'utf8').includes('not ours'));

  // place on canvas -> layout file
  await w.evaluate(id => FHSidebar.placeDoc(id, { x: 123, y: 456 }), rid);
  await sleep(1200);
  const meta = JSON.parse(fs.readFileSync(path.join(DIR, '.calcpad.json'), 'utf8'));
  check('layout file has the position', meta.calcs['Renamed here.calc.html']?.canvas?.x === 123, Object.keys(meta.calcs));
  check('layout file has the summary', meta.calcs['Deck slab check.calc.html']?.info?.title === 'Deck slab', meta.calcs['Deck slab check.calc.html']);

  // delete -> wastebasket
  await w.evaluate(id => { FHSidebar.deleteItem('doc', id); }, rid);
  await sleep(200); await w.click('#dlgOk'); await sleep(800);
  check('delete takes the file away', !ls().includes('Renamed here.calc.html'), [ls(), await w.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent))]);

  // what the app kept itself is saved to a folder, and leaves the list
  await w.click('[data-act="toFolder"]');
  await sleep(300);
  await w.click('#dlgOk');
  await sleep(4000);
  check('Save to a folder writes the calcs as files', ls().filter(n => /^Rising main check( 2)?\.calc\.html$/.test(n)).length === 2, ls());
  check('and nothing is left outside a folder', await w.evaluate(() => !FHSidebar.list().projects.some(p => !p.folder) && !FHSidebar.list().docs.some(d => !d.file)) && !(await w.textContent('#sideList')).includes('not in a folder'));
  check('a calc can only be moved or copied to a folder', await w.evaluate(() => { const d = FHSidebar.list().docs.find(d => d.name === 'Deck slab check'); FHSidebar.moveOrCopy(d.id, document.body); const n = document.querySelectorAll('.move-menu [data-p="new"]').length; document.body.click(); return n === 0; }));
  await w.keyboard.press('Escape'); await sleep(300);

  // edit and close straight away: the last keystrokes must reach the file
  const eid = await w.evaluate(() => FHSidebar.list().docs.find(d => d.name === 'Deck slab check').id);
  await w.evaluate(id => CanvasView.goTo(id), eid);
  await sleep(1500);
  await w.evaluate(() => { const ta = document.querySelector('textarea'); ta.value += 'last = 9 m\n'; ta.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(100);
  check('no page errors', w.errs.length === 0, w.errs);
  await app.close();
  raw = fs.readFileSync(path.join(DIR, 'Deck slab check.calc.html'), 'utf8');
  check('closing writes the last keystrokes', raw.includes('last = 9 m'));
  check('and as a full sheet', raw.includes('class="paper printfit"') && !raw.includes('calcpad-stub'));

  // next run: the folder and its calcs are there, same ids
  ({ app, w } = await launch());
  const again = await w.evaluate(() => ({ projects: FHSidebar.list().projects.filter(p => p.folder).length, docs: FHSidebar.list().docs.filter(d => d.file).map(d => [d.id, d.name, d.info?.title]), active: FHSidebar.getActiveDoc()?.name }));
  check('next run reads the folder, and not the folder inside it', again.projects === 1 && again.docs.some(d => d[0] === eid), again);
  check('no page errors on second run', w.errs.length === 0, w.errs);
  // remove the folder project: files stay
  const before = ls();
  await w.evaluate(pid => { FHSidebar.deleteItem('project', pid); }, pid);
  await sleep(200); await w.click('#dlgOk'); await sleep(800);
  check('removing the project leaves the files', JSON.stringify(ls()) === JSON.stringify(before) && await w.evaluate(() => !FHSidebar.list().projects.some(p => p.folder) && !FHSidebar.list().docs.some(d => d.file)), ls());
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
