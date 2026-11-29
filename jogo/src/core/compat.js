// Compatibilidade com navegadores de TV antigos (Samsung/LG, Chromium antigo):
// polyfills, detecção de "gap" em flexbox e erro visível na tela para diagnóstico.
(function () {
  var AP = Array.prototype;
  if (!AP.flat) AP.flat = function (d) { d = d === undefined ? 1 : d; return this.reduce(function (a, x) { return a.concat(Array.isArray(x) && d > 0 ? x.flat(d - 1) : x); }, []); };
  if (!AP.flatMap) AP.flatMap = function (f, t) { return this.map(f, t).flat(1); };
  if (!AP.includes) AP.includes = function (v) { return this.indexOf(v) !== -1; };
  if (!AP.find) AP.find = function (f) { for (var i = 0; i < this.length; i++) if (f(this[i], i, this)) return this[i]; };
  if (!AP.findIndex) AP.findIndex = function (f) { for (var i = 0; i < this.length; i++) if (f(this[i], i, this)) return i; return -1; };
  if (!Object.values) Object.values = function (o) { return Object.keys(o).map(function (k) { return o[k]; }); };
  if (!Object.entries) Object.entries = function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }); };
  if (!Object.fromEntries) Object.fromEntries = function (l) { var o = {}; Array.from(l).forEach(function (e) { o[e[0]] = e[1]; }); return o; };
  if (!Object.assign) Object.assign = function (t) { for (var i = 1; i < arguments.length; i++) { var s = arguments[i]; if (s) for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k]; } return t; };
  if (!String.prototype.padStart) String.prototype.padStart = function (n, c) { var s = String(this); c = c === undefined ? ' ' : String(c); while (s.length < n) s = c + s; return s.slice(-Math.max(n, String(this).length)); };
  if (!String.prototype.includes) String.prototype.includes = function (x) { return this.indexOf(x) !== -1; };
  if (!String.prototype.startsWith) String.prototype.startsWith = function (x) { return this.slice(0, x.length) === x; };
  if (typeof window.BroadcastChannel === 'undefined') window.BroadcastChannel = function () { this.postMessage = function () {}; this.close = function () {}; };

  // Flexbox com "gap" (Chrome 84+). Sem suporte, o CSS usa margens.
  function detectGap() {
    try {
      var d = document.createElement('div'); d.style.display = 'flex'; d.style.flexDirection = 'column'; d.style.rowGap = '1px';
      d.appendChild(document.createElement('div')); d.appendChild(document.createElement('div'));
      document.body.appendChild(d); var ok = d.scrollHeight === 1; document.body.removeChild(d);
      if (!ok) document.documentElement.className += ' no-gap';
    } catch (e) { document.documentElement.className += ' no-gap'; }
  }
  if (document.body) detectGap(); else document.addEventListener('DOMContentLoaded', detectGap);

  // Mostra erros na tela (para quem joga na TV conseguir mandar uma foto).
  function show(msg) {
    var box = document.getElementById('pp-error');
    if (!box) {
      box = document.createElement('div'); box.id = 'pp-error';
      box.setAttribute('style', 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99;background:#b8382c;color:#fff;font:14px sans-serif;padding:8px 12px;border-radius:8px;white-space:pre-wrap');
      (document.body || document.documentElement).appendChild(box);
    }
    box.textContent = 'Erro no jogo: ' + msg + '\nNavegador: ' + navigator.userAgent;
  }
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; if (r && r.name === 'NotAllowedError') return; show('promessa: ' + (r && r.message || r)); });
  window.addEventListener('error', function (e) { show((e.message || 'desconhecido') + (e.lineno ? ' (linha ' + e.lineno + ')' : '')); });
})();
