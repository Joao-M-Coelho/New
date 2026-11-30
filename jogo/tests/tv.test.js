// Testes do modo TV: uma página "TV" e vários "celulares" com toque emulado.
// Usa o transporte local (?net=local), mesmo protocolo do WebRTC.
// Uso: node tests/tv.test.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const serve = () => new Promise((res) => {
  const srv = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
    rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0, () => res(srv));
});
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(true); console.log('  ok   ' + name); }
  catch (e) { results.push(false); console.log('  FAIL ' + name + '\n       ' + e.message.split('\n')[0]); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const srv = await serve();
  const base = `http://localhost:${srv.address().port}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { navigator.vibrate = (p) => { (window.__buzz = window.__buzz || []).push(p); return true; }; });
  const errors = [];
  const tv = await ctx.newPage();
  tv.on('pageerror', (e) => errors.push('TV: ' + e.message));
  await tv.goto(base + '/index.html?net=local&gfx=2d');
  const T = (fn, a) => tv.evaluate(fn, a);
  const phones = [];
  async function phone() {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push('celular: ' + e.message));
    await p.setViewportSize({ width: 412, height: 915 });
    const url = await T(() => PP.remote.controllerURL());
    await p.goto(url);
    phones.push(p);
    return p;
  }
  const until = async (page, fn, arg, ms = 4000) => page.waitForFunction(fn, arg, { timeout: ms });
  async function touchHold(p, sel, ms) {
    const b = await p.locator(sel).boundingBox();
    const cdp = await ctx.newCDPSession(p);
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 7 }] });
    await p.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  async function drag(p, dx, dy, ms) {
    const z = await p.locator('#stick').boundingBox();
    const cdp = await ctx.newCDPSession(p);
    const x = z.x + z.width / 2, y = z.y + z.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 3 }] });
    for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 5, y: y + dy * i / 5, id: 3 }] });
    await p.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  console.log('\nPanela de Pressão — modo TV com celulares\n');
  await test('TV abre a sala com código e QR code', async () => {
    await tv.click('#btn-tv');
    await until(tv, () => PP.remote.ready);
    const info = await T(() => ({ code: document.getElementById('tv-code').textContent, qr: !!document.querySelector('#tv-qr svg'), vis: !document.getElementById('tv').hidden }));
    assert(/^[A-Z0-9]{4}$/.test(info.code) && info.qr && info.vis, JSON.stringify(info));
  });
  await test('quatro celulares entram como P1 a P4', async () => {
    for (let i = 0; i < 4; i++) { const p = await phone(); await until(p, (n) => document.getElementById('badge').textContent === 'P' + n, i + 1); }
    const n = await T(() => PP.remote.count());
    assert(n === 4, 'vagas ' + n);
    const names = await Promise.all(phones.map((p) => p.textContent('#name')));
    assert(names.join() === 'Bia,Tito,Nina,Zeca', names.join());
  });
  await test('quinto celular recebe "Sala cheia"', async () => {
    const p = await phone();
    await until(p, () => document.getElementById('msg-title').textContent === 'Sala cheia');
    await p.close(); phones.pop();
  });
  await test('celular mostra a sala e começa a partida pelo botão do celular', async () => {
    await until(phones[1], () => document.getElementById('msg-title').textContent === 'Na sala!');
    await phones[1].click('#msg-actions button.primary');
    await until(tv, () => PP.app.session && !PP.app.preview && PP.app.session.state === 'playing', null, 6000);
    const n = await T(() => PP.app.session.players.length);
    assert(n === 4, 'jogadores ' + n);
    await until(phones[0], () => document.getElementById('ov-msg').hidden);
  });
  await test('joystick do P3 move só o cozinheiro P3', async () => {
    const before = await T(() => PP.app.session.players.map((p) => [p.x, p.y]));
    await drag(phones[2], 0, 50, 500);
    await tv.waitForTimeout(150);
    const after = await T(() => PP.app.session.players.map((p) => [p.x, p.y]));
    const moved = after.map((a, i) => Math.hypot(a[0] - before[i][0], a[1] - before[i][1]) > 0.3);
    assert(moved.join() === 'false,false,true,false', 'moveram: ' + moved.join());
  });
  await test('botão Pegar do P1 pega tomate e vibra só o celular do P1', async () => {
    await Promise.all(phones.map((p) => p.evaluate(() => { window.__buzz = []; })));
    await T(() => { const p = PP.app.session.players[0]; Object.assign(p, { x: 1.5, y: 1.5, fx: 0, fy: -1, vx: 0, vy: 0 }); });
    await phones[0].tap('#b-pick');
    await until(tv, () => PP.app.session.players[0].held && PP.app.session.players[0].held.type === 'tomato');
    await tv.waitForTimeout(200);
    const buzz = await Promise.all(phones.map((p) => p.evaluate(() => (window.__buzz || []).filter((b) => b.length === 1 && b[0] === 12).length)));
    assert(buzz[0] >= 1 && buzz[1] === 0 && buzz[2] === 0, 'vibrações ' + buzz.join());
  });
  await test('botões do celular mudam de rótulo conforme a ação possível', async () => {
    await until(phones[0], () => document.getElementById('held-name').textContent === 'Tomate');
    await T(() => { const p = PP.app.session.players[0]; Object.assign(p, { x: 3.5, y: 1.5, fx: 0, fy: -1, vx: 0, vy: 0 }); });
    await until(phones[0], () => document.getElementById('l-pick').textContent === 'Soltar' && !document.getElementById('b-pick').classList.contains('off'));
    await T(() => { const p = PP.app.session.players[0]; Object.assign(p, { x: 9.5, y: 2.5, fx: 1, fy: 0, vx: 0, vy: 0 }); });
    await until(phones[0], () => document.getElementById('b-pick').classList.contains('off')); // tomato não vai na janela
    await T(() => { const p = PP.app.session.players[0]; Object.assign(p, { x: 3.5, y: 1.5, fx: 0, fy: -1, vx: 0, vy: 0 }); });
    await phones[0].tap('#b-pick');
    await until(phones[0], () => document.getElementById('l-use').textContent === 'Cortar' && document.getElementById('held-name').textContent === 'Mãos livres');
  });
  await test('segurar Usar no celular corta o ingrediente na tábua', async () => {
    await T(() => { const p = PP.app.session.players[0]; Object.assign(p, { x: 3.5, y: 1.5, fx: 0, fy: -1, vx: 0, vy: 0 }); });
    await touchHold(phones[0], '#b-use', 2400);
    const st = await T(() => PP.app.session.kitchen.tile(3, 0).item.state);
    assert(st === 'chopped', 'estado ' + st);
    await until(phones[0], () => document.getElementById('b-use').classList.contains('off'));
  });
  await test('Correr no celular dá o dash', async () => {
    await T(() => { const p = PP.app.session.players[1]; Object.assign(p, { x: 2.5, y: 4.5, fx: 1, fy: 0, vx: 0, vy: 0, dashCd: 0 }); });
    await phones[1].tap('#b-dash');
    await tv.waitForTimeout(250);
    const x = await T(() => PP.app.session.players[1].x);
    assert(x > 3.2, 'x ' + x);
  });
  await test('controle de videogame ligado no celular do P4 move, pega e pausa', async () => {
    const P = phones[3];
    await P.evaluate(() => {
      const mk = () => ({ id: 'Teste', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
      window.FAKE = [mk()]; navigator.getGamepads = () => window.FAKE;
    });
    await until(P, () => document.getElementById('stick-hint').textContent.includes('Controle'));
    const before = await T(() => PP.app.session.players.map((p) => [p.x, p.y]));
    await P.evaluate(() => { FAKE[0].axes[0] = 1; });
    await tv.waitForTimeout(500);
    await P.evaluate(() => { FAKE[0].axes[0] = 0; });
    await tv.waitForTimeout(200);
    const after = await T(() => PP.app.session.players.map((p) => [p.x, p.y]));
    const moved = after.map((a, i) => Math.hypot(a[0] - before[i][0], a[1] - before[i][1]) > 0.3);
    assert(moved.join() === 'false,false,false,true', 'moveram: ' + moved.join());
    await T(() => { const p = PP.app.session.players[3]; Object.assign(p, { x: 1.5, y: 1.5, fx: 0, fy: -1, vx: 0, vy: 0 }); if (p.held) p.held = null; });
    await P.evaluate(() => { FAKE[0].buttons[0].pressed = true; });
    await P.waitForTimeout(120);
    await P.evaluate(() => { FAKE[0].buttons[0].pressed = false; });
    await until(tv, () => PP.app.session.players[3].held && PP.app.session.players[3].held.type === 'tomato');
    await P.evaluate(() => { FAKE[0].buttons[9].pressed = true; });
    await until(tv, () => PP.app.session.paused);
    await P.evaluate(() => { FAKE[0].buttons[9].pressed = false; });
    await until(P, () => !document.getElementById('ov-msg').hidden);
    await P.evaluate(() => { FAKE[0].buttons[0].pressed = true; });
    await until(tv, () => !PP.app.session.paused);
    await P.evaluate(() => { FAKE[0].buttons[0].pressed = false; });
    await T(() => { const p = PP.app.session.players[3]; p.held = null; });
  });
  await test('pausa e continua pelo celular', async () => {
    await phones[3].click('#b-pause');
    await until(tv, () => PP.app.session.paused);
    await until(phones[2], () => document.getElementById('msg-title').textContent === 'Pausa');
    await phones[2].click('text=Continuar');
    await until(tv, () => !PP.app.session.paused);
  });
  await test('celular que cai pausa o jogo e volta para a mesma vaga', async () => {
    await phones[3].reload();
    await until(phones[3], () => document.getElementById('badge').textContent === 'P4', null, 6000);
    const st = await T(() => ({ paused: PP.app.session.paused, n: PP.remote.count(), slot: PP.remote.slots[3] && PP.remote.slots[3].online }));
    assert(st.paused && st.n === 4 && st.slot, JSON.stringify(st));
    await phones[3].click('text=Continuar');
    await until(tv, () => !PP.app.session.paused);
  });
  await test('fim da partida: celular mostra resultado e volta à sala', async () => {
    await T(() => { PP.app.session.timeLeft = 0.05; });
    await until(phones[0], () => document.getElementById('msg-title').textContent === 'Fim do turno!', null, 5000);
    await until(tv, () => !document.getElementById('results').hidden, null, 5000);
    await phones[0].click('text=Voltar à sala');
    await until(tv, () => !document.getElementById('tv').hidden && PP.app.preview);
    const n = await T(() => PP.remote.count());
    assert(n === 4, 'perdeu jogadores ao voltar à sala: ' + n);
  });
  await test('controle remoto da TV navega pelos botões com as setas', async () => {
    await T(() => document.getElementById('btn-tv-start').focus());
    await tv.keyboard.press('ArrowRight');
    const id = await T(() => document.activeElement.id);
    assert(id === 'btn-tv-level', 'foco em ' + id);
  });
  await test('jogar de novo pelo celular depois do resultado', async () => {
    await phones[0].click('#msg-actions button.primary');
    await until(tv, () => PP.app.session && !PP.app.preview && PP.app.session.state !== 'ended', null, 5000);
    await T(() => { PP.app.session.timeLeft = 0.05; });
    await until(phones[1], () => document.getElementById('msg-title').textContent === 'Fim do turno!', null, 5000);
    await phones[1].click('text=Jogar de novo');
    await until(tv, () => PP.app.session.state === 'playing' || PP.app.session.state === 'countdown', null, 5000);
    const n = await T(() => PP.app.session.players.length);
    assert(n === 4, 'jogadores ' + n);
  });
  await test('sair do modo TV avisa os celulares', async () => {
    await T(() => PP.UI.menu());
    await tv.click('#btn-tv-exit');
    await until(phones[0], () => document.getElementById('msg-title').textContent === 'Sala encerrada');
    const vis = await T(() => !document.getElementById('menu').hidden);
    assert(vis, 'menu principal não voltou');
  });
  await test('controle ligado na TV entra na sala junto com um celular', async () => {
    await T(() => { const mk = () => ({ id: 'TV pad', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }); window.FAKE = [mk()]; navigator.getGamepads = () => window.FAKE; });
    if (await T(() => document.getElementById('tv').hidden)) await tv.click('#btn-tv');
    await until(tv, () => PP.remote.ready);
    await T(() => { FAKE[0].buttons[0].pressed = true; });
    await until(tv, () => PP.remote.slots.some((s) => s && s.local));
    await T(() => { FAKE[0].buttons[0].pressed = false; });
    const p = await phone();
    await until(p, () => /^P\d$/.test(document.getElementById('badge').textContent));
    const slots = await T(() => PP.remote.slots.map((s) => s ? (s.local ? 'pad' : 'cel') : '-').join());
    await T(() => PP.UI.startTV());
    await until(tv, () => PP.app.session && !PP.app.preview && PP.app.session.state === 'playing', null, 6000);
    const before = await T(() => PP.app.session.players.map((q) => [q.x, q.y]));
    await T(() => { FAKE[0].axes[0] = 1; });
    await tv.waitForTimeout(500);
    await T(() => { FAKE[0].axes[0] = 0; });
    await tv.waitForTimeout(150);
    const after = await T(() => PP.app.session.players.map((q) => [q.x, q.y]));
    const moved = after.map((a, i) => Math.hypot(a[0] - before[i][0], a[1] - before[i][1]) > 0.3);
    const padIdx = await T(() => PP.remote.slots.findIndex((s) => s && s.local));
    assert(slots.split(',').filter((x) => x !== '-').length === 2 && moved.length === 2 && moved[padIdx] && !moved[1 - padIdx], JSON.stringify({ slots, moved, padIdx }));
  });
  await test('sem erros de JavaScript', async () => { assert(!errors.length, errors.join(' | ')); });

  await browser.close(); srv.close();
  const fail = results.filter((r) => !r).length;
  console.log(`\n${results.length - fail}/${results.length} testes passaram`);
  process.exit(fail ? 1 : 0);
})();
