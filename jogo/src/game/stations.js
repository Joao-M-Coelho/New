// CookingSystem + WashingSystem (retorno de pratos): atualiza o que roda sozinho.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.stations = {
    update(s, dt) {
      const cfg = PP.data.cooking.pot, I = PP.items;
      for (const t of s.kitchen.of('stove')) {
        const pot = t.item;
        if (!pot || pot.kind !== 'pot') continue;
        if (pot.burnt) { if (Math.random() < dt * 6) s.smoke(t.x + 0.5, t.y + 0.1); continue; }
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
