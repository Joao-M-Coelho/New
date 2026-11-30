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
  app.renderer = new PP.Renderer(document.getElementById('game'));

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
      s.update(dt);
    } else if (s) s.updateFx(dt);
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
      // Com menu, pausa ou resultado na frente, a cozinha quase não muda: desenha ~2x por segundo.
      const s = app.session, idle = !s || app.preview || s.paused || s.state === 'ended';
      if (!idle || now - lastDraw > 500) { app.render(); lastDraw = now; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } else app.render();
})();
