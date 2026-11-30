// UIManager: menu, pausa e resultado (DOM sobre o canvas).
(function () {
  const PP = (window.PP = window.PP || {});
  const $ = (id) => document.getElementById(id);
  const CONTROLS = {
    solo: [['Mover', 'WASD ou setas'], ['Pegar / soltar / entregar', 'Espaço'], ['Cortar e lavar (segurar)', 'E'], ['Correr', 'Shift'], ['Pausa', 'Esc']],
    p1: [['Mover', 'WASD'], ['Pegar / soltar', 'Espaço'], ['Cortar / lavar', 'E'], ['Correr', 'Shift esq.']],
    p2: [['Mover', 'Setas'], ['Pegar / soltar', 'K'], ['Cortar / lavar', 'L'], ['Correr', 'J']],
    pad: [['Mover', 'Analógico ou direcional'], ['Pegar / soltar', 'A'], ['Cortar / lavar', 'X'], ['Correr', 'B'], ['Pausa', 'Start'], ['Menus', 'Direcional + A (B volta)']],
  };
  // Botões que funcionam em qualquer navegador: alguns de TV não disparam "click" com o cursor
  // do controle remoto, só "mouseup"/"pointerup". O primeiro evento vale; os outros são ignorados.
  function tap(el, fn) {
    let last = 0;
    const fire = (e) => {
      if (el.disabled || (e.button !== undefined && e.button > 0)) return;
      const now = Date.now();
      if (now - last < 600) return;
      last = now; fn(e);
    };
    ['click', 'mouseup', 'pointerup', 'touchend'].forEach((ev) => el.addEventListener(ev, fire));
  }
  const table = (rows) => '<table>' + rows.map(([a, b]) => `<tr><td>${a}</td><td><kbd>${b}</kbd></td></tr>`).join('') + '</table>';

  const UI = (PP.UI = {
    init(app) {
      this.app = app;
      this.players = 1;
      document.querySelectorAll('[data-players]').forEach((b) => tap(b, () => this.setPlayers(+b.dataset.players)));
      tap($('btn-start'), () => this.start());
      tap($('btn-resume'), () => app.setPaused(false));
      tap($('btn-restart'), () => this.start());
      tap($('btn-quit'), () => this.menu());
      tap($('btn-again'), () => this.start());
      tap($('btn-menu'), () => this.menu());
      tap($('btn-next'), () => { this.app.levelIndex++; this.start(); });
      tap($('btn-tv'), () => { PP.remote.open(); this.menu(); });
      tap($('btn-versus'), () => { if (this.players < 2) this.setPlayers(2); this.app.mode = 'versus'; this.start(); });
      tap($('btn-arena'), () => { this.app.arenaIndex = (this.app.arenaIndex + 1) % PP.data.arenas.length; this.updateArena(); });
      this.updateArena();
      this.app.difficulty = PP.save.data.settings.difficulty || (this.app.test ? 'normal' : 'easy');
      const gfxLabel = () => { $('btn-gfx').textContent = 'Gráficos: ' + (!this.app.has3d ? 'simples (sem 3D)' : { '3d': '3D', '3dl': '3D leve', '2d': 'simples' }[this.app.gfx] || '3D'); };
      tap($('btn-gfx'), () => {
        if (!this.app.has3d) return;
        const next = { '3d': '3dl', '3dl': '2d', '2d': '3d' }[this.app.gfx] || '3d';
        PP.save.data.settings.gfx = next; PP.save.store();
        this.app.setGfx(next); gfxLabel();
      });
      gfxLabel();
      const diffLabel = () => { $('btn-diff').textContent = 'Dificuldade: ' + PP.difficulty().name; };
      tap($('btn-diff'), () => {
        this.app.difficulty = this.app.difficulty === 'easy' ? 'normal' : 'easy';
        PP.save.data.settings.difficulty = this.app.difficulty; PP.save.store();
        diffLabel(); this.updateRecord(); this.renderTV();
      });
      diffLabel();
      tap($('btn-tv-exit'), () => { PP.remote.close(); this.menu(); });
      tap($('btn-tv-start'), () => this.startTV());
      tap($('btn-tv-level'), () => this.cycleLevel());
      this.spatialNav();
      tap($('btn-sound'), () => {
        const on = !app.audio.enabled; app.audio.enabled = on;
        PP.save.data.settings.sound = on; PP.save.store();
        $('btn-sound').textContent = on ? 'Som: ligado' : 'Som: desligado';
      });
      app.audio.enabled = PP.save.data.settings.sound !== false;
      $('btn-sound').textContent = app.audio.enabled ? 'Som: ligado' : 'Som: desligado';
      window.addEventListener('keydown', (e) => {
        if (!$('results').hidden && this.resultsReady && e.code === 'KeyR') this.start();
      });
      this.setPlayers(1);
      this.menu();
    },
    show(id) { ['menu', 'pause', 'results', 'tv'].forEach((s) => ($(s).hidden = s !== id)); },
    totalStars() { return PP.data.levels.reduce((n, _, i) => n + this.bestStars(i), 0); },
    // Personagens: cada jogador escolhe um diferente; alguns liberam com estrelas.
    renderLooks() {
      const app = this.app, chars = PP.data.characters, stars = this.totalStars();
      app.looks = app.looks || (PP.save.data.settings.looks || [0, 1, 2, 3]).slice();
      const box = $('looks'); box.innerHTML = '';
      for (let i = 0; i < this.players; i++) {
        const c = chars[app.looks[i]] || chars[i];
        const b = document.createElement('button'); b.className = 'look'; b.id = 'look-' + i;
        b.innerHTML = `<i style="background:${c.body}"></i>P${i + 1} ${c.name}`;
        tap(b, () => {
          for (let k = 1; k <= chars.length; k++) {
            const j = (app.looks[i] + k) % chars.length;
            if ((chars[j].unlock || 0) <= stars && !app.looks.slice(0, this.players).some((x, q) => q !== i && x === j)) { app.looks[i] = j; break; }
          }
          PP.save.data.settings.looks = app.looks.slice(); PP.save.store(); this.renderLooks();
        });
        box.appendChild(b);
      }
      const nextLock = chars.filter((c) => (c.unlock || 0) > stars).sort((a, b) => a.unlock - b.unlock)[0];
      $('looks-note').textContent = nextLock ? `${nextLock.name} libera com ${nextLock.unlock} estrelas (você tem ${stars})` : `Todos os cozinheiros liberados!`;
    },
    setPlayers(n) {
      this.players = n;
      this.renderLooks();
      document.querySelectorAll('[data-players]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.players === n)));
      const pads = this.app.input.padsConnected();
      let html = '';
      if (n === 1) html = `<div><h4>Teclado</h4>${table(CONTROLS.solo)}</div><div><h4>Gamepad</h4>${table(CONTROLS.pad)}</div>`;
      else {
        html = `<div><h4>P1 · teclado</h4>${table(CONTROLS.p1)}</div><div><h4>P2 · teclado</h4>${table(CONTROLS.p2)}</div>`;
        html += `<div><h4>Gamepads</h4>${table(CONTROLS.pad)}<p class="note">O gamepad 1 controla o P1, o 2 o P2, e assim por diante.${n > 2 ? ` P3 e P4 precisam de gamepad.` : ''}</p></div>`;
      }
      $('controls').innerHTML = html;
      const need = Math.max(0, n - 2);
      $('pad-warning').hidden = !(need > 0 && pads < n);
      $('pad-warning').textContent = `Conecte ${n} gamepads para ${n} jogadores (conectados agora: ${pads}). Aperte um botão no gamepad para ele aparecer.`;
      this.updateRecord();
    },
    // Fase N libera quando a anterior tem pelo menos 1 estrela (com qualquer nº de jogadores).
    // Normal: libera com 1 estrela na fase normal anterior. Secreta: condição própria (secret.from/need/value).
    unlocked(i) {
      if (this.app.test && this.app.unlockAll) return true;
      const L = PP.data.levels, lv = L[i];
      if (lv.secret) return PP.save.bestOf(lv.secret.from, lv.secret.need) >= lv.secret.value;
      for (let j = i - 1; j >= 0; j--) if (!L[j].secret) return PP.save.bestOf(L[j].id, 'stars') >= 1;
      return true;
    },
    bestStars(i) { const lv = PP.save.data.levels[PP.data.levels[i].id] || {}; return Math.max(0, ...Object.values(lv).map((r) => r.stars)); },
    renderLevels() {
      const list = $('level-list');
      list.innerHTML = '';
      let world = null, row = null;
      PP.data.levels.forEach((lv, i) => {
        if (lv.world !== world) {
          world = lv.world;
          const h = document.createElement('div'); h.className = 'world';
          h.innerHTML = `<b>Mundo ${world}</b> <span>${(PP.data.worlds[world] || {}).name || ''}</span>`;
          list.appendChild(h);
          row = document.createElement('div'); row.className = 'world-row'; list.appendChild(row);
        }
        const b = document.createElement('button');
        const open = this.unlocked(i), st = this.bestStars(i);
        b.id = 'lvl-' + lv.id;
        b.disabled = !open;
        if (lv.secret) b.classList.add('secret');
        b.setAttribute('aria-pressed', String(i === this.app.levelIndex));
        b.innerHTML = `<span>${lv.secret ? '★ ' + lv.id : lv.id}</span><small>${open ? '★'.repeat(st) + '☆'.repeat(3 - st) : lv.secret ? 'Secreta' : 'Bloqueada'}</small>`;
        b.title = open ? lv.name : lv.secret ? lv.secret.text : 'Ganhe 1 estrela na fase anterior';
        tap(b, () => { this.app.levelIndex = i; this.renderLevels(); this.updateRecord(); this.app.toMenu(); });
        row.appendChild(b);
      });
      const def = PP.data.levels[this.app.levelIndex];
      $('level-tag').textContent = 'FASE ' + def.id;
      $('level-name').textContent = def.name;
      $('level-intro').textContent = def.intro;
      $('level-new').hidden = !def.newMechanic;
      $('level-new').textContent = def.newMechanic ? 'NOVO: ' + def.newMechanic.toUpperCase() : '';
    },
    updateRecord() {
      this.renderLevels();
      const def = PP.data.levels[this.app.levelIndex];
      const rec = PP.save.record(def.id, this.players);
      const th = PP.starsFor(def, this.players);
      $('level-record').textContent = rec.best ? `Recorde: ${rec.best} pts · ${'★'.repeat(rec.stars)}${'☆'.repeat(3 - rec.stars)}` : 'Sem recorde ainda';
      $('level-goals').textContent = `Metas (${this.players} ${this.players > 1 ? 'jogadores' : 'jogador'}): ★ ${th[0]}  ·  ★★ ${th[1]}  ·  ★★★ ${th[2]}`;
    },
    updateArena() { $('btn-arena').textContent = 'Arena: ' + PP.data.arenas[this.app.arenaIndex].name; },
    menu() {
      this.app.mode = 'campaign';
      this.app.toMenu();
      if (PP.remote.active) { this.show('tv'); this.renderTV(); PP.remote.changed(); setTimeout(() => $('btn-tv-start').focus(), 0); return; }
      this.show('menu');
      this.setPlayers(this.players);
      $('btn-start').focus();
    },
    canNext() {
      const i = this.app.levelIndex;
      return i + 1 < PP.data.levels.length && this.unlocked(i + 1);
    },
    cycleLevel() {
      const n = PP.data.levels.length;
      for (let k = 1; k <= n; k++) { const i = (this.app.levelIndex + k) % n; if (this.unlocked(i)) { this.app.levelIndex = i; break; } }
      this.app.toMenu(); this.renderTV(); PP.remote.changed();
    },
    // Começa a partida com um jogador por celular conectado (vagas compactadas em P1, P2...).
    startTV() {
      const R = PP.remote;
      if (!R.count()) { this.renderTV('Conecte um celular ou aperte A num controle ligado na TV.'); return; }
      const inGame = this.app.session && !this.app.preview;
      if (!inGame) {
        const keep = R.slots.filter(Boolean);
        R.slots = [0, 1, 2, 3].map((i) => keep[i] || null);
        R.slots.forEach((s, i) => { if (s && s.index !== i) { s.index = i; const look = PP.data.characters[(this.app.looks || [])[i] != null ? this.app.looks[i] : i]; if (s.cid) R.host.send(s.cid, { t: 'welcome', slot: i, name: look.name, color: look.body }); } });
      }
      this.players = R.slots.filter(Boolean).length;
      this.show(null);
      document.activeElement && document.activeElement.blur();
      this.app.start(this.app.levelIndex, this.players);
      R.changed();
    },
    renderTV(msg) {
      const R = PP.remote;
      if (!R.active || $('tv').hidden) return;
      $('tv-code').textContent = R.code || '····';
      if (R.code && this.qrFor !== R.code) {
        this.qrFor = R.code;
        const url = R.controllerURL();
        $('tv-url').textContent = url;
        try { const qr = window.qrcode(0, 'M'); qr.addData(url); qr.make(); $('tv-qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
        catch (e) { $('tv-qr').textContent = 'Abra o endereço abaixo no celular'; }
      }
      $('tv-slots').innerHTML = R.slots.map((s, i) => {
        const look = PP.data.characters[i];
        if (!s) return `<div class="slot"><span class="dot">P${i + 1}</span><div><b>Vaga livre</b><small>Celular ou botão A no controle</small></div></div>`;
        return `<div class="slot on ${s.online ? '' : 'off'}"><span class="dot" style="background:${look.body}">P${i + 1}</span><div><b>${look.name}</b><small>${s.local ? '🎮 Controle na TV' : s.online ? 'Celular conectado' : 'Sem sinal: reabra o controle'}</small></div></div>`;
      }).join('');
      const lv = PP.data.levels[this.app.levelIndex];
      const n = Math.max(1, R.count());
      const th = PP.starsFor(lv, n);
      $('tv-level').textContent = `Fase ${lv.id} · ${lv.name}  ·  metas ★ ${th[0]} · ★★ ${th[1]} · ★★★ ${th[2]}`;
      let status = msg || '';
      if (!status) status = R.error ? R.error : !R.ready ? 'Abrindo a sala...' : R.count() ? `${R.count()} ${R.count() > 1 ? 'jogadores prontos' : 'jogador pronto'}. Aperte Começar na TV ou no celular.` : 'Esperando celulares...';
      $('tv-status').textContent = status + (R.netStatus ? '\n' + R.netStatus : '');
      $('btn-tv-start').disabled = !R.count();
    },
    // Navegação com o controle remoto da TV box (setas + OK) entre os botões visíveis.
    spatialNav() {
      window.addEventListener('keydown', (e) => {
        const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        if (this.app.input.capture) return;
        if (['Escape', 'GoBack', 'BrowserBack', 'Backspace'].includes(e.key) && !$('tv').hidden) { e.preventDefault(); return; }
        const d = dirs[e.key];
        if (!d) return;
        if (this.navigate(d)) e.preventDefault();
      });
    },
    // Controle de videogame nos menus (chamado a cada passo do jogo).
    pollPads() {
      const inp = this.app.input;
      if (inp.capture || !inp.pads.length) return;
      const scrId = ['menu', 'pause', 'results', 'tv'].find((id) => !$(id).hidden);
      if (!scrId) return;
      const n = inp.menuNav();
      // Um controle novo apertou algo no menu: entra como mais um jogador.
      let joined = false;
      if (scrId === 'menu') inp.pads.forEach((p, i) => { if (i >= (this.players || 1) && i < 4 && p.buttons.some((b, j) => b && inp.padJust(i, j))) { this.setPlayers(i + 1); joined = true; } });
      // Modo TV: controle ligado na TV box entra numa vaga livre ao apertar um botão.
      if (scrId === 'tv' && PP.remote.active) inp.pads.forEach((p, i) => { if (!PP.remote.padSlot(i) && p.buttons.some((b, j) => b && inp.padJust(i, j)) && PP.remote.joinPad(i)) { joined = true; this.renderTV(); } });
      if (joined) return; // o primeiro aperto só entra no jogo
      if (n.dir) this.navigate({ up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[n.dir]);
      const act = document.activeElement, scr = $(scrId);
      const ok = (id) => { const b = $(id); if (b && !b.disabled && !b.hidden) { b.focus(); b.click(); return true; } return false; };
      if (n.a) { if (act && act.tagName === 'BUTTON' && scr.contains(act) && !act.disabled) act.click(); else this.navigate([0, 1]); }
      else if (n.start) { if (scrId === 'menu') ok('btn-start'); else if (scrId === 'results' && this.resultsReady) ok('btn-next') || ok('btn-again'); else if (scrId === 'tv') ok('btn-tv-start'); }
      else if (n.b) { if (scrId === 'pause') ok('btn-resume'); else if (scrId === 'results' && this.resultsReady) ok('btn-menu'); }
    },
    navigate(d) {
      {
        const scr = ['menu', 'pause', 'results', 'tv'].map($).find((el) => !el.hidden);
        if (!scr) return;
        const btns = [...scr.querySelectorAll('button')].filter((b) => !b.disabled && !b.hidden && b.offsetParent);
        if (!btns.length) return false;
        const cur = document.activeElement && btns.includes(document.activeElement) ? document.activeElement : null;
        if (!cur) { btns[0].focus(); return true; }
        const a = cur.getBoundingClientRect(), ax = a.x + a.width / 2, ay = a.y + a.height / 2;
        let best = null, bd = Infinity;
        for (const b of btns) {
          if (b === cur) continue;
          const r = b.getBoundingClientRect(), dx = r.x + r.width / 2 - ax, dy = r.y + r.height / 2 - ay;
          const along = dx * d[0] + dy * d[1];
          if (along <= 4) continue;
          const score = along + Math.abs(dx * d[1] + dy * d[0]) * 2.5;
          if (score < bd) { bd = score; best = b; }
        }
        if (best) { best.focus(); if (best.scrollIntoView) best.scrollIntoView({ block: 'nearest' }); }
        return true;
      }
    },
    start() {
      if (PP.remote.active) return this.startTV();
      this.show(null);
      document.activeElement && document.activeElement.blur();
      this.app.start(this.app.levelIndex, this.players);
    },
    showVersus(r) {
      setTimeout(() => {
        const [a, b] = r.versus;
        $('res-level').textContent = 'Versus · ' + r.level.name;
        $('res-title').textContent = a.score === b.score ? 'Empate!' : a.score > b.score ? 'Time Vermelho venceu!' : 'Time Azul venceu!';
        $('res-score').textContent = `${a.score} × ${b.score}`;
        $('res-record').textContent = 'Vermelho: P1 e P3 · Azul: P2 e P4';
        $('res-record').classList.remove('new');
        $('res-delivered').textContent = `${a.delivered} × ${b.delivered}`;
        $('res-failed').textContent = `${a.failed} × ${b.failed}`;
        $('res-tips').textContent = '—'; $('res-combo').textContent = '—'; $('res-burnt').textContent = r.stats.burnt; $('res-fires').textContent = r.stats.fires || 0;
        $('res-stars').hidden = true; $('res-secret').hidden = true; $('btn-next').hidden = true;
        $('btn-menu').textContent = 'Menu';
        this.app.audio.play('combo');
        this.show('results');
        this.resultsReady = true; $('btn-again').disabled = $('btn-menu').disabled = false; $('btn-again').focus();
        PP.remote.changed();
      }, this.app.test ? 0 : 1400);
    },
    showPause(on) { this.show(on ? 'pause' : null); if (on) $('btn-resume').focus(); $('btn-quit').textContent = PP.remote.active ? 'Voltar à sala' : 'Voltar ao menu'; },
    showResults(r) {
      if (r.versus) return this.showVersus(r);
      $('res-stars').hidden = false;
      setTimeout(() => {
        const before = PP.data.levels.map((_, i) => this.unlocked(i));
        const save = PP.save.submit(r.level.id, r.players, r.score, r.stars, { combo: r.stats.maxCombo, delivered: r.stats.delivered });
        const opened = PP.data.levels.filter((lv, i) => !before[i] && this.unlocked(i));
        const secret = opened.find((lv) => lv.secret);
        $('res-secret').hidden = !secret;
        if (secret) { $('res-secret').textContent = `Fase secreta desbloqueada: ${secret.id} · ${secret.name}!`; setTimeout(() => this.app.audio.play('combo'), 1200); }
        $('res-level').textContent = `${r.level.id} · ${r.level.name}`;
        $('res-score').textContent = r.score;
        $('res-delivered').textContent = r.stats.delivered;
        $('res-failed').textContent = r.stats.failed;
        $('res-tips').textContent = r.stats.tips;
        $('res-combo').textContent = 'x' + r.stats.maxCombo;
        $('res-burnt').textContent = r.stats.burnt;
        $('res-fires').textContent = r.stats.fires || 0;
        const idx = PP.data.levels.indexOf(r.level);
        const hasNext = idx >= 0 && idx + 1 < PP.data.levels.length && this.unlocked(idx + 1);
        $('btn-next').hidden = !hasNext;
        $('btn-menu').textContent = PP.remote.active ? 'Voltar à sala' : 'Menu';
        if (hasNext && r.stars >= 1 && idx + 1 === PP.data.levels.length - 1 && !this.bestStars(idx + 1)) this.app.audio.play('star');
        $('res-record').textContent = save.isRecord ? 'Novo recorde!' : `Recorde: ${Math.max(save.previous, r.score)} pts`;
        $('res-record').classList.toggle('new', save.isRecord);
        $('res-title').textContent = r.stars === 3 ? 'Serviço impecável!' : r.stars > 0 ? 'Turno concluído!' : 'Cozinha em apuros';
        const stars = document.querySelectorAll('#res-stars .star');
        stars.forEach((el, i) => {
          el.classList.remove('on');
          el.querySelector('small').textContent = r.thresholds[i];
          if (i < r.stars) setTimeout(() => { el.classList.add('on'); this.app.audio.play('star'); }, 350 + i * 380);
        });
        PP.remote.changed();
        this.resultsReady = false;
        $('btn-again').disabled = $('btn-menu').disabled = $('btn-next').disabled = true;
        this.show('results');
        // Evita que um aperto atrasado de Espaço pule a tela de resultado.
        setTimeout(() => { this.resultsReady = true; $('btn-again').disabled = $('btn-menu').disabled = $('btn-next').disabled = false; ($('btn-next').hidden ? $('btn-again') : $('btn-next')).focus(); }, this.app.test ? 0 : 900);
      }, this.app.test ? 0 : 1400);
    },
  });
})();
