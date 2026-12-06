// One canvas for a folder project: folders opened out as frames, the app placing what is in them
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cpf-'));
const JOB = path.join(ROOT, 'Job 6');
const sheet = t => `<!doctype html><html><body><script type="application/json" id="calcpad-source">${JSON.stringify(t)}</script></body></html>`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
fs.mkdirSync(path.join(JOB, 'Calcs', 'Deck'), { recursive: true });
fs.mkdirSync(path.join(JOB, 'Photos'));
fs.writeFileSync(path.join(JOB, 'A.calc.html'), sheet('@title A\n\na = 1 m\n'));
fs.writeFileSync(path.join(JOB, 'Calcs', 'B.calc.html'), sheet('@title B\n\nb = 2 m\n'));
fs.writeFileSync(path.join(JOB, 'Calcs', 'Deck', 'Slab.calc.html'), sheet('@title Slab\n\ns = 3 m\n'));
fs.writeFileSync(path.join(JOB, 'Photos', 'pier.png'), PNG);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const launch = async () => {
  const app = await electron.launch({
    ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
    env: { ...process.env, XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(path.join(ROOT, 'cfg'), 'Canvas') }
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await wait(1500);
  return { app, page };
};
(async () => {
  let { app, page } = await launch();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1500);
  const cards = () => page.evaluate(() => [...document.querySelectorAll('#cvPane .wtc-card')].map(c => (c.classList.contains('cv-open') ? 'frame:' : c.classList.contains('cv-folder') ? 'folder:' : c.classList.contains('cv-pic') ? 'pic:' : 'file:') + c.querySelector('.wtc-name').textContent).sort());
  const frames = () => page.evaluate(() => document.querySelectorAll('#cvPane .cv-frame').length);
  const box = name => page.evaluate(n => { const c = [...document.querySelectorAll('#cvPane .wtc-card')].find(x => x.querySelector('.wtc-name').textContent === n); return c ? { x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight } : null; }, name);
  const frameOf = name => page.evaluate(n => { const c = [...document.querySelectorAll('#cvPane .wtc-card.cv-open')].find(x => x.querySelector('.wtc-name').textContent === n); const f = c && document.querySelector(`#cvPane .cv-frame[data-f="${c.dataset.id}"]`); return f ? { x: f.offsetLeft, y: f.offsetTop, w: f.offsetWidth, h: f.offsetHeight } : null; }, name);
  const inside = (a, b) => a && b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  const cardOf = name => page.locator('#cvPane .wtc-card', { has: page.locator('.wtc-name', { hasText: new RegExp('^' + name + '$') }) });
  const fit = async () => { await page.click('.cv-pane button:has-text("Fit")'); await wait(700); };

  ok(JSON.stringify(await cards()) === '["file:A","folder:Calcs","folder:Photos"]', 'folders start folded: ' + JSON.stringify(await cards()));
  ok(await frames() === 0, 'and no frames are drawn');

  // open a folder out
  await cardOf('Calcs').locator('[data-fold="1"]').click();
  await wait(1200);
  ok(JSON.stringify(await cards()) === '["file:A","file:B","folder:Deck","folder:Photos","frame:Calcs"]', 'Open out here shows the folder\'s cards on this canvas: ' + JSON.stringify(await cards()));
  ok(await frames() === 1, 'with a frame round them');
  await cardOf('Deck').locator('[data-fold="1"]').click();
  await wait(1500);
  ok(await frames() === 2 && (await cards()).includes('file:Slab'), 'a folder inside it opens out too');
  const fc = await frameOf('Calcs'), fd = await frameOf('Deck');
  ok(inside(fd, fc), 'the inner frame is inside the outer one');
  ok(inside(await box('Slab'), fd) && inside(await box('B'), fc) && !inside(await box('B'), fd), 'each card is in its own folder\'s frame');
  ok(!inside(await box('A'), fc), 'and a card of the project folder is in none');
  ok(apart(await box('B'), await box('Slab')) && apart(await box('B'), await box('Calcs')) && apart(await box('Slab'), await box('Deck')), 'the app keeps the cards in a frame apart');
  const meta = () => JSON.parse(fs.readFileSync(path.join(JOB, '.calcpad.json'), 'utf8'));
  await wait(900);
  ok(meta().folders && meta().folders.Calcs && meta().folders.Calcs.open === true, 'which folders are opened out is kept in the layout file');
  await fit();
  ok(inside(await box('Slab'), await frameOf('Deck')) && inside(await frameOf('Deck'), await frameOf('Calcs')), 'frames follow their cards when the zoom changes their sizes');
  await page.screenshot({ path: path.join(ROOT, 'frames.png') });

  // a card moved inside its own frame goes back in line
  const before = await box('B');
  let h = await cardOf('B').locator('.wtc-hdr').boundingBox();
  await page.mouse.move(h.x + 30, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 60, h.y + h.height / 2 + 40, { steps: 6 });
  await page.mouse.up();
  await wait(900);
  const after = await box('B');
  ok(before.x === after.x && before.y === after.y, 'a card dragged within its own frame goes back in line');

  // a card dropped in another folder's frame: its file moves there
  h = await cardOf('A').locator('.wtc-hdr').boundingBox();
  const target = await cardOf('Slab').locator('.wtc-hdr').boundingBox();
  await page.mouse.move(h.x + 30, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 60, h.y + 30, { steps: 4 });
  await page.mouse.move(target.x + 40, target.y + target.height + 60, { steps: 12 });
  await wait(200);
  ok(await page.evaluate(() => !!document.querySelector('#cvPane .cv-frame.cv-drop')), 'the frame a dragged card would land in is lit');
  await page.mouse.up();
  await wait(2500);
  ok(fs.existsSync(path.join(JOB, 'Calcs', 'Deck', 'A.calc.html')) && !fs.existsSync(path.join(JOB, 'A.calc.html')), 'dropping a card in a folder\'s frame moves its file to that folder');
  ok(inside(await box('A'), await frameOf('Deck')), 'and its card is in that frame');
  // Undo on the toast puts it back
  const undo = page.locator('.toast button, [role="status"] button', { hasText: 'Undo' }).first();
  if (await undo.count()) {
    await undo.click();
    await wait(2500);
    ok(fs.existsSync(path.join(JOB, 'A.calc.html')) && !fs.existsSync(path.join(JOB, 'Calcs', 'Deck', 'A.calc.html')), 'Undo moves the file back');
  } else ok(false, 'the move offers Undo');

  // editing a card deep in a frame and coming back: the same canvas, not that folder alone
  await fit();
  await cardOf('Slab').locator('.wtc-open').evaluate(b => b.click());
  await page.waitForSelector('body:not(.canvas-mode)');
  await wait(600);
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.canvas-mode');
  await wait(1000);
  ok(await page.evaluate(() => FHSidebar.list().projects.find(p => p.id === FHSidebar.activeProjectId()).name) === 'Job 6' && await frames() === 2, 'back from a calc deep in a frame, the whole canvas shows again');

  // showing a folder alone still works
  await cardOf('Calcs').locator('.wtc-open').evaluate(b => b.click());
  await wait(1000);
  ok(await page.evaluate(() => FHSidebar.list().projects.find(p => p.id === FHSidebar.activeProjectId()).name) === 'Calcs' && await frames() === 1, 'Open on a folder shows that folder alone (with its own opened-out folder)');
  await page.click('#crumbUp button');
  await wait(1000);

  // a picture moves by the same rule
  await page.evaluate(() => { const ps = FHSidebar.list().projects, from = ps.find(p => p.name === 'Photos'), to = ps.find(p => p.name === 'Calcs'); return FHSidebar.movePicture(FHSidebar.pictures(from.id)[0].id, to.id); });
  await wait(1500);
  ok(fs.existsSync(path.join(JOB, 'Calcs', 'pier.png')) && !fs.existsSync(path.join(JOB, 'Photos', 'pier.png')), 'a picture moves to another folder as a file');
  ok(inside(await box('pier.png'), await frameOf('Calcs')), 'and shows in that folder\'s frame');

  // Tidy puts hand-placed cards back in line
  await fit();
  const a0 = await box('A');
  h = await cardOf('A').locator('.wtc-hdr').boundingBox();
  const vp = page.viewportSize() || await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  await page.mouse.move(h.x + 20, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 20, vp.height - 40, { steps: 10 });
  await page.mouse.up();
  await wait(1200);
  const a1 = await box('A');
  ok(a1.y > a0.y + 100 && meta().calcs['A.calc.html'].canvas && Math.abs(meta().calcs['A.calc.html'].canvas.y - a1.y) < 2, 'a card of the project folder stays where it is put');
  await page.click('.cv-pane button:has-text("Tidy")');
  await page.locator('dialog[open] button', { hasText: 'Tidy' }).click();
  await wait(1500);
  ok((await box('A')).y === a0.y && !(meta().calcs['A.calc.html'] || {}).canvas, 'Tidy puts it back where the app would');

  await fit();
  await wait(800);
  ok(inside(await box('Slab'), await frameOf('Deck')) && inside(await frameOf('Deck'), await frameOf('Calcs')), 'frames still hold their cards after all that');
  await page.screenshot({ path: path.join(ROOT, 'frames2.png') });
  // fold up, and the state survives a restart
  await cardOf('Deck').locator('[data-fold="0"]').click();
  await wait(1200);
  ok(await frames() === 1 && !(await cards()).includes('file:Slab'), 'Fold up takes a folder\'s cards off the canvas');
  await wait(900);
  await app.close();
  ({ app, page } = await launch());
  page.on('pageerror', e => errors.push(e.message));
  await wait(2500);
  ok(await frames() === 1 && (await cards()).includes('frame:Calcs') && (await cards()).includes('folder:Deck'), 'after a restart the same folders are opened out: ' + JSON.stringify(await cards()));
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
