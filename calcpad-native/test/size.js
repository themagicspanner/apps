// Cards can be made bigger or smaller by their bottom right corner, and put back
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const APP = path.join(__dirname, '..');
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'cps-'));
const JOB = path.join(ROOT, 'Job 9');
fs.mkdirSync(JOB);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#cde"/><circle cx="150" cy="100" r="60" fill="#36c"/></svg>';
fs.writeFileSync(path.join(JOB, 'sketch.svg'), SVG);
fs.writeFileSync(path.join(JOB, 'plan.svg'), SVG);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const launch = () => electron.launch({
  ...(process.env.CP_EXE ? { executablePath: process.env.CP_EXE, args: ['--no-sandbox'] } : { executablePath: require(path.join(APP, 'node_modules/electron')), args: [APP, '--no-sandbox'] }),
  env: { ...process.env, XDG_CONFIG_HOME: path.join(ROOT, 'cfg'), CANVAS_USER_DATA: path.join(ROOT, 'cfg', 'Canvas') }
});
const meta = () => JSON.parse(fs.readFileSync(path.join(JOB, '.calcpad.json'), 'utf8'));
(async () => {
  let app = await launch();
  let page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(1500);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, JOB);
  await page.click('[data-act="openFolder"]');
  await wait(1200);
  await page.click('.cv-pane button:has-text("New calc")');
  await page.fill('dialog[open] input', 'Slab');
  await page.keyboard.press('Enter');
  await page.waitForSelector('body:not(.canvas-mode)');
  await page.keyboard.type('a = 2 m');
  await wait(1800);
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.canvas-mode');
  await wait(800);
  await page.click('.cv-pane button:has-text("Fit")');
  await wait(800);
  const card = name => page.locator('#cvPane .wtc-card', { has: page.locator('.wtc-name', { hasText: name }) });
  const box = async name => { const b = await card(name).boundingBox(); return { w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.x), y: Math.round(b.y) }; };
  const zoom = name => card(name).locator('.wtc-body').evaluate(b => b.style.zoom || '1');
  // drag the corner of a card by (dx, dy) on screen
  async function pull(name, dx, dy) {
    await card(name).hover();
    const g = await card(name).locator('.cv-size').boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2 + dx / 2, g.y + g.height / 2 + dy / 2, { steps: 4 });
    await page.mouse.move(g.x + g.width / 2 + dx, g.y + g.height / 2 + dy, { steps: 4 });
    await page.mouse.up();
    await wait(900);
  }
  ok(await page.locator('#cvPane .wtc-card > .cv-size').count() === 3, 'each card has a corner to size it by');
  const p0 = await box('sketch.svg'), c0 = await box('Slab'), o0 = await box('plan.svg');
  await pull('sketch.svg', p0.w * 0.6, p0.h * 0.6);
  const p1 = await box('sketch.svg');
  ok(p1.w > p0.w * 1.4 && p1.h > p0.h * 1.3 && p1.x === p0.x && p1.y === p0.y, `dragging the corner out makes a picture's card bigger, top left staying put: ${JSON.stringify(p0)} -> ${JSON.stringify(p1)}`);
  ok(Number(await zoom('sketch.svg')) > 1.4, 'what is in the card is drawn larger: ' + await zoom('sketch.svg'));
  const o1 = await box('plan.svg');
  ok(o1.w === o0.w && o1.h === o0.h, 'other cards keep their size');
  await pull('Slab', -c0.w * 0.4, -c0.h * 0.4);
  const c1 = await box('Slab');
  ok(c1.w < c0.w * 0.75 && c1.h < c0.h, `dragging it in makes a calc's card smaller: ${JSON.stringify(c0)} -> ${JSON.stringify(c1)}`);
  await wait(1500);
  let m = meta();
  ok(m.images['sketch.svg'].size > 1.4 && m.calcs['Slab.calc.html'].size < 0.75 && !(m.images['plan.svg'] || {}).size, 'the sizes are kept in the layout file: ' + JSON.stringify({ i: m.images, c: m.calcs['Slab.calc.html'].size }));
  // the canvas is drawn again while a corner is being dragged: the card keeps the dragged size
  {
    await card('plan.svg').hover();
    const g = await card('plan.svg').locator('.cv-size').boundingBox(), sx = g.x + g.width / 2, sy = g.y + g.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 60, sy + 45, { steps: 4 });
    const z1 = Number(await zoom('plan.svg'));
    await page.evaluate(() => CanvasView.refresh());
    await wait(300);
    const z2 = Number(await zoom('plan.svg'));
    await page.mouse.move(sx + 90, sy + 70, { steps: 3 });
    const z3 = Number(await zoom('plan.svg'));
    await page.mouse.move(sx, sy, { steps: 4 });
    await page.mouse.up();
    await wait(900);
    ok(z1 > 1.1 && z2 === z1 && z3 > z2, `a card being sized does not jump back when the canvas is drawn again: ${z1}, ${z2}, ${z3}`);
    ok((await zoom('plan.svg')) === '1', 'dragged back to where it started, it is its usual size again: ' + await zoom('plan.svg'));
  }
  // the limits
  await pull('Slab', -3000, -3000);
  ok(Math.abs(Number(await zoom('Slab')) - 0.3) < 0.011, 'a card cannot be made vanishingly small: ' + await zoom('Slab'));
  // close and open again
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  page.on('pageerror', e => errors.push(e.message));
  await page.waitForLoadState('load');
  await wait(2500);
  await page.click('.cv-pane button:has-text("Fit")');
  await wait(800);
  ok(Number(await zoom('sketch.svg')) > 1.4 && Number(await zoom('Slab')) < 0.4 && (await zoom('plan.svg')) === '1', 'the sizes are there after the app is opened again');
  // back to the default: double-click the corner
  const q0 = await box('plan.svg'), q1 = await box('sketch.svg');
  await card('sketch.svg').hover();
  await card('sketch.svg').locator('.cv-size').dblclick();
  await wait(900);
  const q2 = await box('sketch.svg');
  ok((await zoom('sketch.svg')) === '1' && Math.abs(q2.w - q0.w) <= 2 && q2.w < q1.w, `a double-click on the corner puts the default size back: ${JSON.stringify(q1)} -> ${JSON.stringify(q2)}`);
  // …or the card's menu
  await card('plan.svg').locator('.wtc-menu-btn').click();
  await wait(300);
  ok(await page.locator('.wtc-menu button:has-text("Default size"), [role="menu"] :text("Default size")').count() === 0, 'a card at its usual size is not offered Default size');
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 300);
  await card('Slab').locator('.wtc-menu-btn').click();
  await wait(300);
  await page.locator('text="Default size"').click();
  await wait(900);
  ok((await zoom('Slab')) === '1', 'Default size in the menu puts a calc back too');
  await wait(1500);
  m = meta();
  ok(!((m.images || {})['sketch.svg'] || {}).size && !m.calcs['Slab.calc.html'].size, 'and the layout file no longer holds a size: ' + JSON.stringify(m.images) + ' ' + JSON.stringify(m.calcs['Slab.calc.html']));
  if (process.env.SHOT) {
    await pull('plan.svg', 250, 200);
    await pull('Slab', -200, -100);
    await page.click('.cv-pane button:has-text("Tidy")').catch(() => {});
    await wait(400);
    if (await page.locator('dialog[open]').count()) await page.keyboard.press('Enter');
    await wait(600);
    await page.click('.cv-pane button:has-text("Fit")');
    await wait(800);
    await page.screenshot({ path: process.env.SHOT });
  }
  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await app.close();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
