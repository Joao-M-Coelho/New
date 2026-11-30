// Testes de ponta a ponta: roda o jogo no Chromium e joga com eventos de teclado reais.
// Uso: node tests/game.test.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
function serve() {
  return new Promise((res) => {
    const srv = http.createServer((req, rsp) => {
      const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(rsp);
    }).listen(0, () => res(srv));
  });
}

const results = [];
async function test(name, fn) {
  try { await fn(); results.push([true, name]); console.log('  ok   ' + name); }
  catch (e) { results.push([false, name, e.message]); console.log('  FAIL ' + name + '\n       ' + e.message); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }

(async () => {
  const srv = await serve();
  const url = `http://localhost:${srv.address().port}/index.html?test`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);

  const ev = (fn, arg) => page.evaluate(fn, arg);
  const advance = (s) => ev((s) => PP.app.advance(s), s);
  const tap = async (key, pi = 0) => { await page.keyboard.press(key); await advance(1 / 30); };
  const hold = async (key, secs) => { await page.keyboard.down(key); await advance(secs); await page.keyboard.up(key); await advance(1 / 60); };
  // Posiciona o cozinheiro (atalho de teste para não depender de rotas a pé).
  const place = (pi, x, y, fx, fy) => ev(([pi, x, y, fx, fy]) => { const p = PP.app.session.players[pi]; Object.assign(p, { x, y, fx, fy, vx: 0, vy: 0 }); }, [pi, x, y, fx, fy]);
  const state = () => ev(() => {
    const s = PP.app.session, k = s.kitchen;
    const t = (x, y) => k.tile(x, y);
    return {
      state: s.state, score: s.score, timeLeft: s.timeLeft, orders: s.orders.list.map((o) => ({ r: o.recipe, left: o.left })), combo: s.orders.combo,
      held: s.players.map((p) => p.held && JSON.parse(JSON.stringify(p.held))),
      pos: s.players.map((p) => ({ x: p.x, y: p.y })),
      board: k.of('board')[0].item && JSON.parse(JSON.stringify(k.of('board')[0].item)),
      pot1: JSON.parse(JSON.stringify(k.of('stove')[0].item)), pot2: JSON.parse(JSON.stringify(k.of('stove')[1].item)),
      rack: k.of('rack')[0].clean, sink: k.of('sink')[0].dirty, ret: k.of('return')[0].dirty, returns: s.returns.length,
      plates: s.countPlates(), pots: s.countPots(), stats: s.stats,
    };
  });
  const start = async (players = 1, seed = 7) => {
    await ev(([n, seed]) => { PP.UI.players = n; PP.UI.start(); PP.app.start(0, n, seed); }, [players, seed]);
    await advance(2.8); // contagem regressiva
  };

  // Atalhos de rotina usados em vários testes
  async function chopTomatoInto(stoveX) {
    await place(0, 1.5, 1.5, 0, -1); await tap('Space');           // pega tomate na caixa (1,0)
    await place(0, 3.5, 1.5, 0, -1); await tap('Space');           // coloca na tábua (3,0)
    await hold('KeyE', 2.2);                                       // corta
    await tap('Space');                                            // pega cortado
    await place(0, stoveX + 0.5, 1.5, 0, -1); await tap('Space');  // põe na panela
  }

  console.log('\nPanela de Pressão — testes da fase 1-1\n');
  await start(1);

  await test('01 movimento: o cozinheiro anda nas 4 direções', async () => {
    await place(0, 1.5, 4.5, 0, 1);
    const a = (await state()).pos[0];
    await hold('KeyD', 0.3); const b = (await state()).pos[0];
    await hold('KeyS', 0.3); const c = (await state()).pos[0];
    await hold('KeyA', 0.3); const d = (await state()).pos[0];
    await hold('KeyW', 0.3); const e = (await state()).pos[0];
    assert(b.x > a.x + 0.8, `direita: ${a.x}→${b.x}`); assert(c.y > b.y + 0.5, `baixo: ${b.y}→${c.y}`);
    assert(d.x < c.x - 0.8, `esquerda: ${c.x}→${d.x}`); assert(e.y < d.y - 0.5, `cima: ${d.y}→${e.y}`);
  });
  await test('01b diagonal tem a mesma velocidade que reta', async () => {
    await place(0, 1.5, 1.5, 0, 1);
    await page.keyboard.down('KeyD'); await page.keyboard.down('KeyS'); await advance(0.25);
    await page.keyboard.up('KeyD'); await page.keyboard.up('KeyS');
    const sp = await ev(() => { const p = PP.app.session.players[0]; return Math.hypot(p.vx, p.vy); });
    assert(sp < PP_SPEED() * 1.02, 'velocidade diagonal ' + sp);
    await advance(0.3);
    function PP_SPEED() { return 4.6; }
  });
  await test('02 colisão: não atravessa balcões nem paredes', async () => {
    await place(0, 5.5, 1.5, 0, -1); await hold('KeyW', 1.5);
    let p = (await state()).pos[0]; assert(p.y >= 1.29, 'entrou no balcão de cima: y=' + p.y);
    await place(0, 5.5, 2.5, 0, 1); await hold('KeyS', 1.5);
    p = (await state()).pos[0]; assert(p.y <= 2.71, 'entrou na ilha: y=' + p.y);
    await place(0, 1.5, 4.5, -1, 0); await hold('KeyA', 1.5);
    p = (await state()).pos[0]; assert(p.x >= 1.29, 'entrou na parede: x=' + p.x);
    await place(0, 8.5, 5.5, 1, 1); await page.keyboard.down('KeyD'); await page.keyboard.down('KeyS'); await advance(1.5);
    await page.keyboard.up('KeyD'); await page.keyboard.up('KeyS'); await advance(0.05);
    p = (await state()).pos[0]; assert(p.x <= 9.71 && p.y <= 5.71, `canto: ${p.x},${p.y}`);
  });
  await test('02b dash (Shift) acelera e respeita colisão', async () => {
    await place(0, 2.5, 4.5, 1, 0); await tap('ShiftLeft');
    const p = (await state()).pos[0];
    await advance(0.5);
    const q = (await state()).pos[0];
    assert(q.x > p.x + 0.4 && q.x <= 9.71, 'dash x=' + q.x);
  });
  await test('03 pega ingrediente na caixa', async () => {
    await place(0, 1.5, 1.5, 0, -1); await tap('Space');
    const s = await state();
    assert(s.held[0] && s.held[0].kind === 'ingredient' && s.held[0].type === 'tomato' && s.held[0].state === 'whole', JSON.stringify(s.held[0]));
  });
  await test('03b não pega outro com as mãos ocupadas', async () => {
    await tap('Space');
    const s = await state(); assert(s.held[0].kind === 'ingredient', 'mão');
  });
  await test('04 coloca em balcão vazio e pega de volta', async () => {
    await place(0, 2.5, 1.5, 0, -1); await tap('Space'); // balcão (2,0)
    let s = await state(); assert(!s.held[0], 'ainda segurando');
    const onCounter = await ev(() => PP.app.session.kitchen.tile(2, 0).item);
    assert(onCounter && onCounter.type === 'tomato', 'não ficou no balcão');
    await tap('Space'); s = await state(); assert(s.held[0] && s.held[0].type === 'tomato', 'não pegou de volta');
  });
  await test('04b não larga no chão (sem bloco em frente)', async () => {
    await place(0, 5.5, 1.5, 0, 1); await tap('Space');
    const s = await state(); assert(s.held[0] && s.held[0].type === 'tomato', 'item sumiu');
  });
  await test('05 cortar: colocar na tábua não corta sozinho', async () => {
    await place(0, 3.5, 1.5, 0, -1); await tap('Space');
    await advance(3);
    const s = await state(); assert(s.board && s.board.state === 'whole' && s.board.chop === 0, JSON.stringify(s.board));
  });
  await test('05b corte tem progresso e pode ser interrompido', async () => {
    await hold('KeyE', 1.0);
    let s = await state(); assert(s.board.chop > 0.4 && s.board.chop < 0.6 && s.board.state === 'whole', 'chop=' + s.board.chop);
    await advance(1); s = await state(); assert(Math.abs(s.board.chop - 0.5) < 0.1, 'progresso mudou sem cortar');
  });
  await test('06 ingrediente muda de estado ao terminar o corte', async () => {
    await hold('KeyE', 1.2);
    const s = await state(); assert(s.board.state === 'chopped', JSON.stringify(s.board));
  });
  await test('06b não corta segurando algo', async () => {
    await ev(() => { const k = PP.app.session.kitchen; k.tile(4, 0).item = PP.items.ingredient('tomato'); });
    await place(0, 4.5, 1.5, 0, -1);
    await ev(() => { PP.app.session.players[0].held = PP.items.plate(); PP.app.session.kitchen.tile(5, 6).clean--; });
    await hold('KeyE', 2.5);
    const it = await ev(() => PP.app.session.kitchen.tile(4, 0).item);
    assert(it.chop === 0, 'cortou com a mão ocupada');
    await ev(() => { const s = PP.app.session; s.players[0].held = null; s.kitchen.tile(5, 6).clean++; s.kitchen.tile(4, 0).item = null; });
  });
  await test('07 ingrediente cru não entra na panela; cortado entra', async () => {
    await place(0, 1.5, 1.5, 0, -1); await tap('Space');
    await place(0, 7.5, 1.5, 0, -1); await tap('Space');
    let s = await state(); assert(s.pot1.contents.length === 0 && s.held[0], 'cru entrou na panela');
    await place(0, 2.5, 3.5 - 2, 0, -1); // larga o cru no balcão (2,0)? (2,0) tem tomate? não, foi pego
    await tap('Space');
    await place(0, 3.5, 1.5, 0, -1); await tap('Space'); // pega o cortado da tábua
    s = await state(); assert(s.held[0] && s.held[0].state === 'chopped', 'não pegou cortado');
    await place(0, 7.5, 1.5, 0, -1); await tap('Space');
    s = await state(); assert(s.pot1.contents.length === 1 && !s.held[0], 'cortado não entrou');
    await ev(() => { PP.app.session.kitchen.tile(2, 0).item = null; });
  });
  await test('08 timer de cozimento avança só no fogão', async () => {
    let s = await state(); const c0 = s.pot1.cook; await advance(1);
    s = await state(); assert(s.pot1.cook > c0 + 0.9, 'não cozinhou');
    await chopTomatoInto(7); await chopTomatoInto(7);
    s = await state(); assert(s.pot1.contents.length === 3, 'panela com ' + s.pot1.contents.length);
  });
  await test('09 comida fica pronta (12 s para 3 tomates)', async () => {
    let st = 'cooking', waited = 0;
    while (st === 'cooking' && waited < 15) { await advance(0.25); waited += 0.25; st = await ev(() => PP.items.potState(PP.app.session.kitchen.tile(7, 0).item)); }
    const cook = await ev(() => PP.app.session.kitchen.tile(7, 0).item.cook);
    assert(st === 'ready', 'estado ' + st);
    assert(cook >= 12 && cook < 12.4, 'ficou pronta com ' + cook + ' s');
  });
  await test('11/12 monta a receita: prato limpo + sopa pronta', async () => {
    await place(0, 5.5, 5.5, 0, 1); await tap('Space');
    let s = await state(); assert(s.held[0] && s.held[0].kind === 'plate' && s.rack === 2, 'pegar prato');
    await place(0, 7.5, 1.5, 0, -1); await tap('Space');
    s = await state(); assert(s.held[0].food && s.held[0].food.parts[0] === 'soup:tomato+tomato+tomato', 'sopa não foi para o prato');
    assert(s.pot1.contents.length === 0 && !s.pot1.burnt, 'panela não esvaziou');
  });
  await test('12/13/14 entrega reconhece o pedido e pontua', async () => {
    const before = await state();
    await place(0, 9.5, 2.5, 1, 0); await tap('Space');
    const s = await state();
    assert(!s.held[0], 'prato ainda na mão');
    assert(s.orders.length === before.orders.length - 1, 'pedido não saiu da fila');
    assert(s.score >= 21 && s.score <= 28, 'pontos ' + s.score);
    assert(s.stats.delivered === 1 && s.combo === 1, 'stats');
  });
  await test('13b pratos voltam sujos, são lavados e voltam ao escorredor', async () => {
    await advance(6.2);
    let s = await state(); assert(s.ret === 1, 'retorno ' + s.ret);
    await place(0, 9.5, 4.5, 1, 0); await tap('Space');
    s = await state(); assert(s.held[0] && s.held[0].kind === 'dirtyStack', 'pegar sujos');
    await place(0, 4.5, 5.5, 0, 1); await tap('Space');
    s = await state(); assert(s.sink === 1 && !s.held[0], 'pia');
    await hold('KeyE', 2.0);
    s = await state(); assert(s.sink === 0 && s.rack === 3, `pia ${s.sink} escorredor ${s.rack}`);
  });
  await test('13c entregas inválidas são recusadas sem perder o prato', async () => {
    await place(0, 5.5, 5.5, 0, 1); await tap('Space'); // prato vazio
    await place(0, 9.5, 2.5, 1, 0); await tap('Space');
    let s = await state(); assert(s.held[0] && s.held[0].kind === 'plate', 'prato vazio foi aceito');
    // sopa com só 1 tomate
    await ev(() => { const p = PP.app.session.players[0]; p.held.food = { parts: ['soup:tomato'] }; });
    await tap('Space'); s = await state(); assert(s.held[0] && s.held[0].food, 'receita errada foi aceita');
    await place(0, 2.5, 5.5, 0, 1); await tap('Space'); // lixeira limpa o prato
    s = await state(); assert(s.held[0] && s.held[0].kind === 'plate' && !s.held[0].food, 'lixeira');
    await place(0, 5.5, 5.5, 0, 1); await tap('Space');
    s = await state(); assert(s.rack === 3 && !s.held[0], 'devolver prato ao escorredor');
  });
  await test('10 comida queima se não for retirada; lixo limpa a panela', async () => {
    for (let i = 0; i < 3; i++) await chopTomatoInto(8);
    let st = 'cooking';
    for (let i = 0; i < 80 && st !== 'overcooking'; i++) { await advance(0.25); st = await ev(() => PP.items.potState(PP.app.session.kitchen.tile(8, 0).item)); }
    assert(st === 'overcooking', 'alerta: ' + st);
    await advance(6.5);
    let s = await state(); assert(s.pot2.burnt, 'não queimou');
    await place(0, 8.5, 1.5, 0, -1); await tap('Space');
    await ev(() => PP.app.session.kitchen.tile(5, 6)); // sem efeito
    s = await state(); assert(s.held[0] && s.held[0].kind === 'container', 'pegar panela');
    await place(0, 5.5, 5.5, 0, 1);
    await tap('Space'); s = await state(); assert(s.held[0] && s.held[0].kind === 'container', 'panela queimada caiu no escorredor');
    await place(0, 2.5, 5.5, 0, 1); await tap('Space');
    s = await state(); assert(s.held[0] && s.held[0].contents.length === 0 && !s.held[0].burnt, 'lixeira não limpou');
    await place(0, 8.5, 1.5, 0, -1); await tap('Space');
    s = await state(); assert(s.pot2 && !s.held[0], 'panela não voltou ao fogão');
    assert(s.stats.burnt === 1, 'contagem de queimadas');
  });
  await test('18 nenhum prato ou panela duplicou ou sumiu', async () => {
    const s = await state(); assert(s.plates === 3, 'pratos ' + s.plates); assert(s.pots === 2, 'panelas ' + s.pots);
  });
  await test('combo: entregas na ordem aumentam o combo e a gorjeta', async () => {
    await ev(() => {
      const s = PP.app.session; s.orders.list = []; s.orders.spawn(); s.orders.spawn(); s.orders.spawn(); s.orders.combo = 0;
    });
    for (let i = 0; i < 2; i++) {
      await ev(() => { const s = PP.app.session; s.players[0].held = PP.items.plate(); s.players[0].held.food = { parts: ['soup:tomato+tomato+tomato'] }; s.kitchen.tile(5, 6).clean--; });
      await place(0, 9.5, 2.5, 1, 0); await tap('Space');
    }
    const s = await state(); assert(s.combo === 2, 'combo ' + s.combo);
    await advance(6.5);
    await ev(() => { const s = PP.app.session; const r = s.kitchen.tile(10, 4); s.kitchen.tile(5, 6).clean += r.dirty; r.dirty = 0; });
  });
  await test('pedido expira, penaliza e quebra o combo', async () => {
    const before = await state();
    await ev(() => { PP.app.session.orders.list[0].left = 0.1; });
    await advance(0.2);
    const s = await state();
    assert(s.stats.failed === before.stats.failed + 1, 'não contou perdido');
    const pen = await ev(() => Math.round(PP.data.scoring.expirePenalty * PP.difficulty().penalty));
    assert(s.score === Math.max(0, before.score - pen), `pontos ${before.score}→${s.score} (penalidade ${pen})`);
    assert(s.combo === 0, 'combo não quebrou');
  });
  await test('fila de pedidos repõe pedidos e respeita o máximo', async () => {
    await ev(() => { PP.app.session.orders.list = []; });
    await advance(2.2);
    let s = await state(); assert(s.orders.length >= 1, 'fila vazia não repôs');
    await advance(120);
    s = await state(); assert(s.orders.length <= 4, 'passou do máximo: ' + s.orders.length);
  });
  await test('15/16 timer termina a fase e mostra o resultado', async () => {
    await advance(70);
    const s = await state(); assert(s.state === 'ended' && s.timeLeft === 0, s.state + ' ' + s.timeLeft);
    await advance(0.1);
    const vis = await ev(() => !document.getElementById('results').hidden);
    assert(vis, 'tela de resultado não apareceu');
    const txt = await ev(() => document.getElementById('res-score').textContent);
    assert(txt === String(s.score), 'pontuação na tela ' + txt);
  });
  await test('15b depois do fim nada mais acontece (entregas e movimento travados)', async () => {
    const a = await state(); await hold('KeyD', 0.5); const b = await state();
    assert(a.pos[0].x === b.pos[0].x && a.score === b.score, 'jogo continuou');
  });
  await test('17 reiniciar zera tudo sem sobras', async () => {
    await page.waitForTimeout(1000);
    await page.click('#btn-again');
    await advance(2.8);
    const s = await state();
    assert(s.state === 'playing' && s.score === 0 && s.timeLeft > 179, 'estado ' + s.state);
    assert(s.rack === 3 && s.sink === 0 && s.ret === 0 && s.returns === 0 && s.plates === 3 && s.pots === 2, 'cozinha suja após reinício');
    assert(!s.held[0] && s.orders.length === 2 && s.pot1.contents.length === 0, 'sobras');
  });
  await test('20 ciclo completo jogado 3 vezes seguidas dá o mesmo resultado', async () => {
    const scores = [];
    for (let run = 0; run < 3; run++) {
      await ev(() => { PP.UI.start(); PP.app.start(0, 1, 99); });
      await advance(2.8);
      for (let i = 0; i < 3; i++) await chopTomatoInto(7);
      await advance(12);
      await place(0, 5.5, 5.5, 0, 1); await tap('Space');
      await place(0, 7.5, 1.5, 0, -1); await tap('Space');
      await place(0, 9.5, 2.5, 1, 0); await tap('Space');
      const s = await state(); scores.push(s.score);
      assert(s.stats.delivered === 1, 'run ' + run + ' não entregou');
    }
    assert(scores.every((x) => x === scores[0]), 'pontos diferentes: ' + scores);
  });
  await test('19 pausa congela o jogo e continua', async () => {
    const a = await state(); await tap('Escape');
    const paused = await ev(() => PP.app.session.paused && !document.getElementById('pause').hidden);
    assert(paused, 'não pausou');
    await advance(3); const b = await state(); assert(Math.abs(a.timeLeft - b.timeLeft) < 0.1, 'tempo correu na pausa');
    await page.click('#btn-resume'); await advance(1);
    const c = await state(); assert(c.timeLeft < b.timeLeft - 0.9, 'não voltou');
  });
  await test('multi: 2 jogadores com teclas separadas e sem se atravessar', async () => {
    await ev(() => { PP.UI.players = 2; PP.UI.start(); PP.app.start(0, 2, 5); });
    await advance(2.8);
    await place(0, 4.5, 1.5, 1, 0); await place(1, 6.5, 1.5, -1, 0);
    await page.keyboard.down('KeyD'); await page.keyboard.down('ArrowLeft'); await advance(1.5);
    await page.keyboard.up('KeyD'); await page.keyboard.up('ArrowLeft'); await advance(0.1);
    const s = await state();
    const d = Math.hypot(s.pos[0].x - s.pos[1].x, s.pos[0].y - s.pos[1].y);
    assert(d >= 0.59, 'atravessaram: d=' + d);
    // cada um pega o seu tomate
    await place(0, 1.5, 1.5, 0, -1); await place(1, 1.5, 2.5, -1, 0);
    await tap('Space'); let t = await state(); assert(t.held[0] && !t.held[1], 'P2 pegou com a tecla do P1');
    await tap('KeyK'); t = await state(); assert(t.held[1], 'P2 não pegou');
    // P1 passa o tomate para P2 via balcão
    await place(0, 2.5, 1.5, 0, -1); await tap('Space');
    await place(1, 2.5, 1.5, 0, -1); await place(0, 4.5, 1.5, 0, 1);
    await ev(() => { PP.app.session.players[1].held = null; });
    await tap('KeyK'); t = await state(); assert(t.held[1] && t.held[1].type === 'tomato', 'troca pelo balcão');
  });
  await test('multi: 4 jogadores amontoados se separam sem travar', async () => {
    await ev(() => { PP.UI.players = 4; PP.UI.start(); PP.app.start(0, 4, 5); });
    await advance(2.8);
    await ev(() => { PP.app.session.players.forEach((p) => { p.x = 1.5; p.y = 1.5; }); });
    await advance(0.5);
    const s = await state();
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
      const d = Math.hypot(s.pos[i].x - s.pos[j].x, s.pos[i].y - s.pos[j].y);
      assert(d > 0.55, `P${i + 1} e P${j + 1} sobrepostos (${d.toFixed(2)})`);
    }
    for (const p of s.pos) assert(p.x > 1 && p.y > 1 && p.x < 10 && p.y < 6, 'saiu do mapa ' + JSON.stringify(p));
  });
  await test('save: recorde salvo e save corrompido é recuperado', async () => {
    const rec = await ev(() => { PP.save.submit('1-1', 1, 123, 1); return PP.save.load() && PP.save.record('1-1', 1).best; });
    assert(rec >= 123, 'recorde ' + rec);
    const ok = await ev(() => { localStorage.setItem('panela-de-pressao.save.v1', '{quebrado'); PP.save.load(); return PP.save.data.version === 1 && Object.keys(PP.save.data.levels).length === 0; });
    assert(ok, 'save corrompido não foi tratado');
  });
  await page.addScriptTag({ path: path.join(__dirname, 'bot.js') });
  await test('fase completa jogada andando de verdade (robô solo): 3 estrelas possíveis', async () => {
    const r = await ev(() => playWithBots(1, 3, {}));
    const th = await ev(() => PP.data.levels[0].stars[1]);
    assert(r.state === 'ended' && r.stats.delivered >= 6 && r.stats.failed === 0, JSON.stringify(r.stats));
    assert(r.score >= th[2], `robô fez ${r.score}, 3 estrelas pedem ${th[2]}`);
    assert(r.plates === 3 && r.pots === 2, 'objetos perdidos: ' + r.plates + '/' + r.pots);
  });
  await test('fase completa com 2 robôs dividindo tarefas', async () => {
    const r = await ev(() => playWithBots(2, 3, { roles: ['prep', 'serve'] }));
    const th = await ev(() => PP.data.levels[0].stars[2]);
    assert(r.stats.delivered >= 8 && r.score >= th[2], JSON.stringify(r));
    assert(r.plates === 3 && r.pots === 2, 'objetos perdidos');
  });
  await test('panela incompleta espera sem queimar; cheia queima', async () => {
    await ev(() => { PP.UI.start(); PP.app.start(0, 1, 1); });
    await advance(2.8);
    await ev(() => { PP.app.session.kitchen.tile(7, 0).item.contents = ['tomato']; });
    await advance(30);
    let st = await ev(() => PP.items.potState(PP.app.session.kitchen.tile(7, 0).item));
    assert(st === 'waiting', 'incompleta: ' + st);
    await place(0, 5.5, 5.5, 0, 1); await tap('Space'); await place(0, 7.5, 1.5, 0, -1); await tap('Space');
    const h = (await state()).held[0]; assert(h && !h.food, 'serviu sopa incompleta');
    await ev(() => { PP.app.session.kitchen.tile(7, 0).item.contents.push('tomato', 'tomato'); });
    await advance(8.1); st = await ev(() => PP.items.potState(PP.app.session.kitchen.tile(7, 0).item));
    assert(st === 'ready', 'completou: ' + st);
  });
  await test('tempo real: laço de animação roda e responde ao teclado', async () => {
    const p2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    p2.on('pageerror', (e) => errors.push(e.message));
    await p2.goto(url.replace('?test', '?gfx=2d'));
    await p2.click('#btn-start');
    await p2.waitForTimeout(3000);
    const a = await p2.evaluate(() => ({ x: PP.app.session.players[0].x, st: PP.app.session.state }));
    await p2.keyboard.down('KeyD'); await p2.waitForTimeout(400); await p2.keyboard.up('KeyD');
    const b = await p2.evaluate(() => PP.app.session.players[0].x);
    assert(a.st === 'playing' && b > a.x + 0.8, `estado ${a.st}, x ${a.x}→${b}`);
    await p2.keyboard.press('Escape'); await p2.waitForTimeout(100);
    assert(await p2.evaluate(() => PP.app.session.paused), 'Esc não pausou');
    await p2.close();
  });
  // ---------------- Fase 1-2 ----------------
  console.log('\nFase 1-2 (fogo e segunda receita)\n');
  const start2 = async (players = 1, seed = 11) => {
    await ev(([n, seed]) => { PP.app.levelIndex = 1; PP.UI.players = n; PP.UI.start(); PP.app.start(1, n, seed); }, [players, seed]);
    await advance(2.8);
  };
  const tileItem = (x, y) => ev(([x, y]) => { const t = PP.app.session.kitchen.tile(x, y); return { item: t.item && JSON.parse(JSON.stringify(t.item)), fire: t.fire && { ...t.fire } }; }, [x, y]);
  await test('1-2 desbloqueio: bloqueada sem estrela na 1-1, libera com 1 estrela', async () => {
    const a = await ev(() => { localStorage.clear(); PP.save.load(); PP.UI.menu(); return document.getElementById('lvl-1-2').disabled; });
    const b = await ev(() => { PP.save.submit('1-1', 1, 70, 1); PP.UI.menu(); return document.getElementById('lvl-1-2').disabled; });
    assert(a === true && b === false, `bloqueio ${a} → ${b}`);
  });
  await test('1-2 "Próxima fase" aparece no resultado da 1-1 quando liberada', async () => {
    await ev(() => { PP.app.levelIndex = 0; PP.UI.start(); PP.app.start(0, 1, 1); });
    await advance(2.8); await ev(() => { PP.app.session.timeLeft = 0.01; }); await advance(0.1);
    const vis = await ev(() => !document.getElementById('btn-next').hidden);
    assert(vis, 'botão não apareceu');
    await page.click('#btn-next'); await advance(0.1);
    const id = await ev(() => PP.app.session.def.id);
    assert(id === '1-2', 'abriu ' + id);
  });
  await start2();
  await test('1-2 sopa de cebola: cortar cebola, cozinhar, entregar', async () => {
    for (let i = 0; i < 3; i++) {
      await place(0, 1.5, 3.5, -1, 0); await tap('Space');           // cebola (0,3)
      await place(0, 7.5, 1.5, 0, -1); await tap('Space');           // tábua (7,0)
      await hold('KeyE', 2.6); await tap('Space');
      await place(0, 2.5, 1.5, 0, -1); await tap('Space');           // fogão (2,0)
    }
    let t = await tileItem(2, 0); assert(t.item.contents.join() === 'onion,onion,onion', t.item.contents.join());
    await advance(12.2);
    await place(0, 6.5, 4.5, 0, 1); await tap('Space');              // prato (6,5)
    await place(0, 2.5, 1.5, 0, -1); await tap('Space');
    const has = await ev(() => PP.app.session.orders.list.some((o) => o.recipe === 'onion_soup'));
    if (!has) await ev(() => { const o = PP.app.session.orders; o.list.push({ id: 999, recipe: 'onion_soup', total: 90, left: 90, flash: 0, born: 0 }); });
    await place(0, 10.5, 2.5, 1, 0); await tap('Space');
    const s = await state(); assert(!s.held[0] && s.stats.delivered === 1, 'não entregou: ' + JSON.stringify(s.held[0]));
  });
  await test('1-2 sopa misturada (tomate + cebola) não pode ser servida e vai para o lixo', async () => {
    await ev(() => { const pot = PP.app.session.kitchen.tile(4, 0).item; pot.contents = ['tomato', 'onion', 'onion']; pot.cook = 20; });
    await advance(15);
    let st = await ev(() => ({ st: PP.items.state(PP.app.session.kitchen.tile(4, 0).item), wrong: PP.items.wrongMix(PP.app.session.kitchen.tile(4, 0).item) }));
    assert(st.st === 'waiting' && st.wrong, 'mistura: ' + JSON.stringify(st));
    await place(0, 6.5, 4.5, 0, 1); await tap('Space');
    await place(0, 4.5, 1.5, 0, -1); await tap('Space');
    let s = await state(); assert(s.held[0] && s.held[0].kind === 'plate' && !s.held[0].food, 'serviu a mistura');
    await place(0, 6.5, 4.5, 0, 1); await tap('Space');
    await place(0, 4.5, 1.5, 0, -1); await tap('Space');
    await place(0, 2.5, 4.5, 0, 1); await tap('Space');
    s = await state(); assert(s.held[0] && s.held[0].kind === 'container' && !s.held[0].contents.length, 'lixo não esvaziou');
    await place(0, 4.5, 1.5, 0, -1); await tap('Space');
  });
  await test('1-2 panela queimada no fogão pega fogo depois de 4 s', async () => {
    await ev(() => { const p = PP.app.session.kitchen.tile(3, 0).item; p.contents = ['tomato', 'tomato', 'tomato']; p.cook = 12 + 10.9; });
    await advance(0.2);
    let t = await tileItem(3, 0); assert(t.item.burnt && !t.fire, 'queimou sem fogo ainda');
    await advance(3.5); t = await tileItem(3, 0); assert(!t.fire, 'pegou fogo cedo');
    await advance(0.6); t = await tileItem(3, 0); assert(t.fire, 'não pegou fogo');
  });
  await test('1-2 fogo bloqueia a estação', async () => {
    await place(0, 3.5, 1.5, 0, -1); await tap('Space');
    const s = await state(); assert(!s.held[0], 'pegou panela em chamas');
  });
  await test('1-2 fogo se espalha para balcão vizinho', async () => {
    await advance(7.1);
    const n = await ev(() => [].concat(...PP.app.session.kitchen.tiles).filter((t) => t.fire).length);
    assert(n === 2, 'focos: ' + n);
  });
  await test('1-2 extintor não vai no lixo nem na tábua', async () => {
    await place(0, 6.5, 2.5, 0, 1); await tap('Space');
    let s = await state(); assert(s.held[0] && s.held[0].kind === 'extinguisher', 'não pegou o extintor');
    await place(0, 2.5, 4.5, 0, 1); await tap('Space');
    s = await state(); assert(s.held[0] && s.held[0].kind === 'extinguisher', 'extintor foi pro lixo');
    await place(0, 8.5, 1.5, 0, -1); await tap('Space');
    s = await state(); assert(s.held[0] && s.held[0].kind === 'extinguisher', 'extintor foi pra tábua');
  });
  await test('1-2 extintor apaga todos os focos e o fogão não reacende', async () => {
    const fires = await ev(() => [].concat(...PP.app.session.kitchen.tiles).filter((t) => t.fire).map((t) => [t.x, t.y]));
    for (const [fx, fy] of fires) { await place(0, fx + 0.5, fy + 1.5, 0, -1); await hold('KeyE', 1.2); }
    let n = await ev(() => [].concat(...PP.app.session.kitchen.tiles).filter((t) => t.fire).length);
    assert(n === 0, 'ainda há fogo: ' + n);
    await advance(10);
    n = await ev(() => [].concat(...PP.app.session.kitchen.tiles).filter((t) => t.fire).length);
    assert(n === 0, 'reacendeu');
  });
  await test('1-2 depois do incêndio: panela vai ao lixo e o fogão volta a cozinhar', async () => {
    await place(0, 1.5, 1.5, 0, -1); await tap('Space'); // larga o extintor no balcão (1,0)
    await place(0, 3.5, 1.5, 0, -1); await tap('Space');
    let s = await state(); assert(s.held[0] && s.held[0].kind === 'container' && s.held[0].burnt, 'pegar panela queimada');
    await place(0, 2.5, 4.5, 0, 1); await tap('Space');
    await place(0, 3.5, 1.5, 0, -1); await tap('Space');
    await ev(() => { PP.app.session.kitchen.tile(3, 0).item.contents = ['tomato']; });
    await advance(1);
    const t = await tileItem(3, 0); assert(!t.item.burnt && t.item.cook > 0.9, JSON.stringify(t.item));
    s = await state(); assert(s.pots === 3 && s.plates === 4, `panelas ${s.pots} pratos ${s.plates}`);
    assert(s.stats.fires === 2, 'contagem de incêndios ' + s.stats.fires);
  });
  await test('1-2 fase completa (robô solo) com incêndio no meio: recupera e chega a 3 estrelas', async () => {
    const r = await ev(() => playWithBots(1, 3, { level: 1, sabotageAt: 40 }));
    const th = await ev(() => PP.data.levels[1].stars[1]);
    assert(r.stats.fires === 1 && r.fireLeft === 0, 'fogo: ' + r.stats.fires + '/' + r.fireLeft);
    assert(r.score >= th[2] && r.stats.failed === 0, JSON.stringify(r.stats) + ' score ' + r.score);
    assert(r.plates === 4 && r.pots === 3, 'objetos');
  });
  await test('1-2 fase completa com 2 robôs', async () => {
    const r = await ev(() => playWithBots(2, 3, { level: 1, roles: ['prep', 'serve'], sabotageAt: 60 }));
    const th = await ev(() => PP.data.levels[1].stars[2]);
    assert(r.score >= th[2] && r.fireLeft === 0, 'score ' + r.score);
  });
  await test('controle de videogame: navega no menu, entra jogador 2, começa e joga', async () => {
    const pg = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
    await pg.addInitScript(() => {
      const mk = () => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
      window.FAKE = [mk(), mk()];
      navigator.getGamepads = () => window.FAKE;
    });
    await pg.goto(url);
    const press = async (pad, b, frames = 3) => { await pg.evaluate(([pad, b]) => { FAKE[pad].buttons[b].pressed = true; PP.app.advance(1 / 60); FAKE[pad].buttons[b].pressed = false; PP.app.advance(1 / 60); }, [pad, b]); };
    const r1 = await pg.evaluate(() => { PP.app.advance(1 / 60); return { players: PP.UI.players, focus: document.activeElement && document.activeElement.id }; });
    await press(0, 13); // baixo
    const r2 = await pg.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.textContent));
    await press(1, 0); // controle 2 aperta A: vira 2 jogadores
    const r3 = await pg.evaluate(() => PP.UI.players);
    await press(0, 9); // Start
    const r4 = await pg.evaluate(() => { const s = PP.app.session; return { preview: PP.app.preview, n: s.players.length, state: s.state }; });
    const r5 = await pg.evaluate(() => {
      const s = PP.app.session; PP.app.advance(3); const x0 = s.players[1].x;
      FAKE[1].axes[0] = 1; PP.app.advance(0.5); FAKE[1].axes[0] = 0; PP.app.advance(0.1);
      return s.players[1].x - x0;
    });
    await pg.close();
    assert(!errs.length, errs.join(' | '));
    assert(r1.focus === 'btn-start' && r2 && r2 !== 'btn-start' && r3 === 2 && !r4.preview && r4.n === 2 && r5 > 0.5, JSON.stringify({ r1, r2, r3, r4, r5 }));
  });
  await test('sem erros de JavaScript durante os testes', async () => { assert(!errors.length, errors.join(' | ')); });

  await page.screenshot({ path: path.join(ROOT, 'tests', 'last-run.png') });
  await browser.close(); srv.close();
  const failed = results.filter((r) => !r[0]);
  console.log(`\n${results.length - failed.length}/${results.length} testes passaram`);
  process.exit(failed.length ? 1 : 0);
})();
