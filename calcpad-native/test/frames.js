// One canvas for an opened folder: every folder in it is a frame that is always shown and can be
// dragged with what is in it; the app places what is inside a frame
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
    env: { ...process.env, CANVAS_SUBFOLDERS: '1', XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(path.join(ROOT, 'cfg'), 'Canvas') }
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

  ok(JSON.stringify(await cards()) === '["file:A","file:B","file:Slab","frame:Calcs","frame:Deck","frame:Photos","pic:pier.png"]', 'every folder is shown at once, as a frame with its cards: ' + JSON.stringify(await cards()));
  ok(await frames() === 3, 'one frame for each folder, however deep');
  ok(await page.evaluate(() => !document.querySelector('#cvPane [data-fold]') && !document.querySelector('#cvPane .wtc-card.cv-folder .wtc-open:not([hidden])')), 'a folder cannot be folded or gone into');
  await wait(800);
  const fc = await frameOf('Calcs'), fd = await frameOf('Deck');
  ok(inside(fd, fc), 'the inner frame is inside the outer one');
  ok(inside(await box('Slab'), fd) && inside(await box('B'), fc) && !inside(await box('B'), fd), 'each card is in its own folder\'s frame');
  ok(!inside(await box('A'), fc), 'and a card of the project folder is in none');
  ok(apart(await box('B'), await box('Slab')) && apart(await box('B'), await box('Calcs')) && apart(await box('Slab'), await box('Deck')), 'the app keeps the cards in a frame apart');
  const meta = () => JSON.parse(fs.readFileSync(path.join(JOB, '.calcpad.json'), 'utf8'));
  await fit();
  ok(inside(await box('Slab'), await frameOf('Deck')) && inside(await frameOf('Deck'), await frameOf('Calcs')), 'frames follow their cards when the zoom changes their sizes');
  await page.screenshot({ path: path.join(ROOT, 'frames.png') });

  // a card moved inside its own frame goes back in line
  const before = await box('B');
  let h = await cardOf('B').locator('.wtc-hdr').boundingBox();
  await page.mouse.move(h.x + 30, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 42, h.y + h.height / 2 + 10, { steps: 6 }); // a short way, so it stays in its frame at any zoom
  await page.mouse.up();
  await wait(900);
  const after = await box('B');
  ok(before.x === after.x && Math.abs(before.y - after.y) < 60 && inside(after, await frameOf('Calcs')) && fs.existsSync(path.join(JOB, 'Calcs', 'B.calc.html')), 'a card dragged within its own frame goes back in line: ' + JSON.stringify([before, after]));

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
  ok(await page.evaluate(() => FHSidebar.list().projects.find(p => p.id === FHSidebar.activeProjectId()).name) === 'Job 6' && await frames() === 3, 'back from a calc deep in a frame, the one canvas shows again');

  // a frame is dragged by its title card, and what is in it goes along
  await fit();
  const pic0 = await cardOf('pier.png').boundingBox();
  h = await cardOf('Photos').locator('.wtc-hdr').boundingBox();
  const vp0 = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  await page.mouse.move(h.x + 20, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 20, h.y + 60, { steps: 5 });
  await page.mouse.move(h.x + 20, vp0.height - 60, { steps: 10 });
  await wait(200);
  const pic1 = await cardOf('pier.png').boundingBox();
  ok(pic1.y - pic0.y > 60 && Math.abs(pic1.x - pic0.x) < 3, 'while a frame is dragged, the cards in it move with it');
  await page.mouse.up();
  await wait(1500);
  ok(meta().folders.Photos.canvas && inside(await box('pier.png'), await frameOf('Photos')) && (await cardOf('pier.png').boundingBox()).y - pic0.y > 60, 'and it stays where it is put, with its place kept in the layout file');

  // a frame dropped in another folder's frame: the folder itself moves there
  await fit();
  h = await cardOf('Deck').locator('.wtc-hdr').boundingBox();
  let tg = await cardOf('Photos').locator('.wtc-hdr').boundingBox();
  await page.mouse.move(h.x + 20, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 30, h.y + 40, { steps: 4 });
  await page.mouse.move(tg.x + 20, tg.y + tg.height + 30, { steps: 12 });
  await wait(200);
  ok(await page.evaluate(() => !!document.querySelector('#cvPane .cv-frame.cv-drop')), 'the frame a dragged folder would land in is lit');
  await page.mouse.up();
  await wait(2500);
  ok(fs.existsSync(path.join(JOB, 'Photos', 'Deck', 'Slab.calc.html')) && !fs.existsSync(path.join(JOB, 'Calcs', 'Deck')), 'dropping a folder in another folder\'s frame moves the folder there, with what is in it');
  ok(inside(await frameOf('Deck'), await frameOf('Photos')) && inside(await box('Slab'), await frameOf('Deck')), 'and its frame is inside that folder\'s frame');
  const undo2 = page.locator('#toast button', { hasText: 'Undo' }).first();
  if (await undo2.count()) {
    await undo2.click();
    await wait(2500);
    ok(fs.existsSync(path.join(JOB, 'Calcs', 'Deck', 'Slab.calc.html')) && !fs.existsSync(path.join(JOB, 'Photos', 'Deck')) && inside(await frameOf('Deck'), await frameOf('Calcs')), 'Undo moves the folder back');
  } else ok(false, 'the folder move offers Undo');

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
  // the same canvas after a restart
  await wait(900);
  await app.close();
  ({ app, page } = await launch());
  page.on('pageerror', e => errors.push(e.message));
  await wait(2500);
  ok(await frames() === 3 && (await cards()).includes('frame:Deck') && (await cards()).includes('file:Slab') && inside(await box('pier.png'), await frameOf('Calcs')), 'after a restart everything is on the one canvas again: ' + JSON.stringify(await cards()));
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await app.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED', ROOT);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
