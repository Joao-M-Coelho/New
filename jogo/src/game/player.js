// PlayerController + física: aceleração rápida, dash, colisão com balcões e entre cozinheiros.
(function () {
  const PP = (window.PP = window.PP || {});
  class Player {
    constructor(index, x, y, look) {
      this.index = index; this.look = look;
      this.x = x; this.y = y; this.vx = 0; this.vy = 0;
      this.fx = 0; this.fy = 1; // direção para onde está virado
      this.r = PP.data.player.radius;
      this.held = null; this.working = null;
      this.dashT = 0; this.dashCd = 0; this.walkT = 0; this.moving = false;
      this.sfxT = 0; this.bumpT = 0;
    }
    update(dt, inp, session) {
      const P = PP.data.player;
      let mx = inp.mx, my = inp.my;
      if (this.stun > 0) { this.stun -= dt; mx = my = 0; inp = { ...inp, dash: false }; } // atropelado: tonto por um instante
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; } // diagonal normalizada
      const moving = len > 0.15;
      if (moving) { const l = Math.hypot(mx, my); this.fx = mx / l; this.fy = my / l; }
      if (this.dashT > 0) {
        this.dashT -= dt;
      } else {
        const here = session.kitchen.tile(Math.floor(this.x), Math.floor(this.y));
        const ice = here && here.ice;
        const a = Math.min(1, (moving ? (ice ? P.iceAccel : P.accel) : (ice ? P.iceDecel : P.decel)) * dt);
        this.vx += (mx * P.speed - this.vx) * a;
        this.vy += (my * P.speed - this.vy) * a;
      }
      this.dashCd -= dt; this.bumpT -= dt;
      if (inp.dash && this.dashCd <= 0) {
        this.dashT = P.dashTime; this.dashCd = P.dashCooldown;
        this.vx = this.fx * P.dashSpeed; this.vy = this.fy * P.dashSpeed;
        session.sfx('dash');
        session.puff(this.x, this.y + 0.2, '#ffffff', 5);
      }
      this.x += this.vx * dt; this.y += this.vy * dt;
      const sp = Math.hypot(this.vx, this.vy);
      this.moving = sp > 0.5;
      this.walkT += dt * Math.min(sp, P.speed) * 1.6;
    }
  }

  const physics = {
    // Empurra o círculo do jogador para fora de qualquer bloco sólido.
    walls(p, k) {
      for (let iter = 0; iter < 3; iter++) {
        let hit = false;
        const x0 = Math.floor(p.x - p.r), x1 = Math.floor(p.x + p.r);
        const y0 = Math.floor(p.y - p.r), y1 = Math.floor(p.y + p.r);
        for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
          if (!k.solid(tx, ty)) continue;
          const cx = Math.max(tx, Math.min(p.x, tx + 1)), cy = Math.max(ty, Math.min(p.y, ty + 1));
          let dx = p.x - cx, dy = p.y - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= p.r * p.r) continue;
          hit = true;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2); dx /= d; dy /= d;
            p.x += dx * (p.r - d); p.y += dy * (p.r - d);
            const vn = p.vx * dx + p.vy * dy;
            if (vn < 0) { p.vx -= vn * dx; p.vy -= vn * dy; }
          } else {
            // Centro dentro do bloco (raro): sai pelo lado mais próximo.
            const l = p.x - tx, r = tx + 1 - p.x, u = p.y - ty, b = ty + 1 - p.y;
            const m = Math.min(l, r, u, b);
            if (m === l) p.x = tx - p.r; else if (m === r) p.x = tx + 1 + p.r; else if (m === u) p.y = ty - p.r; else p.y = ty + 1 + p.r;
          }
        }
        if (!hit) break;
      }
    },
    // Cozinheiros não se atravessam: separa e dá um pequeno empurrão.
    players(list, k, session) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        const min = a.r + b.r;
        if (d >= min) continue;
        if (d < 1e-6) { dx = j % 2 ? 1 : -1; dy = 0.3; d = Math.hypot(dx, dy); }
        const nx = dx / d, ny = dy / d, over = min - d;
        a.x -= nx * over / 2; a.y -= ny * over / 2;
        b.x += nx * over / 2; b.y += ny * over / 2;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 2) {
          const imp = Math.min(rel, 8) * 0.5 * (PP.data.player.bump / 2.2);
          a.vx -= nx * imp; a.vy -= ny * imp; b.vx += nx * imp; b.vy += ny * imp;
          if (a.bumpT <= 0) { session.sfx('bump'); a.bumpT = b.bumpT = 0.3; }
        }
        physics.walls(a, k); physics.walls(b, k);
      }
    },
  };
  PP.Player = Player;
  PP.physics = physics;
})();
