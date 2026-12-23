// Repetibilidade por faixa, piso do alvo e filtros sem efeito (versão 1.37.0). Uso: node testes/auto-eq-1.37.js
const D = require('../dsp.js'), G = D.GRID, N = G.length, FS = 48000;
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
const fill = v => new Float64Array(N).fill(v), band = (a, b, x, y) => Float64Array.from(G, f => f >= a && f <= b ? x : y);
const crit = { fLo: 20, fHi: 15000, minSnr: 30, maxThd: 10, maxRep: 1, cohThr: 0.7, maxSpatial: 5, reflDb: -10, maxRt: 0.6, calLoaded: true, deviceLabel: '', room: { V: 0 } };
const avalia = (repStd, snr = fill(60)) => { const a = D.assess({ db: fill(75), source: 'mic', q: { repStd, snr } }, crit); return { a, f: a.findings.find(x => x.code === 'rep'), c: a.criteria.find(x => /Maior faixa/.test(x.name)), med: a.criteria.find(x => /mediana\)/.test(x.name) && /Repet/.test(x.name)) }; };

console.log('1) repetições que diferem em parte da faixa');
let t = avalia(band(480, 2600, 3, 0.05));
check('480–2600 Hz: erro, critério reprovado, embora a mediana passe', t.f.sev === 'err' && t.c.ok === false && t.med.ok === true);
check(`mede a largura (${t.c.value.toFixed(2)} oitavas; esperado 2,44)`, Math.abs(t.c.value - Math.log2(2600 / 480)) < 0.05);
check('a nota cai pelo menos 18 pontos a mais que com um simples alerta', avalia(band(1000, 1200, 3, 0.05)).a.score - t.a.score >= 18);
t = avalia(band(1000, 1200, 3, 0.05)); check('1000–1200 Hz (0,26 oitava): só alerta', t.f.sev === 'warn' && t.c.ok === true);
t = avalia(fill(0.1)); check('repetições iguais: nada', !t.f && t.c.ok === true && t.c.value === 0);
t = avalia(band(20, 40, 5, 0.05), band(20, 40, 5, 60)); check('20–40 Hz dentro do ruído: não reprova', t.f.sev === 'warn' && t.c.ok === true);
t = avalia(Float64Array.from(G, f => f >= 480 && f <= 2600 && !(f > 1000 && f < 1080) ? 3 : 0.05)); check('uma falha curta no meio não divide a faixa', t.c.value > 2.3 && t.f.sev === 'err');
check('uma repetição só: não medido', D.assess({ db: fill(75), source: 'mic', q: { snr: fill(60) } }, crit).criteria.find(x => /Maior faixa/.test(x.name)).ok === null);

console.log('2) piso do alvo');
for (const [fc, sl] of [[66, 48], [80, 24], [97, 36], [60, 12]]) { const o = { lfCut: fc, lfSlope: sl }, f = D.targetFloor(o), v = D.targetShape(o)[Math.round(Math.log2(f / 10) * D.PPO)]; check(`corte ${fc} Hz, ${sl} dB/oit: alvo a ${v.toFixed(1)} dB em ${f.toFixed(1)} Hz`, Math.abs(v + 6) < 0.4); }
check('alvo sem corte: 0', D.targetFloor({ lfCut: 0, lfSlope: 24 }) === 0 && D.targetFloor({}) === 0);
const alvo = D.targetShape({ lfCut: 66, lfSlope: 48 }).map(v => v + 75), S = { fs: FS, fLo: 20, fHi: 12000, maxFilters: 8, maxBoost: 3, overallBoost: 3, maxCut: -12, flatness: 1, allowNarrow: true, varyQ: true, restrictToCrossings: true };
const picos = [{ type: 'PK', fc: 78, gain: 7, q: 8 }, { type: 'PK', fc: 132, gain: 8, q: 5 }, { type: 'PK', fc: 3000, gain: 4, q: 2 }], res = D.eqDb([{ type: 'PK', fc: 42, gain: 16, q: 12 }], FS), e0 = D.eqDb(picos, FS);
const med = Float64Array.from(alvo, (v, i) => v + e0[i] + res[i]), piso = D.targetFloor({ lfCut: 66, lfSlope: 48 });
const sem = D.autoEQ(med, alvo, S), com = D.autoEQ(med, alvo, { ...S, floor: piso });
check(`sem o piso havia filtro abaixo dele (${sem.filters.filter(f => f.fc < piso).map(f => f.fc.toFixed(0) + ' Hz')})`, sem.filters.some(f => f.fc < piso));
check(`com o piso não há (faixa desde ${com.range[0].toFixed(0)} Hz)`, com.filters.length > 0 && !com.filters.some(f => f.fc < piso) && com.range[0] >= piso);
check('os picos de 78, 132 e 3000 Hz continuam corrigidos', [78, 132, 3000].every(p => com.filters.some(f => f.gain < -2 && Math.abs(Math.log2(f.fc / p)) < 0.1)));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
check('piso abaixo da faixa pedida: resultado idêntico', igual(D.autoEQ(med, alvo, { ...S, fLo: 70 }), D.autoEQ(med, alvo, { ...S, fLo: 70, floor: piso })));
check('piso acima de meia faixa é ignorado (sub cortado perto do limite)', igual(D.autoEQ(med, alvo, { ...S, fHi: 110 }), D.autoEQ(med, alvo, { ...S, fHi: 110, floor: piso })));

console.log('3) filtros sem efeito');
let s = 7; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); let n = 0, fracos = 0, cheios = 0;
for (let k = 0; k < 12; k++) { // respostas irregulares, como a de uma sala
  const L = Array.from({ length: 14 }, () => { const g = rnd() * 14 - 8; return { type: 'PK', fc: 60 * Math.pow(200, rnd()), gain: g, q: 1 + rnd() * 8 }; }), m = D.eqDb(L, FS).map(v => v + 75);
  const r = D.autoEQ(D.smooth(m, 'var'), fill(75), { ...S, fLo: 40, maxFilters: 12 }); n += r.filters.length; cheios += r.filters.length > 0; fracos += r.filters.filter(f => Math.abs(f.gain) < 0.5).length;
}
check(`${n} filtros em 12 respostas, ${fracos} com menos de 0,5 dB`, cheios === 12 && fracos === 0);
console.log(ok ? '\ntudo certo' : '\nhá falhas'); process.exit(ok ? 0 : 1);
