// Diagnóstico da medição: causa certa, conselho coerente e perda calculada pela própria nota (versão 1.45.0). Uso: node testes/diagnostico-1.45.js
const D = require('../dsp.js'), G = D.GRID, N = G.length;
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
const crit = { fLo: 20, fHi: 300, minSnr: 30, maxThd: 10, maxRep: 1, cohThr: 0.7, maxSpatial: 5, reflDb: -10, maxRt: 0.6, calLoaded: true, deviceLabel: '', room: { V: 0 } };
const cte = v => new Float64Array(N).fill(v), por = f => Float64Array.from(G, f), dg = (m, c) => D.diagnose(m, { ...crit, ...c });
const base = { snr: cte(60), thdR: cte(60), repStd: cte(0.1), jitterMs: 0, peakIn: -12, delayMs: 5, reflections: [], T: 3, reps: 2 };
const med = (q = {}, o = {}) => ({ db: cte(75), source: 'mic', band: [15, 22000], q: { ...base, ...q }, ...o });
const item = (d, k) => d.items.find(i => i.code === k), txt = i => i.steps.join(' ');

console.log('1) medição boa');
let d = dg(med()); check(`nada a corrigir (nota ${d.score})`, d.score === 100 && d.best === 100 && !d.items.length);

console.log('2) ruído');
d = dg(med({ snr: cte(20), peakIn: -24 })); let s = item(d, 'snr');
check(`faltam 10 dB: manda subir 10 dB (${s.steps[0].slice(0, 45)})`, /uns 10 dB/.test(s.steps[0]));
check('sweep de 12 s com 4 repetições: 9 dB', /cerca de 9 dB/.test(txt(s)) && s.act.k === 'sweep' && s.act.T === 12 && s.act.reps === 4);
check('com a causa resolvida a nota estimada é a de uma medição sem ela', d.best === D.assess(med({ peakIn: -24 }), crit).score);
check(`a perda é a diferença entre as duas notas (${s.gain})`, s.gain === Math.round(100 - (100 * (0.4 + 0.6 * D.assess(med({ snr: cte(20) }), crit).coverage) - 25 - 7)));
d = dg(med({ snr: cte(20), peakIn: -7 })); check('sem folga na entrada, não manda só subir o volume', /já está perto do limite/.test(txt(item(d, 'snr'))));
d = dg(med({ snr: cte(20), peakIn: -24, thdR: cte(10) }), {}); // distorção medida onde há ruído não conta
check('distorção abaixo do ruído não vira causa', !item(d, 'thd'));
d = dg(med({ snr: por(f => f < 60 ? 20 : 60), thdR: por(f => f > 100 ? 10 : 60), peakIn: -24 }));
check('com distorção, nunca manda subir o volume', item(d, 'thd') && !/Suba o volume/.test(txt(item(d, 'snr'))) && /Não suba/.test(txt(item(d, 'snr'))));
d = dg(med({ snr: cte(20), T: 12, reps: 4 })); check('sweep já no máximo: não sugere outro', !/Use sweep/.test(txt(item(d, 'snr'))) && !item(d, 'snr').act);
d = dg(med({ snr: cte(20), T: undefined, reps: undefined })); check('medição antiga, sem duração guardada: não inventa', !/Use sweep/.test(txt(item(d, 'snr'))));

console.log('3) caixa que não desce');
const fc = 55, desce = por(f => 75 - 48 * Math.max(0, Math.log2(fc / f)));
d = dg(med({ snr: por(f => 60 - 48 * Math.max(0, Math.log2(fc / f))) }, { db: desce })); s = item(d, 'snr');
check(`sugere começar a faixa onde a caixa responde (${s.act && s.act.lo} Hz)`, s.act && s.act.k === 'range' && s.act.lo >= 30 && s.act.lo <= fc);
check('não pede silêncio nem volume por isso', !/ventilador|ar-condicionado|Suba/.test(txt(s)));
{ const m = med({ snr: por(f => 60 - 48 * Math.max(0, Math.log2(fc / f))) }, { db: desce }), n = D.assess(m, { ...crit, fLo: s.act.lo }); check(`a nota na faixa sugerida é de verdade (${d.score} → ${n.score})`, n.score > d.score && !n.findings.some(f => f.code === 'snr')); }
d = dg(med({ snr: por(f => f < 60 ? 15 : 60) })); check('caixa responde e há ruído grave: pede silêncio, não muda a faixa', item(d, 'snr').act.k !== 'range' && /ar-condicionado/.test(txt(item(d, 'snr'))));

console.log('4) quase sem sinal');
d = dg(med({ snr: cte(2), thdR: cte(5), repStd: cte(6), jitterMs: 40, peakIn: -45, arr: { out: 1500, leak: false } }));
check(`o primeiro item é o sinal que não chega, sem nota estimada (${d.items.map(i => i.code)})`, d.items[0].code === 'snr' && /não chega/.test(d.items[0].title) && d.best === null && !['thd', 'rep', 'jit', 'time'].some(k => item(d, k)));

console.log('5) ordem e o que é da sala');
const rt = [500, 1000].map(f => ({ f, t20: 1.4, edt: 1.4, dr: 50, drr: 0, c50: 1 }));
d = dg(med({ peakIn: -0.2, rt, snr: cte(25) })); check(`saturação primeiro, sala por último (${d.items.map(i => i.code)})`, d.items[0].code === 'clip' && d.items[d.items.length - 1].onde === 'sala');
d = dg(med({ rt })); check(`só a sala: a nota estimada não sobe (${d.score} → ${d.best})`, d.score === d.best && d.items.every(i => i.onde === 'sala'));
check('RT60 que não deu para calcular não vira causa', !item(dg(med({ rt: rt.map(b => ({ ...b, t20: null, edt: null })) })), 'rt'));
d = dg(med({ reflections: [{ ms: 1.4, m: 0.48, db: -3, notch: 357 }] })); check('reflexão curta: procura mesa ou encosto', /mesa/.test(txt(item(d, 'refl'))) && item(d, 'refl').gain === 7);

console.log('6) tempo real');
const coh = f => med({ snr: undefined, thdR: undefined, repStd: undefined, reflections: undefined, peakIn: -20 }, { coh: por(f) });
d = dg(coh(f => f > 2000 ? 0.2 : 0.95), { cohWide: true }); check('coerência cai nos agudos: Delay finder', item(d, 'coh').act.k === 'delay' && /atraso/.test(item(d, 'coh').why));
d = dg(coh(f => f < 250 ? 0.3 : 0.95), { cohWide: true }); check('coerência ruim nos graves: não culpa o atraso', !item(d, 'coh').act && !/Delay finder/.test(txt(item(d, 'coh'))));

console.log('7) gravação que não vale como medição');
const cod = (m, c) => { const a = D.assess(m, { ...crit, ...c }), g = dg(m, c); return { a, g, k: g.items.map(i => i.code) }; };
let r = cod(med({ snr: cte(40), peakIn: -78, delayMs: 0 })); check(`pico de −78 dBFS: nota 0 e só esse item (${r.k})`, r.a.score === 0 && r.g.best === null && r.k.join() === 'mute' && r.g.items[0].act.k === 'levels');
check('som no instante zero e fraco: vazamento', D.captureFault(med({ peakIn: -43, delayMs: 0, arr: { out: null, leak: false } })) === 'mute');
check('se outra repetição teve atraso de verdade, houve som', D.captureFault(med({ peakIn: -46, delayMs: 0, jitterMs: 24, arr: { out: null, leak: false } })) === null);
check('microfone colado na caixa (forte) continua valendo', D.captureFault(med({ peakIn: -10, delayMs: 0.03, arr: { out: null, leak: false } })) === null);
check('medição fraca, mas com atraso de verdade, continua valendo', D.captureFault(med({ peakIn: -47, delayMs: 27 })) === null);
r = cod(med({ snr: cte(1), repStd: cte(35), jitterMs: 168, peakIn: -32, delayMs: 200, arr: { out: 2800, leak: false } })); check(`repetição sem referência: culpa a referência, não o microfone (${r.k})`, r.a.score === 0 && r.k.join() === 'noref' && !/\+48V/.test(txt(r.g.items[0])));
check('repetições diferentes com bom sinal não são falta de referência', D.captureFault(med({ repStd: cte(35) })) === null);

console.log('8) sweep presente na referência');
{ const fs = 48000; let sd = 3; const rnd = () => { let v = 0; for (let i = 0; i < 6; i++) { sd = (sd * 16807) % 2147483647; v += sd / 2147483647 - 0.5; } return v; };
  for (const [f1, f2] of [[15, 22000], [15, 2000], [1000, 22000]]) {
    const sw = D.logSweep(fs, 3, f1, f2), n = sw.length + fs * 2, gr = (g, ru, filt) => { let x = Float64Array.from({ length: n }, (_, i) => g * (sw[i - 17000] || 0) + ru * rnd()); if (filt) { let a = 0, b = 0; x = x.map(v => { a += 0.0131 * (v - a); b += 0.0131 * (a - b); return b; }); } return x; };
    const v = [gr(0.5, 0.0005), gr(0.05, 0.02), gr(0.5, 0.0005, true), gr(0, 0.002)].map(x => D.refRatio(x, sw, fs));
    check(`${f1} a ${f2} Hz: cabo bom ${v[0].toFixed(2)}, com muito ruído ${v[1].toFixed(2)}, filtrado em 100 Hz ${v[2].toFixed(2)}, só ruído ${v[3].toFixed(2)}`, v[0] > 0.8 && v[1] > 0.3 && (f1 > 100 || v[2] > 0.3) && v[3] < 0.15); } }

console.log('9) coerência baixa com o atraso certo');
const fase = (ms, ru = 0) => { let sd = 5; const a = () => { sd = (sd * 16807) % 2147483647; return (sd / 2147483647 - 0.5) * 2 * ru; }, w = Array.from(G, f => -2 * Math.PI * f * ms / 1000 + a()); return { re: Float64Array.from(w, Math.cos), im: Float64Array.from(w, Math.sin) }; };
const cai = ms => ({ ...coh(f => f > 500 ? 0.15 : 0.6), phase: ms }), it = (p, c) => item(dg(cai(p), { cohWide: true, ...c }), 'coh');
let i9 = it(fase(0, 1.2), { direto: { nome: 'Palco', drr: -16 } }); check('fase alinhada e irregular: distância, sem mandar ao Delay finder', /2 ou 3 m/.test(txt(i9)) && !i9.act && /"Palco".*16 dB/.test(i9.why));
i9 = it(fase(0)); check('fase alinhada e lisa: ruído', /ruído/.test(i9.why) && !i9.act);
i9 = it(fase(5)); check(`atraso errado: diz de quanto (${i9.why})`, /5,0 ms/.test(i9.why) && i9.act.k === 'delay');
i9 = it(fase(0, 3.14)); check('fase sem padrão: Delay finder', i9.act.k === 'delay');
check('o aviso ao vivo segue a mesma regra', D.cohAlert(cai().coh, 0.7, G, 40, 16000, fase(0)).cause === 'sala' && D.cohAlert(cai().coh, 0.7, G, 40, 16000, fase(5)).cause === 'delay');

console.log('10) microfone no mesmo lugar');
{ const sala = (ms, ecos) => ({ ...med({ delayMs: ms }), delayMs: ms, cx: (() => { const re = new Float64Array(N), im = new Float64Array(N); for (let k = 0; k < N; k++) { re[k] = 1; for (const [t, g] of ecos) { re[k] += g * Math.cos(2 * Math.PI * G[k] * t / 1000); im[k] -= g * Math.sin(2 * Math.PI * G[k] * t / 1000); } } return { re, im }; })() });
  const e = [[4.9, 0.8], [7.3, 0.3], [17.3, 0.35]], a = sala(34.396, e), b = sala(34.396, e.map(([t, g]) => [t, g * 0.97])), c2 = sala(34.396, [[4.2, 0.8], [8.1, 0.4], [15, 0.35]]), d2 = sala(33.5, e);
  check('mesmo atraso e mesmas reflexões: mesmo lugar', D.samePlace(a, b)); check('mesmo atraso, reflexões diferentes: outro lugar', !D.samePlace(a, c2)); check('atraso diferente: outro lugar', !D.samePlace(a, d2)); check('sem fase guardada: não afirma', !D.samePlace(med(), med()));
  const m = { ...med(), source: 'avg', spatialStd: cte(1), positions: 3, same: [['P3', 'P4']] }, x = item(dg(m), 'same'); check(`a média com lugar repetido avisa e perde ${x && x.gain} pontos`, x && x.gain === 7 && /P3, P4/.test(x.why)); check('média sem repetição não avisa', !item(dg({ ...m, same: [] }), 'same')); }
console.log(ok ? '\nTudo certo.' : '\nHÁ FALHAS.'); process.exit(ok ? 0 : 1);
