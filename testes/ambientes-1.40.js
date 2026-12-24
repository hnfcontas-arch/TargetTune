// Definição do Q, alcance da caixa, conferência acústica, suavização e avisos de sala (versão 1.40.0). Uso: node testes/ambientes-1.40.js
const D = require('../dsp.js'), G = D.GRID, N = G.length, FS = 48000;
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
const at = f => G.findIndex(x => x >= f), max = a => Math.max(...Array.from(a, Math.abs)), dif = (a, b) => a.map((v, i) => v - b[i]), soma = (a, b) => a.map((v, i) => v + b[i]);
const largura = f => { const r = D.filterDb(f, FS), alvo = f.gain / 2; let a = at(f.fc), b = a; while (Math.abs(r[a]) > Math.abs(alvo)) a--; while (Math.abs(r[b]) > Math.abs(alvo)) b++; return (b - a) / D.PPO; };

console.log('1) definição do Q');
const f0 = { type: 'PK', fc: 1000, gain: -9, q: 5 }, f1 = { ...f0, qd: 'sym' };
check('sem marca: Q igual ao digitado', D.effQ(f0) === 5);
check(`marcado: −9 dB com Q 5 equivale a ${D.effQ(f1).toFixed(2)} (esperado 2,98)`, Math.abs(D.effQ(f1) - 5 * 10 ** (-9 / 40)) < 1e-9);
check('o filtro marcado é mais largo, com o mesmo ganho no centro', largura(f1) > 1.4 * largura(f0) && Math.abs(D.filterDb(f1, FS)[at(1000)] + 9) < 0.05);
// forma clássica: corte = inverso do reforço (s² + g·s/Q + 1)/(s² + s/Q + 1)
{ const g = 10 ** (9 / 20), Q = 5, w = 1.05, m = (k) => Math.hypot(1 - w * w, k * w / Q), ref = -20 * Math.log10(m(g) / m(1)), q = D.effQ(f1), A = 10 ** (-9 / 40), r = 20 * Math.log10(Math.hypot(1 - w * w, A * w / q) / Math.hypot(1 - w * w, w / (A * q)));
  check(`bate com a forma analógica clássica (${r.toFixed(3)} e ${ref.toFixed(3)} dB)`, Math.abs(r - ref) < 1e-6); }
const alvo = new Float64Array(N), picos = [{ type: 'PK', fc: 80, gain: 9, q: 6 }, { type: 'PK', fc: 160, gain: 7, q: 8 }, { type: 'PK', fc: 700, gain: 4, q: 3 }], med = D.eqDb(picos, FS);
const S = { fs: FS, fLo: 30, fHi: 12000, maxFilters: 8, maxBoost: 3, overallBoost: 3, maxCut: -12, flatness: 1, allowNarrow: true, varyQ: true };
const A = D.autoEQ(med, alvo, S), B = D.autoEQ(med, alvo, { ...S, qDef: 'sym', qMax: 16 });
check('no padrão, nenhum filtro recebe a marca', A.filters.every(f => !('qd' in f)));
check(`com a outra definição o resultado final é o mesmo (${max(soma(med, D.eqDb(A.filters, FS))).toFixed(2)} e ${max(soma(med, D.eqDb(B.filters, FS))).toFixed(2)} dB)`, B.filters.every(f => f.qd === 'sym') && max(soma(med, D.eqDb(B.filters, FS))) < 1.2);
check('Q digitado respeita o limite do processador', D.autoEQ(med, alvo, { ...S, qDef: 'sym', qMax: 6 }).filters.every(f => f.q <= 6 + 1e-9));
{ const apo = D.exportAPO(B.filters, 0), q = +apo.match(/Q ([\d.]+)/)[1], tx = +D.exportText(B.filters, '').split('\n')[4].trim().split(/\s+/)[4];
  check('Equalizer APO recebe o Q equivalente; a tabela, o Q a digitar', Math.abs(q - D.effQ(B.filters[0])) < 0.006 && Math.abs(tx - B.filters[0].q) < 0.006); }

console.log('2) alcance da caixa não depende do alvo');
const caixa = D.targetShape({ lfCut: 60, lfSlope: 24, hfFall: { slope: 0.5, start: 1000 } }).map(v => v + 70), ops = r => ({ lfCut: 0, lfSlope: 24, hfCut: 0, hfSlope: 24, lfRise: r, hfFall: { slope: 1, start: 1500 }, house: null });
const cortes = [null, { gain: 3, start: 63, end: 250 }, { gain: 6, start: 63, end: 300 }, { gain: 10, start: 25, end: 100 }].map(r => D.fitTarget(caixa, { type: 'full', room: true, opts: ops(r) }));
check(`corte de 60 Hz achado em todos (${cortes.map(c => c.lfCut + ' Hz')})`, cortes.every(c => c.ok && Math.abs(c.lfCut - 60) <= 4 && c.lfCut === cortes[0].lfCut));
{ const r = D.fitTarget(caixa, { type: 'full', room: true, keepFall: true, opts: ops({ gain: 6, start: 63, end: 300 }) }); check('com ambiente escolhido, a queda dos agudos não é recalculada', r.ok && r.hfFall === null && r.lfCut === cortes[0].lfCut); }

console.log('3) conferência antes/depois');
let sem = 7; const rnd = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647 - 0.5; }, ruido = a => D.smooth(Float64Array.from(G, () => a * rnd()), 24), base = soma(caixa, soma(med, ruido(4)));
const F = A.filters, vf = (fl, ganho = 1, extra = null, dt = 0) => D.verifyEq({ db: base, delayMs: 5 }, { db: soma(base, soma(D.eqDb(fl, FS).map(v => v * ganho - 1.5), extra || ruido(1))), delayMs: 5 + dt }, F, FS, [40, 12000]);
let r = vf(F); check(`EQ certo: aplicado, ganho ${r.gain.toFixed(2)}, nível ${r.offset.toFixed(1)} dB, definição mantida`, r.applied && Math.abs(r.gain - 1) < 0.1 && Math.abs(r.offset + 1.5) < 0.2 && r.qd === '' && !r.moved);
r = vf(F.map(f => ({ ...f, qd: 'sym' }))); check(`processador mais largo: reconhecido (${r.rmsBy[''].toFixed(2)} → ${r.rmsBy.sym.toFixed(2)} dB)`, r.qd === 'sym' && r.applied && !r.moved);
r = vf(F, 0); check('EQ desligado: não aplicado', !r.applied);
r = vf(F, 0.5); check(`metade do ganho: ${(r.gain * 100).toFixed(0)}%`, r.applied && r.gain < 0.7);
r = vf(F, 1, null, 1.2); check('atraso diferente: outro lugar', r.moved);
r = vf(F, 1, soma(ruido(1), D.eqDb([{ type: 'PK', fc: 3000, gain: -9, q: 1 }, { type: 'PK', fc: 9000, gain: 7, q: 1 }], FS))); check('resposta muda fora dos filtros: outro lugar', r.moved);

console.log('4) suavização e avisos de sala');
{ const m = D.smooth(base, 'mid'), v = D.smooth(base, 'var'), s = D.smooth(base, 6); check('graves iguais à variável; acima de 400 Hz, 1/6 de oitava', max(dif(m, v).slice(0, at(200) - 1)) === 0 && max(dif(m, s).slice(at(401))) < 1e-9); }
const crit = { fLo: 20, fHi: 15000, minSnr: 30, maxThd: 10, maxRep: 1, cohThr: 0.7, maxSpatial: 5, reflDb: -10, maxRt: 0.6, calLoaded: true, deviceLabel: '', room: { V: 0 } }, plano = new Float64Array(N).fill(75);
const rt = [500, 1000, 2000].map(f => ({ f, t20: 0.5, edt: 0.5, dr: 50, drr: 0, c50: 1 })), as = (db, c, q = {}) => D.assess({ db, source: 'mic', q }, { ...crit, ...c });
let a = as(plano, { minC50: 3 }, { rt }), z = as(plano, {}, { rt });
check('C50 de 1 dB com meta de 3: avisa sem mexer na nota', a.findings.some(f => f.code === 'c50') && a.score === z.score && a.criteria.some(c => /C50/.test(c.name) && c.ok === false));
check('sem meta: nada aparece', !z.findings.some(f => f.code === 'c50') && !z.criteria.some(c => /C50/.test(c.name)));
const vale = soma(plano, D.eqDb([{ type: 'PK', fc: 101, gain: -14, q: 2.5 }], FS)), wall = (db, x) => as(db, { room: { V: 0, wall: x } }).findings.find(f => f.code === 'wall');
check(`parede a 0,85 m: ${wall(vale, 0.85).title}`, /bate/.test(wall(vale, 0.85).title));
check(`parede a 2,5 m: ${wall(vale, 2.5).title}`, /nenhum/.test(wall(vale, 2.5).title));
check('sem distância: nada aparece', !wall(vale, 0));
console.log(ok ? '\nTudo certo.' : '\nHÁ FALHAS.'); process.exit(ok ? 0 : 1);
