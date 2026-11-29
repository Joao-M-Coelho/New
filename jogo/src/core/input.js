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
      this.pads = raw.filter(Boolean).map((g) => ({ axes: g.axes.slice(), buttons: g.buttons.map((b) => b.pressed) }));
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
      const p = this.pads[index];
      if (p) {
        let ax = p.axes[0] || 0, ay = p.axes[1] || 0;
        if (Math.hypot(ax, ay) < 0.25) { ax = 0; ay = 0; }
        if (p.buttons[15]) ax = 1; if (p.buttons[14]) ax = -1;
        if (p.buttons[13]) ay = 1; if (p.buttons[12]) ay = -1;
        if (ax || ay) { mx = ax; my = ay; }
        pick = pick || this.padJust(index, 0);
        use = use || !!p.buttons[2];
        dash = dash || this.padJust(index, 1);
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
