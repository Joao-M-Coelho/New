// Inicialização e laço principal (passo fixo de 1/60 s).
(function () {
  const PP = window.PP;
  const params = new URLSearchParams(location.search);
  PP.isTV = /SMART-TV|SmartTV|Tizen|Web0S|WebOS|NetCast|BRAVIA|HbbTV|AFT|CrKey|GoogleTV|Android TV|MIBOX|MiTV|Mi Box|TV Box|\bTV\b/i.test(navigator.userAgent);
  const app = (PP.app = {
    test: params.has('test'), showFps: params.has('fps'),
    input: new PP.Input(),
    audio: new PP.Audio(),
    levelIndex: 0,
    mode: 'campaign', arenaIndex: 0,
    session: null,
    preview: true,
  });
  PP.save.load();
  const cv3 = document.getElementById('game3d');
  app.r2d = app.renderer = new PP.Renderer(document.getElementById('game'));
  app.has3d = !!(PP.Renderer3D && PP.Renderer3D.supported());
  // Gráficos: '3d' (three.js) ou '2d' (simples). Sem WebGL, fica no 2D.
  app.setGfx = (g) => {
    app.gfx = g;
    let r = app.r2d;
    // 3D normal e 3D leve usam materiais diferentes: a troca entre eles recarrega a página.
    if (app.r3d && (g === '3d' || g === '3dl') && g !== app.r3dMode) { PP.save.data.settings.gfx = g; PP.save.store(); location.reload(); return; }
    if ((g === '3d' || g === '3dl') && app.has3d) {
      try {
        if (!app.r3d) { app.r3dMode = g; app.r3d = new PP.Renderer3D(app.r2d, cv3); app.r3d.onLost = () => { app.has3d = false; app.setGfx('2d'); }; }
        r = app.r3d;
      } catch (e) { console.warn('3D indisponível', e); app.has3d = false; }
    }
    if (r === app.r2d && app.r2d.maxDpr) { app.r2d.maxDpr = 0; app.r2d.resize(); }
    cv3.style.display = r === app.r2d ? 'none' : 'block';
    app.renderer = r;
    if (app.session) app.render();
  };
  const forced = params.get('gfx');
  app.setGfx(forced ? (forced === '2d' ? '2d' : forced === 'low' ? '3dl' : '3d') : app.test ? '2d' : PP.save.data.settings.gfx || '3d');

  app.makeSession = (levelIndex, players, seed) => new PP.Session({
    def: app.mode === 'versus' ? PP.data.arenas[app.arenaIndex] : PP.data.levels[levelIndex], players, looks: app.looks, input: app.input, audio: app.audio,
    seed: seed != null ? seed : (Date.now() & 0xffffff),
    onEnd: (r) => { app.input.capture = false; PP.UI.showResults(r); },
  });
  app.start = (levelIndex, players, seed) => {
    app.audio.unlock();
    app.session = app.makeSession(levelIndex, players, seed);
    app.preview = false;
    app.input.capture = true;
  };
  app.toMenu = () => {
    app.session = app.makeSession(app.levelIndex, 2, 1);
    app.preview = true;
    app.input.capture = false;
  };
  app.setPaused = (on) => {
    const s = app.session;
    if (!s || app.preview || s.state === 'ended') return;
    s.paused = on; app.input.capture = !on;
    PP.UI.showPause(on);
  };
  app.step = (dt) => {
    app.input.beginFrame();
    const s = app.session;
    if (s && !app.preview) {
      if (app.input.pausePressed() && s.state !== 'ended') app.setPaused(!s.paused);
      for (const p of s.players) { p.ox = p.x; p.oy = p.y; }
      for (const c of s.cars || []) c.ox = c.x;
      s.update(dt);
    } else if (s) s.updateFx(dt);
    PP.UI.pollPads();
    app.input.endFrame();
  };
  // Música: toca durante a partida, para na pausa e no fim.
  setInterval(() => {
    const s = app.session;
    if (s && !app.preview && !s.paused && s.state !== 'ended') app.audio.music(s.def.world, s.state === 'playing' && s.timeLeft < 30);
    else app.audio.stopMusic();
  }, 250);
  app.render = () => { if (app.session) app.renderer.draw(app.session, app.preview); };
  // Usado pelos testes automatizados: avança o jogo em passos fixos.
  app.advance = (sec) => { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) app.step(1 / 60); app.render(); };

  document.addEventListener('visibilitychange', () => { if (document.hidden) app.setPaused(true); });
  window.addEventListener('blur', () => { if (!app.test) app.setPaused(true); });

  PP.UI.init(app);
  if (!app.test) {
    const STEP = 1 / 60;
    let last = performance.now(), acc = 0;
    let lastDraw = 0;
    const loop = (now) => {
      acc += Math.min(0.1, (now - last) / 1000); last = now;
      let n = 0;
      const maxSteps = PP.isTV ? 3 : 6;
      while (acc >= STEP && n < maxSteps) { app.step(STEP); acc -= STEP; n++; }
      if (acc > STEP * 3) acc = 0; // TV atrasada: não tenta recuperar tudo (evita trancos em cadeia)
      app.alpha = acc / STEP; // quanto do próximo passo já passou: o desenho interpola as posições
      // Com menu, pausa ou resultado na frente, a cozinha quase não muda: desenha ~2x por segundo.
      const s = app.session, idle = !s || app.preview || s.paused || s.state === 'ended';
      if (!idle || now - lastDraw > 500) { app.render(); lastDraw = now; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } else app.render();
})();
