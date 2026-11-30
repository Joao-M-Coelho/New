// Testes da campanha: todas as fases e as mecânicas de cada mundo.
// Uso: node tests/campaign.test.js
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(true); console.log('  ok   ' + name); }
  catch (e) { results.push(false); console.log('  FAIL ' + name + '\n       ' + e.message.split('\n')[0]); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const srv = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
    rsp.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(rsp);
  }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${srv.address().port}/index.html?test`);
  await page.addScriptTag({ path: path.join(__dirname, 'bot.js') });
  const ev = (fn, a) => page.evaluate(fn, a);
  const idx = (id) => ev((id) => PP.data.levels.findIndex((l) => l.id === id), id);
  // Começa uma fase sem robô, com entrada controlada pelo teste.
  const start = (id) => ev((id) => {
    const i = PP.data.levels.findIndex((l) => l.id === id);
    PP.app.start(i, 1, 3); const s = PP.app.session; window.IN = { mx: 0, my: 0, pick: false, use: false, dash: false };
    s.input = { forPlayer: () => window.IN }; for (let k = 0; k < 170; k++) s.update(1 / 60); return s.state;
  }, id);
  const step = (sec) => ev((sec) => { const s = PP.app.session; for (let k = 0; k < sec * 60; k++) s.update(1 / 60); }, sec);

  console.log('\nPanela de Pressão — campanha\n');
  const ids = await ev(() => PP.data.levels.map((l) => l.id));
  await test(`as ${ids.length} fases carregam, rodam e desenham sem erro`, async () => {
    const bad = await ev(() => {
      const out = [];
      PP.data.levels.forEach((l, i) => {
        try { PP.app.start(i, 2, 1); const s = PP.app.session; s.input = { forPlayer: () => ({ mx: 0, my: 0 }) }; for (let k = 0; k < 60 * 20; k++) s.update(1 / 60); PP.app.renderer.draw(s, false); if (s.state !== 'playing') out.push(l.id + ':' + s.state); }
        catch (e) { out.push(l.id + ':' + e.message); }
      });
      return out;
    });
    assert(!bad.length, bad.join(', '));
  });
  await test('hambúrguer: pão + carne grelhada montados no prato viram a receita', async () => {
    await start('1-3');
    const r = await ev(() => {
      const I = PP.items, plate = I.plate(), pan = I.container('pan'), meat = I.ingredient('meat');
      const okRaw = I.canAccept(pan, meat); meat.state = 'chopped'; const okChopped = I.canAccept(pan, meat);
      pan.contents.push('meat'); pan.cook = 5.1; const st = I.state(pan);
      I.addPart(plate, 'bun:whole'); I.pour(pan, plate);
      return { okRaw, okChopped, st, match: PP.recipes.match(plate.food), noJunk: I.canAddPart(plate, 'fried:potato') };
    });
    assert(!r.okRaw && r.okChopped && r.st === 'ready' && r.match === 'burger' && !r.noJunk, JSON.stringify(r));
  });
  await test('pizza: massa primeiro, assa no forno e vira Marguerita', async () => {
    const r = await ev(() => {
      const I = PP.items, tray = I.container('tray'), ing = (t) => Object.assign(I.ingredient(t), { state: 'chopped' });
      const tomatoFirst = I.canAccept(tray, ing('tomato'));
      for (const t of ['dough', 'tomato', 'cheese']) tray.contents.push(t);
      const partial = I.state({ ...tray, contents: ['dough', 'tomato'] });
      tray.cook = 9.1; const st = I.state(tray); const plate = I.plate(); I.pour(tray, plate);
      return { tomatoFirst, partial, st, match: PP.recipes.match(plate.food) };
    });
    assert(!r.tomatoFirst && r.partial === 'cooking' && r.st === 'ready' && r.match === 'pizza', JSON.stringify(r));
  });
  await test('esteira leva o item até o fim', async () => {
    await start('2-2');
    await ev(() => { PP.app.session.kitchen.tile(2, 2).item = PP.items.ingredient('meat'); });
    await step(8);
    const r = await ev(() => { const k = PP.app.session.kitchen; return { start: !!k.tile(2, 2).item, end: k.tile(8, 3).item && k.tile(8, 3).item.type }; });
    assert(!r.start && r.end === 'meat', JSON.stringify(r));
  });
  await test('ponte fecha com aviso, resgata quem está em cima e reabre', async () => {
    await start('2-1');
    await ev(() => { const p = PP.app.session.players[0]; p.x = 6.5; p.y = 2.5; });
    const t0 = await ev(() => PP.app.session.dyn.g.t);
    await step(t0 - 1);
    const warn = await ev(() => PP.app.session.kitchen.tile(6, 2).warn);
    await step(1.2);
    const r = await ev(() => { const s = PP.app.session, p = s.players[0]; return { type: s.kitchen.tile(6, 2).type, onVoid: s.kitchen.tile(Math.floor(p.x), Math.floor(p.y)).type }; });
    await step(7.5);
    const back = await ev(() => PP.app.session.kitchen.tile(6, 2).type);
    assert(warn && r.type === 'void' && r.onVoid === 'floor' && back === 'floor', JSON.stringify({ warn, ...r, back }));
  });
  await test('portal leva ao par e não volta na hora', async () => {
    await start('4-1');
    await ev(() => { const p = PP.app.session.players[0]; p.x = 2.5; p.y = 1.6; window.IN.my = 1; });
    await step(0.4);
    await ev(() => { window.IN.my = 0; });
    await step(0.5);
    const pos = await ev(() => { const p = PP.app.session.players[0]; return [Math.floor(p.x), Math.floor(p.y)]; });
    assert(pos[0] >= 8, 'não atravessou: ' + pos);
  });
  await test('gelo: o cozinheiro escorrega depois de soltar o controle', async () => {
    const slide = async (id, x, y) => {
      await start(id);
      await ev(([x, y]) => { const p = PP.app.session.players[0]; p.x = x; p.y = y; p.vx = p.vy = 0; window.IN.mx = 1; }, [x, y]);
      await step(0.5); await ev(() => { window.IN.mx = 0; });
      const a = await ev(() => PP.app.session.players[0].x); await step(1);
      return (await ev(() => PP.app.session.players[0].x)) - a;
    };
    const ice = await slide('3-3', 1.5, 1.5), normal = await slide('1-1', 2.5, 1.5);
    assert(ice > normal + 0.4, `gelo ${ice.toFixed(2)} vs normal ${normal.toFixed(2)}`);
  });
  await test('carro empurra quem está na pista, sem derrubar o item', async () => {
    await start('5-2');
    await ev(() => { const s = PP.app.session, p = s.players[0]; p.x = 6.5; p.y = 3.5; p.held = PP.items.ingredient('meat'); s.cars.push({ x: 5.2, y: 3.5, dir: 1, speed: 5, len: 1.6, color: '#f00' }); });
    await step(0.3);
    const r = await ev(() => { const p = PP.app.session.players[0]; return { row: Math.floor(p.y), held: p.held && p.held.type }; });
    assert(r.row !== 3 && r.held === 'meat', JSON.stringify(r));
  });
  await test('extintor pode ser pego de um balcão em chamas', async () => {
    await start('1-2');
    await ev(() => { const s = PP.app.session, t = s.kitchen.tile(6, 3); PP.stations.ignite(s, t); const p = s.players[0]; Object.assign(p, { x: 6.5, y: 2.5, fx: 0, fy: 1 }); window.IN.pick = true; });
    await step(1 / 60); await ev(() => { window.IN.pick = false; });
    const h = await ev(() => PP.app.session.players[0].held);
    assert(h && h.kind === 'extinguisher', 'não pegou');
  });
  await test('fase secreta libera pela condição (combo x4 na 1-2 libera 1-S)', async () => {
    const r = await ev(() => {
      localStorage.clear(); PP.save.load();
      const i = PP.data.levels.findIndex((l) => l.id === '1-S');
      const before = PP.UI.unlocked(i);
      PP.save.submit('1-2', 1, 100, 1, { combo: 4, delivered: 5 });
      return { before, after: PP.UI.unlocked(i), next: PP.UI.unlocked(i + 1) };
    });
    assert(!r.before && r.after && !r.next, JSON.stringify(r));
  });
  await test('robôs completam pedidos em todas as fases sem perder pratos nem recipientes', async () => {
    const bad = [];
    for (let i = 0; i < ids.length; i++) {
      const r = await ev((i) => {
        const run = (n) => { const r = playWithBots(n, 1, { level: i }); return r; };
        let r = run(1); if (r.stats.delivered < 1) r = run(2);
        const def = PP.data.levels[i], k = new PP.Kitchen(def);
        const conts = k.all().filter((t) => t.item && t.item.kind === 'container').length;
        return { d: r.stats.delivered, plates: r.plates, wantPlates: def.plates, pots: r.pots, wantPots: conts };
      }, i);
      if (r.d < 1 || r.plates !== r.wantPlates || r.pots !== r.wantPots) bad.push(ids[i] + ' ' + JSON.stringify(r));
    }
    assert(!bad.length, bad.join(' | '));
  });
  await test('versus: arenas equilibradas (1x1 com robôs) e placar final com vencedor', async () => {
    for (let ai = 0; ai < 2; ai++) {
      const r = await ev((ai) => {
        PP.app.mode = 'versus'; PP.app.arenaIndex = ai; PP.app.start(0, 2, 2);
        const s = PP.app.session, bots = s.players.map((_, i) => new TestBot(s, i, {})); s.input = { forPlayer: (i) => bots[i].out };
        for (let f = 0; f < 60 * 190 && s.state !== 'ended'; f++) { bots.forEach((b) => b.tick()); s.update(1 / 60); }
        PP.app.mode = 'campaign';
        return { a: s.teams[0].score, b: s.teams[1].score, da: s.teams[0].stats.delivered, db: s.teams[1].stats.delivered, plates: s.countPlates(), ended: s.state };
      }, ai);
      assert(r.ended === 'ended' && r.da >= 5 && r.db >= 5 && r.plates === 6, JSON.stringify(r));
      assert(Math.abs(r.a - r.b) <= Math.max(r.a, r.b) * 0.25, 'desequilibrado ' + JSON.stringify(r));
    }
    await page.waitForTimeout(50);
    const title = await ev(() => document.getElementById('res-title').textContent);
    assert(/venceu|Empate/.test(title), 'título ' + title);
  });
  await test('mira: entre a caixa e o balcão, segurando tomate, solta no balcão', async () => {
    await start('1-1');
    await ev(() => { const s = PP.app.session, p = s.players[0]; Object.assign(p, { x: 1.9, y: 1.35, fx: 0, fy: -1, vx: 0, vy: 0 }); p.held = PP.items.ingredient('tomato'); window.IN.pick = true; });
    await step(1 / 60); await ev(() => { window.IN.pick = false; });
    const r = await ev(() => { const s = PP.app.session; return { held: !!s.players[0].held, counter: s.kitchen.tile(2, 0).item && s.kitchen.tile(2, 0).item.type }; });
    assert(!r.held && r.counter === 'tomato', JSON.stringify(r));
  });
  await test('mira: na borda do bloco, encostado na bancada, alcança a da frente', async () => {
    await start('1-1');
    const r = await ev(() => { const s = PP.app.session, p = s.players[0]; Object.assign(p, { x: 3.03, y: 1.31, fx: 0.15, fy: -0.99 }); const t = PP.interaction.pickTarget(p, s); return t && [t.x, t.y, t.type]; });
    assert(r && r[1] === 0 && (r[0] === 3 || r[0] === 2), JSON.stringify(r));
  });
  await test('gráficos 3D: todas as fases e arenas montam e desenham (com e sem modo leve)', async () => {
    for (const q of ['', '&gfx=low']) {
      const pg = await browser.newPage({ viewport: { width: 960, height: 540 } });
      const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
      await pg.goto(`http://localhost:${srv.address().port}/index.html?test&gfx=3d${q}`);
      await pg.addScriptTag({ path: path.join(__dirname, 'bot.js') });
      const r = await pg.evaluate(() => {
        const app = PP.app;
        if (!app.has3d) return { skip: true };
        const bad = [];
        const run = (i) => {
          app.start(i, 4, 5); const s = app.session;
          const bots = s.players.map((_, j) => new TestBot(s, j, {}));
          s.input = { forPlayer: (j) => bots[j].out };
          for (let k = 0; k < 60 * 25; k++) { bots.forEach((b) => b.tick()); s.update(1 / 60); if (k % 500 === 0) { app.render(); app.r3d.gl.getContext().finish(); } }
          app.render();
          const r3 = app.r3d, calls = r3.gl.info.render.calls;
          if (app.renderer !== r3 || calls < 5 || calls > 160) bad.push(s.def.id + ':' + calls);
        };
        PP.data.levels.forEach((_, i) => run(i));
        app.mode = 'versus'; PP.data.arenas.forEach((_, a) => { app.arenaIndex = a; run(0); }); app.mode = 'campaign';
        return { bad, n: app.r3d.items.size };
      });
      await pg.close();
      if (r.skip) { console.log('       (sem WebGL neste navegador: teste pulado)'); return; }
      assert(!errs.length && !r.bad.length, errs.join(' | ') + ' ' + JSON.stringify(r));
    }
  });
  await test('sem erros de JavaScript', async () => { assert(!errors.length, errors.join(' | ')); });
  await browser.close(); srv.close();
  const fail = results.filter((r) => !r).length;
  console.log(`\n${results.length - fail}/${results.length} testes passaram`);
  process.exit(fail ? 1 : 0);
})();
