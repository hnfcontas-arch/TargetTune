// Gera a versão em inglês (pasta en/) a partir do código em português + dicionários de ingles/.
// O português é a única fonte: nunca edite en/ à mão.
//   node ferramentas/ingles.js            gera en/
//   node ferramentas/ingles.js --conferir falha se faltar tradução ou se en/ estiver desatualizada
//   node ferramentas/ingles.js --faltam   lista os textos sem tradução (JSON com o trecho do código)
// Dicionário: { "texto em português {0}": "English text {0}" }. {n} é a n-ésima expressão ${...} do texto.
// null = não traduzir (identificador, nome próprio, unidade).
const fs = require('fs'), path = require('path'), acorn = require('./acorn.js');
const raiz = path.join(__dirname, '..'), ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
const JS = ['app.js', 'dsp.js', 'xover.js'];
const dic = {}, conflitos = [];
for (const f of fs.readdirSync(path.join(raiz, 'ingles')).filter(f => f.endsWith('.json')).sort()) {
  for (const [k, v] of Object.entries(JSON.parse(ler('ingles/' + f)))) { if (k in dic && dic[k] !== v) conflitos.push(`${f}: ${k}`); dic[k] = v; }
}
// textos comparados que nascem no próprio código já traduzidos: a comparação é traduzida junto
const COMPARA_TRADUZIDO = new Set(['ajuste', 'nenhum']);
const comparados = new Map(); // textos que o código compara ou usa como chave: se fossem traduzidos em outro ponto, a comparação falharia
const usados = new Set(), faltam = new Map(), erros = [];
// chamadas cujo primeiro argumento é identificador, e não texto de tela
const CHAMA_ID = new Set(['$', 'val', 'require', 'getElementById', 'querySelector', 'querySelectorAll', 'closest', 'matches', 'addEventListener', 'removeEventListener', 'getItem', 'setItem', 'removeItem', 'createElement', 'createElementNS', 'setAttribute', 'getAttribute', 'removeAttribute', 'hasAttribute', 'toggleAttribute', 'getContext', 'add', 'remove', 'toggle', 'contains', 'getPropertyValue', 'setProperty', 'getOwnPropertyDescriptor', 'dispatchEvent', 'Event', 'toLocaleString', 'toLocaleDateString', 'localeCompare', 'postMessage']);
const temLetra = t => /[A-Za-zÀ-ÿ]/.test(t.replace(/\{\d+\}/g, '').replace(/<[^>]*>/g, m => (m.match(/(?:title|aria-label|placeholder)="[^"]*"/g) || []).map(a => a.slice(a.indexOf('"'))).join(' ')).replace(/&\w+;/g, ''));
const nomes = t => (t.replace(/\{-(\d+)\}/g, '{$1}').match(/\{\d+\}/g) || []).sort().join(); // {-n}: expressão que o inglês não usa (ex.: plural de adjetivo)
const tags = t => (t.match(/<\/?[a-zA-Z][\w-]*/g) || []).sort().join();
function traduz(chave, trecho, onde) {
  if (chave in dic) {
    usados.add(chave); const v = dic[chave]; if (v === null) return null;
    if (nomes(v) !== nomes(chave)) erros.push(`${onde}: marcadores {n} diferentes em ${JSON.stringify(chave)}`);
    if (tags(v) !== tags(chave)) erros.push(`${onde}: marcas HTML diferentes em ${JSON.stringify(chave)}`);
    return v;
  }
  if (!faltam.has(chave)) faltam.set(chave, { onde, trecho }); return null;
}
const crase = t => t.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
function geraJs(arq, comTudo = false) { // comTudo: mantém as expressões descartadas, só para a prova estrutural
  const s = ler(arq), ast = acorn.parse(s, { ecmaVersion: 'latest', locations: true });
  const trecho = n => s.slice(Math.max(0, n.start - 70), Math.min(s.length, n.end + 50)).replace(/\s+/g, ' ').slice(0, 420);
  const idCtx = (n, p, k, vo) => (p.type === 'BinaryExpression' && /^([!=]=|in)/.test(p.operator)) || p.type === 'SwitchCase' || (p.type === 'MemberExpression' && k === 'property') || (p.type === 'Property' && k === 'key')
    || (p.type === 'CallExpression' && k === 'arguments' && p.arguments[0] === n && (p.callee.name ? /^(\$|val|num|require|Event)$/.test(p.callee.name) : CHAMA_ID.has(p.callee.property?.name))) || p.type === 'ExpressionStatement';
  // devolve o código do nó já traduzido
  function cod(n, p, k) {
    if (n.type === 'Literal' && typeof n.value === 'string') {
      if (COMPARA_TRADUZIDO.has(n.value) && p.type === 'BinaryExpression') { usados.add(n.value); return `'${dic[n.value]}'`; }
      if (idCtx(n, p, k)) comparados.set(n.value, `${arq}:${n.loc.start.line}`);
      if (/^[^\d]*\d+,\d+[^\d]*$/.test(n.value) && !temLetra(n.value)) return s.slice(n.start, n.end).replace(',', '.');
      if (!temLetra(n.value) || idCtx(n, p, k)) return s.slice(n.start, n.end);
      if (/^[a-z]$/.test(n.value) && p.type !== 'ConditionalExpression') return s.slice(n.start, n.end);
      const v = traduz(n.value, trecho(n), `${arq}:${n.loc.start.line}`);
      return v === null ? s.slice(n.start, n.end) : "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '\\r') + "'";
    }
    if (n.type === 'Literal' && n.regex) { const t = s.slice(n.start, n.end); return t in dic ? (usados.add(t), dic[t] ?? t) : (/[À-ÿ]|[a-zA-Z]{4,}|,/.test(n.regex.pattern.replace(/\\[a-z]/g, '').replace(/\{\d*,\d*\}/g, '')) && !faltam.has(t) && faltam.set(t, { onde: `${arq}:${n.loc.start.line}`, trecho: trecho(n) }), t); }
    // formato numérico: o português troca o ponto por vírgula; o inglês fica com o ponto
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.property.name === 'replace' && n.arguments[1]?.value === ',' && (n.arguments[0].value === '.' || n.arguments[0].regex?.pattern === '\\.')) return cod(n.callee.object, n.callee, 'object');
    if (n.type === 'TemplateLiteral') {
      const chave = n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join('');
      const v = temLetra(chave) ? traduz(chave, trecho(n), `${arq}:${n.loc.start.line}`) : null;
      if (v === null) return filhos(n);
      return '`' + (comTudo ? v.replace(/\{-(\d+)\}/g, '{$1}') : v).split(/(\{\d+\})/).map((t, i) => i % 2 ? '${' + cod(n.expressions[+t.slice(1, -1)], n, 'expressions') + '}' : crase(t.replace(/\{-\d+\}/g, ''))).join('') + '`';
    }
    return filhos(n);
  }
  function filhos(n) {
    const c = [];
    for (const k in n) { const x = n[k]; if (k === 'loc') continue; for (const y of Array.isArray(x) ? x : [x]) if (y && typeof y.type === 'string' && typeof y.start === 'number') c.push([y, k]); }
    c.sort((a, b) => a[0].start - b[0].start || b[0].end - a[0].end);
    let out = '', pos = n.start;
    for (const [y, k] of c) { if (y.start < pos) continue; out += s.slice(pos, y.start) + cod(y, n, k); pos = y.end; }
    return out + s.slice(pos, n.end);
  }
  const corpo = filhos(ast);
  return s.slice(0, ast.start) + corpo + s.slice(ast.end);
}
function geraHtml(arq) {
  let s = ler(arq);
  const i0 = s.indexOf('<body>'), i1 = s.indexOf('<script src="dsp.js'); let corpo = s.slice(i0, i1);
  // separa marcas e textos (uma marca pode ter ">" dentro de um atributo entre aspas)
  const EM_LINHA = /^<\/?(b|i|em|strong|code|kbd|br)>$/, partes = corpo.split(/(<(?:[^<>"]|"[^"]*")+>)/), out = [];
  let grupo = ''; // texto + marcas de linha (<b>, <i>...) seguidos, para traduzir frases inteiras
  const fecha = () => {
    const [, a, t, z] = grupo.match(/^(\s*)([\s\S]*?)(\s*)$/); let r = null;
    if (/^\d+,\d+$/.test(t)) r = t.replace(',', '.');
    else if (temLetra(t)) r = 'html:' + t in dic ? (usados.add('html:' + t), dic['html:' + t]) : traduz(t, grupo, arq);
    out.push(r === null ? grupo : a + r + z); grupo = '';
  };
  partes.forEach((x, i) => {
    if (i % 2 === 0 || EM_LINHA.test(x)) { grupo += x; return; }
    fecha();
    out.push(x.replace(/ (title|aria-label|placeholder|value)="([^"]*)"/g, (m, a, v) => { if (!temLetra(v) || (a === 'value' && !/^<input/.test(x))) return m; const r = traduz(v, x, arq + ' ' + a); return r === null ? m : ` ${a}="${r}"`; }));
  });
  fecha(); corpo = out.join('');
  return (s.slice(0, i0) + corpo + s.slice(i1)).replace('<html lang="pt-BR">', '<html lang="en">').replace(/(\?v=[\d.]+)/g, '$1-en');
}
// nos demais arquivos (Swift, PowerShell...), troca de trechos exatos
function geraTexto(arq, pares) {
  let s = ler(arq);
  for (const [a, b] of Object.entries(pares)) { if (!s.includes(a)) erros.push(`${arq}: trecho não encontrado: ${a}`); s = s.split(a).join(b); }
  return s;
}
const saida = {};
const COPIAS = ['icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'LICENSE'];
for (const f of JS) saida[f] = geraJs(f).replace(/'pt-BR'/g, 'undefined');
saida['index.html'] = geraHtml('index.html');
const inst = path.join(raiz, 'ingles/instaladores');
if (fs.existsSync(inst)) for (const f of fs.readdirSync(inst).filter(f => f.endsWith('.json'))) { const { arquivo, trocas } = JSON.parse(ler('ingles/instaladores/' + f)); saida[arquivo] = geraTexto(arquivo, trocas); }
saida['MANUAL.md'] = fs.existsSync(path.join(raiz, 'ingles/MANUAL.md')) ? ler('ingles/MANUAL.md') : '';
for (const f of COPIAS) saida[f] = fs.readFileSync(path.join(raiz, f));
for (const f of JS) try { acorn.parse(saida[f], { ecmaVersion: 'latest' }); } catch (e) { erros.push(`en/${f}: ${e.message}`); }

for (const [t, onde] of comparados) if (dic[t]) erros.push(`${onde}: ${JSON.stringify(t)} é comparado no código e também traduzido`);

// Prova de que só textos mudaram: sem os textos e sem a troca de vírgula decimal, os dois programas têm de ser a mesma árvore.
function esqueleto(cod) {
  const f = n => {
    if (Array.isArray(n)) return n.map(f);
    if (!n || typeof n.type !== 'string') return n instanceof RegExp || typeof n === 'bigint' ? 0 : n;
    if (n.type === 'Literal' && (typeof n.value === 'string' || n.regex)) return 'T';
    if (n.type === 'TemplateLiteral') return ['M', ...n.expressions.map(e => JSON.stringify(f(e))).sort()];
    if (n.type === 'CallExpression' && n.callee.property?.name === 'replace' && n.arguments[1]?.value === ',' && (n.arguments[0].value === '.' || n.arguments[0].regex?.pattern === '\\.')) return f(n.callee.object);
    const o = {}; for (const k in n) if (!['start', 'end', 'loc', 'raw', 'range'].includes(k)) o[k] = f(n[k]); return o;
  };
  return JSON.stringify(f(acorn.parse(cod, { ecmaVersion: 'latest' })));
}
if (!erros.length) for (const f of JS) if (esqueleto(ler(f)) !== esqueleto(geraJs(f, true))) erros.push(`en/${f}: a estrutura do código mudou, não só os textos`);

const modo = process.argv[2];
if (modo === '--faltam') { console.log(JSON.stringify([...faltam].map(([pt, x]) => ({ pt, ...x })), null, 1)); process.exit(0); }
const sobra = Object.keys(dic).filter(k => !usados.has(k));
if (sobra.length) console.log(`aviso: ${sobra.length} entrada(s) do dicionário sem uso, ex.: ${JSON.stringify(sobra[0])}`);
if (modo === '--conferir') for (const [f, t] of Object.entries(saida)) { const p = path.join(raiz, 'en', f); if (!fs.existsSync(p) || !fs.readFileSync(p).equals(Buffer.from(t))) erros.push(`en/${f} está desatualizado: rode node ferramentas/ingles.js`); }
else for (const [f, t] of Object.entries(saida)) { const p = path.join(raiz, 'en', f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); }
for (const c of conflitos) erros.push('traduções diferentes para o mesmo texto: ' + c);
for (const [k, x] of faltam) erros.push(`${x.onde}: sem tradução: ${JSON.stringify(k).slice(0, 120)}`);
if (erros.length) { console.error(erros.slice(0, 40).join('\n') + `\n${erros.length} problema(s)`); process.exit(1); }
console.log(`tudo certo: ${usados.size} textos traduzidos ou conferidos`);
