// Robô de teste: joga a fase andando de verdade (busca de caminho em grade, portais),
// sem teletransporte. Prova que a fase é completável e mede o ritmo para calibrar estrelas.
// Organiza "trabalhos" por pedido: partes de recipiente (sopa, grelhado, fritura, pizza)
// e partes diretas (pão, alface cortada) montadas num prato de apoio perto da janela.
(function () {
  const PP = window.PP;
  const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  const CTYPE = { soup: 'pot', grill: 'pan', fried: 'basket', pizza: 'tray' };
  const count = (list) => { const c = {}; for (const k of list) c[k] = (c[k] || 0) + 1; return c; };

  class Bot {
    constructor(session, index, opts = {}) {
      this.s = session; this.p = session.players[index]; this.index = index;
      this.plan = []; this.out = this.blank(); this.opts = opts; this.role = opts.role || 'all';
      session.__jobs = session.__jobs || {};
    }
    // Versus: cada robô usa os pedidos e a metade da arena do seu time.
    mine(t) { const s = this.s; return !s.teams || (t.x < s.kitchen.w / 2) === (this.p.team === 0); }
    orders() { return this.s.teams ? this.s.teams[this.p.team].orders : this.s.orders; }
    blank() { return { mx: 0, my: 0, pick: false, use: false, dash: false }; }
    // ---------- navegação ----------
    neighbors(x, y) {
      const k = this.s.kitchen, out = [];
      // entrar num portal é um passo que termina no par
      const lanes = (this.s.lanes || []).map((L) => L.row);
      for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (k.solid(nx, ny)) continue; if (dx && lanes.includes(y)) continue; const n = k.tile(nx, ny); out.push(n.pair ? [n.pair.x, n.pair.y] : [nx, ny]); }
      return out;
    }
    bfs() {
      const k = this.s.kitchen, D = Array.from({ length: k.h }, () => Array(k.w).fill(Infinity)), prev = {};
      const sx = Math.floor(this.p.x), sy = Math.floor(this.p.y), q = [[sx, sy]];
      if (!k.tile(sx, sy)) return { D, prev };
      D[sy][sx] = 0;
      while (q.length) {
        const [x, y] = q.shift();
        for (const [nx, ny] of this.neighbors(x, y)) if (D[ny][nx] === Infinity) { D[ny][nx] = D[y][x] + 1; prev[nx + ',' + ny] = [x, y]; q.push([nx, ny]); }
      }
      return { D, prev };
    }
    standFor(t, D) {
      const k = this.s.kitchen; D = D || this.bfs().D;
      let best = null, bd = Infinity;
      for (const [dx, dy] of DIRS) { const f = k.tile(t.x + dx, t.y + dy); if (f && f.type === 'floor' && !f.blocked && !f.portal && D[f.y][f.x] < bd) { bd = D[f.y][f.x]; best = f; } }
      return best;
    }
    reach(t) { const D = this.bfs().D; const f = this.standFor(t, D); return f ? D[f.y][f.x] : Infinity; }
    near(list) { const D = this.bfs().D; let b = null, bd = Infinity; for (const t of list) { const f = this.standFor(t, D); if (f && D[f.y][f.x] < bd) { bd = D[f.y][f.x]; b = t; } } return b; }
    go(t) { return { go: t }; }
    act(t) { return t ? [this.go(t), { face: t, n: 0 }, { pick: true }] : [{ wait: 10 }]; }
    tick() {
      this.out = this.blank();
      if (!this.plan.length) this.plan = this.think();
      const step = this.plan[0];
      if (!step) return;
      step.age = (step.age || 0) + 1;
      if (step.age > 60 * 12 && step.go) { this.plan = []; return; } // desiste e replaneja
      if (this.run(step)) { this.plan.shift(); if (step.then) step.then(); }
    }
    run(st) {
      const p = this.p, k = this.s.kitchen;
      if (st.go) {
        const cur = k.tile(Math.floor(p.x), Math.floor(p.y));
        if (cur && cur.pair && p.portalLock !== cur) { const ddx = cur.x + 0.5 - p.x, ddy = cur.y + 0.5 - p.y, dd = Math.hypot(ddx, ddy) || 1; this.out.mx = ddx / dd; this.out.my = ddy / dd; return false; }
        const { D, prev } = this.bfs();
        const stand = this.standFor(st.go, D);
        if (!stand || D[stand.y][stand.x] === Infinity) return false; // ponte fechada: espera
        let c = [stand.x, stand.y], path = [];
        const sx = Math.floor(p.x), sy = Math.floor(p.y);
        while (c && !(c[0] === sx && c[1] === sy)) { path.unshift(c); c = prev[c[0] + ',' + c[1]]; }
        let tgt = path.length ? path[0] : [stand.x, stand.y];
        if (Math.abs(tgt[0] - sx) + Math.abs(tgt[1] - sy) > 1) { // salto por portal: mira o portal vizinho
          const via = DIRS.map(([ddx, ddy]) => k.tile(sx + ddx, sy + ddy)).find((n) => n && n.pair && n.pair.x === tgt[0] && n.pair.y === tgt[1]);
          if (via) tgt = [via.x, via.y];
        }
        // carros: espera na calçada se um carro vem chegando
        const lanes = (this.s.lanes || []).map((L) => L.row);
        if (lanes.includes(tgt[1]) && !lanes.includes(sy)) {
          const danger = this.s.lanes.some((L) => L.row === tgt[1] && L.warn) || (this.s.cars || []).some((c) => Math.floor(c.y) === tgt[1] && (tgt[0] + 0.5 - c.x) * c.dir > -1.2 && Math.abs(tgt[0] + 0.5 - c.x) < 4.5);
          if (danger) return false;
        }
        const tx = tgt[0] + 0.5, ty = tgt[1] + 0.5, dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
        const ice = (k.tile(sx, sy) || {}).ice;
        if (!path.length && d < (ice ? 0.25 : 0.16) && (!ice || Math.hypot(p.vx, p.vy) < 0.35)) return true;
        st.prog = st.prog || { x: p.x, y: p.y, n: 0, side: 0 };
        if (Math.hypot(p.x - st.prog.x, p.y - st.prog.y) < 0.02) st.prog.n++; else { st.prog.n = 0; st.prog.x = p.x; st.prog.y = p.y; }
        if (st.prog.n > 20 && !st.prog.side) st.prog.side = 25;
        if (st.prog.side > 0) { st.prog.side--; this.out.mx = -dy / d - dx / d * 0.5; this.out.my = dx / d - dy / d * 0.5; if (!st.prog.side) st.prog.n = 0; return false; }
        if (d > 0.02) {
          let mx = dx / d, my = dy / d;
          if (ice) { // freia no gelo: mira na velocidade desejada (proporcional à distância)
            const want = Math.min(4.6, d * 3 + (path.length ? 3 : 0));
            mx = (dx / d) * want - p.vx; my = (dy / d) * want - p.vy; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
          }
          this.out.mx = mx; this.out.my = my;
        }
        if (this.opts.dash && path.length > 3 && d > 0.6 && !ice) this.out.dash = true;
        return false;
      }
      if (st.face) { this.out.mx = Math.sign(st.face.x - Math.floor(p.x)) * 0.5; this.out.my = Math.sign(st.face.y - Math.floor(p.y)) * 0.5; return ++st.n >= 2; }
      if (st.pick) { this.out.pick = true; return true; }
      if (st.useUntil) { this.out.use = true; st.t = (st.t || 0) + 1; return st.useUntil() || st.t > 600; }
      if (st.wait !== undefined) { st.t = (st.t || 0) + 1; return st.t >= st.wait; }
      return true;
    }
    // ---------- trabalhos por pedido ----------
    jobs() {
      const s = this.s, J = s.__jobs, live = new Set();
      for (const o of (s.teams ? s.teams.flatMap((t) => t.orders.list) : s.orders.list)) live.add(String(o.id));
      const list = this.orders().list.map((o) => (J[o.id] = J[o.id] || { id: String(o.id), recipe: o.recipe, pending: {} }));
      for (const id of Object.keys(J)) if (!live.has(id)) { // pedido entregue ou perdido: solta o que era dele
        for (const t of s.kitchen.all()) { if (t.job === id) { t.job = null; t.target = null; } if (t.stage === id) t.stage = null; }
        delete J[id];
      }
      return list;
    }
    plateOf(job) { return this.s.kitchen.all().find((t) => t.stage === job.id && t.item && t.item.kind === 'plate'); }
    missing(job) {
      const k = this.s.kitchen, need = count(PP.recipes.list(job.recipe));
      const pt = this.plateOf(job);
      for (const part of (pt && pt.item.food ? pt.item.food.parts : [])) need[part]--;
      for (const t of k.stations()) if (t.job === job.id && t.target) need[t.target]--;
      for (const t of k.all()) if (t.job === job.id && t.target && !k.stations().includes(t)) need[t.target]--; // forma fora do forno
      for (const [part, n] of Object.entries(job.pending)) need[part] = (need[part] || 0) - n;
      for (const q of this.s.players) if (q.held && q.held.kind === 'plate' && q.held.__job === job.id && q.held.food) for (const part of q.held.food.parts) need[part]--;
      return Object.entries(need).filter(([, n]) => n > 0).map(([p]) => p);
    }
    freeCounter(job) {
      const k = this.s.kitchen, pass = this.near(k.of('pass').filter((t) => this.mine(t))) || k.of('pass')[0];
      const opts = k.of('counter').filter((t) => this.mine(t) && !t.item && !t.fire && !t.stage && !t.dyn && this.reach(t) < Infinity);
      opts.sort((a, b) => (Math.abs(a.x - pass.x) + Math.abs(a.y - pass.y)) - (Math.abs(b.x - pass.x) + Math.abs(b.y - pass.y)));
      return opts[0];
    }
    think() {
      const s = this.s, k = s.kitchen, p = this.p, I = PP.items;
      const one = (type) => this.near(k.of(type).filter((t) => this.mine(t))) || k.of(type)[0];
      const rack = one('rack'), ret = one('return'), sink = one('sink'), pass = one('pass'), trash = one('trash');
      const can = (r) => this.role === 'all' || this.role === r;
      const free = (t) => (!t.claim || t.claim === this) && !t.fire;
      const all = k.all(), fires = all.filter((t) => t.fire);
      const jobs = this.jobs();
      const h = p.held;
      // ---- algo na mão ----
      if (h) {
        if (h.kind === 'extinguisher') {
          if (fires.length) { const f = this.near(fires); if (f) return [this.go(f), { face: f, n: 0 }, { useUntil: () => !f.fire }]; if (fires.some((x) => x.dyn || true)) return [{ wait: 30 }]; }
          return this.act(this.near(all.filter((t) => t.type === 'counter' && !t.item && !t.fire && !t.stage)));
        }
        if (h.kind === 'plate') {
          const rid = h.food && PP.recipes.match(h.food);
          if (rid && this.orders().list.some((o) => o.recipe === rid)) return this.act(pass);
          const job = jobs.find((j) => j.id === h.__job);
          if (job) { const spot = this.freeCounter(job); if (spot) { spot.stage = job.id; return this.act(spot); } }
          if (h.food) return this.act(trash);
          return this.act(rack);
        }
        if (h.kind === 'dirtyStack') return this.act(sink);
        if (h.kind === 'container') {
          if (h.burnt || I.wrongMix(h)) return this.act(trash);
          const st = this.near(k.stations().filter((t) => !t.item && t.type === I.def(h).station && !t.fire));
          return this.act(st || this.near(all.filter((t) => t.type === 'counter' && !t.item)));
        }
        if (h.kind === 'ingredient') {
          const ok = (t) => t && t.item && ((t.item.kind === 'plate' && I.canAddPart(t.item, I.key(h))) || (t.item.kind === 'container' && I.canAccept(t.item, h)));
          if (this.dest && ok(this.dest)) {
            if (this.reach(this.dest) === Infinity) { const belt = this.near(k.of('belt').filter((b) => !b.item)); if (belt) return this.act(belt); }
            return this.act(this.dest);
          }
          const alt = this.near(all.filter((t) => t.stage && ok(t)));
          if (alt) { this.dest = alt; return this.act(alt); }
          if (h.state === 'whole' && PP.data.ingredients[h.type].chop && this.dest) { const b = this.near(k.of('board').filter((x) => !x.item)); if (b) return this.act(b); }
        }
        return this.act(trash);
      }
      this.dest = null;
      // ---- incêndio ----
      if (fires.length) {
        const ext = all.find((t) => t.item && t.item.kind === 'extinguisher');
        if (ext && !s.players.some((q) => q !== p && q.held && q.held.kind === 'extinguisher')) return this.act(ext);
      }
      if (can('serve')) {
        // prato de apoio completo -> entrega
        for (const job of jobs) {
          const pt = this.plateOf(job);
          if (pt && free(pt) && PP.recipes.match(pt.item.food) === job.recipe) { pt.claim = this; return [...this.act(pt), { wait: 0, then: () => { pt.claim = null; pt.stage = null; } }]; }
        }
        // recipiente pronto -> prato
        for (const job of jobs) {
          const ct = k.stations().find((t) => t.job === job.id && t.item && t.item.kind === 'container' && I.servable(t.item) && free(t));
          if (!ct) continue;
          const pt = this.plateOf(job);
          if (PP.recipes.list(job.recipe).length === 1 || pt) {
            if (pt && !free(pt)) continue;
            if (!pt && !rack.clean) continue;
            ct.claim = this; if (pt) pt.claim = this;
            const plan = pt ? [...this.act(pt), { wait: 0, then: () => { if (p.held) p.held.__job = job.id; pt.stage = null; pt.claim = null; } }] : [...this.act(rack), { wait: 0, then: () => { if (p.held) p.held.__job = job.id; } }];
            return [...plan, ...this.act(ct), { wait: 0, then: () => { ct.claim = null; if (!ct.item || !ct.item.contents.length) { ct.job = null; ct.target = null; } } }];
          }
          if (rack.clean) return [...this.act(rack), { wait: 0, then: () => { if (p.held) p.held.__job = job.id; } }];
        }
        const bad = k.stations().find((t) => t.item && t.item.kind === 'container' && (t.item.burnt || I.wrongMix(t.item)) && free(t));
        if (bad) return [...this.act(bad), ...this.act(trash)];
        if ((ret.dirty > 0 || sink.dirty > 0) && (rack.clean === 0 || this.role === 'serve') && free(sink)) {
          sink.claim = this;
          const plan = ret.dirty > 0 ? [...this.act(ret), ...this.act(sink)] : [this.go(sink), { face: sink, n: 0 }];
          return plan.concat([{ useUntil: () => sink.dirty === 0, then: () => { sink.claim = null; } }]);
        }
      }
      if (can('prep')) {
        for (const job of jobs) {
          const plan = this.prepFor(job);
          if (plan) return plan;
        }
      }
      if (can('serve') && ret.dirty > 0 && free(sink)) return [...this.act(ret), ...this.act(sink), { useUntil: () => sink.dirty === 0 }];
      return [{ wait: 10 }];
    }
    prepFor(job) {
      const s = this.s, k = s.kitchen, I = PP.items, p = this.p;
      const rack = this.near(k.of('rack').filter((t) => this.mine(t))) || k.of('rack')[0];
      const free = (t) => (!t.claim || t.claim === this) && !t.fire;
      // primeiro completa recipientes já reservados para este pedido
      const mine = k.all().filter((t) => t.job === job.id && t.target && t.item && t.item.kind === 'container' && !t.item.burnt && t.item.contents.length + (t.pendingList || []).length < t.target.split(':')[1].split('+').length);
      const parts = [...mine.map((t) => t.target), ...this.missing(job)];
      for (const part of parts) {
        const [pre, rest] = part.split(':');
        if (CTYPE[pre]) {
          const want = rest.split('+');
          // recipiente já deste trabalho, ou um livre (vazio ou com conteúdo compatível)
          const fits = (c) => { const have = count(c.contents), need = count(want); return Object.keys(have).every((x) => have[x] <= (need[x] || 0)); };
          let ct = mine.find((t) => t.target === part) || null;
          if (!ct && k.all().some((t) => t.job === job.id && t.target === part)) continue;
          if (!ct) {
            ct = k.all().filter((t) => this.mine(t) && !t.job && t.item && t.item.kind === 'container' && t.item.ctype === CTYPE[pre] && !t.item.burnt && fits(t.item) && free(t) && this.reach(t) < Infinity)
              .sort((a, b) => b.item.contents.length - a.item.contents.length)[0];
            if (!ct) continue;
            ct.job = job.id; ct.target = part;
          }
          const c = ct.item;
          // forma de pizza fora do forno: leva ao forno primeiro
          if (!k.stations().includes(ct)) {
            const oven = k.stations().find((t) => !t.item && t.type === I.def(c).station && !t.fire);
            if (!oven) continue;
            ct.job = null; ct.target = null; oven.job = job.id; oven.target = part;
            return [...this.act(ct), ...this.act(oven)];
          }
          const missingIng = count(want);
          for (const x of c.contents) missingIng[x]--;
          for (const x of ct.pendingList || []) missingIng[x]--;
          const base = I.def(c).base;
          let ing = Object.keys(missingIng).find((x) => missingIng[x] > 0 && (!base || (x === base) === !c.contents.concat(ct.pendingList || []).includes(base)));
          if (!ing) continue;
          return this.fetch(ing, PP.data.ingredients[ing].chop ? 'chopped' : 'whole', ct, () => { (ct.pendingList = ct.pendingList || []).push(ing); }, () => { ct.pendingList.splice(ct.pendingList.indexOf(ing), 1); });
        }
        // parte direta: precisa do prato de apoio
        let pt = this.plateOf(job);
        if (!pt) {
          // adota prato órfão compatível
          const orphan = k.all().find((t) => this.mine(t) && !t.stage && t.type === 'counter' && t.item && t.item.kind === 'plate' && t.item.food && PP.recipes.list(job.recipe).length >= t.item.food.parts.length && t.item.food.parts.every((x) => PP.recipes.list(job.recipe).includes(x)));
          if (orphan) { orphan.stage = job.id; pt = orphan; }
          else {
            if (!rack.clean || s.players.some((q) => q.held && q.held.kind === 'plate' && q.held.__job === job.id)) continue;
            return [...this.act(rack), { wait: 0, then: () => { if (p.held) p.held.__job = job.id; } }];
          }
        }
        job.pending[part] = (job.pending[part] || 0) + 1;
        const done = () => { job.pending[part]--; };
        return this.fetch(pre, rest, pt, null, done, true);
      }
      return null;
    }
    // Busca ingrediente na caixa, corta se preciso e leva ao destino.
    fetch(type, state, dest, onStart, onDone, preCounted) {
      const k = this.s.kitchen;
      // destino do outro lado (ponte aberta): manda pela esteira
      const beltTo = () => {
        if (this.reach(dest) < Infinity) return dest;
        const belt = this.near(k.of('belt').filter((b) => !b.item));
        return belt || dest;
      };
      // ingrediente solto num balcão/esteira serve antes de ir à caixa
      const loose = k.all().filter((t) => this.mine(t) && (t.type === 'counter' || t.type === 'belt') && !t.stage && !t.claim && t.item && t.item.kind === 'ingredient' && t.item.type === type && (t.item.state === state || (state === 'chopped' && t.item.state === 'whole')) && this.reach(t) < Infinity)
        .sort((a, b) => this.reach(a) - this.reach(b))[0];
      const crate = this.near(k.of('crate').filter((c) => c.ingredient === type && !c.fire && this.mine(c)));
      if (loose && (!crate || this.reach(loose) <= this.reach(crate) + 2)) {
        if (onStart) onStart();
        loose.claim = this;
        const fin = { wait: 0, then: () => { if (onDone) onDone(); } };
        const take = [...this.act(loose), { wait: 0, then: () => { loose.claim = null; } }];
        if (loose.item.state === state) { this.dest = dest; return [...take, ...this.act(beltTo()), fin]; }
        const board = this.near(k.of('board').filter((b) => this.mine(b) && !b.item && (!b.claim || b.claim === this) && !b.fire));
        if (board) { board.claim = this; this.dest = dest; return [...take, ...this.act(board), { useUntil: () => board.item && board.item.state === 'chopped' }, { pick: true, then: () => { board.claim = null; } }, ...this.act(beltTo()), fin]; }
        loose.claim = null; if (onDone) onDone(); return null;
      }
      if (!crate) { if (onDone && preCounted) onDone(); return null; }
      if (onStart) onStart();
      const finish = { wait: 0, then: () => { if (onDone) onDone(); } };
      if (state === 'chopped') {
        const board = this.near(k.of('board').filter((b) => !b.item && (!b.claim || b.claim === this) && !b.fire));
        if (!board) { if (onDone) onDone(); return null; }
        board.claim = this;
        this.dest = dest;
        return [...this.act(crate), ...this.act(board), { useUntil: () => board.item && board.item.state === 'chopped' },
          { pick: true, then: () => { board.claim = null; } }, { wait: 0, then: () => { const d = beltTo(); if (d !== dest) this.plan.splice(1, 3, ...this.act(d)); } }, ...this.act(dest), finish];
      }
      this.dest = dest;
      return [...this.act(crate), { wait: 0, then: () => { const d = beltTo(); if (d !== dest) this.plan.splice(1, 3, ...this.act(d)); } }, ...this.act(dest), finish];
    }
  }
  window.TestBot = Bot;

  // Joga uma partida completa e devolve o resultado.
  window.playWithBots = function (players, seed, opts = {}) {
    const app = PP.app;
    app.start(opts.level || 0, players, seed);
    const s = app.session;
    const roles = opts.roles || [];
    const bots = s.players.map((_, i) => new Bot(s, i, { dash: !!opts.dash, role: roles[i] }));
    s.input = { forPlayer: (i) => bots[i].out };
    let guard = 0;
    while (s.state !== 'ended' && guard++ < 60 * 600) {
      if (opts.sabotageAt && Math.abs(s.elapsed - opts.sabotageAt) < 1 / 120) {
        // Simula um descuido: um recipiente queima na estação e pega fogo.
        const t = s.kitchen.stations().find((x) => x.item && x.item.kind === 'container' && !x.job);
        if (t) { t.item.contents = [PP.items.def(t.item).accepts[0].split(':')[0]]; t.item.burnt = true; PP.stations.ignite(s, t); t.claim = { sabotage: true }; s.__sab = t; }
      }
      if (s.__sab && !s.__sab.fire) { s.__sab.claim = null; s.__sab = null; }
      bots.forEach((b) => b.tick()); s.update(1 / 60);
    }
    return { score: s.score, stats: s.stats, plates: s.countPlates(), pots: s.countPots(), state: s.state, fireLeft: s.kitchen.all().filter((t) => t.fire).length };
  };
})();
