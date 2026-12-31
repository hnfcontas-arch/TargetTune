// Versão em inglês: está em dia, só os textos mudaram e texto novo sem tradução é acusado.
// Uso: node testes/ingles-1.42.js
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const raiz = path.join(__dirname, '..');
let falhas = 0;
const ok = (c, m) => { console.log(`  ${c ? 'ok   ' : 'FALHA'} ${m}`); if (!c) falhas++; };
const roda = pasta => spawnSync(process.execPath, [path.join(pasta, 'ferramentas/ingles.js'), '--conferir'], { encoding: 'utf8' });

const r = roda(raiz);
ok(r.status === 0, `en/ em dia com o português e o dicionário ${r.status ? '\n' + r.stdout + r.stderr : ''}`);

// contraexemplos, numa cópia temporária: cada estrago tem de ser acusado
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ingles-'));
try {
  for (const n of ['index.html', 'app.js', 'dsp.js', 'xover.js', 'manifest.webmanifest', 'LICENSE', 'icons', 'mac', 'windows', 'ingles', 'ferramentas', 'en'])
    fs.cpSync(path.join(raiz, n), path.join(tmp, n), { recursive: true });
  ok(roda(tmp).status === 0, 'a cópia sem estrago passa');
  const estraga = (arq, f, m) => {
    const p = path.join(tmp, arq), antes = fs.readFileSync(p, 'utf8'), depois = f(antes);
    if (antes === depois) return ok(false, m + ' (o estrago não foi aplicado)');
    fs.writeFileSync(p, depois); ok(roda(tmp).status !== 0, m); fs.writeFileSync(p, antes);
  };
  estraga('app.js', s => s + "\nconst textoNovo = 'Mensagem nova ainda sem tradução';\n", 'texto novo no app.js sem tradução');
  estraga('index.html', s => s.replace('</body>', '<p>Parágrafo novo sem tradução</p></body>'), 'texto novo no index.html sem tradução');
  estraga('en/dsp.js', s => s.replace('0.3', '0.4'), 'en/dsp.js editado à mão');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// as duas bibliotecas oferecem as mesmas funções
const pt = require('../dsp.js'), en = require('../en/dsp.js');
ok(Object.keys(pt).join() === Object.keys(en).join() && Object.keys(pt).length > 20, `as duas exportam as mesmas ${Object.keys(pt).length} funções e constantes`);

// a licença mostrada em Sobre é a do arquivo LICENSE, nas duas línguas
const lic = fs.readFileSync(path.join(raiz, 'LICENSE'), 'utf8').trim();
for (const f of ['index.html', 'en/index.html']) ok((fs.readFileSync(path.join(raiz, f), 'utf8').match(/<pre id="aboutLic"[^>]*>([\s\S]*?)<\/pre>/) || [])[1] === lic, `${f}: a janela Sobre traz a licença do arquivo LICENSE`);

console.log(falhas ? '\nHÁ FALHAS.' : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
