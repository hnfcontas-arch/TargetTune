// Vias: chegada do som (vazamento da referência, instantes impossíveis), corte do subwoofer e via que já vem filtrada.
// Uso: node testes/vias-tempo-sub.js   (tudo simulado; sai com erro se algum teste falhar)
const D = require('../dsp.js'), G = D.GRID, N = G.length, FS = 48000, X = D.xoSections;
let bad = 0, sd = 7; const ok = (c, t) => { console.log(`  ${c ? 'ok   ' : 'FALHA'} ${t}`); if (!c) bad++; };
const u = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
const filt = (x, secs) => { let y = Float64Array.from(x); for (const c of secs) { let a = 0, b = 0; y = y.map(v => { const o = c.b0 * v + a; a = c.b1 * v - c.a1 * o + b; b = c.b2 * v - c.a2 * o; return o; }); } return y; };
// resposta ao impulso circular: som direto em 24 ms + cauda da sala, filtrada pela via, mais vazamento da referência no instante lag
const LEN = 1 << 17, AT = 1160;
function ir({ secs = [], leak = 0, lag = 0, room = 0.15, at = AT, noise = 0 }) {
  const x = new Float64Array(LEN); x[at] = 1; for (let i = at + 200; i < at + 24000; i++) x[i] += room * gauss() * Math.exp(-(i - at) / FS / 0.15) * 0.3;
  const y = filt(x, secs); if (leak) y[(lag + LEN) % LEN] += leak; if (noise) for (let i = 0; i < LEN; i++) y[i] += noise * gauss(); return y;
}
const pico = y => y.reduce((m, v) => Math.max(m, Math.abs(v)), 0), ms = i => (i / FS * 1000).toFixed(2);
const grave = [...X('HP', 'BW12', 35, FS), ...X('LP', 'LR24', 120, FS)], medio = [...X('HP', 'LR24', 120, FS), ...X('LP', 'LR24', 1500, FS)], agudo = X('HP', 'LR24', 1500, FS);

console.log('1) a chegada não é o vazamento da referência');
for (const [n, secs] of [['grave', grave], ['médio', medio], ['agudo', agudo]]) for (const lag of [0, -5]) {
  const limpa = ir({ secs }), y = limpa.slice(), i0 = D.arrivalIndex(limpa, FS); y[(lag + LEN) % LEN] += pico(limpa) * 1.5; const i = D.arrivalIndex(y, FS);
  ok(Math.abs(i - i0) <= 2 && i >= AT - 5, `${n}, vazamento em ${lag} amostras: chegada em ${ms(i)} ms (sem vazamento: ${ms(i0)} ms)`);
}
{ const y = ir({ secs: agudo, leak: pico(ir({ secs: agudo })) * 1.5 }), a = D.arrivalInfo && D.arrivalInfo(y, FS); ok(a && a.leak && a.out === null, 'o vazamento fica anotado e não conta como instante impossível'); }

console.log('2) o que chega mesmo perto de zero continua valendo');
{ const y = ir({ at: 0, room: 0, secs: [...X('HP', 'BW24', 30, FS), D.biquad('PK', 100, 6, 2, FS)] }); ok(D.arrivalIndex(y, FS) <= 1, 'medição elétrica (cabo do processador à placa): 0 ms'); }
{ const y = ir({ at: 30, room: 0.1 }); ok(Math.abs(D.arrivalIndex(y, FS) - 30) <= 1, 'microfone a 21 cm da caixa, com referência por cabo: 0,63 ms'); }
{ const y = ir({ secs: agudo, noise: 1e-4 }); ok(Math.abs(D.arrivalIndex(y, FS) - AT) <= 3, 'via normal, sem vazamento: igual a antes'); }

console.log('3) instante impossível é denunciado e o cálculo é recusado');
for (const lag of [-34641, 70000]) {
  const y = ir({ secs: medio, leak: pico(ir({ secs: medio })) * 3, lag }), a = D.arrivalInfo ? D.arrivalInfo(y, FS) : {};
  ok(Math.abs(D.arrivalIndex(y, FS) - AT) <= 60 && a.out !== null && a.out !== undefined, `pico em ${ms(lag)} ms: chegada em ${ms(D.arrivalIndex(y, FS))} ms e aviso`);
}
const tf = (q, pk = AT, source = 'mic') => D.timeFault ? D.timeFault({ source, fs: FS, cx: { pk }, q }) : undefined;
ok(tf({ jitterMs: 0.04 }) === null && tf({ jitterMs: 0 }) === null, 'repetições que concordam: aceita');
ok(tf({ jitterMs: 28.1 }) === 'rep', 'repetições 28 ms diferentes: recusa');
ok(tf({ jitterMs: 0 }, 1048571) === 'out' && tf({ jitterMs: 0, arr: { leak: false, out: -722 } }) === 'out', 'pico fora do possível, inclusive em projeto antigo (21.845 ms): recusa');
ok(tf(undefined, 1e6, 'file-cx') === null, 'arquivo importado não passa por esta regra');

console.log('4) via que já vem filtrada pelo processador');
const db = secs => (h => Float64Array.from(h.re, (r, i) => 20 * Math.log10(Math.hypot(r, h.im[i]) + 1e-9)))(D.sectionsCx(secs, FS, G));
const pf = (secs, lado, band = [15, 22000]) => D.preFiltered ? D.preFiltered(db(secs), band, lado) : null;
const LP = { lp: true }, HP = { hp: true };
for (const t of ['LR24', 'BW24', 'LR48']) { const r = pf(X('LP', t, 120, FS), LP); ok(r && r.length === 1 && r[0].side === 'lp' && r[0].fc > 95 && r[0].fc < 150, `passa-baixas ${t} em 120 Hz: ${r && r[0] ? `${r[0].fc.toFixed(0)} Hz, ${r[0].slope.toFixed(0)} dB/oit` : 'não achou'}`); }
{ const r = pf(X('HP', 'LR24', 2000, FS), HP, [1000, 22000]); ok(r && r.length === 1 && r[0].side === 'hp', 'passa-altas LR24 em 2 kHz no agudo'); }
ok(pf([...X('LP', 'BW12', 250, FS), D.biquad('PK', 45, 3, 2, FS)], LP)?.length === 0, 'sub com a queda natural do falante (12 dB/oit): sem aviso');
ok(pf([...X('LP', 'BW12', 3000, FS), D.biquad('PK', 4200, 7, 3, FS)], LP)?.length === 0, 'grave com ressonância do cone: sem aviso');
ok(pf(X('HP', 'BW12', 900, FS), HP, [500, 22000])?.length === 0, 'tweeter com a queda natural: sem aviso');
ok(pf([...X('LP', 'LR24', 120, FS)], {})?.length === 0, 'ponta que não cruza com outra via não é examinada');

console.log('5) corte do subwoofer');
{ const plana = () => ({ re: new Float64Array(N).fill(1), im: new Float64Array(N), pk: 0, fs: FS });
  const w = [{ name: 'Sub', kind: 'sub', ...plana(), safeLo: 20, safeHi: 120 }, { name: 'Médio-grave', kind: 'woofer', ...plana(), safeLo: 60, safeHi: 3000 }];
  const r = D.designCrossover(w, { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], delayRange: 5, allowInvert: true, peqMax: 0, maxBoost: 3, eqFs: FS, fixed: [], limits: null }, G), p = r.pairs[0];
  ok(!p.gap && p.lpFc >= 60 && p.lpFc <= 121 && !D.cutWarnings(r, w).length, `sub (20–120 Hz) + médio-grave (60 Hz): corte em ${p.lpFc.toFixed(0)} Hz, sem aviso`); }
console.log('6) nível entre as vias');
{ const cx = (secs, g) => { const h = D.sectionsCx(secs, FS, G), k = 10 ** (g / 20); return { re: h.re.map(v => v * k), im: h.im.map(v => v * k) }; };
  const v = D.wayLevels([[{ ...cx([...X('HP', 'BW12', 30, FS), ...X('LP', 'LR48', 120, FS)], -12), safeLo: 30, safeHi: 1200 }, { ...cx(X('HP', 'LR24', 120, FS), -15), safeLo: 250, safeHi: 6000 }]], new Float64Array(N), G);
  ok(Math.abs(v[0] + 12) < 2 && Math.abs(v[1] + 15) < 0.5, `sub filtrado em 120 Hz com faixa de 30 a 1200 Hz: ${v[0].toFixed(1)} dB (real −12); médio ${v[1].toFixed(1)} dB (real −15)`); }
console.log(bad ? `\n${bad} FALHA(S)` : '\ntudo certo'); process.exit(bad ? 1 : 0);
