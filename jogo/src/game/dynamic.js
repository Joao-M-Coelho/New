// DynamicKitchenSystem: blocos que alternam de tipo em ciclos (pontes, gelo que racha,
// paredes que se movem) e esteiras que levam itens. Configuração por fase:
//   dynamic: { g: { base: 'floor', alt: 'void', cycle: [abertoSeg, fechadoSeg], offset, warn, name } }
//   esteiras no mapa: > < ^ v  (balcão que move o item a cada beltStep segundos)
(function () {
  const PP = (window.PP = window.PP || {});
  const DIR = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };
  const D = (PP.dynamic = {
    DIR,
    init(s) {
      s.dyn = {};
      for (const [ch, cfg] of Object.entries(s.def.dynamic || {})) s.dyn[ch] = { phase: 'base', t: cfg.cycle[0] - (cfg.offset || 0), cfg, warned: false };
    },
    update(s, dt) {
      const k = s.kitchen;
      for (const [ch, st] of Object.entries(s.dyn || {})) {
        const cfg = st.cfg, tiles = k.all().filter((t) => t.dyn === ch);
        st.t -= dt;
        const warn = st.t <= (cfg.warn || 3);
        for (const t of tiles) t.warn = warn;
        if (warn && !st.warned) {
          st.warned = true;
          s.sfx('warn');
          const msg = cfg.msgs ? cfg.msgs[st.phase === 'base' ? 0 : 1] : null;
          if (msg) s.banner(msg, '#ffd24a');
        }
        if (st.t > 0) continue;
        const next = st.phase === 'base' ? 'alt' : 'base';
        const type = next === 'base' ? cfg.base : cfg.alt;
        // balcão com item não some: adia um pouco
        if (type !== 'counter' && tiles.some((t) => t.item)) { st.t = 0.5; continue; }
        for (const t of tiles) { k.retype(t, type); t.warn = false; if (type === 'void') t.fire = null; }
        st.phase = next; st.warned = false; st.t = next === 'base' ? cfg.cycle[0] : cfg.cycle[1];
        s.sfx('platform'); s.shake = Math.max(s.shake, 0.15);
        if (type !== 'floor') for (const p of s.players) if (tiles.includes(k.tile(Math.floor(p.x), Math.floor(p.y)))) D.rescue(s, p);
      }
      D.belts(s, dt);
    },
    // Tira o cozinheiro de um bloco que virou sólido, para o chão livre mais próximo.
    rescue(s, p) {
      const k = s.kitchen, sx = Math.floor(p.x), sy = Math.floor(p.y), seen = new Set([sx + ',' + sy]), q = [[sx, sy]];
      while (q.length) {
        const [x, y] = q.shift();
        const t = k.tile(x, y);
        if (t && t.type === 'floor' && !t.blocked && !t.dyn) { p.x = x + 0.5; p.y = y + 0.5; p.vx = p.vy = 0; s.puff(p.x, p.y, '#ffffff', 6); return; }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const key = x + dx + ',' + (y + dy); if (!seen.has(key) && k.tile(x + dx, y + dy)) { seen.add(key); q.push([x + dx, y + dy]); } }
      }
    },
    belts(s, dt) {
      const k = s.kitchen, step = s.def.beltStep || 0.9;
      const belts = k.of('belt');
      if (!belts.length) return;
      s.beltT = (s.beltT || 0) + dt;
      for (const t of belts) if (t.slide) t.slide = Math.max(0, t.slide - dt / step);
      if (s.beltT < step) return;
      s.beltT -= step;
      // do fim para o começo, para os itens andarem em fila
      const order = belts.slice().sort((a, b) => D.depth(k, b) - D.depth(k, a));
      for (const t of order) {
        if (!t.item || t.moved) continue;
        const [dx, dy] = DIR[t.dir];
        const n = k.tile(t.x + dx, t.y + dy);
        if (n && !n.item && !n.fire && (n.type === 'belt' || n.type === 'counter')) { n.item = t.item; t.item = null; n.moved = true; n.slide = 1; n.from = [-dx, -dy]; }
      }
      for (const t of belts) t.moved = false;
      for (const t of k.of('counter')) t.moved = false;
    },
    depth(k, t) { let n = 0, c = t; const seen = new Set(); while (c && c.type === 'belt' && !seen.has(c) && n < 50) { seen.add(c); const [dx, dy] = DIR[c.dir]; c = k.tile(c.x + dx, c.y + dy); n++; } return -n; },
  });
})();
