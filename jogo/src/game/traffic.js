// Trânsito: carros atravessam uma fileira do mapa. Avisam antes (buzina e faixa piscando)
// e empurram quem estiver na pista para fora, sem derrubar o que está na mão.
// Fase: cars: [{ row, every, speed, offset, dirs: [1, -1] }]
(function () {
  const PP = (window.PP = window.PP || {});
  const T = (PP.traffic = {
    WARN: 1.4,
    init(s) {
      s.cars = [];
      s.lanes = (s.def.cars || []).map((c) => ({ ...c, t: c.offset || c.every, n: 0, warn: false }));
    },
    update(s, dt) {
      for (const L of s.lanes) {
        L.t -= dt;
        L.warn = L.t <= T.WARN;
        if (L.warn && !L.honked) { L.honked = true; s.sfx('horn'); }
        if (L.t <= 0) {
          const dirs = L.dirs || [1], dir = dirs[L.n++ % dirs.length];
          s.cars.push({ x: dir > 0 ? -1 : s.kitchen.w + 1, y: L.row + 0.5, dir, speed: L.speed || 5, len: 1.6, color: ['#e24b3b', '#3b7fc4', '#f2a531', '#2f9e6e'][L.n % 4] });
          L.t = L.every; L.honked = false;
        }
      }
      for (let i = s.cars.length - 1; i >= 0; i--) {
        const c = s.cars[i];
        c.x += c.dir * c.speed * dt;
        if (c.x < -2 || c.x > s.kitchen.w + 2) { s.cars.splice(i, 1); continue; }
        for (const p of s.players) {
          if (Math.abs(p.y - c.y) > 0.5 + p.r || Math.abs(p.x - c.x) > c.len / 2 + p.r) continue;
          const up = p.y < c.y || s.kitchen.solid(Math.floor(p.x), Math.floor(c.y + 1));
          p.y = c.y + (up ? -1 : 1) * (0.5 + p.r + 0.02);
          p.vy = (up ? -1 : 1) * 5; p.vx += c.dir * 3; p.stun = 0.4;
          if (p.bumpT <= 0) { s.sfx('bump'); s.float(p.x, p.y - 0.6, 'Bi-bi!', '#ffd24a', 0.9); p.bumpT = 0.5; }
          PP.physics.walls(p, s.kitchen);
        }
      }
    },
    laneWarn(s, row) { return (s.lanes || []).some((L) => L.row === row && L.warn); },
  });
})();
