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
    const opts = { mode: q.get('net') === 'local' ? 'local' : 'peer', peer: { debug: 0 } };
    if (q.get('peerHost')) {
      opts.peer.host = q.get('peerHost');
      opts.peer.port = +(q.get('peerPort') || 443);
      opts.peer.path = q.get('peerPath') || '/';
      opts.peer.secure = q.get('peerSecure') !== '0';
    }
    // Repassa os mesmos parâmetros para o link do controle.
    opts.query = ['net', 'peerHost', 'peerPort', 'peerPath', 'peerSecure'].filter((k) => q.has(k)).map((k) => k + '=' + encodeURIComponent(q.get(k))).join('&');
    return opts;
  }
  const makeCode = () => Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');

  // ---------- TV ----------
  class Host {
    constructor(h) { this.h = h; this.cfg = config(); this.conns = new Map(); this.tries = 0; }
    open(code) {
      this.code = code || makeCode();
      if (this.cfg.mode === 'local') return this.openLocal();
      if (!window.Peer) return this.h.onError('Biblioteca de conexão não carregou.');
      this.peer = new window.Peer(PREFIX + this.code, this.cfg.peer);
      this.peer.on('open', () => this.h.onReady(this.code));
      this.peer.on('connection', (conn) => {
        conn.on('open', () => this.conns.set(conn.peer, conn));
        conn.on('data', (d) => this.h.onMessage(conn.peer, d));
        conn.on('close', () => { this.conns.delete(conn.peer); this.h.onLeave(conn.peer); });
        conn.on('error', () => { this.conns.delete(conn.peer); this.h.onLeave(conn.peer); });
      });
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) { /* tenta de novo no próximo erro */ } });
      this.peer.on('error', (e) => {
        if (e.type === 'unavailable-id' && this.tries++ < 5) { this.peer.destroy(); this.open(); return; }
        if (e.type === 'peer-unavailable') return;
        this.h.onError(Host.explain(e));
      });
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
      const c = this.conns.get(connId);
      if (c && c.open) { try { c.send(msg); } catch (e) { /* conexão caiu */ } }
    }
    close() {
      try { if (this.ch) this.ch.close(); if (this.peer) this.peer.destroy(); } catch (e) { /* já fechado */ }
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
      if (!window.Peer) return this.h.onError('Biblioteca de conexão não carregou.');
      this.peer = new window.Peer(undefined, this.cfg.peer);
      this.peer.on('open', () => {
        this.conn = this.peer.connect(PREFIX + this.code, { reliable: true });
        this.conn.on('open', () => this.h.onOpen());
        this.conn.on('data', (d) => this.h.onMessage(d));
        this.conn.on('close', () => this.h.onClose());
      });
      this.peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') return this.h.onError('Sala ' + this.code + ' não encontrada. Confira o código na TV.');
        this.h.onError(Host.explain(e));
      });
    }
    post(m) { if (this.ch && !this.closed) { try { this.ch.postMessage(m); } catch (e) { /* canal fechado */ } } }
    send(msg) {
      if (this.ch) return this.post({ to: 'host', from: this.id, d: msg });
      if (this.conn && this.conn.open) { try { this.conn.send(msg); } catch (e) { /* conexão caiu */ } }
    }
    close() { this.post({ to: 'host', from: this.id, bye: true }); this.closed = true; try { if (this.ch) this.ch.close(); if (this.peer) this.peer.destroy(); } catch (e) { /* já fechado */ } }
  }

  PP.net = { Host, Client, config, makeCode };
})();
