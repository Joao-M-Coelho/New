// Cliente MQTT 3.1.1 mínimo sobre WebSocket (QoS 0): via de reserva quando a conexão
// direta (WebRTC) não existe no navegador, como em TVs Samsung/LG.
// Usa um servidor MQTT público e gratuito; dá para trocar com ?mqtt=wss://...
(function () {
  const PP = (window.PP = window.PP || {});
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const enc = (s) => new TextEncoder().encode(s);
  const str = (s) => { const b = enc(s); return [b.length >> 8, b.length & 255, ...b]; };
  const varlen = (n) => { const out = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0); return out; };
  const packet = (type, body) => new Uint8Array([type, ...varlen(body.length), ...body]);

  class Mqtt {
    constructor(h) { this.h = h; this.buf = new Uint8Array(0); this.subs = []; this.pid = 1; this.open = false; }
    // Uma tentativa num servidor. Falha (recusa, certificado, tempo esgotado) chama onFail.
    connect(url) {
      this.url = url;
      let ws, settled = false;
      const fail = (why) => { if (settled) return; settled = true; clearTimeout(timer); try { ws && ws.close(); } catch (e) { /* ok */ } if (this.h.onFail) this.h.onFail(why); };
      const timer = setTimeout(() => fail('tempo esgotado'), 6000);
      try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return fail('não abriu'); }
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      ws.onopen = () => {
        const id = 'pp' + Math.random().toString(36).slice(2, 12);
        ws.send(packet(0x10, [...str('MQTT'), 4, 0x02, 0, 60, ...str(id)]));
      };
      ws.onmessage = (ev) => this.data(new Uint8Array(ev.data), () => { settled = true; clearTimeout(timer); });
      ws.onclose = () => {
        clearInterval(this.ping);
        if (!this.open) return fail('conexão recusada');
        this.open = false; if (this.h.onClose) this.h.onClose();
      };
      ws.onerror = () => {};
    }
    data(chunk, onAck) {
      const b = new Uint8Array(this.buf.length + chunk.length); b.set(this.buf); b.set(chunk, this.buf.length); this.buf = b;
      while (this.buf.length >= 2) {
        let len = 0, mul = 1, k = 1, byte;
        do { if (k >= this.buf.length) return; byte = this.buf[k++]; len += (byte & 127) * mul; mul *= 128; } while (byte & 128);
        if (this.buf.length < k + len) return;
        const type = this.buf[0] & 0xf0, body = this.buf.subarray(k, k + len);
        this.buf = this.buf.slice(k + len);
        if (type === 0x20) { // CONNACK
          if (body[1] !== 0) { try { this.ws.close(); } catch (e) { /* ok */ } return; }
          this.open = true; onAck();
          this.ping = setInterval(() => this.raw(new Uint8Array([0xc0, 0])), 30000);
          this.subs.forEach((t) => this.sendSub(t));
          if (this.h.onOpen) this.h.onOpen();
        } else if (type === 0x30) { // PUBLISH QoS0
          const tl = (body[0] << 8) | body[1];
          const topic = new TextDecoder().decode(body.subarray(2, 2 + tl));
          const payload = new TextDecoder().decode(body.subarray(2 + tl));
          let msg = null; try { msg = JSON.parse(payload); } catch (e) { /* ignora */ }
          if (msg && this.h.onMessage) this.h.onMessage(topic, msg);
        }
      }
    }
    raw(p) { if (this.ws && this.ws.readyState === 1) this.ws.send(p); }
    sendSub(topic) { const id = this.pid++ & 0xffff || 1; this.raw(packet(0x82, [id >> 8, id & 255, ...str(topic), 0])); }
    subscribe(topic) { this.subs.push(topic); if (this.open) this.sendSub(topic); }
    publish(topic, obj) { if (!this.open) return; this.raw(packet(0x30, [...str(topic), ...enc(JSON.stringify(obj))])); }
    close() { this.open = false; clearInterval(this.ping); try { this.raw(new Uint8Array([0xe0, 0])); this.ws.close(); } catch (e) { /* já fechado */ } }
  }
  Mqtt.brokers = () => { const q = new URLSearchParams(location.search).get('mqtt'); const list = q ? q.split(',') : BROKERS.slice();
    if (new URLSearchParams(location.search).get('nosupa') || !PP.Supa) return list;
    const own = []; for (let i = 0; i < PP.Supa.count; i++) own.push('supabase:' + i);
    return own.concat(list); }; // Supabase primeiro
  Mqtt.label = (url) => (url.match(/\/\/([^.:/]+(?:\.[^.:/]+)?)/) || [])[1] || url;
  // Escolhe o cliente pela URL: 'supabase:' usa o Realtime do Supabase; o resto, MQTT.
  Mqtt.create = (url, h) => (url.indexOf('supabase:') === 0 && PP.Supa ? new PP.Supa(h) : new Mqtt(h));
  PP.Mqtt = Mqtt;
  PP.hasWebRTC = () => typeof window.RTCPeerConnection !== 'undefined' || typeof window.webkitRTCPeerConnection !== 'undefined';
})();
