// Renderização 3D (three.js): a cozinha vira uma maquete com luz, sombra e volume.
// O canvas 2D continua por cima, transparente, com HUD, barras, ícones e textos.
(function () {
  const PP = (window.PP = window.PP || {});
  const THREE = window.THREE;
  if (!THREE) return;
  const H = 0.6; // altura dos balcões
  const PI = Math.PI;
  const Q = { low: false, shadows: true };

  // ---------- geometrias e materiais compartilhados ----------
  const G = {};
  const geo = {
    box: () => G.box || (G.box = new THREE.BoxGeometry(1, 1, 1)),
    cyl: (n = 20) => G['c' + n] || (G['c' + n] = new THREE.CylinderGeometry(1, 1, 1, Q.low ? Math.min(n, 12) : n)),
    tube: () => G.tube || (G.tube = new THREE.CylinderGeometry(1, 1, 1, Q.low ? 14 : 22, 1, true)),
    cone: (n = 10) => G['k' + n] || (G['k' + n] = new THREE.CylinderGeometry(0, 1, 1, n)),
    sph: () => G.sph || (G.sph = new THREE.SphereGeometry(1, Q.low ? 12 : 18, Q.low ? 9 : 14)),
    hemi: () => G.hemi || (G.hemi = new THREE.SphereGeometry(1, Q.low ? 12 : 18, Q.low ? 6 : 9, 0, PI * 2, 0, PI / 2)),
    torus: () => G.torus || (G.torus = new THREE.TorusGeometry(1, 0.13, 8, Q.low ? 18 : 28)),
    plane: () => G.plane || (G.plane = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2)),
    tri: () => G.tri || (G.tri = new THREE.CylinderGeometry(1, 1, 1, 3)),
  };
  const MC = new Map();
  function mat(color, o) {
    o = o || {};
    const key = [color, o.shiny || 0, o.emissive || '', o.opacity == null ? 1 : o.opacity, o.basic ? 1 : 0, o.add ? 1 : 0, o.side || 0, o.map ? o.map.uuid : ''].join('|');
    let m = MC.get(key);
    if (m) return m;
    const tr = o.add || (o.opacity != null && o.opacity < 1);
    const base = { color, transparent: tr, opacity: o.opacity == null ? 1 : o.opacity, side: o.side || THREE.FrontSide };
    if (o.map) base.map = o.map;
    if (o.basic) m = new THREE.MeshBasicMaterial(Object.assign(base, { blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !tr }));
    else if (o.shiny && !Q.low) m = new THREE.MeshPhongMaterial(Object.assign(base, { shininess: o.shiny, specular: 0x4a4a4a, emissive: o.emissive || 0 }));
    else m = new THREE.MeshLambertMaterial(Object.assign(base, { emissive: o.emissive || 0 }));
    MC.set(key, m);
    return m;
  }
  // Acrescenta uma peça: geometria unitária esticada para (sx, sy, sz) e posta em (x, y, z).
  function add(parent, g, m, x, y, z, sx, sy, sz, ry) {
    const o = new THREE.Mesh(g, typeof m === 'string' ? mat(m) : m);
    o.position.set(x, y, z);
    o.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    if (ry) o.rotation.y = ry;
    parent.add(o);
    return o;
  }
  const box = (p, m, x, y, z, w, h, d, ry) => add(p, geo.box(), m, x, y, z, w, h, d, ry);
  // Caixa apoiada pela base (y = chão da peça).
  const boxB = (p, m, x, y, z, w, h, d, ry) => add(p, geo.box(), m, x, y + h / 2, z, w, h, d, ry);
  const cylB = (p, m, x, y, z, r, h, n) => add(p, geo.cyl(n), m, x, y + h / 2, z, r, h, r);
  const sph = (p, m, x, y, z, rx, ry, rz) => add(p, geo.sph(), m, x, y, z, rx, ry == null ? rx : ry, rz == null ? rx : rz);

  function shade(hex, f) {
    const c = new THREE.Color(hex);
    if (f < 1) c.multiplyScalar(f); else c.lerp(new THREE.Color('#ffffff'), f - 1);
    return '#' + c.getHexString();
  }
  function soupColor(list) {
    let r = 0, g = 0, b = 0;
    for (const i of list) { const c = PP.data.ingredients[i].color; r += parseInt(c.slice(1, 3), 16); g += parseInt(c.slice(3, 5), 16); b += parseInt(c.slice(5, 7), 16); }
    const n = list.length || 1;
    return '#' + new THREE.Color(r / n * 0.88 / 255, g / n * 0.8 / 255, b / n * 0.75 / 255).getHexString();
  }
  const CC = new Map(); // cores de partícula ('#hex' ou 'rgba(...)') -> [r, g, b, a]
  function parseColor(s) {
    let v = CC.get(s);
    if (v) return v;
    if (s[0] === '#') { const c = new THREE.Color(s); v = [c.r, c.g, c.b, 1]; }
    else { const n = s.replace(/[^\d.,]/g, '').split(',').map(Number); v = [n[0] / 255, n[1] / 255, n[2] / 255, n.length > 3 ? n[3] : 1]; }
    CC.set(s, v);
    return v;
  }
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  // ---------- comida e utensílios ----------
  const ING_R = 0.13;
  function ingColor(d, st) {
    if (st === 'cooked') return d.cooked || shade(d.color, 0.55);
    if (st === 'fried') return d.cooked || '#e0a640';
    return d.color;
  }
  // Ingrediente com a base em y = 0. st: whole | chopped | cooked | fried.
  function ingredient(type, st, sc) {
    const g = new THREE.Group(), d = PP.data.ingredients[type], r = ING_R * (sc || 1);
    const col = ingColor(d, st), dark = st === 'cooked' || st === 'fried' ? shade(col, 0.7) : d.dark;
    if (st === 'whole' || (st !== 'chopped' && d.shape !== 'tuber' && d.shape !== 'blob')) {
      switch (d.shape) {
        case 'leaf':
          sph(g, col, 0, r * 0.9, 0, r * 1.05, r * 0.9, r * 1.05);
          for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; sph(g, d.leaf, Math.cos(a) * r * 0.55, r * 0.95, Math.sin(a) * r * 0.55, r * 0.45, r * 0.35, r * 0.45); }
          break;
        case 'steak':
          add(g, geo.cyl(18), col, 0, r * 0.25, 0, r * 1.15, r * 0.5, r * 0.85);
          if (st === 'whole') add(g, geo.cyl(14), d.leaf, r * 0.35, r * 0.27, 0, r * 0.35, r * 0.52, r * 0.28);
          else for (let i = -1; i <= 1; i++) box(g, shade(col, 0.6), i * r * 0.4, r * 0.51, 0, r * 0.12, 0.01, r * 1.2);
          break;
        case 'fish':
          sph(g, col, -r * 0.1, r * 0.5, 0, r * 1.15, r * 0.5, r * 0.6);
          add(g, geo.tri(), col, r * 1.15, r * 0.5, 0, r * 0.5, r * 0.12, r * 0.5).rotation.x = PI / 2;
          if (st === 'whole') { sph(g, '#1c2a33', -r * 0.85, r * 0.62, r * 0.38, r * 0.1); sph(g, '#1c2a33', -r * 0.85, r * 0.62, -r * 0.38, r * 0.1); }
          break;
        case 'tuber':
          sph(g, col, 0, r * 0.75, 0, r * 1.15, r * 0.75, r * 0.9);
          sph(g, d.dark, r * 0.5, r * 1.1, r * 0.3, r * 0.1); sph(g, d.dark, -r * 0.4, r * 0.9, r * 0.6, r * 0.1);
          break;
        case 'wedge': {
          const w = add(g, geo.tri(), col, 0, r * 0.45, 0, r * 1.2, r * 0.9, r * 1.2); w.rotation.y = 0.3;
          sph(g, d.dark, r * 0.2, r * 0.9, r * 0.1, r * 0.15, r * 0.04, r * 0.15);
          break;
        }
        case 'blob':
          sph(g, col, 0, r * 0.55, 0, r * 1.1, r * 0.6, r * 1.0);
          break;
        case 'bun':
          add(g, geo.hemi(), col, 0, r * 0.25, 0, r * 1.1, r * 0.8, r * 1.1);
          cylB(g, shade(col, 0.85), 0, 0, 0, r * 1.05, r * 0.25);
          for (const [a, b] of [[-0.3, -0.2], [0.25, -0.35], [0.4, 0.15], [-0.1, 0.35]]) sph(g, '#fff5dd', a * r, r * 1.03, b * r, r * 0.09, r * 0.04, r * 0.06);
          break;
        case 'cap':
          cylB(g, d.leaf, 0, 0, 0, r * 0.35, r * 0.7);
          add(g, geo.hemi(), col, 0, r * 0.6, 0, r * 1.0, r * 0.75, r * 1.0);
          break;
        default:
          sph(g, col, 0, r * 0.95, 0, r, r * 0.92, r);
          if (st === 'whole') add(g, geo.cone(6), d.leaf, 0, r * 1.9, 0, r * 0.35, r * 0.22, r * 0.35).rotation.x = PI;
      }
      return g;
    }
    // Picado / fatiado / frito.
    const s = r * 0.62;
    switch (d.shape) {
      case 'leaf':
        for (let i = 0; i < 4; i++) { const a = i * 1.6; sph(g, i % 2 ? d.leaf : col, Math.cos(a) * r * 0.45, s * 0.3, Math.sin(a) * r * 0.45, s * 0.8, s * 0.28, s * 0.55); }
        break;
      case 'steak': case 'fish':
        for (let i = 0; i < 2; i++) add(g, geo.cyl(14), col, (i - 0.5) * r * 0.95, s * 0.3, 0, s * 0.8, s * 0.6, s * 1.05);
        break;
      case 'tuber':
        if (st === 'fried') { for (let i = 0; i < 7; i++) { const b = boxB(g, i % 2 ? '#f6d061' : '#e9b740', (i - 3) * r * 0.25, 0, ((i * 37) % 5 - 2) * r * 0.12, r * 0.16, r * 1.1, r * 0.16); b.rotation.z = (i - 3) * 0.13; } }
        else for (let i = 0; i < 5; i++) boxB(g, i % 2 ? d.leaf : d.color, (i - 2) * r * 0.36, 0, (i % 2) * r * 0.2, r * 0.2, r * 0.22, r * 1.1);
        break;
      case 'wedge':
        for (let i = 0; i < 3; i++) boxB(g, col, (i - 1) * r * 0.62, 0, (i % 2) * r * 0.3, r * 0.48, r * 0.42, r * 0.48);
        break;
      case 'blob': // massa aberta
        cylB(g, col, 0, 0, 0, r * 1.5, r * 0.18);
        cylB(g, shade(col, 1.25), 0, r * 0.18, 0, r * 1.2, 0.004);
        break;
      default:
        for (const [dx, dz] of [[-0.6, 0.25], [0.6, 0.2], [0, -0.55]]) {
          add(g, geo.hemi(), col, dx * r, 0, dz * r, s, s * 0.9, s);
          cylB(g, d.leaf === '#3f9b4a' ? '#ffb1a3' : shade(col, 1.3), dx * r, 0.002, dz * r, s * 0.92, 0.003);
        }
    }
    return g;
  }
  function pizza(contents, mode) {
    const g = new THREE.Group(), has = (k) => contents.includes(k);
    if (mode === 'burnt') { cylB(g, '#2a1d17', 0, 0, 0, 0.23, 0.04); return g; }
    if (has('dough')) { cylB(g, mode === 'baked' ? '#d99a4e' : '#f1dfbe', 0, 0, 0, 0.23, 0.035); cylB(g, mode === 'baked' ? '#e7b26a' : '#f6e8cf', 0, 0.035, 0, 0.19, 0.008); }
    let y = 0.043;
    if (has('tomato')) { cylB(g, mode === 'baked' ? '#c63b2a' : '#e5483f', 0, y, 0, 0.175, 0.006); y += 0.006; }
    if (has('cheese')) for (const [a, b] of [[-0.08, -0.06], [0.07, -0.08], [0.0, 0.07], [-0.1, 0.07], [0.1, 0.06]]) sph(g, mode === 'baked' ? '#f8d46a' : '#f6cf4a', a, y, b, 0.055, 0.015, 0.04);
    if (has('mushroom')) for (const [a, b] of [[-0.05, -0.1], [0.11, 0.0], [-0.09, 0.1]]) sph(g, '#a67f5c', a, y + 0.01, b, 0.032, 0.015, 0.032);
    if (has('meat')) for (const [a, b] of [[0.05, -0.1], [-0.12, 0.0], [0.08, 0.11]]) sph(g, '#7a3a2c', a, y + 0.01, b, 0.032, 0.016, 0.032);
    return g;
  }
  // Comida montada no prato, a partir das partes da receita.
  function food(parts) {
    const g = new THREE.Group();
    const soup = parts.find((p) => p.startsWith('soup:')), pz = parts.find((p) => p.startsWith('pizza:'));
    if (pz) { const p = pizza(pz.split(':')[1].split('+'), 'baked'); p.scale.setScalar(0.92); g.add(p); return g; }
    if (soup) {
      add(g, geo.tube(), mat('#f4f1ea', { shiny: 40, side: THREE.DoubleSide }), 0, 0.055, 0, 0.16, 0.1, 0.16);
      cylB(g, '#e8e3d8', 0, 0, 0, 0.11, 0.02);
      cylB(g, soupColor(soup.split(':')[1].split('+')), 0, 0.075, 0, 0.15, 0.01);
      sph(g, '#3f9b4a', 0.05, 0.087, -0.03, 0.035, 0.008, 0.02);
      return g;
    }
    if (parts.includes('bun:whole')) {
      let y = 0;
      cylB(g, '#d89a4f', 0, y, 0, 0.15, 0.045); y += 0.045;
      if (parts.includes('grill:meat')) { cylB(g, '#6b3e24', 0, y, 0, 0.155, 0.045); y += 0.045; }
      if (parts.includes('lettuce:chopped')) { cylB(g, '#7cc85a', 0, y, 0, 0.17, 0.018); y += 0.018; }
      if (parts.includes('tomato:chopped')) { cylB(g, '#e5483f', 0, y, 0, 0.13, 0.02); y += 0.02; }
      add(g, geo.hemi(), '#e2a65a', 0, y, 0, 0.155, 0.09, 0.155);
      for (const [a, b] of [[-0.05, -0.04], [0.05, 0.02], [0, 0.07]]) sph(g, '#fff5dd', a, y + 0.075, b, 0.014, 0.007, 0.01);
      return g;
    }
    const n = parts.length;
    parts.forEach((part, i) => {
      const a = (i / n) * PI * 2 - PI / 2, rad = n > 1 ? 0.09 : 0;
      const o = partModel(part, n > 1 ? 0.62 : 0.85);
      if (o) { o.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad); g.add(o); }
    });
    return g;
  }
  function partModel(part, sc) {
    const [pre, rest] = part.split(':');
    if (PP.data.ingredients[pre]) return ingredient(pre, rest, sc);
    const first = rest.split('+')[0];
    if (pre === 'grill') return ingredient(first, 'cooked', sc);
    if (pre === 'fried') return ingredient(first, 'fried', sc);
    if (pre === 'pizza') { const p = pizza(rest.split('+'), 'baked'); p.scale.setScalar(sc * 0.8); return p; }
    if (pre === 'soup') { const g = new THREE.Group(); cylB(g, '#eef2f5', 0, 0, 0, 0.15 * sc, 0.06 * sc); cylB(g, soupColor(rest.split('+')), 0, 0.06 * sc, 0, 0.12 * sc, 0.005); return g; }
    return null;
  }
  function plate(it, dirty) {
    const g = new THREE.Group(), m = mat(dirty ? '#e2dccd' : '#ffffff', { shiny: 60 });
    add(g, geo.cyl(24), m, 0, 0.02, 0, 0.25, 0.04, 0.25);
    add(g, geo.cyl(24), mat(dirty ? '#d4cab4' : '#edf1f4', { shiny: 60 }), 0, 0.041, 0, 0.17, 0.002, 0.17);
    if (dirty) { sph(g, '#a68c63', -0.07, 0.042, -0.03, 0.05, 0.006, 0.04); sph(g, '#8f7a52', 0.09, 0.042, 0.06, 0.04, 0.006, 0.03); }
    if (it && it.food && it.food.parts && it.food.parts.length) { const f = food(it.food.parts); f.position.y = 0.042; g.add(f); }
    return g;
  }
  function plateStack(n, dirty) {
    const g = new THREE.Group();
    for (let i = 0; i < Math.min(n, 5); i++) { const p = plate(null, dirty); p.position.y = i * 0.042; p.rotation.y = i * 0.7; g.add(p); }
    return g;
  }
  function extinguisher() {
    const g = new THREE.Group();
    add(g, geo.cyl(16), mat('#d8302a', { shiny: 50 }), 0, 0.19, 0, 0.085, 0.38, 0.085);
    add(g, geo.hemi(), mat('#d8302a', { shiny: 50 }), 0, 0.38, 0, 0.085, 0.05, 0.085);
    add(g, geo.cyl(16), '#ffffff', 0, 0.22, 0, 0.087, 0.05, 0.087);
    cylB(g, '#2b2b2b', 0, 0.42, 0, 0.03, 0.06);
    box(g, '#2b2b2b', 0.06, 0.46, 0, 0.14, 0.025, 0.03);
    box(g, '#2b2b2b', 0.12, 0.37, 0, 0.025, 0.16, 0.025);
    return g;
  }
  function container(c) {
    const I = PP.items, st = I.state(c), g = new THREE.Group();
    const steel = mat('#c9d1d9', { shiny: 70 }), dark = mat('#2f3338', { shiny: 30 });
    if (c.ctype === 'pot') {
      add(g, geo.tube(), mat('#c9d1d9', { shiny: 70, side: THREE.DoubleSide }), 0, 0.12, 0, 0.21, 0.24, 0.21);
      cylB(g, '#59636e', 0, 0, 0, 0.21, 0.012);
      add(g, geo.torus(), steel, 0, 0.24, 0, 0.21, 0.21, 0.4).rotation.x = PI / 2;
      for (const sx of [-1, 1]) box(g, '#4e5761', sx * 0.25, 0.2, 0, 0.08, 0.03, 0.07);
      const d = I.def(c), fill = st === 'empty' ? 0.02 : Math.min(1, c.contents.length / d.capacity);
      const col = st === 'burnt' ? '#211b19' : st === 'empty' ? '#3c444d' : soupColor(c.contents);
      cylB(g, col, 0, 0.01, 0, 0.2, 0.04 + fill * 0.15);
    } else if (c.ctype === 'pan') {
      cylB(g, dark, 0, 0, 0, 0.22, 0.05);
      cylB(g, '#4a4f57', 0, 0.05, 0, 0.19, 0.003);
      const h = box(g, '#2a2d31', 0.34, 0.045, 0.06, 0.24, 0.035, 0.05); h.rotation.y = -0.35;
      if (c.contents.length) {
        const done = st === 'ready' || st === 'overcooking', half = st === 'cooking' && c.cook / I.required(c) > 0.5;
        if (st === 'burnt') cylB(g, '#1d1513', 0, 0.05, 0, 0.15, 0.03);
        else { const o = ingredient(c.contents[0], done || half ? 'cooked' : 'chopped', 0.95); o.position.y = 0.05; g.add(o); }
      }
    } else if (c.ctype === 'basket') {
      const w = mat('#5d6874', { shiny: 30 });
      boxB(g, w, 0, 0, 0, 0.44, 0.02, 0.36);
      for (const [x, z, sx, sz] of [[0, 0.17, 0.44, 0.02], [0, -0.17, 0.44, 0.02], [0.21, 0, 0.02, 0.36], [-0.21, 0, 0.02, 0.36]]) boxB(g, w, x, 0, z, sx, 0.14, sz);
      for (let i = -2; i <= 2; i++) boxB(g, mat('#8f9aa6'), i * 0.08, 0.02, 0.18, 0.012, 0.12, 0.012);
      boxB(g, '#2a2d31', 0, 0.1, 0.3, 0.05, 0.03, 0.2);
      if (c.contents.length) {
        if (st === 'burnt') boxB(g, '#1d1513', 0, 0.02, 0, 0.36, 0.07, 0.28);
        else { const o = ingredient(c.contents[0], st === 'ready' || st === 'overcooking' ? 'fried' : 'chopped', 0.85); o.position.y = 0.02; g.add(o); }
      }
    } else if (c.ctype === 'tray') {
      cylB(g, dark, 0, 0, 0, 0.28, 0.025);
      if (c.contents.length) { const p = pizza(c.contents, st === 'burnt' ? 'burnt' : st === 'ready' || st === 'overcooking' ? 'baked' : 'raw'); p.position.y = 0.025; g.add(p); }
    }
    return g;
  }
  function itemKey(it) {
    if (it.kind === 'ingredient') return 'i' + it.type + it.state;
    if (it.kind === 'plate') return 'p' + (it.food && it.food.parts ? it.food.parts.join(',') : '');
    if (it.kind === 'dirtyStack') return 'd' + it.n;
    if (it.kind === 'container') {
      const I = PP.items, st = I.state(it);
      return 'c' + it.ctype + st + it.contents.join(',') + (it.ctype === 'pan' && st === 'cooking' && it.cook / I.required(it) > 0.5 ? 'h' : '');
    }
    return it.kind;
  }
  function buildItem(it) {
    if (it.kind === 'ingredient') return ingredient(it.type, it.state);
    if (it.kind === 'container') return container(it);
    if (it.kind === 'plate') return plate(it, false);
    if (it.kind === 'dirtyStack') return plateStack(it.n, true);
    if (it.kind === 'extinguisher') return extinguisher();
    return new THREE.Group();
  }

  // ---------- cozinheiro ----------
  function chef(L) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const P = {};
    P.footL = sph(body, '#3a2a22', -0.1, 0.04, 0.02, 0.075, 0.05, 0.1);
    P.footR = sph(body, '#3a2a22', 0.1, 0.04, 0.02, 0.075, 0.05, 0.1);
    P.torso = new THREE.Group(); body.add(P.torso);
    const tp = new THREE.Group();
    sph(tp, L.body, 0, 0.36, 0, 0.24, 0.27, 0.22);
    sph(tp, L.apron, 0, 0.33, 0.07, 0.17, 0.2, 0.16);
    box(tp, L.apron, 0, 0.5, 0.17, 0.12, 0.08, 0.02);
    P.torso.add(packed(tp));
    P.head = new THREE.Group(); P.head.position.y = 0.73; P.torso.add(P.head);
    const hp = new THREE.Group();
    sph(hp, L.skin, 0, 0, 0, 0.19, 0.18, 0.18);
    sph(hp, L.hair, 0, 0.03, -0.035, 0.185, 0.16, 0.16);
    sph(hp, '#241812', -0.065, 0.01, 0.165, 0.026, 0.034, 0.02);
    sph(hp, '#241812', 0.065, 0.01, 0.165, 0.026, 0.034, 0.02);
    sph(hp, shade(L.skin, 0.9), 0, -0.03, 0.18, 0.03, 0.025, 0.025);
    sph(hp, shade(L.skin, 1.15), -0.11, -0.045, 0.13, 0.03, 0.02, 0.02);
    sph(hp, shade(L.skin, 1.15), 0.11, -0.045, 0.13, 0.03, 0.02, 0.02);
    cylB(hp, '#ffffff', 0, 0.12, 0, 0.14, 0.1);
    cylB(hp, L.body, 0, 0.12, 0, 0.145, 0.025);
    sph(hp, '#ffffff', 0, 0.26, 0, 0.17, 0.1, 0.17);
    sph(hp, '#ffffff', -0.08, 0.25, 0, 0.1, 0.08, 0.12);
    sph(hp, '#ffffff', 0.08, 0.25, 0, 0.1, 0.08, 0.12);
    P.head.add(packed(hp));
    P.smile = box(P.head, '#7a3328', 0, -0.075, 0.165, 0.06, 0.014, 0.01);
    P.handL = sph(P.torso, L.skin, -0.25, 0.36, 0.04, 0.06);
    P.handR = sph(P.torso, L.skin, 0.25, 0.36, 0.04, 0.06);
    P.hold = new THREE.Group(); P.hold.position.set(0, 0.42, 0.33); P.torso.add(P.hold);
    const kp = new THREE.Group();
    box(kp, '#5a3b26', 0, 0, -0.03, 0.03, 0.03, 0.08);
    box(kp, mat('#e3e8ec', { shiny: 90 }), 0, -0.005, 0.1, 0.012, 0.06, 0.18);
    P.knife = packed(kp); P.knife.position.set(0.16, 0.42, 0.32); P.torso.add(P.knife);
    P.knife.visible = false;
    root.userData = P;
    return root;
  }

  // ---------- junta peças estáticas por material (menos chamadas de desenho) ----------
  // Peças de cor lisa viram uma malha só, com a cor gravada em cada vértice.
  const VC = new Map();
  function vcMat(m) {
    const key = m.type + (m.shininess || 0) + '|' + m.side;
    let v = VC.get(key);
    if (!v) {
      const o = { vertexColors: true, side: m.side };
      v = m.isMeshPhongMaterial ? new THREE.MeshPhongMaterial(Object.assign(o, { shininess: m.shininess, specular: m.specular })) : new THREE.MeshLambertMaterial(o);
      VC.set(key, v);
    }
    return v;
  }
  const plain = (m) => !m.map && !m.transparent && !m.isMeshBasicMaterial && !(m.emissive && (m.emissive.r || m.emissive.g || m.emissive.b));
  function merge(root, shadows) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), mtx = new THREE.Matrix4();
    const buckets = new Map();
    root.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(mtx.multiplyMatrices(inv, o.matrixWorld));
      const vc = plain(o.material), m = vc ? vcMat(o.material) : o.material;
      const key = m.uuid + (o.userData.noCast ? 'n' : '');
      if (!buckets.has(key)) buckets.set(key, { m, vc, list: [], noCast: o.userData.noCast });
      buckets.get(key).list.push([g, o.material.color]);
    });
    const out = new THREE.Group();
    for (const { m, vc, list, noCast } of buckets.values()) {
      let n = 0;
      for (const [g] of list) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = m.map ? new Float32Array(n * 2) : null, col = vc ? new Float32Array(n * 3) : null;
      let i = 0;
      for (const [g, c] of list) {
        const cnt = g.attributes.position.count;
        pos.set(g.attributes.position.array, i * 3); nor.set(g.attributes.normal.array, i * 3);
        if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, i * 2);
        if (col) for (let j = 0; j < cnt; j++) { col[(i + j) * 3] = c.r; col[(i + j) * 3 + 1] = c.g; col[(i + j) * 3 + 2] = c.b; }
        i += cnt; g.dispose();
      }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (uv) bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (col) bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      bg.computeBoundingSphere();
      const mesh = new THREE.Mesh(bg, m);
      mesh.castShadow = shadows && !noCast && !m.transparent; mesh.receiveShadow = shadows;
      mesh.userData.own = true;
      out.add(mesh);
    }
    return out;
  }
  // Junta as peças de um grupo e devolve um grupo com a mesma posição.
  function packed(g) { const m = merge(g, Q.shadows); m.position.copy(g.position); m.rotation.copy(g.rotation); m.scale.copy(g.scale); return m; }
  function disposeOwn(o) { o.traverse((m) => { if (m.isMesh && m.userData.own) m.geometry.dispose(); }); }
  function shadowAll(o, on) { o.traverse((m) => { if (m.isMesh && !m.material.transparent) { m.castShadow = on; m.receiveShadow = on; } }); }

  // Partículas: pontos redondos com tamanho e cor próprios.
  function particleSystem(max) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(max * 4), 4));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(max), 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 400 } },
      vertexShader: 'attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;\n' +
        'void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); if (r > 0.25) discard; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.25, 0.16, r)); }',
      transparent: true, depthWrite: false,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    return pts;
  }

  const DIRS = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };

  class Renderer3D {
    static supported() {
      try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (e) { return false; }
    }
    constructor(r2d, canvas) {
      Q.low = !!PP.isTV || /[?&]gfx=low/.test(location.search);
      Q.shadows = !Q.low;
      this.r2d = r2d; this.cv = canvas;
      this.gl = new THREE.WebGLRenderer({ canvas, antialias: !Q.low, powerPreference: 'high-performance', alpha: false, preserveDrawingBuffer: !!(PP.app && PP.app.test) });
      this.gl.shadowMap.enabled = Q.shadows;
      this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 200);
      this.v = new THREE.Vector3();
      this.items = new Map(); this.frame = 0;
      this.lost = false;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; if (this.onLost) this.onLost(); });
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.beltTex = canvasTex(64, 64, (x, w, h) => {
        x.fillStyle = '#3a424b'; x.fillRect(0, 0, w, h);
        x.strokeStyle = '#7d8995'; x.lineWidth = 7; x.lineJoin = 'round';
        x.beginPath(); x.moveTo(12, 18); x.lineTo(32, 42); x.lineTo(52, 18); x.stroke();
      });
      this.passTex = canvasTex(64, 64, (x, w, h) => {
        x.fillStyle = '#2b333b'; x.fillRect(0, 0, w, h);
        x.fillStyle = '#56636f'; x.fillRect(0, 26, w, 12);
        x.fillStyle = '#7a8793'; x.fillRect(0, 28, w, 3);
      });
      this.blob = canvasTex(64, 64, (x, w) => {
        const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(0.6, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(0, 0, w, w);
      });
      this.blob.wrapS = this.blob.wrapT = THREE.ClampToEdgeWrapping;
      this.glow = canvasTex(64, 64, (x, w) => {
        const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(0, 0, w, w);
      });
      this.glow.wrapS = this.glow.wrapT = THREE.ClampToEdgeWrapping;
    }
    resize() {
      this.W = this.cv.clientWidth || window.innerWidth; this.H = this.cv.clientHeight || window.innerHeight;
      this.gl.setPixelRatio(Q.low ? 0.75 : Math.min(2, window.devicePixelRatio || 1));
      this.gl.setSize(this.W, this.H, false);
      this.fitKey = null;
    }
    dispose() { this.gl.dispose(); }

    // ---------- montagem da cozinha ----------
    build(s) {
      const k = s.kitchen, th = this.theme;
      if (this.world) { this.scene.remove(this.world); if (this.stat) disposeOwn(this.stat); this.stat = null; this.fx = null; }
      this.items.forEach((e) => e.obj.parent && e.obj.parent.remove(e.obj)); this.items.clear();
      const world = (this.world = new THREE.Group());
      this.scene.add(world);
      this.scene.background = new THREE.Color(th.bg || '#1e2a36');
      this.kitchenRef = k; this.sig = null;
      this.dark = !!s.def.dark;
      // Luz.
      const hemi = new THREE.HemisphereLight('#ffffff', '#7d6a5a', this.dark ? 0.06 : 0.48);
      world.add(hemi);
      const sun = new THREE.DirectionalLight('#fff3e2', this.dark ? 0.04 : 0.62);
      sun.position.set(k.w * 0.5 - 4, 14, k.h * 0.5 + 7); sun.target.position.set(k.w / 2, 0, k.h / 2);
      world.add(sun); world.add(sun.target);
      if (Q.shadows) {
        sun.castShadow = true;
        const sz = Math.max(k.w, k.h) * 0.75 + 2, c = sun.shadow.camera;
        c.left = -sz; c.right = sz; c.top = sz; c.bottom = -sz; c.near = 1; c.far = 40;
        sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
      }
      const fill = new THREE.DirectionalLight('#cfe2ff', this.dark ? 0.02 : 0.22);
      fill.position.set(k.w + 6, 6, -4); world.add(fill);
      this.lamps = [];
      if (this.dark) {
        for (let i = 0; i < 4; i++) { const l = new THREE.PointLight('#ffd9a0', 0, 3.8, 1.3); world.add(l); this.lamps.push(l); }
        for (const t of k.all()) if (t.type === 'pass') { const l = new THREE.PointLight('#ffe7b0', 0.8, 2.6, 1.5); l.position.set(t.x + 0.5, H + 0.6, t.y + 0.5); world.add(l); }
      }
      // Grupos que mudam: itens, cozinheiros, fogo etc.
      this.dyn = new THREE.Group(); world.add(this.dyn);
      this.chefs = []; this.fires = new Map(); this.stacks = new Map(); this.warns = new Map(); this.hl = [];
      this.carObjs = new Map();
      this.parts = particleSystem(512); world.add(this.parts);
      // Plano sob os vãos (água, asfalto ou breu).
      const voidCol = th.void || '#14212c';
      const vm = th.water ? mat(voidCol, { shiny: 80, opacity: 0.92 }) : mat(voidCol);
      this.water = add(world, geo.plane(), vm, k.w / 2, th.water ? -0.16 : -0.24, k.h / 2, k.w + 0.6, 1, k.h + 0.65);
      this.water.receiveShadow = Q.shadows;
      this.waterWater = !!th.water;
    }
    // Peças fixas (piso, paredes, balcões). Refeitas quando um bloco dinâmico muda de tipo.
    buildStatic(k) {
      const th = this.theme, g = new THREE.Group(), lanes = (k.def.cars || []).map((c) => c.row);
      this.fx = new Map();
      const fa = th.floorA || '#f0e4cd', fb = th.floorB || '#e5d4b6', wall = th.wall || '#33465a';
      // Base da maquete.
      boxB(g, shade(wall, 0.7), k.w / 2, -0.62, k.h / 2 - 0.02, k.w + 0.6, 0.32, k.h + 0.66).userData.noCast = true;
      // Parede do fundo e muretas laterais.
      boxB(g, wall, k.w / 2, -0.3, -0.18, k.w + 0.6, 1.9, 0.3);
      boxB(g, th.wallTile || '#3b5064', k.w / 2, 0.75, -0.025, k.w + 0.2, 0.32, 0.02);
      for (let i = 0; i < k.w * 2; i++) boxB(g, shade(th.wallTile || '#3b5064', 1.12), 0.25 + i * 0.5, 0.79, -0.012, 0.44, 0.24, 0.01);
      boxB(g, shade(wall, 1.15), k.w / 2, 1.58, -0.18, k.w + 0.64, 0.05, 0.34);
      for (const side of [-0.15, k.w + 0.15]) for (let y = 0; y < k.h; y++) if (!lanes.includes(y)) boxB(g, wall, side, -0.3, y + 0.5, 0.3, 0.55, 1.0);
      boxB(g, wall, k.w / 2, -0.3, k.h + 0.15, k.w + 0.6, 0.38, 0.3);
      for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) {
        const t = k.tiles[y][x];
        if (t.type === 'void') continue;
        let col = (x + y) % 2 ? fa : fb;
        if (t.ice) col = (x + y) % 2 ? '#d7ecf8' : '#c6e3f3';
        if (lanes.includes(y)) col = '#4a4f57';
        const f = boxB(g, t.ice ? mat(col, { shiny: 90 }) : col, x + 0.5, -0.3, y + 0.5, 1, 0.3, 1);
        f.userData.noCast = true;
        if (lanes.includes(y)) boxB(g, '#e8e4d6', x + 0.35, 0, y + 0.5, 0.4, 0.004, 0.07).userData.noCast = true;
        if (t.type !== 'floor') this.station(t, g);
        else if (t.portal) this.portalFx(t);
      }
      return merge(g, Q.shadows);
    }
    counterBase(g, t, front, top) {
      const cx = t.x + 0.5, cz = t.y + 0.5;
      boxB(g, '#2c2420', cx, 0, cz, 0.9, 0.07, 0.9);
      boxB(g, front, cx, 0.07, cz, 0.98, H - 0.13, 0.98);
      boxB(g, top, cx, H - 0.06, cz, 1.0, 0.06, 1.0);
      boxB(g, shade(top, 0.82), cx, H - 0.075, cz + 0.49, 1.0, 0.02, 0.025);
    }
    station(t, g) {
      const cx = t.x + 0.5, cz = t.y + 0.5, T = t.type, fz = cz + 0.495;
      const steel = mat('#b4bec8', { shiny: 60 }), steelDark = mat('#7b8794', { shiny: 40 });
      const fx = {};
      this.fx.set(t, fx);
      switch (T) {
        case 'crate': {
          this.counterBase(g, t, '#9a5c2a', '#b77436');
          for (let i = 0; i < 3; i++) boxB(g, '#7f4a20', cx, 0.12 + i * 0.15, fz, 0.98, 0.03, 0.01);
          boxB(g, '#f6ead2', cx, 0.26, fz + 0.005, 0.3, 0.22, 0.005);
          const icon = ingredient(t.ingredient, 'whole', 0.85); icon.position.set(cx, 0.28, fz + 0.03); icon.rotation.x = 0.2; g.add(icon);
          for (const [x, z, w, d] of [[0, -0.42, 0.9, 0.06], [0, 0.42, 0.9, 0.06], [-0.42, 0, 0.06, 0.9], [0.42, 0, 0.06, 0.9]]) boxB(g, '#8a521f', cx + x, H, cz + z, w, 0.07, d);
          boxB(g, '#6b3d17', cx, H - 0.01, cz, 0.8, 0.01, 0.8);
          for (const [x, z, r] of [[-0.18, -0.15, 0.3], [0.17, -0.12, 1.4], [0.0, 0.16, 2.2]]) { const o = ingredient(t.ingredient, 'whole'); o.position.set(cx + x, H - 0.005, cz + z); o.rotation.y = r; g.add(o); }
          break;
        }
        case 'board':
          this.counterBase(g, t, '#8f5b35', '#d9a46c');
          boxB(g, '#f2e2c0', cx, H, cz + 0.02, 0.76, 0.04, 0.62);
          boxB(g, '#d8c193', cx, H + 0.04, cz + 0.02, 0.7, 0.002, 0.56);
          fx.knife = new THREE.Group();
          boxB(fx.knife, '#5a3b26', 0, 0, 0, 0.14, 0.03, 0.035);
          boxB(fx.knife, mat('#e3e8ec', { shiny: 90 }), 0.17, 0, 0, 0.22, 0.012, 0.06);
          fx.knife.position.set(cx - 0.26, H + 0.04, cz + 0.22); fx.knife.rotation.y = 0.5;
          this.dyn.add(fx.knife);
          break;
        case 'stove':
          this.counterBase(g, t, steelDark, steel);
          boxB(g, '#33373e', cx, H, cz, 0.86, 0.02, 0.86);
          cylB(g, '#1e2126', cx, H + 0.02, cz, 0.3, 0.01);
          for (const sx of [-0.25, 0.25]) add(g, geo.cyl(12), '#22252b', cx + sx, 0.38, fz + 0.02, 0.045, 0.04, 0.045).rotation.x = PI / 2;
          fx.ring = add(this.dyn, geo.torus(), mat('#4a4e57'), cx, H + 0.035, cz, 0.22, 0.22, 0.5);
          fx.ring.rotation.x = PI / 2;
          fx.ringOn = mat('#ff7a2a', { basic: true });
          fx.ringOff = fx.ring.material;
          break;
        case 'fryer':
          this.counterBase(g, t, steelDark, steel);
          boxB(g, '#33373e', cx, H, cz, 0.86, 0.02, 0.86);
          fx.oil = boxB(this.dyn, mat('#c99a3a', { shiny: 90 }), cx, H + 0.005, cz, 0.7, 0.02, 0.7);
          fx.oilOff = fx.oil.material; fx.oilOn = mat('#f0b53a', { shiny: 90, emissive: '#3a2200' });
          break;
        case 'oven':
          this.counterBase(g, t, '#8a4029', '#a5553a');
          for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) boxB(g, (r + c) % 2 ? '#94492f' : '#7f3a25', cx - 0.36 + c * 0.24 + (r % 2) * 0.06, 0.12 + r * 0.14, fz + 0.002, 0.2, 0.11, 0.01);
          add(g, geo.hemi(), '#b25e40', cx, H, cz - 0.2, 0.36, 0.42, 0.28);
          cylB(g, '#5b2a1b', cx + 0.2, H + 0.25, cz - 0.3, 0.05, 0.3);
          fx.mouth = add(this.dyn, geo.hemi(), mat('#2a1a14'), cx, H + 0.005, cz - 0.0, 0.2, 0.22, 0.04);
          fx.mouthOff = fx.mouth.material; fx.mouthOn = mat('#ff9a3a', { basic: true });
          break;
        case 'pass': {
          this.counterBase(g, t, '#39434d', '#4c5a67');
          for (let i = 0; i < 2; i++) boxB(g, mat('#ffd24a', { emissive: '#7a5a00' }), cx, 0.18 + i * 0.22, fz + 0.003, 0.98, 0.025, 0.005);
          fx.belt = add(this.dyn, geo.plane(), mat('#ffffff', { map: this.passTex }), cx, H + 0.003, cz, 0.88, 1, 0.84);
          const bell = new THREE.Group();
          add(bell, geo.hemi(), mat('#ffcf3a', { shiny: 120, emissive: '#3a2a00' }), 0, 0.012, 0, 0.07, 0.07, 0.07);
          cylB(bell, '#7a5a12', 0, 0, 0, 0.085, 0.012);
          cylB(bell, '#ffcf3a', 0, 0.07, 0, 0.012, 0.025);
          bell.position.set(cx + 0.34, H, cz - 0.34); g.add(bell);
          break;
        }
        case 'return':
          this.counterBase(g, t, '#5f6b77', '#8b97a3');
          boxB(g, '#76838f', cx, H, cz, 0.72, 0.02, 0.68);
          break;
        case 'sink':
          this.counterBase(g, t, steelDark, steel);
          boxB(g, '#5d6a77', cx, H - 0.01, cz + 0.02, 0.8, 0.03, 0.72);
          fx.water = boxB(this.dyn, mat('#86c9ea', { shiny: 120, opacity: 0.85 }), cx, H + 0.012, cz + 0.02, 0.72, 0.01, 0.64);
          cylB(g, steel, cx, H, cz - 0.4, 0.035, 0.28);
          box(g, steel, cx, H + 0.27, cz - 0.3, 0.05, 0.05, 0.22);
          break;
        case 'rack':
          this.counterBase(g, t, '#8f5b35', '#d9a46c');
          boxB(g, '#8e9aa5', cx, H, cz, 0.8, 0.015, 0.74);
          for (let i = 0; i < 5; i++) boxB(g, mat('#c3ccd4', { shiny: 60 }), cx - 0.32 + i * 0.16, H, cz - 0.33, 0.02, 0.22, 0.02);
          break;
        case 'trash':
          this.counterBase(g, t, '#4b525b', '#9aa3ad');
          cylB(g, '#5b636d', cx, H, cz, 0.34, 0.015);
          cylB(g, '#15181c', cx, H + 0.015, cz, 0.28, 0.003);
          box(g, '#7d8691', cx, H + 0.02, cz, 0.3, 0.004, 0.05, PI / 4);
          box(g, '#7d8691', cx, H + 0.02, cz, 0.3, 0.004, 0.05, -PI / 4);
          break;
        case 'belt': {
          boxB(g, '#2c2420', cx, 0, cz, 0.9, 0.07, 0.9);
          boxB(g, steelDark, cx, 0.07, cz, 0.98, H - 0.13, 0.98);
          const [dx, dy] = DIRS[t.dir] || [1, 0];
          for (const sgn of [-1, 1]) boxB(g, steel, cx + dy * sgn * 0.47, H - 0.06, cz + dx * sgn * 0.47, dy ? 0.06 : 1.0, 0.09, dx ? 0.06 : 1.0);
          fx.belt = add(this.dyn, geo.plane(), mat('#ffffff', { map: this.beltTex }), cx, H - 0.02, cz, 0.88, 1, 1.0);
          fx.belt.rotation.y = Math.atan2(dx, dy);
          break;
        }
        default:
          this.counterBase(g, t, '#8f5b35', '#d9a46c');
          boxB(g, '#7d4d2c', cx, 0.16, fz + 0.002, 0.8, H * 0.55, 0.008);
          boxB(g, '#8f5b35', cx, 0.18, fz + 0.007, 0.74, H * 0.48, 0.008);
          boxB(g, '#d9cbb0', cx + 0.24, 0.36, fz + 0.014, 0.1, 0.025, 0.02);
      }
    }
    portalFx(t) {
      const col = { a: '#7b5cff', b: '#ff5ca8', c: '#3ccf9e', d: '#ffb13c' }[t.portal];
      const g = new THREE.Group(); g.position.set(t.x + 0.5, 0.01, t.y + 0.5);
      add(g, geo.plane(), mat(col, { basic: true, map: this.glow, add: true }), 0, 0.01, 0, 0.95, 1, 0.95);
      const ring = add(g, geo.torus(), mat(col, { basic: true }), 0, 0.03, 0, 0.36, 0.36, 0.25); ring.rotation.x = PI / 2;
      const ring2 = add(g, geo.torus(), mat('#ffffff', { basic: true, opacity: 0.6 }), 0, 0.2, 0, 0.22, 0.22, 0.2); ring2.rotation.x = PI / 2;
      this.dyn.add(g);
      this.fx.set(t, { portal: g, ring2 });
    }
    sigOf(k) { let s = ''; for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) { const t = k.tiles[y][x]; s += t.type + (t.ice ? 'i' : '') + ','; } return s; }

    // ---------- câmera ----------
    fit(k) {
      const top = this.r2d.hudTop || 100, bottom = 58, W = this.W, Hh = this.H;
      const key = [W, Hh, k.w, k.h, top].join('|');
      if (this.fitKey === key) return;
      this.fitKey = key;
      const cam = this.camera;
      cam.aspect = W / Hh; cam.updateProjectionMatrix();
      const el = 0.95; // inclinação (rad) acima do horizonte
      const tgt = new THREE.Vector3(k.w / 2, 0, k.h / 2 + 0.3);
      const pts = [];
      for (const x of [-0.3, k.w + 0.3]) for (const z of [-0.33, k.h + 0.3]) for (const y of [-0.3, 1.0]) pts.push(new THREE.Vector3(x, y, z));
      pts.push(new THREE.Vector3(-0.3, 1.6, -0.33), new THREE.Vector3(k.w + 0.3, 1.6, -0.33));
      const aw = 2 * (W - 24) / W, ah = 2 * (Hh - top - bottom) / Hh;
      const bbox = (dist) => {
        cam.position.set(tgt.x, tgt.y + Math.sin(el) * dist, tgt.z + Math.cos(el) * dist);
        cam.lookAt(tgt); cam.updateMatrixWorld(true);
        let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
        for (const p of pts) { this.v.copy(p).project(cam); x0 = Math.min(x0, this.v.x); x1 = Math.max(x1, this.v.x); y0 = Math.min(y0, this.v.y); y1 = Math.max(y1, this.v.y); }
        return [x0, x1, y0, y1];
      };
      let lo = 2, hi = 120;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, b = bbox(m); if (b[1] - b[0] <= aw && b[3] - b[2] <= ah) hi = m; else lo = m; }
      const b = bbox(hi);
      const cy = 1 - 2 * ((top + (Hh - top - bottom) / 2) / Hh);
      cam.updateProjectionMatrix();
      const e = cam.projectionMatrix.elements;
      e[8] += (b[0] + b[1]) / 2; e[9] += (b[2] + b[3]) / 2 - cy;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      this.camBase = cam.position.clone();
      this.parts.material.uniforms.scale.value = this.H * e[5] * 0.5 * Math.min(2, this.gl.getPixelRatio());
      // Tamanho de um bloco em pixels no centro (para barras e ícones do 2D).
      const a = this.proj(k.w / 2, H, k.h / 2), c = this.proj(k.w / 2 + 1, H, k.h / 2);
      this.unit = Math.hypot(c[0] - a[0], c[1] - a[1]);
    }
    proj(x, y, z) { this.v.set(x, y, z).project(this.camera); return [(this.v.x + 1) / 2 * this.W, (1 - this.v.y) / 2 * this.H]; }

    // ---------- quadro ----------
    draw(s, preview) {
      if (this.lost) return;
      const k = s.kitchen, r2 = this.r2d;
      this.frame++;
      const w = PP.data.worlds && PP.data.worlds[s.def.world];
      this.theme = (w && w.theme) || {};
      r2.theme = this.theme;
      if (this.kitchenRef !== k) { this.build(s); this.fitKey = null; }
      const sig = this.sigOf(k);
      if (sig !== this.sig) {
        this.sig = sig;
        if (this.stat) { this.world.remove(this.stat); disposeOwn(this.stat); }
        // as peças dinâmicas das estações também são refeitas
        if (this.fx) this.fx.forEach((f) => { for (const o of Object.values(f)) if (o && o.isObject3D && o.parent) o.parent.remove(o); });
        this.stat = this.buildStatic(k); this.world.add(this.stat);
      }
      r2.layout(k);
      this.fit(k);
      const cam = this.camera;
      if (s.shake > 0) cam.position.set(this.camBase.x + (Math.random() - 0.5) * 0.25 * s.shake, this.camBase.y, this.camBase.z + (Math.random() - 0.5) * 0.15 * s.shake);
      else cam.position.copy(this.camBase);
      const t0 = s.elapsed;
      if (this.waterWater) this.water.position.y = -0.16 + Math.sin(t0 * 1.4) * 0.012;
      this.beltTex.offset.y = (t0 / (s.def.beltStep || 0.9)) % 1;
      this.passTex.offset.y = (t0 * 0.8) % 1;
      // Estações: fogo aceso, óleo quente, faca na tábua, portais...
      const busy = (t) => t.item && t.item.kind === 'container' && t.item.contents.length && !t.item.burnt;
      const lanes = (k.def.cars || []).map((c) => c.row);
      const seenWarn = new Set();
      for (const t of k.all()) {
        const f = this.fx.get(t);
        if (f) {
          if (f.ring) { const on = busy(t); f.ring.material = on ? f.ringOn : f.ringOff; if (on) f.ring.scale.z = 0.5 + Math.sin(t0 * 14 + t.x) * 0.08; }
          if (f.oil) f.oil.material = busy(t) ? f.oilOn : f.oilOff;
          if (f.mouth) f.mouth.material = busy(t) ? f.mouthOn : f.mouthOff;
          if (f.knife) f.knife.visible = !t.item;
          if (f.portal) { f.portal.rotation.y = t0 * 1.6; f.ring2.position.y = 0.12 + Math.sin(t0 * 3) * 0.08; }
          if (f.water) f.water.position.y = H + 0.012 + (t.dirty && t.wash > 0 ? Math.sin(t0 * 20) * 0.004 : 0);
        }
        // pilhas de pratos (retorno, pia, escorredor)
        const n = t.type === 'rack' ? t.clean : t.dirty;
        if ((t.type === 'rack' || t.type === 'return' || t.type === 'sink') && n) {
          const dirty = t.type !== 'rack', key = (dirty ? 'd' : 'c') + n;
          let e = this.stacks.get(t);
          if (!e || e.key !== key) { if (e) { this.dyn.remove(e.obj); disposeOwn(e.obj); } e = { key, obj: packed(plateStack(n, dirty)) }; shadowAll(e.obj, Q.shadows); e.obj.position.set(t.x + 0.5, H + (t.type === 'sink' ? -0.01 : 0.02), t.y + 0.5); this.dyn.add(e.obj); this.stacks.set(t, e); }
        } else if (this.stacks.has(t)) { const e = this.stacks.get(t); this.dyn.remove(e.obj); disposeOwn(e.obj); this.stacks.delete(t); }
        // fogo
        if (t.fire) this.fire(t, t0);
        else if (this.fires.has(t)) { this.dyn.remove(this.fires.get(t)); this.fires.delete(t); }
        // aviso piscando
        const laneWarn = lanes.includes(t.y) && PP.traffic.laneWarn(s, t.y) && t.type === 'floor';
        if (t.warn || laneWarn) {
          seenWarn.add(t);
          let m = this.warns.get(t);
          if (!m) { m = add(this.dyn, geo.plane(), new THREE.MeshBasicMaterial({ color: laneWarn ? '#ff5028' : '#ffbe28', transparent: true, depthWrite: false }), t.x + 0.5, (t.type === 'floor' || t.type === 'void' ? 0.012 : H + 0.01), t.y + 0.5, 0.98, 1, 0.98); if (t.type === 'void') m.position.y = -0.1; this.warns.set(t, m); }
          m.material.opacity = laneWarn ? 0.25 + 0.2 * Math.sin(t0 * 14) : 0.3 + 0.25 * Math.sin(t0 * 11);
        }
        // item no balcão
        if (t.item) {
          const o = this.item(t.item);
          if (o.parent !== this.dyn) this.dyn.add(o);
          const sl = t.slide && t.from ? t.slide : 0;
          o.position.set(t.x + 0.5 + (sl ? t.from[0] * sl : 0), H + (t.type === 'board' ? 0.045 : t.type === 'stove' ? 0.03 : 0.003), t.y + 0.5 + (sl ? t.from[1] * sl : 0));
          o.rotation.set(0, 0, 0);
          o.scale.setScalar(1);
        }
      }
      this.warns.forEach((m, t) => { if (!seenWarn.has(t)) { this.dyn.remove(m); m.material.dispose(); this.warns.delete(t); } });
      this.drawChefs(s);
      this.drawCars(s);
      this.drawHighlights(s);
      this.drawParticles(s);
      // remove itens que sumiram
      this.items.forEach((e, it) => { if (e.used !== this.frame) { if (e.obj.parent) e.obj.parent.remove(e.obj); disposeOwn(e.obj); this.items.delete(it); } });
      this.gl.render(this.scene, cam);
      this.overlay(s, preview);
    }
    item(it) {
      const key = itemKey(it);
      let e = this.items.get(it);
      if (!e || e.key !== key) {
        if (e) { if (e.obj.parent) e.obj.parent.remove(e.obj); disposeOwn(e.obj); }
        e = { key, obj: packed(buildItem(it)) };
        shadowAll(e.obj, Q.shadows);
        this.items.set(it, e);
      }
      e.used = this.frame;
      return e.obj;
    }
    fire(t, time) {
      let g = this.fires.get(t);
      if (!g) {
        g = new THREE.Group(); g.position.set(t.x + 0.5, t.type === 'floor' ? 0 : H, t.y + 0.5);
        g.userData.tongues = [];
        const spots = [[-0.22, 0.12, 0.55, 0], [0, -0.05, 0.9, 1.7], [0.22, 0.1, 0.6, 3.1], [-0.08, -0.25, 0.45, 4.4], [0.14, 0.27, 0.5, 5.2]];
        for (const [x, z, h, ph] of spots) {
          const tg = new THREE.Group(); tg.position.set(x, 0, z);
          add(tg, geo.cone(8), mat('#ff5a1f', { basic: true, opacity: 0.9 }), 0, 0.5, 0, 0.17, 1, 0.17);
          add(tg, geo.cone(8), mat('#ffb02e', { basic: true, opacity: 0.95 }), 0, 0.36, 0, 0.11, 0.72, 0.11);
          add(tg, geo.cone(6), mat('#fff1a8', { basic: true }), 0, 0.2, 0, 0.055, 0.4, 0.055);
          tg.userData = { h, ph };
          g.add(tg); g.userData.tongues.push(tg);
        }
        add(g, geo.plane(), mat('#ff7a2a', { basic: true, map: this.glow, add: true }), 0, 0.02, 0, 1.6, 1, 1.6);
        this.dyn.add(g); this.fires.set(t, g);
      }
      const k = Math.max(0.35, t.fire.hp);
      for (const tg of g.userData.tongues) {
        const { h, ph } = tg.userData, fl = 0.8 + Math.sin(time * 13 + ph + t.y) * 0.2;
        tg.scale.set(k, h * fl * k, k);
        tg.rotation.z = Math.sin(time * 7 + ph) * 0.12;
      }
    }
    drawChefs(s) {
      s.players.forEach((p, i) => {
        let c = this.chefs[i];
        if (!c || c.look !== p.look) {
          if (c) { this.dyn.remove(c.obj); this.dyn.remove(c.shadow); }
          c = this.chefs[i] = { look: p.look, obj: chef(p.look), shadow: add(this.dyn, geo.plane(), mat('#000000', { basic: true, map: this.blob, opacity: 0.999 }), 0, 0.006, 0, 0.75, 1, 0.75) };
          shadowAll(c.obj, Q.shadows);
          this.dyn.add(c.obj);
        }
        const P = c.obj.userData, t = s.elapsed;
        c.obj.position.set(p.x, 0, p.y);
        c.shadow.position.set(p.x, 0.006, p.y);
        const ang = Math.atan2(p.fx, p.fy);
        // gira suave até a direção do movimento
        let cur = c.ang == null ? ang : c.ang, d = ang - cur;
        while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI;
        c.ang = cur + d * Math.min(1, 0.45);
        c.obj.rotation.y = c.ang + (p.stun > 0 ? t * 18 : 0);
        const walk = p.moving ? Math.sin(p.walkT * PI) : 0;
        const bob = p.moving ? Math.abs(walk) * 0.05 : Math.sin(t * 2.4 + p.index) * 0.01;
        P.torso.position.y = bob;
        P.torso.rotation.x = p.dashT > 0 ? 0.3 : p.moving ? 0.08 : 0;
        P.footL.position.z = 0.02 + walk * 0.09; P.footR.position.z = 0.02 - walk * 0.09;
        P.footL.position.y = 0.04 + Math.max(0, walk) * 0.04; P.footR.position.y = 0.04 + Math.max(0, -walk) * 0.04;
        P.smile.visible = !!p.working;
        P.knife.visible = p.working === 'chop';
        if (p.working === 'chop') {
          const a = Math.sin(t * 28);
          P.knife.rotation.x = 0.4 + a * 0.6;
          P.handR.position.set(0.16, 0.44 + a * 0.06, 0.3); P.handL.position.set(-0.14, 0.4, 0.28);
          P.head.rotation.x = 0.25;
        } else if (p.working === 'wash') {
          const a = Math.sin(t * 14) * 0.07;
          P.handL.position.set(-0.1 + a, 0.38, 0.32); P.handR.position.set(0.1 - a, 0.38, 0.32);
          P.head.rotation.x = 0.25;
        } else if (p.held) {
          P.handL.position.set(-0.15, 0.42, 0.28); P.handR.position.set(0.15, 0.42, 0.28);
          P.head.rotation.x = 0;
        } else {
          P.handL.position.set(-0.25, 0.36 - walk * 0.03, 0.04 + walk * 0.08); P.handR.position.set(0.25, 0.36 + walk * 0.03, 0.04 - walk * 0.08);
          P.head.rotation.x = 0;
        }
        P.head.rotation.z = p.stun > 0 ? Math.sin(t * 20) * 0.3 : 0;
        if (p.held) {
          const o = this.item(p.held);
          if (o.parent !== P.hold) P.hold.add(o);
          o.position.set(0, p.held.kind === 'extinguisher' ? -0.2 : 0, 0);
          o.rotation.set(0, p.held.kind === 'container' && p.held.ctype === 'pan' ? -PI / 2 : 0, 0);
          o.scale.setScalar(0.9);
        }
        if (this.lamps[i]) { this.lamps[i].intensity = 1.5 * (1 + Math.sin(t * 7) * 0.03); this.lamps[i].position.set(p.x, 1.4, p.y); }
      });
      for (let i = s.players.length; i < this.chefs.length; i++) if (this.chefs[i]) { this.dyn.remove(this.chefs[i].obj); this.dyn.remove(this.chefs[i].shadow); this.chefs[i] = null; }
    }
    drawCars(s) {
      const seen = new Set();
      for (const c of s.cars || []) {
        seen.add(c);
        let o = this.carObjs.get(c);
        if (!o) {
          o = new THREE.Group();
          const L = c.len;
          boxB(o, mat(c.color, { shiny: 80 }), 0, 0.1, 0, L, 0.32, 0.78);
          boxB(o, mat(shade(c.color, 0.85), { shiny: 80 }), -0.05, 0.42, 0, L * 0.55, 0.25, 0.7);
          boxB(o, mat('#bfe0f5', { shiny: 120 }), -0.05, 0.44, 0, L * 0.57, 0.18, 0.72);
          for (const x of [-L * 0.32, L * 0.32]) for (const z of [-0.38, 0.38]) add(o, geo.cyl(12), '#1d1f22', x, 0.12, z, 0.12, 0.08, 0.12).rotation.x = PI / 2;
          for (const z of [-0.25, 0.25]) box(o, mat('#fff1b0', { basic: true }), L / 2 + 0.005, 0.28, z, 0.02, 0.07, 0.12);
          shadowAll(o, Q.shadows);
          this.dyn.add(o); this.carObjs.set(c, o);
        }
        o.position.set(c.x, 0, c.y); o.rotation.y = c.dir > 0 ? 0 : PI;
      }
      this.carObjs.forEach((o, c) => { if (!seen.has(c)) { this.dyn.remove(o); this.carObjs.delete(c); } });
    }
    drawHighlights(s) {
      const used = new Map();
      s.players.forEach((p, i) => {
        let h = this.hl[i];
        if (!h) {
          h = this.hl[i] = new THREE.Group();
          const m = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
          for (const [x, z, w, d] of [[0, -0.47, 1, 0.06], [0, 0.47, 1, 0.06], [-0.47, 0, 0.06, 0.88], [0.47, 0, 0.06, 0.88]]) add(h, geo.box(), m, x, 0, z, w, 0.03, d);
          add(h, geo.plane(), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.14, depthWrite: false }), 0, 0, 0, 0.94, 1, 0.94);
          h.userData.m = m;
          this.dyn.add(h);
        }
        const t = s.state === 'playing' ? PP.interaction.pickTarget(p, s) : null;
        h.visible = !!t;
        if (!t) return;
        const n = used.get(t) || 0; used.set(t, n + 1);
        const sc = 1 - n * 0.12;
        h.position.set(t.x + 0.5, H + 0.06, t.y + 0.5); h.scale.set(sc, 1, sc);
        h.userData.m.color.set(p.look.body);
        h.userData.m.opacity = 0.65 + Math.sin(s.elapsed * 8) * 0.25;
      });
      for (let i = s.players.length; i < this.hl.length; i++) if (this.hl[i]) this.hl[i].visible = false;
    }
    drawParticles(s) {
      const g = this.parts.geometry, P = g.attributes.position.array, Cl = g.attributes.color.array, S = g.attributes.size.array;
      let n = 0;
      for (const f of s.fx) {
        if (n >= 512) break;
        if (f._z === undefined) { f._z = f.y; f._rise = f.g || (f.vy < 0 && Math.abs(f.vx) <= Math.abs(f.vy)); }
        const a = Math.max(0, f.life / f.max), c = parseColor(f.color);
        let y, z;
        if (f._rise) { z = f._z; y = H + 0.15 + (f._z - f.y); } else { z = f.y + 0.2; y = H * 0.85; }
        P[n * 3] = f.x; P[n * 3 + 1] = Math.max(0.03, y); P[n * 3 + 2] = z;
        Cl[n * 4] = c[0]; Cl[n * 4 + 1] = c[1]; Cl[n * 4 + 2] = c[2];
        Cl[n * 4 + 3] = c[3] * (f.kind === 'smoke' ? a * 0.8 : Math.min(1, a * 1.5));
        S[n] = f.size * 2;
        n++;
      }
      g.setDrawRange(0, n);
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = true;
    }

    // ---------- camada 2D por cima: barras, ícones, nomes, textos e HUD ----------
    overlay(s, preview) {
      const r = this.r2d, ctx = r.ctx, k = s.kitchen, I = PP.items;
      ctx.clearRect(0, 0, this.W, this.H);
      r.sess = s;
      const T = (r.T = this.unit || 40);
      for (const t of k.all()) {
        const it = t.item;
        if (t.type === 'pass') {
          const [x, y] = this.proj(t.x + 0.5, H * 0.45, t.y + 1.0);
          ctx.fillStyle = '#ffffff'; ctx.font = `800 ${Math.round(T * 0.17)}px "Baloo 2", "Trebuchet MS", system-ui, sans-serif`; ctx.textAlign = 'center';
          ctx.fillText('SERVIR', x, y);
        }
        if (t.fire && t.fire.hp < 1) { const [x, y] = this.proj(t.x + 0.5, H + 1.0, t.y + 0.5); r.bar(x, y, t.fire.hp, '#ff6a2b'); }
        if (t.type === 'sink' && t.dirty && t.wash > 0) { const [x, y] = this.proj(t.x + 0.5, H + 0.5, t.y + 0.5); r.bar(x, y, t.wash, '#6cc4ff'); }
        if (!it) continue;
        const [x, y] = this.proj(t.x + 0.5, H + 0.12, t.y + 0.5);
        if (it.kind === 'ingredient' && it.state === 'whole' && it.chop > 0) r.bar(x, y - T * 0.62, it.chop, '#ffd24a');
        else if (it.kind === 'container' && I.state(it) !== 'empty') r.containerBadge(it, I.state(it), x, y, T, s);
      }
      if (s.players.length > 1) {
        ctx.font = `800 ${Math.round(T * 0.2)}px "Baloo 2", "Trebuchet MS", system-ui, sans-serif`; ctx.textAlign = 'center';
        for (const p of s.players) {
          const [x, y] = this.proj(p.x, 1.42, p.y);
          ctx.fillStyle = p.team !== undefined ? ['#e24b3b', '#3b7fc4'][p.team] : p.look.body;
          ctx.beginPath(); ctx.moveTo(x - T * 0.17 + 6, y - T * 0.17); ctx.arcTo(x + T * 0.17, y - T * 0.17, x + T * 0.17, y + T * 0.05, 6); ctx.arcTo(x + T * 0.17, y + T * 0.05, x - T * 0.17, y + T * 0.05, 6); ctx.arcTo(x - T * 0.17, y + T * 0.05, x - T * 0.17, y - T * 0.17, 6); ctx.arcTo(x - T * 0.17, y - T * 0.17, x + T * 0.17, y - T * 0.17, 6); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.fillText('P' + (p.index + 1), x, y);
        }
      }
      ctx.textAlign = 'center';
      for (const f of s.floaters) {
        ctx.globalAlpha = Math.min(1, f.life / 0.4);
        ctx.font = `800 ${Math.round(T * 0.26 * f.scale)}px "Baloo 2", "Trebuchet MS", system-ui, sans-serif`;
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(25,20,18,0.85)';
        const [x, y] = this.proj(f.x, H + 0.5 + (1.2 - f.life) * 0.2, f.y);
        ctx.strokeText(f.text, x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y);
      }
      ctx.globalAlpha = 1;
      if (!preview) r.hud(s);
    }
  }
  PP.Renderer3D = Renderer3D;
})();
