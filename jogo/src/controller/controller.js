// Controle no celular: joystick virtual + botões, enviando o estado para a TV ~30x por segundo.
(function () {
  const PP = window.PP;
  const $ = (id) => document.getElementById(id);
  const state = { mx: 0, my: 0, use: false, pick: 0, dash: 0 };
  let rtt = null, players = 1;
  let client = null, connected = false, screen = 'lobby', canNext = false, dirty = true, lastSent = 0, retry = 0, code = '';

  // Identidade estável: ao reconectar, o celular volta para a mesma vaga.
  let myId = null;
  try { myId = sessionStorage.getItem('pp-controller-id'); } catch (e) { /* sem armazenamento */ }
  if (!myId) { myId = 'p' + Math.random().toString(36).slice(2, 12); try { sessionStorage.setItem('pp-controller-id', myId); } catch (e) { /* ignora */ } }

  // ---------- conexão ----------
  function connect(c) {
    code = c.toUpperCase();
    $('ov-join').hidden = true;
    setStatus('Conectando à sala ' + code + '...');
    if (client) client.close();
    client = new PP.net.Client({
      onOpen: () => { connected = true; retry = 0; client.send({ t: 'hello', id: myId }); },
      onMessage: (m) => handle(m),
      onClose: () => lost(),
      onVia: (t) => setStatus(t),
      onError: (msg) => { connected = false; showMsg('Não conectou', msg, [['Tentar de novo', () => connect(code)], ['Outro código', askCode]]); },
    });
    client.connect(code);
  }
  function lost() {
    connected = false;
    setStatus('Conexão perdida. Reconectando...');
    if (retry++ < 8) setTimeout(() => connect(code), 1000 + retry * 500);
    else showMsg('Sem conexão com a TV', 'Confira se o celular está na mesma Wi-Fi da TV.', [['Tentar de novo', () => { retry = 0; connect(code); }]]);
  }
  function handle(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'welcome') {
      document.documentElement.style.setProperty('--me', m.color);
      $('badge').textContent = 'P' + (m.slot + 1);
      $('name').textContent = m.name;
      setStatus('Conectado à sala ' + code);
      buzz([40]);
    } else if (m.t === 'full') {
      connected = false; if (client) client.close();
      showMsg(m.kicked ? 'Você saiu da sala' : 'Sala cheia', m.inGame ? 'A partida já começou. Entre quando voltarem para a sala.' : 'Já há 4 jogadores conectados.', [['Tentar de novo', () => connect(code)]]);
    } else if (m.t === 'state') {
      screen = m.screen; canNext = m.canNext; players = m.players || 1; renderScreen(m);
    } else if (m.t === 'buzz') buzz(m.p);
    else if (m.t === 'ctx') {
      $('l-pick').textContent = m.pick; $('l-use').textContent = m.use;
      $('b-pick').classList.toggle('off', !m.pickOn); $('b-use').classList.toggle('off', !m.useOn);
      $('held-name').textContent = m.held;
      $('held').classList.toggle('has', !!m.heldColor);
      $('held-dot').style.background = m.heldColor || 'transparent';
    }
    else if (m.t === 'pong') {
      const ms = Math.round(performance.now() - m.at);
      rtt = rtt == null ? ms : Math.round(rtt * 0.7 + ms * 0.3);
      setStatus(`Sala ${code} · ${rtt} ms${rtt > 120 ? ' (Wi-Fi lenta)' : ''}`);
    }
  }
  function setStatus(t) { $('status').textContent = t; $('status').classList.toggle('live', connected); }

  // ---------- telas contextuais ----------
  function showMsg(title, text, actions) {
    $('ov-msg').hidden = false;
    $('msg-title').textContent = title; $('msg-text').textContent = text;
    const box = $('msg-actions'); box.innerHTML = '';
    actions.forEach(([label, fn], i) => {
      const b = document.createElement('button'); b.textContent = label; if (i === 0) b.className = 'primary';
      b.addEventListener('click', fn); box.appendChild(b);
    });
  }
  const cmd = (c) => () => { if (client) client.send({ t: 'cmd', c }); buzz([15]); };
  function renderScreen(m) {
    $('b-pause').hidden = screen !== 'playing';
    if (screen !== 'playing') { $('l-pick').textContent = 'Pegar'; $('l-use').textContent = 'Usar'; $('held-name').textContent = 'Mãos livres'; $('held').classList.remove('has'); $('held-dot').style.background = 'transparent'; }
    if (screen === 'playing') { $('ov-msg').hidden = true; return; }
    if (screen === 'lobby') showMsg('Na sala!', `${m.level}. ${m.players} ${m.players > 1 ? 'jogadores conectados' : 'jogador conectado'}.`, [['Começar', cmd('start')], ['Trocar fase', cmd('level')]]);
    else if (screen === 'paused') showMsg('Pausa', 'O jogo está pausado na TV.', [['Continuar', cmd('resume')], ['Reiniciar fase', cmd('restart')], ['Voltar à sala', cmd('lobby')]]);
    else if (screen === 'results') showMsg('Fim do turno!', 'Veja o resultado na TV.', [...(canNext ? [['Próxima fase', cmd('next')]] : []), ['Jogar de novo', cmd('restart')], ['Voltar à sala', cmd('lobby')]]);
    else if (screen === 'closed') { connected = false; showMsg('Sala encerrada', 'A TV saiu do modo TV.', [['Entrar em outra sala', askCode]]); }
  }
  function askCode() { $('ov-msg').hidden = true; $('ov-join').hidden = false; $('join-code').value = ''; $('join-code').focus(); }
  $('join-form').addEventListener('submit', (e) => { e.preventDefault(); const c = $('join-code').value.trim(); if (c.length === 4) { history.replaceState(null, '', '#' + c.toUpperCase()); connect(c); } });
  $('b-pause').addEventListener('click', cmd('pause'));

  // ---------- joystick ----------
  // Em repouso a base fica visível embaixo à esquerda; ao tocar, ela vai para onde o polegar está.
  const zone = $('stick'), base = $('stick-base'), knob = $('stick-knob'), hint = $('stick-hint');
  let stickId = null, ox = 0, oy = 0;
  const R = 60;
  const place = (x, y, kx = x, ky = y) => { base.style.left = x + 'px'; base.style.top = y + 'px'; knob.style.left = kx + 'px'; knob.style.top = ky + 'px'; };
  function rest() {
    const r = zone.getBoundingClientRect();
    const x = Math.max(90, Math.min(r.width * 0.42, r.width - 90)), y = Math.max(90, r.height - Math.min(130, r.height * 0.4));
    place(x, y);
    hint.style.top = Math.max(4, y - 112) + 'px';
  }
  rest(); setTimeout(rest, 300); setTimeout(rest, 1200);
  window.addEventListener('resize', () => { if (stickId === null) rest(); });
  window.addEventListener('orientationchange', () => setTimeout(() => { if (stickId === null) rest(); }, 300));
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (err) { /* toque sintético */ }
    const r = zone.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
    place(ox, oy);
    zone.classList.add('active'); hint.hidden = true;
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    const r = zone.getBoundingClientRect();
    let dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    place(ox, oy, ox + dx, oy + dy);
    const n = Math.hypot(dx, dy) / R;
    const dead = 0.18;
    if (n < dead) { state.mx = state.my = 0; } else { const k = Math.min(1, (n - dead) / (1 - dead)) / n; state.mx = +(dx / R * k).toFixed(2); state.my = +(dy / R * k).toFixed(2); }
    dirty = true;
  });
  const stickEnd = (e) => { if (e.pointerId !== stickId) return; stickId = null; state.mx = state.my = 0; zone.classList.remove('active'); rest(); dirty = true; };
  zone.addEventListener('pointerup', stickEnd); zone.addEventListener('pointercancel', stickEnd);

  // ---------- botões ----------
  function bindButton(el, down, up) {
    const ids = new Set();
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (err) { /* toque sintético */ } ids.add(e.pointerId); el.classList.add('down'); down(); dirty = true; send(true); });
    const end = (e) => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { el.classList.remove('down'); if (up) up(); dirty = true; send(true); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindButton($('b-pick'), () => { state.pick++; buzz([8]); });
  bindButton($('b-dash'), () => { state.dash++; });
  let touchUse = false, padUse = false;
  bindButton($('b-use'), () => { touchUse = true; state.use = true; }, () => { touchUse = false; state.use = padUse; });

  // ---------- controle de videogame ligado no celular (Bluetooth/USB) ----------
  // Analógico/direcional andam, A pega/solta, X corta/lava, B corre, Start pausa.
  // Nas telas de sala/pausa/resultado: direcional escolhe o botão, A ou Start confirma.
  let padPrev = [], padMoving = false, padName = '', navRep = 0, navDir = null;
  function pollPad() {
    let g = null;
    try { g = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).find((x) => x && x.connected !== false); } catch (e) { g = null; }
    if (!g) { if (padName) { padName = ''; hint.textContent = 'Arraste para andar'; document.body.classList.remove('has-pad'); } return; }
    if (!padName) { padName = g.id || 'controle'; hint.textContent = '🎮 Controle conectado'; document.body.classList.add('has-pad'); buzz([30]); }
    const b = g.buttons.map((x) => !!(x && (x.pressed || x.value > 0.5)));
    const just = (i) => b[i] && !padPrev[i];
    let ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    if (Math.hypot(ax, ay) < 0.22) ax = ay = 0;
    if (b[15]) ax = 1; if (b[14]) ax = -1; if (b[13]) ay = 1; if (b[12]) ay = -1;
    const menu = !$('ov-msg').hidden;
    if (menu) {
      const btns = Array.from($('msg-actions').querySelectorAll('button'));
      const d = ay < -0.6 || ax < -0.6 ? -1 : ay > 0.6 || ax > 0.6 ? 1 : 0, now = performance.now();
      if (d && (d !== navDir || now > navRep) && btns.length) {
        const i = btns.indexOf(document.activeElement);
        btns[(i < 0 ? (d > 0 ? 0 : btns.length - 1) : (i + d + btns.length) % btns.length)].focus();
        navRep = now + (d !== navDir ? 400 : 180);
      }
      navDir = d || null;
      if (just(0) || just(9)) { const f = btns.includes(document.activeElement) ? document.activeElement : btns[0]; if (f) f.click(); }
    } else if (screen === 'playing') {
      if (stickId === null) {
        if (ax || ay) { state.mx = +ax.toFixed(2); state.my = +ay.toFixed(2); padMoving = true; dirty = true; }
        else if (padMoving) { state.mx = state.my = 0; padMoving = false; dirty = true; }
      }
      if (just(0)) { state.pick++; dirty = true; send(true); }
      if (just(1)) { state.dash++; dirty = true; send(true); }
      const u = b[2] || b[3];
      if (u !== padUse) { padUse = u; state.use = touchUse || padUse; dirty = true; send(true); }
      if (just(9)) cmd('pause')();
    }
    padPrev = b;
  }
  window.addEventListener('gamepadconnected', () => pollPad());

  // ---------- envio ----------
  function send(force) {
    if (!connected || !client) return;
    const now = performance.now();
    if (!force && !dirty && now - lastSent < 250) return; // pulso para a TV saber que o celular continua ali
    if (!force && dirty && now - lastSent < (client.mq ? (players <= 2 ? 50 : 80) : 33)) return; // pelo servidor público: até 15/s
    client.send({ t: 'in', ...state });
    lastSent = now; dirty = false;
  }
  (function loop() { pollPad(); send(false); requestAnimationFrame(loop); })();
  setInterval(() => { pollPad(); send(false); }, 250); // rAF para com a tela bloqueada
  setInterval(() => { if (connected && client) client.send({ t: 'ping', at: performance.now() }); }, 2000);

  // ---------- extras ----------
  function buzz(p) {
    try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* sem vibração */ }
    try {
      const g = padName && Array.from(navigator.getGamepads()).find(Boolean), act = g && g.vibrationActuator;
      if (act && act.playEffect) { const ms = p.filter((_, i) => i % 2 === 0).reduce((a, x) => a + x, 0) * 1.5; const r = act.playEffect('dual-rumble', { duration: ms, strongMagnitude: 0.5, weakMagnitude: 0.7 }); if (r && r.catch) r.catch(() => {}); }
    } catch (e) { /* sem vibração no controle */ }
  }
  $('b-full').addEventListener('click', async () => {
    try {
      await document.documentElement.requestFullscreen();
      if (window.screen.orientation && window.screen.orientation.lock) await window.screen.orientation.lock('landscape').catch(() => {});
    } catch (e) { $('b-full').hidden = true; }
  });
  async function wake() { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) { /* opcional */ } }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); if (!connected && code) connect(code); } });
  wake();
  window.PPController = { state, get pad() { return padName; }, get connected() { return connected; }, get screen() { return screen; }, get rtt() { return rtt; } };

  const fromHash = location.hash.replace('#', '').trim();
  if (/^[A-Za-z0-9]{4}$/.test(fromHash)) connect(fromHash); else askCode();
})();
