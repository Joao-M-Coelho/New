// AudioManager: efeitos sintetizados com WebAudio (sem arquivos externos).
(function () {
  const PP = (window.PP = window.PP || {});
  class Audio {
    constructor() { this.ctx = null; this.enabled = true; this.last = {}; }
    unlock() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.45;
          this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) { this.ctx = null; }
    }
    tone(f, d, type = 'sine', v = 0.2, f2 = null, delay = 0) {
      const c = this.ctx, t = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + 0.02);
    }
    noise(d, v = 0.2, freq = 1200, delay = 0, q = 1) {
      const c = this.ctx, t = c.currentTime + delay;
      const len = Math.max(1, Math.floor(c.sampleRate * d));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource(); src.buffer = buf;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = v;
      src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
    }
    // Música sintetizada: baixo + arpejo por mundo; acelera nos últimos 30 s.
    music(world, fast) {
      if (!this.ctx || !this.enabled) return this.stopMusic();
      const SONGS = {
        1: { bpm: 112, root: 48, scale: [0, 4, 7, 9, 12, 9, 7, 4], wave: 'triangle' },
        2: { bpm: 120, root: 50, scale: [0, 3, 5, 7, 10, 7, 5, 3], wave: 'square' },
        3: { bpm: 100, root: 52, scale: [0, 7, 12, 14, 16, 14, 12, 7], wave: 'sine' },
        4: { bpm: 96, root: 45, scale: [0, 3, 6, 10, 12, 10, 6, 3], wave: 'triangle' },
        5: { bpm: 126, root: 47, scale: [0, 4, 7, 11, 12, 11, 7, 4], wave: 'square' },
        6: { bpm: 108, root: 53, scale: [0, 2, 4, 7, 9, 12, 9, 7], wave: 'sine' },
      };
      const song = SONGS[world] || SONGS[1], key = world + (fast ? 'f' : '');
      if (this.songKey === key) return;
      this.stopMusic(); this.songKey = key;
      const step = 60 / (song.bpm * (fast ? 1.25 : 1)) / 2;
      let i = 0, next = this.ctx.currentTime + 0.05;
      const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
      const note = (f, t, d, type, v) => { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + d + 0.02); };
      this.musicTimer = setInterval(() => {
        if (!this.ctx) return;
        while (next < this.ctx.currentTime + 0.2) {
          const deg = song.scale[i % song.scale.length];
          note(midi(song.root + 24 + deg), next, step * 0.9, song.wave, 0.025);
          if (i % 4 === 0) note(midi(song.root + (i % 16 < 8 ? 0 : 5)), next, step * 1.8, 'sine', 0.06);
          next += step; i++;
        }
      }, 60);
    }
    stopMusic() { if (this.musicTimer) clearInterval(this.musicTimer); this.musicTimer = null; this.songKey = null; }
    play(name) {
      if (!this.ctx || !this.enabled) return;
      const now = performance.now();
      if (this.last[name] && now - this.last[name] < 45) return;
      this.last[name] = now;
      switch (name) {
        case 'pick': this.tone(520, 0.08, 'triangle', 0.18, 760); break;
        case 'drop': this.tone(420, 0.09, 'triangle', 0.16, 260); break;
        case 'chop': this.noise(0.05, 0.35, 2600, 0, 3); this.tone(180, 0.04, 'square', 0.05); break;
        case 'chopDone': this.tone(660, 0.07, 'triangle', 0.15); this.tone(990, 0.1, 'triangle', 0.15, null, 0.07); break;
        case 'plop': this.tone(300, 0.12, 'sine', 0.25, 120); this.noise(0.08, 0.12, 600); break;
        case 'ready': this.tone(880, 0.15, 'sine', 0.2); this.tone(1320, 0.25, 'sine', 0.18, null, 0.12); break;
        case 'warn': this.tone(740, 0.08, 'square', 0.08); break;
        case 'burn': this.noise(0.6, 0.25, 500, 0, 0.7); this.tone(160, 0.5, 'sawtooth', 0.08, 70); break;
        case 'pour': this.noise(0.25, 0.18, 900, 0, 0.8); this.tone(500, 0.2, 'sine', 0.08, 300); break;
        case 'deliver': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.17, null, i * 0.07)); break;
        case 'combo': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.12, 'square', 0.06, null, 0.3 + i * 0.06)); break;
        case 'fail': this.tone(330, 0.25, 'sawtooth', 0.12, 160); this.tone(247, 0.35, 'sawtooth', 0.1, 110, 0.18); break;
        case 'deny': this.tone(200, 0.12, 'square', 0.08, 150); break;
        case 'order': this.tone(988, 0.08, 'sine', 0.12); this.tone(1319, 0.12, 'sine', 0.12, null, 0.08); break;
        case 'wash': this.noise(0.12, 0.14, 1800, 0, 0.6); break;
        case 'washDone': this.tone(1200, 0.08, 'sine', 0.12); this.tone(1600, 0.1, 'sine', 0.1, null, 0.06); break;
        case 'trash': this.noise(0.18, 0.25, 400, 0, 0.8); this.tone(220, 0.15, 'triangle', 0.1, 90); break;
        case 'bump': this.tone(150, 0.07, 'sine', 0.22, 90); break;
        case 'dash': this.noise(0.12, 0.12, 3000, 0, 0.5); break;
        case 'return': this.tone(400, 0.06, 'triangle', 0.1); this.tone(450, 0.06, 'triangle', 0.1, null, 0.06); break;
        case 'tick': this.tone(1000, 0.04, 'square', 0.06); break;
        case 'go': this.tone(523, 0.12, 'square', 0.1); this.tone(1047, 0.3, 'square', 0.1, null, 0.12); break;
        case 'count': this.tone(523, 0.1, 'square', 0.08); break;
        case 'end': [784, 659, 523, 392].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.15, null, i * 0.12)); this.noise(0.5, 0.2, 1500, 0.5); break;
        case 'fire': this.noise(0.8, 0.3, 300, 0, 0.6); this.tone(110, 0.6, 'sawtooth', 0.08, 60); break;
        case 'alarm': this.tone(880, 0.12, 'square', 0.07); this.tone(660, 0.12, 'square', 0.07, null, 0.14); break;
        case 'spray': this.noise(0.14, 0.12, 5000, 0, 0.4); break;
        case 'putOut': this.noise(0.4, 0.2, 1500, 0, 0.5); this.tone(700, 0.15, 'sine', 0.1, 1200, 0.1); break;
        case 'platform': this.tone(90, 0.3, 'sawtooth', 0.1, 60); this.noise(0.3, 0.15, 300, 0, 0.7); break;
        case 'splash': this.noise(0.5, 0.3, 800, 0, 0.5); this.tone(400, 0.3, 'sine', 0.1, 120); break;
        case 'portal': this.tone(500, 0.25, 'sine', 0.12, 1400); break;
        case 'horn': this.tone(392, 0.18, 'square', 0.07); this.tone(330, 0.25, 'square', 0.07, null, 0.2); break;
        case 'star': this.tone(1047, 0.25, 'triangle', 0.15, 1568); break;
      }
    }
  }
  PP.Audio = Audio;
})();
