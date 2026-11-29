// CookingSystem + WashingSystem (retorno de pratos): atualiza o que roda sozinho.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.stations = {
    ignite(s, t) {
      if (t.fire) return;
      t.fire = { hp: 1, spread: PP.data.fire.spreadEvery };
      s.stats.fires++;
      s.sfx('fire'); s.banner('Fogo na cozinha!', '#ff8a3d'); s.shake = 0.25;
    },
    fire(s, dt) {
      const F = PP.data.fire, k = s.kitchen;
      let burning = 0;
      for (const row of k.tiles) for (const t of row) {
        if (!t.fire) continue;
        burning++;
        if (t.fire.hp < 1) t.fire.hp = Math.min(1, t.fire.hp + dt * 0.15); // fogo volta se o jato parar cedo
        if (Math.random() < dt * 10) s.particle({ x: t.x + 0.2 + Math.random() * 0.6, y: t.y + 0.5, vx: (Math.random() - 0.5) * 0.4, vy: -1.6 - Math.random(), life: 0.5, max: 0.5, color: Math.random() < 0.5 ? '#ffb347' : '#ff6a2b', size: 0.09, grow: -0.1, kind: 'dot' });
        if (Math.random() < dt * 2) s.smoke(t.x + 0.5, t.y - 0.1, 0.5);
        t.fire.spread -= dt;
        if (t.fire.spread <= 0) {
          t.fire.spread = F.spreadEvery;
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => k.tile(t.x + dx, t.y + dy))
            .filter((n) => n && n.type !== 'floor' && !n.fire && !F.noSpread.includes(n.type));
          if (opts.length) PP.stations.ignite(s, opts[Math.floor(s.rng() * opts.length)]);
        }
      }
      s.fireAlarm = (s.fireAlarm || 0) - dt;
      if (burning && s.fireAlarm <= 0) { s.sfx('alarm'); s.fireAlarm = 1.1; }
      s.burning = burning;
    },
    update(s, dt) {
      const cfg = PP.data.cooking.pot, I = PP.items;
      PP.stations.fire(s, dt);
      for (const t of s.kitchen.of('stove')) {
        const pot = t.item;
        if (!pot || pot.kind !== 'pot' || !pot.burnt) t.burnT = 0;
        if (!pot || pot.kind !== 'pot') continue;
        if (pot.burnt) {
          if (Math.random() < dt * 6) s.smoke(t.x + 0.5, t.y + 0.1);
          // Panela queimada esquecida no fogão vira incêndio.
          t.burnT = (t.burnT || 0) + dt;
          if (!t.fire && !pot.doused && t.burnT >= PP.data.fire.igniteAfter) PP.stations.ignite(s, t);
          continue;
        }
        if (!pot.contents.length) continue;
        if (I.potState(pot) === 'waiting') { pot.notified = 'waiting'; continue; }
        pot.cook += dt;
        if (Math.random() < dt * 3) s.steam(t.x + 0.5, t.y + 0.1);
        if (pot.cook >= I.potRequired(pot) + cfg.burnAfter) {
          pot.burnt = true; s.stats.burnt++;
          s.sfx('burn'); s.float(t.x + 0.5, t.y - 0.3, 'Queimou!', '#ff6b4a');
        }
        const st = I.potState(pot);
        if (st !== pot.notified) {
          if (st === 'ready') { s.sfx('ready'); s.float(t.x + 0.5, t.y - 0.3, 'Pronto!', '#5fe0a8'); }
          pot.notified = st;
        }
        if (st === 'overcooking') {
          const left = I.potRequired(pot) + cfg.burnAfter - pot.cook;
          pot.warnT -= dt;
          if (pot.warnT <= 0) { s.sfx('warn'); pot.warnT = Math.max(0.25, left / 6); }
          if (Math.random() < dt * 4) s.smoke(t.x + 0.5, t.y + 0.1, 0.5);
        }
      }
      // Pratos entregues voltam sujos depois de alguns segundos.
      const ret = s.kitchen.of('return')[0];
      for (let i = s.returns.length - 1; i >= 0; i--) {
        s.returns[i] -= dt;
        if (s.returns[i] <= 0) {
          s.returns.splice(i, 1);
          if (ret) { ret.dirty++; s.sfx('return'); } else { const rack = s.kitchen.of('rack')[0]; if (rack) rack.clean++; }
        }
      }
    },
  };
})();
