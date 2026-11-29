// IngredientSystem + PlateSystem: fábrica de objetos carregáveis e seus estados.
(function () {
  const PP = (window.PP = window.PP || {});
  let nextId = 1;
  const potCfg = () => PP.data.cooking.pot;
  const I = (PP.items = {
    ingredient: (type) => ({ id: nextId++, kind: 'ingredient', type, state: 'whole', chop: 0 }),
    pot: () => ({ id: nextId++, kind: 'pot', contents: [], cook: 0, burnt: false, notified: 'empty', warnT: 0 }),
    plate: () => ({ id: nextId++, kind: 'plate', food: null }),
    dirtyStack: (n) => ({ id: nextId++, kind: 'dirtyStack', n }),
    extinguisher: () => ({ id: nextId++, kind: 'extinguisher' }),

    potRequired: (p) => p.contents.length * potCfg().perIngredient,
    potState(p) {
      if (p.burnt) return 'burnt';
      if (!p.contents.length) return 'empty';
      const req = I.potRequired(p);
      if (p.cook < req) return 'cooking';
      // Incompleta: cozinhou o que tinha e espera o resto sem queimar.
      if (p.contents.length < potCfg().capacity) return 'waiting';
      if (p.cook < req + potCfg().warnAfter) return 'ready';
      return 'overcooking';
    },
    potCanAccept(p, ing) {
      return ing.kind === 'ingredient' && !p.burnt && p.contents.length < potCfg().capacity &&
        ing.state === 'chopped' && PP.data.ingredients[ing.type].cook === 'pot';
    },
    potServable(p) { const s = I.potState(p); return s === 'ready' || s === 'overcooking'; },
    resetPot(p) { p.contents = []; p.cook = 0; p.burnt = false; p.doused = false; p.notified = 'empty'; p.warnT = 0; },
    pourPot(pot, plate) {
      plate.food = { kind: 'soup', ingredients: pot.contents.slice(), burnt: false };
      I.resetPot(pot);
    },
  });
})();
