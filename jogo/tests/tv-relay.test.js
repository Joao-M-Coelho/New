// Modo TV pela via de reserva (servidor MQTT), simulando uma TV sem WebRTC.
// Usa um servidor MQTT local (aedes). Uso: npm install && node tests/tv-relay.test.js
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { WebSocketServer, createWebSocketStream } = require('ws');
const ROOT = path.join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const aedes = (await import('aedes')).default ? (await import('aedes')).default() : require('aedes')();
  const mq = http.createServer(); const wss = new WebSocketServer({ server: mq });
  wss.on('connection', (ws) => aedes.handle(createWebSocketStream(ws)));
  await new Promise((r) => mq.listen(0, '127.0.0.1', r));
  // Servidor que imita o Supabase Realtime: entrar em canal e repassar broadcast aos outros.
  const supa = http.createServer(); const sws = new WebSocketServer({ server: supa });
  const members = new Map();
  sws.on('connection', (ws) => ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.event === 'phx_join') { if (!members.has(m.topic)) members.set(m.topic, new Set()); members.get(m.topic).add(ws); ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref })); }
    else if (m.event === 'heartbeat') ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok' }, ref: m.ref }));
    else if (m.event === 'broadcast') for (const o of members.get(m.topic) || []) if (o !== ws && o.readyState === 1) o.send(JSON.stringify({ topic: m.topic, event: 'broadcast', payload: m.payload }));
  }));
  await new Promise((r) => supa.listen(0, '127.0.0.1', r));
  const web = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
    rsp.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(rsp);
  }).listen(0);
  await new Promise((r) => web.once('listening', r));
  // primeiro servidor da lista está morto: TV e celulares precisam se achar no segundo
  const browser = await chromium.launch();
  const errors = []; let ok = 0, total = 0;
  const scenarios = [
    ['Supabase (MQTT fora do ar)', `?supabase=${encodeURIComponent('http://127.0.0.1:' + supa.address().port)}&mqtt=${encodeURIComponent('ws://127.0.0.1:1')}`, /servidores de mensagens: 2 de 3 \(São Paulo: ok\)/],
    ['MQTT (1º servidor fora do ar)', `?nosupa=1&mqtt=${encodeURIComponent('ws://127.0.0.1:1,ws://127.0.0.1:' + mq.address().port)}`, /servidores de mensagens: 1 de 2/],
  ];
  for (const [label, q, statusRe] of scenarios) {
  console.log('\n' + label); total += 6;
  try {
    const tvCtx = await browser.newContext();
    await tvCtx.addInitScript(() => { delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection; }); // TV sem WebRTC
    const tv = await tvCtx.newPage(); tv.on('pageerror', (e) => errors.push('tv ' + e.message));
    await tv.goto(`http://localhost:${web.address().port}/index.html${q}${q.includes("?") ? "&" : "?"}gfx=2d`);
    await tv.click('#btn-tv');
    await tv.waitForFunction(() => PP.remote.ready, null, { timeout: 8000 });
    const url = await tv.evaluate(() => PP.remote.controllerURL());
    assert(/net=relay/.test(url), 'link do QR sem net=relay: ' + url);
    await tv.waitForFunction(() => (re) => new RegExp(re).test(document.getElementById('tv-status').textContent), statusRe.source, { timeout: 10000 });
    console.log('  ok   TV sem WebRTC abre a sala pelo servidor, mostra o diagnóstico e o QR aponta para a reserva'); ok++;
    const phCtx = await browser.newContext({ hasTouch: true });
    const phones = [];
    for (let i = 0; i < 2; i++) { const p = await phCtx.newPage(); p.on('pageerror', (e) => errors.push('cel ' + e.message)); await p.goto(url); await p.waitForFunction((n) => document.getElementById('badge').textContent === 'P' + n, i + 1, { timeout: 10000 }); phones.push(p); }
    console.log('  ok   2 celulares conectados pela reserva'); ok++;
    // celular com WebRTC, mas TV sem: link sem net=relay deve cair na reserva sozinho
    const p3 = await phCtx.newPage(); p3.on('pageerror', (e) => errors.push('cel3 ' + e.message));
    await p3.goto(url.replace('net=relay', 'net=peer'));
    try { await p3.waitForFunction(() => document.getElementById('badge').textContent === 'P3', null, { timeout: 20000 }); }
    catch (e) { throw new Error('fallback: ' + await p3.evaluate(() => document.getElementById('status').textContent + ' | ' + document.getElementById('msg-title').textContent + ' ' + document.getElementById('msg-text').textContent)); }
    console.log('  ok   celular tenta a via direta e cai na reserva sozinho'); ok++;
    await phones[0].click('#msg-actions button.primary');
    await tv.waitForFunction(() => PP.app.session && !PP.app.preview && PP.app.session.state === 'playing', null, { timeout: 8000 });
    await tv.evaluate(() => { const p = PP.app.session.players[1]; Object.assign(p, { x: 1.5, y: 1.5, fx: 0, fy: -1 }); });
    await phones[1].tap('#b-pick');
    await tv.waitForFunction(() => !!PP.app.session.players[1].held, null, { timeout: 4000 });
    console.log('  ok   botão do celular chega à TV'); ok++;
    await phones[0].waitForFunction(() => PPController.rtt != null, null, { timeout: 8000 });
    console.log(`  ok   latência ida e volta (servidor local): ${await phones[0].evaluate(() => PPController.rtt)} ms`); ok++;
    assert(!errors.length, errors.join(' | ')); console.log('  ok   sem erros de JavaScript'); ok++;
  } catch (e) { console.log('  FAIL ' + e.message.split('\n')[0]); }
  }
  await browser.close(); web.close(); mq.close(); supa.close(); aedes.close();
  console.log(`\n${ok}/${total} verificações passaram`); process.exit(ok === total ? 0 : 1);
})();
