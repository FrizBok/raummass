// Browser-Test mit simuliertem Laser: node test/browser.cjs [Bildordner]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), out = process.argv[2];
(async () => {
  const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, s) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url.split('?')[0]); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': T[path.extname(f)] || 'text/plain' }); s.end(fs.readFileSync(f)); }).listen(0);
  const url = `http://localhost:${srv.address().port}/`, br = await chromium.launch();
  let jsonFile; const errs = [], page = await br.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, acceptDownloads: true });
  page.setDefaultTimeout(6000); page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(() => {
    const L = {}, ch = { uuid: '02a6c0d1-0451-4000-b000-fb3210111989', properties: { write: true, indicate: true }, addEventListener: (_, f) => L.f = f, startNotifications: async () => {}, writeValueWithResponse: async b => (window.sent ??= []).push([...b]) };
    const dev = { name: 'Bosch GLM100-25C x1234', addEventListener: (_, f) => L.lost = f, gatt: { connect: async () => { window.conns = (window.conns || 0) + 1; return { getPrimaryService: async u => { if (!u.startsWith('02a6c0d0')) throw undefined; return { uuid: u, getCharacteristics: async () => [ch] }; } }; }, disconnect() {} } };
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async o => { window.req = o; return dev; } } });
    let id = 0; window.lost = () => L.lost();
    window.shot = (v, mode = 1) => { const d = new Uint8Array(16), w = new DataView(d.buffer); d[0] = mode << 2 | 2; w.setUint16(2, ++id, true); w.setFloat32(4, v, true); L.f({ target: { value: new DataView(RM.frame(0x55, [...d]).buffer) } }); };
  });
  const snap = async n => out && page.screenshot({ path: path.join(out, n + '.png') });
  const click = s => page.click(s), txt = s => page.innerText(s), store = () => page.evaluate(() => JSON.parse(localStorage['raummass.v1'])[0]);
  await page.goto(url); await snap('1-liste');
  await click('[data-do=newproject]'); await page.fill('#askv', 'Stadthalle <b>Test</b>'); await click('[data-do=ok]');
  await click('[data-new=rect]');
  await click('#laser'); await snap('2-laser'); await click('[data-do=connect]'); await page.waitForSelector('#laser[data-s=on]');
  assert.deepEqual(await page.evaluate(() => window.sent[0]), [0xc0, 0x55, 2, 1, 0, 0x1a]);
  await page.evaluate(() => { shot(12.43); }); assert.match(await txt('#target'), /Wand 2/);
  await page.evaluate(() => { shot(3, 2); shot(1, 63); shot(9.1); }); assert.match(await txt('#target'), /Raumhöhe/);
  await page.evaluate(() => shot(4.2)); await snap('3-raum');
  await click('[data-tab=open]'); await click('[data-add=door]'); await page.selectOption('[data-owall="0"]', '2'); await page.evaluate(() => shot(1.01));
  await click('[data-tab=stage]'); await click('[data-do=stage]'); await page.evaluate(() => { shot(8); shot(4); shot(0.8); });
  await click('[data-stair="0"]'); await click('[data-stair="0"]'); await snap('4-buehne');
  let a = (await store()).areas[0]; assert.deepEqual([a.stages[0].w, a.stages[0].d, a.stages[0].h, a.room.openings[0].w, a.room.walls[2].len], [8, 4, 0.8, 1.01, null]);
  // Bühne ziehen, dann rückgängig
  const b = await page.locator('#cv').boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height * 0.36;
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 30, cy + 40, { steps: 5 }); await page.mouse.up();
  a = (await store()).areas[0]; assert.ok(a.stages[0].y > 0.5, 'Bühne verschoben: ' + a.stages[0].y);
  await click('#undo'); assert.equal((await store()).areas[0].stages[0].y, null);
  await click('#mode'); await page.waitForTimeout(100); await snap('5-3d'); await click('#mode');
  // Handeingabe mit Komma, Widerspruch, Unsinn
  await click('[data-tab=room]'); await page.fill('[data-in="room.walls.2.len"]', '12,60'); await page.keyboard.press('Enter');
  assert.match(await txt('#warn'), /passen nicht/);
  await page.fill('[data-in="room.walls.2.len"]', 'abc'); await page.keyboard.press('Enter'); assert.equal((await store()).areas[0].room.walls[2].len, 12.6);
  await page.check('[data-skew]'); assert.ok((await store()).areas[0].room.diags.length === 1); await snap('6-schief');
  await click('#undo'); await click('#undo'); assert.equal((await store()).areas[0].room.walls[2].len, null);
  // Objekte, Fotos, Notiz, Logo
  const pick = async (sel, file) => { const [c] = await Promise.all([page.waitForEvent('filechooser'), click(sel)]); await c.setFiles(file); };
  await click('[data-tab=obj]'); await click('[data-do=object]'); await page.evaluate(() => shot(2.2)); await click('[data-oturn="0"]'); await click('[data-ocopy="0"]');
  await page.selectOption('#okind', 'speaker'); await click('[data-do=object]');
  a = (await store()).areas[0]; assert.deepEqual([a.objects.length, a.objects[0].w, a.objects[1].rot], [3, 2.2, 45]); await snap('6b-objekte');
  await click('#mode'); await page.waitForTimeout(100); await snap('6c-objekte3d'); await click('#mode');
  await click('[data-tab=photo]'); await pick('[data-do=photo]', path.join(root, 'icon-512.png')); await page.waitForSelector('[data-out=photo]'); await page.waitForTimeout(200);
  await page.mouse.move(b.x + 130, b.y + 90); await page.mouse.down(); await page.mouse.move(b.x + 250, b.y + 95, { steps: 4 }); await page.mouse.up();
  await page.evaluate(() => shot(3.21)); await page.fill('#note', 'Strom links, Zufahrt über Hof'); await click('#title'); await click('[data-do=close]');
  a = (await store()).areas[0]; assert.equal(a.photos[0].marks[0].len, 3.21); assert.match(a.note, /Zufahrt/); assert.match(a.sheet[0].label, /Foto 1, Maß 1/); await snap('6d-foto');
  await click('[data-tab=out]'); await pick('[data-do=logo]', path.join(root, 'icon-192.png')); await page.waitForSelector('.logo');
  await click('[data-tab=photo]'); { const [d] = await Promise.all([page.waitForEvent('download'), click('[data-out=photo]')]); assert.match(d.suggestedFilename(), /jpg$/); if (out) fs.copyFileSync(await d.path(), path.join(out, 'foto.jpg')); }
  // Export
  await click('[data-tab=out]'); await snap('7-export');
  for (const [k, sig] of [['pdf', '%PDF'], ['pdfall', '%PDF'], ['png', '\x89PNG'], ['dxf', '0\r\nSEC'], ['csv', '\xef\xbb\xbf'], ['json', '{']]) {
    await page.evaluate(() => { navigator.canShare = undefined; });
    const [d] = await Promise.all([page.waitForEvent('download'), click(`[data-out=${k}]`)]), f = fs.readFileSync(await d.path()); if (k === 'json') jsonFile = f;
    assert.ok(f.toString('latin1').startsWith(sig), k); if (out) fs.copyFileSync(await d.path(), path.join(out, 'export-' + k + '-' + d.suggestedFilename()));
  }
  // Verbindungsabbruch: verbindet sich selbst neu
  await page.evaluate(() => lost()); await page.waitForFunction(() => window.conns === 2, null, { timeout: 5000 }); await page.waitForSelector('#laser[data-s=on]');
  // Freie Form
  await click('#areas [data-do=add]'); await click('[data-new=free]'); const g = await page.locator('#grid').boundingBox(), u = g.width / 16;
  for (const [x, y] of [[2, 2], [12, 2], [12, 8], [8, 12], [2, 12]]) await page.mouse.click(g.x + x * u, g.y + y * u);
  await snap('8-frei'); await click('[data-do=freeok]'); assert.equal((await store()).areas[1].room.walls.length, 5); await snap('9-frei');
  await click('#areas [data-do=add]'); await click('[data-new=stage]'); await snap('10-nurbuehne');
  await click('#areas [data-do=add]'); await click('[data-new=roof]'); await page.evaluate(() => { shot(6); shot(5); shot(2.5); shot(1); shot(1.5); shot(0.8); shot(1.7); });
  { const r = (await store()).areas.at(-1).room; assert.deepEqual([r.height, r.walls[0].slope, r.walls[2].slope], [2.5, { knee: 1, run: 1.5 }, { knee: 0.8, run: 1.7 }]); }
  await page.waitForTimeout(2800); await snap('13-dach'); await click('#mode'); await snap('14-dach3d'); await click('#mode'); await click('[data-tab=out]'); await snap('15-dachwerte'); await click('[data-tab=room]');
  await click('[data-tab=open]'); await click('[data-addroof=dormer]'); await page.evaluate(() => { shot(2); shot(2.2); shot(0.8); }); await page.fill('[data-in="room.roofs.0.winW"]', '1,4'); await page.keyboard.press('Enter'); await page.fill('[data-in="room.roofs.0.winH"]', '1,0'); await page.keyboard.press('Enter');
  await click('[data-addroof=skylight]'); await page.selectOption('[data-rwall="1"]', '2'); await page.evaluate(() => { shot(0.78); shot(1.18); shot(1.1); shot(1); });
  await click('[data-addroof=dormer]'); await page.selectOption('[data-rwall="2"]', '2'); await page.selectOption('[data-rform="2"]', 'gable'); await page.fill('[data-in="room.roofs.2.off"]', '3,4'); await page.keyboard.press('Enter');
  { const f = (await store()).areas.at(-1).room.roofs; assert.deepEqual([f[0].w, f[0].h, f[0].off, f[0].winW, f[1].sill, f[1].wall, f[2].roof], [2, 2.2, 0.8, 1.4, 1.1, 2, 'gable']); }
  await page.waitForTimeout(2700); await snap('16-gaube'); await click('#mode'); await snap('17-gaube3d'); await click('#mode'); await click('[data-tab=room]');
  await click('[data-dslope="2"]'); assert.equal((await store()).areas.at(-1).room.roofs.length, 1); await click('[data-do=slope]'); assert.ok((await store()).areas.at(-1).room.walls[1].slope);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#title b').length), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'keine Querbreite');
  // Neu laden: alles noch da. Großer Schirm.
  await page.reload(); assert.equal(await page.locator('[data-open]').count(), 1);
  await page.setViewportSize({ width: 1280, height: 800 }); await click('[data-open]'); await snap('11-desktop');
  await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(100); await snap('12-dunkel');
  // Projektdatei auf einem anderen Gerät laden: Foto kommt mit
  { const cx = await br.newContext(), q = await cx.newPage(); q.on('pageerror', e => errs.push('Laden: ' + e.message)); await q.goto(url); const [c] = await Promise.all([q.waitForEvent('filechooser'), q.click('[data-do=import]')]); await c.setFiles({ name: 'p.json', mimeType: 'application/json', buffer: jsonFile }); await q.click('[data-tab=photo]');
    assert.equal(await q.evaluate(async () => RM.isJpeg(await RM.img.get(JSON.parse(localStorage['raummass.v1'])[0].areas[0].photos[0].img))), true); await cx.close(); }
  // Einzeldatei, direkt geöffnet
  if (fs.existsSync(path.join(root, 'dist/raummass.html'))) { const p2 = await br.newPage(); p2.on('pageerror', e => errs.push('Einzeldatei: ' + e.message)); await p2.goto('file://' + path.join(root, 'dist/raummass.html')); assert.equal(await p2.innerText('h1'), 'Raummaß'); console.log('file:// sicherer Kontext:', await p2.evaluate(() => isSecureContext)); }
  assert.deepEqual(errs, []); console.log('Browser-Test bestanden'); await br.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
