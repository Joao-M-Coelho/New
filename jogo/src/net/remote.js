// Modo TV: a TV hospeda a sala e cada celular conectado vira um jogador (P1..P4).
// Protocolo (objetos JSON):
//   celular -> TV: hello{id} · in{mx,my,use,pick,dash} (pick/dash são contadores) · cmd{c}
//   TV -> celular: welcome{slot,name,color} · full · state{screen,...} · buzz{p}
(function () {
  const PP = (window.PP = window.PP || {});
  const MAX = 4;
  const blankIn = () => ({ mx: 0, my: 0, use: false, pick: 0, dash: 0 });

  // Vibração no celular conforme o som do evento: do próprio jogador ou para todos.
  const FEEL_PLAYER = { pick: [12], drop: [12], plop: [18], pour: [25], deny: [35, 40, 35], chopDone: [30], washDone: [25], trash: [30], putOut: [60] };
  const FEEL_ALL = { deliver: [50, 40, 80], fail: [120, 60, 120], fire: [250], go: [80], end: [200, 80, 200] };

  const R = (PP.remote = {
    FEEL_PLAYER, FEEL_ALL,
    active: false, ready: false, code: null, error: null,
    slots: Array.from({ length: MAX }, () => null),
    byConn: new Map(),

    open() {
      if (this.active) return;
      this.active = true; this.ready = false; this.error = null;
      if (window.PP_NO_NET) { this.error = 'Esta versão de visualização não pode abrir conexões. Para usar celulares como controle, abra o jogo pelo endereço do site na TV box.'; this.changed(); return; }
      this.slots = Array.from({ length: MAX }, () => null); this.byConn.clear();
      this.host = new PP.net.Host({
        onReady: (code) => { this.code = code; this.ready = true; this.changed(); },
        onError: (msg) => { this.error = msg; this.changed(); },
        onMessage: (cid, m) => this.message(cid, m),
        onLeave: (cid) => this.leave(cid),
        onStatus: (txt) => { this.netStatus = txt; this.changed(); },
      });
      this.host.open();
      this.changed();
    },
    close() {
      if (!this.active) return;
      this.broadcast({ t: 'state', screen: 'closed' });
      if (this.host) this.host.close(); this.active = false; this.ready = false; this.code = null;
      this.slots = Array.from({ length: MAX }, () => null); this.byConn.clear();
      this.changed();
    },
    controllerURL() {
      const u = new URL('controle.html', location.href);
      let q = PP.net.config().query;
      if (this.host && this.host.relayOnly && !/net=relay/.test(q)) q = (q ? q + '&' : '') + 'net=relay'; // TV sem WebRTC
      u.search = q ? '?' + q : '';
      u.hash = this.code || '';
      return u.href;
    },
    count() { return this.slots.filter(Boolean).length; },
    connected() { return this.slots.filter((s) => s && s.online).length; },

    message(cid, m) {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') return this.join(cid, String(m.id || cid).slice(0, 40));
      if (m.t === 'ping') return this.host.send(cid, { t: 'pong', at: m.at });
      const slot = this.byConn.get(cid);
      if (!slot) return;
      if (m.t === 'in') {
        slot.in = {
          mx: Math.max(-1, Math.min(1, +m.mx || 0)), my: Math.max(-1, Math.min(1, +m.my || 0)),
          use: !!m.use, pick: m.pick | 0, dash: m.dash | 0,
        };
        slot.last = performance.now();
      } else if (m.t === 'cmd') this.command(slot, m.c);
    },
    join(cid, id) {
      let i = this.slots.findIndex((s) => s && s.id === id); // reconexão volta para a mesma vaga
      if (i < 0) {
        // Durante a partida, só reaproveita vagas de jogadores existentes.
        const inGame = PP.app.session && !PP.app.preview;
        i = inGame ? -1 : this.slots.findIndex((s) => !s);
        if (i < 0) { this.host.send(cid, { t: 'full', inGame }); return; }
        this.slots[i] = { id, index: i, in: blankIn(), prevPick: 0, prevDash: 0, justPick: false, justDash: false };
      }
      const s = this.slots[i];
      if (s.cid && s.cid !== cid) this.byConn.delete(s.cid);
      s.cid = cid; s.online = true; s.last = performance.now(); s.ctxKey = null;
      s.prevPick = s.in.pick = 0; s.prevDash = s.in.dash = 0;
      this.byConn.set(cid, s);
      const look = PP.data.characters[(PP.app.looks || [])[i] != null ? PP.app.looks[i] : i];
      this.host.send(cid, { t: 'welcome', slot: i, name: look.name, color: look.body });
      this.sendState(cid);
      PP.app.audio.play('order');
      this.changed();
    },
    leave(cid) {
      const s = this.byConn.get(cid);
      this.byConn.delete(cid);
      if (!s) return;
      s.online = false; s.in = blankIn();
      // Fora da partida, a vaga fica livre para outro celular; durante a partida, pausa.
      if (!PP.app.session || PP.app.preview) this.slots[s.index] = null;
      else if (this.screen() === 'playing') PP.app.setPaused(true);
      this.changed();
    },
    // Controle de videogame ligado na TV box ocupa uma vaga como se fosse um celular.
    joinPad(pi) {
      if (this.slots.some((s) => s && s.local && s.pad === pi)) return false;
      if (PP.app.session && !PP.app.preview) return false;
      const i = this.slots.findIndex((s) => !s);
      if (i < 0) return false;
      this.slots[i] = { id: 'pad' + pi, index: i, local: true, pad: pi, online: true, last: Infinity, in: blankIn(), prevPick: 0, prevDash: 0, justPick: false, justDash: false };
      PP.app.audio.play('order');
      this.changed();
      return true;
    },
    padSlot(pi) { return this.slots.find((s) => s && s.local && s.pad === pi) || null; },
    kick(i) { const s = this.slots[i]; if (!s) return; if (s.cid) { this.host.send(s.cid, { t: 'full', kicked: true }); this.byConn.delete(s.cid); } this.slots[i] = null; this.changed(); },

    // Comandos de menu enviados pelo celular (qualquer jogador pode usar).
    command(slot, c) {
      const UI = PP.UI, app = PP.app, s = app.session;
      const screen = this.screen();
      if (c === 'start' && screen === 'lobby' && this.count()) UI.startTV();
      else if (c === 'pause' && screen === 'playing') app.setPaused(true);
      else if (c === 'resume' && screen === 'paused') app.setPaused(false);
      else if (c === 'restart' && (screen === 'paused' || screen === 'results')) UI.startTV();
      else if (c === 'next' && screen === 'results' && UI.canNext()) { app.levelIndex++; UI.startTV(); }
      else if (c === 'lobby' && (screen === 'paused' || screen === 'results')) UI.menu();
      else if (c === 'level' && screen === 'lobby') UI.cycleLevel();
      void s;
    },
    screen() {
      const app = PP.app, s = app.session;
      if (!s || app.preview) return 'lobby';
      if (s.state === 'ended') return 'results';
      if (s.paused) return 'paused';
      return 'playing';
    },
    stateMsg() {
      const lv = PP.data.levels[PP.app.levelIndex];
      return { t: 'state', screen: this.screen(), level: lv.id + ' · ' + lv.name, players: this.count(), canNext: PP.UI.canNext ? PP.UI.canNext() : false };
    },
    sendState(cid) { this.host.send(cid, this.stateMsg()); },
    broadcast(msg) { if (!this.host || !this.host.send) return; for (const s of this.slots) if (s && s.online && s.cid) this.host.send(s.cid, msg); },
    changed() {
      if (this.active) {
        const st = JSON.stringify(this.stateMsg());
        if (st !== this.lastState) { this.lastState = st; this.broadcast(JSON.parse(st)); }
      }
      if (PP.UI && PP.UI.renderTV) PP.UI.renderTV();
    },

    // Chamado pelo som de cada evento do jogo (ver Session.sfx).
    feel(name, actor) {
      if (!this.active) return;
      const own = FEEL_PLAYER[name], all = FEEL_ALL[name];
      if (own && actor) { const s = this.slots[actor.index]; if (s && s.online && s.cid) this.host.send(s.cid, { t: 'buzz', p: own }); }
      if (all) this.broadcast({ t: 'buzz', p: all });
    },

    // Integração com o InputManager (um passo de simulação por vez).
    beginFrame() {
      if (!this.active) return;
      const now = performance.now();
      for (const s of this.slots) {
        if (!s) continue;
        if (s.online && now - s.last > 3000) s.in = { ...s.in, mx: 0, my: 0, use: false }; // celular parou de mandar: solta tudo
        s.justPick = s.in.pick !== s.prevPick; s.justDash = s.in.dash !== s.prevDash;
      }
      const sc = this.screen();
      if (sc !== this.lastScreen) { this.lastScreen = sc; this.changed(); }
      // Contexto de cada jogador (rótulos dos botões e o que está segurando), ~10x por segundo.
      const ses = PP.app.session;
      if (ses && !PP.app.preview && now - (this.ctxAt || 0) > 100) {
        this.ctxAt = now;
        for (const s of this.slots) {
          if (!s || !s.online || !s.cid || !ses.players[s.index]) continue;
          const d = PP.interaction.describe(ses.players[s.index], ses);
          const key = JSON.stringify(d);
          if (key !== s.ctxKey) { s.ctxKey = key; this.host.send(s.cid, { t: 'ctx', ...d }); }
        }
      }
    },
    endFrame() {
      if (!this.active) return;
      for (const s of this.slots) if (s) { s.prevPick = s.in.pick; s.prevDash = s.in.dash; s.justPick = s.justDash = false; }
    },
    input(i) {
      const s = this.active && this.slots[i];
      if (!s || s.local) return null;
      return { mx: s.in.mx, my: s.in.my, use: s.in.use, pick: s.justPick, dash: s.justDash };
    },
  });
})();
