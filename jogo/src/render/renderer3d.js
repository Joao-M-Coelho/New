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
    sphL: () => G.sphL || (G.sphL = new THREE.SphereGeometry(1, Q.low ? 8 : 10, Q.low ? 6 : 7)),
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
  let LOSEG = false; // cenário e clientes usam esferas com menos faces
  const sph = (p, m, x, y, z, rx, ry, rz) => add(p, LOSEG ? geo.sphL() : geo.sph(), m, x, y, z, rx, ry == null ? rx : ry, rz == null ? rx : rz);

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
  // Cozinheiro fofo: cabeça grande, braços e pernas articulados, olhos que piscam e penteado próprio.
  function chef(L) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const P = { body }, st = L.style || {};
    const pants = shade(L.body, 0.5), hair = L.hair;
    for (const side of [-1, 1]) {
      const leg = new THREE.Group(), lp = new THREE.Group();
      leg.position.set(side * 0.09, 0.2, 0);
      cylB(lp, pants, 0, -0.14, 0, 0.058, 0.15);
      sph(lp, '#3a2a22', 0, -0.155, 0.025, 0.068, 0.048, 0.095);
      leg.add(packed(lp)); body.add(leg);
      P[side < 0 ? 'legL' : 'legR'] = leg;
    }
    P.torso = new THREE.Group(); body.add(P.torso);
    const tp = new THREE.Group();
    sph(tp, L.body, 0, 0.38, 0, 0.23, 0.24, 0.21);
    sph(tp, L.apron, 0, 0.34, 0.07, 0.175, 0.19, 0.155);
    box(tp, L.apron, 0, 0.5, 0.155, 0.13, 0.09, 0.02);
    sph(tp, shade(L.body, 0.8), 0, 0.27, 0, 0.215, 0.04, 0.2);
    sph(tp, shade(L.body, 1.25), 0, 0.59, 0.1, 0.07, 0.045, 0.05);
    P.torso.add(packed(tp));
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(), ap = new THREE.Group();
      arm.position.set(side * 0.21, 0.52, 0);
      add(ap, geo.cyl(10), L.body, 0, -0.08, 0, 0.055, 0.16, 0.055);
      sph(ap, L.skin, 0, -0.2, 0, 0.064);
      arm.add(packed(ap));
      if (side > 0) {
        const kp = new THREE.Group();
        box(kp, '#5a3b26', 0, -0.25, 0.02, 0.03, 0.08, 0.03);
        box(kp, mat('#e3e8ec', { shiny: 90 }), 0, -0.37, 0.035, 0.012, 0.18, 0.065);
        P.knife = packed(kp); P.knife.visible = false; arm.add(P.knife);
      }
      arm.rotation.z = side * 0.12;
      P.torso.add(arm);
      P[side < 0 ? 'armL' : 'armR'] = arm;
    }
    P.head = new THREE.Group(); P.head.position.y = 0.8; P.torso.add(P.head);
    const hp = new THREE.Group();
    sph(hp, L.skin, 0, 0, 0, 0.22, 0.2, 0.2);
    for (const sx of [-1, 1]) sph(hp, L.skin, sx * 0.215, -0.01, 0, 0.04, 0.05, 0.035);
    sph(hp, shade(L.skin, 0.92), 0, -0.025, 0.2, 0.03, 0.026, 0.026);
    for (const sx of [-1, 1]) sph(hp, '#ff8f8f', sx * 0.125, -0.065, 0.165, 0.038, 0.024, 0.02);
    if (st.freckles) for (const [x, y] of [[-0.1, -0.03], [-0.13, -0.045], [0.1, -0.03], [0.13, -0.045]]) sph(hp, '#b8683a', x, y, 0.185, 0.009);
    // cabelo
    if (st.hair !== 'bald') sph(hp, hair, 0, 0.03, -0.045, 0.218, 0.19, 0.18);
    if (st.hair === 'curly') for (let i = 0; i < 9; i++) { const a = -2.3 + i * 0.57; sph(hp, hair, Math.sin(a) * 0.2, 0.02 - Math.abs(Math.cos(a)) * 0.04, -Math.cos(a) * 0.17, 0.075); }
    if (st.hair === 'long') sph(hp, hair, 0, -0.13, -0.11, 0.2, 0.22, 0.12);
    if (st.hair === 'bob') sph(hp, hair, 0, -0.03, -0.035, 0.24, 0.17, 0.19);
    if (st.hair === 'braids') for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) sph(hp, hair, sx * 0.19, -0.1 - i * 0.075, -0.07, 0.045);
    if (st.hair === 'spiky') for (let i = -2; i <= 2; i++) { const c = add(hp, geo.cone(6), hair, i * 0.06, 0.12, 0.15, 0.04, 0.09, 0.04); c.rotation.x = 1.0; c.rotation.z = -i * 0.25; }
    if (st.beard) sph(hp, hair, 0, -0.1, 0.07, 0.19, 0.12, 0.13);
    if (st.mustache) for (const sx of [-1, 1]) { const m = sph(hp, hair, sx * 0.04, -0.06, 0.2, 0.05, 0.022, 0.02); m.rotation.z = sx * 0.3; }
    // chapéu
    const hatH = st.tallHat ? 0.2 : 0.11;
    cylB(hp, '#ffffff', 0, 0.12, 0, 0.165, hatH);
    cylB(hp, L.body, 0, 0.12, 0, 0.172, 0.035);
    sph(hp, '#ffffff', 0, 0.16 + hatH + 0.02, 0, 0.18, 0.11, 0.18);
    for (const [x, z] of [[-0.1, 0.04], [0.1, 0.04], [0, -0.09]]) sph(hp, '#ffffff', x, 0.15 + hatH + 0.04, z, 0.1, 0.08, 0.1);
    P.head.add(packed(hp));
    if (st.hair === 'pony') { P.tail = new THREE.Group(); P.tail.position.set(0, 0.03, -0.2); const tl = new THREE.Group(); sph(tl, hair, 0, -0.06, -0.03, 0.07, 0.11, 0.07); sph(tl, hair, 0, -0.17, -0.04, 0.05, 0.07, 0.05); P.tail.add(packed(tl)); P.head.add(P.tail); }
    // olhos (piscam), sobrancelhas e boca
    P.eyes = new THREE.Group(); P.eyes.position.set(0, 0.025, 0.17);
    const ep = new THREE.Group();
    for (const sx of [-1, 1]) {
      sph(ep, '#ffffff', sx * 0.075, 0, 0, 0.046, 0.056, 0.03);
      sph(ep, '#241812', sx * 0.075, -0.004, 0.02, 0.03, 0.038, 0.02);
      sph(ep, '#ffffff', sx * 0.075 + 0.011, 0.014, 0.036, 0.011);
    }
    P.eyes.add(packed(ep)); P.head.add(P.eyes);
    if (st.glasses) { const gp = new THREE.Group(); for (const sx of [-1, 1]) add(gp, geo.torus(), '#2a2230', sx * 0.075, 0.025, 0.205, 0.062, 0.062, 0.3); box(gp, '#2a2230', 0, 0.03, 0.205, 0.035, 0.012, 0.01); P.head.add(packed(gp)); }
    P.brows = new THREE.Group(); P.brows.position.set(0, 0.1, 0.18);
    const bp = new THREE.Group();
    for (const sx of [-1, 1]) { const b = box(bp, shade(hair, 0.9), sx * 0.075, 0, 0, 0.065, 0.016, 0.014); b.rotation.z = -sx * 0.12; }
    P.brows.add(packed(bp)); P.head.add(P.brows);
    if (!G.smile) G.smile = new THREE.TorusGeometry(1, 0.28, 6, 12, PI);
    P.smile = add(P.head, G.smile, '#7a3328', 0, -0.07, 0.19, 0.04, 0.04, 0.04); P.smile.rotation.z = PI;
    P.mouthO = sph(P.head, '#5a1f1a', 0, -0.085, 0.188, 0.028, 0.034, 0.012); P.mouthO.visible = false;
    P.hold = new THREE.Group(); P.hold.position.set(0, 0.44, 0.32); P.torso.add(P.hold);
    body.scale.setScalar(1.08);
    root.userData = P;
    return root;
  }

  // ---------- clientes ----------
  const DECK = -0.22; // altura da calçada dos clientes
  const CUST = {
    skin: ['#f1c7a1', '#8d5b3a', '#c98e62', '#f3d2b6', '#a8704a', '#e7b892', '#5e3a24'],
    shirt: ['#e24b3b', '#3b7fc4', '#2f9e6e', '#f2a531', '#8e5cc4', '#d9467a', '#2bb3b1', '#f6d05a', '#ffffff', '#4a5568'],
    pants: ['#2f3a56', '#4a3b30', '#3a3f47', '#6b5a8a', '#2a5a5a'],
    hair: ['#2b1a10', '#5a2d1c', '#a0522d', '#d9b45a', '#1f1612', '#c8c8c8', '#7a3b14'],
    styles: ['short', 'long', 'curly', 'bob', 'pony', 'bald', 'spiky', 'short'],
    hats: [null, null, null, 'cap', 'beret', 'beanie'],
  };
  function randomLook(r, world) {
    const pick = (a) => a[Math.floor(r() * a.length)];
    return {
      skin: pick(CUST.skin), shirt: pick(CUST.shirt), pants: pick(CUST.pants), hair: pick(CUST.hair), style: pick(CUST.styles),
      hat: world === 3 ? 'beanie' : pick(CUST.hats), hatCol: pick(CUST.shirt), scarf: world === 3 ? pick(CUST.shirt) : null,
      size: r() < 0.18 ? 0.78 : 0.92 + r() * 0.12,
    };
  }
  function customer(L) {
    const root = new THREE.Group(), body = new THREE.Group();
    root.add(body);
    const P = { body };
    for (const side of [-1, 1]) {
      const leg = new THREE.Group(), lp = new THREE.Group();
      leg.position.set(side * 0.085, 0.2, 0);
      cylB(lp, L.pants, 0, -0.14, 0, 0.056, 0.15);
      sph(lp, '#2a2420', 0, -0.155, 0.025, 0.064, 0.045, 0.09);
      leg.add(packed(lp)); body.add(leg);
      P[side < 0 ? 'legL' : 'legR'] = leg;
    }
    P.torso = new THREE.Group(); body.add(P.torso);
    const tp = new THREE.Group();
    sph(tp, L.shirt, 0, 0.38, 0, 0.2, 0.23, 0.18);
    sph(tp, L.pants, 0, 0.25, 0, 0.19, 0.06, 0.17);
    if (L.scarf) { add(tp, geo.torus(), L.scarf, 0, 0.57, 0, 0.11, 0.11, 0.35).rotation.x = PI / 2; box(tp, L.scarf, 0.06, 0.47, 0.13, 0.06, 0.16, 0.03); }
    else sph(tp, shade(L.shirt, 0.85), 0, 0.57, 0.04, 0.1, 0.04, 0.09);
    P.torso.add(packed(tp));
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(), ap = new THREE.Group();
      arm.position.set(side * 0.19, 0.52, 0);
      add(ap, geo.cyl(10), L.shirt, 0, -0.08, 0, 0.05, 0.16, 0.05);
      sph(ap, L.skin, 0, -0.19, 0, 0.058);
      arm.add(packed(ap)); arm.rotation.z = side * 0.12;
      P.torso.add(arm); P[side < 0 ? 'armL' : 'armR'] = arm;
    }
    P.head = new THREE.Group(); P.head.position.y = 0.78; P.torso.add(P.head);
    const hp = new THREE.Group(), st = L.style;
    sph(hp, L.skin, 0, 0, 0, 0.21, 0.19, 0.19);
    for (const sx of [-1, 1]) sph(hp, L.skin, sx * 0.205, -0.01, 0, 0.038, 0.048, 0.033);
    sph(hp, shade(L.skin, 0.92), 0, -0.025, 0.19, 0.028, 0.025, 0.025);
    for (const sx of [-1, 1]) sph(hp, '#ff8f8f', sx * 0.12, -0.065, 0.155, 0.035, 0.022, 0.02);
    if (st !== 'bald') sph(hp, L.hair, 0, 0.05, -0.035, 0.215, 0.18, 0.18);
    else for (const sx of [-1, 1]) sph(hp, L.hair, sx * 0.17, 0.0, -0.08, 0.06, 0.08, 0.1);
    if (st === 'curly') for (let i = 0; i < 10; i++) { const a = -2.6 + i * 0.58; sph(hp, L.hair, Math.sin(a) * 0.19, 0.1 - Math.abs(Math.cos(a)) * 0.03, -Math.cos(a) * 0.16, 0.075); }
    if (st === 'long') sph(hp, L.hair, 0, -0.13, -0.1, 0.2, 0.22, 0.12);
    if (st === 'bob') sph(hp, L.hair, 0, -0.02, -0.035, 0.23, 0.17, 0.18);
    if (st === 'pony') { sph(hp, L.hair, 0, 0.02, -0.24, 0.07, 0.1, 0.07); sph(hp, L.hair, 0, -0.09, -0.26, 0.05, 0.08, 0.05); }
    if (st === 'spiky') for (let i = -2; i <= 2; i++) { const c = add(hp, geo.cone(6), L.hair, i * 0.06, 0.19, 0.06, 0.045, 0.1, 0.045); c.rotation.x = 0.5; c.rotation.z = -i * 0.25; }
    if (L.hat === 'cap') { add(hp, geo.hemi(), L.hatCol, 0, 0.08, -0.01, 0.215, 0.15, 0.21); box(hp, shade(L.hatCol, 0.85), 0, 0.09, 0.2, 0.2, 0.02, 0.16); }
    if (L.hat === 'beret') { const b = sph(hp, L.hatCol, 0.03, 0.15, -0.01, 0.22, 0.06, 0.2); b.rotation.z = -0.25; }
    if (L.hat === 'beanie') { add(hp, geo.hemi(), L.hatCol, 0, 0.06, -0.01, 0.222, 0.2, 0.21); cylB(hp, shade(L.hatCol, 0.85), 0, 0.03, -0.01, 0.225, 0.06); sph(hp, '#ffffff', 0, 0.28, -0.01, 0.06); }
    for (const sx of [-1, 1]) box(hp, shade(L.hair, 0.9), sx * 0.07, 0.095, 0.175, 0.06, 0.015, 0.014);
    P.head.add(packed(hp));
    P.eyes = new THREE.Group(); P.eyes.position.set(0, 0.025, 0.165);
    const ep = new THREE.Group();
    for (const sx of [-1, 1]) { sph(ep, '#ffffff', sx * 0.07, 0, 0, 0.042, 0.05, 0.028); sph(ep, '#241812', sx * 0.07, -0.004, 0.018, 0.027, 0.034, 0.02); sph(ep, '#ffffff', sx * 0.07 + 0.01, 0.013, 0.033, 0.01); }
    P.eyes.add(packed(ep)); P.head.add(P.eyes);
    if (!G.smile) G.smile = new THREE.TorusGeometry(1, 0.28, 6, 12, PI);
    P.smile = add(P.head, G.smile, '#7a3328', 0, -0.07, 0.18, 0.037, 0.037, 0.04); P.smile.rotation.z = PI;
    P.mouthO = sph(P.head, '#5a1f1a', 0, -0.085, 0.178, 0.026, 0.032, 0.012); P.mouthO.visible = false;
    body.scale.setScalar(L.size);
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

  // ---------- cenário em volta da cozinha, um por mundo ----------
  const GR = -0.62; // chão do lado de fora (base da maquete)
  function rng(seed) { let x = seed % 2147483647 || 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
  const glowMat = (c) => mat(c, { basic: true });
  const P3 = {
    tree(g, x, z, s, leaf) {
      cylB(g, '#7a5233', x, GR, z, 0.11 * s, 0.9 * s);
      sph(g, leaf, x, GR + 1.25 * s, z, 0.55 * s); sph(g, shade(leaf, 1.12), x + 0.28 * s, GR + 1.02 * s, z + 0.15 * s, 0.38 * s); sph(g, shade(leaf, 0.88), x - 0.3 * s, GR + 1.06 * s, z - 0.1 * s, 0.4 * s);
    },
    pine(g, x, z, s, snow) {
      cylB(g, '#6b4a30', x, GR, z, 0.09 * s, 0.4 * s);
      for (let i = 0; i < 3; i++) {
        add(g, geo.cone(8), '#2f6b4a', x, GR + (0.75 + i * 0.42) * s, z, (0.6 - i * 0.15) * s, 0.7 * s, (0.6 - i * 0.15) * s);
        if (snow) add(g, geo.cone(8), '#f4fbff', x, GR + (0.92 + i * 0.42) * s, z, (0.36 - i * 0.09) * s, 0.36 * s, (0.36 - i * 0.09) * s);
      }
    },
    bush(g, x, z, s, c) { sph(g, c, x, GR + 0.2 * s, z, 0.42 * s, 0.32 * s, 0.38 * s); sph(g, shade(c, 1.1), x + 0.25 * s, GR + 0.16 * s, z + 0.1, 0.28 * s); },
    building(g, r, x, z, w, h, d, col, win, lit) {
      boxB(g, col, x, GR, z, w, h, d);
      boxB(g, shade(col, 0.8), x, GR + h, z, w + 0.12, 0.14, d + 0.12);
      for (let y = GR + 0.7; y < GR + h - 0.5; y += 0.85) for (let xx = x - w / 2 + 0.45; xx < x + w / 2 - 0.3; xx += 0.7)
        boxB(g, lit && r() < 0.55 ? glowMat(lit) : win, xx, y, z + d / 2 + 0.005, 0.38, 0.46, 0.02);
    },
    lamp(g, x, z, c) { cylB(g, '#3b4048', x, GR, z, 0.05, 2.3); box(g, '#3b4048', x, GR + 2.28, z + 0.15, 0.06, 0.06, 0.35); sph(g, glowMat(c || '#fff2b0'), x, GR + 2.2, z + 0.3, 0.11); },
    mushroom(g, r, x, z, s, cap) {
      cylB(g, '#f4ead8', x, GR, z, 0.17 * s, 0.85 * s);
      add(g, geo.hemi(), cap, x, GR + 0.8 * s, z, 0.62 * s, 0.45 * s, 0.62 * s);
      for (let i = 0; i < 5; i++) { const a = r() * PI * 2, d = 0.2 + r() * 0.3; sph(g, '#ffffff', x + Math.cos(a) * d * s, GR + (0.8 + 0.42 * Math.sqrt(1 - d * d * 2.2)) * s, z + Math.sin(a) * d * s, 0.07 * s, 0.03 * s, 0.07 * s); }
    },
    crystal(g, x, z, s, c) { for (const [dx, h, tilt] of [[0, 1.3, 0], [0.22, 0.8, 0.35], [-0.2, 0.7, -0.4]]) { const o = add(g, geo.cone(5), mat(c, { emissive: shade(c, 0.45) }), x + dx * s, GR + h * s * 0.5, z, 0.2 * s, h * s, 0.2 * s); o.rotation.z = tilt; } },
    candle(g, x, y, z) { cylB(g, '#f3ead6', x, y, z, 0.05, 0.18); add(g, geo.cone(6), glowMat('#ffb43a'), x, y + 0.25, z, 0.04, 0.12, 0.04).rotation.x = PI; sph(g, glowMat('#ffe08a'), x, y + 0.23, z, 0.035); },
    tomb(g, x, z, ry) { const b = boxB(g, '#7d7a8c', x, GR, z, 0.5, 0.6, 0.14, ry); add(g, geo.cyl(12), '#7d7a8c', x, GR + 0.6, z, 0.25, 0.14, 0.25).rotation.x = PI / 2; return b; },
    deadTree(g, x, z, s) {
      cylB(g, '#3a2c3a', x, GR, z, 0.1 * s, 1.8 * s);
      for (const [h, a, l] of [[1.2, 0.8, 0.7], [1.5, -0.9, 0.6], [0.9, -0.6, 0.5]]) { const b = box(g, '#3a2c3a', x + Math.sin(a) * l * 0.4 * s, GR + h * s, z, 0.06 * s, l * s, 0.06 * s); b.rotation.z = -a; }
    },
    truck(g, x, z, col, ry) {
      const t = new THREE.Group();
      boxB(t, col, 0, 0.25, 0, 2.2, 1.1, 1.15); boxB(t, shade(col, 0.85), 1.35, 0.25, 0, 0.6, 0.8, 1.1);
      boxB(t, '#bfe0f5', 1.62, 0.65, 0, 0.04, 0.3, 0.9);
      boxB(t, '#2b2f36', -0.1, 0.55, 0.585, 1.4, 0.55, 0.02);
      for (let i = 0; i < 6; i++) box(t, i % 2 ? '#ffffff' : '#e84b3b', -0.75 + i * 0.25, 1.32, 0.78, 0.25, 0.04, 0.4).rotation.x = 0.35;
      for (const wx of [-0.7, 1.2]) for (const wz of [-0.55, 0.55]) add(t, geo.cyl(12), '#1d1f22', wx, 0.22, wz, 0.22, 0.14, 0.22).rotation.x = PI / 2;
      t.position.set(x, GR, z); t.rotation.y = ry || 0; g.add(t);
    },
    lights(g, x0, z0, x1, z1, y, cols) {
      for (const [x, z] of [[x0, z0], [x1, z1]]) cylB(g, '#3b4048', x, GR, z, 0.04, y - GR + 0.1);
      const n = Math.max(4, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.45));
      for (let i = 0; i <= n; i++) { const f = i / n; sph(g, glowMat(cols[i % cols.length]), x0 + (x1 - x0) * f, y - Math.sin(f * PI) * 0.45, z0 + (z1 - z0) * f, 0.07); }
    },
    floe(g, x, z, w, d) { boxB(g, '#eef8ff', x, GR - 0.12, z, w, 0.2, d); },
    berg(g, x, z, s) { add(g, geo.cone(6), '#e4f3ff', x, GR + s * 0.9, z, s, s * 1.8, s * 0.8); add(g, geo.cone(5), '#cfe8fa', x + s * 0.7, GR + s * 0.5, z + 0.3, s * 0.6, s, s * 0.5); },
    roofBlock(g, r, x, z, w, d, top, col) {
      boxB(g, col, x, top - 6, z, w, 6, d);
      boxB(g, shade(col, 1.15), x, top, z, w, 0.12, d);
      const kind = r();
      if (kind < 0.35) { cylB(g, '#8a6a4a', x, top, z, 0.45, 0.9); add(g, geo.cone(10), '#6d5038', x, top + 1.1, z, 0.5, 0.4, 0.5); for (const [a, b] of [[-0.3, -0.3], [0.3, 0.3], [0.3, -0.3], [-0.3, 0.3]]) cylB(g, '#4a4f57', x + a, top - 0.0, z + b, 0.03, 0.1); }
      else if (kind < 0.65) { boxB(g, '#a34f3a', x - w * 0.2, top, z, 0.4, 0.8, 0.4); boxB(g, '#4b3a36', x - w * 0.2, top + 0.8, z, 0.48, 0.08, 0.48); }
      else { boxB(g, '#c9ced4', x, top, z, 0.8, 0.45, 0.6); cylB(g, '#4a4f57', x + w * 0.25, top, z, 0.02, 1.2); box(g, '#4a4f57', x + w * 0.25, top + 1.1, z, 0.5, 0.03, 0.03); }
    },
  };
  // Pontos livres em volta da cozinha (fundo e laterais), longe das pistas dos carros.
  let AVOID = [];
  function spots(k, r, n, opt) {
    const lanes = (k.def.cars || []).map((c) => c.row + 0.5), out = [];
    for (let tries = 0; out.length < n && tries < n * 30; tries++) {
      const side = r() < (opt.back == null ? 0.5 : opt.back) ? 'back' : r() < 0.5 ? 'L' : 'R';
      let x, z;
      if (side === 'back') { x = -4 + r() * (k.w + 8); z = -(opt.near || 1.4) - r() * (opt.far || 5); }
      else { const d = 1.3 + r() * (opt.side || 4); x = side === 'L' ? -d : k.w + d; z = -0.5 + r() * (k.h - (opt.tall ? 1.2 : 0)); }
      if (lanes.some((l) => Math.abs(z - l) < 1.1 && side !== 'back')) continue;
      if (AVOID.some((b) => x > b[0] - 0.8 && x < b[2] + 0.8 && z > b[1] - 0.8 && z < b[3] + 0.8)) continue;
      if (out.some((p) => Math.hypot(p[0] - x, p[1] - z) < (opt.gap || 1.2))) continue;
      out.push([x, z, side]);
    }
    return out;
  }
  const SCENES = {
    1: { sky: ['#5bb8f0', '#d4f0fd'], ground: '#7fc463', sun: '#fff3e2', amb: 'leaf', build(g, k, r) {
      add(g, geo.plane(), '#d6d0c4', k.w / 2, GR + 0.01, k.h / 2, k.w + 4, 1, k.h + 4);
      const cols = ['#f2b5a0', '#f6d79a', '#a9d3e8', '#c7e3b0', '#e8b9d8', '#f0c3a8'];
      for (let x = -5, i = 0; x < k.w + 5; i++) { const w = 1.6 + r() * 1.2; P3.building(g, r, x + w / 2, -3.2 - r() * 1.2, w, 2.6 + r() * 3.5, 1.6, cols[i % cols.length], '#dff2ff', null); x += w + 0.15; }
      for (const [x, z] of spots(k, r, 9, { back: 0.25, side: 3.5, tall: true, near: 1.2, far: 0.8 })) (r() < 0.6 ? P3.tree(g, x, z, 0.75 + r() * 0.35, r() < 0.5 ? '#5aa847' : '#78b84c') : P3.bush(g, x, z, 1 + r() * 0.4, '#4f9a45'));
      for (const [x, z] of spots(k, r, 3, { back: 0, side: 1.2, tall: true })) P3.lamp(g, x, z);
    } },
    2: { sky: ['#ff8a5c', '#ffdca6'], ground: '#5a5e66', sun: '#ffc890', amb: null, build(g, k, r) {
      for (let i = -6; i < k.w + 6; i += 2.2) boxB(g, '#e8e4d6', i, GR + 0.005, k.h + 2.2, 0.1, 0.01, 1.6);
      const cols = ['#5a4a6a', '#6a4a4a', '#4a5a6a', '#5f5560'];
      for (let x = -5, i = 0; x < k.w + 5; i++) { const w = 1.8 + r() * 1.4; P3.building(g, r, x + w / 2, -4 - r() * 1.5, w, 3 + r() * 4, 1.6, cols[i % 4], '#3a3540', '#ffd98a'); x += w + 0.2; }
      const tcols = ['#3bb3a0', '#f2a531', '#e24b7a', '#4a7fd4'];
      spots(k, r, 4, { back: 0, side: 3, tall: true, gap: 2.6 }).forEach(([x, z, sd], i) => P3.truck(g, x, z, tcols[i % 4], sd === 'L' ? PI / 2 : -PI / 2));
      P3.lights(g, -2.5, -1.6, k.w + 2.5, -1.6, 2.6, ['#ffd24a', '#ff6a5a', '#5fe0a8', '#6cc4ff']);
    } },
    3: { sky: ['#8fd0f7', '#f0f9ff'], ground: '#3b8cc0', groundShiny: true, sun: '#f0f8ff', amb: 'snow', build(g, k, r) {
      for (const [x, z] of spots(k, r, 12, { back: 0.45, side: 4, gap: 2 })) { const w = 1.4 + r() * 1.6, d = 1.1 + r() * 1.3; P3.floe(g, x, z, w, d); if (r() < 0.7) P3.pine(g, x + (r() - 0.5) * 0.4, z, 0.8 + r() * 0.5, true); }
      for (let x = -5; x < k.w + 5; x += 2 + r() * 2) P3.berg(g, x, -6 - r() * 2, 1 + r() * 1.2);
    } },
    4: { sky: ['#0d0820', '#3b2556'], stars: true, moon: '#f6f0d0', ground: '#2a2038', sun: '#9fb0ff', sunI: 0.45, amb: 'firefly', build(g, k, r) {
      const m = '#43335e';
      boxB(g, m, k.w / 2, GR, -4.5, k.w + 4, 4.5, 2.5);
      for (const x of [-1.5, k.w / 2, k.w + 1.5]) { boxB(g, shade(m, 1.1), x, GR + 4.5, -4.5, 1.6, 1.6, 1.6); add(g, geo.cone(4), '#1c1428', x, GR + 6.9, -4.5, 1.3, 1.6, 1.3).rotation.y = PI / 4; }
      for (let x = -1; x < k.w + 1.5; x += 1.1) for (const y of [1.0, 2.4, 3.6]) if (r() < 0.45) boxB(g, glowMat('#ffcf6a'), x, GR + y, -3.24, 0.4, 0.6, 0.02);
      for (const [x, z] of spots(k, r, 6, { back: 0.3, side: 3, tall: true, gap: 1.6 })) { boxB(g, '#4a3d5c', x, GR, z, 0.5, 0.15, 0.5); cylB(g, '#5a4a70', x, GR + 0.15, z, 0.16, 1.3); boxB(g, '#4a3d5c', x, GR + 1.45, z, 0.45, 0.12, 0.45); P3.candle(g, x, GR + 1.57, z); }
      for (const [x, z] of spots(k, r, 7, { back: 0.2, side: 3.5, gap: 1.2 })) (r() < 0.5 ? P3.tomb(g, x, z, (r() - 0.5) * 0.4) : P3.deadTree(g, x, z, 0.9 + r() * 0.5));
    } },
    5: { deck: '#8a8580', sky: ['#384a8c', '#f5a37c'], ground: '#262b36', groundY: -9, sun: '#ffb98a', amb: null, build(g, k, r) {
      const cols = ['#6b6670', '#7a6a62', '#5d6470', '#736e66'];
      for (const [x, z] of spots(k, r, 10, { back: 0.45, side: 3.5, gap: 2.6, near: 2.2 })) P3.roofBlock(g, r, x, z, 2 + r() * 1.2, 2 + r() * 1.2, GR - r() * 1.4, cols[Math.floor(r() * 4)]);
      for (let x = -8; x < k.w + 8; x += 1.8 + r() * 1.5) P3.building(g, r, x, -9 - r() * 3, 1.6 + r(), 6 + r() * 6, 1.6, '#2e3448', '#262a38', '#ffd98a');
      for (let i = 0; i < 40; i++) sph(g, glowMat(r() < 0.5 ? '#ffd98a' : '#fff2c8'), -10 + r() * (k.w + 20), -8.9, -4 + r() * (k.h + 10), 0.06);
    } },
    6: { sky: ['#6d5bd8', '#ffc6ea'], ground: '#a6dc86', sun: '#ffe6f6', amb: 'sparkle', build(g, k, r) {
      const bands = ['#ff5a5a', '#ffa64a', '#ffe14a', '#5fe08a', '#4ab8ff', '#9b6bff'];
      bands.forEach((c, i) => { const t = add(g, new THREE.TorusGeometry(k.w * 0.42 - i * 0.3, 0.16, 6, 40, PI), mat(c, { emissive: shade(c, 0.35) }), k.w / 2, GR, -4.2, 1, 1, 1); t.userData.noCast = true; });
      for (const x of [-3, k.w + 3]) { cylB(g, '#f3d6f0', x, GR, -5, 0.6, 4); add(g, geo.cone(10), '#d45fa8', x, GR + 4.8, -5, 0.8, 1.6, 0.8); }
      for (const [x, z] of spots(k, r, 10, { back: 0.3, side: 3.5, tall: true, gap: 1.5 })) {
        const q = r();
        if (q < 0.45) P3.mushroom(g, r, x, z, 0.9 + r() * 0.8, r() < 0.5 ? '#e84b6a' : '#9b5de5');
        else if (q < 0.75) P3.crystal(g, x, z, 0.8 + r() * 0.6, ['#7ef3ff', '#ff8ef0', '#b18cff'][Math.floor(r() * 3)]);
        else P3.bush(g, x, z, 1.1, '#78c96a');
      }
    } },
  };
  function skyTex(top, bottom, stars) {
    return canvasTex(4, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bottom);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    });
  }
  function starTex(top, bottom) {
    return canvasTex(512, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bottom);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.7})`; x.fillRect(Math.random() * w, Math.random() * h * 0.75, Math.random() < 0.15 ? 2 : 1, Math.random() < 0.15 ? 2 : 1); }
    });
  }

  const DIRS = { '>': [1, 0], '<': [-1, 0], '^': [0, -1], v: [0, 1] };

  class Renderer3D {
    static supported() {
      try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (e) { return false; }
    }
    constructor(r2d, canvas) {
      Q.low = !!PP.isTV || /[?&]gfx=low/.test(location.search) || !!(PP.app && PP.app.gfx === '3dl');
      Q.shadows = false; // sombras em tempo real custam quase metade do quadro: usamos sombras pintadas e manchas sob os personagens
      this.r2d = r2d; this.cv = canvas;
      this.gl = new THREE.WebGLRenderer({ canvas, antialias: !Q.low, powerPreference: 'high-performance', alpha: false, preserveDrawingBuffer: !!(PP.app && PP.app.test) });
      this.gl.shadowMap.enabled = Q.shadows;
      this.gl.shadowMap.type = THREE.PCFShadowMap;
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 200);
      this.v = new THREE.Vector3();
      this.items = new Map(); this.frame = 0; this.vfx = [];
      this.lost = false;
      // Qualidade automática: começa no nível salvo e cai se os quadros ficarem lentos.
      this.levels = [{ pr: 1.25, sh: false }, { pr: 1, sh: false }, { pr: 0.85, sh: false }, { pr: 0.7, sh: false }, { pr: 0.6, sh: false }];
      let lv = 0; try { lv = +(PP.save.data.settings.gfxLv || 0); } catch (e) { lv = 0; }
      this.level = Q.low ? (PP.isTV ? 3 : 1) : Math.max(0, Math.min(this.levels.length - 1, lv || 0));
      this.ft = [];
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
      const L = this.levels[this.level];
      this.gl.setPixelRatio(Math.min(L.pr, window.devicePixelRatio || 1));
      this.r2d.maxDpr = L.pr >= 1.25 ? 1.25 : 1; this.r2d.resize();
      this.gl.setSize(this.W, this.H, false);
      this.fitKey = null;
    }
    dispose() { this.gl.dispose(); }
    // Mede o tempo entre quadros durante a partida e ajusta resolução e sombras.
    tune() {
      const now = performance.now();
      if (this.lastT) { const d = now - this.lastT; if (d < 1000) this.ft.push(d); }
      this.lastT = now;
      if (this.ft.length < 45) return;
      const m = this.ft.slice().sort((a, b) => a - b)[Math.floor(this.ft.length / 2)];
      this.ft = [];
      let lv = this.level;
      if (m > 21 && lv < this.levels.length - 1) lv = Math.min(this.levels.length - 1, lv + (m > 40 ? 2 : 1));
      // Só desce (subir e descer de novo dá trancos: trocar sombra recompila tudo).
      if (m > 30 && lv === this.levels.length - 1 && !this.hinted && PP.app && PP.app.session) {
        this.hinted = true;
        const st = PP.save.data.settings;
        if (!st.gfx && !Q.low) { st.gfx = '3dl'; PP.save.store(); PP.app.session.banner('Computador lento: na próxima vez abre em 3D leve', '#ffe066'); }
        else PP.app.session.banner('Lento? No menu: Gráficos → simples', '#ffe066');
      }
      if (lv === this.level) return;
      this.level = lv;
      try { PP.save.data.settings.gfxLv = lv; PP.save.store(); } catch (e) { /* sem salvar */ }
      if (this.sun && Q.shadows) this.sun.castShadow = this.levels[lv].sh;
      this.resize();
    }

    // ---------- montagem da cozinha ----------
    build(s) {
      const k = s.kitchen, th = this.theme;
      if (this.world) { this.scene.remove(this.world); if (this.stat) disposeOwn(this.stat); this.stat = null; this.fx = null; }
      this.items.forEach((e) => e.obj.parent && e.obj.parent.remove(e.obj)); this.items.clear();
      const world = (this.world = new THREE.Group());
      this.scene.add(world);
      this.kitchenRef = k; this.sig = null;
      this.dark = !!s.def.dark;
      const sc = SCENES[s.def.world] || SCENES[1], night = this.dark || sc.stars;
      const sky = this.dark && !sc.stars ? ['#07061a', '#22183e'] : sc.sky;
      if (this.scene.background && this.scene.background.dispose) this.scene.background.dispose();
      this.scene.background = night ? starTex(sky[0], sky[1]) : skyTex(sky[0], sky[1]);
      this.fogCol = sky[1];
      // Luz (tinge com a cor do céu de cada mundo).
      const hemi = new THREE.HemisphereLight(shade(sky[0], 1.6), sc.ground, this.dark ? 0.06 : 0.5);
      world.add(hemi);
      const sun = (this.sun = new THREE.DirectionalLight(sc.sun, this.dark ? 0.04 : sc.sunI || 0.62));
      sun.position.set(k.w * 0.5 - 4, 14, k.h * 0.5 + 7); sun.target.position.set(k.w / 2, 0, k.h / 2);
      world.add(sun); world.add(sun.target);
      if (Q.shadows) {
        sun.castShadow = this.levels[this.level].sh;
        const sz = Math.max(k.w, k.h) * 0.75 + 2, c = sun.shadow.camera;
        c.left = -sz; c.right = sz; c.top = sz; c.bottom = -sz; c.near = 1; c.far = 40;
        sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
      }
      const fill = new THREE.DirectionalLight(shade(sky[0], 1.4), this.dark ? 0.02 : 0.22);
      fill.position.set(k.w + 6, 6, -4); world.add(fill);
      this.lamps = [];
      if (this.dark) {
        for (let i = 0; i < 4; i++) { const l = new THREE.PointLight('#ffd9a0', 0, 3.8, 1.3); world.add(l); this.lamps.push(l); }
        for (const t of k.all()) if (t.type === 'pass') { const l = new THREE.PointLight('#ffe7b0', 0.8, 2.6, 1.5); l.position.set(t.x + 0.5, H + 0.6, t.y + 0.5); world.add(l); }
      }
      // Cenário: chão, prédios, árvores... juntado numa malha só por material.
      const env = new THREE.Group(), r = rng(1234 + (s.def.world || 1) * 77 + k.w * 13 + k.h);
      add(env, geo.plane(), sc.groundShiny ? mat(sc.ground, { shiny: 80 }) : sc.ground, k.w / 2, sc.groundY || GR, k.h / 2, 90, 1, 90);
      if (sc.moon) { sph(env, glowMat(sc.moon), k.w * 0.82, 4.5, -9, 1.1); sph(env, mat(sc.moon, { basic: true, opacity: 0.18 }), k.w * 0.82, 4.5, -9.3, 1.7); }
      const lanes = (k.def.cars || []).map((c) => c.row);
      for (const row of lanes) for (const [x0, x1] of [[-14, -0.3], [k.w + 0.3, k.w + 14]]) {
        boxB(env, '#4a4f57', (x0 + x1) / 2, GR, row + 0.5, x1 - x0, -GR, 1);
        for (let x = x0 + 0.5; x < x1; x += 1) boxB(env, '#e8e4d6', x, 0, row + 0.5, 0.4, 0.004, 0.07);
      }
      AVOID = [];
      this.anchors = this.anchorsFor(s, k);
      this.anchors.forEach((A) => A && this.buildTerrace(env, A, sc));
      this.crowd = new Map(); this.others = [];
      LOSEG = true; sc.build(env, k, r); LOSEG = false;
      const envM = merge(env, false);
      envM.traverse((o) => { if (o.isMesh) o.receiveShadow = false; });
      world.add(envM);
      this.env = envM;
      // Partículas do ambiente.
      this.amb = null;
      if (sc.amb) {
        const n = Q.low ? 24 : sc.amb === 'snow' ? 90 : 45, cols = { snow: ['#ffffff'], leaf: ['#f2a531', '#8cc84a', '#e8703a'], firefly: ['#d8ff8a', '#ffe98a'], sparkle: ['#ffffff', '#ffd6f6', '#c8f4ff'] }[sc.amb];
        this.amb = [];
        for (let i = 0; i < n; i++) { const z = -2 + Math.random() * (k.h + 4); this.amb.push({ kind: sc.amb, x: -3 + Math.random() * (k.w + 6), y: Math.random() * 4, z, z0: z, t: 0, ph: Math.random() * 7, size: sc.amb === 'snow' ? 0.07 : sc.amb === 'leaf' ? 0.1 : 0.08, c: parseColor(cols[i % cols.length]) }); }
      }
      this.vfx = []; this.lastDel = null; this.builtAt = this.frame;
      // Grupos que mudam: itens, cozinheiros, fogo etc.
      this.dyn = new THREE.Group(); world.add(this.dyn);
      this.chefs = []; this.fires = new Map(); this.stacks = new Map(); this.warns = new Map(); this.hl = [];
      this.carObjs = new Map();
      this.parts = particleSystem(700); world.add(this.parts);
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
      const floorTop = [];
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
        // Piso: só a face de cima (com sombra pintada nos cantos); lateral só na beira dos vãos.
        const nearVoid = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const n = k.tile(x + dx, y + dy); return n && n.type === 'void'; });
        if (nearVoid) boxB(g, shade(col, 0.8), x + 0.5, -0.3, y + 0.5, 1, 0.296, 1).userData.noCast = true;
        if (t.type === 'floor') floorTop.push([x, y, col]);
        if (lanes.includes(y)) boxB(g, '#e8e4d6', x + 0.35, 0, y + 0.5, 0.4, 0.004, 0.07).userData.noCast = true;
        if (t.type !== 'floor') this.station(t, g);
        else if (t.portal) this.portalFx(t);
      }
      const out = merge(g, Q.shadows);
      out.add(this.floorAO(k, floorTop));
      return out;
    }
    // Sombra de contato "pintada" nos vértices do piso: escurece perto de balcões e paredes (custo zero por quadro).
    floorAO(k, tops) {
      const solid = (x, y) => { if (y < 0 || x < 0 || x >= k.w) return true; if (y >= k.h) return false; const t = k.tiles[y][x]; return t.type !== 'floor' && t.type !== 'void'; };
      const occ = (cx, cy) => {
        let n = 0;
        if (solid(cx - 1, cy - 1)) n += 0.8; if (solid(cx, cy - 1)) n += 1; if (solid(cx - 1, cy)) n += 1.2; if (solid(cx, cy)) n += 1;
        return 1 - Math.min(4, n) * 0.085;
      };
      const pos = new Float32Array(tops.length * 18), col = new Float32Array(tops.length * 18), nor = new Float32Array(tops.length * 18);
      const c = new THREE.Color();
      tops.forEach(([x, y, hex], i) => {
        c.set(hex);
        const v = [[x, y], [x, y + 1], [x + 1, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
        v.forEach(([vx, vz], j) => {
          const o = (i * 6 + j) * 3, f = occ(vx, vz);
          pos[o] = vx; pos[o + 1] = 0; pos[o + 2] = vz;
          nor[o + 1] = 1;
          col[o] = c.r * f; col[o + 1] = c.g * f; col[o + 2] = c.b * f;
        });
      });
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      bg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      bg.computeBoundingSphere();
      const m = new THREE.Mesh(bg, this.floorMat || (this.floorMat = new THREE.MeshLambertMaterial({ vertexColors: true })));
      m.userData.own = true; m.receiveShadow = Q.shadows;
      return m;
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

    // Calçada/píer do lado de fora de cada janela de entrega: fila de clientes e mesinhas.
    anchorsFor(s, k) {
      const groups = s.teams ? s.teams.map((t) => t.orders) : [s.orders];
      return groups.map((ord) => {
        const ps = k.all().filter((t) => t.type === 'pass' && (!s.teams || s.ordersFor(t) === ord));
        if (!ps.length) return null;
        const p = ps[Math.floor(ps.length / 2)];
        const opts = [[p.x, -1, 0], [k.w - 1 - p.x, 1, 0], [p.y, 0, -1], [k.h - 1 - p.y, 0, 1]].sort((a, b) => a[0] - b[0] || (a[2] < 0 ? 1 : -1));
        const [dist, dx, dz] = opts[0], px = -dz, pz = dx;
        const off = dist + 0.5 + 0.3 + 0.6;
        const bx = p.x + 0.5 + dx * off, bz = p.y + 0.5 + dz * off;
        const at = (d, q) => [bx + dx * d + px * q, bz + dz * d + pz * q];
        const A = { dx, dz, px, pz, bx, bz, at, seats: [] };
        A.slot = (i) => at(Math.floor(i / 2) * 0.85, i % 2 ? 0.42 : -0.42);
        return A;
      });
    }
    buildTerrace(env, A, sc) {
      const deck = sc.deck || '#c49a6c', top = DECK, bottom = sc.groundY || GR - 0.25;
      const c0 = A.at(-0.6, -8.5), c1 = A.at(4.6, 8.5);
      const x0 = Math.min(c0[0], c1[0]), x1 = Math.max(c0[0], c1[0]), z0 = Math.min(c0[1], c1[1]), z1 = Math.max(c0[1], c1[1]);
      boxB(env, deck, (x0 + x1) / 2, bottom, (z0 + z1) / 2, x1 - x0, top - bottom, z1 - z0);
      for (let q = -8.25; q < 8.5; q += 0.5) { const [x, z] = A.at(2, q); boxB(env, shade(deck, 0.9), x, top, z, A.dx ? 5.2 : 0.03, 0.004, A.dx ? 0.03 : 5.2); }
      AVOID.push([x0, z0, x1, z1]);
      const cols = ['#e24b3b', '#3b7fc4', '#2f9e6e', '#f2a531'];
      [-4.6, -2.5, 2.5, 4.6].forEach((q, i) => {
        const [tx, tz] = A.at(3.4, q);
        cylB(env, '#5a4636', tx, top, tz, 0.05, 0.5);
        cylB(env, '#f4efe6', tx, top + 0.5, tz, 0.36, 0.04);
        cylB(env, '#5a4636', tx, top + 1.0 - 0.45, tz, 0.025, 0.9);
        add(env, geo.cone(8), cols[i], tx, top + 1.55, tz, 0.75, 0.32, 0.75).rotation.x = PI;
        for (const sd of [-1, 1]) {
          const cx = tx + A.px * sd * 0.62, cz = tz + A.pz * sd * 0.62;
          boxB(env, '#8a5a3a', cx, top + 0.27, cz, 0.32, 0.05, 0.32);
          for (const [lx, lz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) boxB(env, '#5a3b26', cx + lx, top, cz + lz, 0.04, 0.27, 0.04);
          boxB(env, '#8a5a3a', cx + A.px * sd * 0.15, top + 0.32, cz + A.pz * sd * 0.15, A.dx ? 0.32 : 0.05, 0.34, A.dx ? 0.05 : 0.32);
          A.seats.push({ x: cx, z: cz, y: top + 0.3, ang: Math.atan2(-A.px * sd, -A.pz * sd), tx: tx - A.px * sd * 0.18, tz: tz - A.pz * sd * 0.18, by: null });
        }
      });
      A.exit = (side, d) => A.at(d, side * 9.5);
    }
    updateCrowd(s, dt) {
      const A0 = this.anchors;
      if (!A0) return;
      const groups = s.teams ? s.teams.map((t) => t.orders) : s.orders ? [s.orders] : [];
      groups.forEach((ord, gi) => {
        const A = A0[gi];
        if (!A) return;
        ord.list.forEach((o, idx) => {
          let c = this.crowd.get(o);
          if (!c) {
            const side = Math.random() < 0.5 ? -1 : 1, [x, z] = A.exit(side, 1.4);
            const look = randomLook(Math.random, s.def.world);
            c = { A, side, group: gi, order: o, look, x, z, ang: 0, walkT: 0, blink: Math.random() * 3, state: 'wait', t: Math.random() * 9, parts: PP.recipes.list(o.recipe) };
            LOSEG = true; c.obj = customer(look); LOSEG = false; shadowAll(c.obj, false); this.dyn.add(c.obj);
            c.shadow = add(this.dyn, geo.plane(), mat('#000000', { basic: true, map: this.blob, opacity: 0.999 }), x, DECK + 0.01, z, 0.7, 1, 0.7);
            this.crowd.set(o, c);
          }
          [c.tx, c.tz] = A.slot(idx);
        });
      });
      this.crowd.forEach((c, o) => {
        if (groups[c.group] && groups[c.group].list.includes(o)) return;
        this.crowd.delete(o);
        c.state = o.left <= 0 ? 'angry' : 'happy'; c.timer = o.left <= 0 ? 1.1 : 0.9;
        this.others.push(c);
      });
      const all = Array.from(this.crowd.values()).concat(this.others);
      for (const c of all) this.stepCustomer(c, s, dt);
      this.others = this.others.filter((c) => !c.gone);
    }
    stepCustomer(c, s, dt) {
      const P = c.obj.userData, A = c.A, t = (c.t += dt);
      c.timer = (c.timer || 0) - dt;
      if (c.state === 'happy' && c.timer <= 0) {
        const seat = A.seats.filter((q, i) => !q.by && (!Q.low || i < 4))[0];
        if (seat) { seat.by = c; c.seat = seat; c.state = 'toSeat'; [c.tx, c.tz] = [seat.x, seat.z]; }
        else { c.state = 'leave'; [c.tx, c.tz] = A.exit(c.side, 1.4); }
      }
      if (c.state === 'angry' && c.timer <= 0) { c.state = 'leave'; [c.tx, c.tz] = A.exit(c.side, 1.4); }
      if (c.state === 'eat' && c.timer <= 0) {
        if (c.plate) { this.dyn.remove(c.plate); disposeOwn(c.plate); c.plate = null; }
        c.seat.by = null; c.seat = null; c.state = 'leave'; [c.tx, c.tz] = A.exit(c.side, 2.4);
      }
      const still = c.state === 'happy' || c.state === 'angry' || c.state === 'eat';
      const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz), sp = (c.state === 'leave' && c.angry ? 3 : 2.1) * dt;
      const moving = !still && d > 0.03;
      if (moving) { const m = Math.min(1, sp / d); c.x += dx * m; c.z += dz * m; c.walkT += dt * 4.2; c.face = Math.atan2(dx, dz); }
      else if (c.state === 'toSeat') { c.state = 'eat'; c.timer = 8 + Math.random() * 5; c.face = c.seat.ang; c.x = c.seat.x; c.z = c.seat.z; c.plate = packed(plate({ food: { parts: c.parts } }, false)); c.plate.position.set(c.seat.tx, DECK + 0.55, c.seat.tz); this.dyn.add(c.plate); }
      else if (c.state === 'leave') { this.dyn.remove(c.obj); this.dyn.remove(c.shadow); disposeOwn(c.obj); c.gone = true; return; }
      else if (c.state === 'wait') c.face = Math.atan2(-A.dx, -A.dz);
      if (c.state === 'angry') c.angry = true;
      // vira suave
      let da = (c.face || 0) - c.ang;
      while (da > PI) da -= 2 * PI; while (da < -PI) da += 2 * PI;
      c.ang += da * Math.min(1, dt * 10);
      const seated = c.state === 'eat';
      const L = c.look, w = moving ? Math.sin(c.walkT * PI) : 0;
      const frac = c.order && c.state === 'wait' ? c.order.left / c.order.total : 1;
      const jump = c.state === 'happy' ? Math.abs(Math.sin(t * 9)) * 0.22 : c.state === 'angry' ? Math.abs(Math.sin(t * 16)) * 0.05 : 0;
      c.obj.position.set(c.x, (seated ? c.seat.y - 0.2 * L.size : DECK) + jump + (moving ? Math.abs(w) * 0.04 : 0), c.z);
      c.obj.rotation.y = c.ang;
      c.shadow.position.set(c.x, DECK + 0.01, c.z); c.shadow.visible = !seated;
      P.legL.rotation.x = seated ? -1.5 : w * 0.75; P.legR.rotation.x = seated ? -1.5 : frac < 0.3 && !moving ? -Math.abs(Math.sin(t * 9)) * 0.35 : -w * 0.75;
      let aL = -w * 0.7, aR = w * 0.7;
      if (c.state === 'happy') aL = aR = -2.7;
      else if (c.state === 'angry') { aL = -0.4 + Math.sin(t * 16) * 0.5; aR = -0.4 - Math.sin(t * 16) * 0.5; }
      else if (seated) { aL = -0.9; aR = -1.1 - Math.max(0, Math.sin(t * 3)) * 0.9; }
      else if (frac < 0.3) { aL = aR = -0.9; }
      P.armL.rotation.x = aL; P.armR.rotation.x = aR;
      P.armL.rotation.z = frac < 0.3 && !seated && c.state === 'wait' ? 0.9 : -0.12; P.armR.rotation.z = frac < 0.3 && !seated && c.state === 'wait' ? -0.9 : 0.12;
      P.body.position.y = moving ? 0 : Math.sin(t * 2.4) * 0.008;
      c.blink -= dt; if (c.blink < 0) c.blink = 2 + Math.random() * 4;
      P.eyes.scale.y = c.blink < 0.12 || c.state === 'happy' ? 0.2 : 1;
      const mad = c.state === 'angry' || frac < 0.15;
      P.smile.rotation.z = mad ? 0 : PI; P.smile.position.y = mad ? -0.095 : -0.07;
      P.mouthO.visible = c.state === 'happy' || (seated && Math.sin(t * 3) > 0.6);
      P.smile.visible = !P.mouthO.visible;
      P.head.rotation.x = seated ? 0.25 : -0.12;
      P.head.rotation.z = mad ? Math.sin(t * 12) * 0.12 : 0;
      const hy = (seated ? c.seat.y + 0.7 : DECK + 1.1) * 1;
      if (c.state === 'happy' && Math.random() < dt * 14) this.vfx.push({ x: c.x + (Math.random() - 0.5) * 0.3, y: hy, z: c.z, vx: (Math.random() - 0.5) * 0.3, vy: 0.9, vz: 0, g: 0, life: 0.9, max: 0.9, size: 0.07, c: parseColor(Math.random() < 0.5 ? '#ff5c8a' : '#ff9ab8') });
      if (c.state === 'angry' && Math.random() < dt * 14) this.vfx.push({ x: c.x + (Math.random() - 0.5) * 0.2, y: hy + 0.1, z: c.z, vx: (Math.random() - 0.5) * 0.6, vy: 0.8, vz: 0, g: 0, life: 0.6, max: 0.6, size: 0.08, grow: 0.15, c: parseColor('#6a6a6a'), soft: 0.7 });
    }
    // Balão de pensamento com o prato pedido e a paciência em volta.
    bubbles(s) {
      if (!this.crowd) return;
      const r = this.r2d, ctx = r.ctx, T = this.unit || 40;
      this.crowd.forEach((c) => {
        if (c.state !== 'wait' || Math.hypot(c.tx - c.x, c.tz - c.z) > 0.6) return;
        const [x, y] = this.proj(c.x, DECK + 1.45 * c.look.size + 0.2, c.z), R = T * 0.27;
        const frac = Math.max(0, c.order.left / c.order.total);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath(); ctx.arc(x - R * 0.45, y + R * 1.25, R * 0.16, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
        ctx.lineWidth = Math.max(2.5, T * 0.05); ctx.lineCap = 'round';
        ctx.strokeStyle = frac > 0.5 ? '#3dbf8f' : frac > 0.25 ? '#f2a531' : '#e24b3b';
        ctx.beginPath(); ctx.arc(x, y, R, -PI / 2, -PI / 2 + frac * PI * 2); ctx.stroke(); ctx.lineCap = 'butt';
        r.plate({ food: { parts: c.parts } }, x, y + R * 0.05, T * 0.5, false);
      });
    }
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
      for (const A of this.anchors || []) if (A) { const [x, z] = A.at(0.2, 0); pts.push(new THREE.Vector3(x, 0.9, z)); }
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
      this.camBase = cam.position.clone(); this.tgt = tgt;
      const dist = cam.position.distanceTo(tgt);
      this.scene.fog = new THREE.Fog(this.fogCol || '#cfe8ff', dist + 6, dist + 40);
      this.parts.material.uniforms.scale.value = this.H * e[5] * 0.5 * Math.min(2, this.gl.getPixelRatio());
      // Tamanho de um bloco em pixels no centro (para barras e ícones do 2D).
      const a = this.proj(k.w / 2, H, k.h / 2), c = this.proj(k.w / 2 + 1, H, k.h / 2);
      this.unit = Math.hypot(c[0] - a[0], c[1] - a[1]);
    }
    proj(x, y, z) { this.v.set(x, y, z).project(this.camera); return [(this.v.x + 1) / 2 * this.W, (1 - this.v.y) / 2 * this.H]; }

    // ---------- quadro ----------
    draw(s, preview) {
      if (this.lost) return;
      if (!preview && s.state === 'playing' && !s.paused) this.tune(); else this.lastT = 0;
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
      // Abertura: a câmera desce do alto durante a contagem.
      if (this.introS !== s) { this.introS = s; this.cdMax = s.countdown || 0; }
      let fly = 0;
      if (!preview && s.state === 'countdown' && this.cdMax > 0) { const q = Math.max(0, Math.min(1, s.countdown / this.cdMax)); fly = q * q * (3 - 2 * q); }
      cam.position.copy(this.camBase);
      if (fly) cam.position.add(this.v.set(Math.sin(fly * 1.5) * 3, 5 * fly, 3.5 * fly));
      if (s.shake > 0) cam.position.add(this.v.set((Math.random() - 0.5) * 0.25 * s.shake, 0, (Math.random() - 0.5) * 0.15 * s.shake));
      cam.lookAt(this.tgt);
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
          o.scale.setScalar(this.pop(t.item));
        }
      }
      this.warns.forEach((m, t) => { if (!seenWarn.has(t)) { this.dyn.remove(m); m.material.dispose(); this.warns.delete(t); } });
      const now = performance.now() / 1000, dt = Math.min(0.1, Math.max(0, now - (this.now || now)));
      this.now = now;
      this.emitAmbient(s, dt);
      this.drawChefs(s, dt);
      this.drawCars(s);
      const gdt = this.lastS === s ? Math.min(0.1, Math.max(0, s.elapsed - this.lastEl)) : 0;
      this.lastS = s; this.lastEl = s.elapsed;
      this.updateCrowd(s, gdt);
      this.drawHighlights(s);
      this.drawParticles(s, dt);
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
        e = { key, obj: packed(buildItem(it)), born: this.frame - this.builtAt > 2 ? this.now || 0 : -9 };
        shadowAll(e.obj, Q.shadows);
        this.items.set(it, e);
      }
      e.used = this.frame;
      return e.obj;
    }
    // Item novo ou que mudou (picado, pronto...) dá um pulinho de escala.
    pop(it) {
      const e = this.items.get(it), a = e ? (this.now || 0) - e.born : 9;
      return a < 0.3 ? 1 + Math.sin(a / 0.3 * PI) * 0.28 : 1;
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
    drawChefs(s, dt) {
      // Comemoração: quando o time entrega um prato, todo mundo do time pula.
      const del = s.teams ? s.teams.map((t) => t.stats.delivered) : [s.stats.delivered];
      if (this.lastDel && this.lastDel.length === del.length) del.forEach((d, ti) => { if (d > this.lastDel[ti]) this.celebrate(s, ti); });
      this.lastDel = del;
      s.players.forEach((p, i) => {
        let c = this.chefs[i];
        if (!c || c.look !== p.look) {
          if (c) { this.dyn.remove(c.obj); this.dyn.remove(c.shadow); }
          c = this.chefs[i] = { look: p.look, obj: chef(p.look), shadow: add(this.dyn, geo.plane(), mat('#000000', { basic: true, map: this.blob, opacity: 0.999 }), 0, 0.006, 0, 0.8, 1, 0.8), blink: 1 + Math.random() * 3, cel: 0 };
          shadowAll(c.obj, Q.shadows);
          this.dyn.add(c.obj);
        }
        const P = c.obj.userData, t = s.elapsed;
        // posição entre o passo anterior e o atual (movimento suave em qualquer taxa de quadros)
        const al = PP.app && PP.app.alpha != null ? PP.app.alpha : 1;
        const jump = p.ox == null || Math.abs(p.x - p.ox) + Math.abs(p.y - p.oy) > 0.6;
        const px = jump ? p.x : p.ox + (p.x - p.ox) * al, py = jump ? p.y : p.oy + (p.y - p.oy) * al;
        c.obj.position.set(px, 0, py);
        c.shadow.position.set(px, 0.006, py);
        const ang = Math.atan2(p.fx, p.fy);
        let d = ang - (c.ang == null ? ang : c.ang);
        while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI;
        c.ang = (c.ang == null ? ang : c.ang) + d * 0.45;
        c.obj.rotation.y = c.ang + (p.stun > 0 ? t * 18 : 0);
        const w = p.moving ? Math.sin(p.walkT * PI) : 0, stride = Math.abs(w);
        c.cel = Math.max(0, c.cel - dt);
        const cel = c.cel > 0 ? Math.sin((1 - c.cel / 0.7) * PI) : 0;
        // corpo: quica ao andar, respira parado, pula ao comemorar
        P.body.position.y = (p.moving ? stride * 0.045 : 0) + cel * 0.28;
        const sq = p.moving ? 1 + (stride - 0.5) * 0.06 : 1 + Math.sin(t * 2.6 + i) * 0.015;
        P.body.scale.set(1.08 * (2 - sq), 1.08 * sq, 1.08 * (2 - sq));
        P.torso.rotation.x = p.dashT > 0 ? 0.35 : p.moving ? 0.07 : 0;
        P.legL.rotation.x = w * 0.75; P.legR.rotation.x = -w * 0.75;
        let aL = -w * 0.7, aR = w * 0.7, zL = -0.12, zR = 0.12;
        P.knife.visible = p.working === 'chop';
        if (p.working === 'chop') { aR = -1.25 + Math.sin(t * 28) * 0.45; aL = -1.0; zL = -0.35; }
        else if (p.working === 'wash') { const o = Math.sin(t * 14) * 0.18; aL = -1.15 + o; aR = -1.15 - o; zL = -0.3; zR = 0.3; }
        else if (p.held) { aL = aR = -1.2; zL = -0.38; zR = 0.38; }
        else if (p.dashT > 0) { aL = aR = 0.9; }
        if (cel > 0 && !p.held) { aL = aR = -2.7; zL = -0.3; zR = 0.3; }
        P.armL.rotation.set(aL, 0, zL); P.armR.rotation.set(aR, 0, zR);
        // rosto: pisca, se espanta, sorri trabalhando
        c.blink -= dt;
        if (c.blink < 0) c.blink = 2 + Math.random() * 3.5;
        P.eyes.scale.y = c.blink < 0.12 || p.stun > 0 ? 0.15 : 1;
        const wow = p.stun > 0 || cel > 0 || p.dashT > 0;
        P.mouthO.visible = wow; P.smile.visible = !wow;
        P.brows.position.y = 0.1 + (wow ? 0.035 : p.working ? -0.01 : 0);
        P.head.rotation.x = p.working ? 0.2 : -0.18;
        P.head.rotation.z = p.stun > 0 ? Math.sin(t * 20) * 0.3 : p.moving ? w * 0.05 : Math.sin(t * 1.3 + i) * 0.04;
        if (P.tail) P.tail.rotation.x = 0.25 + w * 0.35 + (p.dashT > 0 ? 0.6 : 0);
        if (p.held) {
          const o = this.item(p.held);
          if (o.parent !== P.hold) P.hold.add(o);
          o.position.set(0, p.held.kind === 'extinguisher' ? -0.2 : 0, 0);
          o.rotation.set(0, p.held.kind === 'container' && p.held.ctype === 'pan' ? -PI / 2 : 0, 0);
          o.scale.setScalar(0.9 * this.pop(p.held));
        }
        // poeira do dash e dos passos
        if (p.dashT > 0 && Math.random() < 0.6) this.puff(p.x - p.fx * 0.2, 0.05, p.y - p.fy * 0.2, '#d8cdbd', 0.09);
        else if (!Q.low && p.moving && stride > 0.97 && Math.random() < 0.35) this.puff(p.x, 0.03, p.y, '#e2d8c8', 0.05);
        if (this.lamps[i]) { this.lamps[i].intensity = 1.5 * (1 + Math.sin(t * 7) * 0.03); this.lamps[i].position.set(px, 1.4, py); }
      });
      for (let i = s.players.length; i < this.chefs.length; i++) if (this.chefs[i]) { this.dyn.remove(this.chefs[i].obj); this.dyn.remove(this.chefs[i].shadow); this.chefs[i] = null; }
    }
    celebrate(s, team) {
      s.players.forEach((p, i) => { if (!s.teams || p.team === team) { const c = this.chefs[i]; if (c) c.cel = 0.7; } });
      const cols = ['#ffd24a', '#ffe98a', '#ff9f3a', '#ffffff', '#5fe0a8'];
      for (const t of s.kitchen.all()) if (t.type === 'pass') {
        if (s.teams && s.ordersFor && s.teams[team] && s.ordersFor(t) !== s.teams[team].orders) continue;
        for (let n = 0; n < (Q.low ? 10 : 22); n++) {
          const a = Math.random() * PI * 2, sp = 0.8 + Math.random() * 1.6;
          this.vfx.push({ x: t.x + 0.5, y: H + 0.2, z: t.y + 0.5, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 2, vz: Math.sin(a) * sp, g: 7, life: 1.1, max: 1.1, size: 0.07 + Math.random() * 0.05, c: parseColor(cols[n % cols.length]) });
        }
      }
    }
    puff(x, y, z, col, size) {
      if (this.vfx.length > 300) return;
      const a = Math.random() * PI * 2;
      this.vfx.push({ x, y, z, vx: Math.cos(a) * 0.4, vy: 0.5, vz: Math.sin(a) * 0.4, g: 0, life: 0.45, max: 0.45, size, grow: 0.25, c: parseColor(col), soft: 0.6 });
    }
    // Brilhos em volta do que ficou pronto e partículas do ambiente (neve, vagalumes, folhas...).
    emitAmbient(s, dt) {
      const k = s.kitchen, I = PP.items;
      if (Math.random() < (Q.low ? 0.15 : 0.4)) for (const t of k.stations()) {
        const it = t.item;
        if (it && it.kind === 'container' && I.state(it) === 'ready' && Math.random() < 0.25)
          this.vfx.push({ x: t.x + 0.2 + Math.random() * 0.6, y: H + 0.25, z: t.y + 0.3 + Math.random() * 0.4, vx: 0, vy: 0.5, vz: 0, g: 0, life: 0.7, max: 0.7, size: 0.06, c: parseColor('#fff4a8'), twinkle: 1 });
      }
      const A = this.amb;
      if (!A) return;
      for (const a of A) {
        a.t += dt;
        if (a.kind === 'snow') { a.y -= dt * 0.45; a.x += Math.sin(a.t * 1.3 + a.ph) * dt * 0.2; if (a.y < -0.5) { a.y = 4; } }
        else if (a.kind === 'leaf') { a.y -= dt * 0.3; a.x += Math.sin(a.t * 0.9 + a.ph) * dt * 0.5; a.z += dt * 0.12; if (a.y < -0.5) { a.y = 4; a.z = a.z0; } }
        else { a.x += Math.sin(a.t * 0.7 + a.ph) * dt * 0.25; a.y += Math.cos(a.t * 0.9 + a.ph) * dt * 0.12; a.z += Math.sin(a.t * 0.5 + a.ph * 2) * dt * 0.2; }
      }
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
        const al = PP.app && PP.app.alpha != null ? PP.app.alpha : 1;
        o.position.set(c.ox == null ? c.x : c.ox + (c.x - c.ox) * al, 0, c.y); o.rotation.y = c.dir > 0 ? 0 : PI;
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
    drawParticles(s, dt) {
      const g = this.parts.geometry, P = g.attributes.position.array, Cl = g.attributes.color.array, S = g.attributes.size.array, MAX = 700;
      let n = 0;
      const put = (x, y, z, c, a, size) => { if (n >= MAX) return; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; Cl[n * 4] = c[0]; Cl[n * 4 + 1] = c[1]; Cl[n * 4 + 2] = c[2]; Cl[n * 4 + 3] = a; S[n] = size; n++; };
      for (const f of s.fx) {
        if (f._z === undefined) { f._z = f.y; f._rise = f.g || (f.vy < 0 && Math.abs(f.vx) <= Math.abs(f.vy)); }
        const a = Math.max(0, f.life / f.max), c = parseColor(f.color);
        let y, z;
        if (f._rise) { z = f._z; y = H + 0.15 + (f._z - f.y); } else { z = f.y + 0.2; y = H * 0.85; }
        put(f.x, Math.max(0.03, y), z, c, c[3] * (f.kind === 'smoke' ? a * 0.8 : Math.min(1, a * 1.5)), f.size * 2);
      }
      for (let i = this.vfx.length - 1; i >= 0; i--) {
        const f = this.vfx[i];
        f.life -= dt;
        if (f.life <= 0) { this.vfx.splice(i, 1); continue; }
        f.vy -= (f.g || 0) * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        if (f.y < 0.02) { f.y = 0.02; f.vy *= -0.3; f.vx *= 0.6; f.vz *= 0.6; }
        if (f.grow) f.size += f.grow * dt;
        const a = f.life / f.max;
        put(f.x, f.y, f.z, f.c, (f.soft || 1) * Math.min(1, a * 2) * (f.twinkle ? 0.6 + 0.4 * Math.sin(f.life * 30) : 1), f.size * 2);
      }
      if (this.amb) for (const a of this.amb) {
        const al = a.kind === 'firefly' || a.kind === 'sparkle' ? 0.35 + 0.65 * Math.max(0, Math.sin(a.t * 2.2 + a.ph)) : 0.85;
        put(a.x, a.y, a.z, a.c, al, a.size);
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
      this.bubbles(s);
      if (s.players.length > 1) {
        ctx.font = `800 ${Math.round(T * 0.2)}px "Baloo 2", "Trebuchet MS", system-ui, sans-serif`; ctx.textAlign = 'center';
        for (const p of s.players) {
          const [x, y] = this.proj(p.x, 1.62 + ((this.chefs[p.index] && this.chefs[p.index].obj.userData.body.position.y) || 0), p.y);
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
