// Modo TV pelo caminho real: WebRTC + PeerJS, com servidor de pareamento local.
// Uso: npm install && npm run test:webrtc
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { PeerServer } = require('peer');
const ROOT = path.join(__dirname, '..');
const assert = (c, m) => { if (!c) throw new Error(m); };

(async () => {
  const peer = PeerServer({ port: 0, path: '/', host: '127.0.0.1' });
  await new Promise((r) => peer.once('listening', r).on && setTimeout(r, 800));
  const peerPort = peer.address ? peer.address().port : 9000;
  const srv = http.createServer((req, rsp) => {
    const f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
    rsp.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'text/javascript' });
    fs.createReadStream(f).pipe(rsp);
  }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const q = `?peerHost=127.0.0.1&peerPort=${peerPort}&peerPath=/&peerSecure=0`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ hasTouch: true });
  const errors = [];
  let ok = 0;
  try {
    const tv = await ctx.newPage(); tv.on('pageerror', (e) => errors.push(e.message));
    await tv.goto(`http://localhost:${srv.address().port}/index.html${q}${q.includes("?") ? "&" : "?"}gfx=2d`);
    await tv.click('#btn-tv');
    await tv.waitForFunction(() => PP.remote.ready, null, { timeout: 10000 });
    const url = await tv.evaluate(() => PP.remote.controllerURL());
    const phones = [];
    for (let i = 0; i < 2; i++) {
      const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
      await p.setViewportSize({ width: 412, height: 915 });
      await p.goto(url);
      await p.waitForFunction((n) => document.getElementById('badge').textContent === 'P' + n, i + 1, { timeout: 15000 });
      phones.push(p);
    }
    console.log('  ok   2 celulares conectados por WebRTC'); ok++;
    await phones[0].click('#msg-actions button.primary');
    await tv.waitForFunction(() => PP.app.session && !PP.app.preview && PP.app.session.state === 'playing', null, { timeout: 8000 });
    await tv.evaluate(() => { const p = PP.app.session.players[1]; Object.assign(p, { x: 1.5, y: 1.5, fx: 0, fy: -1 }); });
    await phones[1].tap('#b-pick');
    await tv.waitForFunction(() => !!PP.app.session.players[1].held, null, { timeout: 3000 });
    console.log('  ok   botão do celular P2 pegou ingrediente na TV'); ok++;
    await phones[0].waitForFunction(() => PPController.rtt != null, null, { timeout: 6000 });
    const rtt = await phones[0].evaluate(() => PPController.rtt);
    assert(rtt < 100, 'latência ' + rtt);
    console.log(`  ok   latência ida e volta ${rtt} ms`); ok++;
    assert(!errors.length, errors.join(' | '));
    console.log('  ok   sem erros de JavaScript'); ok++;
  } catch (e) { console.log('  FAIL ' + e.message.split('\n')[0]); }
  await browser.close(); srv.close();
  console.log(`\n${ok}/4 verificações passaram`);
  process.exit(ok === 4 ? 0 : 1);
})();
