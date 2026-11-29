// LevelManager: transforma o mapa da fase em estações reais com estado.
(function () {
  const PP = (window.PP = window.PP || {});
  const LEGEND = { '#': 'counter', '.': 'floor', T: 'crate', O: 'crate', M: 'crate', E: 'counter', C: 'board', S: 'stove', P: 'pass', R: 'return', W: 'sink', D: 'rack', X: 'trash' };
  const CRATE = { T: 'tomato', O: 'onion', M: 'mushroom' };

  class Kitchen {
    constructor(def) {
      this.def = def;
      this.h = def.map.length;
      this.w = def.map[0].length;
      this.tiles = [];
      this.byType = {};
      for (let y = 0; y < this.h; y++) {
        const row = [];
        for (let x = 0; x < this.w; x++) {
          const ch = def.map[y][x];
          const type = LEGEND[ch];
          if (!type) throw new Error('Símbolo de mapa desconhecido: ' + ch);
          const t = { x, y, type, item: null };
          if (type === 'crate') t.ingredient = CRATE[ch];
          if (type === 'stove') t.item = PP.items.pot();
          if (ch === 'E') t.item = PP.items.extinguisher();
          if (type === 'return') t.dirty = 0;
          if (type === 'sink') { t.dirty = 0; t.wash = 0; }
          if (type === 'rack') t.clean = 0;
          row.push(t);
          (this.byType[type] = this.byType[type] || []).push(t);
        }
        this.tiles.push(row);
      }
      const racks = this.of('rack');
      if (racks.length) racks[0].clean = def.plates;
      for (const s of this.of('sink')) s.rack = this.nearest(s, racks);
    }
    of(type) { return this.byType[type] || []; }
    nearest(t, list) {
      let best = null, bd = Infinity;
      for (const o of list) { const d = Math.abs(o.x - t.x) + Math.abs(o.y - t.y); if (d < bd) { bd = d; best = o; } }
      return best;
    }
    tile(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.tiles[y][x]; }
    solid(x, y) { const t = this.tile(x, y); return !t || t.type !== 'floor'; }
  }
  PP.Kitchen = Kitchen;
})();
