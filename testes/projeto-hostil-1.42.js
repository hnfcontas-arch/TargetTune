// Segurança: projeto de terceiros não pode executar código na página do app.
// Uso: node testes/projeto-hostil-1.42.js   (parte estática, sem navegador)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const raiz = path.join(__dirname, '..');
let falhas = 0; const ok = (c, m) => { console.log(`  ${c ? 'ok   ' : 'FALHA'} ${m}`); if (!c) falhas++; };
for (const dir of ['', 'en']) {
  const h = fs.readFileSync(path.join(raiz, dir, 'index.html'), 'utf8'), n = dir || 'pt';
  const csp = (h.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '', src = (csp.match(/script-src ([^;]+)/) || [])[1] || '';
  ok(src && !/unsafe|\*|https?:/.test(src), `${n}: script-src sem unsafe-inline, unsafe-eval nem origem externa`);
  ok(h.indexOf('Content-Security-Policy') < h.indexOf('<script'), `${n}: a política vem antes do primeiro script`);
  const inline = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => crypto.createHash('sha256').update(m[1]).digest('base64'));
  ok(inline.length > 0 && inline.every(x => src.includes(`'sha256-${x}'`)), `${n}: o script embutido confere com o sha256 da política`);
  ok(!/<[^>]+\son[a-z]+="/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), `${n}: nenhum onclick= no HTML (a política bloquearia)`);
  const app = fs.readFileSync(path.join(raiz, dir, 'app.js'), 'utf8'), m = app.match(/const unpacker = ([\s\S]*?) : v;/);
  const abre = m && new Function('TYPED', 'unb64', `return ${m[1]} : v;`)({}, x => x);
  ok(abre && !JSON.stringify(JSON.parse('{"a":[{"name":"<img src=x onerror=1>"}]}', abre)).includes('<'), `${n}: textos do projeto perdem o "<" ao abrir`);
}
console.log(falhas ? '\nHÁ FALHAS.' : '\nTudo certo.'); process.exit(falhas ? 1 : 0);
