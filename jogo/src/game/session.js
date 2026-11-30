// GameManager de uma partida: timer da fase, ordem de atualização dos sistemas,
// efeitos visuais e cálculo do resultado.
(function () {
  const PP = (window.PP = window.PP || {});
  class Session {
    constructor({ def, players, input, audio, seed = 1, onEnd = () => {}, looks }) {
      this.def = def; this.input = input; this.audio = audio; this.onEnd = onEnd;
      this.rng = PP.util.rng(seed);
      this.kitchen = new PP.Kitchen(def);
      this.players = def.spawns.slice(0, players).map((sp, i) => new PP.Player(i, sp[0], sp[1], PP.data.characters[(looks && looks[i]) != null ? looks[i] : i]));
      this.orders = new PP.Orders(this, def, players);
      // Versus: dois times (P1+P3 contra P2+P4), cada um com seus pedidos (mesma sequência) e pontos.
      if (def.versus) {
        const perTeam = Math.max(1, Math.ceil(players / 2));
        this.teams = [0, 1].map((i) => {
          const team = { id: i, score: 0, stats: { delivered: 0, failed: 0, tips: 0, maxCombo: 0 } };
          team.orders = new PP.Orders(this, def, perTeam, team, PP.util.rng(seed + 99));
          return team;
        });
        this.players.forEach((p) => { p.team = p.index % 2; });
      }
      this.timeLeft = def.duration; this.elapsed = 0;
      this.state = 'countdown'; this.countdown = 2.6; this.lastCount = 4;
      this.paused = false; this.score = 0; this.shake = 0;
      this.stats = { delivered: 0, failed: 0, tips: 0, maxCombo: 0, burnt: 0, wasted: 0, chopped: 0, fires: 0 };
      this.returns = []; this.fx = []; this.floaters = []; this.banners = [];
      this.lastTick = Math.ceil(def.duration);
      this.result = null; this.burning = 0;
      PP.dynamic.init(this);
      PP.traffic.init(this);
    }
    // ---- feedback ----
    sfx(n) { if (this.audio) this.audio.play(n); if (this.preview) return; if (PP.remote) PP.remote.feel(n, this.actor); if (PP.app && PP.app.input && PP.app.input.feel) PP.app.input.feel(n, this.actor); }
    float(x, y, text, color, scale = 1) { this.floaters.push({ x, y, text, color, scale, life: 1.2, max: 1.2 }); }
    banner(text, color) { const same = this.banners.find((b) => b.text === text); if (same) { same.life = 1.8; return; } this.banners.push({ text, color, life: 1.8 }); if (this.banners.length > 3) this.banners.shift(); }
    deny(x, y, text) {
      this.sfx('deny');
      if (!this.floaters.some((f) => f.text === text && f.life > 0.9)) this.float(x, y, text, '#ffb3a7', 0.8);
    }
    denyTile(t, text) { this.deny(t.x + 0.5, t.y - 0.2, text); }
    particle(o) { if (this.fx.length < (PP.isTV ? 60 : 400) && (!PP.isTV || Math.random() < 0.5)) this.fx.push(o); } // TV: menos partículas
    puff(x, y, color, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; this.particle({ x, y, vx: Math.cos(a) * 1.5, vy: Math.sin(a) * 1.5, life: 0.4, max: 0.4, color, size: 0.08, kind: 'dot' }); } }
    bits(x, y, color) { for (let i = 0; i < 3; i++) this.particle({ x: x + (Math.random() - 0.5) * 0.3, y, vx: (Math.random() - 0.5) * 2.5, vy: -1.5 - Math.random() * 1.5, g: 9, life: 0.45, max: 0.45, color, size: 0.06, kind: 'dot' }); }
    steam(x, y) { this.particle({ x: x + (Math.random() - 0.5) * 0.3, y, vx: (Math.random() - 0.5) * 0.2, vy: -0.6, life: 1.1, max: 1.1, color: 'rgba(255,255,255,0.55)', size: 0.12, grow: 0.15, kind: 'smoke' }); }
    smoke(x, y, a = 0.8) { this.particle({ x: x + (Math.random() - 0.5) * 0.4, y, vx: (Math.random() - 0.5) * 0.3, vy: -0.8, life: 1.6, max: 1.6, color: `rgba(50,45,45,${a})`, size: 0.16, grow: 0.3, kind: 'smoke' }); }
    confetti(x, y) {
      const cols = ['#ffe066', '#5fe0a8', '#ff6b6b', '#6cc4ff', '#ffffff'];
      for (let i = 0; i < 18; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2; const sp = 2 + Math.random() * 3; this.particle({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 7, life: 0.9, max: 0.9, color: cols[i % cols.length], size: 0.07, kind: 'dot' }); }
    }
    // Portais: entrar no centro de um leva ao par; só reativa depois de sair dele.
    portal(p) {
      const t = this.kitchen.tile(Math.floor(p.x), Math.floor(p.y));
      if (p.portalLock && t !== p.portalLock) p.portalLock = null;
      if (!t || !t.pair || p.portalLock || t.type !== 'floor') return;
      if (Math.hypot(p.x - (t.x + 0.5), p.y - (t.y + 0.5)) > 0.35) return;
      const o = t.pair;
      this.puff(p.x, p.y, '#b9a6ff', 8);
      p.x = o.x + 0.5; p.y = o.y + 0.5; p.portalLock = o;
      this.puff(p.x, p.y, '#b9a6ff', 8); this.sfx('portal');
    }
    // Pedidos da janela usada: no versus, cada lado tem a sua.
    ordersFor(tile) { return this.teams ? this.teams[tile.x < this.kitchen.w / 2 ? 0 : 1].orders : this.orders; }
    queueReturn(pass) { this.returns.push({ t: this.def.plateReturnDelay, pass }); }

    // ---- laço principal ----
    update(dt) {
      this.updateFx(dt);
      if (this.paused || this.state === 'ended') return;
      this.elapsed += dt;
      const n = this.players.length;
      const inputs = this.players.map((p) => this.input.forPlayer(p.index, n));
      if (this.state === 'countdown') {
        this.countdown -= dt;
        const c = Math.ceil(this.countdown);
        if (c < this.lastCount && c > 0) { this.lastCount = c; this.sfx('count'); }
        if (this.countdown <= 0) { this.state = 'playing'; if (this.teams) this.teams.forEach((t) => t.orders.start()); else this.orders.start(); this.sfx('go'); this.banner('Já!', '#5fe0a8'); }
        for (const p of this.players) p.update(dt, { mx: 0, my: 0 }, this);
        return;
      }
      this.timeLeft -= dt;
      const sec = Math.ceil(this.timeLeft);
      if (sec < this.lastTick) { this.lastTick = sec; if (sec <= 10 && sec > 0) this.sfx('tick'); }

      for (let i = 0; i < n; i++) this.players[i].update(dt, inputs[i], this);
      for (const p of this.players) PP.physics.walls(p, this.kitchen);
      PP.physics.players(this.players, this.kitchen, this);
      for (const p of this.players) this.portal(p);
      const busy = new Set();
      for (let i = 0; i < n; i++) {
        const p = this.players[i];
        this.actor = p; // quem causou o efeito (para a vibração no celular certo)
        if (inputs[i].pick) PP.interaction.pick(p, this);
        if (inputs[i].use) PP.interaction.use(p, this, dt, busy); else p.working = null;
        this.actor = null;
      }
      PP.dynamic.update(this, dt);
      PP.traffic.update(this, dt);
      PP.stations.update(this, dt);
      if (this.teams) this.teams.forEach((t) => t.orders.update(dt)); else this.orders.update(dt);
      if (this.timeLeft <= 0) this.end();
    }
    updateFx(dt) {
      this.shake = Math.max(0, this.shake - dt);
      for (let i = this.fx.length - 1; i >= 0; i--) {
        const f = this.fx[i];
        f.life -= dt; if (f.life <= 0) { this.fx.splice(i, 1); continue; }
        if (f.g) f.vy += f.g * dt;
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (f.grow) f.size += f.grow * dt;
      }
      for (let i = this.floaters.length - 1; i >= 0; i--) { const f = this.floaters[i]; f.life -= dt; f.y -= dt * 0.6; if (f.life <= 0) this.floaters.splice(i, 1); }
      for (let i = this.banners.length - 1; i >= 0; i--) { this.banners[i].life -= dt; if (this.banners[i].life <= 0) this.banners.splice(i, 1); }
    }
    end() {
      this.timeLeft = 0; this.state = 'ended';
      for (const p of this.players) { p.vx = p.vy = 0; p.working = null; }
      const n = this.players.length;
      const th = PP.starsFor(this.def, n);
      const stars = th.filter((v) => this.score >= v).length;
      this.result = { score: this.score, stars, thresholds: th, players: n, stats: { ...this.stats }, level: this.def };
      if (this.teams) { this.result.versus = this.teams.map((t) => ({ score: t.score, delivered: t.stats.delivered, failed: t.stats.failed })); this.result.stars = 0; }
      this.sfx('end');
      this.onEnd(this.result);
    }
    // Conta todos os pratos do jogo (para detectar duplicação ou sumiço).
    countPlates() {
      let n = this.returns.length;
      const add = (it) => { if (!it) return; if (it.kind === 'plate') n++; else if (it.kind === 'dirtyStack') n += it.n; };
      for (const row of this.kitchen.tiles) for (const t of row) {
        add(t.item);
        if (t.type === 'rack') n += t.clean;
        if (t.type === 'sink' || t.type === 'return') n += t.dirty;
      }
      for (const p of this.players) add(p.held);
      return n;
    }
    countPots() {
      let n = 0;
      for (const row of this.kitchen.tiles) for (const t of row) if (t.item && t.item.kind === 'container') n++;
      for (const p of this.players) if (p.held && p.held.kind === 'container') n++;
      return n;
    }
  }
  PP.Session = Session;
})();
