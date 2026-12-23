// Aviso de corte fora da faixa segura do falante (versão 1.35.0). Uso: node testes/limite-seguro-1.35.js
const D = require('../dsp.js'), G = D.GRID, FS = 48000, X = D.xoSections;
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
const cx = s => D.sectionsCx(s, FS, G);
const ways = (graveAte, agudoDesde) => [
  { name: 'Grave', kind: 'woofer', ...cx([...X('HP', 'BW24', 40, FS), ...X('LP', 'BW12', 4000, FS)]), pk: 0, fs: FS, safeLo: 30, safeHi: graveAte },
  { name: 'Agudo', kind: 'tweeter', ...cx(X('HP', 'BW12', 700, FS)), pk: 5, fs: FS, safeLo: agudoDesde, safeHi: 20000 }];
const o = { target: new Float64Array(G.length), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], allowInvert: true, peqMax: 4, maxBoost: 3, eqFs: FS, fixed: [], limits: D.PA2, delayRange: 5 };
const run = (w, x) => { const r = D.designCrossover(w, { ...o, ...x }); return { r, a: D.cutWarnings(r, w) }; };
const fix = (fc, type) => ({ fixed: [{ fc, type }] }), sides = a => a.map(c => c.side).join('+');
(async () => {
  console.log('1) corte fixado pelo usuário (agudo seguro desde 2000 Hz, grave até 3000 Hz)');
  let t = run(ways(3000, 2000), fix(900, 'LR24'));
  check('900 Hz: avisa e mantém o valor fixado', sides(t.a) === 'hp' && t.a[0].fixed && t.r.ways[1].hp.fc === 900);
  check('o aviso diz a via, o corte e o limite', /Agudo/.test(t.a[0].text) && /900 Hz/.test(t.a[0].text) && /2000 Hz/.test(t.a[0].text) && !/undefined|NaN/.test(t.a[0].text));
  check('2000 Hz, no limite: sem aviso', !run(ways(3000, 2000), fix(2000, 'LR24')).a.length);
  check('2500 Hz com 24 dB/oitava: sem aviso', !run(ways(3000, 2000), fix(2500, 'LR24')).a.length);
  t = run(ways(3000, 2000), fix(2500, 'LR12'));
  check('2500 Hz com 12 dB/oitava: avisa, limite de 2800 Hz', sides(t.a) === 'hp' && Math.round(t.a[0].limit) === 2800);
  check('1750 Hz com 48 dB/oitava: sem aviso (limite de 1700 Hz)', !run(ways(3000, 2000), fix(1750, 'LR48')).a.length);
  check('5000 Hz: avisa que o grave passou do limite dele', sides(run(ways(3000, 2000), fix(5000, 'LR24')).a) === 'lp');
  console.log('2) faixas que não se encontram (grave até 1000 Hz, agudo desde 2000 Hz)');
  t = run(ways(1000, 2000), {});
  check(`corte de ${t.r.ways[1].hp.fc} Hz: avisa dos dois lados`, t.r.pairs[0].gap && sides(t.a) === 'hp+lp' && !t.a[0].fixed && !/fixado por você/.test(t.a[0].text));
  console.log('3) busca automática: nunca avisa');
  let n = 0, av = 0; for (const [g, a] of [[3000, 2000], [2500, 1500], [4000, 2500], [2000, 1900]]) for (const asym of [false, true]) for (const limits of [D.PA2, null]) { n++; av += run(ways(g, a), { asym, limits }).a.length; }
  check(`${n} casos, ${av} avisos`, av === 0);
  console.log('4) várias posições');
  const w = ways(3000, 2000), m = await D.designMulti([w, w], { ...o, ...fix(900, 'LR24') });
  check('corte fixado em 900 Hz também avisa', sides(D.cutWarnings(m, w)) === 'hp');
  console.log(ok ? '\ntudo certo' : '\nhá falhas'); process.exit(ok ? 0 : 1);
})();
