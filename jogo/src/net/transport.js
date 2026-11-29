// Transporte TV <-> celulares.
//   "peer"  (padrão): WebRTC ponto a ponto via PeerJS. Na mesma Wi-Fi a latência é de poucos ms.
//   "local" (?net=local): BroadcastChannel entre abas do mesmo navegador (testes e desenvolvimento).
// Parâmetros opcionais de URL para um servidor de pareamento próprio: peerHost, peerPort, peerPath, peerSecure.
(function () {
  const PP = (window.PP = window.PP || {});
  const PREFIX = 'panela-pp-';
  const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function config() {
    const q = new URLSearchParams(location.search);
    const net = q.get('net');
    const opts = { mode: net === 'local' ? 'local' : net === 'relay' ? 'relay' : 'peer', peer: { debug: 0 } };
    if (q.get('peerHost')) {
      opts.peer.host = q.get('peerHost');
      opts.peer.port = +(q.get('peerPort') || 443);
      opts.peer.path = q.get('peerPath') || '/';
      opts.peer.secure = q.get('peerSecure') !== '0';
    }
    // Repassa os mesmos parâmetros para o link do controle.
    opts.query = ['net', 'mqtt', 'peerHost', 'peerPort', 'peerPath', 'peerSecure'].filter((k) => q.has(k)).map((k) => k + '=' + encodeURIComponent(q.get(k))).join('&');
    return opts;
  }
  const TOPIC = (code) => 'panela-de-pressao-v1/' + code;
  const makeCode = () => Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

  // ---------- TV ----------
  class Host {
    constructor(h) { this.h = h; this.cfg = config(); this.conns = new Map(); this.tries = 0; }
    open(code) {
      this.code = code || makeCode();
      if (this.cfg.mode === 'local') return this.openLocal();
      // Duas vias ao mesmo tempo: direta (WebRTC) e servidor de mensagens (reserva).
      this.peerFailed = false; this.relayFailed = false; this.ready = false;
      this.relayOnly = this.cfg.mode === 'relay' || !PP.hasWebRTC() || !window.Peer;
      this.openRelay();
      if (this.relayOnly) { this.peerFailed = true; return; }
      this.openPeer();
    }
    readyOnce() { if (!this.ready) { this.ready = true; this.h.onReady(this.code); } }
    failed(which, msg) {
      this[which] = true;
      if (this.peerFailed && this.relayFailed) this.h.onError(msg);
    }
    openPeer() {
      this.peer = new window.Peer(PREFIX + this.code, this.cfg.peer);
      this.peer.on('open', () => this.readyOnce());
      this.peer.on('connection', (conn) => {
        conn.on('open', () => this.conns.set(conn.peer, conn));
        conn.on('data', (d) => this.h.onMessage(conn.peer, d));
        conn.on('close', () => { this.conns.delete(conn.peer); this.h.onLeave(conn.peer); });
        conn.on('error', () => { this.conns.delete(conn.peer); this.h.onLeave(conn.peer); });
      });
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) { /* tenta de novo no próximo erro */ } });
      this.peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') return;
        this.failed('peerFailed', Host.explain(e));
      });
    }
    openRelay() {
      const T = TOPIC(this.code);
      this.seen = new Map();
      this.mq = new PP.Mqtt({
        onOpen: () => this.readyOnce(),
        onError: (msg) => this.failed('relayFailed', msg),
        onMessage: (topic, m) => {
          if (!m || !m.from) return;
          const cid = 'r:' + m.from;
          if (m.bye) { this.seen.delete(cid); this.conns.delete(cid); return this.h.onLeave(cid); }
          this.conns.set(cid, true); this.seen.set(cid, Date.now());
          this.h.onMessage(cid, m.d);
        },
      });
      this.mq.subscribe(T + '/h');
      this.mq.connect();
      // Pela reserva não há aviso de desconexão: celular calado por 8 s conta como saída.
      this.watch = setInterval(() => { const now = Date.now(); for (const [cid, t] of this.seen) if (now - t > 8000) { this.seen.delete(cid); this.conns.delete(cid); this.h.onLeave(cid); } }, 2000);
    }
    openLocal() {
      this.ch = new BroadcastChannel('pp-room-' + this.code);
      this.ch.onmessage = (ev) => {
        const m = ev.data;
        if (m.to !== 'host') return;
        if (m.bye) { this.conns.delete(m.from); return this.h.onLeave(m.from); }
        this.conns.set(m.from, true);
        this.h.onMessage(m.from, m.d);
      };
      setTimeout(() => this.h.onReady(this.code), 0);
    }
    send(connId, msg) {
      if (this.ch) return this.ch.postMessage({ to: connId, d: msg });
      if (String(connId).startsWith('r:')) return this.mq && this.mq.publish(TOPIC(this.code) + '/c/' + connId.slice(2), { d: msg });
      const c = this.conns.get(connId);
      if (c && c.open) { try { c.send(msg); } catch (e) { /* conexão caiu */ } }
    }
    close() {
      try { if (this.ch) this.ch.close(); if (this.peer) this.peer.destroy(); if (this.mq) this.mq.close(); clearInterval(this.watch); } catch (e) { /* já fechado */ }
      this.conns.clear();
    }
    static explain(e) {
      const map = {
        network: 'Sem conexão com o servidor de pareamento. Verifique a internet da TV.',
        'browser-incompatible': 'Este navegador não suporta WebRTC. Use Chrome ou outro navegador atualizado na TV.',
        'server-error': 'O servidor de pareamento não respondeu. Tente de novo em instantes.',
        'socket-error': 'A conexão com o servidor de pareamento caiu. Tente de novo.',
      };
      return map[e.type] || 'Erro de conexão: ' + (e.type || e.message || e);
    }
  }

  // ---------- Celular ----------
  class Client {
    constructor(h) { this.h = h; this.cfg = config(); this.id = 'c' + Math.random().toString(36).slice(2, 10); }
    connect(code) {
      this.code = code.toUpperCase();
      this.closed = false;
      if (this.cfg.mode === 'local') {
        this.ch = new BroadcastChannel('pp-room-' + this.code);
        this.ch.onmessage = (ev) => { if (ev.data.to === this.id) this.h.onMessage(ev.data.d); };
        if (!this.byeBound) { this.byeBound = true; window.addEventListener('pagehide', () => this.post({ to: 'host', from: this.id, bye: true })); }
        setTimeout(() => this.h.onOpen(), 0);
        return;
      }
      if (this.cfg.mode === 'relay' || !PP.hasWebRTC() || !window.Peer) return this.relay();
      // Tenta a via direta; se não abrir em 7 s, usa o servidor de mensagens.
      this.peer = new window.Peer(undefined, this.cfg.peer);
      const fallback = setTimeout(() => { if (!this.isOpen) { try { this.peer.destroy(); } catch (e) { /* ok */ } this.relay(); } }, 7000);
      this.peer.on('open', () => {
        this.conn = this.peer.connect(PREFIX + this.code, { reliable: true });
        this.conn.on('open', () => { this.isOpen = true; clearTimeout(fallback); this.h.onOpen(); });
        this.conn.on('data', (d) => this.h.onMessage(d));
        this.conn.on('close', () => { if (this.isOpen && !this.mq) this.h.onClose(); });
      });
      this.peer.on('error', (e) => {
        if (this.mq || this.isOpen) return;
        clearTimeout(fallback); try { this.peer.destroy(); } catch (err) { /* ok */ }
        this.relay(); // sala sem via direta (TV sem WebRTC) ou rede bloqueando: vai pela reserva
      });
    }
    relay() {
      if (this.mq) return;
      this.via = 'servidor';
      const T = TOPIC(this.code);
      this.mq = new PP.Mqtt({
        onOpen: () => { this.isOpen = true; this.h.onOpen(); },
        onError: (msg) => this.h.onError(msg),
        onClose: () => this.h.onClose(),
        onMessage: (topic, m) => { if (m && m.d) this.h.onMessage(m.d); },
      });
      this.mq.subscribe(T + '/c/' + this.id);
      this.mq.connect();
    }
    post(m) { if (this.ch && !this.closed) { try { this.ch.postMessage(m); } catch (e) { /* canal fechado */ } } }
    send(msg) {
      if (this.ch) return this.post({ to: 'host', from: this.id, d: msg });
      if (this.mq) return this.mq.publish(TOPIC(this.code) + '/h', { from: this.id, d: msg });
      if (this.conn && this.conn.open) { try { this.conn.send(msg); } catch (e) { /* conexão caiu */ } }
    }
    close() {
      this.post({ to: 'host', from: this.id, bye: true }); this.closed = true;
      if (this.mq) this.mq.publish(TOPIC(this.code) + '/h', { from: this.id, bye: true });
      try { if (this.ch) this.ch.close(); if (this.peer) this.peer.destroy(); if (this.mq) this.mq.close(); } catch (e) { /* já fechado */ }
      this.mq = null; this.isOpen = false;
    }
  }

  PP.net = { Host, Client, config, makeCode };
})();
