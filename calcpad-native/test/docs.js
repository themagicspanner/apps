// Documents (Markdown) beside calcs in a folder project
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = process.env.CP_APP || '/home/user/apps/calcpad-native';
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpd-'));
const JOB = path.join(ROOT, 'Job 7');
fs.mkdirSync(JOB);
fs.writeFileSync(path.join(JOB, 'README.md'), '# plain file, ignored\n');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const launch = () => electron.launch({
    ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
    env: { ...process.env, XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(path.join(ROOT, 'cfg'), 'Canvas') }
  });
  let app = await launch();
  let page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForLoadState('load');
  await wait(1500);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1200);
  ok(await page.locator('.cv-pane button:has-text("New document")').isVisible(), 'New document button shows in a folder project');
  // a calc first
  await page.click('.cv-pane button:has-text("New calc")');
  await page.fill('dialog[open] input', 'Slab');
  await page.keyboard.press('Enter');
  await page.waitForSelector('body:not(.canvas-mode)');
  await page.keyboard.type('a = 2 m');
  await wait(1800);
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.canvas-mode');
  // a document
  await page.click('.cv-pane button:has-text("New document")');
  await page.fill('dialog[open] input', 'Design note');
  await page.keyboard.press('Enter');
  await page.waitForSelector('body.md-mode:not(.canvas-mode)');
  const guest = page.frameLocator('#mdPane iframe');
  await guest.locator('#editor').waitFor();
  await wait(1500);
  ok((await guest.locator('#editor').inputValue()).startsWith('# Design note'), 'the new document opens in the Markdown editor with its title');
  ok(!(await guest.locator('.fh-sidebar').isVisible()), 'the guest hides its own sidebar');
  await guest.locator('#editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('Some **bold** text.\n\n## Loads\n\n- dead\n- live\n\n```js\nconst a = 1;\n```\n');
  await wait(3000);
  const file = path.join(JOB, 'Design note.md.html');
  ok(fs.existsSync(file), 'Design note.md.html is written');
  const raw = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  ok(raw.includes('<strong>bold</strong>') && raw.includes('id="canvas-md-source"'), 'the file holds the formatted page and the source');
  ok(/hljs/.test(raw) && /\.hljs/.test(raw), 'code is highlighted and its colours are in the file');
  ok(raw.includes('.md-doc'), 'the look of the preview is in the file');
  await page.screenshot({ path: path.join(ROOT, 'doc-editor.png') });
  ok(await page.locator('#crumbCalc').innerText() === 'Design note', 'breadcrumb names the document');
  // Esc from the guest goes back to the canvas
  await guest.locator('#editor').click();
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.canvas-mode', { timeout: 5000 }).catch(() => {});
  ok(await page.evaluate(() => document.body.classList.contains('canvas-mode')), 'Esc in the document goes back to the canvas');
  await wait(1500);
  ok(await page.locator('.wtc-card').count() === 2, 'two cards: the calc and the document');
  const card = page.frameLocator('.cv-mdcard iframe');
  ok((await card.locator('h2').first().innerText()).includes('Loads'), 'the document card shows the formatted document');
  const h = await page.locator('.cv-mdcard iframe').evaluate(el => el.offsetHeight);
  ok(h > 200 && h !== 420, 'the card takes the height of its document (' + h + ')');
  await page.screenshot({ path: path.join(ROOT, 'doc-canvas.png') });
  // outside change to the document
  const changed = raw.replace(/id="canvas-md-source">[^]*?<\/script>/, 'id="canvas-md-source">' + JSON.stringify('# Changed outside\n\nNew text.\n') + '</script>');
  await wait(1200);
  fs.writeFileSync(file, changed);
  await wait(2500);
  // open it: the editor has the outside text
  await page.locator('.wtc-card:has(.cv-mdcard) .wtc-open').click();
  await page.waitForSelector('body.md-mode:not(.canvas-mode)');
  await wait(1200);
  ok((await guest.locator('#editor').inputValue()).startsWith('# Changed outside'), 'a change made outside the app shows when the document is opened');
  await guest.locator('#editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('More.');
  await page.keyboard.press('Control+s');
  await wait(1500);
  ok(fs.readFileSync(file, 'utf8').includes('More.'), 'Ctrl+S in the document writes its file');
  // go to the calc and back: neither text leaks into the other
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.canvas-mode');
  await page.click('.cv-pane button:has-text("Fit")');
  await wait(600);
  await page.locator('.wtc-card:not(:has(.cv-mdcard)) .wtc-open').click();
  await page.waitForSelector('body:not(.canvas-mode):not(.md-mode)');
  await wait(800);
  ok((await page.locator('#src, textarea').first().inputValue()).includes('a = 2 m'), 'the calc opens in the calc editor');
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.canvas-mode');
  await wait(1500);
  const calcRaw = fs.readFileSync(path.join(JOB, 'Slab.calc.html'), 'utf8');
  ok(calcRaw.includes('a = 2 m') && !calcRaw.includes('Changed outside'), 'the calc file is still the calc');
  ok(fs.readFileSync(file, 'utf8').includes('Changed outside'), 'the document file is still the document');
  ok(fs.readdirSync(JOB).sort().join('|') === '.calcpad.json|Design note.md.html|README.md|Slab.calc.html', 'folder holds: ' + fs.readdirSync(JOB).sort().join(', '));
  // restart: both come back
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(4000);
  ok(await page.locator('.wtc-card').count() === 2, 'after a restart both cards are there');
  ok((await page.frameLocator('.cv-mdcard iframe').locator('h1').first().innerText()).includes('Changed outside'), 'and the document card is drawn');
  // the file changes outside while the document has changes here: the question is asked, in a document's words
  {
    await page.click('.cv-pane button:has-text("Fit")');
    await wait(600);
    await page.locator('.wtc-card:has(.cv-mdcard) .wtc-open').click();
    await page.waitForSelector('body.md-mode:not(.canvas-mode)');
    const g0 = page.frameLocator('#mdPane iframe');
    await wait(1500);
    await g0.locator('#editor').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Mine.');
    const cur = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, cur.replace(/id="canvas-md-source">[^]*?<\/script>/, 'id="canvas-md-source">' + JSON.stringify('# Theirs\n') + '</script>'));
    await wait(1800);
    const msg = await page.evaluate(() => (document.querySelector('dialog[open] #cfMsg') || {}).textContent || '');
    ok(/the document has changes here/.test(msg) && /new document beside it/.test(msg) && !/calc/.test(msg), 'the conflict question speaks of a document: ' + msg.slice(0, 90));
    await page.evaluate(() => document.querySelector('dialog[open] button[value="both"]').click());
    await wait(3500);
    ok((await g0.locator('#editor').inputValue()).startsWith('# Theirs'), 'Keep both: the editor has the file\'s version');
    const mine = path.join(JOB, 'Design note (my changes).md.html');
    ok(fs.existsSync(mine) && fs.readFileSync(mine, 'utf8').includes('Mine.'), 'and the changes made here are a new document beside it');
    ok(fs.readFileSync(file, 'utf8').includes('Theirs'), 'the file itself is left as it was changed');
    const menu = await page.evaluate(() => { document.getElementById('dmBtn').click(); const t = document.getElementById('dmMenu').textContent; document.getElementById('dmBtn').click(); return t; });
    ok(/Open files/.test(menu) && /Close document/.test(menu) && !/Close calc/.test(menu), 'the open-files menu speaks of files and a document');
    await g0.locator('#editor').click();
    await page.keyboard.press('Escape');
    await page.waitForSelector('body.canvas-mode');
    await wait(800);
  }
  // a picture goes into the file, and comes back from it
  await page.click('.cv-pane button:has-text("New document")');
  await page.fill('dialog[open] input', 'Photo');
  await page.keyboard.press('Enter');
  await page.waitForSelector('body.md-mode:not(.canvas-mode)');
  let g = page.frameLocator('#mdPane iframe');
  await g.locator('#editor').click();
  await wait(1200);
  await page.keyboard.press('Control+End');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await g.locator('#image-input').setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: png });
  await wait(3500);
  const photo = path.join(JOB, 'Photo.md.html');
  let praw = fs.existsSync(photo) ? fs.readFileSync(photo, 'utf8') : '';
  ok(/\(img:[a-z0-9]+\)/.test(praw.replace(/\\u003c/g, '<')) || /img:[a-z0-9]+/.test(praw), 'the document refers to its picture');
  ok(/<img[^>]*src="data:image\/png;base64,/.test(praw), 'the picture is inside the file');
  // the picture store is emptied, as on another computer: the file is the only copy
  const gf = page.frames().find(f => f.url().includes('markdown_editor'));
  await gf.evaluate(() => { indexedDB.deleteDatabase('md-editor-images'); });
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(4500);
  const photoCard = page.locator('.wtc-card', { has: page.locator('.wtc-name', { hasText: /^Photo$/ }) });
  ok(await photoCard.frameLocator('iframe').locator('img[src^="data:image/png"]').count() === 1, 'on a fresh picture store the card still shows the picture');
  await page.click('.cv-pane button:has-text("Fit")');
  await wait(600);
  await photoCard.locator('.wtc-open').evaluate(b => b.click()); // (zoomed far out, the button is too small to aim at)
  await page.waitForSelector('body.md-mode:not(.canvas-mode)');
  g = page.frameLocator('#mdPane iframe');
  await wait(1500);
  ok(await g.locator('#preview img').evaluate(im => im.naturalWidth > 0).catch(() => false), 'and the editor shows it');
  await g.locator('#editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n\nAfter.');
  await wait(3000);
  praw = fs.readFileSync(photo, 'utf8');
  ok(praw.includes('After.') && /<img[^>]*src="data:image\/png;base64,/.test(praw), 'the picture is still in the file after an edit');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 4).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
