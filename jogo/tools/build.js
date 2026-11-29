// Gera versões em arquivo único a partir de index.html + src/.
//   dist/panela-de-pressao.html  -> abre direto no navegador (duplo clique)
//   dist/artifact.html           -> mesmo conteúdo sem <html>/<head>/<body> (para publicação)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
  const code = fs.readFileSync(path.join(root, src), 'utf8');
  if (code.includes('</script')) throw new Error('script contém </script: ' + src);
  return `<script>/* ${src} */\n${code}</script>`;
});
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'panela-de-pressao.html'), html);
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1].replace(/<meta charset[^>]*>\s*/, '').replace(/<meta name="viewport"[^>]*>\s*/, '');
const body = html.match(/<body>([\s\S]*?)<\/body>/)[1];
fs.writeFileSync(path.join(root, 'dist', 'artifact.html'), head.trim() + '\n' + body.trim() + '\n');
console.log('dist/panela-de-pressao.html', fs.statSync(path.join(root, 'dist', 'panela-de-pressao.html')).size, 'bytes');
