// End-to-end test of live watching and the conflict question. Everything is inside one temp folder.
const { _electron } = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const EXE = process.env.CP_EXE, ARGS = EXE ? ['--no-sandbox'] : [require('path').join(__dirname, '..'), '--no-sandbox'];
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpw-'));
const CONF = path.join(ROOT, 'conf'), DIR = path.join(ROOT, 'Job 9');
const sheet = t => `<!doctype html><html><body><script type="application/json" id="calcpad-source">${JSON.stringify(t)}</script></body></html>`;
fs.mkdirSync(CONF); fs.mkdirSync(path.join(DIR, 'Sub'), { recursive: true });
const put = (rel, t) => fs.writeFileSync(path.join(DIR, rel), sheet(t));
const get = rel => fs.readFileSync(path.join(DIR, rel), 'utf8');
const has = rel => fs.existsSync(path.join(DIR, rel));
put('A.calc.html', '@title A\n\na = 1 m\n');
put('B.calc.html', '@title B\n\nb = 2 m\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); };
(async () => {
  const app = await _electron.launch({ executablePath: EXE || require('electron'), args: ARGS, env: { ...process.env, CANVAS_SUBFOLDERS: '1', XDG_CONFIG_HOME: CONF, CANVAS_USER_DATA: path.join(CONF, 'Canvas') } });
  const w = await app.firstWindow();
  const errs = [];
  w.on('pageerror', e => errs.push(String(e)));
  w.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await w.waitForLoadState('load');
  await sleep(1500);
  await app.evaluate(({ dialog, BrowserWindow }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
    // count how often the page is told to look again
    const wc = BrowserWindow.getAllWindows()[0].webContents, send = wc.send.bind(wc);
    global.told = 0;
    wc.send = (ch, ...a) => { if (ch === 'folders-changed') global.told++; return send(ch, ...a); };
  }, DIR);
  const told = () => app.evaluate(() => global.told);
  const names = () => w.evaluate(() => { const { projects, docs } = FHSidebar.list(); return docs.filter(d => d.file).map(d => (projects.find(p => p.id === d.projectId).root ? 'Sub/' : '') + d.name).sort(); });
  const textOf = n => w.evaluate(n => FHSidebar.list().docs.find(d => d.name === n)?.data.text, n);
  const type = add => w.evaluate(add => { const ta = document.querySelector('textarea'); ta.value += add; ta.dispatchEvent(new Event('input', { bubbles: true })); }, add);
  const dlgOpen = () => w.evaluate(() => !!document.querySelector('dialog[aria-labelledby="cfTitle"]')?.open);
  const answer = v => w.evaluate(v => document.querySelector(`dialog[aria-labelledby="cfTitle"] button[value="${v}"]`).click(), v);

  await w.click('[data-act="openFolder"]');
  await sleep(800);
  check('folder read', JSON.stringify(await names()) === '["A","B"]', await names());

  // --- changes outside show without the window being touched ---
  put('C.calc.html', '@title C\n');
  await sleep(1200);
  check('a file added outside appears by itself', (await names()).includes('C'), await names());
  put('Sub/D.calc.html', '@title D\n');
  fs.mkdirSync(path.join(DIR, 'New dir'));
  await sleep(1200);
  check('a file added in a sub folder appears', (await names()).includes('Sub/D'), await names());
  check('a folder made outside appears', await w.evaluate(() => FHSidebar.list().projects.some(p => p.name === 'New dir')));
  put('New dir/E.calc.html', '@title E\n');
  await sleep(1200);
  check('and is watched in turn', (await names()).includes('Sub/E'), await names());
  fs.unlinkSync(path.join(DIR, 'C.calc.html'));
  await sleep(1200);
  check('a file removed outside goes', !(await names()).includes('C'), await names());
  put('B.calc.html', '@title B\n\nb = 22 m\n');
  await sleep(1200);
  check('a file changed outside is read again', (await textOf('B')).includes('b = 22 m'));

  // --- the calc in the editor, nothing unsaved here ---
  const aId = await w.evaluate(() => FHSidebar.list().docs.find(d => d.name === 'A').id);
  await w.evaluate(id => CanvasView.goTo(id), aId);
  await sleep(3000); // its sheet is drawn into the file (it only held the source)
  put('A.calc.html', '@title A\n\na = 11 m\n');
  await sleep(1300);
  check('editor follows an outside change', (await w.evaluate(() => document.querySelector('textarea').value)).includes('a = 11 m'), await w.textContent('#toast'));
  check('no question when nothing is unsaved here', !(await dlgOpen()));
  await sleep(2500); // (the sheet is drawn again after the outside change)

  // --- the app's own saves are not news ---
  const before = await told();
  await type('x = 1 m\n');
  await sleep(2500);
  check('own save written', get('A.calc.html').includes('x = 1 m'));
  check('own saves do not make the page look again', (await told()) === before, [before, await told()]);

  // --- conflict: use the file ---
  await type('mine1 = 1 m\n');
  put('A.calc.html', '@title A\n\ntheirs1 = 1 m\n');
  await sleep(1200);
  check('conflict asks', await dlgOpen(), await w.evaluate(() => document.querySelector('#cfMsg')?.textContent));
  await sleep(1500);
  check('nothing is written while the question is open', get('A.calc.html').includes('theirs1') && !get('A.calc.html').includes('mine1'));
  await answer('theirs');
  await sleep(600);
  check('use the file: editor has the file', (await w.evaluate(() => document.querySelector('textarea').value)) === '@title A\n\ntheirs1 = 1 m\n');
  await sleep(2500);
  check('use the file: file kept', get('A.calc.html').includes('theirs1') && !get('A.calc.html').includes('mine1'));

  // --- conflict: keep mine ---
  await type('mine2 = 2 m\n');
  put('A.calc.html', '@title A\n\ntheirs2 = 2 m\n');
  await sleep(1200);
  check('conflict asks again', await dlgOpen());
  await answer('mine');
  await sleep(2500);
  check('keep mine: the file is replaced', get('A.calc.html').includes('mine2') && !get('A.calc.html').includes('theirs2'));
  check('keep mine: editor unchanged', (await w.evaluate(() => document.querySelector('textarea').value)).includes('mine2'));

  // --- conflict: keep both ---
  await type('mine3 = 3 m\n');
  put('A.calc.html', '@title A\n\ntheirs3 = 3 m\n');
  await sleep(1200);
  check('conflict asks a third time', await dlgOpen());
  await answer('both');
  await sleep(4000);
  check('keep both: the file is kept', get('A.calc.html').includes('theirs3') && !get('A.calc.html').includes('mine3'));
  check('keep both: mine is a new calc beside it', has('A (my changes).calc.html') && get('A (my changes).calc.html').includes('mine3'), fs.readdirSync(DIR));
  check('keep both: editor has the file', (await w.evaluate(() => document.querySelector('textarea').value)).includes('theirs3'));

  // --- the shell itself never writes over a file it doesn't recognise ---
  const guard = await w.evaluate(async dir => { try { await calcpadNative.folders.write(dir, 'B.calc.html', '<html></html>', false, { text: 'not what is there', mtime: 1 }); return 'WRITTEN'; } catch (e) { return e.message; } }, DIR);
  check('the shell refuses to write over a changed file', guard === 'CHANGED' && get('B.calc.html').includes('b = 22 m'), guard);

  check('no page errors', errs.length === 0, errs);

  // --- closing with a conflict unanswered loses neither version ---
  await type('mine4 = 4 m\n');
  put('A.calc.html', '@title A\n\ntheirs4 = 4 m\n');
  await sleep(1200);
  check('conflict asks before closing', await dlgOpen());
  await app.close();
  const mineFiles = fs.readdirSync(DIR).filter(n => n.includes('my changes'));
  check('closing: the file is kept', get('A.calc.html').includes('theirs4') && !get('A.calc.html').includes('mine4'));
  check('closing: mine is saved beside it', mineFiles.some(n => get(n).includes('mine4')), mineFiles);
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
