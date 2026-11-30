// Recipientes, receitas e regras numéricas.
// Uma receita é uma lista de "partes" que vão no prato:
//   'tipo:estado'      ingrediente pronto (ex.: 'lettuce:chopped', 'bun:whole')
//   'prefixo:a+b+c'    saída de um recipiente (ex.: 'soup:tomato+tomato+tomato', 'grill:meat')
(function () {
  const PP = (window.PP = window.PP || {});
  PP.data = PP.data || {};
  PP.data.containers = {
    pot: { name: 'Panela', station: 'stove', capacity: 3, accepts: ['tomato:chopped', 'onion:chopped', 'mushroom:chopped'], perItem: 4, warnAfter: 5, burnAfter: 11, prefix: 'soup' },
    pan: { name: 'Frigideira', fem: true, station: 'stove', capacity: 1, accepts: ['meat:chopped', 'fish:chopped'], perItem: 5, warnAfter: 4, burnAfter: 9, prefix: 'grill' },
    basket: { name: 'Cesto de fritura', station: 'fryer', capacity: 1, accepts: ['potato:chopped', 'fish:chopped'], perItem: 5, warnAfter: 4, burnAfter: 9, prefix: 'fried' },
    tray: { name: 'Forma de pizza', fem: true, station: 'oven', capacity: 4, base: 'dough', accepts: ['dough:chopped', 'tomato:chopped', 'cheese:chopped', 'mushroom:chopped', 'meat:chopped'], fixed: 9, warnAfter: 5, burnAfter: 10, prefix: 'pizza' },
  };
  PP.data.recipes = {
    tomato_soup: { name: 'Sopa de Tomate', dish: 'soup', parts: ['soup:tomato+tomato+tomato'], points: 20 },
    onion_soup: { name: 'Sopa de Cebola', dish: 'soup', parts: ['soup:onion+onion+onion'], points: 20 },
    mushroom_soup: { name: 'Creme de Cogumelo', dish: 'soup', parts: ['soup:mushroom+mushroom+mushroom'], points: 20 },
    burger: { name: 'Hambúrguer', dish: 'burger', parts: ['bun:whole', 'grill:meat'], points: 20 },
    burger_lettuce: { name: 'X-Salada', dish: 'burger', parts: ['bun:whole', 'grill:meat', 'lettuce:chopped'], points: 28 },
    burger_full: { name: 'X-Tudo', dish: 'burger', parts: ['bun:whole', 'grill:meat', 'lettuce:chopped', 'tomato:chopped'], points: 36 },
    salad: { name: 'Salada Verde', fem: true, dish: 'salad', parts: ['lettuce:chopped'], points: 12 },
    salad_tomato: { name: 'Salada com Tomate', fem: true, dish: 'salad', parts: ['lettuce:chopped', 'tomato:chopped'], points: 18 },
    fries: { name: 'Batata Frita', fem: true, dish: 'fries', parts: ['fried:potato'], points: 16 },
    fish_chips: { name: 'Peixe com Fritas', dish: 'fries', parts: ['fried:fish', 'fried:potato'], points: 32 },
    grilled_fish: { name: 'Peixe Grelhado', dish: 'fish', parts: ['grill:fish', 'lettuce:chopped'], points: 26 },
    pizza: { name: 'Pizza Marguerita', fem: true, dish: 'pizza', parts: ['pizza:cheese+dough+tomato'], points: 30 },
    pizza_mushroom: { name: 'Pizza de Cogumelo', fem: true, dish: 'pizza', parts: ['pizza:cheese+dough+mushroom+tomato'], points: 38 },
    pizza_meat: { name: 'Pizza de Carne', fem: true, dish: 'pizza', parts: ['pizza:cheese+dough+meat+tomato'], points: 38 },
  };
  // Compatibilidade: valores da panela em PP.data.cooking.pot (usados por testes e pelo HUD).
  PP.data.cooking = { pot: PP.data.containers.pot, washTime: 1.8 };
  // Incêndio: recipiente queimado na estação pega fogo; o fogo se espalha até ser apagado.
  PP.data.fire = { igniteAfter: 4, spreadEvery: 7, extinguishTime: 0.9, reach: 2.2, noSpread: ['sink', 'pass', 'return'] };
  PP.data.scoring = { expirePenalty: 5, maxTip: 8, maxCombo: 4 };
  // Dificuldade: "Tranquila" (padrão) dá mais tempo aos pedidos, menos pedidos e metas menores.
  PP.data.difficulties = {
    easy: { name: 'Tranquila', expire: 1.5, interval: 1.2, stars: 0.65, penalty: 0 },
    normal: { name: 'Normal', expire: 1, interval: 1, stars: 1, penalty: 1 },
  };
  PP.difficulty = () => {
    const app = PP.app, id = (app && app.difficulty) || 'easy';
    return PP.data.difficulties[id] || PP.data.difficulties.easy;
  };
  // Metas de estrela já ajustadas à dificuldade (arredondadas de 10 em 10).
  PP.starsFor = (def, players) => {
    const th = def.stars[players] || def.stars[1], f = PP.difficulty().stars;
    return th.map((v) => Math.max(10, Math.round((v * f) / 10) * 10));
  };
  PP.data.player = {
    radius: 0.3, speed: 4.6, accel: 30, decel: 40,
    dashSpeed: 11, dashTime: 0.14, dashCooldown: 0.5, bump: 2.2,
    iceAccel: 8, iceDecel: 3,
  };

  const count = (list) => { const c = {}; for (const k of list) c[k] = (c[k] || 0) + 1; return c; };
  PP.recipes = {
    // Receita exata do prato, ou null.
    match(food) {
      if (!food || !food.parts || !food.parts.length) return null;
      const have = count(food.parts);
      for (const [id, r] of Object.entries(PP.data.recipes)) {
        if (r.parts.length !== food.parts.length) continue;
        const need = count(r.parts);
        if (Object.keys(need).every((k) => need[k] === have[k])) return id;
      }
      return null;
    },
    // O prato ainda pode virar alguma receita se receber estas partes?
    allows(parts) {
      const have = count(parts);
      return Object.values(PP.data.recipes).some((r) => { const need = count(r.parts); return Object.keys(have).every((k) => (need[k] || 0) >= have[k]); });
    },
    isPart(key) { return Object.values(PP.data.recipes).some((r) => r.parts.includes(key)); },
    list(id) { return PP.data.recipes[id].parts.slice(); },
  };
})();
