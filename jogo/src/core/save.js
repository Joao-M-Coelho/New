// SaveSystem: recordes e estrelas por fase e por número de jogadores.
// Valida o conteúdo; save corrompido vira save novo sem travar o jogo.
(function () {
  const PP = (window.PP = window.PP || {});
  const KEY = 'panela-de-pressao.save.v1';
  const fresh = () => ({ version: 1, levels: {}, settings: { sound: true } });
  function valid(d) {
    if (!d || typeof d !== 'object' || d.version !== 1) return false;
    if (!d.levels || typeof d.levels !== 'object') return false;
    for (const lv of Object.values(d.levels)) {
      if (!lv || typeof lv !== 'object') return false;
      for (const r of Object.values(lv)) if (!r || typeof r.best !== 'number' || typeof r.stars !== 'number') return false;
    }
    return !!d.settings && typeof d.settings === 'object';
  }
  PP.save = {
    data: fresh(),
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        const d = raw ? JSON.parse(raw) : null;
        this.data = valid(d) ? d : fresh();
      } catch (e) { this.data = fresh(); }
      return this.data;
    },
    store() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* sem armazenamento: segue sem salvar */ } },
    // Melhor valor de um campo em qualquer número de jogadores.
    bestOf(levelId, field) { return Math.max(0, ...Object.values(this.data.levels[levelId] || {}).map((r) => r[field] || 0)); },
    record(levelId, players) { return (this.data.levels[levelId] || {})[players] || { best: 0, stars: 0 }; },
    submit(levelId, players, score, stars, extra = {}) {
      const lv = (this.data.levels[levelId] = this.data.levels[levelId] || {});
      const prev = lv[players] || { best: 0, stars: 0 };
      const isRecord = score > prev.best;
      lv[players] = {
        best: Math.max(prev.best, score), stars: Math.max(prev.stars, stars),
        combo: Math.max(prev.combo || 0, extra.combo || 0), delivered: Math.max(prev.delivered || 0, extra.delivered || 0),
      };
      this.store();
      return { isRecord, previous: prev.best };
    },
  };
})();
