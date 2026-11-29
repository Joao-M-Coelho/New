// CookingSystem (todos os recipientes) + incêndio + retorno de pratos.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.stations = {
    ignite(s, t) {
      if (t.fire || t.type === 'void') return;
      t.fire = { hp: 1, spread: PP.data.fire.spreadEvery };
      s.stats.fires++;
      s.sfx('fire'); s.banner('Fogo na cozinha!', '#ff8a3d'); s.shake = 0.25;
    },
    fire(s, dt) {
      const F = PP.data.fire, k = s.kitchen;
      let burning = 0;
      for (const t of k.all()) {
        if (!t.fire) continue;
        burning++;
        if (t.fire.hp < 1) t.fire.hp = Math.min(1, t.fire.hp + dt * 0.15); // fogo volta se o jato parar cedo
        if (Math.random() < dt * 10) s.particle({ x: t.x + 0.2 + Math.random() * 0.6, y: t.y + 0.5, vx: (Math.random() - 0.5) * 0.4, vy: -1.6 - Math.random(), life: 0.5, max: 0.5, color: Math.random() < 0.5 ? '#ffb347' : '#ff6a2b', size: 0.09, grow: -0.1, kind: 'dot' });
        if (Math.random() < dt * 2) s.smoke(t.x + 0.5, t.y - 0.1, 0.5);
        t.fire.spread -= dt;
        if (t.fire.spread <= 0) {
          t.fire.spread = F.spreadEvery;
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => k.tile(t.x + dx, t.y + dy))
            .filter((n) => n && n.type !== 'floor' && n.type !== 'void' && !n.fire && !F.noSpread.includes(n.type));
          if (opts.length) PP.stations.ignite(s, opts[Math.floor(s.rng() * opts.length)]);
        }
      }
      s.fireAlarm = (s.fireAlarm || 0) - dt;
      if (burning && s.fireAlarm <= 0) { s.sfx('alarm'); s.fireAlarm = 1.1; }
      s.burning = burning;
    },
    update(s, dt) {
      const I = PP.items;
      PP.stations.fire(s, dt);
      for (const t of s.kitchen.stations()) {
        const c = t.item;
        if (!c || c.kind !== 'container' || !c.burnt) t.burnT = 0;
        if (!c || c.kind !== 'container') continue;
        const d = I.def(c);
        if (c.burnt) {
          if (Math.random() < dt * 6) s.smoke(t.x + 0.5, t.y + 0.1);
          // Recipiente queimado esquecido na estação vira incêndio.
          t.burnT = (t.burnT || 0) + dt;
          if (!t.fire && !c.doused && t.burnT >= PP.data.fire.igniteAfter) PP.stations.ignite(s, t);
          continue;
        }
        if (!c.contents.length) continue;
        if (I.state(c) === 'waiting') { c.notified = 'waiting'; continue; }
        c.cook += dt;
        if (Math.random() < dt * 3) s.steam(t.x + 0.5, t.y + 0.1);
        if (c.cook >= I.required(c) + d.burnAfter) {
          c.burnt = true; s.stats.burnt++;
          s.sfx('burn'); s.float(t.x + 0.5, t.y - 0.3, 'Queimou!', '#ff6b4a');
        }
        const st = I.state(c);
        if (st !== c.notified) {
          if (st === 'ready') { s.sfx('ready'); s.float(t.x + 0.5, t.y - 0.3, 'Pronto!', '#5fe0a8'); }
          c.notified = st;
        }
        if (st === 'overcooking') {
          const left = I.required(c) + d.burnAfter - c.cook;
          c.warnT -= dt;
          if (c.warnT <= 0) { s.sfx('warn'); c.warnT = Math.max(0.25, left / 6); }
          if (Math.random() < dt * 4) s.smoke(t.x + 0.5, t.y + 0.1, 0.5);
        }
      }
      // Pratos entregues voltam sujos depois de alguns segundos.
      for (let i = s.returns.length - 1; i >= 0; i--) {
        const r = s.returns[i];
        r.t -= dt;
        if (r.t <= 0) {
          s.returns.splice(i, 1);
          const ret = r.pass ? s.kitchen.nearest(r.pass, s.kitchen.of('return')) : s.kitchen.of('return')[0];
          if (ret) { ret.dirty++; s.sfx('return'); } else { const rack = s.kitchen.of('rack')[0]; if (rack) rack.clean++; }
        }
      }
    },
  };
})();
