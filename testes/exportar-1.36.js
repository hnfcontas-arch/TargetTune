// FIR, arquivo do Smaart, caixa de 1 via e nível entre vias (versão 1.36.0). Uso: node testes/exportar-1.36.js
const D = require('../dsp.js'), G = D.GRID, N = G.length, FS = 48000, X = D.xoSections;
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
const cx = s => D.sectionsCx(s, FS, G), at = f => G.findIndex(g => g >= f);
const o = { target: new Float64Array(N), slopes: ['LR24', 'LR48', 'BW24', 'LR12'], allowInvert: true, peqMax: 4, maxBoost: 3, eqFs: FS, fixed: [], limits: D.PA2, delayRange: 5 };
(async () => {
  console.log('1) FIR com a mesma fase dos filtros');
  const eq = [[45, -8, 6], [120, -5, 3], [900, 2, 1]].map(([f, g, q]) => D.biquad('PK', f, g, q, FS));
  let r = D.makeFir({ secs: eq, fs: FS });
  check(`EQ de sala: ${r.taps} coeficientes, diferença máx. ${r.err.toFixed(3)} dB`, r.err <= 0.1 && r.latencyMs === 0);
  { const F = cx(eq); let e = 0; for (const f of [30, 45, 60, 120, 500, 900, 5000]) { const w = 2 * Math.PI * G[at(f)] / FS; let a = 0, b = 0; r.h.forEach((v, n) => { a += v * Math.cos(w * n); b -= v * Math.sin(w * n); }); let d = (Math.atan2(b, a) - Math.atan2(F.im[at(f)], F.re[at(f)])) * 180 / Math.PI; d -= 360 * Math.round(d / 360); e = Math.max(e, Math.abs(d)); }
    check(`fase igual à dos filtros (diferença máx. ${e.toFixed(2)}°)`, e < 1.5); }
  r = D.makeFir({ secs: eq, fs: FS, taps: 512 }); check(`poucos coeficientes: a diferença é informada (${r.err.toFixed(1)} dB em ${r.fErr.toFixed(0)} Hz)`, r.err > 1 && r.fErr < 200);
  for (const [t, s] of [['passa-altas do agudo', X('HP', 'LR24', 2400, FS)], ['passa-faixa do médio', [...X('HP', 'LR24', 300, FS), ...X('LP', 'LR24', 2400, FS)]], ['passa-baixas do sub', X('LP', 'LR48', 80, FS)]]) { r = D.makeFir({ secs: s, fs: FS }); check(`${t}: ${r.taps} coeficientes, ${r.err.toFixed(3)} dB`, r.err <= 0.1); }
  r = D.makeFir({ secs: eq, gain: -4, fs: FS }); check(`ganho de −4 dB entra no filtro (${D.firDb(r.h, FS, [10000])[0].toFixed(2)} dB em 10 kHz)`, Math.abs(D.firDb(r.h, FS, [10000])[0] + 4) < 0.1);
  console.log('2) FIR de fase linear');
  r = D.makeFir({ secs: eq, fs: FS, phase: 'lin' }); let as = 0; for (let i = 1; i < r.taps / 2; i++) as = Math.max(as, Math.abs(r.h[r.taps / 2 - i] - r.h[r.taps / 2 + i]));
  check(`${r.taps} coeficientes, ${r.err.toFixed(3)} dB, simétrico, atraso de ${r.latencyMs.toFixed(1)} ms`, r.err <= 0.1 && as < 1e-9 && Math.abs(r.latencyMs - r.taps / 96) < 1e-9);
  console.log('3) arquivos do FIR');
  const w = new DataView(D.firWav(r.h, 96000)), str = (a, n) => String.fromCharCode(...Array.from({ length: n }, (_, i) => w.getUint8(a + i)));
  check('WAV: cabeçalho, float de 32 bits, mono, 96 kHz e tamanho', str(0, 4) === 'RIFF' && str(8, 8) === 'WAVEfmt ' && w.getUint16(20, true) === 3 && w.getUint16(22, true) === 1 && w.getUint32(24, true) === 96000 && w.getUint32(4, true) === w.byteLength - 8 && w.getUint32(54, true) === r.taps * 4);
  check('WAV, binário e texto trazem os mesmos coeficientes', [0, r.taps / 2, r.taps - 1].every(i => Math.abs(w.getFloat32(58 + 4 * i, true) - r.h[i]) < 1e-6 && Math.abs(new DataView(D.firBin(r.h)).getFloat32(4 * i, true) - r.h[i]) < 1e-6 && Math.abs(+D.firTxt(r.h).split('\n')[i] - r.h[i]) < 1e-6));
  console.log('4) arquivo do Smaart: gravar e ler de volta');
  const F = cx([...X('HP', 'BW24', 60, FS), ...X('LP', 'BW12', 9000, FS)]), db = Float64Array.from(D.cxDb(F.re, F.im)), coh = Float64Array.from(G, f => f < 100 ? 0.49 : 0.9), txt = D.exportSmaart('Caixa\tA', db, { phase: F, coh });
  const p = D.parseSmaart(txt), t = D.smaartToGrid(p.traces[0]); let ed = 0, ep = 0; for (let i = at(40); i < at(14000); i++) { ed = Math.max(ed, Math.abs(t.db[i] - db[i])); let d = (Math.atan2(t.phase.im[i], t.phase.re[i]) - Math.atan2(F.im[i], F.re[i])) * 180 / Math.PI; d -= 360 * Math.round(d / 360); ep = Math.max(ep, Math.abs(d)); }
  check(`magnitude e fase voltam iguais (${ed.toFixed(3)} dB, ${ep.toFixed(2)}°)`, ed < 0.05 && ep < 0.5 && p.type === 'tf' && p.traces[0].name === 'Caixa A');
  check('coerência volta igual', Math.abs(t.coh[at(80)] - 0.49) < 0.01 && Math.abs(t.coh[at(1000)] - 0.9) < 0.01);
  const L = txt.split('\r\n'); check('4 colunas com TAB em todas as linhas de dados', L.slice(1, -1).every(l => l.split('\t').length === 4));
  { const one = { re: new Float64Array(N).fill(1), im: new Float64Array(N) }, q = D.parseSmaart(D.exportSmaart('d', new Float64Array(N), { phase: one, shift: 0.001 })).traces[0], i = q.f.findIndex(f => f >= 100); check(`atraso de 1 ms vira ${q.ph[i].toFixed(1)}° em ${q.f[i].toFixed(1)} Hz`, Math.abs(q.ph[i] + 0.36 * q.f[i]) < 0.02); }
  check('sem fase: só frequência e magnitude', D.exportSmaart('x', db).split('\r\n')[1].split('\t').length === 2);
  console.log('5) caixa de 1 via');
  const c1 = cx([...X('HP', 'BW24', 70, FS), D.biquad('PK', 400, 5, 2, FS)]), full = d => [{ name: 'Caixa', kind: 'full', ...c1, pk: d, fs: FS, safeLo: 50, safeHi: 18000 }];
  let a = D.designCrossover(full(0), o); const flat0 = (() => { const v = D.smooth(D.cxDb(c1.re, c1.im), 6, G); let s = 0, n = 0; for (let i = at(100); i < at(16000); i++) { s += v[i] ** 2; n++; } return Math.sqrt(s / n); })();
  check(`calcula sem corte, delay nem ganho; planura de ${flat0.toFixed(2)} para ${a.flatness.toFixed(2)} dB`, !a.pairs.length && !a.ways[0].hp && !a.ways[0].lp && a.ways[0].gain === 0 && a.ways[0].delayMs === 0 && a.ways[0].peq.length > 0 && a.flatness < flat0);
  a = D.designCrossover([{ ...full(0)[0], protect: { type: 'BW24', fc: 60 } }], o); check('com passa-altas de proteção de 60 Hz', a.ways[0].hp.fc === 60);
  const m = await D.designMulti([full(0), full(3), full(5)], o); check('três posições', m.multi.n === 3 && !m.pairs.length && Number.isFinite(m.multi.media));
  for (const z of [a, m]) check('explicações e folhas sem falhas', !/undefined|NaN|outras vias|via mais/.test([JSON.stringify(D.explainXover(z, {}, G)), D.exportPA2Xover(z, 'x'), D.exportProcXover(z, D.PROCESSORS.minidsp24hd || Object.values(D.PROCESSORS)[2], 'x'), D.exportXoverText(z, 'x'), D.exportXoverCamilla(z)].join()));
  console.log('6) nível entre as vias');
  const g = (z, d) => { const k = 10 ** (d / 20); return { re: z.re.map(v => v * k), im: z.im.map(v => v * k) }; }, gr = cx(X('LP', 'BW12', 5000, FS)), ag = cx(X('HP', 'BW12', 600, FS));
  const ways = [{ name: 'Grave', kind: 'woofer', ...gr, pk: 0, fs: FS, safeLo: 30, safeHi: 3000 }, { name: 'Agudo', kind: 'tweeter', ...g(ag, 6), pk: 0, fs: FS, safeLo: 2000, safeHi: 20000 }], lv = D.wayLevels([ways], o.target), rs = D.designCrossover(ways, { ...o, limits: null });
  check(`agudo 6 dB acima: medido ${(lv[1] - lv[0]).toFixed(1)} dB`, Math.abs(lv[1] - lv[0] - 6) < 0.5);
  check('mesmo valor que o ganho calculado', Math.abs((lv[0] - lv[1]) - (rs.ways[1].gain - rs.ways[0].gain)) < 1e-9);
  console.log(ok ? '\ntudo certo' : '\nhá falhas'); process.exit(ok ? 0 : 1);
})();
