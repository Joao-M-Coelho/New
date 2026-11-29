// UIManager: menu, pausa e resultado (DOM sobre o canvas).
(function () {
  const PP = (window.PP = window.PP || {});
  const $ = (id) => document.getElementById(id);
  const CONTROLS = {
    solo: [['Mover', 'WASD ou setas'], ['Pegar / soltar / entregar', 'Espaço'], ['Cortar e lavar (segurar)', 'E'], ['Correr', 'Shift'], ['Pausa', 'Esc']],
    p1: [['Mover', 'WASD'], ['Pegar / soltar', 'Espaço'], ['Cortar / lavar', 'E'], ['Correr', 'Shift esq.']],
    p2: [['Mover', 'Setas'], ['Pegar / soltar', 'K'], ['Cortar / lavar', 'L'], ['Correr', 'J']],
    pad: [['Mover', 'Analógico ou direcional'], ['Pegar / soltar', 'A'], ['Cortar / lavar', 'X'], ['Correr', 'B'], ['Pausa', 'Start']],
  };
  const table = (rows) => '<table>' + rows.map(([a, b]) => `<tr><td>${a}</td><td><kbd>${b}</kbd></td></tr>`).join('') + '</table>';

  const UI = (PP.UI = {
    init(app) {
      this.app = app;
      this.players = 1;
      document.querySelectorAll('[data-players]').forEach((b) => b.addEventListener('click', () => this.setPlayers(+b.dataset.players)));
      $('btn-start').addEventListener('click', () => this.start());
      $('btn-resume').addEventListener('click', () => app.setPaused(false));
      $('btn-restart').addEventListener('click', () => this.start());
      $('btn-quit').addEventListener('click', () => this.menu());
      $('btn-again').addEventListener('click', () => this.start());
      $('btn-menu').addEventListener('click', () => this.menu());
      $('btn-next').addEventListener('click', () => { this.app.levelIndex++; this.start(); });
      $('btn-sound').addEventListener('click', () => {
        const on = !app.audio.enabled; app.audio.enabled = on;
        PP.save.data.settings.sound = on; PP.save.store();
        $('btn-sound').textContent = on ? 'Som: ligado' : 'Som: desligado';
      });
      app.audio.enabled = PP.save.data.settings.sound !== false;
      $('btn-sound').textContent = app.audio.enabled ? 'Som: ligado' : 'Som: desligado';
      window.addEventListener('keydown', (e) => {
        if (!$('results').hidden && this.resultsReady && e.code === 'KeyR') this.start();
      });
      this.setPlayers(1);
      this.menu();
    },
    show(id) { ['menu', 'pause', 'results'].forEach((s) => ($(s).hidden = s !== id)); },
    setPlayers(n) {
      this.players = n;
      document.querySelectorAll('[data-players]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.players === n)));
      const pads = this.app.input.padsConnected();
      let html = '';
      if (n === 1) html = `<div><h4>Teclado</h4>${table(CONTROLS.solo)}</div><div><h4>Gamepad</h4>${table(CONTROLS.pad)}</div>`;
      else {
        html = `<div><h4>P1 · teclado</h4>${table(CONTROLS.p1)}</div><div><h4>P2 · teclado</h4>${table(CONTROLS.p2)}</div>`;
        html += `<div><h4>Gamepads</h4>${table(CONTROLS.pad)}<p class="note">O gamepad 1 controla o P1, o 2 o P2, e assim por diante.${n > 2 ? ` P3 e P4 precisam de gamepad.` : ''}</p></div>`;
      }
      $('controls').innerHTML = html;
      const need = Math.max(0, n - 2);
      $('pad-warning').hidden = !(need > 0 && pads < n);
      $('pad-warning').textContent = `Conecte ${n} gamepads para ${n} jogadores (conectados agora: ${pads}). Aperte um botão no gamepad para ele aparecer.`;
      this.updateRecord();
    },
    // Fase N libera quando a anterior tem pelo menos 1 estrela (com qualquer nº de jogadores).
    unlocked(i) {
      if (i === 0) return true;
      const prev = PP.save.data.levels[PP.data.levels[i - 1].id] || {};
      return Object.values(prev).some((r) => r.stars >= 1);
    },
    bestStars(i) { const lv = PP.save.data.levels[PP.data.levels[i].id] || {}; return Math.max(0, ...Object.values(lv).map((r) => r.stars)); },
    renderLevels() {
      const list = $('level-list');
      list.innerHTML = '';
      PP.data.levels.forEach((lv, i) => {
        const b = document.createElement('button');
        const open = this.unlocked(i), st = this.bestStars(i);
        b.id = 'lvl-' + lv.id;
        b.disabled = !open;
        b.setAttribute('aria-pressed', String(i === this.app.levelIndex));
        b.innerHTML = `<span>${lv.id}</span><small>${open ? '★'.repeat(st) + '☆'.repeat(3 - st) : 'Bloqueada'}</small>`;
        b.title = open ? lv.name : 'Ganhe 1 estrela na fase anterior';
        b.addEventListener('click', () => { this.app.levelIndex = i; this.renderLevels(); this.updateRecord(); this.app.toMenu(); });
        list.appendChild(b);
      });
      const def = PP.data.levels[this.app.levelIndex];
      $('level-tag').textContent = 'FASE ' + def.id;
      $('level-name').textContent = def.name;
      $('level-intro').textContent = def.intro;
      $('level-new').hidden = !def.newMechanic;
      $('level-new').textContent = def.newMechanic ? 'NOVO: ' + def.newMechanic.toUpperCase() : '';
    },
    updateRecord() {
      this.renderLevels();
      const def = PP.data.levels[this.app.levelIndex];
      const rec = PP.save.record(def.id, this.players);
      const th = def.stars[this.players];
      $('level-record').textContent = rec.best ? `Recorde: ${rec.best} pts · ${'★'.repeat(rec.stars)}${'☆'.repeat(3 - rec.stars)}` : 'Sem recorde ainda';
      $('level-goals').textContent = `Metas (${this.players} ${this.players > 1 ? 'jogadores' : 'jogador'}): ★ ${th[0]}  ·  ★★ ${th[1]}  ·  ★★★ ${th[2]}`;
    },
    menu() {
      this.app.toMenu();
      this.show('menu');
      this.setPlayers(this.players);
      $('btn-start').focus();
    },
    start() {
      this.show(null);
      document.activeElement && document.activeElement.blur();
      this.app.start(this.app.levelIndex, this.players);
    },
    showPause(on) { this.show(on ? 'pause' : null); if (on) $('btn-resume').focus(); },
    showResults(r) {
      setTimeout(() => {
        const save = PP.save.submit(r.level.id, r.players, r.score, r.stars);
        $('res-level').textContent = `${r.level.id} · ${r.level.name}`;
        $('res-score').textContent = r.score;
        $('res-delivered').textContent = r.stats.delivered;
        $('res-failed').textContent = r.stats.failed;
        $('res-tips').textContent = r.stats.tips;
        $('res-combo').textContent = 'x' + r.stats.maxCombo;
        $('res-burnt').textContent = r.stats.burnt;
        $('res-fires').textContent = r.stats.fires || 0;
        const idx = PP.data.levels.indexOf(r.level);
        const hasNext = idx >= 0 && idx + 1 < PP.data.levels.length && this.unlocked(idx + 1);
        $('btn-next').hidden = !hasNext;
        if (hasNext && r.stars >= 1 && idx + 1 === PP.data.levels.length - 1 && !this.bestStars(idx + 1)) this.app.audio.play('star');
        $('res-record').textContent = save.isRecord ? 'Novo recorde!' : `Recorde: ${Math.max(save.previous, r.score)} pts`;
        $('res-record').classList.toggle('new', save.isRecord);
        $('res-title').textContent = r.stars === 3 ? 'Serviço impecável!' : r.stars > 0 ? 'Turno concluído!' : 'Cozinha em apuros';
        const stars = document.querySelectorAll('#res-stars .star');
        stars.forEach((el, i) => {
          el.classList.remove('on');
          el.querySelector('small').textContent = r.thresholds[i];
          if (i < r.stars) setTimeout(() => { el.classList.add('on'); this.app.audio.play('star'); }, 350 + i * 380);
        });
        this.resultsReady = false;
        $('btn-again').disabled = $('btn-menu').disabled = $('btn-next').disabled = true;
        this.show('results');
        // Evita que um aperto atrasado de Espaço pule a tela de resultado.
        setTimeout(() => { this.resultsReady = true; $('btn-again').disabled = $('btn-menu').disabled = $('btn-next').disabled = false; ($('btn-next').hidden ? $('btn-again') : $('btn-next')).focus(); }, this.app.test ? 0 : 900);
      }, this.app.test ? 0 : 1400);
    },
  });
})();
