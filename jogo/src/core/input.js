// InputManager: teclado (dois jogadores no mesmo teclado) + até 4 gamepads.
// Usa KeyboardEvent.code (posição física), então funciona em ABNT2 e US.
(function () {
  const PP = (window.PP = window.PP || {});

  const KB1 = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], pick: ['Space'], use: ['KeyE', 'KeyF'], dash: ['ShiftLeft'] };
  const KB2 = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], pick: ['KeyK', 'Enter', 'Numpad0'], use: ['KeyL', 'Numpad1'], dash: ['KeyJ', 'ShiftRight'] };
  const merge = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, [...a[k], ...b[k]]]));
  const SOLO = merge(KB1, KB2);
  const GAME_KEYS = new Set([...Object.values(SOLO).flat(), 'Escape', 'KeyP']);

  class Input {
    constructor() {
      this.down = new Set();
      this.just = new Set();
      this.capture = false; // só bloqueia teclas do navegador durante a partida
      this.pads = [];
      this.padPrev = [];
      window.addEventListener('keydown', (e) => {
        if (this.capture && GAME_KEYS.has(e.code)) e.preventDefault();
        if (!e.repeat && !this.down.has(e.code)) this.just.add(e.code);
        this.down.add(e.code);
      });
      window.addEventListener('keyup', (e) => this.down.delete(e.code));
      window.addEventListener('blur', () => this.down.clear());
    }
    static bindings(index, count) {
      if (count === 1) return SOLO;
      return index === 0 ? KB1 : index === 1 ? KB2 : null;
    }
    beginFrame() {
      let raw = [];
      try { raw = navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch (e) { raw = []; }
      this.raw = raw.filter(Boolean);
      this.pads = this.raw.map((g) => ({ axes: g.axes.slice(), buttons: g.buttons.map((b) => b.pressed) }));
      if (PP.remote) PP.remote.beginFrame();
    }
    endFrame() {
      this.just.clear();
      this.padPrev = this.pads.map((p) => p.buttons.slice());
      if (PP.remote) PP.remote.endFrame();
    }
    padJust(i, b) {
      const p = this.pads[i];
      return !!(p && p.buttons[b] && !(this.padPrev[i] && this.padPrev[i][b]));
    }
    padsConnected() { return this.pads.length; }
    // Vibração no controle (quando o navegador e o controle suportam).
    feel(name, actor) {
      const R = PP.remote; if (!R || !this.raw || !this.raw.length) return;
      const own = R.FEEL_PLAYER[name], all = R.FEEL_ALL[name];
      const buzz = (g, pat) => {
        const act = g && g.vibrationActuator;
        if (!act || !act.playEffect) return;
        const ms = pat.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) * 1.5;
        try { const p = act.playEffect('dual-rumble', { duration: ms, strongMagnitude: all ? 0.8 : 0.35, weakMagnitude: all ? 0.6 : 0.7 }); if (p && p.catch) p.catch(() => {}); } catch (e) { /* sem vibração */ }
      };
      let pi = actor ? actor.index : -1;
      if (R.active && actor) { const sl = R.slots[actor.index]; pi = sl && sl.local ? sl.pad : -1; }
      if (own && pi >= 0) buzz(this.raw[pi], own);
      if (all) this.raw.forEach((g) => buzz(g, all));
    }
    // Menus com o controle: direcional/analógico movem o foco, A confirma, B volta, Start começa.
    menuNav() {
      const out = { dir: null, a: false, b: false, start: false }, now = performance.now();
      this.navRep = this.navRep || {};
      this.pads.forEach((p, i) => {
        const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
        const d = p.buttons[12] || ay < -0.6 ? 'up' : p.buttons[13] || ay > 0.6 ? 'down' : p.buttons[14] || ax < -0.6 ? 'left' : p.buttons[15] || ax > 0.6 ? 'right' : null;
        const r = this.navRep[i] || (this.navRep[i] = { d: null, t: 0 });
        if (d && (d !== r.d || now >= r.t)) { out.dir = d; r.t = now + (d !== r.d ? 420 : 150); }
        r.d = d;
        if (this.padJust(i, 0)) out.a = true;
        if (this.padJust(i, 1) || this.padJust(i, 8)) out.b = true;
        if (this.padJust(i, 9)) out.start = true;
      });
      return out;
    }
    any(list, set) { return list.some((c) => set.has(c)); }
    forPlayer(index, count) {
      const kb = Input.bindings(index, count);
      let mx = 0, my = 0, pick = false, use = false, dash = false;
      if (kb) {
        mx = (this.any(kb.right, this.down) ? 1 : 0) - (this.any(kb.left, this.down) ? 1 : 0);
        my = (this.any(kb.down, this.down) ? 1 : 0) - (this.any(kb.up, this.down) ? 1 : 0);
        pick = this.any(kb.pick, this.just);
        use = this.any(kb.use, this.down);
        dash = this.any(kb.dash, this.just);
      }
      // No modo TV, cada controle da TV box só comanda a vaga que ele ocupou.
      let pi = index;
      if (PP.remote && PP.remote.active) { const sl = PP.remote.slots[index]; pi = sl && sl.local ? sl.pad : -1; }
      const p = this.pads[pi];
      if (p) {
        let ax = p.axes[0] || 0, ay = p.axes[1] || 0;
        if (Math.hypot(ax, ay) < 0.25) { ax = 0; ay = 0; }
        if (p.buttons[15]) ax = 1; if (p.buttons[14]) ax = -1;
        if (p.buttons[13]) ay = 1; if (p.buttons[12]) ay = -1;
        if (ax || ay) { mx = ax; my = ay; }
        pick = pick || this.padJust(pi, 0);
        use = use || !!p.buttons[2] || !!p.buttons[3];
        dash = dash || this.padJust(pi, 1);
      }
      const r = PP.remote && PP.remote.input(index); // celular usado como controle
      if (r) {
        if (r.mx || r.my) { mx = r.mx; my = r.my; }
        pick = pick || r.pick; use = use || r.use; dash = dash || r.dash;
      }
      return { mx, my, pick, use, dash };
    }
    pausePressed() {
      if (this.just.has('Escape') || this.just.has('KeyP')) return true;
      return this.pads.some((_, i) => this.padJust(i, 9));
    }
  }
  Input.KB1 = KB1; Input.KB2 = KB2; Input.SOLO = SOLO;
  PP.Input = Input;
})();
