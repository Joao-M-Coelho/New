// InteractionSystem: botão "pegar/soltar" e botão "usar" são contextuais
// ao bloco em frente ao cozinheiro.
(function () {
  const PP = (window.PP = window.PP || {});
  const I = () => PP.items;

  const X = (PP.interaction = {
    // Bloco em frente: eixo dominante da direção; se for chão, tenta o outro eixo.
    target(p, k) {
      const tx = Math.floor(p.x), ty = Math.floor(p.y);
      const ax = Math.abs(p.fx), ay = Math.abs(p.fy);
      const primary = ax >= ay ? [Math.sign(p.fx), 0] : [0, Math.sign(p.fy)];
      const secondary = ax >= ay ? [0, Math.sign(p.fy)] : [Math.sign(p.fx), 0];
      const t1 = k.tile(tx + primary[0], ty + primary[1]);
      if (t1 && t1.type !== 'floor') return t1;
      if (Math.min(ax, ay) > 0.3) {
        const t2 = k.tile(tx + secondary[0], ty + secondary[1]);
        if (t2 && t2.type !== 'floor') return t2;
      }
      return null;
    },

    pick(p, s) {
      const t = X.target(p, s.kitchen);
      const h = p.held;
      if (!t) { if (h) s.deny(p.x, p.y - 0.6, 'Coloque num balcão'); return; }
      if (t.fire) return s.denyTile(t, 'Apague o fogo!');
      switch (t.type) {
        case 'crate':
          if (!h) { p.held = I().ingredient(t.ingredient); s.sfx('pick'); return; }
          return s.denyTile(t, 'Mãos ocupadas');
        case 'counter': case 'board': case 'stove':
          return X.storage(p, t, s);
        case 'pass':
          if (!h) return;
          if (h.kind !== 'plate') return s.denyTile(t, 'Sirva num prato');
          if (!h.food) return s.denyTile(t, 'Prato vazio');
          {
            const res = s.orders.deliver(h.food, t);
            if (res.ok) { p.held = null; s.queueReturn(); }
            else s.denyTile(t, res.reason);
          }
          return;
        case 'return':
          if (!h && t.dirty > 0) { p.held = I().dirtyStack(t.dirty); t.dirty = 0; s.sfx('pick'); return; }
          if (h && h.kind === 'dirtyStack') { t.dirty += h.n; p.held = null; s.sfx('drop'); return; }
          if (h) s.denyTile(t, 'Só pratos sujos');
          return;
        case 'sink':
          if (h && h.kind === 'dirtyStack') { t.dirty += h.n; p.held = null; s.sfx('drop'); return; }
          if (h) s.denyTile(t, 'Só pratos sujos');
          return;
        case 'rack':
          if (!h && t.clean > 0) { t.clean--; p.held = I().plate(); s.sfx('pick'); return; }
          if (h && h.kind === 'plate' && !h.food) { t.clean++; p.held = null; s.sfx('drop'); return; }
          if (h) s.denyTile(t, 'Só pratos limpos');
          return;
        case 'trash':
          if (!h) return;
          if (h.kind === 'ingredient') { p.held = null; s.stats.wasted++; s.sfx('trash'); s.puff(t.x + 0.5, t.y + 0.3, '#8a8f96', 6); return; }
          if (h.kind === 'pot') {
            if (!h.contents.length && !h.burnt) return s.denyTile(t, 'Panela vazia');
            I().resetPot(h); s.stats.wasted++; s.sfx('trash'); s.puff(t.x + 0.5, t.y + 0.3, '#5b5249', 8); return;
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
        if (t.type === 'board' && h.kind !== 'ingredient') return s.denyTile(t, 'Só ingredientes');
        if (t.type === 'stove' && h.kind !== 'pot') return s.denyTile(t, 'Só panelas');
        t.item = h; p.held = null; s.sfx('drop'); return;
      }
      if (X.combine(p, t, s)) return;
      s.denyTile(t, 'Espaço ocupado');
    },

    // Combinações entre o que está na mão e o que está no balcão.
    combine(p, t, s) {
      const h = p.held, it = t.item, items = I();
      if (it.kind === 'pot' && h.kind === 'ingredient') {
        if (items.potCanAccept(it, h)) { it.contents.push(h.type); p.held = null; s.sfx('plop'); s.puff(t.x + 0.5, t.y + 0.2, '#ffffff', 4); }
        else s.denyTile(t, X.potReason(it, h));
        return true;
      }
      if (h.kind === 'pot' && it.kind === 'ingredient') {
        if (items.potCanAccept(h, it)) { h.contents.push(it.type); t.item = null; s.sfx('plop'); }
        else s.denyTile(t, X.potReason(h, it));
        return true;
      }
      if (h.kind === 'plate' && it.kind === 'pot') return X.pour(it, h, s, t);
      if (h.kind === 'pot' && it.kind === 'plate') return X.pour(h, it, s, t);
      if (h.kind === 'dirtyStack' && it.kind === 'dirtyStack') { it.n += h.n; p.held = null; s.sfx('drop'); return true; }
      return false;
    },
    potReason(pot, ing) {
      if (pot.burnt) return 'Panela queimada';
      if (ing.state !== 'chopped') return 'Corte primeiro';
      if (pot.contents.length >= PP.data.cooking.pot.capacity) return 'Panela cheia';
      return 'Não vai na panela';
    },
    pour(pot, plate, s, t) {
      if (plate.food) { s.denyTile(t, 'Prato já servido'); return true; }
      if (!pot.contents.length) { s.denyTile(t, 'Panela vazia'); return true; }
      if (pot.burnt) { s.denyTile(t, 'Queimou! Jogue no lixo'); return true; }
      if (I().potState(pot) === 'waiting') { s.denyTile(t, 'Faltam ingredientes'); return true; }
      if (!I().potServable(pot)) { s.denyTile(t, 'Ainda cozinhando'); return true; }
      I().pourPot(pot, plate); s.sfx('pour'); return true;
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
        if (t.fire.hp <= 0) { t.fire = null; t.burnT = 0; if (t.item && t.item.kind === 'pot' && t.item.burnt) t.item.doused = true; s.sfx('putOut'); s.puff(t.x + 0.5, t.y + 0.3, '#e8f4ff', 10); s.float(t.x + 0.5, t.y - 0.2, 'Apagado!', '#9fe0ff', 0.9); }
      }
      p.sfxT -= dt;
      if (p.sfxT <= 0) { p.sfxT = 0.12; s.sfx('spray'); }
      for (let i = 0; i < 2; i++) {
        const sp = 4 + Math.random() * 2, a = Math.atan2(p.fy, p.fx) + (Math.random() - 0.5) * 0.5;
        s.particle({ x: p.x + p.fx * 0.4, y: p.y + p.fy * 0.4 - 0.2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4, max: 0.4, color: 'rgba(235,245,255,0.85)', size: 0.07, grow: 0.25, kind: 'smoke' });
      }
    },

    // Descreve, sem alterar nada, o que cada botão faria agora (para o controle no celular).
    describe(p, s) {
      const items = I(), h = p.held;
      const t = s.state === 'playing' ? X.target(p, s.kitchen) : null;
      let pick = h ? 'Soltar' : 'Pegar', pickOn = false, use = 'Usar', useOn = false;
      if (t && t.fire) pick = 'Apague o fogo';
      else if (t) {
        switch (t.type) {
          case 'crate': pickOn = !h; pick = 'Pegar'; break;
          case 'pass': if (h && h.kind === 'plate' && h.food) { pick = 'Entregar'; pickOn = true; } break;
          case 'trash':
            if (h && (h.kind === 'ingredient' || (h.kind === 'pot' && (h.contents.length || h.burnt)) || (h.kind === 'plate' && h.food))) { pick = 'Jogar fora'; pickOn = true; }
            break;
          case 'return': if (!h && t.dirty) { pick = 'Pegar pratos'; pickOn = true; } else if (h && h.kind === 'dirtyStack') { pick = 'Soltar'; pickOn = true; } break;
          case 'sink': if (h && h.kind === 'dirtyStack') { pick = 'Pôr na pia'; pickOn = true; } break;
          case 'rack': if (!h && t.clean) { pick = 'Pegar prato'; pickOn = true; } else if (h && h.kind === 'plate' && !h.food) { pick = 'Guardar'; pickOn = true; } break;
          default: {
            const it = t.item;
            if (!h && it) { pick = 'Pegar'; pickOn = true; }
            else if (h && !it) { pick = 'Soltar'; pickOn = !(t.type === 'board' && h.kind !== 'ingredient') && !(t.type === 'stove' && h.kind !== 'pot'); }
            else if (h && it) {
              if ((it.kind === 'pot' && items.potCanAccept(it, h)) || (h.kind === 'pot' && items.potCanAccept(h, it))) { pick = 'Pôr na panela'; pickOn = true; }
              else if ((h.kind === 'plate' && it.kind === 'pot' && !h.food && items.potServable(it)) || (h.kind === 'pot' && it.kind === 'plate' && !it.food && items.potServable(h))) { pick = 'Servir'; pickOn = true; }
            }
          }
        }
        if (!h && t.type === 'board' && t.item && t.item.kind === 'ingredient' && t.item.state === 'whole') { use = 'Cortar'; useOn = true; }
        if (!h && t.type === 'sink' && t.dirty) { use = 'Lavar'; useOn = true; }
      }
      if (h && h.kind === 'extinguisher') { use = 'Apagar'; useOn = true; }
      return { pick, pickOn, use, useOn, held: X.heldName(h), heldColor: X.heldColor(h) };
    },
    heldName(h) {
      if (!h) return 'Mãos livres';
      if (h.kind === 'ingredient') { const d = PP.data.ingredients[h.type]; return d.name + (h.state === 'chopped' ? (d.fem ? ' cortada' : ' cortado') : ''); }
      if (h.kind === 'pot') return h.burnt ? 'Panela queimada' : h.contents.length ? `Panela (${h.contents.length} de ${PP.data.cooking.pot.capacity})` : 'Panela vazia';
      if (h.kind === 'plate') {
        if (!h.food) return 'Prato limpo';
        const r = PP.recipes.match(h.food);
        return r ? PP.data.recipes[r].name : 'Sopa errada (jogue fora)';
      }
      if (h.kind === 'dirtyStack') return h.n === 1 ? '1 prato sujo' : h.n + ' pratos sujos';
      if (h.kind === 'extinguisher') return 'Extintor';
      return '';
    },
    heldColor(h) {
      if (!h) return '';
      if (h.kind === 'ingredient') return PP.data.ingredients[h.type].color;
      if (h.kind === 'plate') { const r = h.food && PP.recipes.match(h.food); return r ? PP.data.recipes[r].color : '#ffffff'; }
      return { pot: '#aab4bf', dirtyStack: '#b39a6d', extinguisher: '#e0352a' }[h.kind] || '';
    },

    // Ação contínua (segurar o botão): cortar e lavar. Exige mãos livres.
    use(p, s, dt, busy) {
      p.working = null;
      if (p.held && p.held.kind === 'extinguisher') return X.spray(p, s, dt);
      if (p.held) return;
      const t = X.target(p, s.kitchen);
      if (!t || busy.has(t)) return;
      if (t.type === 'board' && t.item && t.item.kind === 'ingredient' && t.item.state === 'whole') {
        const def = PP.data.ingredients[t.item.type];
        if (def.prep !== 'chop') return;
        busy.add(t); p.working = 'chop';
        t.item.chop += dt / def.chopTime;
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
  });
})();
