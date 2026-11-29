// IngredientSystem + recipientes (panela, frigideira, cesto, forma) + pratos.
(function () {
  const PP = (window.PP = window.PP || {});
  let nextId = 1;
  const def = (c) => PP.data.containers[c.ctype];
  const I = (PP.items = {
    ingredient: (type) => ({ id: nextId++, kind: 'ingredient', type, state: 'whole', chop: 0 }),
    container: (ctype) => ({ id: nextId++, kind: 'container', ctype, contents: [], cook: 0, burnt: false, doused: false, notified: 'empty', warnT: 0 }),
    pot: () => I.container('pot'),
    plate: () => ({ id: nextId++, kind: 'plate', food: null }),
    dirtyStack: (n) => ({ id: nextId++, kind: 'dirtyStack', n }),
    extinguisher: () => ({ id: nextId++, kind: 'extinguisher' }),

    key: (ing) => ing.type + ':' + ing.state,
    def,
    required(c) { const d = def(c); return c.contents.length ? (d.fixed || c.contents.length * d.perItem) : 0; },
    output(c) { return def(c).prefix + ':' + c.contents.slice().sort().join('+'); },
    complete(c) { return c.contents.length > 0 && PP.recipes.isPart(I.output(c)); },
    state(c) {
      if (c.burnt) return 'burnt';
      if (!c.contents.length) return 'empty';
      const d = def(c), req = I.required(c);
      if (!I.complete(c)) return c.cook < req ? 'cooking' : 'waiting'; // incompleta não queima
      if (d.base && !c.contents.includes(d.base)) return 'waiting';
      if (c.cook < req) return 'cooking';
      if (c.cook < req + d.warnAfter) return 'ready';
      return 'overcooking';
    },
    canAccept(c, ing) {
      if (!ing || ing.kind !== 'ingredient' || c.burnt) return false;
      const d = def(c);
      if (c.contents.length >= d.capacity || !d.accepts.includes(I.key(ing))) return false;
      if (d.base) { const hasBase = c.contents.includes(d.base); if (ing.type === d.base ? hasBase : !hasBase) return false; }
      return true;
    },
    // Recipiente cheio que não forma nenhuma receita (ex.: sopa misturada).
    wrongMix(c) { return !c.burnt && c.contents.length >= def(c).capacity && !I.complete(c); },
    servable(c) { const s = I.state(c); return s === 'ready' || s === 'overcooking'; },
    reset(c) { c.contents = []; c.cook = 0; c.burnt = false; c.doused = false; c.notified = 'empty'; c.warnT = 0; },
    // Prato: só aceita partes que ainda levam a alguma receita.
    canAddPart(plate, part) { return PP.recipes.allows([...(plate.food ? plate.food.parts : []), part]); },
    addPart(plate, part) { plate.food = { parts: [...(plate.food ? plate.food.parts : []), part] }; },
    pour(c, plate) { I.addPart(plate, I.output(c)); I.reset(c); },

    // Nomes antigos (fases e testes da panela).
    potState: (c) => I.state(c), potServable: (c) => I.servable(c), potCanAccept: (c, i) => I.canAccept(c, i),
    potRequired: (c) => I.required(c), resetPot: (c) => I.reset(c), pourPot: (c, p) => I.pour(c, p),
  });
})();
