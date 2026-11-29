// Robô de teste: joga a fase andando de verdade (busca de caminho em grade),
// sem teletransporte. Serve para provar que a fase é completável e medir o ritmo.
(function () {
  const PP = window.PP;
  class Bot {
    constructor(session, index, opts = {}) {
      this.s = session; this.p = session.players[index]; this.index = index;
      this.plan = []; this.out = this.blank(); this.idle = 0; this.opts = opts;
      this.role = opts.role || 'all';
    }
    blank() { return { mx: 0, my: 0, pick: false, use: false, dash: false }; }
    standFor(t) {
      const k = this.s.kitchen, opts = [];
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const f = k.tile(t.x + dx, t.y + dy); if (f && f.type === 'floor') opts.push(f); }
      const d = this.dist(); let best = null, bd = Infinity;
      for (const f of opts) { const v = d[f.y][f.x]; if (v < bd) { bd = v; best = f; } }
      return best;
    }
    dist() {
      const k = this.s.kitchen, D = Array.from({ length: k.h }, () => Array(k.w).fill(Infinity));
      const sx = Math.floor(this.p.x), sy = Math.floor(this.p.y), q = [[sx, sy]]; D[sy][sx] = 0;
      while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const nx = x + dx, ny = y + dy; if (!k.solid(nx, ny) && D[ny][nx] === Infinity) { D[ny][nx] = D[y][x] + 1; q.push([nx, ny]); } } }
      return D;
    }
    path(goal) {
      const k = this.s.kitchen, prev = {}, sx = Math.floor(this.p.x), sy = Math.floor(this.p.y), key = (x, y) => x + ',' + y;
      const q = [[sx, sy]]; prev[key(sx, sy)] = null;
      while (q.length) {
        const [x, y] = q.shift();
        if (x === goal.x && y === goal.y) break;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const nx = x + dx, ny = y + dy; if (!k.solid(nx, ny) && !(key(nx, ny) in prev)) { prev[key(nx, ny)] = [x, y]; q.push([nx, ny]); } }
      }
      const out = []; let c = [goal.x, goal.y];
      while (c && !(c[0] === sx && c[1] === sy)) { out.unshift(c); c = prev[key(c[0], c[1])]; }
      return out;
    }
    // Passos de plano
    go(t) { return { go: t }; }
    act(t) { return [this.go(t), { face: t, n: 0 }, { pick: true }]; }
    tick() {
      this.out = this.blank();
      if (!this.plan.length) this.plan = this.think();
      const step = this.plan[0];
      if (!step) return;
      step.age = (step.age || 0) + 1;
      if (step.age === 60 * 8 && this.opts.log) this.opts.log.push({ t: +this.s.elapsed.toFixed(1), p: this.index, step: Object.keys(step).join(','), at: [+this.p.x.toFixed(2), +this.p.y.toFixed(2)], held: this.p.held && this.p.held.kind });
      if (this.run(step)) this.plan.shift();
    }
    run(st) {
      const p = this.p;
      if (st.go) {
        if (!st.stand) st.stand = this.standFor(st.go);
        if (!st.stand) return true;
        const route = this.path(st.stand);
        const tgt = route.length ? route[0] : [st.stand.x, st.stand.y];
        const tx = tgt[0] + 0.5, ty = tgt[1] + 0.5, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
        if (!route.length && d < 0.16) return true;
        // Desvia se ficar parado (outro cozinheiro no caminho).
        st.prog = st.prog || { x: p.x, y: p.y, n: 0, side: 0 };
        if (Math.hypot(p.x - st.prog.x, p.y - st.prog.y) < 0.02) st.prog.n++; else { st.prog.n = 0; st.prog.x = p.x; st.prog.y = p.y; }
        if (st.prog.n > 20 && !st.prog.side) st.prog.side = 25;
        if (st.prog.side > 0) { st.prog.side--; this.out.mx = -dy / d - dx / d * 0.5; this.out.my = dx / d - dy / d * 0.5; if (!st.prog.side) st.prog.n = 0; return false; }
        if (d > 0.02) { this.out.mx = dx / d; this.out.my = dy / d; }
        if (this.opts.dash && route.length > 3 && d > 0.6) this.out.dash = true;
        return false;
      }
      if (st.face) { this.out.mx = Math.sign(st.face.x - Math.floor(p.x)) * 0.5; this.out.my = Math.sign(st.face.y - Math.floor(p.y)) * 0.5; return ++st.n >= 2; }
      if (st.pick) { this.out.pick = true; return true; }
      if (st.useUntil) { this.out.use = true; st.t = (st.t || 0) + 1; return st.useUntil() || st.t > 600; }
      if (st.wait) { st.t = (st.t || 0) + 1; return st.t >= st.wait; }
      return true;
    }
    think() {
      const s = this.s, k = s.kitchen, p = this.p, I = PP.items;
      const stoves = k.of('stove'), rack = k.of('rack')[0], ret = k.of('return')[0], sink = k.of('sink')[0];
      const pass = k.of('pass')[0], trash = k.of('trash')[0];
      const boards = k.of('board'), crates = k.of('crate');
      const all = [].concat(...k.tiles);
      const near = (list) => { const d = this.dist(); let b = null, bd = Infinity; for (const t of list) { const f = this.standFor(t); if (f && d[f.y][f.x] < bd) { bd = d[f.y][f.x]; b = t; } } return b; };
      const can = (r) => this.role === 'all' || this.role === r;
      const free = (t) => (!t.claim || t.claim === this) && !t.fire;
      const fires = all.filter((t) => t.fire);
      const ingOf = (rid) => Object.keys(PP.data.recipes[rid].ingredients)[0];
      if (p.held) {
        if (p.held.kind === 'extinguisher') {
          if (fires.length) { const f = near(fires); return [this.go(f), { face: f, n: 0 }, { useUntil: () => !f.fire }]; }
          return this.act(near(all.filter((t) => t.type === 'counter' && !t.item && !t.fire)));
        }
        if (p.held.kind === 'plate' && p.held.food) {
          const rid = PP.recipes.match(p.held.food);
          if (!rid) return this.act(trash);
          if (s.orders.list.some((o) => o.recipe === rid)) return this.act(pass);
          return [{ wait: 20 }];
        }
        if (p.held.kind === 'plate') return this.act(rack);
        if (p.held.kind === 'dirtyStack') return this.act(sink);
        return this.act(trash);
      }
      // Incêndio tem prioridade máxima.
      if (fires.length && (can('serve') || this.role === 'all')) {
        const ext = all.find((t) => t.item && t.item.kind === 'extinguisher' && !t.fire);
        if (ext && !s.players.some((q) => q !== p && q.held && q.held.kind === 'extinguisher')) return this.act(ext);
      }
      const ready = stoves.find((t) => t.item && I.potServable(t.item) && free(t));
      if (can('serve') && ready && rack.clean > 0) {
        ready.claim = this;
        return [...this.act(rack), ...this.act(ready), { wait: 0, then: () => { ready.claim = null; } }];
      }
      const burnt = stoves.find((t) => t.item && t.item.burnt && free(t));
      if (can('serve') && burnt) return [...this.act(burnt), ...this.act(trash), ...this.act(burnt)];
      const washNow = ret.dirty > 0 || sink.dirty > 0;
      if (can('serve') && washNow && (rack.clean === 0 || this.role === 'serve') && free(sink)) {
        sink.claim = this;
        const plan = ret.dirty > 0 ? [...this.act(ret), ...this.act(sink)] : [this.go(sink), { face: sink, n: 0 }];
        return plan.concat([{ useUntil: () => sink.dirty === 0, then: () => { sink.claim = null; } }]);
      }
      // Quais receitas faltam começar (pedidos menos panelas já dedicadas a elas).
      const need = s.orders.list.map((o) => o.recipe);
      for (const t of stoves) {
        const ing = t.item && !t.item.burnt && (t.item.contents[0] || t.assign);
        if (!ing) continue;
        const i = need.findIndex((r) => ingOf(r) === ing);
        if (i >= 0) need.splice(i, 1);
      }
      const usable = stoves.filter((t) => free(t) && t.item && t.item.kind === 'pot' && !t.item.burnt && !I.potServable(t.item));
      let fill = usable.find((t) => (t.item.contents.length || t.assign) && t.item.contents.length + (t.pending || 0) < 3);
      if (!fill && need.length) { fill = usable.find((t) => !t.item.contents.length && !t.assign && !(t.pending)); if (fill) fill.assign = ingOf(need[0]); }
      const board = boards.find((b) => !b.item && free(b));
      if (can('prep') && fill && board) {
        const ing = fill.item.contents[0] || fill.assign;
        board.claim = this; fill.pending = (fill.pending || 0) + 1;
        return [...this.act(near(crates.filter((c) => c.ingredient === ing && !c.fire))), ...this.act(board), { useUntil: () => board.item && board.item.state === 'chopped' },
          { pick: true, then: () => { board.claim = null; } }, ...this.act(fill),
          { wait: 0, then: () => { fill.pending--; if (fill.item && fill.item.contents.length >= 3) fill.assign = null; } }];
      }
      return [{ wait: 10 }];
    }
  }
  // Os passos "then" rodam ao concluir.
  const baseRun = Bot.prototype.run;
  Bot.prototype.run = function (st) { const r = baseRun.call(this, st); if (r && st.then) st.then(); return r; };

  // Joga uma partida completa e devolve o resultado.
  window.TestBot = Bot;
  window.playWithBots = function (players, seed, opts = {}) {
    const app = PP.app;
    app.start(opts.level || 0, players, seed);
    const s = app.session;
    const roles = opts.roles || [];
    const log = [];
    const bots = s.players.map((_, i) => new Bot(s, i, { dash: !!opts.dash, role: roles[i], log }));
    s.input = { forPlayer: (i) => bots[i].out };
    let guard = 0;
    while (s.state !== 'ended' && guard++ < 60 * 400) {
      if (opts.sabotageAt && Math.abs(s.elapsed - opts.sabotageAt) < 1 / 120) {
        // Simula um descuido: uma panela queima no fogão e pega fogo.
        const t = s.kitchen.of('stove').find((x) => x.item && x.item.kind === 'pot');
        t.item.contents = ['onion', 'onion', 'onion']; t.item.burnt = true; PP.stations.ignite(s, t); t.claim = { sabotage: true };
        setTimeout(() => {}, 0); s.__sab = t;
      }
      if (s.__sab && !s.__sab.fire) { s.__sab.claim = null; s.__sab = null; }
      bots.forEach((b) => b.tick()); s.update(1 / 60);
    }
    return { score: s.score, stats: s.stats, plates: s.countPlates(), pots: s.countPots(), state: s.state, log: log.slice(0, 6), fireLeft: [].concat(...s.kitchen.tiles).filter((t) => t.fire).length };
  };
})();
