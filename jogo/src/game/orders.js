// OrderSystem + ComboSystem + ScoreSystem.
(function () {
  const PP = (window.PP = window.PP || {});
  let nextId = 1;
  class Orders {
    // ledger: quem recebe pontos e estatísticas (a sessão, ou um time no versus).
    constructor(session, def, players, ledger, rng) {
      this.s = session; this.L = ledger || session; this.rng = rng || session.rng; this.cfg = def.orders; this.recipes = def.recipes;
      const D = PP.difficulty();
      this.interval = (this.cfg.interval[players] || this.cfg.interval[1]) * D.interval;
      this.expire = this.cfg.expire * D.expire;
      this.list = []; this.timer = this.interval; this.combo = 0;
    }
    start() { for (let i = 0; i < this.cfg.initial; i++) this.spawn(); }
    spawn() {
      if (this.list.length >= this.cfg.max) return;
      const r = this.recipes[Math.floor(this.rng() * this.recipes.length)];
      this.list.push({ id: nextId++, recipe: r, total: this.expire, left: this.expire, flash: 0, born: this.s.elapsed });
      this.s.sfx('order');
    }
    update(dt) {
      for (const o of this.list) { o.left -= dt; o.flash = Math.max(0, o.flash - dt); }
      for (let i = this.list.length - 1; i >= 0; i--) {
        if (this.list[i].left > 0) continue;
        this.list.splice(i, 1);
        const pen = Math.round(PP.data.scoring.expirePenalty * PP.difficulty().penalty);
        this.L.score = Math.max(0, this.L.score - pen);
        this.combo = 0; this.L.stats.failed++;
        this.s.sfx('fail');
        this.s.banner(pen ? 'Pedido perdido  −' + pen : 'Pedido perdido', '#ff6b4a');
        this.s.shake = 0.3;
      }
      this.timer -= dt;
      if (!this.list.length && this.timer > this.cfg.emptyDelay) this.timer = this.cfg.emptyDelay;
      if (this.timer <= 0) { this.spawn(); this.timer = this.interval; }
    }
    // Entrega: reconhece a receita, prioriza o pedido mais antigo dessa receita.
    deliver(food, tile) {
      const rid = PP.recipes.match(food);
      if (!rid) return { ok: false, reason: food.burnt ? 'Comida queimada' : 'Receita errada' };
      const idx = this.list.findIndex((o) => o.recipe === rid);
      if (idx < 0) return { ok: false, reason: 'Ninguém pediu isso' };
      const o = this.list.splice(idx, 1)[0];
      const S = PP.data.scoring;
      this.combo = idx === 0 ? Math.min(S.maxCombo, this.combo + 1) : 1; // fora de ordem quebra o combo
      const frac = Math.max(0, o.left / o.total);
      const tip = Math.max(1, Math.round(S.maxTip * frac)) * this.combo;
      const base = PP.data.recipes[rid].points;
      this.L.score += base + tip;
      const st = this.L.stats;
      st.delivered++; st.tips += tip; st.maxCombo = Math.max(st.maxCombo, this.combo);
      this.s.sfx('deliver');
      if (this.combo >= 2) this.s.sfx('combo');
      this.s.float(tile.x + 0.5, tile.y - 0.2, '+' + (base + tip), '#ffe066', 1.4);
      this.s.banner('Gorjeta +' + tip + (this.combo >= 2 ? '   Combo x' + this.combo : ''), '#ffe066');
      this.s.confetti(tile.x + 0.5, tile.y + 0.3);
      if (!this.list.length) this.timer = Math.min(this.timer, this.cfg.emptyDelay);
      return { ok: true, points: base + tip, tip };
    }
  }
  PP.Orders = Orders;
})();
