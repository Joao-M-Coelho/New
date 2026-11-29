// Cliente mínimo do Supabase Realtime (canais de broadcast, protocolo Phoenix 1.0.0).
// É a primeira via de reserva do modo TV: servidor próprio, com certificado aceito por
// navegadores antigos. Mesma interface do cliente MQTT (subscribe/publish por "tópico").
(function () {
  const PP = (window.PP = window.PP || {});
  // Projetos próprios (Realtime): São Paulo primeiro (menor atraso no Brasil), Oregon de reserva.
  // Chaves públicas ("anon"): feitas para ficar no navegador; não dão acesso a dados.
  const PROJECTS = [
    { url: 'https://uultewkkeeybrrheayqo.supabase.co', key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV1bHRld2trZWV5YnJyaGVheXFvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5Nzg0NDAsImV4cCI6MjExMTU1NDQ0MH0.KQ_CTVUgG2Ztna77P2mHLZzXwbN6oHAlJa_BEoprjys' },
    { url: 'https://rgmqiqehqkkcekfehbxd.supabase.co', key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJnbXFpcWVocWtrY2VrZmVoYnhkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ5ODM1NjIsImV4cCI6MjExMDU1OTU2Mn0.NEhkF1p4Fn_YZLXVGUfg1oReqFIf5QObm_cg11GdLRk' },
  ];
  const chan = (topic) => 'realtime:pp-' + topic.replace(/^panela-de-pressao-v1\//, '').replace(/[^A-Za-z0-9]+/g, '-');

  class Supa {
    constructor(h) { this.h = h; this.open = false; this.ref = 1; this.joined = {}; this.queue = {}; this.subs = []; this.topicOf = {}; }
    static project(i) { return PROJECTS[i] || PROJECTS[0]; }
    static url(i) {
      const q = new URLSearchParams(location.search).get('supabase');
      const pr = Supa.project(i);
      return (q || pr.url).replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + pr.key + '&vsn=1.0.0';
    }
    connect(url) {
      let ws, settled = false;
      const fail = (why) => { if (settled) return; settled = true; clearTimeout(timer); try { ws && ws.close(); } catch (e) { /* ok */ } if (this.h.onFail) this.h.onFail(why); };
      const timer = setTimeout(() => fail('tempo esgotado'), 7000);
      this.key = Supa.project(+url.slice('supabase:'.length) || 0).key;
      try { ws = new WebSocket(Supa.url(+url.slice('supabase:'.length) || 0)); } catch (e) { return fail('não abriu'); }
      this.ws = ws;
      ws.onopen = () => {
        settled = true; clearTimeout(timer); this.open = true;
        this.beat = setInterval(() => this.raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(this.ref++) }), 25000);
        this.subs.forEach((t) => this.join(t));
        if (this.h.onOpen) this.h.onOpen();
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.event === 'phx_reply' && m.payload && m.payload.status === 'ok' && this.joined[m.topic] === 'joining') {
          this.joined[m.topic] = 'ok';
          (this.queue[m.topic] || []).forEach((x) => this.raw(x)); this.queue[m.topic] = [];
        } else if (m.event === 'broadcast' && m.payload && this.h.onMessage) this.h.onMessage(this.topicOf[m.topic], m.payload.payload);
      };
      ws.onclose = () => { clearInterval(this.beat); if (!this.open) return fail('conexão recusada'); this.open = false; this.joined = {}; if (this.h.onClose) this.h.onClose(); };
      ws.onerror = () => {};
    }
    raw(x) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(x)); }
    join(topic) {
      const c = chan(topic);
      this.topicOf[c] = topic;
      if (this.joined[c]) return c;
      this.joined[c] = 'joining';
      const ref = String(this.ref++);
      this.raw({ topic: c, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [] }, access_token: this.key }, ref, join_ref: ref });
      return c;
    }
    subscribe(topic) { this.subs.push(topic); if (this.open) this.join(topic); }
    // Para mandar num canal é preciso entrar nele; as mensagens esperam a confirmação.
    publish(topic, obj) {
      if (!this.open) return;
      const c = this.join(topic);
      const msg = { topic: c, event: 'broadcast', payload: { type: 'broadcast', event: 'm', payload: obj }, ref: String(this.ref++) };
      if (this.joined[c] === 'ok') this.raw(msg); else (this.queue[c] = this.queue[c] || []).push(msg);
    }
    close() { this.open = false; clearInterval(this.beat); try { this.ws.close(); } catch (e) { /* ok */ } }
  }
  Supa.count = PROJECTS.length;
  PP.Supa = Supa;
})();
