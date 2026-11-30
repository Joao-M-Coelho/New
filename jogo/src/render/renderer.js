// Renderização da cozinha em perspectiva elevada (balcões com altura) + HUD.
(function () {
  const PP = (window.PP = window.PP || {});
  const C = {
    bg: '#1e2a36', wall: '#33465a', wallTrim: '#43596f', wallTile: '#3b5064',
    floorA: '#f0e4cd', floorB: '#e5d4b6',
    top: '#d9a46c', topEdge: '#b97f4b', front: '#8f5b35', frontDark: '#71462a',
    steel: '#b4bec8', steelDark: '#6f7b88', stoveTop: '#3b3f47', burner: '#22252b',
    ink: '#2a211c', paper: '#fff8ec', mint: '#3dbf8f', red: '#e24b3b', amber: '#f2a531', gold: '#ffd24a',
  };
  const FD = '"Baloo 2", "Trebuchet MS", system-ui, sans-serif';
  const FB = 'Nunito, "Segoe UI", system-ui, sans-serif';
  PP.colors = C;

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function circle(ctx, x, y, r, fill, stroke, lw) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }
  function ellipse(ctx, x, y, rx, ry, fill) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); }

  class Renderer {
    constructor(canvas) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }
    resize() {
      // TVs têm processador fraco: desenha a 75% e a tela estica (quase não se nota de longe).
      const dpr = PP.isTV ? 0.75 : Math.min(this.maxDpr || 2, window.devicePixelRatio || 1);
      this.W = this.cv.clientWidth || window.innerWidth; this.H = this.cv.clientHeight || window.innerHeight;
      this.cv.width = Math.round(this.W * dpr); this.cv.height = Math.round(this.H * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.dpr = dpr;
    }
    layout(k) {
      const top = Math.max(96, Math.min(130, this.H * 0.16)), bottom = 58;
      const availW = this.W - 32, availH = this.H - top - bottom;
      this.T = Math.max(16, Math.floor(Math.min(availW / k.w, availH / (k.h + 0.9))));
      this.d = this.T * 0.26; // altura visível dos balcões
      this.ox = Math.round((this.W - this.T * k.w) / 2);
      this.oy = Math.round(top + (availH - this.T * (k.h + 0.9)) / 2 + this.T * 0.75);
      this.hudTop = top;
    }
    X(x) { return this.ox + x * this.T; }
    Y(y) { return this.oy + y * this.T; }

    draw(s, preview) {
      const ctx = this.ctx, k = s.kitchen;
      this.sess = s;
      this.layout(k);
      const w = PP.data.worlds && PP.data.worlds[s.def.world];
      this.theme = (w && w.theme) || {};
      ctx.fillStyle = this.theme.bg || C.bg; ctx.fillRect(0, 0, this.W, this.H);
      ctx.save();
      if (s.shake > 0) ctx.translate((Math.random() - 0.5) * 6 * s.shake, (Math.random() - 0.5) * 6 * s.shake);
      this.room(k);
      const targets = new Map();
      if (s.state === 'playing') for (const p of s.players) {
        const t = PP.interaction.pickTarget(p, s);
        if (t) { if (!targets.has(t)) targets.set(t, []); targets.get(t).push(p.look.body); }
      }
      const overlays = [];
      const byRow = Array.from({ length: k.h }, () => []);
      for (const p of s.players) byRow[Math.max(0, Math.min(k.h - 1, Math.floor(p.y)))].push(p);
      for (let y = 0; y < k.h; y++) {
        for (let x = 0; x < k.w; x++) {
          const t = k.tiles[y][x];
          if (t.type !== 'floor') this.tile(t, s, targets.get(t), overlays);
        }
        byRow[y].sort((a, b) => a.y - b.y).forEach((p) => this.player(p, s));
        for (const c of s.cars || []) if (Math.floor(c.y) === y) this.car(c);
      }
      for (const o of overlays) o();
      this.particles(s);
      if (s.def.dark) this.darkness(s, k);
      this.floaters(s);
      ctx.restore();
      if (!preview) this.hud(s);
    }

    // Piso e paredes não mudam: ficam guardados numa imagem e só os efeitos são redesenhados.
    room(k) {
      const ctx = this.ctx, T = this.T, th = this.theme || {};
      const key = [k.def.id, k.w, k.h, T, this.W, this.H, this.ox, this.oy, this.dpr].join('|');
      if (this.roomKey !== key || this.roomKitchen !== k) {
        this.roomKey = key; this.roomKitchen = k;
        const c = this.roomCanvas || (this.roomCanvas = document.createElement('canvas'));
        c.width = this.cv.width; c.height = this.cv.height;
        const main = this.ctx; this.ctx = c.getContext('2d'); this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.roomStatic(k, th);
        this.ctx = main;
      }
      ctx.drawImage(this.roomCanvas, 0, 0, this.W, this.H);
      const lanes = (k.def.cars || []).map((c) => c.row);
      for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) {
        const t = k.tiles[y][x];
        if (t.portal && t.type === 'floor') this.portal(t);
        if (lanes.includes(y) && this.sess && PP.traffic.laneWarn(this.sess, y)) { ctx.fillStyle = `rgba(255,80,40,${0.2 + 0.2 * Math.sin(performance.now() / 70)})`; ctx.fillRect(this.X(x), this.Y(y), T, T); }
        if (t.warn && t.type === 'floor') { ctx.fillStyle = `rgba(255,190,40,${0.25 + 0.25 * Math.sin(performance.now() / 90)})`; ctx.fillRect(this.X(x), this.Y(y), T, T); }
      }
    }
    roomStatic(k, th) {
      const ctx = this.ctx, T = this.T;
      const x0 = this.X(0), y0 = this.Y(0), w = k.w * T, h = k.h * T;
      ctx.fillStyle = th.wall || C.wall; rr(ctx, x0 - T * 0.3, y0 - T * 0.95, w + T * 0.6, h + T * 1.25, T * 0.25); ctx.fill();
      ctx.fillStyle = th.wallTile || C.wallTile;
      for (let i = 0; i < k.w * 2; i++) ctx.fillRect(x0 + i * T / 2 + 2, y0 - T * 0.85, T / 2 - 4, T * 0.22);
      ctx.fillStyle = C.wallTrim; ctx.fillRect(x0 - T * 0.3, y0 - T * 0.5, w + T * 0.6, T * 0.08);
      const lanes = (k.def.cars || []).map((c) => c.row);
      for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) {
        const t = k.tiles[y][x], lane = lanes.includes(y);
        ctx.fillStyle = (x + y) % 2 ? th.floorA || C.floorA : th.floorB || C.floorB;
        if (t.ice) ctx.fillStyle = (x + y) % 2 ? '#d7ecf8' : '#c6e3f3';
        if (lane) ctx.fillStyle = '#4a4f57';
        ctx.fillRect(this.X(x), this.Y(y), T + 0.5, T + 0.5);
        if (t.ice) { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(this.X(x) + T * 0.2, this.Y(y) + T * 0.7); ctx.lineTo(this.X(x) + T * 0.45, this.Y(y) + T * 0.45); ctx.stroke(); }
        if (lane) { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(this.X(x) + T * 0.15, this.Y(y) + T * 0.46, T * 0.4, T * 0.08); }
      }
    }

    tile(t, s, hl, overlays) {
      const ctx = this.ctx, T = this.T, d = this.d;
      const x = this.X(t.x), y = this.Y(t.y) - d;
      const cx = x + T / 2, cy = y + T / 2;
      // Lateral e tampo.
      ctx.fillStyle = t.type === 'pass' ? '#39434d' : C.front; ctx.fillRect(x, y + T, T, d);
      ctx.fillStyle = C.frontDark; ctx.fillRect(x, y + T + d - 3, T, 3);
      if (t.type === 'void') { this.voidTile(t, x, y + d, s); if (t.warn) { ctx.fillStyle = `rgba(255,190,40,${0.25 + 0.25 * Math.sin(s.elapsed * 11)})`; ctx.fillRect(x, y + d, T, T); } return; }
      const topCol = { stove: C.steel, fryer: C.steel, oven: '#a5553a', pass: '#4c5a67', sink: C.steel, trash: '#9aa3ad' }[t.type] || C.top;
      ctx.fillStyle = topCol; ctx.fillRect(x, y, T, T);
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, y + T - 2, T, 2);
      if (topCol === C.top) { ctx.fillStyle = C.topEdge; ctx.fillRect(x, y + T * 0.48, T, 1); }

      switch (t.type) {
        case 'crate': {
          ctx.fillStyle = '#a8662f'; rr(ctx, x + T * 0.1, y + T * 0.1, T * 0.8, T * 0.8, T * 0.08); ctx.fill();
          ctx.fillStyle = '#c47e3d'; rr(ctx, x + T * 0.16, y + T * 0.16, T * 0.68, T * 0.68, T * 0.06); ctx.fill();
          const pos = [[0.36, 0.38], [0.64, 0.4], [0.5, 0.63]];
          for (const [px, py] of pos) this.ingredient({ type: t.ingredient, state: 'whole' }, x + T * px, y + T * py, T * 0.62);
          break;
        }
        case 'board':
          ctx.fillStyle = '#f4e6c8'; rr(ctx, x + T * 0.12, y + T * 0.16, T * 0.76, T * 0.66, T * 0.08); ctx.fill();
          ctx.strokeStyle = '#d5bf93'; ctx.lineWidth = 2; ctx.stroke();
          if (!t.item) this.knife(x + T * 0.3, y + T * 0.68, T);
          break;
        case 'stove': {
          ctx.fillStyle = C.stoveTop; rr(ctx, x + T * 0.08, y + T * 0.08, T * 0.84, T * 0.84, T * 0.1); ctx.fill();
          const on = t.item && t.item.kind === 'container' && t.item.contents.length && !t.item.burnt;
          circle(ctx, cx, cy, T * 0.3, C.burner);
          circle(ctx, cx, cy, T * 0.24, null, on ? `rgba(255,${120 + Math.floor(Math.sin(s.elapsed * 12) * 30)},40,0.95)` : '#4a4e57', T * 0.05);
          break;
        }
        case 'belt': {
          ctx.fillStyle = '#3d454e'; ctx.fillRect(x + T * 0.04, y + T * 0.08, T * 0.92, T * 0.84);
          const [dx, dy] = PP.dynamic.DIR[t.dir];
          ctx.save(); ctx.beginPath(); ctx.rect(x + T * 0.04, y + T * 0.08, T * 0.92, T * 0.84); ctx.clip();
          ctx.strokeStyle = '#6b7682'; ctx.lineWidth = 3;
          const off = ((s.elapsed / (s.def.beltStep || 0.9)) % 1) * T * 0.34;
          for (let i = -1; i < 4; i++) {
            const o = i * T * 0.34 + off, mx = cx + dx * (o - T * 0.5), my = cy + dy * (o - T * 0.5);
            ctx.beginPath(); ctx.moveTo(mx - dy * T * 0.3 - dx * T * 0.1, my - dx * T * 0.3 - dy * T * 0.1); ctx.lineTo(mx, my); ctx.lineTo(mx + dy * T * 0.3 - dx * T * 0.1, my + dx * T * 0.3 - dy * T * 0.1); ctx.stroke();
          }
          ctx.restore();
          break;
        }
        case 'fryer': {
          ctx.fillStyle = '#3b3f46'; rr(ctx, x + T * 0.08, y + T * 0.08, T * 0.84, T * 0.84, T * 0.1); ctx.fill();
          const hot = t.item && t.item.kind === 'container' && t.item.contents.length && !t.item.burnt;
          ctx.fillStyle = hot ? '#f0b53a' : '#c99a3a'; rr(ctx, x + T * 0.16, y + T * 0.16, T * 0.68, T * 0.68, T * 0.08); ctx.fill();
          if (hot) for (let i = 0; i < 4; i++) circle(ctx, x + T * (0.25 + ((i * 0.37 + s.elapsed * 0.7) % 0.5)), y + T * (0.3 + (i % 2) * 0.35), T * 0.03, 'rgba(255,255,255,0.6)');
          break;
        }
        case 'oven': {
          ctx.fillStyle = '#7d3b27'; rr(ctx, x + T * 0.06, y + T * 0.06, T * 0.88, T * 0.88, T * 0.18); ctx.fill();
          for (let r2 = 0; r2 < 3; r2++) for (let c2 = 0; c2 < 3; c2++) { ctx.fillStyle = (r2 + c2) % 2 ? '#94492f' : '#8a4029'; ctx.fillRect(x + T * (0.1 + c2 * 0.27), y + T * (0.1 + r2 * 0.27), T * 0.25, T * 0.25); }
          const on = t.item && t.item.kind === 'container' && t.item.contents.length && !t.item.burnt;
          ctx.fillStyle = on ? `rgba(255,${140 + Math.floor(Math.sin(s.elapsed * 8) * 30)},50,0.9)` : '#2a1a14';
          ctx.beginPath(); ctx.arc(cx, cy + T * 0.08, T * 0.26, Math.PI, 0); ctx.lineTo(cx + T * 0.26, cy + T * 0.3); ctx.lineTo(cx - T * 0.26, cy + T * 0.3); ctx.closePath(); ctx.fill();
          break;
        }
        case 'pass': {
          ctx.fillStyle = '#2f3740'; ctx.fillRect(x + T * 0.08, y + T * 0.1, T * 0.84, T * 0.8);
          ctx.save(); ctx.beginPath(); ctx.rect(x + T * 0.08, y + T * 0.1, T * 0.84, T * 0.8); ctx.clip();
          ctx.strokeStyle = '#56636f'; ctx.lineWidth = 3;
          const off = (s.elapsed * T * 0.6) % (T * 0.25);
          for (let i = -1; i < 5; i++) { const lx = x + T * 0.08 + i * T * 0.25 + off; ctx.beginPath(); ctx.moveTo(lx, y + T * 0.1); ctx.lineTo(lx, y + T * 0.9); ctx.stroke(); }
          ctx.restore();
          ctx.fillStyle = C.gold;
          ctx.beginPath(); ctx.moveTo(x + T * 0.35, y + T * 0.35); ctx.lineTo(x + T * 0.65, y + T * 0.5); ctx.lineTo(x + T * 0.35, y + T * 0.65); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(T * 0.17)}px ${FD}`; ctx.textAlign = 'center';
          ctx.fillText('SERVIR', cx, y + T + d * 0.8);
          break;
        }
        case 'return':
          ctx.fillStyle = '#8b97a3'; rr(ctx, x + T * 0.12, y + T * 0.14, T * 0.76, T * 0.72, T * 0.08); ctx.fill();
          if (t.dirty) this.plateStack(cx, cy, T, t.dirty, true);
          else { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); circle(ctx, cx, cy, T * 0.25, null, 'rgba(255,255,255,0.5)', 2); ctx.setLineDash([]); }
          break;
        case 'sink':
          ctx.fillStyle = '#6a7785'; rr(ctx, x + T * 0.1, y + T * 0.14, T * 0.8, T * 0.7, T * 0.12); ctx.fill();
          ctx.fillStyle = '#86c9ea'; rr(ctx, x + T * 0.15, y + T * 0.2, T * 0.7, T * 0.58, T * 0.1); ctx.fill();
          ctx.fillStyle = '#d9dee4'; ctx.fillRect(cx - T * 0.04, y + T * 0.02, T * 0.08, T * 0.18);
          if (t.dirty) this.plateStack(cx, cy + T * 0.02, T * 0.9, t.dirty, true);
          if (t.dirty && t.wash > 0) overlays.push(() => this.bar(cx, y - T * 0.12, t.wash, '#6cc4ff'));
          break;
        case 'rack':
          ctx.strokeStyle = '#8e9aa5'; ctx.lineWidth = 2;
          for (let i = 0; i < 4; i++) { const lx = x + T * (0.2 + i * 0.2); ctx.beginPath(); ctx.moveTo(lx, y + T * 0.15); ctx.lineTo(lx, y + T * 0.85); ctx.stroke(); }
          if (t.clean) this.plateStack(cx, cy, T, t.clean, false);
          break;
        case 'trash':
          circle(ctx, cx, cy, T * 0.34, '#4b525b');
          circle(ctx, cx, cy, T * 0.26, '#2c3137');
          ctx.strokeStyle = '#7d8691'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(cx - T * 0.1, cy - T * 0.1); ctx.lineTo(cx + T * 0.1, cy + T * 0.1); ctx.moveTo(cx + T * 0.1, cy - T * 0.1); ctx.lineTo(cx - T * 0.1, cy + T * 0.1); ctx.stroke();
          break;
      }
      if (t.warn) { ctx.fillStyle = `rgba(255,190,40,${0.25 + 0.25 * Math.sin(s.elapsed * 11)})`; ctx.fillRect(x, y, T, T); }
      if (t.item) {
        const sl = t.slide && t.from ? t.slide : 0;
        this.item(t.item, cx + (sl ? t.from[0] * sl * T : 0), cy - T * 0.04 + (sl ? t.from[1] * sl * T : 0), T, s, overlays, true);
      }
      if (t.fire) overlays.push(() => this.flames(cx, y + T * 0.75, T, s, t));
      if (hl) {
        const pulse = 0.6 + Math.sin(s.elapsed * 8) * 0.25;
        hl.forEach((col, i) => {
          ctx.strokeStyle = col; ctx.globalAlpha = pulse; ctx.lineWidth = 3;
          rr(ctx, x + 2 + i * 3, y + 2 + i * 3, T - 4 - i * 6, T - 4 - i * 6, T * 0.1); ctx.stroke();
          ctx.globalAlpha = 1;
        });
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y, T, T);
      }
    }

    flames(cx, base, T, s, t) {
      const ctx = this.ctx, k = Math.max(0.35, t.fire.hp);
      ctx.fillStyle = `rgba(255,90,30,${0.18 + Math.sin(s.elapsed * 9 + t.x) * 0.06})`;
      ctx.fillRect(cx - T / 2, base - T * 0.75, T, T);
      const tongues = [[-0.24, 0.55, 0], [0, 0.85, 1.7], [0.24, 0.6, 3.1], [-0.1, 0.4, 4.4], [0.12, 0.45, 5.2]];
      for (const [dx, h, ph] of tongues) {
        const fl = 0.8 + Math.sin(s.elapsed * 13 + ph + t.y) * 0.2;
        const hh = T * h * fl * k, w = T * 0.2 * k, x = cx + dx * T;
        for (const [col, sc] of [['#ff5a1f', 1], ['#ffb02e', 0.65], ['#fff1a8', 0.32]]) {
          ctx.fillStyle = col; ctx.beginPath();
          ctx.moveTo(x - w * sc, base);
          ctx.quadraticCurveTo(x - w * sc, base - hh * sc * 0.6, x + Math.sin(s.elapsed * 7 + ph) * w * 0.4, base - hh * sc);
          ctx.quadraticCurveTo(x + w * sc, base - hh * sc * 0.6, x + w * sc, base);
          ctx.closePath(); ctx.fill();
        }
      }
      if (t.fire.hp < 1) this.bar(cx, base - T * 1.05, t.fire.hp, '#ff6a2b');
    }
    extinguisher(cx, cy, T) {
      const ctx = this.ctx;
      ctx.fillStyle = '#9d1f17'; rr(ctx, cx - T * 0.11, cy - T * 0.2, T * 0.24, T * 0.44, T * 0.1); ctx.fill();
      ctx.fillStyle = '#e0352a'; rr(ctx, cx - T * 0.13, cy - T * 0.22, T * 0.24, T * 0.44, T * 0.1); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(cx - T * 0.13, cy - T * 0.02, T * 0.24, T * 0.07);
      ctx.fillStyle = '#2b2b2b'; ctx.fillRect(cx - T * 0.05, cy - T * 0.3, T * 0.08, T * 0.09);
      ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = Math.max(2, T * 0.04); ctx.beginPath();
      ctx.moveTo(cx, cy - T * 0.27); ctx.quadraticCurveTo(cx + T * 0.2, cy - T * 0.3, cx + T * 0.17, cy - T * 0.1); ctx.stroke();
    }
    // Escuridão: luz em volta dos cozinheiros; estações importantes têm brilho próprio.
    darkness(s, k) {
      const T = this.T;
      if (!this.dk) { this.dk = document.createElement('canvas'); this.dkx = this.dk.getContext('2d'); }
      // A máscara de luz é um degradê: desenhada a 1/4 da resolução e esticada, pesa bem menos.
      const c = this.dk, x = this.dkx, q = 0.25;
      const cw = Math.ceil(this.W * q), ch = Math.ceil(this.H * q);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
      x.setTransform(q, 0, 0, q, 0, 0);
      x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, this.W, this.H);
      x.fillStyle = 'rgba(8,4,18,0.8)';
      x.fillRect(this.X(0) - T, this.Y(0) - T * 1.2, k.w * T + 2 * T, k.h * T + 2.4 * T);
      x.globalCompositeOperation = 'destination-out';
      const light = (px, py, r, a) => { const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.65, `rgba(0,0,0,${a * 0.75})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); };
      const flick = 1 + Math.sin(s.elapsed * 7) * 0.03;
      for (const p of s.players) light(this.X(p.x), this.Y(p.y) - T * 0.3, T * 2.7 * flick, 1);
      for (const t of k.all()) {
        const busy = t.item && t.item.kind === 'container' && t.item.contents.length;
        if (t.type === 'pass' || t.fire || busy || t.portal) light(this.X(t.x + 0.5), this.Y(t.y + 0.5) - this.d, T * (t.fire ? 1.6 : 0.9), t.fire ? 1 : 0.7);
      }
      this.ctx.drawImage(c, 0, 0, this.W, this.H);
    }
    car(c) {
      const ctx = this.ctx, T = this.T, x = this.X(c.x), y = this.Y(c.y), L = c.len * T, H = T * 0.78;
      ellipse(ctx, x, y + H * 0.42, L * 0.5, T * 0.12, 'rgba(0,0,0,0.3)');
      ctx.fillStyle = c.color; rr(ctx, x - L / 2, y - H / 2, L, H, T * 0.16); ctx.fill();
      ctx.fillStyle = 'rgba(200,230,255,0.85)'; rr(ctx, x - L * 0.22 + c.dir * L * 0.08, y - H * 0.36, L * 0.44, H * 0.72, T * 0.08); ctx.fill();
      ctx.fillStyle = '#ffe9a0'; circle(ctx, x + c.dir * L * 0.47, y - H * 0.28, T * 0.06, '#ffe9a0'); circle(ctx, x + c.dir * L * 0.47, y + H * 0.28, T * 0.06, '#ffe9a0');
    }
    portal(t) {
      const ctx = this.ctx, T = this.T, cx = this.X(t.x) + T / 2, cy = this.Y(t.y) + T / 2, a = performance.now() / 400;
      const col = { a: '#7b5cff', b: '#ff5ca8', c: '#3ccf9e', d: '#ffb13c' }[t.portal];
      for (let i = 3; i >= 1; i--) { ctx.globalAlpha = 0.25 * i; ellipse(ctx, cx, cy, T * 0.14 * i, T * 0.1 * i, col); }
      ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, T * 0.38, T * 0.28, a, 0.3, 2.2); ctx.stroke();
    }
    voidTile(t, x, y, s) {
      const ctx = this.ctx, T = this.T, th = this.theme || {};
      ctx.fillStyle = th.void || '#14212c'; ctx.fillRect(x, y, T + 0.5, T + 0.5);
      if (th.road) {
        ctx.fillStyle = 'rgba(255,220,90,0.7)';
        const o = (s.elapsed * T * 2) % T;
        ctx.fillRect(x + o - T * 0.2, y + T * 0.46, T * 0.35, T * 0.08);
      }
      if (th.water) {
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2;
        const o = Math.sin(s.elapsed * 2 + t.x) * T * 0.06;
        ctx.beginPath(); ctx.moveTo(x + T * 0.15 + o, y + T * 0.35); ctx.quadraticCurveTo(x + T * 0.35 + o, y + T * 0.25, x + T * 0.55 + o, y + T * 0.35); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + T * 0.4 - o, y + T * 0.7); ctx.quadraticCurveTo(x + T * 0.6 - o, y + T * 0.6, x + T * 0.8 - o, y + T * 0.7); ctx.stroke();
      }
    }
    knife(x, y, T) {
      const ctx = this.ctx;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6);
      ctx.fillStyle = '#5a3b26'; rr(ctx, 0, -T * 0.035, T * 0.14, T * 0.07, 2); ctx.fill();
      ctx.fillStyle = '#d7dde3'; ctx.beginPath(); ctx.moveTo(T * 0.14, -T * 0.045); ctx.lineTo(T * 0.42, -T * 0.02); ctx.lineTo(T * 0.14, T * 0.045); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    plateStack(cx, cy, T, n, dirty) {
      const show = Math.min(n, 4);
      for (let i = 0; i < show; i++) this.plate({ food: null }, cx, cy - i * T * 0.05, T, dirty);
      if (n > 1) this.badge(cx + T * 0.28, cy - T * 0.28, String(n), '#2a211c', T * 0.13);
    }
    badge(x, y, text, bg, r) {
      const ctx = this.ctx;
      circle(ctx, x, y, r, bg, '#fff', 2);
      ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(r * 1.3)}px ${FD}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + r * 0.08); ctx.textBaseline = 'alphabetic';
    }
    bar(cx, y, frac, color) {
      const ctx = this.ctx, T = this.T, w = T * 0.7, h = Math.max(6, T * 0.11);
      ctx.fillStyle = 'rgba(20,24,30,0.85)'; rr(ctx, cx - w / 2 - 2, y - 2, w + 4, h + 4, h / 2 + 2); ctx.fill();
      ctx.fillStyle = color; rr(ctx, cx - w / 2, y, Math.max(h, w * Math.min(1, frac)), h, h / 2); ctx.fill();
    }
    icon(kind, x, y, r) {
      const ctx = this.ctx;
      const bg = { ok: C.mint, warn: C.red, burnt: '#222' }[kind];
      circle(ctx, x, y, r, bg, '#fff', 2);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, r * 0.28); ctx.lineCap = 'round';
      ctx.beginPath();
      if (kind === 'ok') { ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x - r * 0.1, y + r * 0.35); ctx.lineTo(x + r * 0.45, y - r * 0.35); }
      else if (kind === 'warn') { ctx.moveTo(x, y - r * 0.5); ctx.lineTo(x, y + r * 0.1); ctx.moveTo(x, y + r * 0.45); ctx.lineTo(x, y + r * 0.46); }
      else { ctx.moveTo(x - r * 0.4, y - r * 0.4); ctx.lineTo(x + r * 0.4, y + r * 0.4); ctx.moveTo(x + r * 0.4, y - r * 0.4); ctx.lineTo(x - r * 0.4, y + r * 0.4); }
      ctx.stroke(); ctx.lineCap = 'butt';
    }

    // ---- itens ----
    item(it, cx, cy, T, s, overlays, onTile) {
      if (it.kind === 'ingredient') {
        this.ingredient(it, cx, cy, T);
        if (onTile && it.state === 'whole' && it.chop > 0) overlays.push(() => this.bar(cx, cy - T * 0.62, it.chop, '#ffd24a'));
      } else if (it.kind === 'container') this.container(it, cx, cy, T, s, overlays);
      else if (it.kind === 'plate') this.plate(it, cx, cy, T, false);
      else if (it.kind === 'dirtyStack') this.plateStack(cx, cy, T, it.n, true);
      else if (it.kind === 'extinguisher') this.extinguisher(cx, cy, T);
    }
    // Desenha um ingrediente pelo formato; estado: whole | chopped | cooked | fried.
    ingredient(it, cx, cy, T, state) {
      const ctx = this.ctx, d = PP.data.ingredients[it.type], r = T * 0.2;
      const st = state || it.state;
      const col = st === 'cooked' ? d.cooked || d.dark : st === 'fried' ? d.cooked || '#e0a640' : d.color;
      const dark = st === 'cooked' || st === 'fried' ? 'rgba(60,30,10,0.6)' : d.dark;
      const shine = () => circle(ctx, cx - r * 0.35, cy - r * 0.35, r * 0.25, 'rgba(255,255,255,0.4)');
      if (st === 'chopped') {
        if (d.shape === 'leaf') { for (let i = 0; i < 3; i++) { ctx.fillStyle = i % 2 ? d.leaf : d.color; ctx.beginPath(); ctx.ellipse(cx + (i - 1) * r * 0.6, cy + (i % 2) * r * 0.3, r * 0.45, r * 0.3, i, 0, 7); ctx.fill(); } return; }
        if (d.shape === 'blob') { ellipse(ctx, cx, cy, r * 1.15, r * 0.9, d.color); circle(ctx, cx, cy, r * 0.9, null, d.dark, 1.5); return; }
        if (d.shape === 'steak' || d.shape === 'fish') { for (let i = 0; i < 2; i++) { ctx.fillStyle = col; rr(ctx, cx - r * 0.9 + i * r * 0.95, cy - r * 0.45, r * 0.8, r * 0.9, r * 0.25); ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.stroke(); } return; }
        if (d.shape === 'tuber') { for (let i = 0; i < 4; i++) { ctx.fillStyle = d.leaf; ctx.fillRect(cx - r * 0.8 + i * r * 0.42, cy - r * 0.6 + (i % 2) * r * 0.2, r * 0.26, r * 1.1); } return; }
        if (d.shape === 'wedge') { for (let i = 0; i < 3; i++) { ctx.fillStyle = d.color; ctx.fillRect(cx - r * 0.8 + i * r * 0.55, cy - r * 0.35 + (i % 2) * r * 0.2, r * 0.45, r * 0.45); } return; }
        const pts = [[-0.45, 0.1], [0.45, 0.05], [0, -0.35]];
        for (const [dx, dy] of pts) {
          const px = cx + dx * r * 1.3, py = cy + dy * r * 1.3;
          ctx.beginPath(); ctx.arc(px, py, r * 0.55, Math.PI, 0); ctx.closePath();
          ctx.fillStyle = d.color; ctx.fill(); ctx.strokeStyle = d.dark; ctx.lineWidth = 1.5; ctx.stroke();
          ctx.beginPath(); ctx.arc(px, py - 1, r * 0.32, Math.PI, 0); ctx.closePath(); ctx.fillStyle = 'rgba(255,240,220,0.7)'; ctx.fill();
        }
        return;
      }
      switch (d.shape) {
        case 'leaf':
          circle(ctx, cx, cy, r * 1.05, d.color, d.dark, 2);
          ctx.strokeStyle = d.leaf; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - r * 0.6, cy + r * 0.3); ctx.quadraticCurveTo(cx, cy - r * 0.2, cx + r * 0.6, cy + r * 0.3); ctx.stroke();
          break;
        case 'steak':
          ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.15, r * 0.8, -0.2, 0, 7); ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.stroke();
          if (st === 'whole') { ctx.strokeStyle = d.leaf; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx + r * 0.3, cy, r * 0.35, r * 0.25, 0, 0, 7); ctx.stroke(); }
          else { ctx.strokeStyle = 'rgba(40,20,10,0.6)'; ctx.lineWidth = 2; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(cx - r * 0.6, cy + i * r * 0.3 - r * 0.2); ctx.lineTo(cx + r * 0.6, cy + i * r * 0.3 + r * 0.2); ctx.stroke(); } }
          break;
        case 'fish':
          ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx - r * 0.15, cy, r * 1.0, r * 0.55, 0, 0, 7); ctx.fill();
          ctx.beginPath(); ctx.moveTo(cx + r * 0.7, cy); ctx.lineTo(cx + r * 1.3, cy - r * 0.5); ctx.lineTo(cx + r * 1.3, cy + r * 0.5); ctx.closePath(); ctx.fill();
          if (st === 'whole') circle(ctx, cx - r * 0.7, cy - r * 0.1, r * 0.12, '#1c2a33');
          break;
        case 'tuber':
          if (st === 'fried') { for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#f6d061' : '#e9b740'; ctx.save(); ctx.translate(cx + (i - 2) * r * 0.32, cy); ctx.rotate((i - 2) * 0.18); ctx.fillRect(-r * 0.12, -r * 0.8, r * 0.24, r * 1.4); ctx.restore(); } break; }
          ellipse(ctx, cx, cy, r * 1.05, r * 0.8, d.color); circle(ctx, cx + r * 0.3, cy - r * 0.2, r * 0.08, d.dark); circle(ctx, cx - r * 0.3, cy + r * 0.2, r * 0.08, d.dark);
          break;
        case 'wedge':
          ctx.fillStyle = d.color; ctx.beginPath(); ctx.moveTo(cx - r, cy + r * 0.6); ctx.lineTo(cx + r, cy + r * 0.6); ctx.lineTo(cx + r * 0.6, cy - r * 0.7); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = d.dark; ctx.lineWidth = 1.5; ctx.stroke(); circle(ctx, cx + r * 0.2, cy + r * 0.1, r * 0.15, d.dark);
          break;
        case 'blob':
          ellipse(ctx, cx, cy + r * 0.1, r * 1.0, r * 0.75, d.color); ellipse(ctx, cx - r * 0.2, cy - r * 0.15, r * 0.45, r * 0.3, '#fff6e6');
          break;
        case 'bun':
          ellipse(ctx, cx, cy, r * 1.05, r * 0.85, d.color); ellipse(ctx, cx, cy - r * 0.1, r * 0.85, r * 0.6, '#efb96e');
          for (const [sx, sy] of [[-0.3, -0.2], [0.2, -0.35], [0.35, 0], [-0.05, 0.05]]) ellipse(ctx, cx + sx * r, cy + sy * r, r * 0.08, r * 0.05, '#fff5dd');
          break;
        case 'cap':
          ctx.fillStyle = d.leaf; ctx.fillRect(cx - r * 0.25, cy, r * 0.5, r * 0.7);
          ctx.beginPath(); ctx.arc(cx, cy + r * 0.1, r * 0.95, Math.PI, 0); ctx.closePath(); ctx.fillStyle = d.color; ctx.fill(); ctx.strokeStyle = d.dark; ctx.lineWidth = 1.5; ctx.stroke();
          break;
        default:
          circle(ctx, cx, cy, r, col, dark, 2); shine();
          ctx.fillStyle = d.leaf; ctx.beginPath(); ctx.ellipse(cx + r * 0.15, cy - r * 0.95, r * 0.45, r * 0.2, -0.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    soupColor(list) {
      let r = 0, g = 0, b = 0;
      for (const i of list) { const c = PP.data.ingredients[i].color; r += parseInt(c.slice(1, 3), 16); g += parseInt(c.slice(3, 5), 16); b += parseInt(c.slice(5, 7), 16); }
      const n = list.length || 1;
      return `rgb(${Math.round(r / n * 0.88)},${Math.round(g / n * 0.8)},${Math.round(b / n * 0.75)})`;
    }
    // Recipientes: panela, frigideira, cesto de fritura, forma de pizza.
    container(c, cx, cy, T, s, overlays) {
      const ctx = this.ctx, I = PP.items, st = I.state(c), d = I.def(c);
      if (c.ctype === 'pot') {
        const rx = T * 0.32, ry = T * 0.27;
        ctx.fillStyle = '#59636e'; rr(ctx, cx - rx - T * 0.13, cy - T * 0.04, T * 0.14, T * 0.08, 3); ctx.fill();
        rr(ctx, cx + rx - 1, cy - T * 0.04, T * 0.14, T * 0.08, 3); ctx.fill();
        ellipse(ctx, cx, cy + T * 0.05, rx, ry, '#6f7b88');
        ellipse(ctx, cx, cy, rx, ry, '#cdd5dd');
        ellipse(ctx, cx, cy, rx * 0.84, ry * 0.8, st === 'empty' ? '#47505a' : st === 'burnt' ? '#211b19' : this.soupColor(c.contents));
        if (st === 'cooking' || st === 'waiting') for (let i = 0; i < c.contents.length; i++) { const a = s.elapsed * 1.5 + i * 2.1; circle(ctx, cx + Math.cos(a) * rx * 0.4, cy + Math.sin(a) * ry * 0.35, T * 0.05, 'rgba(255,255,255,0.35)'); }
      } else if (c.ctype === 'pan') {
        ctx.fillStyle = '#3b3f46'; ctx.save(); ctx.translate(cx, cy); ctx.rotate(0.5); rr(ctx, T * 0.22, -T * 0.04, T * 0.3, T * 0.08, 3); ctx.fill(); ctx.restore();
        circle(ctx, cx, cy, T * 0.3, '#2b2e33'); circle(ctx, cx, cy, T * 0.25, '#4a4f57');
        if (c.contents.length) {
          const type = c.contents[0], done = st === 'ready' || st === 'overcooking';
          if (st === 'burnt') circle(ctx, cx, cy, T * 0.17, '#1d1513');
          else this.ingredient({ type }, cx, cy, T * 0.9, done ? 'cooked' : st === 'cooking' && c.cook / I.required(c) > 0.5 ? 'cooked' : 'chopped');
        }
      } else if (c.ctype === 'basket') {
        ctx.fillStyle = '#56616d'; rr(ctx, cx - T * 0.27, cy - T * 0.22, T * 0.54, T * 0.44, T * 0.08); ctx.fill();
        ctx.strokeStyle = '#8f9aa6'; ctx.lineWidth = 1.5;
        for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(cx - T * 0.27 + i * T * 0.108, cy - T * 0.22); ctx.lineTo(cx - T * 0.27 + i * T * 0.108, cy + T * 0.22); ctx.stroke(); }
        ctx.fillStyle = '#3b3f46'; ctx.fillRect(cx - T * 0.04, cy + T * 0.2, T * 0.08, T * 0.18);
        if (c.contents.length) {
          const type = c.contents[0];
          if (st === 'burnt') { ctx.fillStyle = '#1d1513'; rr(ctx, cx - T * 0.2, cy - T * 0.15, T * 0.4, T * 0.3, 6); ctx.fill(); }
          else this.ingredient({ type }, cx, cy, T * 0.85, st === 'ready' || st === 'overcooking' ? 'fried' : 'chopped');
        }
      } else if (c.ctype === 'tray') {
        circle(ctx, cx, cy, T * 0.33, '#4a4f57'); circle(ctx, cx, cy, T * 0.29, '#2f3338');
        if (c.contents.length) {
          const baked = st === 'ready' || st === 'overcooking';
          this.pizza(c.contents, cx, cy, T, st === 'burnt' ? 'burnt' : baked ? 'baked' : 'raw');
        }
      }
      if (st !== 'empty') overlays.push(() => this.containerBadge(c, st, cx, cy, T, s));
    }
    containerBadge(c, st, cx, cy, T, s) {
      const I = PP.items, d = I.def(c), top = cy - T * 0.62;
      if (d.capacity > 1) {
        for (let i = 0; i < d.capacity; i++) {
          const has = i < c.contents.length;
          circle(this.ctx, cx - (d.capacity - 1) * T * 0.09 + i * T * 0.18, top - T * 0.16, T * 0.065, has ? PP.data.ingredients[c.contents[i]].color : 'rgba(255,255,255,0.35)', '#1f242b', 1.5);
        }
      }
      if (I.wrongMix(c)) { this.icon('burnt', cx, top + T * 0.04, T * 0.15); return; }
      if (st === 'cooking') this.bar(cx, top, c.cook / I.required(c), '#5fe0a8');
      else if (st === 'waiting') this.bar(cx, top, Math.min(1, c.contents.length / d.capacity), '#5fe0a8');
      else if (st === 'ready') this.icon('ok', cx, top + T * 0.04, T * 0.15);
      else if (st === 'overcooking') {
        const left = (c.cook - I.required(c) - d.warnAfter) / (d.burnAfter - d.warnAfter);
        if (Math.floor(s.elapsed * 6) % 2) this.icon('warn', cx, top - T * 0.02, T * 0.16);
        this.bar(cx, top + T * 0.18, 1 - left, '#ff7a4a');
      } else if (st === 'burnt') this.icon('burnt', cx, top + T * 0.04, T * 0.15);
    }
    pizza(contents, cx, cy, T, mode) {
      const ctx = this.ctx, has = (k) => contents.includes(k);
      if (mode === 'burnt') { circle(ctx, cx, cy, T * 0.26, '#2a1d17'); return; }
      if (has('dough')) { circle(ctx, cx, cy, T * 0.26, mode === 'baked' ? '#d99a4e' : '#f1dfbe'); circle(ctx, cx, cy, T * 0.21, mode === 'baked' ? '#e7b26a' : '#f6e8cf'); }
      if (has('tomato')) circle(ctx, cx, cy, T * 0.19, mode === 'baked' ? '#c63b2a' : '#e5483f');
      if (has('cheese')) { ctx.fillStyle = mode === 'baked' ? '#f8d46a' : '#f6cf4a'; for (const [a, b] of [[-0.08, -0.06], [0.07, -0.08], [0.0, 0.07], [-0.1, 0.07], [0.1, 0.06]]) { ctx.beginPath(); ctx.ellipse(cx + a * T, cy + b * T, T * 0.06, T * 0.045, a * 9, 0, 7); ctx.fill(); } }
      if (has('mushroom')) for (const [a, b] of [[-0.05, -0.1], [0.11, 0.0], [-0.09, 0.1]]) circle(ctx, cx + a * T, cy + b * T, T * 0.035, '#a67f5c', '#6d4b32', 1);
      if (has('meat')) for (const [a, b] of [[0.05, -0.1], [-0.12, 0.0], [0.08, 0.11]]) circle(ctx, cx + a * T, cy + b * T, T * 0.035, '#7a3a2c');
    }
    // Desenha a comida montada no prato a partir das partes.
    food(parts, cx, cy, T) {
      const ctx = this.ctx;
      const soup = parts.find((p) => p.startsWith('soup:'));
      const pizza = parts.find((p) => p.startsWith('pizza:'));
      if (pizza) { this.pizza(pizza.split(':')[1].split('+'), cx, cy - T * 0.01, T * 0.95, 'baked'); return; }
      if (soup) {
        const ings = soup.split(':')[1].split('+');
        ellipse(ctx, cx, cy - T * 0.01, T * 0.17, T * 0.13, this.soupColor(ings));
        circle(ctx, cx - T * 0.05, cy - T * 0.04, T * 0.03, 'rgba(255,255,255,0.5)');
        ctx.fillStyle = '#3f9b4a'; ctx.beginPath(); ctx.ellipse(cx + T * 0.06, cy - T * 0.03, T * 0.04, T * 0.02, 0.5, 0, Math.PI * 2); ctx.fill();
        return;
      }
      const has = (k) => parts.includes(k);
      if (has('bun:whole')) {
        // hambúrguer em camadas
        ellipse(ctx, cx, cy + T * 0.04, T * 0.18, T * 0.08, '#d89a4f');
        let y = cy + T * 0.01;
        if (has('grill:meat')) { ellipse(ctx, cx, y, T * 0.17, T * 0.07, '#6b3e24'); y -= T * 0.04; }
        if (has('lettuce:chopped')) { ellipse(ctx, cx, y, T * 0.19, T * 0.05, '#7cc85a'); y -= T * 0.03; }
        if (has('tomato:chopped')) { ellipse(ctx, cx, y, T * 0.15, T * 0.04, '#e5483f'); y -= T * 0.03; }
        ellipse(ctx, cx, y - T * 0.03, T * 0.18, T * 0.1, '#e2a65a'); ellipse(ctx, cx - T * 0.04, y - T * 0.06, T * 0.06, T * 0.03, '#f3c98a');
        return;
      }
      // composição livre: cada parte em volta do centro
      const n = parts.length;
      parts.forEach((part, i) => {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2, rad = n > 1 ? T * 0.09 : 0;
        this.part(part, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.8, T * (n > 1 ? 0.6 : 0.8));
      });
    }
    // Ícone de uma parte de receita (ingrediente pronto ou saída de recipiente).
    part(part, cx, cy, T) {
      const [pre, rest] = part.split(':');
      if (PP.data.ingredients[pre]) return this.ingredient({ type: pre }, cx, cy, T, rest);
      const first = rest.split('+')[0];
      if (pre === 'grill') return this.ingredient({ type: first }, cx, cy, T, 'cooked');
      if (pre === 'fried') return this.ingredient({ type: first }, cx, cy, T, 'fried');
      if (pre === 'pizza') return this.pizza(rest.split('+'), cx, cy, T * 0.8, 'baked');
      if (pre === 'soup') { ellipse(this.ctx, cx, cy, T * 0.2, T * 0.15, '#eef2f5'); ellipse(this.ctx, cx, cy, T * 0.15, T * 0.11, this.soupColor(rest.split('+'))); }
    }
    plate(it, cx, cy, T, dirty) {
      const ctx = this.ctx;
      ellipse(ctx, cx, cy + T * 0.03, T * 0.3, T * 0.24, '#b9c3cc');
      ellipse(ctx, cx, cy, T * 0.3, T * 0.24, dirty ? '#e6e0d2' : '#ffffff');
      ellipse(ctx, cx, cy, T * 0.2, T * 0.16, dirty ? '#d9d0bd' : '#eef2f5');
      if (dirty) { circle(ctx, cx - T * 0.08, cy - T * 0.03, T * 0.05, '#a68c63'); circle(ctx, cx + T * 0.1, cy + T * 0.05, T * 0.04, '#b39a6d'); }
      if (it.food && it.food.parts && it.food.parts.length) this.food(it.food.parts, cx, cy, T);
    }

    // ---- cozinheiros ----
    player(p, s) {
      const ctx = this.ctx, T = this.T, L = p.look;
      const cx = this.X(p.x), cy = this.Y(p.y);
      const bob = p.moving ? Math.abs(Math.sin(p.walkT * Math.PI)) * T * 0.06 : Math.sin(s.elapsed * 2.4 + p.index) * T * 0.012;
      ellipse(ctx, cx, cy + T * 0.16, T * 0.3, T * 0.12, 'rgba(40,25,15,0.22)');
      const behind = p.fy < -0.35;
      const hx = cx + p.fx * T * 0.3, hy = cy - T * 0.2 + p.fy * T * 0.12 - bob;
      if (p.held && behind) this.item(p.held, hx, hy, T * 0.85, s, [], false);
      // pés
      const step = p.moving ? Math.sin(p.walkT * Math.PI) * T * 0.06 : 0;
      ellipse(ctx, cx - T * 0.11, cy + T * 0.12 + step, T * 0.08, T * 0.05, '#3a2a22');
      ellipse(ctx, cx + T * 0.11, cy + T * 0.12 - step, T * 0.08, T * 0.05, '#3a2a22');
      // corpo
      const by = cy - T * 0.1 - bob;
      ellipse(ctx, cx, by, T * 0.26, T * 0.24, L.body);
      ellipse(ctx, cx + p.fx * T * 0.05, by + T * 0.03 + Math.max(0, p.fy) * T * 0.02, T * 0.15, T * 0.16, behind ? L.body : L.apron);
      // cabeça
      const hdx = cx + p.fx * T * 0.04, hdy = by - T * 0.3;
      circle(ctx, hdx, hdy, T * 0.19, L.skin);
      if (behind) { ctx.fillStyle = L.hair; ctx.beginPath(); ctx.arc(hdx, hdy + T * 0.02, T * 0.17, 0, Math.PI); ctx.fill(); }
      else {
        const ex = p.fx * T * 0.07, ey = Math.max(-0.2, p.fy) * T * 0.04;
        circle(ctx, hdx - T * 0.065 + ex, hdy + ey, T * 0.028, '#241812');
        circle(ctx, hdx + T * 0.065 + ex, hdy + ey, T * 0.028, '#241812');
        if (p.working) { ctx.strokeStyle = '#241812'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hdx + ex, hdy + ey + T * 0.05, T * 0.04, 0.2, Math.PI - 0.2); ctx.stroke(); }
      }
      // chapéu de cozinheiro
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hdx - T * 0.14, hdy - T * 0.2, T * 0.28, T * 0.1);
      circle(ctx, hdx - T * 0.09, hdy - T * 0.26, T * 0.1, '#fff'); circle(ctx, hdx + T * 0.09, hdy - T * 0.26, T * 0.1, '#fff'); circle(ctx, hdx, hdy - T * 0.32, T * 0.12, '#fff');
      ctx.fillStyle = L.body; ctx.fillRect(hdx - T * 0.14, hdy - T * 0.13, T * 0.28, T * 0.03);
      // braços / ação
      if (p.working === 'chop') {
        const a = Math.sin(s.elapsed * 28) * 0.6;
        ctx.save(); ctx.translate(hx, hy - T * 0.05); ctx.rotate(a - 0.3);
        ctx.fillStyle = '#d7dde3'; ctx.fillRect(0, -T * 0.03, T * 0.26, T * 0.06);
        ctx.fillStyle = '#5a3b26'; ctx.fillRect(-T * 0.08, -T * 0.03, T * 0.09, T * 0.06);
        ctx.restore();
      } else if (p.working === 'wash') {
        const a = Math.sin(s.elapsed * 14) * T * 0.06;
        circle(ctx, hx + a, hy, T * 0.06, L.skin); circle(ctx, hx - a, hy + T * 0.02, T * 0.06, L.skin);
      } else if (p.held && !behind) {
        circle(ctx, hx - T * 0.13, hy + T * 0.03, T * 0.055, L.skin); circle(ctx, hx + T * 0.13, hy + T * 0.03, T * 0.055, L.skin);
      }
      if (p.held && !behind) this.item(p.held, hx, hy, T * 0.85, s, [], false);
      if (s.players.length > 1) {
        ctx.font = `800 ${Math.round(T * 0.2)}px ${FD}`; ctx.textAlign = 'center';
        const ty = hdy - T * 0.48;
        ctx.fillStyle = p.team !== undefined ? ['#e24b3b', '#3b7fc4'][p.team] : L.body; rr(ctx, cx - T * 0.17, ty - T * 0.17, T * 0.34, T * 0.22, T * 0.08); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText('P' + (p.index + 1), cx, ty);
      }
    }

    particles(s) {
      const ctx = this.ctx, T = this.T;
      for (const f of s.fx) {
        const a = Math.max(0, f.life / f.max);
        ctx.globalAlpha = f.kind === 'smoke' ? a * 0.8 : Math.min(1, a * 1.5);
        circle(ctx, this.X(f.x), this.Y(f.y) - this.d, f.size * T, f.color);
      }
      ctx.globalAlpha = 1;
    }
    floaters(s) {
      const ctx = this.ctx, T = this.T;
      ctx.textAlign = 'center';
      for (const f of s.floaters) {
        const a = Math.min(1, f.life / 0.4);
        ctx.globalAlpha = a;
        ctx.font = `800 ${Math.round(T * 0.26 * f.scale)}px ${FD}`;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(25,20,18,0.85)';
        const x = this.X(f.x), y = this.Y(f.y) - this.d;
        ctx.strokeText(f.text, x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y);
      }
      ctx.globalAlpha = 1;
    }

    // ---- HUD ----
    // Versus: pedidos de cada time na sua metade, placar dos dois, tempo no centro.
    hudVersus(s) {
      const ctx = this.ctx, W = this.W, H = this.H, pad = 14, TEAM = ['#e24b3b', '#3b7fc4'], NAME = ['Vermelho', 'Azul'];
      const half = (W - 160) / 2, max = s.def.orders.max;
      const cw = Math.max(80, Math.min(150, (half - pad - (max - 1) * 8) / max)), ch = Math.min(this.hudTop - 22, 96);
      s.teams.forEach((tm, ti) => {
        tm.orders.list.forEach((o, i) => this.orderCard(o, ti === 0 ? pad + i * (cw + 8) : W - pad - cw - i * (cw + 8), 10, cw, ch, s, i));
        const bx = ti === 0 ? pad : W - pad - 210;
        ctx.fillStyle = TEAM[ti]; rr(ctx, bx, H - 50, 210, 40, 12); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FD}`; ctx.textAlign = 'left'; ctx.fillText(String(tm.score), bx + 14, H - 21);
        ctx.font = `700 12px ${FB}`; ctx.fillText(`Time ${NAME[ti]} · ${tm.stats.delivered} entregues`, bx + 70, H - 25);
      });
      const tl = Math.max(0, s.timeLeft), mm = Math.floor(Math.ceil(tl) / 60), ss = Math.ceil(tl) % 60;
      ctx.fillStyle = tl <= 30 && Math.floor(s.elapsed * 2) % 2 ? '#b8382c' : '#14202b'; rr(ctx, W / 2 - 60, 10, 120, 58, 14); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 30px ${FD}`; ctx.textAlign = 'center'; ctx.fillText(mm + ':' + String(ss).padStart(2, '0'), W / 2, 50);
      s.banners.forEach((b, i) => { ctx.globalAlpha = Math.min(1, b.life / 0.4); ctx.font = `800 22px ${FD}`; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,24,30,0.9)'; ctx.strokeText(b.text, W / 2, this.hudTop + 22 + i * 28); ctx.fillStyle = b.color; ctx.fillText(b.text, W / 2, this.hudTop + 22 + i * 28); });
      ctx.globalAlpha = 1;
      if (s.state === 'countdown' || s.state === 'ended') {
        const txt = s.state === 'ended' ? 'Tempo!' : Math.ceil(s.countdown) >= 3 ? 'Preparar...' : String(Math.ceil(s.countdown));
        ctx.font = `800 ${Math.round(Math.min(W, H) * 0.12)}px ${FD}`; ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(20,24,30,0.9)'; ctx.strokeText(txt, W / 2, H / 2); ctx.fillStyle = '#fff'; ctx.fillText(txt, W / 2, H / 2);
      }
    }
    fps() {
      const now = performance.now();
      this.frames = (this.frames || []).filter((t) => now - t < 1000); this.frames.push(now);
      if (!(PP.isTV || PP.app.showFps)) return;
      const ctx = this.ctx; ctx.font = `700 11px ${FB}`; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(200,215,230,0.7)';
      ctx.fillText(this.frames.length + ' qps', this.W - 8, this.H - 4);
    }
    hud(s) {
      this.fps();
      if (s.teams) return this.hudVersus(s);
      const ctx = this.ctx, W = this.W, H = this.H;
      const pad = 14;
      // Pedidos
      const max = s.def.orders.max;
      const timerW = 118;
      const cw = Math.max(92, Math.min(168, (W - timerW - pad * 3 - (max - 1) * 10) / max));
      const ch = Math.min(this.hudTop - 22, 104);
      s.orders.list.forEach((o, i) => this.orderCard(o, pad + i * (cw + 10), 10, cw, ch, s, i));
      // Timer
      const tl = Math.max(0, s.timeLeft);
      const mm = Math.floor(Math.ceil(tl) / 60), ss = Math.ceil(tl) % 60;
      const low = tl <= 30 && s.state === 'playing';
      const tx = W - pad - timerW;
      ctx.fillStyle = low && Math.floor(s.elapsed * 2) % 2 ? '#b8382c' : '#14202b';
      rr(ctx, tx, 10, timerW, 58, 14); ctx.fill();
      ctx.fillStyle = '#9fb3c6'; ctx.font = `700 12px ${FB}`; ctx.textAlign = 'center'; ctx.fillText('TEMPO', tx + timerW / 2, 27);
      ctx.fillStyle = '#fff'; ctx.font = `800 30px ${FD}`; ctx.fillText(mm + ':' + String(ss).padStart(2, '0'), tx + timerW / 2, 59);
      // Placar
      ctx.font = `800 24px ${FD}`;
      const scoreW = Math.max(40, ctx.measureText(String(s.score)).width);
      ctx.font = `700 12px ${FB}`;
      const statTxt = `${s.stats.delivered} entregues · ${s.stats.failed} perdidos`;
      const panelW = 42 + scoreW + 14 + ctx.measureText(statTxt).width + 16;
      ctx.fillStyle = '#14202b'; rr(ctx, pad, H - 50, panelW, 40, 12); ctx.fill();
      circle(ctx, pad + 22, H - 30, 11, C.gold, '#b8860b', 2);
      ctx.fillStyle = '#7a5a00'; ctx.font = `800 13px ${FD}`; ctx.textAlign = 'center'; ctx.fillText('$', pad + 22, H - 25);
      ctx.fillStyle = '#fff'; ctx.font = `800 24px ${FD}`; ctx.textAlign = 'left'; ctx.fillText(String(s.score), pad + 42, H - 21);
      ctx.fillStyle = '#9fb3c6'; ctx.font = `700 12px ${FB}`;
      ctx.fillText(statTxt, pad + 42 + scoreW + 14, H - 25);
      if (s.orders.combo >= 2) {
        const cx0 = pad + panelW + 10;
        ctx.fillStyle = C.amber; rr(ctx, cx0, H - 50, 104, 40, 12); ctx.fill();
        ctx.fillStyle = '#2a1a00'; ctx.font = `800 20px ${FD}`; ctx.textAlign = 'center'; ctx.fillText('Combo x' + s.orders.combo, cx0 + 52, H - 23);
      }
      if (s.burning && s.state === 'playing') {
        ctx.globalAlpha = 0.75 + Math.sin(s.elapsed * 10) * 0.25;
        ctx.fillStyle = '#d9431f'; rr(ctx, W / 2 - 92, H - 50, 184, 40, 12); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `800 20px ${FD}`; ctx.textAlign = 'center';
        ctx.fillText(s.burning > 1 ? `Fogo! (${s.burning} focos)` : 'Fogo!', W / 2, H - 23);
        ctx.globalAlpha = 1;
      }
      // Faixas de aviso
      s.banners.forEach((b, i) => {
        const a = Math.min(1, b.life / 0.4);
        ctx.globalAlpha = a; ctx.font = `800 22px ${FD}`; ctx.textAlign = 'center';
        const y = this.hudTop + 22 + i * 28;
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,24,30,0.9)'; ctx.strokeText(b.text, W / 2, y);
        ctx.fillStyle = b.color; ctx.fillText(b.text, W / 2, y);
      });
      ctx.globalAlpha = 1;
      // Dica de controles
      if (W > 760) {
        ctx.fillStyle = 'rgba(200,215,230,0.75)'; ctx.font = `600 12px ${FB}`; ctx.textAlign = 'right';
        const hint = s.players.length === 1 ? 'Espaço pegar/soltar  ·  E segurar p/ cortar e lavar  ·  Shift correr  ·  Esc pausa'
          : 'P1: WASD · Espaço · E · Shift      P2: Setas · K · L · J      Esc pausa';
        ctx.fillText(hint, W - pad, H - 25);
      }
      // Contagem
      if (s.state === 'countdown') {
        const c = Math.ceil(s.countdown);
        const txt = c >= 3 ? 'Preparar...' : String(c);
        ctx.font = `800 ${Math.round(Math.min(W, H) * 0.12)}px ${FD}`; ctx.textAlign = 'center';
        ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(20,24,30,0.9)'; ctx.strokeText(txt, W / 2, H / 2);
        ctx.fillStyle = '#fff'; ctx.fillText(txt, W / 2, H / 2);
      }
      if (s.state === 'ended') {
        ctx.font = `800 ${Math.round(Math.min(W, H) * 0.12)}px ${FD}`; ctx.textAlign = 'center';
        ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(20,24,30,0.9)'; ctx.strokeText('Tempo!', W / 2, H / 2);
        ctx.fillStyle = C.gold; ctx.fillText('Tempo!', W / 2, H / 2);
      }
    }
    orderCard(o, x, y, w, h, s, i) {
      const ctx = this.ctx, frac = Math.max(0, o.left / o.total);
      const urgent = frac < 0.25;
      const shake = urgent ? Math.sin(s.elapsed * 30) * 1.5 : 0;
      const born = Math.min(1, (s.elapsed - o.born) / 0.25);
      // Fundo, nome e desenho do prato não mudam: ficam guardados por pedido.
      this.cards = this.cards || new Map();
      const key = o.id + '|' + Math.round(w) + '|' + Math.round(h) + '|' + (i === 0) + '|' + this.dpr;
      let img = this.cards.get(key);
      if (!img) {
        img = document.createElement('canvas'); img.width = Math.ceil((w + 4) * this.dpr); img.height = Math.ceil((h + 6) * this.dpr);
        const main = this.ctx; this.ctx = img.getContext('2d'); this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.orderCardStatic(o, w, h, i);
        this.ctx = main;
        if (this.cards.size > 40) this.cards.clear();
        this.cards.set(key, img);
      }
      ctx.save(); ctx.translate(x + shake, y - (1 - born) * 40); ctx.globalAlpha = born;
      ctx.drawImage(img, 0, 0, img.width / this.dpr, img.height / this.dpr);
      const col = frac > 0.5 ? '#3dbf8f' : frac > 0.25 ? '#f2a531' : '#e24b3b';
      ctx.fillStyle = '#e5dccb'; rr(ctx, 8, h - 16, w - 16, 9, 4.5); ctx.fill();
      ctx.fillStyle = col; rr(ctx, 8, h - 16, Math.max(9, (w - 16) * frac), 9, 4.5); ctx.fill();
      ctx.restore();
    }
    orderCardStatic(o, w, h, i) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; rr(ctx, 2, 4, w, h, 12); ctx.fill();
      ctx.fillStyle = C.paper; rr(ctx, 0, 0, w, h, 12); ctx.fill();
      if (i === 0) { ctx.strokeStyle = C.gold; ctx.lineWidth = 3; rr(ctx, 1.5, 1.5, w - 3, h - 3, 11); ctx.stroke(); }
      const r = PP.data.recipes[o.recipe];
      ctx.fillStyle = C.ink; ctx.font = `800 ${w < 120 ? 12 : 14}px ${FD}`; ctx.textAlign = 'left';
      ctx.fillText(r.name, 10, 19, w - 20);
      const T0 = this.T; this.T = Math.min(h * 0.55, 56);
      const bowlY = h * 0.47;
      this.plate({ food: { parts: PP.recipes.list(o.recipe) } }, w * 0.24, bowlY, this.T, false);
      const groups = PP.recipes.list(o.recipe).map((part) => {
        const [pre, rest] = part.split(':');
        if (PP.data.ingredients[pre]) return { items: [{ type: pre, state: rest }] };
        const station = { soup: '#8a96a3', grill: '#4a4f57', fried: '#e0a640', pizza: '#a5553a' }[pre];
        return { items: rest.split('+').map((t) => ({ type: t, state: PP.data.ingredients[t].chop ? 'chopped' : 'whole' })), station };
      });
      const total = groups.reduce((n, g) => n + g.items.length, 0) + (groups.length - 1) * 0.4;
      const gx = w * 0.46, gap = Math.min(20, (w * 0.5) / total);
      let cxp = gx;
      for (const g of groups) {
        const start = cxp;
        for (const it of g.items) { this.ingredient(it, cxp + gap / 2, bowlY, gap * 1.5); cxp += gap; }
        if (g.station) { ctx.fillStyle = g.station; rr(ctx, start + 2, bowlY + gap * 0.55, cxp - start - 4, 3, 1.5); ctx.fill(); }
        cxp += gap * 0.4;
      }
      this.T = T0;
    }
  }
  PP.Renderer = Renderer;
})();
