// LevelManager: transforma o mapa da fase em estações reais com estado.
// Legenda base (cada fase pode acrescentar caixas em def.crates, ex.: { 1: 'lettuce' }):
//   .  chão      #  balcão      C tábua      S fogão + panela   K fogão + frigideira   H fogão vazio
//   F  fritadeira + cesto      V forno      Y balcão com forma de pizza    E balcão com extintor
//   P  entrega   R retorno de pratos   W pia   D escorredor   X lixeira
//   T/O/M  caixas de tomate, cebola, cogumelo (atalhos)    1-9  caixas definidas na fase
//   ~  vão (buraco/água: não se anda nem se usa)   =  gelo (escorregadio)
//   a-d  portais (pares com a mesma letra)          letras extras: ver def.dynamic
(function () {
  const PP = (window.PP = window.PP || {});
  const LEGEND = {
    '#': 'counter', '.': 'floor', '=': 'floor', T: 'crate', O: 'crate', M: 'crate', E: 'counter', Y: 'counter', C: 'board',
    S: 'stove', K: 'stove', H: 'stove', F: 'fryer', V: 'oven', P: 'pass', R: 'return', W: 'sink', D: 'rack', X: 'trash', '~': 'void',
    a: 'floor', b: 'floor', c: 'floor', d: 'floor', '>': 'belt', '<': 'belt', '^': 'belt', v: 'belt',
  };
  const CRATE = { T: 'tomato', O: 'onion', M: 'mushroom' };
  const STATIONS = ['stove', 'fryer', 'oven'];

  class Kitchen {
    constructor(def) {
      this.def = def;
      this.h = def.map.length;
      this.w = def.map[0].length;
      this.tiles = [];
      this.byType = {};
      this.portals = {};
      const crates = { ...CRATE, ...(def.crates || {}) };
      const dyn = def.dynamic || {};
      for (let y = 0; y < this.h; y++) {
        const row = [];
        for (let x = 0; x < this.w; x++) {
          const ch = def.map[y][x];
          let type = LEGEND[ch] || (crates[ch] ? 'crate' : dyn[ch] ? dyn[ch].base : null);
          if (!type) throw new Error('Símbolo de mapa desconhecido: ' + ch + ' na fase ' + def.id);
          const t = { x, y, type, item: null, ch };
          if (type === 'crate') t.ingredient = crates[ch];
          if (ch === 'S') t.item = PP.items.container('pot');
          if (ch === 'K') t.item = PP.items.container('pan');
          if (ch === 'F') t.item = PP.items.container('basket');
          if (ch === 'Y') t.item = PP.items.container('tray');
          if (ch === 'E') t.item = PP.items.extinguisher();
          if (ch === '=') t.ice = true;
          if ('abcd'.includes(ch)) (this.portals[ch] = this.portals[ch] || []).push(t), (t.portal = ch);
          if (type === 'return') t.dirty = 0;
          if (type === 'sink') { t.dirty = 0; t.wash = 0; }
          if (type === 'rack') t.clean = 0;
          if (dyn[ch]) { t.dyn = ch; if (dyn[ch].ice) t.ice = true; }
          if (type === 'belt') t.dir = ch;
          row.push(t);
          (this.byType[type] = this.byType[type] || []).push(t);
        }
        this.tiles.push(row);
      }
      for (const [k, pair] of Object.entries(this.portals)) {
        if (pair.length !== 2) throw new Error('Portal ' + k + ' precisa de exatamente 2 pontas');
        pair[0].pair = pair[1]; pair[1].pair = pair[0];
      }
      const racks = this.of('rack');
      if (racks.length) { if (def.versus) racks.forEach((r) => (r.clean = def.plates)); else racks[0].clean = def.plates; }
      for (const s of this.of('sink')) s.rack = this.nearest(s, racks);
    }
    of(type) { return this.byType[type] || []; }
    stations() { return STATIONS.flatMap((t) => this.of(t)); }
    all() { return [].concat(...this.tiles); }
    nearest(t, list) {
      let best = null, bd = Infinity;
      for (const o of list) { const d = Math.abs(o.x - t.x) + Math.abs(o.y - t.y); if (d < bd) { bd = d; best = o; } }
      return best;
    }
    tile(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.tiles[y][x]; }
    // Sólido: tudo que não é chão (balcões, estações, vãos). Chão "fechado" por mecânica dinâmica também.
    solid(x, y) { const t = this.tile(x, y); return !t || t.type !== 'floor' || !!t.blocked; }
    // Retipa um bloco (mecânicas dinâmicas), mantendo os índices por tipo.
    retype(t, type) {
      if (t.type === type) return;
      const old = this.byType[t.type]; if (old) old.splice(old.indexOf(t), 1);
      t.type = type; (this.byType[type] = this.byType[type] || []).push(t);
    }
  }
  Kitchen.STATIONS = STATIONS;
  PP.Kitchen = Kitchen;
})();
