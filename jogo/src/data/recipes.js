// Receitas e regras de cozimento.
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.recipes = {
    tomato_soup: { name: 'Sopa de Tomate', kind: 'soup', ingredients: { tomato: 3 }, points: 20, color: '#d8432f' },
    onion_soup: { name: 'Sopa de Cebola', kind: 'soup', ingredients: { onion: 3 }, points: 20, color: '#e2c27a' },
    mushroom_soup: { name: 'Creme de Cogumelo', kind: 'soup', ingredients: { mushroom: 3 }, points: 20, color: '#a9805c' },
  };
  PP.data.cooking = {
    // Panela: segundos por ingrediente; depois de pronta, tempo até o alerta e até queimar.
    pot: { perIngredient: 4, capacity: 3, warnAfter: 5, burnAfter: 11 },
    washTime: 1.8,
  };
  // Incêndio: panela queimada no fogão pega fogo; o fogo se espalha até ser apagado.
  PP.data.fire = { igniteAfter: 4, spreadEvery: 7, extinguishTime: 0.9, reach: 2.2, noSpread: ['sink', 'pass', 'return'] };
  PP.data.scoring = { expirePenalty: 10, maxTip: 8, maxCombo: 4 };
  PP.data.player = {
    radius: 0.3, speed: 4.6, accel: 30, decel: 40,
    dashSpeed: 11, dashTime: 0.14, dashCooldown: 0.5, bump: 2.2,
  };

  // Reconhece qual receita está num prato (ou null se for inválida).
  PP.recipes = {
    match(food) {
      if (!food || food.burnt) return null;
      const counts = {};
      for (const i of food.ingredients) counts[i] = (counts[i] || 0) + 1;
      for (const [id, r] of Object.entries(PP.data.recipes)) {
        if (r.kind !== food.kind) continue;
        const need = r.ingredients;
        const keys = new Set([...Object.keys(need), ...Object.keys(counts)]);
        let ok = true;
        for (const k of keys) if ((need[k] || 0) !== (counts[k] || 0)) { ok = false; break; }
        if (ok) return id;
      }
      return null;
    },
    list(id) {
      const r = PP.data.recipes[id];
      const out = [];
      for (const [k, n] of Object.entries(r.ingredients)) for (let i = 0; i < n; i++) out.push(k);
      return out;
    },
  };
})();
