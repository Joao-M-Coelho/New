// InteractionSystem: botão "pegar/soltar" e botão "usar" são contextuais
// ao bloco em frente ao cozinheiro.
(function () {
  const PP = (window.PP = window.PP || {});
  const I = () => PP.items;
  const STATIONS = ['stove', 'fryer', 'oven'];
  const STATION_NAME = { stove: 'fogão', fryer: 'fritadeira', oven: 'forno' };

  const X = (PP.interaction = {
    // Mira: mede a distância das "mãos" (um pouco à frente do corpo) até cada bancada vizinha
    // e ordena pelas mais perto e mais de frente. Diagonais só quando as mãos estão quase nelas.
    candidates(p, k) {
      const hx = p.x + p.fx * 0.55, hy = p.y + p.fy * 0.55, tx = Math.floor(p.x), ty = Math.floor(p.y);
      const ok = (t) => t && t.type !== 'floor' && t.type !== 'void' && !t.blocked;
      const out = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const t = k.tile(tx + dx, ty + dy);
        if (!ok(t)) continue;
        const qx = Math.max(t.x, Math.min(hx, t.x + 1)), qy = Math.max(t.y, Math.min(hy, t.y + 1));
        const d = Math.hypot(hx - qx, hy - qy);
        const vx = t.x + 0.5 - p.x, vy = t.y + 0.5 - p.y, dot = (vx * p.fx + vy * p.fy) / (Math.hypot(vx, vy) || 1);
        if (dot < 0.2 || d > (dx && dy ? 0.25 : 0.6)) continue;
        out.push({ t, score: d - dot * 0.3 });
      }
      return out.sort((a, b) => a.score - b.score).map((c) => c.t);
    },
    target(p, k) { return X.candidates(p, k)[0] || null; },
    // Entre as bancadas ao alcance, prefere a que aceita a ação (ex.: tábua em vez de caixa).
    pickTarget(p, s) { const c = X.candidates(p, s.kitchen); return c.find((t) => X.describeTile(p, t, s).pickOn) || c[0] || null; },
    useTarget(p, s) { const c = X.candidates(p, s.kitchen); return c.find((t) => X.describeTile(p, t, s).useOn) || c[0] || null; },

    // O que este bloco aceita receber nas mãos vazias de cima?
    accepts(t, h) {
      if (t.type === 'board') return h.kind === 'ingredient';
      if (STATIONS.includes(t.type)) return h.kind === 'container' && I().def(h).station === t.type;
      return t.type === 'counter' || t.type === 'belt';
    },

    pick(p, s) {
      const t = X.pickTarget(p, s);
      const h = p.held, items = I();
      if (!t) { if (h) s.deny(p.x, p.y - 0.6, 'Coloque num balcão'); return; }
      // o extintor sempre pode ser pego, mesmo de um balcão em chamas
      if (t.fire && !(!h && t.item && t.item.kind === 'extinguisher')) return s.denyTile(t, 'Apague o fogo!');
      switch (t.type) {
        case 'crate':
          if (!h) { p.held = items.ingredient(t.ingredient); s.sfx('pick'); return; }
          if (h.kind === 'plate') return X.plateTake(p, s, t, items.ingredient(t.ingredient)); // monta direto da caixa
          return s.denyTile(t, 'Mãos ocupadas');
        case 'counter': case 'belt': case 'board': case 'stove': case 'fryer': case 'oven':
          return X.storage(p, t, s);
        case 'pass':
          if (!h) return;
          if (h.kind !== 'plate') return s.denyTile(t, 'Sirva num prato');
          if (!h.food) return s.denyTile(t, 'Prato vazio');
          {
            const res = s.ordersFor(t).deliver(h.food, t);
            if (res.ok) { p.held = null; s.queueReturn(t); }
            else s.denyTile(t, res.reason);
          }
          return;
        case 'return':
          if (!h && t.dirty > 0) { p.held = items.dirtyStack(t.dirty); t.dirty = 0; s.sfx('pick'); return; }
          if (h && h.kind === 'dirtyStack') { t.dirty += h.n; p.held = null; s.sfx('drop'); return; }
          if (h) s.denyTile(t, 'Só pratos sujos');
          return;
        case 'sink':
          if (h && h.kind === 'dirtyStack') { t.dirty += h.n; p.held = null; s.sfx('drop'); return; }
          if (h) s.denyTile(t, 'Só pratos sujos');
          return;
        case 'rack':
          if (!h && t.clean > 0) { t.clean--; p.held = items.plate(); s.sfx('pick'); return; }
          if (h && h.kind === 'plate' && !h.food) { t.clean++; p.held = null; s.sfx('drop'); return; }
          if (h) s.denyTile(t, 'Só pratos limpos');
          return;
        case 'trash':
          if (!h) return;
          if (h.kind === 'ingredient') { p.held = null; s.stats.wasted++; s.sfx('trash'); s.puff(t.x + 0.5, t.y + 0.3, '#8a8f96', 6); return; }
          if (h.kind === 'container') {
            if (!h.contents.length && !h.burnt) return s.denyTile(t, 'Está vazio');
            items.reset(h); s.stats.wasted++; s.sfx('trash'); s.puff(t.x + 0.5, t.y + 0.3, '#5b5249', 8); return;
          }
          if (h.kind === 'plate') {
            if (!h.food) return s.denyTile(t, 'Prato vazio');
            h.food = null; s.stats.wasted++; s.sfx('trash'); return;
          }
          if (h.kind === 'extinguisher') return s.denyTile(t, 'O extintor é útil!');
          return s.denyTile(t, 'Leve para a pia');
      }
    },

    storage(p, t, s) {
      const h = p.held, it = t.item;
      if (!h) {
        if (!it) return;
        p.held = it; t.item = null; s.sfx('pick'); return;
      }
      if (!it) {
        if (!X.accepts(t, h)) {
          if (t.type === 'board') return s.denyTile(t, 'Só ingredientes');
          return s.denyTile(t, h.kind === 'container' ? 'Vai no(a) ' + STATION_NAME[I().def(h).station] : 'Só recipientes');
        }
        t.item = h; p.held = null; s.sfx('drop'); return;
      }
      if (X.combine(p, t, s)) return;
      s.denyTile(t, 'Espaço ocupado');
    },

    // Combinações entre o que está na mão (h) e o que está no balcão (it).
    combine(p, t, s) {
      const h = p.held, it = t.item, items = I();
      // ingrediente <-> recipiente
      const cont = h.kind === 'container' ? h : it.kind === 'container' ? it : null;
      const ing = h.kind === 'ingredient' ? h : it.kind === 'ingredient' ? it : null;
      if (cont && ing) {
        if (items.canAccept(cont, ing)) {
          cont.contents.push(ing.type);
          if (ing === h) p.held = null; else t.item = null;
          s.sfx('plop'); s.puff(t.x + 0.5, t.y + 0.2, '#ffffff', 4);
        } else s.denyTile(t, X.containerReason(cont, ing));
        return true;
      }
      // recipiente pronto -> prato
      const plate = h.kind === 'plate' ? h : it.kind === 'plate' ? it : null;
      if (plate && cont) return X.pour(cont, plate, s, t);
      // ingrediente pronto -> prato (montagem)
      if (plate && ing) {
        const part = items.key(ing);
        if (items.canAddPart(plate, part)) {
          items.addPart(plate, part);
          if (ing === h) p.held = null; else t.item = null;
          s.sfx('drop');
        } else s.denyTile(t, ing.state === 'whole' && PP.data.ingredients[ing.type].chop ? 'Corte primeiro' : 'Não combina');
        return true;
      }
      if (h.kind === 'dirtyStack' && it.kind === 'dirtyStack') { it.n += h.n; p.held = null; s.sfx('drop'); return true; }
      return false;
    },
    // Segurando prato de frente para uma caixa: monta direto (ex.: pão no hambúrguer).
    plateTake(p, s, t, ing) {
      const part = I().key(ing);
      if (I().canAddPart(p.held, part)) { I().addPart(p.held, part); s.sfx('drop'); }
      else s.denyTile(t, PP.data.ingredients[ing.type].chop ? 'Corte primeiro' : 'Não combina');
    },
    containerReason(c, ing) {
      const d = I().def(c), def = PP.data.ingredients[ing.type];
      if (c.burnt) return 'Queimado: jogue fora';
      if (ing.state === 'whole' && def.chop && d.accepts.includes(ing.type + ':chopped')) return 'Corte primeiro';
      if (c.contents.length >= d.capacity) return 'Está cheio';
      if (d.base && !c.contents.includes(d.base) && ing.type !== d.base) return 'Primeiro a massa';
      return 'Não vai aqui';
    },
    pour(c, plate, s, t) {
      const items = I();
      if (!c.contents.length) { s.denyTile(t, 'Está vazio'); return true; }
      if (c.burnt) { s.denyTile(t, 'Queimou! Jogue fora'); return true; }
      if (items.wrongMix(c)) { s.denyTile(t, 'Mistura errada: jogue fora'); return true; }
      if (items.state(c) === 'waiting') { s.denyTile(t, 'Faltam ingredientes'); return true; }
      if (!items.servable(c)) { s.denyTile(t, 'Ainda cozinhando'); return true; }
      if (!items.canAddPart(plate, items.output(c))) { s.denyTile(t, plate.food ? 'Não combina com o prato' : 'Não combina'); return true; }
      items.pour(c, plate); s.sfx('pour'); return true;
    },

    // Extintor: jato à frente do cozinheiro, alcança até ~2 blocos.
    spray(p, s, dt) {
      const F = PP.data.fire, k = s.kitchen;
      p.working = 'spray';
      const hit = new Set();
      const t0 = X.target(p, k); if (t0) hit.add(t0);
      for (let d = 0.7; d <= F.reach; d += 0.35) { const t = k.tile(Math.floor(p.x + p.fx * d), Math.floor(p.y + p.fy * d)); if (t) hit.add(t); }
      for (const t of hit) {
        if (!t.fire) continue;
        t.fire.hp -= dt / F.extinguishTime;
        if (t.fire.hp <= 0) {
          t.fire = null; t.burnT = 0;
          if (t.item && t.item.kind === 'container' && t.item.burnt) t.item.doused = true;
          s.sfx('putOut'); s.puff(t.x + 0.5, t.y + 0.3, '#e8f4ff', 10); s.float(t.x + 0.5, t.y - 0.2, 'Apagado!', '#9fe0ff', 0.9);
        }
      }
      p.sfxT -= dt;
      if (p.sfxT <= 0) { p.sfxT = 0.12; s.sfx('spray'); }
      for (let i = 0; i < 2; i++) {
        const sp = 4 + Math.random() * 2, a = Math.atan2(p.fy, p.fx) + (Math.random() - 0.5) * 0.5;
        s.particle({ x: p.x + p.fx * 0.4, y: p.y + p.fy * 0.4 - 0.2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.4, color: 'rgba(235,245,255,0.85)', size: 0.07, grow: 0.25, kind: 'smoke' });
      }
    },

    // Ação contínua (segurar o botão): cortar, lavar, extintor.
    use(p, s, dt, busy) {
      p.working = null;
      if (p.held && p.held.kind === 'extinguisher') return X.spray(p, s, dt);
      if (p.held) return;
      const t = X.useTarget(p, s);
      if (!t || busy.has(t) || t.fire) return;
      if (t.type === 'board' && t.item && t.item.kind === 'ingredient' && t.item.state === 'whole') {
        const def = PP.data.ingredients[t.item.type];
        if (!def.chop) return;
        busy.add(t); p.working = 'chop';
        t.item.chop += dt / def.chop;
        p.sfxT -= dt;
        if (p.sfxT <= 0) { p.sfxT = 0.2; s.sfx('chop'); s.bits(t.x + 0.5, t.y + 0.3, def.color); }
        if (t.item.chop >= 1) { t.item.chop = 1; t.item.state = 'chopped'; s.sfx('chopDone'); s.stats.chopped++; }
      } else if (t.type === 'sink' && t.dirty > 0 && t.rack) {
        busy.add(t); p.working = 'wash';
        t.wash += dt / PP.data.cooking.washTime;
        p.sfxT -= dt;
        if (p.sfxT <= 0) { p.sfxT = 0.25; s.sfx('wash'); s.bits(t.x + 0.5, t.y + 0.3, '#9fd6f2'); }
        if (t.wash >= 1) { t.wash = 0; t.dirty--; t.rack.clean++; s.sfx('washDone'); }
      }
    },

    // Descreve, sem alterar nada, o que cada botão faria agora (para o controle no celular).
    describe(p, s) {
      const h = p.held, playing = s.state === 'playing';
      const t = playing ? X.pickTarget(p, s) : null, tu = playing ? X.useTarget(p, s) : null;
      const a = t ? X.describeTile(p, t, s) : { pick: h ? 'Soltar' : 'Pegar', pickOn: false };
      const b = tu ? X.describeTile(p, tu, s) : { use: 'Usar', useOn: false };
      let pick = a.pick, pickOn = a.pickOn, use = b.use, useOn = b.useOn;
      if (h && h.kind === 'extinguisher') { use = 'Apagar'; useOn = true; }
      if (pick.length > 22) pick = pick.slice(0, 22);
      return { pick, pickOn, use, useOn, held: X.heldName(h), heldColor: X.heldColor(h) };
    },
    // O que cada botão faria com esta bancada (sem alterar nada).
    describeTile(p, t, s) {
      const items = I(), h = p.held;
      let pick = h ? 'Soltar' : 'Pegar', pickOn = false, use = 'Usar', useOn = false;
      if (t && t.fire && !(!h && t.item && t.item.kind === 'extinguisher')) pick = 'Apague o fogo';
      else if (t && t.fire) { pick = 'Pegar extintor'; pickOn = true; }
      else if (t) {
        switch (t.type) {
          case 'crate': if (!h) { pick = 'Pegar'; pickOn = true; } else if (h.kind === 'plate' && items.canAddPart(h, items.key(items.ingredient(t.ingredient)))) { pick = 'Pôr no prato'; pickOn = true; } break;
          case 'pass': if (h && h.kind === 'plate' && h.food) { pick = 'Entregar'; pickOn = true; } break;
          case 'trash':
            if (h && (h.kind === 'ingredient' || (h.kind === 'container' && (h.contents.length || h.burnt)) || (h.kind === 'plate' && h.food))) { pick = 'Jogar fora'; pickOn = true; }
            break;
          case 'return': if (!h && t.dirty) { pick = 'Pegar pratos'; pickOn = true; } else if (h && h.kind === 'dirtyStack') { pick = 'Soltar'; pickOn = true; } break;
          case 'sink': if (h && h.kind === 'dirtyStack') { pick = 'Pôr na pia'; pickOn = true; } break;
          case 'rack': if (!h && t.clean) { pick = 'Pegar prato'; pickOn = true; } else if (h && h.kind === 'plate' && !h.food) { pick = 'Guardar'; pickOn = true; } break;
          default: {
            const it = t.item;
            if (!h && it) { pick = 'Pegar'; pickOn = true; }
            else if (h && !it) { pick = 'Soltar'; pickOn = X.accepts(t, h); }
            else if (h && it) {
              const cont = h.kind === 'container' ? h : it.kind === 'container' ? it : null;
              const ing = h.kind === 'ingredient' ? h : it.kind === 'ingredient' ? it : null;
              const plate = h.kind === 'plate' ? h : it.kind === 'plate' ? it : null;
              if (cont && ing && items.canAccept(cont, ing)) { pick = 'Pôr no(a) ' + items.def(cont).name.toLowerCase(); pickOn = true; }
              else if (cont && plate && items.servable(cont) && items.canAddPart(plate, items.output(cont))) { pick = 'Servir'; pickOn = true; }
              else if (plate && ing && items.canAddPart(plate, items.key(ing))) { pick = 'Pôr no prato'; pickOn = true; }
            }
          }
        }
        if (!h && t.type === 'board' && t.item && t.item.kind === 'ingredient' && t.item.state === 'whole' && PP.data.ingredients[t.item.type].chop) { use = t.item.type === 'dough' ? 'Abrir' : 'Cortar'; useOn = true; }
        if (!h && t.type === 'sink' && t.dirty) { use = 'Lavar'; useOn = true; }
      }
      return { pick, pickOn, use, useOn };
    },
    ingName(type, state) {
      const d = PP.data.ingredients[type];
      if (state === 'chopped') return d.choppedName || d.name + (d.fem ? ' cortada' : ' cortado');
      return d.name;
    },
    partName(part) {
      const [pre, rest] = part.split(':');
      if (PP.data.ingredients[pre]) return X.ingName(pre, rest);
      const r = Object.values(PP.data.recipes).find((x) => x.parts.length === 1 && x.parts[0] === part);
      if (r) return r.name;
      const first = PP.data.ingredients[rest.split('+')[0]];
      return { grill: 'Grelhado', fried: 'Frito', soup: 'Sopa', pizza: 'Pizza' }[pre] + (first ? ' (' + first.name.toLowerCase() + ')' : '');
    },
    heldName(h) {
      if (!h) return 'Mãos livres';
      if (h.kind === 'ingredient') return X.ingName(h.type, h.state);
      if (h.kind === 'container') {
        const d = I().def(h);
        if (h.burnt) return d.name + (d.fem ? ' queimada' : ' queimado');
        return h.contents.length ? `${d.name} (${h.contents.length} de ${d.capacity})` : d.name + (d.fem ? ' vazia' : ' vazio');
      }
      if (h.kind === 'plate') {
        if (!h.food) return 'Prato limpo';
        const r = PP.recipes.match(h.food);
        return r ? PP.data.recipes[r].name : 'Prato: ' + h.food.parts.map(X.partName).join(' + ');
      }
      if (h.kind === 'dirtyStack') return h.n === 1 ? '1 prato sujo' : h.n + ' pratos sujos';
      if (h.kind === 'extinguisher') return 'Extintor';
      return '';
    },
    heldColor(h) {
      if (!h) return '';
      if (h.kind === 'ingredient') return PP.data.ingredients[h.type].color;
      if (h.kind === 'plate') return h.food ? '#ffd24a' : '#ffffff';
      return { container: '#aab4bf', dirtyStack: '#b39a6d', extinguisher: '#e0352a' }[h.kind] || '';
    },
  });
})();
