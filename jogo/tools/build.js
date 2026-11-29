// Gera versões em arquivo único a partir de index.html, controle.html, src/ e vendor/.
//   dist/index.html, dist/controle.html  -> pasta pronta para hospedar (modo TV incluído)
//   dist/panela-de-pressao.html          -> cópia do jogo para abrir direto (duplo clique)
//   dist/artifact.html                   -> jogo sem <html>/<head>/<body>, sem modo TV (sem rede)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'dist');
// Converte para uma sintaxe que navegadores de TV antigos entendem (Chromium 51+).
const esbuild = (() => { try { return require('esbuild'); } catch (e) { console.warn('esbuild ausente: sem conversão para TVs antigas'); return null; } })();
const legacy = (code, src) => esbuild ? esbuild.transformSync(code, { loader: 'js', target: 'chrome51', legalComments: 'inline' }).code : code;
const inline = (html, skip = []) => html.replace(/<script src="([^"]+)"><\/script>\n?/g, (_, src) => {
  if (skip.includes(src)) return '';
  const code = legacy(fs.readFileSync(path.join(root, src), 'utf8'), src);
  if (code.includes('</script')) throw new Error('script contém </script: ' + src);
  return `<script>/* ${src} */\n${code}</script>\n`;
});
fs.mkdirSync(out, { recursive: true });
const game = inline(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
const ctrl = inline(fs.readFileSync(path.join(root, 'controle.html'), 'utf8'));
fs.writeFileSync(path.join(out, 'index.html'), game);
fs.writeFileSync(path.join(out, 'panela-de-pressao.html'), game);
fs.writeFileSync(path.join(out, 'controle.html'), ctrl);
// Artifact: a página publicada não pode abrir conexões de rede, então o modo TV mostra onde jogar.
const art = inline(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), ['vendor/peerjs.min.js', 'vendor/qrcode.js'])
  .replace('<script>/* src/core/util.js */', '<script>window.PP_NO_NET = true;</script>\n<script>/* src/core/util.js */');
const head = art.match(/<head>([\s\S]*?)<\/head>/)[1].replace(/<meta charset[^>]*>\s*/, '').replace(/<meta name="viewport"[^>]*>\s*/, '');
const body = art.match(/<body>([\s\S]*?)<\/body>/)[1];
fs.writeFileSync(path.join(out, 'artifact.html'), head.trim() + '\n' + body.trim() + '\n');
for (const f of ['index.html', 'controle.html', 'artifact.html']) console.log('dist/' + f, fs.statSync(path.join(out, f)).size, 'bytes');
