/* TargetTune — núcleo DSP (independente de navegador; também roda em Node para testes).
 * Implementação própria: FFT, sweep exponencial, deconvolução, suavização fracionária de oitava,
 * curva-alvo, biquads RBJ e otimizador de EQ paramétrico (alocação gulosa + Levenberg–Marquardt). */
(function (root) {
  'use strict';

  // ---------- FFT radix-2 (in-place) ----------
  function fft(re, im, inverse) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inverse ? 2 : -2) * Math.PI / len;
      const wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  const nextPow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };

  // ---------- Grade logarítmica ----------
  const PPO = 96; // pontos por oitava
  function logGrid(f1 = 10, f2 = 24000, ppo = PPO) {
    const n = Math.floor(Math.log2(f2 / f1) * ppo) + 1, f = new Float64Array(n);
    for (let i = 0; i < n; i++) f[i] = f1 * Math.pow(2, i / ppo);
    return f;
  }
  const GRID = logGrid();

  // ---------- Sinais ----------
  function logSweep(fs, seconds, f1 = 20, f2 = 20000) {
    f2 = Math.min(f2, fs * 0.48);
    const n = Math.round(fs * seconds), L = seconds / Math.log(f2 / f1), x = new Float32Array(n);
    const fadeIn = Math.round(fs * 0.02), fadeOut = Math.round(fs * 0.005);
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      let v = Math.sin(2 * Math.PI * f1 * L * (Math.exp(t / L) - 1));
      if (i < fadeIn) v *= 0.5 - 0.5 * Math.cos(Math.PI * i / fadeIn);
      if (i > n - fadeOut) v *= 0.5 - 0.5 * Math.cos(Math.PI * (n - i) / fadeOut);
      x[i] = v;
    }
    return x;
  }
  // Ruído rosa periódico (loop perfeito), banda 20 Hz – 20 kHz, com pico em −3 dBFS (RMS perto de −17 dBFS; o sweep tem −3).
  function pinkNoise(fs, n = 1 << 18, seed = 12345) {
    let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let k = 1; k < n / 2; k++) {
      const f = k * fs / n; if (f < 20 || f > 20000) continue;
      const a = 1 / Math.sqrt(f), ph = 2 * Math.PI * rnd();
      re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); re[n - k] = re[k]; im[n - k] = -im[k];
    }
    fft(re, im, true);
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(re[i]));
    const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = re[i] / pk * Math.SQRT1_2;
    return out;
  }

  // Ruído em banda (gerador): espectro rosa só entre as bordas da faixa, periódico (loop perfeito, ~10 s) e com o mesmo RMS (−18 dBFS) em qualquer frequência.
  const bandEdges = (fc, oct) => [Math.max(20, fc * Math.pow(2, -oct / 2)), Math.min(20000, fc * Math.pow(2, oct / 2))];
  function bandNoise(fs, fc, oct, n = nextPow2(fs * 10), seed = 12345) {
    let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), [lo, hi] = bandEdges(fc, oct);
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let k = Math.ceil(lo * n / fs); k <= Math.min(hi * n / fs, n / 2 - 1); k++) {
      const a = 1 / Math.sqrt(k), ph = 2 * Math.PI * rnd();
      re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph); re[n - k] = re[k]; im[n - k] = -im[k];
    }
    fft(re, im, true);
    let e = 0; for (let i = 0; i < n; i++) e += re[i] * re[i];
    const g = Math.pow(10, -18 / 20) / Math.sqrt(e / n), out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = re[i] * g;
    return out;
  }

  // ---------- Deconvolução dual-canal (medição y, referência x) → resposta ao impulso ----------
  function deconvolve(y, x, fs, f1 = 20, f2 = 20000) {
    const N = nextPow2(Math.max(y.length, x.length) * 2);
    const yr = new Float64Array(N), yi = new Float64Array(N), xr = new Float64Array(N), xi = new Float64Array(N);
    yr.set(y); xr.set(x); fft(yr, yi); fft(xr, xi);
    let maxX = 0; for (let k = 0; k < N; k++) maxX = Math.max(maxX, xr[k] * xr[k] + xi[k] * xi[k]);
    const hr = new Float64Array(N), hi = new Float64Array(N);
    for (let k = 0; k <= N / 2; k++) {
      const f = k * fs / N, inBand = f >= f1 * 0.7 && f <= Math.min(f2 * 1.05, fs / 2);
      const X2 = xr[k] * xr[k] + xi[k] * xi[k], eps = maxX * (inBand ? 1e-7 : 1e-1);
      const re = (yr[k] * xr[k] + yi[k] * xi[k]) / (X2 + eps), imv = (yi[k] * xr[k] - yr[k] * xi[k]) / (X2 + eps);
      hr[k] = re; hi[k] = imv; if (k > 0 && k < N / 2) { hr[N - k] = re; hi[N - k] = -imv; }
    }
    fft(hr, hi, true);
    return hr; // IR real (circular)
  }

  // Janela (estilo gate): esquerda/direita em ms, bordas meia-Hann (25% de cada lado).
  // Primeira chegada: o primeiro pico até 3 dB abaixo do máximo, procurado até 50 ms antes dele (IR circular).
  // Evita tomar como "atraso" uma reflexão quase tão forte quanto o som direto (ou o pico largo de um sub).
  // Só aceita instantes possíveis: de 0 a 1 s (na IR circular, o fim do vetor é tempo negativo, e o som não chega antes de sair).
  // Pico a menos de 1 ms de zero pode ser vazamento da referência na entrada do microfone. Vazamento é um estalo isolado: se há bem mais
  // energia depois dele (acima do ruído), o som é o que vem depois. Medição elétrica e microfone colado na caixa não têm essa energia.
  // Devolve {i, leak (havia vazamento), out (ms do pico máximo, quando ele cai fora do possível; senão null)}.
  function arrivalInfo(ir, fs, relDb = -3, backMs = 50) {
    const n = ir.length, z = Math.max(1, Math.round(0.001 * fs)), hi = Math.min(n - 2 * z - 1, Math.round(fs)), v = l => Math.abs(ir[l < 0 ? l + n : l]);
    const pick = lo => {
      let mx = lo; for (let l = lo; l <= hi; l++) if (v(l) > v(mx)) mx = l;
      const thr = v(mx) * Math.pow(10, relDb / 20);
      for (let l = Math.max(lo, mx - Math.round(backMs * fs / 1000)); l < mx; l++) {
        if (v(l) < thr) continue;
        while (l < mx && v(l + 1) > v(l)) l++; // sobe até o topo deste pico
        return l;
      }
      return mx;
    };
    let g = 0; for (let k = 0; k < n; k++) if (Math.abs(ir[k]) > Math.abs(ir[g])) g = k;
    const gl = g > n / 2 ? g - n : g, out = gl < -z || gl > hi ? gl / fs * 1000 : null;
    let i = pick(-z), leak = false;
    if (i <= z) {
      const e = (a, b) => { let s = 0; for (let l = a; l <= b; l++) s += v(l) ** 2; return s; };
      const end = Math.min(hi, Math.round(0.3 * fs)), len = end - 2 * z + 1, q0 = Math.floor(n / 2), noise = q0 + len < n && q0 > end ? e(q0, q0 + len - 1) : 0;
      const later = pick(2 * z), ratio = (e(2 * z, end) - 2 * noise) / (e(-z, z) + 1e-30); // sala viva com o microfone colado na caixa: muita energia depois, mas sem outro pico
      if (ratio > 20 || (ratio > 2 && v(later) > v(i) * 0.18)) { leak = true; i = later; }
    }
    return { i: Math.max(0, i), leak, out };
  }
  const arrivalIndex = (ir, fs, relDb, backMs) => arrivalInfo(ir, fs, relDb, backMs).i;
  // O tempo desta medição serve para calcular delay e fase? null = sim; 'out' = pico fora do possível; 'rep' = repetições discordam.
  // Vale também para medições de projetos antigos, que não têm q.arr.
  function timeFault(m) {
    if (!m || m.source !== 'mic' || !m.q) return null;
    const a = m.q.arr, pk = m.cx && m.cx.pk;
    if ((a && a.out !== null && a.out !== undefined) || (pk > m.fs)) return 'out';
    return m.q.jitterMs > 0.3 ? 'rep' : null;
  }
  function windowIR(ir, fs, leftMs = 125, rightMs = 500) {
    const pk = arrivalIndex(ir, fs);
    const L = Math.round(leftMs * fs / 1000), R = Math.round(rightMs * fs / 1000), n = L + R, out = new Float64Array(n);
    const tl = Math.max(1, Math.round(L * 0.25)), tr = Math.max(1, Math.round(R * 0.25));
    for (let i = 0; i < n; i++) {
      const src = (pk - L + i + ir.length) % ir.length; let w = 1;
      if (i < tl) w = 0.5 - 0.5 * Math.cos(Math.PI * i / tl);
      if (i > n - tr) w = 0.5 - 0.5 * Math.cos(Math.PI * (n - i) / tr);
      out[i] = ir[src] * w;
    }
    return { ir: out, peakIndex: pk, delayMs: pk / fs * 1000 };
  }

  // Espectro linear (potência por bin) → dB na grade log, com média em ±1/(2·96) oitava.
  function powerToGrid(P, fs, N, grid = GRID, ppo = PPO) {
    const C = new Float64Array(P.length + 1);
    for (let k = 0; k < P.length; k++) C[k + 1] = C[k] + P[k];
    const S = x => { x = Math.max(0, Math.min(P.length - 1e-9, x)); const k = Math.floor(x); return C[k] + (x - k) * P[k]; };
    const interp = x => { x = Math.max(0, Math.min(P.length - 1.000001, x)); const k = Math.floor(x); return P[k] + (x - k) * (P[k + 1] - P[k]); };
    const h = Math.pow(2, 1 / (2 * ppo)), out = new Float64Array(grid.length);
    for (let i = 0; i < grid.length; i++) {
      const a = grid[i] / h * N / fs, b = grid[i] * h * N / fs;
      const p = (b - a) >= 1 ? (S(b) - S(a)) / (b - a) : interp(grid[i] * N / fs);
      out[i] = 10 * Math.log10(p + 1e-30);
    }
    return out;
  }
  function irToResponse(ir, fs, grid = GRID) {
    const N = Math.max(1 << 17, nextPow2(ir.length));
    const re = new Float64Array(N), im = new Float64Array(N); re.set(ir); fft(re, im);
    const P = new Float64Array(N / 2 + 1); for (let k = 0; k <= N / 2; k++) P[k] = re[k] * re[k] + im[k] * im[k];
    return powerToGrid(P, fs, N, grid);
  }

  // ---------- Suavização na grade log ----------
  // frac: número N de 1/N oitava (0 = nenhuma); 'var' = variável (1/48 <100 Hz → 1/3 >10 kHz)
  function varFrac(f) {
    if (f <= 100) return 48; if (f >= 10000) return 3;
    const t = Math.log(f / 100) / Math.log(100); // 0..1
    return 1 / Math.exp(Math.log(1 / 48) * (1 - t) + Math.log(1 / 3) * t);
  }
  function smooth(db, frac, grid = GRID, ppo = PPO) {
    if (!frac) return Float64Array.from(db);
    if (frac === 'mid') { // graves como na variável; de 200 a 400 Hz passa para 1/6 de oitava: acima da região dos modos, só desvio largo merece filtro
      const a = smooth(db, 'var', grid, ppo), b = smooth(db, 6, grid, ppo); return a.map((v, i) => { const t = Math.max(0, Math.min(1, Math.log2(grid[i] / 200))); return v * (1 - t) + b[i] * t; });
    }
    // soma direta (sem prefixos acumulados: evita perda de precisão com faixa dinâmica grande)
    const n = db.length, out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const N = frac === 'var' ? varFrac(grid[i]) : frac;
      const hw = Math.max(0, Math.round(ppo / (2 * N)));
      const a = Math.max(0, i - hw), b = Math.min(n - 1, i + hw);
      let ref = -Infinity; for (let k = a; k <= b; k++) if (db[k] > ref) ref = db[k];
      let sum = 0; for (let k = a; k <= b; k++) sum += Math.pow(10, (db[k] - ref) / 10);
      out[i] = ref + 10 * Math.log10(sum / (b - a + 1));
    }
    return out;
  }

  // Suavização de resposta COMPLEXA (média linear de re/im na janela de 1/frac oitava): para exibir fase sem ruído
  function smoothCx(re, im, frac, grid = GRID, ppo = PPO) {
    if (!frac) return { re: Float64Array.from(re), im: Float64Array.from(im) };
    const n = re.length, R = new Float64Array(n), I = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const N = frac === 'var' ? varFrac(grid[i]) : frac, hw = Math.max(0, Math.round(ppo / (2 * N)));
      const a = Math.max(0, i - hw), b = Math.min(n - 1, i + hw); let sr = 0, si = 0;
      for (let k = a; k <= b; k++) { sr += re[k]; si += im[k]; }
      R[i] = sr / (b - a + 1); I[i] = si / (b - a + 1);
    }
    return { re: R, im: I };
  }
  // Espectro complexo por bin (0..N/2) → grade log (média linear de re/im em ±1/(2·ppo) oitava)
  function binsToGridCx(re, im, fs, N, grid = GRID, ppo = PPO) {
    const h = Math.pow(2, 1 / (2 * ppo)), R = new Float64Array(grid.length), I = new Float64Array(grid.length), last = re.length - 1;
    for (let i = 0; i < grid.length; i++) {
      const a = grid[i] / h * N / fs, b = grid[i] * h * N / fs;
      if (b - a >= 1) { let sr = 0, si = 0, c = 0; for (let k = Math.ceil(a); k <= Math.min(last, Math.floor(b)); k++) { sr += re[k]; si += im[k]; c++; } R[i] = c ? sr / c : 0; I[i] = c ? si / c : 0; }
      else { const x = Math.min(last - 1e-6, grid[i] * N / fs), k = Math.floor(x), t = x - k; R[i] = re[k] + t * (re[k + 1] - re[k]); I[i] = im[k] + t * (im[k + 1] - im[k]); }
    }
    return { re: R, im: I };
  }
  // A14: deslocamento de tempo entre duas medições da MESMA via (controle de latência da placa).
  // a, b: {re, im, pk, fs} (fase referida ao pico pk). Δt = diferença dos picos + inclinação da diferença de fase na faixa f1–f2,
  // ponderada pela magnitude. Positivo = a medição b chegou mais tarde.
  function timeShift(a, b, f1, f2, grid = GRID) {
    const i1 = Math.max(1, grid.findIndex(f => f >= f1)); let i2 = grid.length - 1; while (i2 > i1 && grid[i2] > f2) i2--;
    let mx = 0; for (let i = i1; i <= i2; i++) mx = Math.max(mx, Math.hypot(a.re[i], a.im[i]));
    const X = [], Y = [], Wt = []; let ph = 0, prev = null;
    for (let i = i1; i <= i2; i++) {
      const r = b.re[i] * a.re[i] + b.im[i] * a.im[i], m = b.im[i] * a.re[i] - b.re[i] * a.im[i], d = Math.atan2(m, r);
      if (prev !== null) { let s = d - prev; s -= 2 * Math.PI * Math.round(s / (2 * Math.PI)); ph += s; } else ph = d; prev = d;
      const w = Math.hypot(a.re[i], a.im[i]) / (mx || 1); if (w < 0.1) continue; X.push(2 * Math.PI * grid[i]); Y.push(ph); Wt.push(w * w);
    }
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; X.forEach((x, k) => { const w = Wt[k]; sw += w; sx += w * x; sy += w * Y[k]; sxx += w * x * x; sxy += w * x * Y[k]; });
    const slope = sw ? (sw * sxy - sx * sy) / (sw * sxx - sx * sx || 1) : 0;
    return ((b.pk - a.pk) / a.fs - slope) * 1000;
  }
  // A11: confere o EQ programado no processador por medição ELÉTRICA (saída do processador → entrada da placa).
  // off/on: dB medidos com o EQ desligado e ligado; eq: dB previstos pelo app. Desconta só o deslocamento de nível médio.
  function compareFilterResponse(off, on, eq, grid = GRID, fLo = 30, fHi = 16000) {
    const iLo = grid.findIndex(f => f >= fLo); let iHi = grid.length - 1; while (iHi > 0 && grid[iHi] > fHi) iHi--;
    const d = []; for (let i = iLo; i <= iHi; i++) d.push(on[i] - off[i] - eq[i]);
    const offset = median(d); let s = 0, mx = 0, fmx = grid[iLo];
    d.forEach((v, k) => { const e = v - offset; s += e * e; if (Math.abs(e) > Math.abs(mx)) { mx = e; fmx = grid[iLo + k]; } });
    // medição elétrica não tem sala no caminho: a tolerância é apertada (RMS ≤ 0,25 dB e nenhum ponto além de 0,5 dB)
    const rms = Math.sqrt(s / d.length);
    return { offset, rms, max: mx, fMax: fmx, range: [grid[iLo], grid[iHi]], ok: rms <= 0.25 && Math.abs(mx) <= 0.5 };
  }
  /* Confere o EQ pela medição ACÚSTICA: antes (sem EQ) e depois (com EQ), no mesmo ponto. a, b: {db, weight?, delayMs?}; fl: filtros ligados.
   * Compara "depois − antes" com o que os filtros deveriam fazer, só onde eles agem e onde as duas medições são confiáveis. Devolve
   * {offset, rms, gain (1 = ganho certo), moved, applied, qd (definição do Q que melhor explica), rmsBy, max, fMax, noise, few} */
  function verifyEq(a, b, fl, fs, range, grid = GRID) {
    const cur = (fl.find(f => f.qd) || {}).qd || '', S = x => smooth(x, 24, grid), a0 = S(a.db), d = S(b.db).map((v, i) => v - a0[i]);
    let lo = grid.findIndex(f => f >= range[0]), hi = grid.length - 1; while (hi > lo && grid[hi] > range[1]) hi--;
    const pred = qd => { const e = eqDb(fl.map(f => ({ ...f, qd: qd || undefined })), fs, grid), s = S(a.db.map((v, i) => v + e[i])); return s.map((v, i) => v - a0[i]); };
    const P = { '': pred(''), sym: pred('sym') }, idx = [], fora = [];
    for (let i = lo; i <= hi; i++) { if ((a.weight && a.weight[i] < 0.5) || (b.weight && b.weight[i] < 0.5)) continue; const e = Math.max(Math.abs(P[''][i]), Math.abs(P.sym[i])); if (e > 0.75) idx.push(i); else if (e < 0.4) fora.push(i); }
    const few = idx.length < PPO / 4, rmsOf = v => v.length ? Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length) : 0;
    // nível: o que mudou onde os filtros não agem; sem trecho assim, a mediana do erro
    const offset = fora.length > PPO / 3 ? median(fora.map(i => d[i])) : median(idx.map(i => d[i] - P[cur][i])) || 0;
    const err = q => idx.map(i => d[i] - offset - P[q][i]), rmsBy = { '': rmsOf(err('')), sym: rmsOf(err('sym')) }, noise = rmsOf(fora.map(i => d[i] - offset));
    let qd = cur; const alt = cur ? '' : 'sym'; if (rmsBy[cur] - rmsBy[alt] > Math.max(0.2, 0.25 * rmsBy[cur])) qd = alt;
    let xy = 0, xx = 0; for (const i of idx) { xy += (d[i] - offset) * P[qd][i]; xx += P[qd][i] ** 2; }
    const gain = xx ? xy / xx : 0, dt = Number.isFinite(a.delayMs) && Number.isFinite(b.delayMs) ? Math.abs(a.delayMs - b.delayMs) : null;
    let max = 0, fMax = null; idx.forEach(i => { const e = d[i] - offset - P[cur][i]; if (Math.abs(e) > Math.abs(max)) { max = e; fMax = grid[i]; } });
    return { offset, rms: rmsBy[cur], rmsBy, gain, applied: gain > 0.4, moved: (dt !== null && dt > 0.15) || noise > 2, dt, noise, qd, cur, max, fMax, few };
  }
  // Efeito previsto de um EQ em várias posições: erro RMS em relação ao alvo antes e depois, descontado o nível de cada posição.
  // pos: [{name, db, role}] (db já suavizado) · eq: dB do EQ · shape: forma do alvo (sem nível) · iLo..iHi: faixa de ajuste
  function positionReport(pos, eq, shape, iLo, iHi, grid = GRID) {
    return pos.map(p => {
      const err = add => { let off = 0; for (let i = iLo; i <= iHi; i++) off += p.db[i] + (add ? eq[i] : 0) - shape[i]; off /= iHi - iLo + 1;
        const e = new Float64Array(iHi - iLo + 1); for (let i = iLo; i <= iHi; i++) e[i - iLo] = p.db[i] + (add ? eq[i] : 0) - shape[i] - off; return e; };
      const e0 = err(false), e1 = err(true), rms = e => Math.sqrt(e.reduce((s, v) => s + v * v, 0) / e.length);
      let worst = 0, wf = 0; for (let k = 0; k < e0.length; k++) { const d = Math.abs(e1[k]) - Math.abs(e0[k]); if (d > worst) { worst = d; wf = grid[iLo + k]; } }
      const before = rms(e0), after = rms(e1);
      return { name: p.name, role: p.role, before, after, delta: after - before, worseAt: worst > 1 ? { f: wf, db: worst } : null };
    });
  }

  // ---------- Interpolação de dados externos (freq, dB) para a grade ----------
  function resampleToGrid(freqs, vals, grid = GRID) {
    const out = new Float64Array(grid.length); let j = 0;
    for (let i = 0; i < grid.length; i++) {
      const f = grid[i];
      if (f <= freqs[0]) { out[i] = vals[0]; continue; }
      if (f >= freqs[freqs.length - 1]) { out[i] = vals[vals.length - 1]; continue; }
      while (freqs[j + 1] < f) j++;
      const t = Math.log(f / freqs[j]) / Math.log(freqs[j + 1] / freqs[j]);
      out[i] = vals[j] + t * (vals[j + 1] - vals[j]);
    }
    return out;
  }
  function parseFreqTable(text) {
    const fr = [], v = []; let dropped = 0, dup = 0;
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim(); if (!t || /^[*#;"a-zA-Z]/.test(t)) continue;
      const parts = t.replace(/(\d),(\d)/g, (m, a, b) => /\s|;|\t/.test(t) ? a + '.' + b : m).split(/[\s,;]+/).filter(Boolean), nums = parts.map(Number);
      // linha de dados com valor não numérico ou infinito (ex.: "-inf", "nan") é descartada e CONTADA
      if (nums.length >= 2 && nums.slice(0, 2).every(Number.isFinite) && nums[0] > 0) { fr.push(nums[0]); v.push(nums[1]); } else dropped++;
    }
    const idx = fr.map((_, i) => i).sort((a, b) => fr[a] - fr[b]), f = [], vv = [];
    for (const i of idx) { if (f.length && fr[i] === f[f.length - 1]) { dup++; continue; } f.push(fr[i]); vv.push(v[i]); } // frequência repetida: fica a primeira
    return { f, v: vv, dropped, duplicates: dup };
  }

  // ---------- Importação de resposta com fase (REW "Export measurement as text", OSM CSV, .frd) ----------
  // Lê colunas: frequência, magnitude (dB), fase (graus; radianos se o cabeçalho disser "rad"), [coerência].
  function parseCxTable(text) {
    const f = [], db = [], ph = [], coh = []; let rad = false, header = '', dropped = 0;
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim(); if (!t) continue;
      if (/^[*#;"a-zA-Z]/.test(t)) { header += ' ' + t.toLowerCase(); continue; }
      const sep = /[\t;]/.test(t) || /\s/.test(t) ? t.replace(/(\d),(\d)/g, '$1.$2') : t; // vírgula decimal quando o separador é outro
      const n = sep.split(/[\s,;]+/).map(Number).filter(x => !Number.isNaN(x));
      if (n.length >= 3 && n[0] > 0 && n.slice(0, 3).every(Number.isFinite)) { f.push(n[0]); db.push(n[1]); ph.push(n[2]); coh.push(n.length >= 4 ? n[3] : NaN); }
      else dropped++;
    }
    if (/\brad/.test(header)) rad = true;
    const idx = f.map((_, i) => i).sort((a, b) => f[a] - f[b]);
    const P = idx.map(i => rad ? ph[i] * 180 / Math.PI : ph[i]);
    return { f: idx.map(i => f[i]), db: idx.map(i => db[i]), ph: P, coh: idx.map(i => coh[i]), header, dropped };
  }
  // Converte para a grade do app. A fase é desdobrada na resolução do arquivo; o atraso de chegada é estimado
  // pela inclinação da fase na faixa principal e separado (volta no cálculo via "pk"), igual à medição própria.
  function importCx(t, grid = GRID) {
    const warn = [], n = t.f.length;
    if (n < 20) throw new Error('file without frequency / magnitude / phase columns (found ' + n + ' valid lines)');
    const fLo = t.f[0], fHi = t.f[n - 1], mx = Math.max(...t.db), mn = Math.min(...t.db);
    if (t.dropped) warn.push(`${t.dropped} line(s) with invalid or incomplete numbers were ignored.`);
    if (mn >= 0 && mx <= 2.5) warn.push('The magnitude looks LINEAR (all values between 0 and 2.5), not in dB. The app expects dB: export in dB, or the level and the crossover points will be wrong.');
    else if (Math.abs(mx) < 0.05) warn.push('The maximum of the file is exactly 0 dB: it looks NORMALIZED. The gains between ways are only valid if all files share the same scale, without individual normalization.');
    // 1) atraso: o valor que deixa a fase mais "lisa" na faixa útil (magnitude a até 20 dB do máximo).
    //    Funciona mesmo quando o arquivo tem poucos pontos para o atraso que contém (a fase dá voltas entre pontos).
    const use = []; for (let i = 1; i < n; i++) if (t.db[i] > mx - 20 && t.db[i - 1] > mx - 20) use.push(i);
    const rough = tau => { let s = 0; for (const i of use) { let d = (t.ph[i] - t.ph[i - 1]) + 360 * (t.f[i] - t.f[i - 1]) * tau; d -= 360 * Math.round(d / 360); s += Math.abs(d); } return s; };
    let best = 0, bv = Infinity;
    for (let tau = -0.05; tau <= 0.2; tau += 2e-5) { const v = rough(tau); if (v < bv) { bv = v; best = tau; } }
    for (let tau = best - 4e-5; tau <= best + 4e-5; tau += 1e-6) { const v = rough(tau); if (v < bv) { bv = v; best = tau; } }
    const tau = best;
    // 2) fase sem esse atraso, desdobrada (agora varia devagar)
    const u = new Float64Array(n); u[0] = t.ph[0] + 360 * t.f[0] * tau; let bigSteps = 0;
    for (let i = 1; i < n; i++) { let d = (t.ph[i] - t.ph[i - 1]) + 360 * (t.f[i] - t.f[i - 1]) * tau; d -= 360 * Math.round(d / 360); if (Math.abs(d) > 120 && t.db[i] > mx - 20) bigSteps++; u[i] = u[i - 1] + d; }
    if (bigSteps > use.length * 0.02) warn.push(`The phase jumps by more than 120° between neighboring points at ${bigSteps} places in the usable range: a file with few points, smoothed or noisy. Export without smoothing and with more points (REW: 1/48 octave or finer; OSM: no octave averaging).`);
    const resid = u;
    const db = new Float64Array(grid.length), re = new Float64Array(grid.length), im = new Float64Array(grid.length);
    const mI = resampleToGrid(t.f, t.db, grid), pI = resampleToGrid(t.f, Array.from(resid), grid);
    for (let k = 0; k < grid.length; k++) {
      const out = grid[k] < fLo || grid[k] > fHi; // fora da faixa do arquivo: sem dado → nível muito baixo
      db[k] = out ? mx - 80 : mI[k];
      const a = Math.pow(10, db[k] / 20), p = pI[k] * Math.PI / 180; re[k] = a * Math.cos(p); im[k] = a * Math.sin(p);
    }
    const cohOk = t.coh.filter(Number.isFinite);
    if (cohOk.length > n / 2) { const lowC = t.coh.filter((c, i) => Number.isFinite(c) && t.db[i] > mx - 20 && (c > 1.01 ? c / 100 : c) < 0.8).length; if (lowC > n * 0.1) warn.push(`Coherence below 0.8 in ${Math.round(lowC / n * 100)}% of the points: unreliable measurement.`); }
    return { db, re, im, delayMs: tau * 1000, band: [Math.max(fLo, 15), Math.min(fHi, 22000)], warn };
  }

  // ---------- Curva-alvo ----------
  // opts: {level, lfCut, lfSlope, hfCut, hfSlope, lfRise:{gain,start,end}, hfFall:{start,slope}, house:{f,v}}
  function targetShape(opts, grid = GRID) {
    const out = new Float64Array(grid.length);
    for (let i = 0; i < grid.length; i++) {
      const f = grid[i]; let g = 0;
      if (opts.lfCut > 0) { const n = opts.lfSlope / 6; g += -10 * Math.log10(1 + Math.pow(opts.lfCut / f, 2 * n)); }
      if (opts.hfCut > 0) { const n = opts.hfSlope / 6; g += -10 * Math.log10(1 + Math.pow(f / opts.hfCut, 2 * n)); }
      const r = opts.lfRise;
      if (r && r.gain) { // sobe "gain" dB de r.end (Hz) até r.start (Hz), linear em log-f
        if (f <= r.start) g += r.gain;
        else if (f < r.end) g += r.gain * Math.log(r.end / f) / Math.log(r.end / r.start);
      }
      const h = opts.hfFall;
      if (h && h.slope && f > h.start) g -= h.slope * Math.log2(f / h.start);
      out[i] = g;
    }
    if (opts.house && opts.house.f.length) {
      const hc = resampleToGrid(opts.house.f, opts.house.v, grid);
      for (let i = 0; i < grid.length; i++) out[i] += hc[i];
    }
    return out;
  }
  function autoLevel(meas, shape, iLo, iHi) {
    let s = 0; for (let i = iLo; i <= iHi; i++) s += meas[i] - shape[i];
    return s / (iHi - iLo + 1);
  }

  // Alvo calculado pela medição: acha o nível, a queda dos agudos e os cortes naturais da caixa, para o Auto-EQ não gastar filtros
  // com diferença de volume nem tentar reforçar onde a caixa não responde. Modelo próprio, ajuste robusto (Huber): picos de modos e
  // vales de cancelamento pesam pouco. O reforço de graves NÃO é estimado: numa medição ele se confunde com os modos da sala (em salas
  // simuladas, o erro foi maior que o de um valor fixo) e é questão de gosto; fica o que está na tela.
  // levelOnly: usa o formato que está na tela (cortes, curva de sala, house curve) e acha só o nível.
  // o = {type:'full'|'bass'|'sub', levelOnly, room (ajustar a queda), opts (opções atuais do targetShape), weight?}
  // Devolve {ok, level, hfFall, lfCut, lfSlope, hfCut, hfSlope, clamped, rms, band} ou {ok:false, why}
  // Os cortes dizem até onde a CAIXA vai. São achados com um alvo neutro (sem reforço de graves nem house curve): senão, um alvo com mais grave
  // faria a mesma caixa parecer curta, e o corte anularia o reforço pedido. keepFall: a queda dos agudos é a da tela (ambiente escolhido).
  function fitTarget(db, o, grid = GRID) {
    const op = o.opts, shaped = (op.lfRise && op.lfRise.gain) || (op.house && op.house.f.length) || o.keepFall;
    if (!o.levelOnly && !o.cuts && shaped) {
      const n = fitTarget(db, { ...o, keepFall: false, room: true, opts: { ...op, lfRise: null, house: null, hfFall: { slope: 0.5, start: 1000 } } }, grid);
      return n.ok ? fitTarget(db, { ...o, cuts: { lf: { f: n.rawLf, s: n.lfSlope }, hf: { f: n.rawHf, s: n.hfSlope } } }, grid) : n;
    }
    const sm = smooth(db, 6, grid), n = grid.length, sub = o.type === 'sub', w = i => o.weight ? o.weight[i] : 1, at = f => { let i = 0; while (i < n - 1 && grid[i] < f) i++; return i; };
    const hs = o.opts.hfFall, fit = !o.levelOnly && !o.keepFall && o.room && !sub && hs && !(o.opts.house && o.opts.house.f.length), MAXF = 1.5, pref = fit ? Math.max(0, Math.min(MAXF, hs.slope || 0)) : 0;
    const cL = o.levelOnly && o.opts.lfCut || 0, cH = o.levelOnly && o.opts.hfCut || 20000; // cortes já escolhidos: o nível sai de dentro deles
    const fixed = targetShape({ ...o.opts, ...(o.levelOnly ? {} : { lfCut: 0, hfCut: 0 }), ...(fit ? { hfFall: null } : {}) }, grid), kF = fit ? targetShape({ hfFall: { ...hs, slope: 1 } }, grid) : null;
    const a0 = at(sub ? 30 : 300), b0 = at(sub ? 90 : 2000), v0 = Array.from(sm.slice(a0, b0 + 1), (v, i) => v - fixed[a0 + i]).sort((x, y) => x - y);
    let L = v0[v0.length >> 1], fall = pref, lo = a0, hi = b0, lf = { f: 0, s: 24 }, hf = { f: 0, s: 24 }; if (!Number.isFinite(L)) return { ok: false, why: 'vazia' };
    const model = i => L + fixed[i] + (kF ? fall * kF[i] : 0), usable = i => w(i) > 0.3, hub = (d, i) => w(i) * (Math.abs(d) > 1 ? 1 / Math.abs(d) : 1);
    const level = () => { for (let k = 0; k < 8; k++) { let num = 0, den = 0; for (let i = lo; i <= hi; i++) if (usable(i)) { const d = sm[i] - model(i), u = hub(d, i); num += u * d; den += u; } if (den) L += num / den; } };
    // corte natural: entre todas as frequências e inclinações da tela, a que melhor explica a borda; sem corte, se a melhora for pequena
    const edge = (low, f1, f2, a, b, slopes) => {
      const err = (f, p) => { let e = 0; for (let i = a; i <= b; i++) e += Math.min(Math.abs(sm[i] - model(i) + (f ? 10 * Math.log10(1 + Math.pow(low ? f / grid[i] : grid[i] / f, p)) : 0)), 15); return e / (b - a + 1); };
      const none = err(0); let best = { f: 0, s: 24, e: none };
      for (const s of slopes) for (let f = f1; f <= f2; f *= 1.04) { const e = err(f, s / 3); if (e < best.e) best = { f, s, e }; }
      return none - best.e > 0.8 ? best : { f: 0, s: 24, e: none };
    };
    for (let it = 0; it < 5; it++) {
      if (o.cuts) { lf = o.cuts.lf; hf = o.cuts.hf; } else { lf = edge(true, 16, sub ? 60 : 1000, at(12), at(sub ? 90 : 1500), [12, 24, 36, 48]); hf = edge(false, sub ? 50 : 200, 16000, at(sub ? 40 : 150), at(19000), [12, 24, 48]); }
      if (!sub && hf.f && hf.f < 1000) return { ok: false, why: 'sub' }; if (!sub && lf.f > 300) return { ok: false, why: 'way' };
      lo = at(Math.max(sub ? 20 : 30, lf.f * (sub ? 1.2 : 1.5), cL * 1.2)); hi = at(Math.min(sub ? 200 : 10000, (hf.f || 20000) * 0.7, cH * 0.8)); if (hi - lo < PPO * (sub ? 0.4 : 2)) return { ok: false, why: 'curta' };
      let used = 0; for (let i = lo; i <= hi; i++) used += usable(i); if (used < (hi - lo) * 0.4) return { ok: false, why: 'confianca' };
      level();
      if (kF) for (let k = 0; k < 8; k++) { // queda dos agudos, puxada de leve para o valor da tela
        let a = 1e-6, b = 0, c = PPO * 2, d = 0, e = 0; for (let i = lo; i <= hi; i++) { if (!usable(i)) continue; const y = sm[i] - model(i), u = hub(y, i), x = kF[i], t = sm[i] - fixed[i]; a += u; b += u * x; c += u * x * x; d += u * t; e += u * x * t; }
        e += PPO * 2 * pref; fall = Math.max(0, Math.min(MAXF, (a * e - b * d) / (a * c - b * b))); L = (d - b * fall) / a;
      }
    }
    const raw = fall; fall = Math.round(fall * 10) / 10; level();
    let c = 0, e2 = 0; for (let i = lo; i <= hi; i++) if (usable(i)) { e2 += (sm[i] - model(i)) ** 2; c++; }
    return { ok: true, level: +L.toFixed(1), hfFall: kF ? +fall.toFixed(1) : null, lfCut: Math.round(lf.f), lfSlope: lf.s, hfCut: Math.round(hf.f), hfSlope: hf.s, rawLf: lf.f, rawHf: hf.f,
      clamped: kF && raw >= MAXF - 0.01 ? ['fall'] : [], rms: Math.sqrt(e2 / c), band: [grid[lo], grid[hi]] };
  }
  // ---------- Biquads RBJ ----------
  function biquad(type, fc, gain, q, fs) {
    const A = Math.pow(10, gain / 40), w0 = 2 * Math.PI * fc / fs, c = Math.cos(w0), s = Math.sin(w0), al = s / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'PK') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else if (type === 'LS') {
      const k = 2 * Math.sqrt(A) * al;
      b0 = A * ((A + 1) - (A - 1) * c + k); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - k);
      a0 = (A + 1) + (A - 1) * c + k; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - k;
    } else if (type === 'HS') {
      const k = 2 * Math.sqrt(A) * al;
      b0 = A * ((A + 1) + (A - 1) * c + k); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - k);
      a0 = (A + 1) - (A - 1) * c + k; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - k;
    } else return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0 };
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }
  // Definição do Q. Sem marca: a do app (RBJ, a mesma do Equalizer APO e do CamillaDSP). qd 'sym': o processador mede a largura de outro jeito,
  // e o mesmo número dá um sino mais largo quanto maior o ganho. f.q é sempre o número que se DIGITA; effQ() é o equivalente na conta do app.
  const qFactor = (gain, qd) => qd === 'sym' ? Math.pow(10, -Math.abs(gain) / 40) : 1;
  const effQ = f => f.qd && f.type === 'PK' ? f.q * qFactor(f.gain, f.qd) : f.q;
  const bq = (f, fs) => biquad(f.type, f.fc, f.gain, effQ(f), fs);
  const trigCache = new Map();
  function trig(fs, grid) {
    const key = fs + ':' + grid.length;
    if (!trigCache.has(key)) {
      const c1 = new Float64Array(grid.length), c2 = new Float64Array(grid.length);
      for (let i = 0; i < grid.length; i++) { const w = 2 * Math.PI * Math.min(grid[i], fs / 2 * 0.9999) / fs; c1[i] = Math.cos(w); c2[i] = Math.cos(2 * w); }
      trigCache.set(key, { c1, c2 });
    }
    return trigCache.get(key);
  }
  function filterDb(flt, fs, grid = GRID, out) {
    out = out || new Float64Array(grid.length);
    if (!flt.enabled && flt.enabled !== undefined) { out.fill(0); return out; }
    const { b0, b1, b2, a1, a2 } = bq(flt, fs), { c1, c2 } = trig(fs, grid);
    const nb0 = b0 * b0 + b1 * b1 + b2 * b2, nb1 = 2 * (b0 * b1 + b1 * b2), nb2 = 2 * b0 * b2;
    const na0 = 1 + a1 * a1 + a2 * a2, na1 = 2 * (a1 + a1 * a2), na2 = 2 * a2;
    for (let i = 0; i < grid.length; i++)
      out[i] = 10 * Math.log10(Math.max(1e-30, (nb0 + nb1 * c1[i] + nb2 * c2[i]) / (na0 + na1 * c1[i] + na2 * c2[i])));
    return out;
  }
  function eqDb(filters, fs, grid = GRID) {
    const out = new Float64Array(grid.length), tmp = new Float64Array(grid.length);
    for (const f of filters) { if (f.enabled === false) continue; filterDb(f, fs, grid, tmp); for (let i = 0; i < out.length; i++) out[i] += tmp[i]; }
    return out;
  }

  // ---------- Auto-EQ ----------
  const bwToQ = N => Math.sqrt(Math.pow(2, N)) / (Math.pow(2, N) - 1);
  const BOOST_QMAX = 2;
  // Onde o sistema começa a responder, vindo de baixo: 1ª frequência a até 6 dB do alvo (1/3 de oitava). Abaixo disso não se reforça.
  function naturalLow(db, target, grid = GRID) {
    const s = smooth(db, 3, grid); for (let i = 0; i < grid.length && grid[i] < 200; i++) if (grid[i] >= 20 && s[i] >= target[i] - 6) return grid[i] <= 20.5 ? 0 : grid[i];
    return 0;
  }
  // Onde o corte de graves do alvo já derrubou o nível em 6 dB. Dali para baixo o alvo despenca, qualquer resto de som parece "sobrar"
  // e o Auto-EQ gastava filtros numa região que já está muito abaixo do resto. 0 = alvo sem corte de graves.
  function targetFloor(opts) {
    return opts && opts.lfCut > 0 && opts.lfSlope > 0 ? opts.lfCut / Math.pow(Math.pow(10, 0.6) - 1, 3 / opts.lfSlope) : 0;
  }
  function maxQ(f, gain, s) {
    let q;
    if (f < 200) q = s.allowNarrow ? 15 : 5;
    else if (s.allowNarrow && s.varyQ) q = Math.max(3, 10 - 7 * Math.log(f / 200) / Math.log(10000 / 200));
    else q = 5;
    if (gain > 0) q = Math.min(q, BOOST_QMAX, f / 4.4); // reforço só largo: vale estreito é cancelamento ou modo, e EQ não o preenche
    if (s.qCapLF && f < 300) q = Math.min(q, s.qCapLF); // EQ de sistema: só correções largas nos graves (modos da sala ficam para o EQ de sala)
    return q;
  }

  /* s = {fs, fLo, fHi, maxFilters, maxBoost, overallBoost, maxCut, flatness, allowNarrow, varyQ,
   *      allowLS, allowHS, restrictToCrossings, fixed:[filtros manuais], boostFrom: Hz (abaixo disso não reforça),
   *      floor: Hz (abaixo disso não cria filtro nem conta erro; ver targetFloor)} */
  function autoEQ(meas, target, s, grid = GRID) {
    const fs = s.fs || 48000;
    const from = s.floor > s.fLo && s.floor < s.fHi / 2 ? s.floor : s.fLo;
    let iLo = grid.findIndex(f => f >= from), iHi = grid.length - 1;
    while (grid[iHi] > s.fHi) iHi--;
    if (s.restrictToCrossings) {
      let a = iLo; while (a < iHi && meas[a] < target[a]) a++;
      let b = iHi; while (b > a && meas[b] < target[b]) b--;
      if (b - a > PPO / 2) { iLo = a; iHi = b; }
    }
    const fLo = grid[iLo], fHi = grid[iHi];
    const fixed = (s.fixed || []).filter(f => f.enabled !== false);
    const base = new Float64Array(grid.length); // medição + filtros manuais fixos
    { const e = eqDb(fixed, fs, grid); for (let i = 0; i < grid.length; i++) base[i] = meas[i] + e[i]; }

    const filters = [];
    const resp = []; // resposta em dB de cada filtro auto
    const total = () => { const t = new Float64Array(grid.length); for (const r of resp) for (let i = 0; i < t.length; i++) t[i] += r[i]; return t; };
    const boostFrom = s.boostFrom || 0; // abaixo daqui falta de nível não conta como erro: o falante não responde e reforçar só gasta excursão
    const W = s.weight || null; // confiança por frequência (0..1): reduz a influência de trechos duvidosos
    const resid = (tot) => { const r = new Float64Array(iHi - iLo + 1); for (let i = iLo; i <= iHi; i++) { const d = base[i] + tot[i] - target[i]; r[i - iLo] = d < 0 && grid[i] < boostFrom ? 0 : d * (W ? W[i] : 1); } return r; };

    const clampF = (f) => {
      f.fc = Math.min(Math.max(f.fc, f.fMin), f.fMax);
      if (f.type === 'PK') {
        const lo = f.sign > 0 ? 0 : s.maxCut, hi = f.sign < 0 ? 0 : s.maxBoost;
        f.gain = Math.min(Math.max(f.gain, lo), hi);
        const k = qFactor(f.gain, s.qDef); // o limite acústico vale para a largura real; o do processador, para o número digitado
        f.q = Math.min(Math.max(f.q, 0.3 / k), maxQ(f.fc, f.gain, s) / k, s.qDef && s.qMax || Infinity);
      } else { f.gain = Math.min(Math.max(f.gain, -s.shelfMax), s.shelfMax); f.q = Math.min(Math.max(f.q, 0.5), 1.0); }
    };

    // Teto de reforço dentro dos cancelamentos: 1 dB além do que a região em volta pede (±1/2 oitava, sem contar os próprios vales).
    // Vale para a soma dos filtros, então nem um filtro vizinho nem o otimizador conseguem encher o vale.
    const nullCap = [], qd = s.qDef ? { qd: s.qDef } : {};
    if (s.noBoost) {
      const h = Math.round(PPO / 2);
      for (let i = iLo; i <= iHi; i++) {
        if (!s.noBoost[i]) continue;
        let d = 0, n = 0; for (let k = Math.max(iLo, i - h); k <= Math.min(iHi, i + h); k++) if (!s.noBoost[k]) { d += target[k] - base[k]; n++; }
        nullCap.push([i, 1 + Math.max(0, n ? d / n : 0)]);
      }
    }

    if (boostFrom) for (let i = 0; i < grid.length && grid[i] < boostFrom; i += 4) nullCap.push([i, 0.5 + Math.max(0, s.maxBoost - 0.5) * Math.max(0, 1 - 2 * Math.log2(boostFrom / grid[i]))]); // a saia de um filtro vizinho some em 1/2 oitava

    // Vetor de resíduos completo (ajuste + penalidades de reforço global e nos cancelamentos)
    function residualVec(respArr) {
      const tot = new Float64Array(grid.length);
      for (const r of respArr) for (let i = 0; i < tot.length; i++) tot[i] += r[i];
      const r1 = resid(tot), pen = [];
      const w = 12;
      for (let i = 0; i < grid.length; i += 4) { const ex = tot[i] - s.overallBoost; pen.push(ex > 0 ? w * ex : 0); }
      for (const [i, cap] of nullCap) { const ex = tot[i] - cap; pen.push(ex > 0 ? w * ex : 0); }
      const out = new Float64Array(r1.length + pen.length); out.set(r1); out.set(pen, r1.length);
      return out;
    }
    const cost = v => { let c = 0; for (let i = 0; i < v.length; i++) c += v[i] * v[i]; return c; };

    function optimize(iters = 40, opts = { f: true, q: true }) {
      const P = filters.length; if (!P) return;
      const nPar = 3 * P; let mu = 1e-2;
      const getP = () => { const p = []; for (const f of filters) p.push(f.gain, Math.log(f.q), Math.log(f.fc)); return p; };
      const setP = (p) => { filters.forEach((f, j) => { f.gain = p[3 * j]; if (opts.q) f.q = Math.exp(p[3 * j + 1]); if (opts.f) f.fc = Math.exp(p[3 * j + 2]); clampF(f); }); };
      for (let j = 0; j < P; j++) resp[j] = filterDb(filters[j], fs, grid);
      let r = residualVec(resp), c = cost(r);
      for (let it = 0; it < iters; it++) {
        const p0 = getP(), M = r.length, J = [];
        for (let k = 0; k < nPar; k++) {
          const j = Math.floor(k / 3), kind = k % 3;
          if ((kind === 1 && !opts.q) || (kind === 2 && !opts.f)) { J.push(null); continue; }
          const h = kind === 0 ? 0.05 : 0.01, saved = { ...filters[j] }, keep = resp[j];
          const p = p0.slice(); p[k] += h;
          filters[j].gain = p[3 * j]; filters[j].q = Math.exp(p[3 * j + 1]); filters[j].fc = Math.exp(p[3 * j + 2]);
          resp[j] = filterDb(filters[j], fs, grid);
          const r2 = residualVec(resp), col = new Float64Array(M);
          for (let i = 0; i < M; i++) col[i] = (r2[i] - r[i]) / h;
          J.push(col); Object.assign(filters[j], saved); resp[j] = keep;
        }
        // Normal equations
        const A = Array.from({ length: nPar }, () => new Float64Array(nPar)), g = new Float64Array(nPar);
        for (let a = 0; a < nPar; a++) {
          if (!J[a]) { A[a][a] = 1; continue; }
          for (let i = 0; i < M; i++) g[a] += J[a][i] * r[i];
          for (let b = a; b < nPar; b++) { if (!J[b]) continue; let sum = 0; for (let i = 0; i < M; i++) sum += J[a][i] * J[b][i]; A[a][b] = A[b][a] = sum; }
        }
        let improved = false;
        for (let tries = 0; tries < 6 && !improved; tries++) {
          const B = A.map((row, a) => { const x = Float64Array.from(row); x[a] += mu * (row[a] + 1e-6); return x; });
          const d = solve(B, g.map(v => -v));
          const p1 = p0.map((v, k) => v + (J[k] ? d[k] : 0));
          const saved = filters.map(f => ({ ...f }));
          setP(p1);
          const resp1 = filters.map(f => filterDb(f, fs, grid)), r1 = residualVec(resp1), c1 = cost(r1);
          if (c1 < c) { for (let j = 0; j < P; j++) resp[j] = resp1[j]; r = r1; improved = (c - c1) > 1e-9 * c || true; const done = (c - c1) < 1e-6 * c; c = c1; mu = Math.max(mu / 3, 1e-7); if (done) return; }
          else { filters.forEach((f, j) => Object.assign(f, saved[j])); mu *= 4; }
        }
        if (!improved) break;
      }
    }

    // Prateleiras nas bordas (se a resposta ficar de um lado do alvo por ≥ 1/2 oitava)
    const edge = (fromLow) => {
      const n = PPO / 2; let sum = 0, sgn = 0;
      for (let k = 0; k < n; k++) {
        const i = fromLow ? iLo + k : iHi - k; const d = base[i] - target[i];
        const sg = Math.sign(d); if (k === 0) sgn = sg; else if (sg !== sgn) return null; sum += d;
      }
      return sum / n;
    };
    if (s.initial && s.initial.length) { // modo "otimizar": parte dos filtros existentes, sem acrescentar
      for (const f0 of s.initial) { const f = { type: f0.type, fc: f0.fc, gain: f0.gain, q: f0.q, ...qd, auto: true, sign: Math.sign(f0.gain) || -1,
        fMin: Math.max(grid[0], f0.fc / 1.15), fMax: Math.min(grid[grid.length - 1], f0.fc * 1.15) }; clampF(f); filters.push(f); }
      optimize(80);
      filters.sort((a, b) => a.fc - b.fc);
      return { filters: filters.map(f => ({ type: f.type, fc: f.fc, gain: f.gain, q: f.q, ...(f.type === 'PK' ? qd : {}), enabled: true, auto: true })), range: [fLo, fHi] };
    }
    if (s.allowLS) { const e = edge(true); if (e !== null && Math.abs(e) > s.flatness) { const fc = Math.min(fLo * 2, fHi); filters.push({ type: 'LS', fc, gain: -e, q: 0.707, fMin: fLo, fMax: Math.min(fLo * 8, fHi), auto: true }); clampF(filters.at(-1)); } }
    if (s.allowHS) { const e = edge(false); if (e !== null && Math.abs(e) > s.flatness) { const fc = Math.max(fHi / 2, fLo); filters.push({ type: 'HS', fc, gain: -e, q: 0.707, fMin: Math.max(fHi / 8, fLo), fMax: fHi, auto: true }); clampF(filters.at(-1)); } }
    if (filters.length) optimize(30);

    const skip = new Set();
    while (filters.length < s.maxFilters) {
      for (let j = 0; j < filters.length; j++) resp[j] = filterDb(filters[j], fs, grid);
      const r = resid(total());
      let maxAbs = 0; for (const v of r) maxAbs = Math.max(maxAbs, Math.abs(v));
      if (maxAbs <= s.flatness) break;
      // segmentos de mesmo sinal, escolhe o de maior área (dB·oitava)
      let best = null;
      for (let a = 0; a < r.length;) {
        const sg = Math.sign(r[a]); let b = a, area = 0, pk = a;
        while (b < r.length && Math.sign(r[b]) === sg) { area += Math.abs(r[b]); if (Math.abs(r[b]) > Math.abs(r[pk])) pk = b; b++; }
        const needBoost = r[pk] < 0, key = Math.round(Math.log2(grid[pk + iLo]) * 12);
        const blocked = needBoost && (s.maxBoost <= 0 || (s.noBoost && s.noBoost[pk + iLo]));
        const allowed = Math.abs(r[pk]) > s.flatness && !skip.has(key) && !blocked;
        if (allowed && (!best || area > best.area)) best = { a, b: b - 1, pk, area, key };
        a = b;
      }
      if (!best) break;
      const pk = best.pk, half = Math.abs(r[pk]) / 2;
      let l = pk, h = pk;
      while (l > best.a && Math.abs(r[l]) > half) l--;
      while (h < best.b && Math.abs(r[h]) > half) h++;
      const bw = Math.max((h - l) / PPO, 1 / 24);
      const fc = grid[pk + iLo];
      if (filters.some(f => Math.abs(Math.log2(f.fc / fc)) < 1 / 6)) { skip.add(best.key); continue; }
      const flt = { type: 'PK', fc, gain: -r[pk], sign: Math.sign(-r[pk]), q: bwToQ(bw) / qFactor(r[pk], s.qDef), ...qd, fMin: Math.max(fLo, fc / 1.15), fMax: Math.min(fHi, fc * 1.15), auto: true };
      clampF(flt);
      const before = cost(resid(total()));
      filters.push(flt);
      optimize(40);
      const after = cost(resid(total()));
      if (after > before * 0.995) { filters.pop(); resp.length = filters.length; skip.add(best.key); }
    }
    // Remove filtros de ganho pequeno e reotimiza
    for (let j = filters.length - 1; j >= 0; j--) if (Math.abs(filters[j].gain) < s.flatness / 2) filters.splice(j, 1);
    resp.length = filters.length;
    optimize(60);
    // Filtros opostos e sobrepostos brigam entre si (um corta o que o outro reforça): gastam ganho e só funcionam no ponto medido. Sai o reforço, e o resto se reajusta.
    const oct = s.noFight === false ? 0 : 1 / 4;
    for (let guard = 0; oct && guard < 12; guard++) {
      let hit = -1; filters.forEach((f, i) => { if (f.type === 'PK' && f.gain > 0 && (hit < 0 || f.gain < filters[hit].gain) && filters.some(g => g.type === 'PK' && g.gain < 0 && Math.abs(Math.log2(g.fc / f.fc)) < oct)) hit = i; });
      if (hit < 0) break;
      filters.splice(hit, 1); resp.length = filters.length; optimize(40);
    }
    // O reajuste pode zerar um filtro que antes tinha ganho: ele ocuparia uma banda do processador sem fazer nada. Sai o menor de cada vez.
    for (;;) {
      let k = -1; filters.forEach((f, i) => { if (Math.abs(f.gain) < Math.min(0.5, s.flatness / 2) && (k < 0 || Math.abs(f.gain) < Math.abs(filters[k].gain))) k = i; });
      if (k < 0) break;
      filters.splice(k, 1); resp.length = filters.length; optimize(40);
    }
    filters.sort((a, b) => a.fc - b.fc);
    return { filters: filters.map(f => ({ type: f.type, fc: f.fc, gain: f.gain, q: f.q, ...(f.type === 'PK' ? qd : {}), enabled: true, auto: true })), range: [fLo, fHi] };
  }

  function solve(A, b) { // Gauss com pivoteamento parcial
    const n = b.length, M = A.map((r, i) => { const x = Array.from(r); x.push(b[i]); return x; });
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c] || 1e-12;
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / d; if (!f) continue; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) { let sum = M[r][n]; for (let k = r + 1; k < n; k++) sum -= M[r][k] * x[k]; x[r] = sum / (M[r][r] || 1e-12); }
    return x;
  }

  // =====================================================================
  // ---------- Qualidade da medição ----------
  // =====================================================================
  function segment(ir, start, n, taperFrac = 0.25) {
    const out = new Float64Array(n), N = ir.length, t = Math.max(1, Math.round(n * taperFrac));
    for (let i = 0; i < n; i++) {
      let w = 1;
      if (i < t) w = 0.5 - 0.5 * Math.cos(Math.PI * i / t);
      if (i > n - t) w = 0.5 - 0.5 * Math.cos(Math.PI * (n - i) / t);
      out[i] = ir[((start + i) % N + N) % N] * w;
    }
    return out;
  }
  function rbj(type, fc, q, fs) {
    const w0 = 2 * Math.PI * fc / fs, c = Math.cos(w0), al = Math.sin(w0) / (2 * q);
    let b; if (type === 'BP') b = [al, 0, -al]; else if (type === 'HP') b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; else b = [(1 - c) / 2, 1 - c, (1 - c) / 2];
    const a0 = 1 + al; return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * c / a0, a2: (1 - al) / a0 };
  }
  function runBiquad(x, c) {
    const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
    return y;
  }
  const median = a => { const b = Array.from(a).filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };

  // Decaimento por banda de oitava (Schroeder com compensação de ruído simples)
  function decayBand(x, fs, fc) {
    let y = runBiquad(x, rbj('BP', fc, 1.414, fs)); y = runBiquad(y, rbj('BP', fc, 1.414, fs));
    const e = y.map(v => v * v), blk = Math.max(1, Math.round(fs * 0.01)), nb = Math.floor(e.length / blk), lv = new Float64Array(nb);
    for (let b = 0; b < nb; b++) { let s = 0; for (let i = b * blk; i < (b + 1) * blk; i++) s += e[i]; lv[b] = s / blk; }
    const tail = Math.max(3, Math.floor(nb * 0.2)); let noise = 0; for (let b = nb - tail; b < nb; b++) noise += lv[b]; noise /= tail;
    let pb = 0; for (let b = 0; b < nb; b++) if (lv[b] > lv[pb]) pb = b;
    const dr = 10 * Math.log10(lv[pb] / (noise + 1e-30));
    let tc = nb; for (let b = pb; b < nb; b++) if (lv[b] < noise * 3.16) { tc = b; break; } // ruído + 5 dB
    const edc = new Float64Array(tc); let acc = 0;
    for (let b = tc - 1; b >= 0; b--) { acc += Math.max(0, lv[b] - noise); edc[b] = acc; }
    const edcDb = Array.from(edc, v => 10 * Math.log10(v / (edc[0] + 1e-30) + 1e-30));
    const fit = (hi, lo) => { // regressão linear entre hi e lo dB
      const pts = []; for (let b = 0; b < edcDb.length; b++) if (edcDb[b] <= hi && edcDb[b] >= lo) pts.push([b * blk / fs, edcDb[b]]);
      if (pts.length < 3) return null;
      const n = pts.length, sx = pts.reduce((s, p) => s + p[0], 0), sy = pts.reduce((s, p) => s + p[1], 0), sxx = pts.reduce((s, p) => s + p[0] * p[0], 0), sxy = pts.reduce((s, p) => s + p[0] * p[1], 0);
      const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx); return slope < 0 ? -60 / slope : null;
    };
    const reached = Math.min(...edcDb);
    const t20 = reached <= -25 && dr >= 30 ? fit(-5, -25) : null, edt = reached <= -10 ? fit(0, -10) : null;
    // C50 e razão direto/reverberante (energia da banda)
    let pk = 0; for (let i = 0; i < Math.min(e.length, fs * 0.05); i++) if (e[i] > e[pk]) pk = i;
    let d = 0, r = 0, c50a = 0, c50b = 0; const dw = Math.round(fs * 0.0025), w50 = Math.round(fs * 0.05), end = Math.min(e.length, tc * blk);
    for (let i = 0; i < end; i++) { const v = Math.max(0, e[i] - noise); if (Math.abs(i - pk) <= dw) d += v; else if (i > pk) r += v; if (i <= w50) c50a += v; else c50b += v; }
    return { f: fc, t20, edt, dr, drr: 10 * Math.log10((d + 1e-30) / (r + 1e-30)), c50: 10 * Math.log10((c50a + 1e-30) / (c50b + 1e-30)) };
  }

  // Reflexões fortes nos primeiros 25 ms (IR filtrada > 500 Hz)
  function findReflections(ir, pk, fs, thrDb = -10) {
    const pre = Math.round(fs * 0.002), n = Math.round(fs * 0.03), seg = new Float64Array(n);
    for (let i = 0; i < n; i++) seg[i] = ir[((pk - pre + i) % ir.length + ir.length) % ir.length];
    const y = runBiquad(seg, rbj('HP', 1000, 0.6, fs)); // passa-altas suave: isola a parte "impulsiva", pouco ringing
    const sm = Math.max(1, Math.round(fs * 0.00008)), env = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = Math.max(0, i - sm); k <= Math.min(n - 1, i + sm); k++) { s += y[k] * y[k]; c++; } env[i] = 10 * Math.log10(s / c + 1e-30); }
    let dpk = pre; for (let i = Math.max(0, pre - Math.round(fs * 0.001)); i < pre + Math.round(fs * 0.001); i++) if (env[i] > env[dpk]) dpk = i;
    const ref = env[dpk], out = [], nb = Math.round(fs * 0.00015);
    let minSince = ref;
    for (let i = dpk + Math.round(fs * 0.0002); i < Math.min(n - nb, dpk + Math.round(fs * 0.025)); i++) {
      minSince = Math.min(minSince, env[i]);
      if (i < dpk + Math.round(fs * 0.0005)) continue; // ignora o próprio som direto (< 0,5 ms ≈ 17 cm)
      let isMax = true; for (let k = i - nb; k <= i + nb; k++) if (env[k] > env[i]) { isMax = false; break; }
      if (isMax && env[i] - ref > thrDb && env[i] - minSince >= 3) {
        const ms = (i - dpk) / fs * 1000; out.push({ ms, db: env[i] - ref, m: ms / 1000 * 343, notch: 1000 / (2 * ms) }); minSince = env[i];
      }
    }
    return out.sort((a, b) => b.db - a.db).slice(0, 4).sort((a, b) => a.ms - b.ms);
  }

  // Harmônicos só são medidos até perto do fim do sweep: dali em diante não há referência e a divisão os infla (dava "89%" em 10 kHz).
  // A folga de 1/6 de oitava é a metade da suavização usada neles.
  const harmLimit = f2 => f2 / Math.pow(2, 1 / 6);

  // A sala ainda está soando no fim da gravação? Compara o nível dos últimos 0,4 s com os 0,4 s anteriores. Usa a diferença entre
  // amostras vizinhas, que abafa o ronco grave de fundo (ar-condicionado, rua) e deixa ver a cauda dos médios.
  function tailFalling(x, fs, dropDb = 1.5) {
    const n = Math.round(0.4 * fs), L = x.length; if (L < 2 * n + 1) return false;
    const e = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += (x[i] - x[i - 1]) ** 2; return s; };
    return 10 * Math.log10((e(L - 2 * n, L - n) + 1e-20) / (e(L - n, L) + 1e-20)) > dropDb;
  }

  /* Análise completa de um sweep.
   * p = {ir (média, circular), irs (por repetição), pks (pico de cada repetição), pk, fs, T, f1, f2, winL, winR, peakIn,
   *      post (s gravados depois do fim do sweep, já descontado o atraso; opcional), arr ({leak, out} de arrivalInfo; opcional)} */
  function analyzeSweep(p, grid = GRID) {
    const { ir, fs, pk } = p, N = ir.length;
    const Lw = Math.round(p.winL * fs / 1000), Rw = Math.round(p.winR * fs / 1000), n = Lw + Rw;
    // SNR: mesma janela aplicada num trecho da IR depois da cauda de reverberação, onde a deconvolução deposita o ruído de fundo
    // em toda a banda. Lê o mais tarde que a gravação permite: numa sala com RT de 2–4 s, 0,9 s após o pico ainda é a sala soando.
    // (Antes do pico não serve: ali ficam os harmônicos e, nos graves, trechos que nem foram gravados.)
    const post = p.post || 0, lag = Math.round(Math.max(0.9, post - n / fs - 0.05) * fs);
    const sig = smooth(irToResponse(segment(ir, pk - Lw, n), fs, grid), 6, grid);
    const noi = smooth(irToResponse(segment(ir, pk + lag, n), fs, grid), 6, grid);
    const snr = sig.map((v, i) => v - noi[i]);
    // Distorção harmônica (os harmônicos do sweep exponencial aparecem antes do pico, em -L·ln(k))
    const L = p.T / Math.log(p.f2 / p.f1), pre = Math.round(fs * 0.002);
    const gap2 = L * Math.log(1.5) * fs, hw = Math.round(Math.min(gap2 * 0.45, fs * 0.1));
    const H1 = smooth(irToResponse(segment(ir, pk - pre, pre + hw, 0.15), fs, grid), 3, grid);
    const harm = new Float64Array(grid.length), hMax = harmLimit(p.f2);
    for (let k = 2; k <= 5; k++) {
      const gap = L * Math.log((k + 1) / k) * fs, len = pre + Math.round(Math.min(gap * 0.45, hw));
      const Hk = smooth(irToResponse(segment(ir, pk - Math.round(L * Math.log(k) * fs) - pre, len, 0.15), fs, grid), 3, grid);
      const Nk = smooth(irToResponse(segment(ir, pk + lag, len, 0.15), fs, grid), 3, grid); // ruído na mesma janela
      const sh = Math.round(Math.log2(k) * PPO);
      for (let i = 0; i + sh < grid.length; i++) { // só conta o que está acima do ruído (margem de 3 dB)
        if (grid[i + sh] > hMax) break;
        const h = Math.pow(10, Hk[i + sh] / 10) - 2 * Math.pow(10, Nk[i + sh] / 10);
        if (h > 0) harm[i] += h / Math.pow(10, H1[i] / 10);
      }
    }
    const thdR = Array.from(harm, v => v > 0 ? -10 * Math.log10(v) : 99); // dB abaixo da fundamental (20 dB = 10 %)
    // Repetibilidade
    let repStd = null, jitterMs = 0;
    if (p.irs && p.irs.length > 1) {
      const rs = p.irs.map((x, j) => smooth(irToResponse(segment(x, p.pks[j] - Lw, n), fs, grid), 12, grid));
      repStd = new Float64Array(grid.length);
      for (let i = 0; i < grid.length; i++) { const m = rs.reduce((s, r) => s + r[i], 0) / rs.length; repStd[i] = Math.sqrt(rs.reduce((s, r) => s + (r[i] - m) ** 2, 0) / (rs.length - 1)); }
      jitterMs = (Math.max(...p.pks) - Math.min(...p.pks)) / fs * 1000;
    }
    // Reverberação por oitava
    const tail = segment(ir, pk - Math.round(fs * 0.001), Math.round(fs * Math.min(Math.max(1.4, post - 0.05), N / fs / 2 - 0.1)), 0.02);
    const rt = [63, 125, 250, 500, 1000, 2000, 4000].map(fc => decayBand(tail, fs, fc));
    const sti = stiFromIR(segment(ir, pk, Math.round(fs * Math.min(1.6, N / fs / 2 - 0.1)), 0.0001), fs);
    return { snr, thdR, repStd, jitterMs, rt, sti, reflections: findReflections(ir, pk, fs, -12), delayMs: pk / fs * 1000, peakIn: p.peakIn, arr: p.arr };
  }

  // Detecta cancelamentos (vales estreitos e profundos, e os largos causados por paredes): reforçar não resolve
  function findNulls(db, grid = GRID, depth = 6) {
    const fine = smooth(db, 48, grid), wide = smooth(db, 3, grid), mark = new Uint8Array(grid.length), list = [];
    for (let i = 0; i < grid.length;) {
      if (wide[i] - fine[i] > depth) {
        let j = i, lo = i; while (j < grid.length && wide[j] - fine[j] > depth * 0.5) { if (fine[j] < fine[lo]) lo = j; j++; }
        let a = i; while (a > 0 && wide[a - 1] - fine[a - 1] > depth * 0.5) a--;
        if ((j - a) / PPO <= 1 / 2.5) { for (let k = a; k < j; k++) mark[k] = 1; list.push({ f: grid[lo], depth: wide[lo] - fine[lo] }); }
        i = j;
      } else i++;
    }
    const narrow = mark.slice();
    // Vales largos (1º cancelamento de uma parede ou do piso): abaixo de 400 Hz, mais de 5 dB abaixo dos DOIS lados (até 1 oitava) e
    // também do nível típico da região. Esta última condição evita confundir com vale o espaço normal entre dois modos fortes.
    const f12 = smooth(db, 12, grid), top = grid.findIndex(f => f > 400), a0 = Math.max(0, grid.findIndex(f => f >= 20)), hit = new Uint8Array(grid.length), flank = new Uint8Array(grid.length), hMed = Math.round(1.5 * PPO);
    for (let i = a0; i < (top < 0 ? grid.length : top); i++) {
      let l = -1e9, r = -1e9; for (let k = Math.max(a0, i - PPO); k < i; k++) if (f12[k] > l) l = f12[k]; for (let k = i + 1; k <= Math.min(grid.length - 1, i + PPO); k++) if (f12[k] > r) r = f12[k];
      const d = Math.min(l, r) - f12[i]; if (d > 3) flank[i] = 1; if (d <= 5) continue;
      if (median(f12.slice(Math.max(a0, i - hMed), Math.min(grid.length, i + hMed + 1))) - f12[i] > 3) hit[i] = 1;
    }
    for (let i = 1; i < grid.length; i++) if (hit[i - 1] && flank[i]) hit[i] = 1; // estende até 3 dB abaixo dos lados
    for (let i = grid.length - 2; i >= 0; i--) if (hit[i + 1] && flank[i]) hit[i] = 1;
    for (let i = 0; i < grid.length;) {
      if (!hit[i]) { i++; continue; }
      let j = i, lo = i, novo = true; while (j < grid.length && hit[j]) { if (f12[j] < f12[lo]) lo = j; if (mark[j]) novo = false; j++; }
      for (let k = i; k < j; k++) mark[k] = 1;
      if (novo) list.push({ f: grid[lo], depth: median(f12.slice(Math.max(a0, lo - hMed), Math.min(grid.length, lo + hMed + 1))) - f12[lo], wide: true });
      i = j;
    }
    list.sort((a, b) => a.f - b.f);
    return { mark, narrow, list };
  }

  const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
  const fmtF = f => f >= 1000 ? String(+(f / 1000).toFixed(1)) + ' kHz' : Math.round(f) + ' Hz';
  function bandsBelow(flags, grid, iLo, iHi) { // trechos contíguos marcados → texto
    const out = []; for (let i = iLo; i <= iHi;) { if (flags[i]) { let j = i; while (j <= iHi && flags[j]) j++; if ((j - i) > PPO / 12) out.push(fmtF(grid[i]) + '–' + fmtF(grid[j - 1])); i = j; } else i++; }
    return out;
  }

  // Maior faixa seguida (em oitavas) em que as repetições diferem mais que o limite. Falhas de até 1/6 de oitava no meio não a interrompem.
  // Onde o sinal está perto do ruído não conta: ali a diferença é do ruído, que já tem aviso próprio.
  const REP_WIDE = 0.5;
  function repeatGap(repStd, snr, maxRep, minSnr, iLo, iHi, grid = GRID) {
    let best = { oct: 0, f1: null, f2: null }, a = -1, last = -1; const gap = PPO / 6;
    const close = () => { if (a >= 0 && (last - a + 1) / PPO > best.oct) best = { oct: (last - a + 1) / PPO, f1: grid[a], f2: grid[last] }; };
    for (let i = iLo; i <= iHi; i++) {
      if (!(repStd[i] > maxRep) || (snr && snr[i] < minSnr)) continue;
      if (a < 0 || i - last > gap) { close(); a = i; }
      last = i;
    }
    close(); return best;
  }

  /* Avaliação final: findings + peso por frequência + nota.
   * m = {db, source, q:{...}, spatialStd?, positions?, coh?}; c = critérios e contexto */
  // A gravação vale como medição? null = sim; 'mute' = o som da caixa não chegou ao microfone; 'noref' = faltou o sweep na referência em alguma repetição.
  function captureFault(m, iLo = 0, iHi = GRID.length - 1) {
    const q = m.q; if (m.source !== 'mic' || !q || !q.snr) return null;
    const med = a => median(Array.from(a).slice(iLo, iHi + 1));
    if (q.repStd && med(q.snr) < 10 && med(q.repStd) > 15) return 'noref'; // sem referência a conta divide por quase nada: dezenas de dB entre uma repetição e outra
    if (q.peakIn < -60) return 'mute';
    return q.arr && !q.arr.leak && q.peakIn < -35 && q.delayMs < 0.15 && !(q.jitterMs > 0.3) ? 'mute' : null; // fraco, instantâneo em todas as repetições e sem outra chegada depois: é vazamento elétrico
  }
  // Quanto do sweep enviado está de fato na referência gravada: perto de 1 com o cabo bom, perto de 0 só com ruído
  function refRatio(x, sweep, fs) {
    const N = nextPow2(x.length + sweep.length), h = new Float64Array(N), hi = new Float64Array(N), sr = new Float64Array(N), si = new Float64Array(N), w = Math.round(0.1 * fs); let k = 0, e = 0, d = 0;
    h.set(x); sr.set(sweep); fft(h, hi); fft(sr, si); // correlação com o sweep: junta o sweep num ponto e espalha o ruído pelo resto
    for (let i = 0; i < N; i++) { const a = h[i] * sr[i] + hi[i] * si[i], b = hi[i] * sr[i] - h[i] * si[i]; h[i] = a; hi[i] = b; }
    fft(h, hi, true);
    for (let i = 0; i < N; i++) { e += h[i] * h[i]; if (Math.abs(h[i]) > Math.abs(h[k])) k = i; }
    for (let i = -w; i <= w; i++) d += h[(k + i + N) % N] ** 2;
    return e > 0 ? d / e : 0;
  }
  // Dois sweeps feitos com o microfone no mesmo lugar: mesmo atraso e a mesma fase, reflexões incluídas. A poucos centímetros a fase dos agudos já é outra.
  function samePlace(a, b, grid = GRID) {
    if (!a || !b || !a.cx || !b.cx || a.source !== 'mic' || b.source !== 'mic' || !(Math.abs(a.delayMs - b.delayMs) <= 0.1)) return false;
    const igual = (f0, n) => { let s = 0; for (let o = 0; o < n; o++) { let r = 0, i = 0, c = 0;
      for (let k = 0; k < grid.length; k++) { if (grid[k] < f0 * 2 ** o || grid[k] >= f0 * 2 ** (o + 1)) continue;
        const x = a.cx.re[k] * b.cx.re[k] + a.cx.im[k] * b.cx.im[k], y = a.cx.im[k] * b.cx.re[k] - a.cx.re[k] * b.cx.im[k], h = Math.hypot(x, y) || 1; r += x / h; i += y / h; c++; }
      s += Math.hypot(r, i) / c / n; } return s; };
    return igual(125, 3) >= 0.95 && igual(1000, 3) >= 0.85;
  }
  // Atraso que sobrou numa curva do tempo real, pela fase de 2 a 9 kHz. fit0: alinhamento da fase com o atraso atual (0 a 1); ms e fit: o melhor atraso achado.
  function phaseDelay(ph, busca = true, grid = GRID) {
    if (!ph || !ph.re) return null;
    const B = [2000, 3000, 4500, 6750].map(f0 => { const v = []; for (let i = 0; i < grid.length; i++) if (grid[i] >= f0 && grid[i] < f0 * 1.5) { const h = Math.hypot(ph.re[i], ph.im[i]) || 1; v.push([2 * Math.PI * grid[i] / 1000, ph.re[i] / h, ph.im[i] / h]); } return v; });
    const al = t => B.reduce((s, v) => { let r = 0, q = 0; for (const [w, a, b] of v) { const c = Math.cos(w * t), d = Math.sin(w * t); r += a * c - b * d; q += a * d + b * c; } return s + Math.hypot(r, q) / v.length / B.length; }, 0);
    const fit0 = al(0); let ms = 0, fit = fit0; if (busca) for (let k = -300; k <= 300; k++) { const f = al(k * 0.04); if (f > fit) { fit = f; ms = k * 0.04; } }
    return { fit0, ms, fit };
  }
  const FASE_OK = 0.6; // com o atraso certo a fase alinha acima disto mesmo longe da caixa; com atraso errado fica abaixo de 0,4

  function assess(m, c, grid = GRID) {
    const q = m.q || {}, F = [], add = (sev, code, title, detail) => F.push({ sev, code, title, detail });
    let iLo = grid.findIndex(f => f >= c.fLo); if (iLo < 0) iLo = 0; let iHi = grid.length - 1; while (iHi > 0 && grid[iHi] > c.fHi) iHi--;
    const w = new Float64Array(grid.length).fill(1);
    const thrR = -20 * Math.log10(c.maxThd / 100), falha = m.semFalha ? null : captureFault(m, iLo, iHi); // semFalha: usado pelo diagnóstico
    if (falha === 'mute') add('err', 'mute', 'The speaker\'s sound did not reach the microphone', 'The microphone recorded almost nothing, or only signal leaking inside the interface. The curve is not the speaker\'s. Check the microphone input, the cable and +48V, and measure again.');
    if (falha === 'noref') add('err', 'noref', 'The reference failed during the measurement', 'In at least one repetition the sweep did not show up in the reference, so the curve is wrong. Check the loopback cable and measure again.');

    if (m.source === 'mic' || m.source === 'avg') {
      if (q.peakIn !== undefined) {
        if (q.peakIn > -1) add('err', 'clip', 'Input clipping', `Peak of ${q.peakIn.toFixed(1)} dBFS. Reduce the loudspeaker volume or the microphone gain and measure again.`);
        else if (q.peakIn < -40) add('warn', 'low', 'Input signal too low', `Peak of ${q.peakIn.toFixed(1)} dBFS. Raise the output level so the peak falls between -20 and -6 dBFS.`);
      }
      if (q.processing) add('err', 'proc', 'Voice processing active on the microphone', 'The browser/OS is applying gain control, echo cancellation or noise reduction. Turn it off or use another audio interface.');
      if (c.deviceLabel && /macbook|imac|built-?in|embutid|interno|iphone|ipad|airpods|earpods|headset|headphone|fone de ouvido|webcam|c[aâ]mera/i.test(c.deviceLabel))
        add('warn', 'mic', 'Built-in or voice microphone', 'These microphones have an uneven response and inaccurate lows below ~100 Hz. For reliable EQ, use a measurement microphone (e.g. UMIK-1, ECM8000) with a calibration file.');
      if (!c.calLoaded) add('info', 'cal', 'No microphone calibration file', 'The microphone response is included in the measurement. Load the manufacturer\'s .cal/.txt file.');
    }
    if (q.snr) {
      const low = new Uint8Array(grid.length);
      for (let i = 0; i < grid.length; i++) { w[i] *= ramp(q.snr[i], c.minSnr - 10, c.minSnr); low[i] = q.snr[i] < c.minSnr ? 1 : 0; }
      const med = median(Array.from(q.snr).slice(iLo, iHi + 1)), bands = bandsBelow(low, grid, iLo, iHi);
      if (med < c.minSnr) add('err', 'snr', 'High background noise (insufficient SNR)', `Median SNR of ${med.toFixed(0)} dB in the adjustment range (minimum ${c.minSnr} dB). Turn off air conditioning/fans, close windows, raise the volume or use longer sweeps/more repetitions.`);
      else if (bands.length) add('warn', 'snr', 'Low SNR in part of the range', `Below ${c.minSnr} dB at ${bands.join(', ')}. These ranges will have reduced weight in the EQ.`);
    }
    if (q.thdR) {
      const hi = new Uint8Array(grid.length), hMax = harmLimit(m.band ? m.band[1] : 22000); // vale também para medições salvas antes da 1.27.1
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] < 20 || grid[i] * 2 > hMax) continue;
        const reliable = !q.snr || q.snr[i] > c.minSnr; // distorção só conta onde está acima do ruído
        if (reliable && q.thdR[i] < thrR) { hi[i] = 1; w[i] *= 0.3 + 0.7 * ramp(q.thdR[i], thrR - 10, thrR); }
      }
      const bands = bandsBelow(hi, grid, iLo, iHi);
      if (bands.length) {
        let worst = 99; for (let i = iLo; i <= iHi; i++) if (hi[i]) worst = Math.min(worst, q.thdR[i]);
        add(worst < thrR - 10 ? 'err' : 'warn', 'thd', 'High harmonic distortion', `THD above ${c.maxThd}% at ${bands.join(', ')} (worst ≈ ${(100 * Math.pow(10, -worst / 20)).toFixed(0)}%). The loudspeaker/sub is at its limit: lower the volume. Measuring with distortion leads to wrong EQ.`);
      }
    }
    if (q.repStd) {
      const bad = new Uint8Array(grid.length);
      for (let i = 0; i < grid.length; i++) { w[i] *= 1 - 0.7 * ramp(q.repStd[i], c.maxRep, c.maxRep * 3); bad[i] = q.repStd[i] > c.maxRep ? 1 : 0; }
      const bands = bandsBelow(bad, grid, iLo, iHi);
      const wide = repeatGap(q.repStd, q.snr, c.maxRep, c.minSnr, iLo, iHi, grid);
      if (wide.oct >= REP_WIDE) add('err', 'rep', 'Repetitions differ over a wide range', `From ${fmtF(wide.f1)} to ${fmtF(wide.f2)} the repetitions differ by more than ${c.maxRep} dB: one of them probably failed (audio dropout, noise or someone moving) and the average is wrong there. Repeat the measurement, preferably with 3 repetitions.`);
      else if (bands.length) add('warn', 'rep', 'Repetitions do not match', `Difference > ${c.maxRep} dB between sweeps at ${bands.join(', ')}. Intermittent noise, someone moving or a moved microphone. Measure again in silence.`);
    }
    if (q.jitterMs > 0.3) add('err', 'jit', 'Delay varied between repetitions', `Variation of ${q.jitterMs.toFixed(2)} ms: unstable audio clock (Bluetooth/AirPlay or different interfaces for input and output). Use a wired loudspeaker and the same interface.`);
    if (q.arr && q.arr.out !== null) add('err', 'time', 'Peak at an impossible time', `The highest impulse peak is at ${q.arr.out.toFixed(0)} ms, and the sound cannot have arrived then. This is usually a recording fault (audio dropout) or a way that is too quiet. Raise the level, close other audio programs and measure again.`);
    else if (q.arr && q.arr.leak) add('warn', 'leak', 'Signal leaking into the microphone input', 'There is a click at time zero, before the sound arrives. The app ignored it when finding the arrival. For a better measurement, raise the level of the way, turn off direct monitoring on the interface and keep the microphone cable away from the others.');
    if (q.delayMs > 120) add('warn', 'lat', 'Very high system delay', `${q.delayMs.toFixed(0)} ms — typical of Bluetooth/AirPlay or a TV with processing. Prefer a wired connection and turn off the “sound modes” of the receiver/TV.`);
    if (q.reflections && q.reflections.length) {
      const strong = q.reflections.filter(r => r.db > c.reflDb);
      if (strong.length) add('warn', 'refl', 'Strong reflection near the microphone or the loudspeaker',
        strong.map(r => `${r.ms.toFixed(1)} ms (≈${r.m.toFixed(2)} m of extra path, ${r.db.toFixed(0)} dB): cancellations at ~${Math.round(r.notch)}, ${Math.round(3 * r.notch)}, ${Math.round(5 * r.notch)} Hz`).join('; ')
        + '. Move the microphone away from tables, seat backs and walls, use a stand at ear height and aim it at the loudspeaker (or up, depending on the calibration).');
    }
    if (q.rt && q.rt.length) {
      const mid = q.rt.filter(b => b.f >= 500 && b.f <= 1000 && b.t20).map(b => b.t20);
      const lowB = q.rt.filter(b => b.f <= 125 && b.t20).map(b => b.t20);
      const early = q.rt.filter(b => b.f >= 500 && b.f <= 1000 && b.edt && b.dr >= 15).map(b => b.edt), tE = early.length ? early.reduce((a, b) => a + b, 0) / early.length : 0;
      if (!mid.length && tE > Math.max(1, c.maxRt)) add('warn', 'rt', `Reverberant space (estimated RT60: ${tE.toFixed(1)} s or more)`, 'Estimated only from the beginning of the decay, because the end was hidden in noise or outside the recording. EQ should be limited to the lows (modes); in the mids/highs the correction does not improve perception.');
      else if (!mid.length) add('info', 'rt', 'RT60 could not be calculated', 'Insufficient decay dynamic range (high noise or short window).');
      else {
        const t = mid.reduce((a, b) => a + b, 0) / mid.length;
        if (t > c.maxRt) add('warn', 'rt', `Reverberant space (RT60 ≈ ${t.toFixed(2)} s)`, `Above ${String(c.maxRt)} s. EQ should be limited to the lows (modes); in the mids/highs the correction does not improve perception. Rugs, curtains, sofas and absorbing panels help more.`);
        if (lowB.length && Math.max(...lowB) > 2 * t && Math.max(...lowB) > 0.5) add('info', 'modes', 'Long decay in the lows', `Low-frequency RT60 ≈ ${Math.max(...lowB).toFixed(2)} s: strong resonant modes. EQ cuts the peaks well, but does not shorten the “boom” the way treatment (bass traps) does.`);
      }
      if (c.minC50 > 0) { const v = c50Mid(q.rt); // clareza é da sala, não da medição: não mexe na nota
        if (v !== null && v < c.minC50) add('info', 'c50', `Low speech clarity (C50 of ${v.toFixed(1)} dB)`, `Average from 500 Hz to 2 kHz; the goal is ${String(c.minC50)} dB or more. EQ does not increase clarity: move the loudspeaker closer, aim it only at the audience or treat the room.`); }
      const b1k = q.rt.find(b => b.f === 1000);
      if (b1k && b1k.drr > 10) add('info', 'near', 'Microphone too close to the loudspeaker', `Direct sound ${b1k.drr.toFixed(0)} dB above the reflected sound: near-field measurement, it does not represent the listening position. Measure where you listen.`);
      if (b1k && b1k.drr < -12) add('info', 'far', 'Little direct sound at the microphone', 'Too much reflected sound relative to the direct sound: check that the microphone is not obstructed and use more smoothing above ~500 Hz.');
    }
    if (m.coh) {
      const bad = new Uint8Array(grid.length);
      for (let i = 0; i < grid.length; i++) { w[i] *= ramp(m.coh[i], c.cohThr - 0.3, c.cohThr); bad[i] = m.coh[i] < c.cohThr ? 1 : 0; }
      const mc = median(Array.from(m.coh).slice(iLo, iHi + 1)), bands = bandsBelow(bad, grid, iLo, iHi);
      if (mc < c.cohThr) add('err', 'coh', 'Low coherence', `Median coherence ${mc.toFixed(2)} (minimum ${String(c.cohThr)}). Noise, reverberation or wrong delay: raise the level, use slower averaging or measure with a sweep.`);
      else if (bands.length) add('warn', 'coh', 'Low coherence in part of the range', `Below ${String(c.cohThr)} at ${bands.join(', ')}. These ranges will have reduced weight.`);
    }
    // Fora da faixa do Auto-EQ a coerência não muda o peso dos filtros, mas a curva ali também não é confiável: desconta da nota.
    // Só em sistemas de faixa larga (c.cohWide): num sub ou numa via do crossover, é normal não haver sinal no resto.
    let cohOut = 0;
    if (m.coh && c.cohWide) {
      const bad = new Uint8Array(grid.length); let n = 0, tot = 0;
      for (let i = 0; i < grid.length; i++) if (grid[i] >= 40 && grid[i] <= 16000) { tot++; if ((i < iLo || i > iHi) && m.coh[i] < c.cohThr) { bad[i] = 1; n++; } }
      const bands = bandsBelow(bad, grid, 0, grid.length - 1);
      if (n / tot > 0.1 && bands.length) { cohOut = n / tot; add('warn', 'cohout', 'Low coherence outside the Auto-EQ range', `Below ${String(c.cohThr)} at ${bands.slice(0, 5).join(', ')}${bands.length > 5 ? '…' : ''}. It does not affect the filters in this range, but don't draw conclusions from the curve there. Check the delay and the noise; with music, there may be no signal there.`); }
    }
    // Posições
    if (m.spatialStd) {
      const bad = new Uint8Array(grid.length);
      for (let i = 0; i < grid.length; i++) { w[i] *= 1 - 0.75 * ramp(m.spatialStd[i], c.maxSpatial, c.maxSpatial * 2); bad[i] = m.spatialStd[i] > c.maxSpatial ? 1 : 0; }
      const bands = bandsBelow(bad, grid, iLo, iHi);
      if (bands.length) add('warn', 'pos', 'Response changes a lot between positions', `Deviation > ${c.maxSpatial} dB between the ${m.positions} positions at ${bands.join(', ')}. The EQ will be gentler there: correcting one point would make the others worse.`);
    } else if (m.source === 'mic' && c.fLo < 300) add('info', 'one', 'Measurement from a single position', 'Low-frequency modes change every 30–50 cm. Measure 3 to 9 points around the listening position and use “Average of checked”.');
    if (m.sourceFindings) for (const s of m.sourceFindings) if (s.sev !== 'info') add(s.sev === 'err' ? 'warn' : 'info', 'src-' + s.code, `${s.pos}: ${s.title}`, s.detail);
    // Cancelamentos
    const nulls = findNulls(m.db, grid);
    for (let i = 0; i < grid.length; i++) if (nulls.narrow[i]) w[i] = Math.min(w[i], 0.15); else if (nulls.mark[i]) w[i] = Math.min(w[i], 0.6); // no vale largo a medição vale (dá para cortar); só não se reforça
    const nIn = nulls.list.filter(n => n.f >= grid[iLo] && n.f <= grid[iHi]);
    if (nIn.length) add('info', 'null', `${nIn.length} cancellation(s) detected`, `Dips at ${nIn.slice(0, 5).map(n => fmtF(n.f) + (n.wide ? ` (wide: a nearby wall or floor, about ${wallDist(n.f).toFixed(2)} m from the loudspeaker if it is the rear wall)` : '')).join(', ')}: interference between the loudspeaker and reflections/boundaries. They will not be boosted (EQ does not fill cancellations); move the loudspeaker or the listener.`);
    if (c.room && c.room.wall > 0) { // 1º cancelamento da parede atrás da caixa: 343 / (4 × distância)
      const f0 = wallDist(c.room.wall), hit = nulls.list.filter(n => Math.abs(Math.log2(n.f / f0)) < 1 / 4).sort((a, b) => Math.abs(Math.log2(a.f / f0)) - Math.abs(Math.log2(b.f / f0)))[0], d = String(c.room.wall);
      add('info', 'wall', hit ? `The dip at ${fmtF(hit.f)} matches the wall behind the loudspeaker` : `Wall behind the loudspeaker: no dip near ${fmtF(f0)}`,
        hit ? `With the loudspeaker ${d} m from the wall, the cancellation is expected near ${fmtF(f0)}. Moving the loudspeaker against the wall raises the dip frequency; moving it away lowers it. Measure again to confirm.` : `At ${d} m from the wall, the cancellation would be expected there and did not appear in this measurement.`);
    }
    // Ambiente
    if (c.room && c.room.V > 0 && q.rt) {
      const mid = q.rt.filter(b => b.f >= 250 && b.f <= 1000 && b.t20).map(b => b.t20);
      if (mid.length) { const t = mid.reduce((a, b) => a + b) / mid.length, fs_ = 2000 * Math.sqrt(t / c.room.V);
        if (c.fHi > 4 * fs_) add('info', 'schroeder', `EQ range extends beyond the modal region`, `Schroeder frequency ≈ ${Math.round(fs_)} Hz. Above ~${Math.round(4 * fs_)} Hz the room is “statistical”: prefer a few broad, gentle filters.`); }
    }
    if (m.same && m.same.length) add('warn', 'same', 'Repeated positions in the average', `${m.same.map(g => g.join(', ')).join('; ')}: the microphone seems to have stayed in the same spot. The average counts that point more than once and does not show how the sound changes across the area.`);
    if (falha) w.fill(0);
    // Suaviza o peso (evita degraus) e calcula a cobertura
    const ws = smooth(Array.from(w, v => 10 * Math.log10(Math.max(v, 1e-4))), 12, grid).map(v => Math.pow(10, v / 10));
    let cov = 0; for (let i = iLo; i <= iHi; i++) cov += ws[i] >= 0.5 ? 1 : 0; cov /= (iHi - iLo + 1);
    if (cov < 0.6) add('warn', 'cov', 'Little reliable range', `Only ${(cov * 100).toFixed(0)}% of the adjustment range has adequate confidence. The calculated EQ will be partial.`);
    const nErr = F.filter(f => f.sev === 'err').length, nWarn = F.filter(f => f.sev === 'warn').length;
    // ÍNDICE HEURÍSTICO (não é probabilidade nem percentual de confiança): base pela cobertura − penalidade por alerta.
    const cohPen = Math.min(40, 60 * cohOut), base = 100 * (0.4 + 0.6 * cov), score = falha ? 0 : Math.max(0, Math.min(100, Math.round(base - 25 * nErr - 7 * nWarn - cohPen)));
    const rating = score >= 75 ? 'Good' : score >= 50 ? 'Acceptable — review the alerts' : 'Insufficient — repeat the measurement';
    F.sort((a, b) => ({ err: 0, warn: 1, info: 2 }[a.sev] - { err: 0, warn: 1, info: 2 }[b.sev]));
    const components = { coverage: cov, base, errors: nErr, errPen: 25 * nErr, warnings: nWarn, warnPen: 7 * nWarn, cohPen, falha };
    // critérios verificáveis, cada um com o valor medido e o limite usado (null = não medido nesta medição)
    const sl = a => Array.from(a).slice(iLo, iHi + 1), crit = [];
    crit.push({ name: 'Median SNR in the range', value: q.snr ? median(sl(q.snr)) : null, unit: 'dB', limit: `≥ ${c.minSnr}`, ok: q.snr ? median(sl(q.snr)) >= c.minSnr : null });
    crit.push({ name: 'Repeatability between sweeps (median)', value: q.repStd ? median(sl(q.repStd)) : null, unit: 'dB', limit: `≤ ${c.maxRep}`, ok: q.repStd ? median(sl(q.repStd)) <= c.maxRep : null });
    // a mediana não enxerga uma falha que pega só parte da faixa
    const rw = q.repStd ? repeatGap(q.repStd, q.snr, c.maxRep, c.minSnr, iLo, iHi, grid).oct : null;
    crit.push({ name: 'Widest range with differing repetitions', value: rw, unit: 'oct.', limit: `< ${REP_WIDE}`, ok: rw === null ? null : rw < REP_WIDE });
    crit.push({ name: 'Delay variation between repetitions', value: q.jitterMs !== undefined ? q.jitterMs : null, unit: 'ms', limit: '≤ 0.3', ok: q.jitterMs !== undefined ? q.jitterMs <= 0.3 : null });
    crit.push({ name: 'Median coherence', value: m.coh ? median(sl(m.coh)) : null, unit: '', limit: `≥ ${c.cohThr}`, ok: m.coh ? median(sl(m.coh)) >= c.cohThr : null });
    const rStrong = q.reflections && q.reflections.length ? Math.max(...q.reflections.map(r => r.db)) : null;
    crit.push({ name: 'Strongest reflection (relative to direct)', value: q.reflections ? (rStrong ?? -Infinity) : null, unit: 'dB', limit: `≤ ${c.reflDb}`, ok: q.reflections ? !(rStrong > c.reflDb) : null });
    crit.push({ name: 'Input peak', value: q.peakIn !== undefined ? q.peakIn : null, unit: 'dBFS', limit: '−40 to −1', ok: q.peakIn !== undefined ? q.peakIn <= -1 && q.peakIn >= -40 : null });
    if (c.minC50 > 0) { const v = q.rt ? c50Mid(q.rt) : null; crit.push({ name: 'Clarity C50 (500 Hz to 2 kHz)', value: v, unit: 'dB', limit: `≥ ${c.minC50}`, ok: v === null ? null : v >= c.minC50 }); }
    if (m.spatialStd) crit.push({ name: 'Deviation between positions (median)', value: median(sl(m.spatialStd)), unit: 'dB', limit: `≤ ${c.maxSpatial}`, ok: median(sl(m.spatialStd)) <= c.maxSpatial });
    return { findings: F, weight: Float64Array.from(ws), noBoost: nulls.mark, nulls: nulls.list, score, rating, coverage: cov, components, criteria: crit };
  }

  /* Diagnóstico: o que derrubou a nota de uma medição, quanto cada causa custa e o que fazer.
   * A perda de cada causa sai da própria conta da nota: refaz a avaliação como se aquela causa não existisse.
   * onde: 'medir' = melhora medindo de outro jeito; 'equip' = equipamento; 'sala' = do ambiente, repetir a medição não muda.
   * Devolve { score, best, items: [{code, onde, gain, title, why, steps, act}] }; best = nota estimada sem as causas que não são da sala (null: quase não há sinal, não dá para estimar). */
  function diagnose(m, c, grid = GRID) {
    const q = m.q || {}, a = assess(m, c, grid), has = k => a.findings.some(f => f.code === k && f.sev !== 'info'), bruta = x => x.components.falha ? 0 : x.components.base - x.components.errPen - x.components.warnPen - x.components.cohPen;
    const n0 = x => x.toFixed(0), hz = f => f >= 1000 ? (f / 1000).toFixed(1) + ' kHz' : f.toFixed(0) + ' Hz', tit = k => (a.findings.find(f => f.code === k) || {}).title;
    let iLo = Math.max(0, grid.findIndex(f => f >= c.fLo)), iHi = grid.length - 1; while (iHi > iLo && grid[iHi] > c.fHi) iHi--;
    const mq = o => x => ({ ...x, q: { ...x.q, ...o } }), items = []; // sem: a mesma medição sem aquela causa
    const add = (code, onde, title, why, steps, sem, act) => { items.push({ code, onde, title, why, steps: steps.filter(Boolean), act: act || null, sem }); };
    const pico = q.peakIn, folga = pico !== undefined ? Math.floor(-6 - pico) : null, falha = a.components.falha, mudo = !!falha || !!q.snr && has('snr') && median(Array.from(q.snr).slice(iLo, iHi + 1)) < 10, forte = has('clip') || has('thd') && !mudo; // mudo: quase só ruído na gravação; distorção, repetição e tempo medidos aí não querem dizer nada
    if (falha === 'mute') add('mute', 'medir', tit('mute'), q.peakIn < -60 ? `The peak was ${n0(pico).replace('-', '−')} dBFS, practically silence.` : 'The only signal arrived at time zero, without the time sound takes to travel through air. It is leakage inside the interface.',
      ['Check that the input interface and the microphone channel are the right ones.', 'Check the cable, +48V and the microphone gain.', 'Check that the speaker played: output channel, mute on the processor and amplifier switched on.', 'Use Check levels before measuring again.'], x => ({ ...x, semFalha: true }), 'levels');
    if (falha === 'noref') add('noref', 'equip', tit('noref'), 'The repetitions differ by tens of dB: in at least one of them the app did not get the sweep back to compare. The microphone may have recorded fine.',
      ['Check the cable from the interface output to the reference input: connection, bad contact and correct channel.', 'Check the gain of the reference input.', 'If the cable fails again, use the internal reference.', 'Close other audio programs, which can also interrupt the recording.'], x => ({ ...x, semFalha: true }), 'levels');
    // nível
    if (has('clip')) add('clip', 'medir', tit('clip'), 'With a clipped input, the whole curve is wrong. This is the first item to fix.',
      [`Lower the microphone gain on the interface by about ${Math.max(6, Math.ceil(pico + 12))} dB. The ideal peak is between −20 and −6 dBFS.`, 'If the peak light on the interface still comes on, lower the loudspeaker volume too.', 'Use Check levels before measuring again.'], mq({ peakIn: -12 }), 'levels');
    if (has('low') && !falha) add('low', 'medir', tit('low'), `The peak was ${n0(pico).replace('-', '−')} dBFS. The ideal is between −20 and −6.`,
      ['First raise the loudspeaker or amplifier volume: this lifts the signal above the room noise.', 'If the loudspeaker is already loud, raise the microphone gain on the interface and check +48V.', 'Use Check levels before measuring again.'], mq({ peakIn: -12 }), 'levels');
    if (has('proc')) add('proc', 'equip', tit('proc'), 'The system is changing the level and cutting microphone sounds during the measurement.',
      ['On the Mac, while the app is measuring, open Control Center, click Mic Mode and choose Standard.', 'On Windows, turn off audio enhancements in the microphone properties.', 'Prefer a measurement microphone connected to the audio interface.'], mq({ processing: false }));
    if (has('mic')) add('mic', 'equip', tit('mic'), 'This type of microphone does not measure the lows well, and its own curve becomes part of the measurement.',
      ['Choose the audio interface with the measurement microphone in Input device.', 'If you do not have one, use the result only to compare positions, not to calculate EQ.'], x => x);
    // ruído
    if (has('snr') && q.snr && !falha) {
      const bom = i => q.snr[i] >= c.minSnr, gap = Math.round(PPO / 6); let best = [0, -1], s0 = -1, last = -1; // maior trecho contínuo acima do limite, tolerando falhas de 1/6 de oitava
      for (let i = iLo; i <= iHi; i++) if (bom(i)) { if (s0 < 0 || i - last > gap) s0 = i; last = i; if (last - s0 > best[1] - best[0]) best = [s0, last]; }
      const [b0, b1] = best, temFaixa = b1 - b0 >= PPO, lvl = temFaixa ? median(Array.from(m.db).slice(b0, b1 + 1)) : 0;
      const fora = !mudo && temFaixa && b0 - iLo >= PPO / 4 && median(Array.from(m.db).slice(iLo, b0)) < lvl - 12; // embaixo a caixa quase não toca: ali não falta silêncio, falta caixa
      const ini = fora ? b0 : iLo, ruins = []; for (let i = ini; i <= iHi; i++) if (!bom(i)) ruins.push(i);
      const falta = ruins.length ? Math.max(1, Math.ceil(c.minSnr - ruins.map(i => q.snr[i]).sort((x, y) => x - y)[Math.floor(ruins.length * 0.1)])) : 0, grave = ruins.length && grid[ruins[Math.floor(ruins.length / 2)]] < 200;
      const lim = x => ({ ...x, q: { ...x.q, snr: new Float64Array(grid.length).fill(99), thdR: x.q.thdR ? Array.from(x.q.thdR, (v, i) => q.snr[i] > c.minSnr ? v : 99) : x.q.thdR } }); // onde havia ruído a distorção não foi medida
      const T = q.T, R = q.reps, seg = T && T < 12 ? 12 : 0, rep = R && R < 4 ? 4 : 0, ganhoT = (seg ? 10 * Math.log10(seg / T) : 0) + (rep ? 10 * Math.log10(rep / R) : 0);
      const passos = mudo ? ['First check that the sound gets out: output interface and channel, mutes in the processor, amplifier on and volume.', 'Check the input: microphone interface and channel, cable, +48V and gain.', 'Use Test output and then Check levels. Only measure when the signal is 30 dB above the noise.'] : [];
      if (fora) passos.push(c.via ? `Below ${hz(grid[b0])} this way barely plays, and silence does not solve that. In step 1, check the frequency from which it should play.` : `Below ${hz(grid[b0])} the loudspeaker barely plays in this measurement, and silence does not solve that. Start the Auto-EQ range at ${hz(Math.ceil(grid[b0]))}: EQ should not boost what the loudspeaker does not reproduce.`);
      if (falta && !mudo) {
        if (forte) passos.push('Do not raise the volume: the measurement already shows distortion or clipping. Gain through silence and sweep time.');
        else if (folga !== null && folga >= 3) passos.push(`Raise the loudspeaker volume by about ${Math.min(folga, Math.max(3, falta))} dB. The peak was ${n0(pico).replace('-', '−')} dBFS and can go up to −6. Raising only the microphone gain does not help, because the noise rises with it.`);
        else passos.push('The input is already near the limit. To gain volume, turn the loudspeaker up and the microphone gain down by the same amount.');
        if (ganhoT >= 2) passos.push(`Use a ${seg || T} s sweep with ${rep || R} repetitions: the noise drops by about ${n0(ganhoT)} dB without raising the volume.`);
        passos.push(grave ? 'The noise is in the lows: turn off air conditioning, exhaust fans and refrigerators, wait for traffic to pass and put the stand on a rug or foam.' : 'The noise is in the mids and highs: turn off fans and projectors, close doors and windows and ask for complete silence during the sweep.');
        passos.push('If possible, move the microphone closer to the loudspeaker: half the distance gives up to 6 dB more direct sound.');
      }
      add('snr', 'medir', mudo ? 'The loudspeaker sound barely reaches the microphone' : tit('snr'), mudo ? 'The recording is almost only noise. Until that changes, the other items do not matter.' : falta ? `About ${falta} dB are missing between the loudspeaker sound and the noise in the worst ranges.` : 'The signal only disappears in the lowest range, where the loudspeaker does not respond.', passos, lim,
        mudo ? 'levels' : fora ? { k: 'range', lo: Math.ceil(grid[b0]) } : ganhoT >= 2 ? { k: 'sweep', T: seg || T, reps: rep || R } : null);
    }
    if (has('thd') && !mudo) add('thd', 'medir', tit('thd'), 'The loudspeaker, the amplifier or the microphone went past its limit during the sweep.',
      ['Lower the loudspeaker volume by 6 dB and measure again.', has('snr') && 'As there is also noise, compensate with a longer sweep and more repetitions, not with volume.', 'If the distortion stays the same at low volume, look for something rattling, a limiter on in the processor or a faulty driver.', 'If it only appears in the lowest range, start the Auto-EQ range above it.'], mq({ thdR: undefined }));
    // repetições e tempo
    if (has('rep') && !mudo) add('rep', 'medir', tit('rep'), 'Something changed between one sweep and the next.',
      ['Use a stand. Do not hold the microphone or stay near it during the sweep.', 'Nobody should walk, talk or move doors until the end.', 'Close other programs: an audio dropout ruins one of the repetitions.', q.reps && q.reps < 4 && 'Use 4 repetitions, so that one failure weighs less in the average.'], mq({ repStd: undefined }), q.T && q.reps < 4 ? { k: 'sweep', T: q.T, reps: 4 } : null);
    if (has('jit') && !mudo) add('jit', 'equip', tit('jit'), 'The input and the output do not share the same clock.', ['Use the same interface for the microphone and the loudspeaker.', 'Connect the loudspeaker by cable, without Bluetooth or AirPlay.', 'Close other audio programs and measure again.'], mq({ jitterMs: 0 }));
    if (has('time') && !mudo) add('time', 'medir', tit('time'), 'The app did not find the moment when the sound reached the microphone.', ['Check that the right loudspeaker is playing and that the microphone gets signal.', 'Raise the volume and use Check levels.', 'Close other audio programs and measure again.'], mq({ arr: null }), 'levels');
    if (has('leak') && !mudo) add('leak', 'equip', tit('leak'), 'The signal sent to the loudspeaker also enters directly through the interface.', ['Turn off Direct Monitor on the interface.', 'Keep the microphone cable away from the output cables.', 'Raise the loudspeaker volume.'], mq({ arr: null }));
    if (has('lat') && !falha) add('lat', 'equip', tit('lat'), 'The sound goes through a wireless path or a device that processes the audio.', ['Connect the loudspeaker by cable.', 'Turn off sound modes, automatic equalization and lip sync on the receiver or TV.'], mq({ delayMs: undefined }));
    // tempo real
    if ((has('coh') || has('cohout')) && m.coh) {
      const al = cohAlert(m.coh, c.cohThr, grid, 40, 16000, m.phase), k = al ? al.cause : 'part', fd = k === 'delay' || k === 'all' || k === 'sala' ? phaseDelay(m.phase, true, grid) : null, alto = !forte && folga !== null && folga >= 3 && `Raise the loudspeaker volume: the peak was ${n0(pico).replace('-', '−')} dBFS and can go up to −6.`;
      const longe = k === 'sala' && fd.fit < 0.93, erro = k !== 'sala' && fd && fd.fit >= FASE_OK && Math.abs(fd.ms) >= 0.2 ? Math.abs(fd.ms) : 0; // ruído some na média e a fase fica lisa; reflexão não some
      if (k === 'sala') add('coh', 'medir', longe ? 'Too little direct sound to measure with pink noise' : 'Low coherence caused by noise', longe ? `The delay is right. Most likely the microphone is far from the speaker and gets more reflected than direct sound.${c.direto ? ` In the sweep "${c.direto.nome}", reflected sound exceeded direct sound by ${n0(-c.direto.drr)} dB at 1 kHz.` : ''}` : 'The delay is right. Most likely there was noise in the venue during the capture.',
        longe ? ['To measure with pink noise, put the microphone 2 or 3 m from the speaker. If coherence rises, distance was the cause.', 'To measure where the audience is, use Sweep: it copes well with reverberation.', 'Volume, silence and the Delay finder do not solve this case.'] : [alto, 'Use slow or infinite averaging and wait about 20 seconds with a steady curve before capturing.', 'If the noise cannot be turned off, measure with Sweep.', 'There is no need to touch the Delay finder.'], x => ({ ...x, coh: undefined }));
      else
      add('coh', 'medir', tit('coh') || tit('cohout'), erro ? `The delay is off by about ${erro.toFixed(1)} ms.` : k === 'delay' ? 'Coherence drops towards the highs: a wrong delay is most likely.' : k === 'low' ? 'Coherence is worse in the lows: there is too little signal or too much noise there.' : k === 'all' ? 'Coherence is low almost everywhere: the microphone and the reference do not match.' : 'Part of what reaches the microphone does not come from the signal sent.',
        [k !== 'low' && 'Use the Delay finder with the microphone already in place and repeat it whenever you move the microphone.', k === 'all' && 'Check that the reference is the same signal that goes to the loudspeaker.', alto, 'Use slow or infinite averaging and wait about 20 seconds with a steady curve before capturing.', 'In a noisy or reverberant place, measure with Sweep: it tolerates much more noise than pink noise does.'],
        x => ({ ...x, coh: undefined }), k === 'delay' || k === 'all' ? 'delay' : null);
    }
    // o que é do lugar
    if (has('refl') && !mudo) {
      const r = q.reflections.filter(x => x.db > c.reflDb).sort((x, y) => y.db - x.db)[0];
      add('refl', 'medir', tit('refl'), `The strongest one arrives ${r.ms.toFixed(1)} ms after the direct sound, with ${r.m.toFixed(1)} m of extra path.`,
        [r.m < 1 ? 'The extra path is short: look for a table, seat back, console or wall very close to the microphone or the loudspeaker and move them apart.' : 'The extra path is long: most likely the floor, the ceiling or a wall. Move the microphone away from the wall and try another height.', 'Put the microphone on a stand, at ear height, with nothing between it and the loudspeaker.', 'Move the microphone 50 cm and measure again. If the reflection stays the same, it belongs to the loudspeaker or the room: accept it and use the average of several positions.'], mq({ reflections: [] }));
    }
    if (has('rt') && !falha) add('rt', 'sala', tit('rt'), 'It is the room, not the measurement: measuring again in the same place does not change this item.',
      ['For a church, warehouse or concert, choose the environment in the target curve: the reverberation limit rises to suit the type of place.', 'Measure closer to the loudspeaker if you want to see more of the loudspeaker and less of the room.', 'Limit EQ to the lows. Reverberation is reduced with curtains, rugs and panels.'], mq({ rt: undefined }));
    if (has('pos')) add('pos', 'sala', tit('pos'), 'Each place hears different lows. The app already softens the EQ in these ranges.', ['Measure more positions, all inside the listening area.', 'Do not mix places that are far apart in the average.'], x => ({ ...x, spatialStd: undefined }));
    if (has('same')) add('same', 'medir', tit('same'), `${m.same.map(g => g.join(', ')).join('; ')}: delay and reflections are the same, as if the microphone had not moved.`, ['Leave only one of each group checked and calculate the average again.', 'Move the microphone 30 to 50 cm between positions, within the listening area.'], x => ({ ...x, same: undefined }));
    const src = (m.sourceFindings || []).filter(s => s.sev === 'err'), pos = [...new Set(src.map(s => s.pos))];
    if (pos.length) add('src', 'medir', 'A position in the average has a problem', `${pos.slice(0, 3).join(', ')}${pos.length > 3 ? '…' : ''}: the fault in this measurement goes into the average.`, ['Uncheck or redo this measurement and calculate the average again.', 'Open its diagnosis to see the cause.'], x => ({ ...x, sourceFindings: (x.sourceFindings || []).filter(s => s.sev !== 'err') }));
    // perdas: cada causa sozinha e todas as que não são da sala juntas
    const semMic = x => ({ ...c, deviceLabel: x ? '' : c.deviceLabel }), nota = bruta(a);
    for (const it of items) it.gain = Math.max(0, Math.round(bruta(assess(it.sem(m), semMic(it.code === 'mic'), grid)) - nota));
    let limpa = m; for (const it of items) if (it.onde !== 'sala') limpa = it.sem(limpa);
    const boa = assess(limpa, semMic(items.some(i => i.code === 'mic')), grid), best = mudo ? null : Math.max(a.score, boa.score);
    let tudo = limpa; for (const it of items) if (it.onde === 'sala') tudo = it.sem(tudo);
    const resto = 60 * (1 - assess(tudo, semMic(true), grid).coverage); // o que sobra de faixa perdida vem dos cancelamentos
    if (resto >= 5 && !mudo) items.push({ code: 'null', onde: 'sala', gain: Math.round(resto), title: 'Cancellations in the adjustment range', why: 'These are dips caused by the combination of loudspeaker, room and microphone position. The app does not boost them and gives these ranges less weight.', steps: ['Measure 3 to 9 positions and average them: dips from a single point even out.', 'If the dip appears in all of them, move the loudspeaker relative to the wall.'], act: null });
    const peso = { mute: -1, noref: -1, clip: 0, ...(mudo && { snr: 0 }), time: 1, proc: 2 }; // o que invalida o resto vem primeiro
    items.sort((x, y) => (x.onde === 'sala') - (y.onde === 'sala') || (peso[x.code] ?? 9) - (peso[y.code] ?? 9) || y.gain - x.gain);
    for (const it of items) { delete it.sem; if (typeof it.act === 'string') it.act = { k: it.act }; }
    return { score: a.score, best, items };
  }

  const wallDist = x => 343 / (4 * x); // distância (m) ↔ frequência (Hz) do 1º cancelamento da parede atrás da caixa
  const c50Mid = rt => { const v = rt.filter(b => b.f >= 500 && b.f <= 2000 && Number.isFinite(b.c50)).map(b => b.c50); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  function roomModes(L, W, H, fMax = 300) {
    const out = [];
    for (const [d, n0] of [[L, 'C'], [W, 'L'], [H, 'A']]) if (d > 0) for (let n = 1; n * 171.5 / d <= fMax; n++) out.push({ f: n * 171.5 / d, dim: n0, n });
    return out.sort((a, b) => a.f - b.f);
  }

  // =====================================================================
  // ---------- Resposta complexa (fase) e crossover multi-vias ----------
  // =====================================================================
  // Janela assimétrica: meia-Hann na esquerda (L amostras) e nos últimos 50 % da direita (R amostras)
  function segLR(ir, start, L, R, TL = L) { // TL: comprimento da rampa de subida (o resto da parte esquerda fica plano)
    const n = L + R, out = new Float64Array(n), N = ir.length, tr = Math.max(1, R >> 1);
    for (let i = 0; i < n; i++) {
      let w = 1;
      if (i < TL) w = 0.5 - 0.5 * Math.cos(Math.PI * i / TL);
      else if (i > n - tr) w = 0.5 - 0.5 * Math.cos(Math.PI * (n - i) / tr);
      out[i] = ir[((start + i) % N + N) % N] * w;
    }
    return out;
  }
  // Resposta complexa na grade, com a referência de tempo deslocada em refShift amostras
  function cplxOnGrid(seg, fs, grid, refShift) {
    const N = Math.max(1 << 16, nextPow2(seg.length * 4));
    const re = new Float64Array(N), im = new Float64Array(N); re.set(seg); fft(re, im);
    const R = new Float64Array(grid.length), I = new Float64Array(grid.length);
    for (let i = 0; i < grid.length; i++) {
      const f = Math.min(grid[i], fs / 2 * 0.999), x = f * N / fs, k = Math.floor(x), t = x - k;
      const r = re[k] + t * (re[k + 1] - re[k]), m = im[k] + t * (im[k + 1] - im[k]);
      const ph = 2 * Math.PI * f * refShift / fs, c = Math.cos(ph), sn = Math.sin(ph);
      R[i] = r * c - m * sn; I[i] = r * sn + m * c;
    }
    return { re: R, im: I };
  }
  // Janela dependente da frequência (FDW): ~"cycles" ciclos por frequência, de 3 ms a 384 ms.
  // Fase referenciada ao pico da IR (pk); o tempo absoluto fica guardado em pk.
  // Início do som: recua a partir do pico enquanto houver amostras acima de −20 dB do pico (lacunas de até 1 ms), até 40 ms.
  // Em fontes de banda estreita (sub com passa-baixas íngreme) o pico vem vários ms depois do início da energia.
  function onsetIndex(ir, pk, fs, relDb = -20, maxMs = 40) {
    const N = ir.length, thr = Math.abs(ir[((pk % N) + N) % N]) * Math.pow(10, relDb / 20), gap = Math.round(fs * 0.001), lim = Math.round(fs * maxMs / 1000);
    let on = pk;
    for (;;) { let found = -1; for (let k = 1; k <= gap; k++) { const i = on - k; if (pk - i > lim) break; if (Math.abs(ir[((i % N) + N) % N]) >= thr) found = i; } if (found < 0) break; on = found; }
    return on;
  }
  // comprimento (s) do lado direito da janela dependente da frequência usada em f
  const fdwLength = (f, cycles = 8) => Math.min(0.384, Math.max(0.003, cycles / f));
  function fdwResponse(ir, pk, fs, cycles = 8, grid = GRID) {
    // lado esquerdo: do início do som − 1 ms até o pico (mínimo 2 ms), com rampa de 1 ms antes do início do som
    const on = onsetIndex(ir, pk, fs), TL = Math.round(fs * 0.001), L = Math.max(Math.round(fs * 0.002), pk - on + TL), Ws = [];
    for (let j = 0; j < 8; j++) Ws.push(0.003 * Math.pow(2, j));
    const resp = Ws.map(w => cplxOnGrid(segLR(ir, pk - L, L, Math.round(w * fs), Math.min(TL, L)), fs, grid, L));
    const re = new Float64Array(grid.length), im = new Float64Array(grid.length);
    for (let i = 0; i < grid.length; i++) {
      const Ld = fdwLength(grid[i], cycles);
      const u = Math.log2(Ld / Ws[0]), j = Math.min(6, Math.floor(u)), t = u - j;
      re[i] = resp[j].re[i] * (1 - t) + resp[j + 1].re[i] * t;
      im[i] = resp[j].im[i] * (1 - t) + resp[j + 1].im[i] * t;
    }
    return { re, im };
  }

  // ---- filtros de crossover (Butterworth / Linkwitz-Riley) como seções biquad ----
  function firstOrder(kind, fc, fs) {
    const K = Math.tan(Math.PI * fc / fs), a1 = (K - 1) / (K + 1);
    return kind === 'LP' ? { b0: K / (1 + K), b1: K / (1 + K), b2: 0, a1, a2: 0 } : { b0: 1 / (1 + K), b1: -1 / (1 + K), b2: 0, a1, a2: 0 };
  }
  function butterSections(kind, n, fc, fs) {
    const out = [];
    // Q de cada par de polos: ordem par → ângulo (2k−1)π/2n; ordem ímpar → kπ/n (a 3ª ordem é 1 polo + 1 seção de Q = 1)
    for (let k = 1; k <= Math.floor(n / 2); k++) out.push(rbj(kind, fc, 1 / (2 * Math.cos(n % 2 ? k * Math.PI / n : (2 * k - 1) * Math.PI / (2 * n))), fs));
    if (n % 2) out.push(firstOrder(kind, fc, fs));
    return out;
  }
  // type: LR12, LR24, LR48, BW12, BW18, BW24 (dB/oitava)
  function xoSections(kind, type, fc, fs) {
    if (!type || !fc) return [];
    const fam = type.slice(0, 2), ord = parseInt(type.slice(2), 10) / 6;
    if (fam === 'LR') { const h = butterSections(kind, ord / 2, fc, fs); return [...h, ...h]; }
    return butterSections(kind, ord, fc, fs);
  }
  function sectionsCx(secs, fs, grid = GRID) {
    const re = new Float64Array(grid.length).fill(1), im = new Float64Array(grid.length);
    for (const c of secs) for (let i = 0; i < grid.length; i++) {
      const w = 2 * Math.PI * Math.min(grid[i], fs * 0.4999) / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
      const nr = c.b0 + c.b1 * c1 + c.b2 * c2, ni = -(c.b1 * s1 + c.b2 * s2), dr = 1 + c.a1 * c1 + c.a2 * c2, di = -(c.a1 * s1 + c.a2 * s2);
      const d = dr * dr + di * di, hr = (nr * dr + ni * di) / d, hi = (ni * dr - nr * di) / d;
      const r = re[i] * hr - im[i] * hi; im[i] = re[i] * hi + im[i] * hr; re[i] = r;
    }
    return { re, im };
  }
  // Remove da medição o filtro de proteção usado no DSP durante a medição (divisão complexa, limitada a +30 dB)
  function deembed(cx, type, fc, fs, grid = GRID) {
    if (!type || type === 'none' || !fc) return { re: Float64Array.from(cx.re), im: Float64Array.from(cx.im) };
    const F = sectionsCx(xoSections('HP', type, fc, fs), fs, grid), re = new Float64Array(grid.length), im = new Float64Array(grid.length), floor = Math.pow(10, -30 / 20);
    for (let i = 0; i < grid.length; i++) {
      let fr = F.re[i], fi = F.im[i]; const m = Math.hypot(fr, fi); if (m < floor) { fr *= floor / m; fi *= floor / m; }
      const d = fr * fr + fi * fi; re[i] = (cx.re[i] * fr + cx.im[i] * fi) / d; im[i] = (cx.im[i] * fr - cx.re[i] * fi) / d;
    }
    return { re, im };
  }
  const cxDb = (re, im) => Array.from(re, (r, i) => 10 * Math.log10(r * r + im[i] * im[i] + 1e-30));

  /* A via já vem filtrada pelo processador? Mede a inclinação da queda, de 6 a 24 dB abaixo do topo, em cada ponta que cruza com outra via.
   * A queda natural de um falante fica perto de 12 dB/oitava; a partir de 16 parece filtro. db: dB na grade, já sem a proteção informada;
   * band: faixa do sweep; o: {lp, hp} = pontas a examinar. Devolve [{side, fc, slope}] (fc = onde caiu 6 dB). */
  const FILTERED_SLOPE = 16;
  function preFiltered(db, band, o, grid = GRID) {
    const s = smooth(db, 6, grid), lo = band[0] * 1.15, hi = Math.min(band[1] / 1.15, 20000), out = [];
    let a = 0, b = grid.length - 1; while (grid[a] < lo) a++; while (grid[b] > hi) b--;
    const w = smooth(db, 2, grid); let top = a; for (let i = a; i <= b; i++) if (w[i] > w[top]) top = i;
    for (const [side, d, end] of [['hp', -1, a], ['lp', 1, b]]) {
      if (!o[side]) continue;
      let far = top; while (far !== end && s[far] > w[top] - 24) far += d;
      if (s[far] > w[top] - 15) continue; // a queda não aparece dentro do sweep
      let near = far; while (near !== top && s[near] < w[top] - 6) near -= d;
      const slope = (s[near] - s[far]) / (Math.abs(far - near) / PPO);
      // acima de 4 kHz, a queda de um grave ou médio costuma ser do próprio cone, que despenca depois da última ressonância
      if (slope >= FILTERED_SLOPE && !(side === 'lp' && grid[near] > 4000)) out.push({ side, fc: grid[near], slope });
    }
    return out;
  }

  /* Projeto do crossover.
   * ways (do grave para o agudo): [{name, kind, re, im (fase ref. ao pico), pk (amostras), fs, safeLo, safeHi, q?:{thdR, snr}}]
   * o: {target (forma do alvo em dB, sem nível), slopes:['LR24',...], delayRange (ms), allowInvert, peqMax, maxBoost, eqFs} */
  // Projeto do crossover. Com o.asym (padrão), calcula duas soluções completas: com cortes iguais nos dois lados e com cortes
  // independentes (A7). Fica com a assimétrica só se o custo GLOBAL da soma final (depois de EQ, arredondamento e refino) cair ≥ 0,02.
  // Inclinação suave exige corte mais alto para proteger a via de cima; a de 48 dB/oitava aceita um pouco mais baixo.
  const slopeSafe = type => { const ord = parseInt(type.slice(2), 10) / 6; return ord <= 2 ? 1.4 : ord >= 8 ? 0.85 : 1; };
  /* Cortes fora da faixa segura informada (ways[k].safeLo/safeHi). Só acontece com corte fixado pelo usuário ou quando as faixas das duas vias
   * não se encontram: a busca normal respeita os limites. Não muda valor nenhum, só avisa. Folga de 1 % para o arredondamento do processador.
   * Devolve [{k, pair, side: 'hp'|'lp', fc, limit, fixed, text}]. */
  function cutWarnings(res, ways) {
    const out = [], r = v => Math.round(v);
    res.pairs.forEach((p, i) => {
      const fixed = !!(p.fixed && p.fixed.fc), hp = res.ways[p.b].hp, lp = res.ways[p.a].lp, na = res.ways[p.a].name, nb = res.ways[p.b].name;
      const why = fixed ? 'This crossover point was set by you.' : `The safe ranges of ${na} and ${nb} do not meet, and the app used a point between them.`;
      const safe = ways[p.b].safeLo, lim = hp ? safe * slopeSafe(hp.type) : 0, top = ways[p.a].safeHi;
      if (hp && hp.fc < lim * 0.99) out.push({ k: p.b, pair: i, side: 'hp', fc: hp.fc, limit: lim, fixed,
        text: `${nb} crossed at ${r(hp.fc)} Hz, below the safe limit of ${r(lim)} Hz. ${why} Below the limit the driver may be damaged at high volume.${Math.abs(lim - safe) > 1 ? ` The driver limit is ${r(safe)} Hz; with a ${parseInt(hp.type.slice(2), 10)} dB/octave slope, the app uses ${r(lim)} Hz.` : ''} Do not program this value without confirming with the manufacturer: ${fixed ? 'raise the crossover point or uncheck "lock at".' : 'check the ranges in the questionnaire or use drivers that overlap.'}` });
      if (lp && lp.fc > top * 1.01) out.push({ k: p.a, pair: i, side: 'lp', fc: lp.fc, limit: top, fixed,
        text: `${na} crossed at ${r(lp.fc)} Hz, above the recommended limit of ${r(top)} Hz. ${why} Above the limit the driver may distort and disperse the sound poorly. ${fixed ? 'Lower the crossover point or uncheck "lock at".' : 'Check the ranges in the questionnaire.'}` });
    });
    return out;
  }
  function designCrossover(ways, o, grid = GRID) {
    const sym = designCore(ways, { ...o, _asym: false }, grid);
    sym.cost.assimetria = { testada: false };
    if (o.asym === false) return sym;
    const asy = designCore(ways, { ...o, _asym: true }, grid);
    const J = r => r.cost.pesos.alvo * r.cost.global.termos.alvo + r.cost.pesos.coer * r.cost.global.termos.coer;
    const info = { testada: true, simetrico: J(sym), assimetrico: J(asy), usouAssimetrico: asy.pairs.some(p => p.asym) && J(asy) < J(sym) - 0.02 };
    const r = info.usouAssimetrico ? asy : sym; r.cost.assimetria = info;
    if (!info.usouAssimetrico) r.pairs.forEach(p => { p.asym = false; });
    return r;
  }
  // Nível de uma via: mediana da diferença até o alvo no miolo da faixa segura (picos e vales isolados não contam).
  // Só entra o trecho em que a via toca de verdade (até 10 dB abaixo do topo dela, em 1 oitava): um sub informado como "30 a 1200 Hz"
  // não toca acima de 150 Hz, e o silêncio dali derrubava o nível dele.
  function bandLevel(db, target, lo, hi, grid = GRID) {
    const idx = f => Math.max(0, Math.min(grid.length - 1, Math.round(Math.log2(f / grid[0]) * PPO))), a = idx(lo * 1.25), b = Math.max(a, idx(hi / 1.25));
    const d = Float64Array.from(db, (v, i) => v - target[i]), w = smooth(d, 1, grid); let top = a; for (let i = a; i <= b; i++) if (w[i] > w[top]) top = i;
    let i0 = top, i1 = top; while (i0 > a && w[i0 - 1] >= w[top] - 10) i0--; while (i1 < b && w[i1 + 1] >= w[top] - 10) i1++;
    return median(Array.from(d.subarray(i0, i1 + 1)));
  }
  // sets = [vias da posição 1, vias da posição 2, …]. Devolve o nível de cada via (dB, média das posições): a mesma conta que define os ganhos do crossover.
  function wayLevels(sets, target, grid = GRID) {
    return sets[0].map((_, k) => sets.reduce((s, ws) => s + bandLevel(smooth(cxDb(ws[k].re, ws[k].im), 3, grid), target, ws[k].safeLo, ws[k].safeHi, grid), 0) / sets.length);
  }
  function designCore(ways, o, grid = GRID) {
    const n = ways.length, fs = o.eqFs || 48000, NG = grid.length;
    const idx = f => Math.max(0, Math.min(NG - 1, Math.round(Math.log2(f / grid[0]) * PPO)));
    const W = Float64Array.from(grid, f => 2 * Math.PI * f);
    const mag = ways.map(w => smooth(cxDb(w.re, w.im), 3, grid));
    // 1) nível de cada via e faixa utilizável (dentro dos limites seguros, sem queda > 6 dB e sem THD > 5 %)
    const P = [], uLo = [], uHi = [];
    ways.forEach((w, k) => {
      P[k] = bandLevel(mag[k], o.target, w.safeLo, w.safeHi, grid);
      const ok = i => mag[k][i] - o.target[i] >= P[k] - 6 && !(w.q && w.q.thdR && w.q.thdR[i] < 26 && (!w.q.snr || w.q.snr[i] > 25));
      const a = idx(w.safeLo), b = idx(w.safeHi); let c = idx(Math.sqrt(w.safeLo * w.safeHi));
      if (!ok(c)) { let best = c, bv = -1e9; for (let i = a; i <= b; i++) if (mag[k][i] - o.target[i] > bv) { bv = mag[k][i] - o.target[i]; best = i; } c = best; }
      let lo = c; while (lo > a && ok(lo - 1)) lo--;
      let hi = c; while (hi < b && ok(hi + 1)) hi++;
      uLo[k] = grid[lo]; uHi[k] = grid[hi];
    });
    const Lsys = Math.min(...P), T = Float64Array.from(o.target, v => v + Lsys);
    // passa-altas de proteção da via mais grave (informado pelo usuário): entra no cálculo como qualquer outro filtro
    const guard = ways[0].protect && +ways[0].protect.fc > 0 ? { type: ways[0].protect.type, fc: +ways[0].protect.fc } : null;
    // onde a via mais grave ainda responde (até 3 dB abaixo do nível dela): abaixo disso o EQ não reforça
    let natLo = idx(uLo[0]); while (natLo < idx(uHi[0]) && mag[0][natLo] - o.target[natLo] < P[0] - 3) natLo++;
    const cfg = ways.map((w, k) => ({ hp: k === 0 ? guard : null, lp: null, gain: Lsys - P[k], pol: 1, peq: [], delay: 0 }));
    // pesos da função de custo (todos os termos em dB; o desempate em dB por ms). Mostrados no app junto com o valor de cada termo.
    const Wt = { alvo: 1, coer: 0.7, desempate: 0.15, centro: 2.5, buraco: 3, assim: 0.6, ...(o.costW || {}) };

    const proc = (k, c) => {
      const w = ways[k];
      const secs = [...xoSections('HP', c.hp && c.hp.type, c.hp && c.hp.fc, fs), ...xoSections('LP', c.lp && c.lp.type, c.lp && c.lp.fc, fs),
        ...(c.peq || []).filter(f => f.enabled !== false).map(f => bq(f, fs))];
      const F = sectionsCx(secs, fs, grid), g = Math.pow(10, c.gain / 20) * c.pol, t = (w.pk / w.fs - ways[0].pk / ways[0].fs) + c.delay;
      const re = new Float64Array(NG), im = new Float64Array(NG);
      for (let i = 0; i < NG; i++) {
        const hr = w.re[i] * F.re[i] - w.im[i] * F.im[i], hi = w.re[i] * F.im[i] + w.im[i] * F.re[i];
        const ph = -W[i] * t, cs = Math.cos(ph), sn = Math.sin(ph);
        re[i] = g * (hr * cs - hi * sn); im[i] = g * (hr * sn + hi * cs);
      }
      return { re, im };
    };
    // 2) alinhamento de um par: procura atraso (e polaridade) que torna a soma coerente em torno do corte
    // atraso de grupo (s) perto de fc: −dφ/dω médio em ±1/6 oitava, a partir da fase entre pontos vizinhos (sem desembrulhar)
    const groupDelay = (x, fc) => { const a = idx(fc / Math.pow(2, 1 / 6)), b = idx(fc * Math.pow(2, 1 / 6)); let s = 0, wsum = 0;
      for (let i = a; i < b; i++) { const r = x.re[i + 1] * x.re[i] + x.im[i + 1] * x.im[i], m = x.im[i + 1] * x.re[i] - x.re[i + 1] * x.im[i], w = Math.hypot(x.re[i], x.im[i]);
        s += w * (-Math.atan2(m, r) / (W[i + 1] - W[i])); wsum += w; } return wsum ? s / wsum : 0; };
    // tRef: atraso que iguala os atrasos de grupo das duas vias no corte. Só desempata soluções a ~meio ciclo de distância
    // (não usa o pico do impulso: vias de bandas diferentes têm picos em tempos diferentes mesmo alinhadas).
    function align(a, b, fc, center, range, pols, step) {
      const tRef = groupDelay(a, fc) - groupDelay(b, fc);
      const i0 = idx(fc / 3), i1 = idx(fc * 3), M = i1 - i0 + 1;
      const ma = new Float64Array(M), mb = new Float64Array(M), wn = new Float64Array(M); let sw = 0;
      for (let j = 0; j < M; j++) { const i = i0 + j; ma[j] = Math.hypot(a.re[i], a.im[i]); mb[j] = Math.hypot(b.re[i], b.im[i]); }
      // peso da coerência: gaussiana em log f centrada no corte (σ ≈ 0,6 oit). Testado contra o peso pela sobreposição de energia
      // das duas vias: piorou o caso PA2 de 0,17 para 0,24 dB RMS (testes/verificar.js), por isso ficou a gaussiana.
      for (let j = 0; j < M; j++) { const l = Math.log2(grid[i0 + j] / fc); wn[j] = Math.exp(-l * l / 0.72); sw += wn[j]; }
      const sab = Float64Array.from(ma, (v, j) => 20 * Math.log10(v + mb[j] + 1e-12)), K = 10 / Math.LN10;
      // custo para os dois sinais de polaridade de uma vez, com cos/sin de −ω·τ já calculados (C, S)
      const evalCS = (C, S, tau, out) => {
        let sdP = 0, slP = 0, sdN = 0, slN = 0;
        for (let j = 0; j < M; j++) {
          const i = i0 + j, br = b.re[i] * C[j] - b.im[i] * S[j], bi = b.re[i] * S[j] + b.im[i] * C[j], ar = a.re[i], ai = a.im[i];
          const LP = K * Math.log((ar + br) ** 2 + (ai + bi) ** 2 + 1e-24), LN = K * Math.log((ar - br) ** 2 + (ai - bi) ** 2 + 1e-24);
          let d = LP - T[i], l = LP - sab[j]; sdP += d * d; slP += wn[j] * l * l;
          d = LN - T[i]; l = LN - sab[j]; sdN += d * d; slN += wn[j] * l * l;
        }
        const dt = Math.abs(tau - tRef) * 1000;
        out[0] = { alvo: Math.sqrt(sdP / M), coer: Math.sqrt(slP / sw), desempate: dt }; out[1] = { alvo: Math.sqrt(sdN / M), coer: Math.sqrt(slN / sw), desempate: dt };
      };
      const J = t => Wt.alvo * t.alvo + Wt.coer * t.coer + Wt.desempate * t.desempate;
      const C = new Float64Array(M), S = new Float64Array(M), out = [null, null];
      const evalAt = (tau, pol) => { for (let j = 0; j < M; j++) { const ph = -W[i0 + j] * tau; C[j] = Math.cos(ph); S[j] = Math.sin(ph); } evalCS(C, S, tau, out); return terms ? out[pol > 0 ? 0 : 1] : J(out[pol > 0 ? 0 : 1]); };
      let terms = false, best = null; const byPol = {};
      { // varredura do atraso com rotação incremental (sem cos/sin por passo); renormaliza a cada 64 passos
        const t0 = center - range, nS = Math.floor((2 * range + 1e-12) / step), rc = new Float64Array(M), rs = new Float64Array(M);
        for (let j = 0; j < M; j++) { const ph = -W[i0 + j] * t0, dp = -W[i0 + j] * step; C[j] = Math.cos(ph); S[j] = Math.sin(ph); rc[j] = Math.cos(dp); rs[j] = Math.sin(dp); }
        for (let s = 0; s <= nS; s++) {
          const tau = t0 + s * step;
          if (s && s % 64 === 0) for (let j = 0; j < M; j++) { const ph = -W[i0 + j] * tau; C[j] = Math.cos(ph); S[j] = Math.sin(ph); }
          evalCS(C, S, tau, out);
          for (const pol of pols) { const c = J(out[pol > 0 ? 0 : 1]); if (!best || c < best.cost) best = { tau, pol, cost: c }; if (!byPol[pol] || c < byPol[pol].cost) byPol[pol] = { tau, pol, cost: c }; }
          for (let j = 0; j < M; j++) { const c = C[j] * rc[j] - S[j] * rs[j]; S[j] = C[j] * rs[j] + S[j] * rc[j]; C[j] = c; }
        }
      }
      for (let tau = best.tau - step; tau <= best.tau + step; tau += step / 10) { const c = evalAt(tau, best.pol); if (c < best.cost) best = { tau, pol: best.pol, cost: c }; }
      terms = true; best.terms = evalAt(best.tau, best.pol);
      const alt = byPol[-best.pol]; if (alt) best.alt = { ...alt, terms: evalAt(alt.tau, alt.pol) }; // melhor opção com a outra polaridade (para explicar a escolha)
      return best;
    }
    const pairInfo = (k, fc) => { // diferença de fase e perda de soma no corte
      const a = proc(k, cfg[k]), b = proc(k + 1, cfg[k + 1]), i = idx(fc);
      const pa = Math.atan2(a.im[i], a.re[i]), pb = Math.atan2(b.im[i], b.re[i]);
      let d = (pb - pa) * 180 / Math.PI; d = ((d + 540) % 360) - 180;
      const ma = Math.hypot(a.re[i], a.im[i]), mb = Math.hypot(b.re[i], b.im[i]), ms = Math.hypot(a.re[i] + b.re[i], a.im[i] + b.im[i]);
      return { phaseDiff: d, sumLoss: 20 * Math.log10(ms / (ma + mb + 1e-12)), levelDiff: 20 * Math.log10((ma + 1e-12) / (mb + 1e-12)) };
    };
    const pols = o.allowInvert ? [1, -1] : [1], R = (o.delayRange || 5) / 1000;
    const pairs = [];
    // 3) corte + inclinação + atraso de cada par (do grave para o agudo)
    for (let k = 0; k < n - 1; k++) {
      const A = k, B = k + 1; let best = null; const bySlope = {};
      const fx = (o.fixed && o.fixed[k]) || {}; // corte/inclinação fixados pelo usuário
      const SLOPE_PEN = { LR24: 0, LR48: 0.15, BW24: 0.35, LR12: 0.45, BW18: 0.5, BW12: 0.6 };
      for (const type of (fx.type ? [fx.type] : o.slopes)) {
        const fac = slopeSafe(type);
        const fLo = Math.max(uLo[B], ways[B].safeLo * fac), fHi = Math.min(uHi[A], ways[A].safeHi), gap = fLo > fHi;
        const cands = []; if (fx.fc) cands.push(fx.fc); else if (gap) cands.push(Math.sqrt(fLo * fHi)); else for (let f = fLo; f <= fHi * 1.0001; f *= Math.pow(2, 1 / 12)) cands.push(f);
        const ctr = Math.sqrt(fLo * fHi), half = Math.max(0.25, Math.abs(Math.log2(fHi / fLo)) / 2);
        for (const fc of cands) {
          const a = proc(A, { ...cfg[A], lp: { type, fc } }), b = proc(B, { ...cfg[B], hp: { type, fc }, delay: 0, pol: 1 });
          const r = align(a, b, fc, 0, R, pols, 0.00002);
          const pen = { centro: fx.fc ? 0 : Wt.centro * Math.pow(Math.log2(fc / ctr) / half, 2), buraco: gap && !fx.fc ? Wt.buraco : 0, inclinacao: SLOPE_PEN[type] || 0, assimetria: 0 };
          const cost = r.cost + pen.centro + pen.buraco + pen.inclinacao; // prefere o corte longe dos limites e LR24
          if (!bySlope[type] || cost < bySlope[type]) bySlope[type] = cost;
          if (!best || cost < best.cost) best = { alt: r.alt, cost, fc, lpFc: fc, hpFc: fc, type, lpType: type, hpType: type, tau: r.tau, pol: r.pol, gap, fLo, fHi, terms: r.terms, pen, ctr, half };
        }
      }
      // 3b) cortes assimétricos (A7): passa-baixas e passa-altas com frequências (até ±1/3 oit) e inclinações independentes.
      // Só troca a solução simétrica se o custo total, já com a penalidade de assimetria, cair pelo menos 0,05.
      // Segurança: o passa-altas da via de cima nunca desce abaixo do limite usado na busca simétrica para aquela inclinação.
      if (o._asym && !fx.fc && !best.gap) {
        const sym = best, types = fx.type ? [fx.type] : o.slopes, steps = [-4, -2, 0, 2, 4].map(j => Math.pow(2, j / 12)), cache = new Map();
        const pc = (key, f) => { if (!cache.has(key)) cache.set(key, f()); return cache.get(key); };
        for (const lt of types) for (const ht of types) for (const sl of steps) for (const sh of steps) {
          if (lt === ht && sl === sh) continue;
          const lpFc = sym.fc * sl, hpFc = sym.fc * sh, facH = slopeSafe(ht);
          if (hpFc < Math.max(uLo[B], ways[B].safeLo * facH) * 0.9999 || lpFc > Math.min(uHi[A], ways[A].safeHi) * 1.0001) continue;
          const fcm = Math.sqrt(lpFc * hpFc), a = pc('a' + lt + sl, () => proc(A, { ...cfg[A], lp: { type: lt, fc: lpFc } })), b = pc('b' + ht + sh, () => proc(B, { ...cfg[B], hp: { type: ht, fc: hpFc }, delay: 0, pol: 1 }));
          const r = align(a, b, fcm, sym.tau, 0.0006, pols, 0.00002);
          const pen = { centro: Wt.centro * Math.pow(Math.log2(fcm / sym.ctr) / sym.half, 2), buraco: 0, inclinacao: ((SLOPE_PEN[lt] || 0) + (SLOPE_PEN[ht] || 0)) / 2, assimetria: Wt.assim * Math.abs(Math.log2(lpFc / hpFc)) * 3 + (lt !== ht ? 0.1 : 0) };
          const cost = r.cost + pen.centro + pen.inclinacao + pen.assimetria;
          if (cost < best.cost - (best === sym ? 0.05 : 0)) best = { ...sym, cost, fc: fcm, lpFc, hpFc, lpType: lt, hpType: ht, type: lt, tau: r.tau, pol: r.pol, terms: r.terms, pen, symCost: sym.cost };
        }
      }
      cfg[A].lp = { type: best.lpType, fc: best.lpFc }; cfg[B].hp = { type: best.hpType, fc: best.hpFc };
      cfg[B].delay = best.tau; cfg[B].pol = best.pol;
      pairs.push({ a: A, b: B, fc: best.fc, type: best.type, lpType: best.lpType, hpType: best.hpType, lpFc: best.lpFc, hpFc: best.hpFc,
        asym: best.lpFc !== best.hpFc || best.lpType !== best.hpType, symCost: best.symCost, gap: best.gap, range: [best.fLo, best.fHi], alt: best.alt || null, bySlope, fixed: { fc: !!fx.fc, type: !!fx.type },
        cost: { total: best.cost, termos: best.terms, penalidades: best.pen },
        arrivalMs: (ways[B].pk / ways[B].fs - ways[A].pk / ways[A].fs) * 1000 });
    }
    // 4) EQ de cada via para seguir o alvo acústico (alvo × filtro de crossover ideal)
    if (o.peqMax > 0) ways.forEach((w, k) => {
      // o driver deve ser plano (no nível do alvo) dentro da sua banda; o filtro elétrico faz a inclinação acústica
      const meas = smooth(cxDb(w.re, w.im).map(v => v + cfg[k].gain), 6, grid), tgt = T;
      const lo = k === 0 ? Math.max(uLo[0], guard ? guard.fc : 20) : Math.max(w.safeLo, cfg[k].hp ? cfg[k].hp.fc * 0.9 : 20), hi = Math.min(w.safeHi, cfg[k].lp ? cfg[k].lp.fc * 1.1 : 20000);
      if (hi / lo < 1.5) return;
      const r = autoEQ(meas, tgt, { fs, fLo: lo, fHi: hi, maxFilters: o.peqMax, maxBoost: o.maxBoost, overallBoost: o.maxBoost, maxCut: -12, flatness: 1,
        allowNarrow: false, qCapLF: o.peqQCapLF || 2, qDef: o.qDef, qMax: o.limits && qTop(o.limits), varyQ: true, allowLS: false, allowHS: false, shelfMax: 6, restrictToCrossings: false, weight: w.weight, noBoost: findNulls(cxDb(w.re, w.im), grid).mark, boostFrom: k === 0 ? Math.max(grid[natLo], guard ? guard.fc * 1.25 : 0) : 0 }, grid);
      cfg[k].peq = r.filters;
    });
    // 4b) arredonda para valores digitáveis no processador antes do ajuste final de fase (a previsão usa os valores arredondados)
    const L = o.limits;
    if (L) cfg.forEach((c, k) => {
      c.gain = Math.round(c.gain / L.gainStep) * L.gainStep;
      c.peq = quantizePeq(c.peq, L);
      if (c.hp) c.hp = { ...c.hp, fc: sig3(c.hp.fc) }; if (c.lp) c.lp = { ...c.lp, fc: sig3(c.lp.fc) };
    });
    if (L) pairs.forEach(p => { p.lpFc = cfg[p.a].lp.fc; p.hpFc = cfg[p.b].hp.fc; p.fc = p.lpFc === p.hpFc ? p.lpFc : Math.sqrt(p.lpFc * p.hpFc);
    });
    // 5) reajuste fino dos atrasos com EQ aplicado (o EQ também mexe na fase)
    for (let k = 0; k < n - 1; k++) {
      const a = proc(k, cfg[k]), b = proc(k + 1, { ...cfg[k + 1], delay: 0, pol: 1 });
      const r = align(a, b, pairs[k].fc, cfg[k + 1].delay, 0.0003, [cfg[k + 1].pol], 0.00001);
      cfg[k + 1].delay = r.tau;
    }
    const sumLo = Math.max(20, grid[natLo], guard ? guard.fc * 1.25 : 0); // a queda natural da via mais grave (e a do passa-altas de proteção) não conta como erro da soma
    // 5b) refino global (seção 5 da auditoria): todos os delays juntos, minimizando o erro da soma COMPLETA em relação ao alvo
    // + a perda de coerência em todas as sobreposições. Só aceita se o custo global cair.
    const base = ways.map((w, k) => proc(k, { ...cfg[k], delay: 0 })), gLo = idx(sumLo), gHi = idx(Math.min(20000, uHi[n - 1]));
    const globalJ = (dl, parts) => {
      const S = base.map((p, k) => { const re = new Float64Array(NG), im = new Float64Array(NG);
        for (let i = gLo; i <= gHi; i++) { const ph = -W[i] * dl[k], cs = Math.cos(ph), sn = Math.sin(ph); re[i] = p.re[i] * cs - p.im[i] * sn; im[i] = p.re[i] * sn + p.im[i] * cs; } return { re, im }; });
      let sd = 0, sl = 0, sw = 0;
      for (let i = gLo; i <= gHi; i++) {
        let sr = 0, si = 0, ar = 0, mx = 0, m2 = 0; for (const x of S) { sr += x.re[i]; si += x.im[i]; const m = Math.hypot(x.re[i], x.im[i]); ar += m; if (m > mx) { m2 = mx; mx = m; } else if (m > m2) m2 = m; }
        const ms = Math.hypot(sr, si) + 1e-12; sd += (20 * Math.log10(ms) - T[i]) ** 2;
        const w = m2 / (mx + 1e-12) >= 0.1 ? 4 * mx * m2 / (mx + m2) ** 2 : 0; if (w) { sl += w * (20 * Math.log10(ms / (ar + 1e-12))) ** 2; sw += w; }
      }
      const t = { alvo: Math.sqrt(sd / (gHi - gLo + 1)), coer: sw ? Math.sqrt(sl / sw) : 0 };
      return parts ? t : Wt.alvo * t.alvo + Wt.coer * t.coer;
    };
    let dl = cfg.map(c => c.delay); const J0 = globalJ(dl); let Jb = J0;
    for (let pass = 0; pass < 3; pass++) for (let k = 1; k < n; k++) for (let d = -0.0002; d <= 0.0002 + 1e-12; d += 0.00001) {
      if (!d) continue; const t = dl.slice(); t[k] += d; const J = globalJ(t); if (J < Jb - 1e-4) { Jb = J; dl = t; } }
    const globalRefine = { antes: J0, depois: Jb, mudou: dl.some((v, k) => Math.abs(v - cfg[k].delay) > 1e-6), deltaMs: dl.map((v, k) => (v - cfg[k].delay) * 1000) };
    dl.forEach((v, k) => { cfg[k].delay = v; });
    if (L) { const d0 = Math.min(...cfg.map(c => c.delay)), st = L.delayStep / 1000; cfg.forEach(c => { c.delay = d0 + Math.round((c.delay - d0) / st) * st; }); }
    globalRefine.termos = globalJ(cfg.map(c => c.delay), true);
    pairs.forEach(p => Object.assign(p, pairInfo(p.a, p.fc)));
    // 6) resultado: atrasos não negativos, respostas processadas e soma
    const procs = ways.map((w, k) => proc(k, cfg[k]));
    const sum = { re: new Float64Array(NG), im: new Float64Array(NG) };
    procs.forEach(p => { for (let i = 0; i < NG; i++) { sum.re[i] += p.re[i]; sum.im[i] += p.im[i]; } });
    const dmin = Math.min(...cfg.map(c => c.delay));
    const out = cfg.map((c, k) => ({ name: ways[k].name, hp: c.hp, lp: c.lp, gain: c.gain, pol: c.pol, delayMs: (c.delay - dmin) * 1000, peq: c.peq }));
    const lo = idx(sumLo), hi = idx(Math.min(20000, uHi[n - 1])); let sd = 0;
    const sdb = smooth(cxDb(sum.re, sum.im), 6, grid);
    for (let i = lo; i <= hi; i++) sd += (sdb[i] - T[i]) ** 2;
    const headroom = cfg.map(c => { const e = eqDb(c.peq || [], fs, grid); let mx = 0; for (let i = 0; i < NG; i++) if (e[i] > mx) mx = e[i]; return mx; });
    const cost = { pesos: Wt, global: globalRefine, headroomDb: headroom, nFiltros: cfg.reduce((s, c) => s + (c.peq || []).length, 0), espacial: null };
    return { cost, guard, natLo: grid[natLo], ways: out, pairs, usable: ways.map((w, k) => ({ lo: uLo[k], hi: uHi[k], level: P[k] })), Lsys, target: T, procs, sum,
      flatness: Math.sqrt(sd / (hi - lo + 1)), raw: ways.map(w => ({ re: w.re, im: w.im, shift: w.pk / w.fs - ways[0].pk / ways[0].fs })) };
  }

  // ---------- Crossover com várias posições do microfone ----------
  // Resposta de cada via "vista" pelas posições juntas: módulo = média de energia; fase = média complexa depois de alinhar cada posição no tempo.
  // As reflexões mudam de uma posição para outra e se cancelam na média; o som direto permanece. Tempo de cada posição: relativo à via mais aguda (pico mais nítido).
  function mergePositions(P, grid = GRID) {
    const n = P[0].length, NG = grid.length, K = P.length, last = n - 1, at = f => Math.max(0, Math.min(NG - 1, Math.round(Math.log2(f / grid[0]) * PPO)));
    const band = P[0].map(w => [at(Math.max(w.safeLo, 25)), at(Math.min(w.safeHi, 16000))]);
    const lev = P.map(ws => ws.map((w, k) => { const d = cxDb(w.re, w.im); return median(d.slice(band[k][0], band[k][1] + 1)); }));
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length, lv = lev.map(mean), l0 = mean(lv);
    return P[0].map((w0, k) => {
      const X = P.map((ws, p) => { const w = ws[k], t = w.pk / w.fs - ws[last].pk / ws[last].fs, g = Math.pow(10, (l0 - lv[p]) / 20), re = new Float64Array(NG), im = new Float64Array(NG);
        for (let i = 0; i < NG; i++) { const a = -2 * Math.PI * grid[i] * t, c = Math.cos(a), s = Math.sin(a); re[i] = g * (w.re[i] * c - w.im[i] * s); im[i] = g * (w.re[i] * s + w.im[i] * c); } return { re, im }; });
      const [a, b] = band[k], tau = new Float64Array(K), fMid = Math.sqrt(grid[a] * grid[b]), R = Math.min(0.003, 0.5 / fMid), st = R / 40;
      const avg = () => { const re = new Float64Array(NG), im = new Float64Array(NG); X.forEach((x, p) => { for (let i = 0; i < NG; i++) { const ph = 2 * Math.PI * grid[i] * tau[p], c = Math.cos(ph), s = Math.sin(ph); re[i] += (x.re[i] * c - x.im[i] * s) / K; im[i] += (x.re[i] * s + x.im[i] * c) / K; } }); return { re, im }; };
      let m = avg();
      if (K > 1 && k !== last) for (let it = 0; it < 3; it++) { // atraso de cada posição em relação à média (a geometria muda alguns décimos de ms)
        X.forEach((x, p) => { let best = -Infinity, bt = 0;
          for (let t = -R; t <= R + 1e-12; t += st) { let v = 0; for (let i = a; i <= b; i++) { const pw = Math.hypot(x.re[i], x.im[i]) * Math.hypot(m.re[i], m.im[i]) + 1e-20, cr = x.re[i] * m.re[i] + x.im[i] * m.im[i], ci = x.im[i] * m.re[i] - x.re[i] * m.im[i], ph = 2 * Math.PI * grid[i] * t; v += (cr * Math.cos(ph) - ci * Math.sin(ph)) / Math.sqrt(pw); } if (v > best) { best = v; bt = t; } }
          tau[p] = bt; });
        const mt = mean(Array.from(tau)); for (let p = 0; p < K; p++) tau[p] -= mt; m = avg();
      }
      const re = new Float64Array(NG), im = new Float64Array(NG);
      for (let i = 0; i < NG; i++) { let e = 0; for (const x of X) e += x.re[i] ** 2 + x.im[i] ** 2; const g = Math.sqrt(e / K) / (Math.hypot(m.re[i], m.im[i]) + 1e-20); re[i] = m.re[i] * g; im[i] = m.im[i] * g; }
      const weight = w0.weight ? Float64Array.from(w0.weight, (_, i) => mean(P.map(ws => ws[k].weight ? ws[k].weight[i] : 1))) : null;
      return { ...w0, re, im, pk: 0, weight };
    });
  }
  // Aplica um resultado a uma posição: cada via processada (sem o delay, que entra depois), no tempo relativo à via 1 daquela posição
  function applyWays(res, ws, fs, grid) {
    return ws.map((w, k) => { const c = res.ways[k], F = sectionsCx([...xoSections('HP', c.hp && c.hp.type, c.hp && c.hp.fc, fs), ...xoSections('LP', c.lp && c.lp.type, c.lp && c.lp.fc, fs), ...c.peq.filter(f => f.enabled !== false).map(f => bq(f, fs))], fs, grid);
      const g = Math.pow(10, c.gain / 20), t = w.pk / w.fs - ws[0].pk / ws[0].fs, re = new Float64Array(grid.length), im = new Float64Array(grid.length);
      for (let i = 0; i < grid.length; i++) { const a = w.re[i] * F.re[i] - w.im[i] * F.im[i], b = w.re[i] * F.im[i] + w.im[i] * F.re[i], ph = -2 * Math.PI * grid[i] * t, cs = Math.cos(ph), sn = Math.sin(ph); re[i] = g * (a * cs - b * sn); im[i] = g * (a * sn + b * cs); }
      return { re, im }; });
  }
  // Nota de uma posição: desvio do alvo (sem contar o nível da posição) e perda da soma onde as vias se sobrepõem
  function scorePos(X, dl, pol, T, a, b, grid) {
    const n = X.length, d = new Float64Array(b - a + 1); let off = 0, sl = 0, sw = 0, lin = 0, worst = 0, wf = 0;
    for (let i = a; i <= b; i++) {
      let sr = 0, si = 0, ar = 0, mx = 0, m2 = 0;
      for (let k = 0; k < n; k++) { const ph = -2 * Math.PI * grid[i] * dl[k], c = Math.cos(ph), s = Math.sin(ph), x = X[k], re = pol[k] * (x.re[i] * c - x.im[i] * s), im = pol[k] * (x.re[i] * s + x.im[i] * c), m = Math.hypot(re, im); sr += re; si += im; ar += m; if (m > mx) { m2 = mx; mx = m; } else if (m > m2) m2 = m; }
      const ms = Math.hypot(sr, si) + 1e-12; d[i - a] = 20 * Math.log10(ms) - T[i]; off += d[i - a];
      if (m2 / (mx + 1e-12) >= 0.1) { const w = 4 * mx * m2 / (mx + m2) ** 2, l = 20 * Math.log10(ms / (ar + 1e-12)); sl += w * l * l; lin += w * l; sw += w; if (w > 0.5 && l < worst) { worst = l; wf = grid[i]; } }
    }
    off /= d.length; let sd = 0; for (const v of d) sd += (v - off) ** 2;
    return { alvo: Math.sqrt(sd / d.length), coer: sw ? Math.sqrt(sl / sw) : 0, loss: sw ? lin / sw : 0, worst, wf, off };
  }
  /* P = [vias da posição 1, vias da posição 2, …] (mesma ordem de vias). onStep(i, total) é chamado antes de cada cálculo (para a tela não travar).
   * Candidatos: resposta conjunta e cada posição sozinha. Vence o de menor nota média em TODAS as posições; delay e polaridade são refinados em conjunto.
   * O resultado é desenhado na posição 1 e traz multi = {n, pos:[…], solo:[…], fcRange, delayRange, polAgree}. */
  async function designMulti(P, o, grid = GRID, onStep = null) {
    const n = P[0].length, fs = o.eqFs || 48000, NG = grid.length, Wc = 0.7, at = f => Math.max(0, Math.min(NG - 1, Math.round(Math.log2(f / grid[0]) * PPO)));
    if (P.length === 1) { if (onStep) await onStep(0, 1); return designCrossover(P[0], o, grid); }
    const sets = [mergePositions(P, grid), ...P], cands = [];
    for (let i = 0; i < sets.length; i++) { if (onStep) await onStep(i, sets.length); cands.push(designCrossover(sets[i], o, grid)); }
    if (onStep) await onStep(sets.length, sets.length);
    const a = at(Math.max(20, Math.max(...cands.map(c => Math.max(c.natLo, c.guard ? c.guard.fc * 1.25 : 0))))), b = at(Math.min(20000, Math.min(...cands.map(c => c.usable[n - 1].hi))));
    const R = (o.delayRange || 5) / 1000, L = o.limits, step = L ? L.delayStep / 1000 : 0.00001;
    const all = (X, dl, pol, T) => { const s = X.map(x => scorePos(x, dl, pol, T, a, b, grid)), c = s.map(v => v.alvo + Wc * v.coer); return { s, J: c.reduce((p, v) => p + v, 0) / c.length + 0.25 * Math.max(...s.map(v => v.coer)) }; };
    let best = null;
    cands.forEach((c, ci) => {
      const X = P.map(ws => applyWays(c, ws, fs, grid)); let dl = c.ways.map(w => w.delayMs / 1000), pol = c.ways.map(w => w.pol), cur = all(X, dl, pol, c.target);
      const d0 = dl.slice();
      for (let pass = 0; pass < 2; pass++) for (let k = 1; k < n; k++) { // desloca a via k e todas as de cima juntas: mantém o que já está alinhado entre elas
        const T0 = 1 / c.pairs[k - 1].fc, go = (span, st, pols) => { const base = dl.slice(), bp = pol.slice(); for (const inv of pols) for (let t = -span; t <= span + 1e-12; t += st) { const nd = base.map((v, j) => j >= k ? v + t : v), np = bp.map((v, j) => j >= k ? v * inv : v); if (Math.abs(nd[k] - nd[k - 1]) > R) continue;
          const r = all(X, nd, np, c.target), J = r.J + 0.15 * Math.abs((nd[k] - nd[k - 1]) - (d0[k] - d0[k - 1])) * 1000; if (J < cur.J - 1e-3) { cur = { ...r, J }; dl = nd; pol = np; } } };
        if (!pass) go(T0 * 0.75, T0 / 24, o.allowInvert ? [1, -1] : [1]); go(T0 / 24, T0 / 240, [1]);
      }
      const m0 = Math.min(...dl); dl = dl.map(v => Math.round((v - m0) / step) * step); cur = all(X, dl, pol, c.target);
      if (!best || cur.J < best.J - 0.01) best = { J: cur.J, c, ci, X, dl, pol, s: cur.s };
    });
    // resultado desenhado na posição 1, com o alvo no nível dessa posição
    const c = best.c, p0 = best.s[0].off, ways = c.ways.map((w, k) => ({ ...w, pol: best.pol[0] < 0 ? -best.pol[k] : best.pol[k], delayMs: best.dl[k] * 1000 }));
    const procs = best.X[0].map((x, k) => { const re = new Float64Array(NG), im = new Float64Array(NG); for (let i = 0; i < NG; i++) { const ph = -2 * Math.PI * grid[i] * best.dl[k], cs = Math.cos(ph), sn = Math.sin(ph); re[i] = ways[k].pol * (x.re[i] * cs - x.im[i] * sn); im[i] = ways[k].pol * (x.re[i] * sn + x.im[i] * cs); } return { re, im }; });
    const sum = { re: new Float64Array(NG), im: new Float64Array(NG) }; procs.forEach(p => { for (let i = 0; i < NG; i++) { sum.re[i] += p.re[i]; sum.im[i] += p.im[i]; } });
    const target = Float64Array.from(c.target, v => v + p0), flat = (sdb, T) => { let o2 = 0, s = 0; for (let i = a; i <= b; i++) o2 += sdb[i] - T[i]; o2 /= b - a + 1; for (let i = a; i <= b; i++) s += (sdb[i] - T[i] - o2) ** 2; return Math.sqrt(s / (b - a + 1)); };
    const sumDb = X => { const r = new Float64Array(NG), m = new Float64Array(NG); X.forEach((x, k) => { for (let i = 0; i < NG; i++) { const ph = -2 * Math.PI * grid[i] * best.dl[k], cs = Math.cos(ph), sn = Math.sin(ph); r[i] += ways[k].pol * (x.re[i] * cs - x.im[i] * sn); m[i] += ways[k].pol * (x.re[i] * sn + x.im[i] * cs); } }); return smooth(cxDb(r, m), 6, grid); };
    const pairs = c.pairs.map(p => { const i = at(p.fc), A = procs[p.a], B = procs[p.b], ma = Math.hypot(A.re[i], A.im[i]), mb = Math.hypot(B.re[i], B.im[i]); let d = (Math.atan2(B.im[i], B.re[i]) - Math.atan2(A.im[i], A.re[i])) * 180 / Math.PI; d = ((d + 900) % 360) - 180;
      return { ...p, phaseDiff: d, sumLoss: 20 * Math.log10(Math.hypot(A.re[i] + B.re[i], A.im[i] + B.im[i]) / (ma + mb + 1e-12)), levelDiff: 20 * Math.log10((ma + 1e-12) / (mb + 1e-12)), arrivalMs: (P[0][p.b].pk / P[0][p.b].fs - P[0][p.a].pk / P[0][p.a].fs) * 1000 }; });
    const pos = best.X.map((X, p) => ({ flat: flat(sumDb(X), c.target), loss: best.s[p].loss, worst: best.s[p].worst, wf: best.s[p].wf })), solo = cands.slice(1), rng = v => [Math.min(...v), Math.max(...v)];
    const rel = (r, k) => r.ways[k].delayMs - r.ways[k - 1].delayMs, sg = (r, k) => r.ways[k].pol * r.ways[k - 1].pol;
    return { ...c, ways, pairs, procs, sum, target, Lsys: c.Lsys + p0, flatness: pos[0].flat, raw: P[0].map(w => ({ re: w.re, im: w.im, shift: w.pk / w.fs - P[0][0].pk / P[0][0].fs })),
      multi: { n: P.length, origem: best.ci ? `position ${best.ci}` : 'conjunto', pos, media: pos.reduce((s, v) => s + v.flat, 0) / pos.length, pairs: c.pairs.map((q, k) => ({ fc: rng(solo.map(r => r.pairs[k].fc)), delay: rng(solo.map(r => rel(r, k + 1))), inv: solo.filter(r => sg(r, k + 1) !== ways[k].pol * ways[k + 1].pol).length })) } };
  }

  /* Por que cada valor foi sugerido, em frases curtas. Os números vêm do próprio resultado: cada decisão é comparada com a alternativa
   * (sem o delay, com a outra polaridade, com outra inclinação). Devolve {pairs:[{cut, slope, phase}], ways:[{hp, lp, gain, delay, pol, peq:[]}]}.
   * c = {allowInvert, low: 'none'|'hpf'|'tune'|'sealed'} */
  function explainXover(res, c = {}, grid = GRID) {
    const n1 = (v, d = 1) => v.toFixed(d).replace('-', '−'), hz = f => f >= 1000 ? n1(f / 1000, f % 1000 < 50 ? 0 : 1) + ' kHz' : Math.round(f) + ' Hz';
    const idx = f => Math.max(0, Math.min(grid.length - 1, Math.round(Math.log2(f / grid[0]) * PPO)));
    const nomes = res.ways.map(w => w.name), P = res.procs;
    // pior perda da soma (dB) a até meia oitava do corte; dms adianta a via de cima em relação à de baixo
    const worst = (p, dms) => {
      let m = 0; for (let i = idx(p.fc / Math.SQRT2); i <= idx(p.fc * Math.SQRT2); i++) {
        const rot = (x, on) => { if (!on) return [x.re[i], x.im[i]]; const ph = 2 * Math.PI * grid[i] * dms / 1000, cs = Math.cos(ph), sn = Math.sin(ph); return [x.re[i] * cs - x.im[i] * sn, x.re[i] * sn + x.im[i] * cs]; };
        const a = rot(P[p.a], false), b = rot(P[p.b], true);
        m = Math.min(m, 20 * Math.log10((Math.hypot(a[0] + b[0], a[1] + b[1]) + 1e-12) / (Math.hypot(...a) + Math.hypot(...b) + 1e-12)));
      } return m; };
    const perda = v => v > -0.1 ? 'loses nothing' : `loses up to ${n1(-v)} dB`;
    const SL = { LR24: 'Separates the ways well and sums flat at the crossover', LR48: 'Steep slope: reduces the range where both play together', LR12: 'Gentle slope, with less phase rotation', BW24: 'Compensates for the natural roll-off of the drivers near the crossover', BW18: 'Intermediate slope', BW12: 'Gentle slope' };
    const pairs = res.pairs.map(p => {
      const o = {}, fx = p.fixed || {}, [lo, hi] = p.range;
      if (fx.fc) o.cut = 'Frequency set by you; the app only adjusted the rest around it.';
      else if (p.gap) o.cut = 'The safe ranges of the two drivers do not meet. This is the least harmful point, but a gap will remain.';
      else {
        const pos = Math.log2(p.fc / Math.sqrt(lo * hi)) / Math.max(0.25, Math.log2(hi / lo) / 2);
        o.cut = `${nomes[p.a]} and ${nomes[p.b]} play well together from ${hz(lo)} to ${hz(hi)}. ` + (Math.abs(pos) < 0.5 ? 'The crossover point is in the middle of that range, with margin for both.' : `The crossover point ended up closer to the ${pos > 0 ? 'upper' : 'lower'} limit because the sum was flatter there.`);
      }
      const L = Object.entries(p.bySlope || {}).sort((a, b) => a[1] - b[1]);
      if (p.asym) o.slope = 'The two sides use different values because the natural roll-off of the drivers is already part of the crossover. With equal values, the predicted sum was less flat.';
      else if (fx.type || L.length < 2) o.slope = `Slope chosen by you. ${SL[p.type] || ''}.`;
      else o.slope = `${SL[p.type] || ''}. Among the ${L.length} tested, it had the smallest error (${L.map(([t, v]) => `${t} ${n1(v, 2)}`).join(', ')}).`;
      const ph = Math.abs(p.phaseDiff);
      o.phase = ph <= 30 ? 'Both ways push together at the crossover.' : ph <= 60 ? 'Still within the 60° limit where the ways sum well.' : 'Above 60°: the ways partly cancel. Increase the delay search or measure again.';
      return o;
    });
    const anyDelay = res.ways.some(w => w.delayMs > 0.005);
    const ways = res.ways.map((w, k) => {
      const o = {}, solo = res.ways.length === 1, below = res.pairs.find(p => p.b === k), above = res.pairs.find(p => p.a === k);
      o.hp = below ? `Leaves the lows to ${nomes[below.a]} and spares this driver.`
        : w.hp ? 'Protects the cone: below this point it moves a lot and makes almost no sound. Already included in the predicted phase and sum.'
          : c.low === 'sealed' ? 'Sealed box: the trapped air holds the cone. If the manufacturer specifies a high-pass, use it.'
            : 'No protection. In a ported box, the cone is unloaded below the port tuning: enter the tuning or the manufacturer\'s high-pass in step 1.';
      o.lp = above ? `Leaves the highs to ${nomes[above.b]}.` : solo ? 'Not needed: the loudspeaker has only one way.' : 'Not needed: it is the highest way.';
      o.gain = solo ? 'Only one way: there is no other to match. Adjust the overall volume at the amplifier.' : w.gain < -0.05 ? `This way plays ${n1(-w.gain)} dB louder than the weakest one; lowering it matches the two.` : 'It is the weakest way, so it is the reference: the others come down to it, without using more power.';
      if (w.delayMs > 0.005) {
        // compara com a via de baixo (a mais grave compara com a de cima), pelo atraso RELATIVO entre as duas
        const p = below || above, rel = res.ways[p.b].delayMs - res.ways[p.a].delayMs, t = { p, com: worst(p, 0), sem: worst(p, rel) }, other = nomes[p.a === k ? p.b : p.a];
        o.delay = t.com - t.sem > 0.3 ? `Brings this way in phase with ${other} (${n1(Math.abs(rel), 2)} ms of difference between them). Near ${hz(t.p.fc)}, without this difference the sum ${perda(t.sem)}; with it, ${perda(t.com)}.` : `Fine adjustment with ${other}: the sum hardly changes without it (${n1(Math.abs(t.com - t.sem))} dB near ${hz(t.p.fc)}).`;
      } else o.delay = anyDelay ? 'This is the way that arrives last in the alignment; the others wait for it.' : solo ? 'Only one way: there is no other to align.' : 'The ways already arrive aligned.';
      if (solo) o.pol = 'Only one way: use the same polarity for the loudspeakers on both sides.';
      else if (!below) o.pol = 'Reference: the polarity of the other ways is compared with this one.';
      else if (c.allowInvert === false) o.pol = 'Inversion is turned off in the questionnaire, so only normal polarity was tested.';
      else if (!below.alt || !below.alt.terms) o.pol = `This is the polarity that sums best with ${nomes[below.a]}.`;
      else {
        const a = below.alt.terms, b = below.cost.termos, outra = w.pol < 0 ? 'normal' : 'inverted', d = a.alvo - b.alvo;
        o.pol = d > 0.05 ? `I also tested ${outra}, with the best delay for it: the error of the sum with ${nomes[below.a]} would rise from ${n1(b.alvo, 2)} to ${n1(a.alvo, 2)} dB.`
          : `With ${outra} polarity the sum would be similar, but ${a.desempate > b.desempate ? `the arrivals would be ${n1(a.desempate - b.desempate, 2)} ms further apart` : 'the ways would sum worse near the crossover'}.`;
      }
      const raw = w.peq.length ? smooth(cxDb(res.raw[k].re, res.raw[k].im), 6, grid) : null;
      o.peq = w.peq.map(f => { const i = idx(f.fc), d = raw[i] + w.gain - res.target[i];
        return f.gain < 0 ? (d > 0.3 ? `excess of ${n1(d)} dB in this region` : 'compensates for the sum with the neighboring filters') : (d < -0.3 ? `shortfall of ${n1(-d)} dB in this region` : 'compensates for the sum with the neighboring filters'); });
      return o;
    });
    return { pairs, ways };
  }

  // ---------------- Perfis de processadores (limites tirados dos manuais; fontes em cada perfil) ----------------
  // Campos: maxWays (vias por canal), slopes (tipos de crossover que o app pode usar e o processador tem), peqMax (bandas PEQ por saída),
  // roomPeqMax (bandas PEQ na entrada, para o EQ de sala; 0 = não tem), peqGain (±dB), peqGainStep, qMin/qMax/qStep (ou bwOct: true com
  // bwMin/bwMax/bwStep em oitavas), shelf (true = shelving por Q), delayMax/delayStep (ms, por saída), gainStep (dB, saída), fs, bandNames.
  // ASSUMIDO = valor que o manual não informa; o app usa um valor conservador e diz isso na tela.
  const S6 = ['LR24', 'LR48', 'BW24', 'LR12', 'BW12', 'BW18'];
  const PROCESSORS = {
    pa2: { id: 'pa2', brand: 'dbx', name: 'dbx DriveRack PA2', maxWays: 3, slopes: S6, peqMax: 8, roomPeqMax: 8, roomPeqName: 'AUTOEQ PEQ',
      peqGain: 12, peqGainStep: 0.1, qMin: 0.1, qMax: 15.9, qStep: 0.01, shelf: false, delayMax: 10, delayStep: 0.02, gainStep: 0.1, fs: 48000,
      bandNames: { 2: ['LOW', 'HIGH'], 3: ['LOW', 'MID', 'HIGH'] }, sheet: 'pa2',
      sources: ['https://www.manualsdir.com/manuals/288590/dbx-driverack-pa2.html'],
      notes: 'Output PEQ is stereo (one per LOW/MID/HIGH pair). PA2 shelving is slope-based, so the app uses bell only. PEQ gain step: ASSUMED 0.1 dB.' },
    venu360: { id: 'venu360', brand: 'dbx', name: 'dbx DriveRack VENU360', maxWays: 4, slopes: S6, peqMax: 8, roomPeqMax: 14, roomPeqName: 'AutoEQ (AEQ), bands 1–14',
      peqGain: 20, peqGainStep: 0.1, qMin: 0.1, qMax: 16, qStep: 0.01, shelf: false, delayMax: 1000, delayStep: 0.01, gainStep: 0.1, fs: 48000,
      bandNames: { 2: ['LOW', 'HIGH'], 3: ['LOW', 'MID', 'HIGH'] },
      sources: ['https://www.allfordj.ru/upload/iblock/bc5/rukovodstvo_polzovatelya_dbx_driverack_venu360.pdf'],
      notes: 'Stereo up to 3 ways; 4 ways in mono mode only. The app limits Q to 16 (output PEQ limit; the input accepts up to 128). Gain, Q and delay steps: ASSUMED (0.1 dB · 0.01 · 0.01 ms). It also runs at 96 kHz.' },
    dr260: { id: 'dr260', brand: 'dbx', name: 'dbx DriveRack 260', maxWays: 4, slopes: S6, peqMax: 4, roomPeqMax: 7, roomPeqName: 'Pre-crossover PEQ, bands 2–8 (bell)',
      peqGain: 12, peqGainStep: 0.1, qMin: 0.2, qMax: 16, qStep: 0.01, shelf: false, delayMax: 1300, delayStep: 0.01, gainStep: 0.1, fs: 48000,
      bandNames: { 2: ['LOW', 'HIGH'], 3: ['LOW', 'MID', 'HIGH'] },
      sources: ['https://files.hdtvsupply.com/dbx-dbx260v-um.pdf'],
      notes: 'Stereo up to 3 ways (outputs 1-2 high, 3-4 mid, 5-6 low); 4 ways in mono only. The input PEQ has 9 bands, but 1 and 9 are shelving: the app uses the 7 bell bands. Delay must be allocated to the modules. Steps: ASSUMED.' },
    dcx2496: { id: 'dcx2496', brand: 'Behringer', name: 'Behringer Ultradrive Pro DCX2496', maxWays: 4, slopes: S6, peqMax: 4, roomPeqMax: 4, roomPeqName: 'EQ of inputs A/B',
      peqGain: 15, peqGainStep: 0.1, qMin: 0.1, qMax: 10, qStep: 0.1, shelf: false, delayMax: 593.88, delayStep: 0.01, gainStep: 0.1, fs: 96000,
      sources: ['https://www.adorama.com/col/productManuals/BEDCX2496.pdf'],
      notes: 'Stereo up to 3 ways (LMHLMH, LLMMHH…); 4 ways in mono only. The number of EQs depends on the free DSP capacity (>FREE %): the app limits it to 4 per output on its own. Delay = SHORT (up to 4000 mm = 11.64 ms) + LONG. A filter with 0 dB gain is inactive. Steps: ASSUMED.' },
    deq2496: { id: 'deq2496', brand: 'Behringer', name: 'Behringer DEQ2496 (room EQ only)', roomOnly: true, maxWays: 1, slopes: [], peqMax: 10, roomPeqMax: 10, roomPeqName: 'PEQ (MODE PARAM)',
      peqGain: 15, peqGainStep: 0.1, bwOct: true, bwMin: 0.1, bwMax: 10, bwStep: 0.01, shelf: false, delayMax: 300, delayStep: 0.01, gainStep: 0.1, fs: 48000,
      sources: ['https://www.adorama.com/col/productManuals/BEDEQ2496.pdf'],
      notes: 'It has no crossover: use it for room EQ only. Bandwidth is in octaves (BW(OCT) 1/10 to 10). Frequency moves in 1/60 octave steps in fine adjustment: use the closest value. The 10 bands per side are shared with the Feedback Destroyer. Gain and bandwidth steps: ASSUMED.' },
    xp3060: { id: 'xp3060', brand: 'Xilica', name: 'Xilica XP-3060 (XP series)', maxWays: 4, slopes: S6, peqMax: 8, roomPeqMax: 8, roomPeqName: 'Input PEQ',
      peqGain: 15, peqGainStep: 0.25, bwOct: true, bwMin: 0.02, bwMax: 3.61, bwStep: 0.01, shelf: false, delayMax: 624, delayStep: 0.01, gainStep: 0.25, fs: 96000, fStep: 1,
      sources: ['https://im.static-thomann.de/pics//atg/atgdata/document/manual/257431_manual.pdf', 'https://www.la-bs.com/Objets/XP3060_me.pdf'],
      notes: 'Each output has its own HPF/LPF (BW, LR and Bessel, 6 to 48 dB/oct). PEQ bandwidth in octaves (0.02–3.61, 0.01 steps). Cut goes down to −30 dB; the app uses ±15. Delay: the manual says 650 ms, but the table gives 624 ms; the app uses 624.' },
    sp2060: { id: 'sp2060', brand: 'Yamaha', name: 'Yamaha SP2060', maxWays: 4, slopes: S6, peqMax: 6, roomPeqMax: 8, roomPeqName: 'Input EQ A/B/SUM',
      peqGain: 18, peqGainStep: 0.1, qMin: 0.1, qMax: 16, qStep: 0.1, shelf: false, delayMax: 500, delayStep: 0.01, gainStep: 0.1, fs: 96000,
      sources: ['https://usa.yamaha.com/files/download/other_assets/8/334658/sp2060_en_om.pdf'],
      notes: 'Up to 3 ways on 2 channels; 4 ways in mono. The app limits Q to 16 (input limit; the output accepts up to 63). Slope-based shelving: the app uses PEQ only. Steps: ASSUMED.' },
    dp448: { id: 'dp448', brand: 'XTA', name: 'XTA DP448', maxWays: 4, slopes: S6, peqMax: 9, roomPeqMax: 8, roomPeqName: 'Input PEQ',
      peqGain: 15, peqGainStep: 0.1, qMin: 0.4, qMax: 128, qStep: 0.01, shelf: false, delayMax: 650, delayStep: 0.001, gainStep: 0.1, fs: 96000,
      sources: ['https://web.archive.org/web/20240103071139id_/https://www.xta.co.uk/wp-content/uploads/2014/07/4%20Series%20Manual%20Version%201p10.pdf'],
      notes: 'Modes: 4×2-way, 2×3-way + 2 aux, 2×4-way. A 48 dB/oct filter takes up PEQ bands: with 48 dB HPF and LPF, 5 bands are left. The 650 ms of delay is the sum of input and output. Q step: ASSUMED.' },
    minidsp24hd: { id: 'minidsp24hd', brand: 'miniDSP', name: 'miniDSP 2x4 HD', fir: true, maxWays: 4, slopes: S6, peqMax: 10, roomPeqMax: 10, roomPeqName: 'Input PEQ',
      peqGain: 16, peqGainStep: 0.1, qMin: 0.1, qMax: 20, qStep: 0.01, shelf: true, delayMax: 80, delayStep: 0.02, gainStep: 0.1, fs: 96000,
      sources: ['https://www.audiohobby.eu/img/cms/MiniDSP/2x4-HD-Kit/pdf_MiniDSP_2x4-HD-Kit_2.pdf'],
      notes: '4 outputs: 2-way stereo or mono up to 4 ways. Q range: ASSUMED 0.1–20 (not stated in the manual). It also accepts the biquads exported by the app (Export tab).' },
    ne2424m: { id: 'ne2424m', brand: 'Ashly', name: 'Ashly Protea ne24.24M', maxWays: 4, slopes: S6, peqMax: 15, roomPeqMax: 15, roomPeqName: 'Input PEQ',
      peqGain: 15, peqGainStep: 0.1, bwOct: true, bwMin: 0.016, bwMax: 4, bwStep: 0.01, shelf: false, delayMax: 682.5, delayStep: 0.02, gainStep: 0.1, fs: 48000, fStep: 1,
      sources: ['https://ashly.com/wp-content/uploads/2026/08/ne24.24M_rev_9_4-26.pdf'],
      notes: 'Modular, each output with its own HPF/LPF. PEQ bandwidth in octaves (1/64 to 4). Cut goes down to −30 dB; the app uses ±15. Bandwidth step: ASSUMED.' },
    tarampspro26s: { id: 'tarampspro26s', brand: 'Taramps', name: 'Taramps Pro 2.6S', maxWays: 3, slopes: ['LR24', 'BW24', 'LR12', 'BW12', 'BW18'], peqMax: 3, roomPeqMax: 0,
      peqGain: 12, peqGainStep: 0.1, qMin: 0.4, qMax: 10, qStep: 0.1, shelf: false, delayMax: 5.7, delayStep: 0.01, gainStep: 0.1, fs: 48000,
      sources: ['https://www.taramps.com.br/wp-content/uploads/2020/01/MN_012467_R04_Pro-2.6S_SITE.pdf'],
      notes: 'Made in Brazil, car audio line (12 V). It has no input PEQ: the room EQ goes in the output PEQ (3 bands). Maximum delay of 5.7 ms (194 cm). Sample rate and steps: ASSUMED.' },
  };
  const PA2 = PROCESSORS.pa2;
  const sig3 = f => +f.toPrecision(3);
  const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));
  const q2bw = q => 2 / Math.LN2 * Math.asinh(1 / (2 * q)), bw2q = bw => 1 / (2 * Math.sinh(Math.LN2 / 2 * bw));
  const qTop = L => L.bwOct ? bw2q(L.bwMin) : L.qMax; // maior Q que o processador aceita
  const roundTo = (v, st) => +(Math.round(v / st) * st).toFixed(6);
  // arredonda para o que o processador aceita: frequência (3 dígitos ou o passo do perfil), ganho e Q (ou largura em oitavas)
  const quantizePeq = (fl, L) => fl.map(f => {
    const fc = clampTo(L.fStep ? roundTo(f.fc, L.fStep) : sig3(f.fc), 20, 20000), gain = roundTo(clampTo(f.gain, -L.peqGain, L.peqGain), L.peqGainStep || 0.1);
    const q = L.bwOct ? bw2q(roundTo(clampTo(q2bw(f.q), L.bwMin, L.bwMax), L.bwStep)) : roundTo(clampTo(f.q, L.qMin, L.qMax), L.qStep || 0.01);
    return { ...f, fc, gain, q };
  });
  // folha genérica de um processador (crossover)
  const nmT = t => ({ LR12: 'Linkwitz-Riley 12 dB/oct', LR24: 'Linkwitz-Riley 24 dB/oct', LR48: 'Linkwitz-Riley 48 dB/oct', BW12: 'Butterworth 12 dB/oct', BW18: 'Butterworth 18 dB/oct', BW24: 'Butterworth 24 dB/oct' }[t] || t);
  const peqLine = (f, i, P) => `  ${i + 1}. ${f.type === 'PK' ? 'PEQ (bell)' : f.type} · ${f.fc} Hz · ${f.gain > 0 ? '+' : ''}${f.gain.toFixed(1)} dB · ${P && P.bwOct ? `BW ${q2bw(f.q).toFixed(2)} oct (Q ${f.q.toFixed(2)})` : `Q ${f.q.toFixed(2)} (BW ${q2bw(f.q).toFixed(2)} oct)`}`;
  function exportProcXover(res, P, meta) {
    const B = (P.bandNames && P.bandNames[res.ways.length]) || res.ways.map((_, k) => `OUTPUT ${k + 1}`);
    const T = [`${P.name} — settings sheet (TargetTune)`, meta, res.ways.length === 1 ? '1 way (full range)' : `${res.ways.length} ways`, ''];
    res.ways.forEach((w, k) => {
      T.push(`== ${B[k]} (${w.name}) ==`,
        `  High-pass: ${w.hp ? `${w.hp.fc} Hz · ${nmT(w.hp.type)}` : 'off (or the subsonic filter recommended by the loudspeaker manufacturer)'}`,
        `  Low-pass: ${w.lp ? `${w.lp.fc} Hz · ${nmT(w.lp.type)}` : 'off'}`,
        `  Output gain: ${w.gain.toFixed(1)} dB · Polarity: ${w.pol < 0 ? 'INVERTED' : 'normal'}`,
        `  Output delay: ${w.delayMs.toFixed(2)} ms (${(w.delayMs * 34.3).toFixed(1)} cm)`,
        `  Parametric EQ: ${w.peq.length ? '' : 'none'}`, ...w.peq.map((f, i) => peqLine(f, i, P)), '');
    });
    res.pairs.forEach(p => T.push(`Crossover ${B[p.a]}/${B[p.b]} at ${Math.round(p.fc)} Hz: predicted phase difference ${p.phaseDiff.toFixed(0)}°`));
    T.push(`Predicted flatness: ±${res.flatness.toFixed(1)} dB (RMS)`, '', `Values already rounded for the ${P.name}. If the device does not have the exact value, use the closest one and measure again.`);
    if (P.notes) T.push('', 'Profile notes: ' + P.notes);
    return T.join('\n') + '\n';
  }
  function exportProcRoom(filters, P, note) {
    if (P.sheet === 'pa2') return exportPA2Room(filters, note);
    const on = filters.filter(f => f.enabled !== false);
    if (!P.shelf && on.some(f => f.type !== 'PK')) throw new Error(`the ${P.name} profile does not define Q-based shelving. Use PK filters only.`);
    const max = P.roomPeqMax || P.peqMax;
    if (on.length > max) throw new Error(`the ${P.name} has ${max} bands ${P.roomPeqMax ? 'at the input' : 'per output'} and there are ${on.length} active filters. Recalculate with at most ${max}.`);
    return [`${P.name} — room EQ (TargetTune)`, ...(note ? [note] : []),
      P.roomPeqMax ? `Where: ${P.roomPeqName || 'Input PEQ'} (before the crossover)` : 'Where: this device has no input PEQ. Program the SAME bands in the PEQ of each output that plays the corrected range (e.g. only the lows, for corrections below the crossover).',
      '', ...quantizePeq(on, P).map((f, i) => peqLine(f, i, P)), '', `Values already rounded for the ${P.name}. Then measure again to check.`].join('\n') + '\n';
  }
  const pa2Bells = fl => fl.map((f, i) => `  BAND ${i + 1}: TYPE BELL · FREQUENCY ${f.fc} Hz · GAIN ${f.gain > 0 ? '+' : ''}${f.gain.toFixed(1)} dB · Q ${f.q.toFixed(2)}`);
  const pa2Bands = n => n === 1 ? ['LOUDSPEAKER OUTPUT'] : n === 2 ? ['LOW', 'HIGH'] : ['LOW', 'MID', 'HIGH'];
  const PA2_NOTE = 'If the PA2 does not have the exact value, use the closest one. Then measure again to check.';
  function exportPA2Xover(res, meta) {
    const T = ['dbx DriveRack PA2 — settings sheet (TargetTune)', meta, `Output configuration: ${res.ways.length === 1 ? 'full range, no crossover' : res.ways.length + ' ways'}`, ''], B = pa2Bands(res.ways.length);
    const t = f => f.type.replace(/(LR|BW)/, '$1 ');
    res.ways.forEach((w, k) => {
      T.push(`== ${B[k]} (${w.name}) ==`, ' XOVER', `  HP FREQUENCY: ${w.hp ? w.hp.fc + ' Hz · HP TYPE: ' + t(w.hp) : 'OUT (or the subsonic filter recommended by the loudspeaker manufacturer)'}`,
        `  LP FREQUENCY: ${w.lp ? w.lp.fc + ' Hz · LP TYPE: ' + t(w.lp) : 'OUT'}`, `  GAIN: ${w.gain.toFixed(1)} dB`, `  POLARITY: ${w.pol < 0 ? 'INVERTED' : 'NORMAL'}`,
        ` ${B[k]} DELAY: ${w.delayMs > 0.001 ? 'ON · LENGTH ' + w.delayMs.toFixed(2) + ' ms' : '0 ms'}`, ` ${B[k]} PEQ: ${w.peq.length ? 'ON' : 'no filters'}`, ...pa2Bells(w.peq), '');
    });
    res.pairs.forEach(p => T.push(`Crossover ${B[p.a]}/${B[p.b]} at ${p.fc} Hz: predicted phase difference ${p.phaseDiff.toFixed(0)}°`));
    T.push(`Predicted flatness: ±${res.flatness.toFixed(1)} dB (RMS)`, '', PA2_NOTE);
    return T.join('\n') + '\n';
  }
  function exportPA2Room(filters, note) {
    const on = filters.filter(f => f.enabled !== false);
    if (on.some(f => f.type !== 'PK')) throw new Error('the PA2 defines shelves by slope, not by Q. Use PK filters only.');
    if (on.length > PA2.peqMax) throw new Error(`the PA2 has ${PA2.peqMax} bands and there are ${on.length} active filters. Recalculate with at most ${PA2.peqMax}.`);
    if (on.some(f => Math.abs(f.gain) > PA2.peqGain + 0.05)) throw new Error(`the PA2 accepts at most ±${PA2.peqGain} dB per band. Recalculate with that limit.`);
    return ['dbx DriveRack PA2 — room EQ (TargetTune)', ...(note ? [note] : []), 'Menu: AUTOEQ PEQ (input, before the crossover) · PEQ ON', '', ...pa2Bells(quantizePeq(on, PA2)), '', PA2_NOTE].join('\n') + '\n';
  }

  function exportXoverText(res, meta) {
    const nm = t => ({ LR12: 'Linkwitz-Riley 12 dB/oct', LR24: 'Linkwitz-Riley 24 dB/oct', LR48: 'Linkwitz-Riley 48 dB/oct', BW12: 'Butterworth 12 dB/oct', BW18: 'Butterworth 18 dB/oct', BW24: 'Butterworth 24 dB/oct' }[t] || t);
    const L = ['TargetTune — crossover settings', meta, ''];
    res.ways.forEach(w => {
      L.push(`== ${w.name} ==`);
      L.push(`  High-pass (HPF): ${w.hp ? `${w.hp.fc.toFixed(0)} Hz, ${nm(w.hp.type)}` : '— (none)'}`);
      L.push(`  Low-pass (LPF): ${w.lp ? `${w.lp.fc.toFixed(0)} Hz, ${nm(w.lp.type)}` : '— (none)'}`);
      L.push(`  Gain: ${w.gain.toFixed(1)} dB`);
      L.push(`  Delay: ${w.delayMs.toFixed(3)} ms (${(w.delayMs * 34.3).toFixed(1)} cm)`);
      L.push(`  Polarity: ${w.pol < 0 ? 'INVERTED' : 'normal'}`);
      if (w.peq.length) { L.push('  Parametric EQ:'); w.peq.forEach((f, i) => L.push(`    ${i + 1}. ${f.type} ${f.fc.toFixed(1)} Hz  ${f.gain.toFixed(1)} dB  Q ${f.q.toFixed(2)}`)); }
      L.push('');
    });
    if (res.pairs.length) L.push('== Crossovers ==');
    res.pairs.forEach(p => L.push(`  ${res.ways[p.a].name} / ${res.ways[p.b].name}: ${p.fc.toFixed(0)} Hz ${p.type} · phase difference at the crossover ${p.phaseDiff.toFixed(0)}° · sum ${p.sumLoss.toFixed(1)} dB relative to the ideal sum${p.gap ? ' · WARNING: the drivers do not overlap well in this region' : ''}`));
    L.push(`  Predicted flatness of the sum: ±${res.flatness.toFixed(1)} dB (RMS) relative to the target`);
    return L.join('\n') + '\n';
  }
  function exportXoverCamilla(res) {
    const camT = (kind, t) => t.startsWith('LR') ? { type: kind === 'HP' ? 'LinkwitzRileyHighpass' : 'LinkwitzRileyLowpass', order: parseInt(t.slice(2), 10) / 6 }
      : { type: kind === 'HP' ? 'ButterworthHighpass' : 'ButterworthLowpass', order: parseInt(t.slice(2), 10) / 6 };
    const pt = { PK: 'Peaking', LS: 'Lowshelf', HS: 'Highshelf' };
    const L = ['# TargetTune — crossover (one side). Input: channel 0; way N goes out on channel N.', 'mixers:', '  split:', `    channels: {in: 2, out: ${res.ways.length}}`, '    mapping:'];
    res.ways.forEach((_, k) => L.push(`      - dest: ${k}`, '        sources:', '          - {channel: 0, gain: 0, inverted: false}'));
    L.push('filters:'); const names = res.ways.map(() => []);
    res.ways.forEach((w, k) => {
      const id = `v${k + 1}`;
      for (const [kind, f] of [['HP', w.hp], ['LP', w.lp]]) if (f) { const c = camT(kind, f.type); L.push(`  ${id}_${kind.toLowerCase()}:`, '    type: BiquadCombo', '    parameters:', `      type: ${c.type}`, `      freq: ${f.fc.toFixed(1)}`, `      order: ${c.order}`); names[k].push(`${id}_${kind.toLowerCase()}`); }
      w.peq.forEach((f, i) => { L.push(`  ${id}_peq${i + 1}:`, '    type: Biquad', '    parameters:', `      type: ${pt[f.type]}`, `      freq: ${f.fc.toFixed(1)}`, `      gain: ${f.gain.toFixed(2)}`, `      q: ${effQ(f).toFixed(3)}`); names[k].push(`${id}_peq${i + 1}`); });
      L.push(`  ${id}_gain:`, '    type: Gain', '    parameters:', `      gain: ${w.gain.toFixed(2)}`, `      inverted: ${w.pol < 0}`); names[k].push(`${id}_gain`);
      L.push(`  ${id}_delay:`, '    type: Delay', '    parameters:', `      delay: ${w.delayMs.toFixed(3)}`, '      unit: ms'); names[k].push(`${id}_delay`);
    });
    L.push('pipeline:', '  - type: Mixer', '    name: split');
    res.ways.forEach((w, k) => { L.push('  - type: Filter', `    channels: [${k}]`, '    names:'); names[k].forEach(nm => L.push(`      - ${nm}`)); });
    return L.join('\n') + '\n';
  }

  // ---------- Exportação ----------
  const fmt = (v, d) => v.toFixed(d);
  const apoType = { PK: 'PK', LS: 'LSC', HS: 'HSC' };
  function exportAPO(filters, preamp) {
    const lines = [`# TargetTune — Equalizer APO / Peace`, `Preamp: ${fmt(preamp, 1)} dB`];
    filters.forEach((f, i) => lines.push(`Filter ${i + 1}: ${f.enabled === false ? 'OFF' : 'ON'} ${apoType[f.type]} Fc ${fmt(f.fc, 1)} Hz Gain ${fmt(f.gain, 1)} dB Q ${fmt(effQ(f), 2)}`));
    return lines.join('\n') + '\n';
  }
  function exportText(filters, info) {
    const L = ['TargetTune — equalization parameters', info, '', 'No. Type  Freq (Hz)  Gain (dB)     Q     BW (oct)'];
    filters.forEach((f, i) => {
      const bw = 2 / Math.LN2 * Math.asinh(1 / (2 * f.q));
      L.push(`${String(i + 1).padStart(2)}  ${f.type.padEnd(4)} ${fmt(f.fc, 1).padStart(9)}  ${fmt(f.gain, 1).padStart(9)}  ${fmt(f.q, 2).padStart(6)}  ${fmt(bw, 3).padStart(8)}`);
    });
    return L.join('\n') + '\n';
  }
  function exportCamilla(filters) {
    const t = { PK: 'Peaking', LS: 'Lowshelf', HS: 'Highshelf' };
    const L = ['filters:'];
    filters.forEach((f, i) => L.push(`  autoeq_${i + 1}:`, `    type: Biquad`, `    parameters:`, `      type: ${t[f.type]}`, `      freq: ${fmt(f.fc, 1)}`, `      gain: ${fmt(f.gain, 2)}`, `      q: ${fmt(effQ(f), 3)}`));
    L.push('pipeline:', '  - type: Filter', '    channels: [0, 1]', '    names:'); filters.forEach((_, i) => L.push(`      - autoeq_${i + 1}`));
    return L.join('\n') + '\n';
  }
  function exportBiquads(filters, fs) { // convenção miniDSP: a1/a2 com sinal invertido
    const L = [`# biquad coefficients @ ${fs} Hz (miniDSP convention: a1, a2 negated)`];
    filters.forEach((f, i) => { const c = bq(f, fs);
      L.push(`biquad${i + 1},`, `b0=${c.b0.toPrecision(16)},`, `b1=${c.b1.toPrecision(16)},`, `b2=${c.b2.toPrecision(16)},`, `a1=${(-c.a1).toPrecision(16)},`, `a2=${(-c.a2).toPrecision(16)}${i < filters.length - 1 ? ',' : ''}`); });
    return L.join('\n') + '\n';
  }
  function exportResponse(db, grid = GRID, note = '') {
    const L = ['* TargetTune — Freq(Hz) SPL(dB)', ...note.split(/\r?\n/).filter(s => s.trim()).map(s => '* ' + s.trim())];
    for (let i = 0; i < grid.length; i += 2) L.push(`${grid[i].toFixed(3)} ${db[i].toFixed(3)}`);
    return L.join('\n') + '\n';
  }

  /* Curva no formato de texto que o Smaart exporta e importa (File > Import > ASCII): colunas separadas por TAB, nome da curva na linha de cima.
   * phase = {re, im} na grade; shift = atraso (s) somado à fase; coh = coerência ao quadrado (o Smaart mostra por padrão a raiz dela).
   * Sem fase saem só frequência e magnitude. Sem coerência medida, a coluna sai com 1. Um ponto a cada 1/48 de oitava. */
  function exportSmaart(name, db, { phase = null, coh = null, shift = 0, squared = false } = {}, grid = GRID) {
    const nm = String(name).replace(/[\t\r\n]+/g, ' ').trim(), L = [`\t${nm}${phase ? '\t\t' : ''}`, 'Frequency (Hz)\tMagnitude (dB)' + (phase ? '\tPhase (degrees)\tCoherence' : '')];
    for (let i = 0; i < grid.length; i += 2) {
      if (!Number.isFinite(db[i])) continue;
      let l = `${grid[i].toFixed(3)}\t${db[i].toFixed(2)}`;
      if (phase) { let p = Math.atan2(phase.im[i], phase.re[i]) * 180 / Math.PI - 360 * grid[i] * shift; p -= 360 * Math.round(p / 360);
        const c = coh ? Math.max(0, Math.min(1, coh[i] || 0)) : 1; l += `\t${p.toFixed(2)}\t${(squared ? c : Math.sqrt(c)).toFixed(3)}`; }
      L.push(l);
    }
    return L.join('\r\n') + '\r\n';
  }

  // ---------- Filtros FIR ----------
  const FIR_TAPS = [512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
  // Resposta de um FIR (dB) em algumas frequências, pela definição (DFT direta)
  function firDb(h, fs, freqs) {
    return freqs.map(f => { const w = 2 * Math.PI * f / fs, c = Math.cos(w), s = Math.sin(w); let re = 0, im = 0, a = 1, b = 0;
      for (let n = 0; n < h.length; n++) { if (n % 1024 === 0) { a = Math.cos(w * n); b = -Math.sin(w * n); } re += h[n] * a; im += h[n] * b; const t = a * c + b * s; b = b * c - a * s; a = t; }
      return 20 * Math.log10(Math.hypot(re, im) + 1e-15); });
  }
  /* Transforma filtros (seções biquad) num FIR.
   * phase 'min': a própria resposta ao impulso dos filtros. Mesma magnitude, mesma fase e sem atraso: as contas de delay continuam valendo.
   * phase 'lin': mesma magnitude com fase linear; atrasa taps/2 amostras e muda a fase, então não serve para uma via que soma com outra.
   * taps = 0 escolhe o menor tamanho com diferença de até 0,1 dB. refDb (na grade) = curva a conferir; sem ela, a dos próprios filtros.
   * err = maior diferença em dB entre 20 Hz e 20 kHz. Abaixo de −40 dB tudo conta como −40 (o que está rejeitado não precisa ser igual). */
  function makeFir({ secs, gain = 0, fs = 48000, taps = 0, phase = 'min', refDb = null }, grid = GRID) {
    const g = Math.pow(10, gain / 20), max = taps || FIR_TAPS[FIR_TAPS.length - 1], full = new Float64Array(phase === 'lin' ? 131072 : max);
    if (phase === 'lin') {
      const N = full.length, im = new Float64Array(N), f = Float64Array.from({ length: N / 2 + 1 }, (_, k) => k * fs / N), F = sectionsCx(secs, fs, f);
      for (let k = 0; k <= N / 2; k++) { full[k] = Math.hypot(F.re[k], F.im[k]); if (k && k < N / 2) full[N - k] = full[k]; }
      fft(full, im, true);
    } else {
      full[0] = 1;
      for (const c of secs) { let z1 = 0, z2 = 0; for (let n = 0; n < full.length; n++) { const x = full[n], y = c.b0 * x + z1; z1 = c.b1 * x - c.a1 * y + z2; z2 = c.b2 * x - c.a2 * y; full[n] = y; } }
    }
    const cut = n => { const h = new Float64Array(n);
      if (phase === 'lin') for (let i = 0; i < n; i++) h[i] = g * full[(i - n / 2 + full.length) % full.length] * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, 4 * Math.min(i, n - i) / n))); // centro em n/2, bordas suaves em 1/4 de cada lado
      else { const fade = Math.floor(n / 8); for (let i = 0; i < n; i++) { const r = i - (n - fade); h[i] = g * full[i] * (r > 0 ? 0.5 + 0.5 * Math.cos(Math.PI * r / fade) : 1); } } // fim suave, sem corte seco
      return h; };
    const pts = []; for (let i = 0; i < grid.length; i += 4) if (grid[i] >= 20 && grid[i] <= Math.min(20000, fs * 0.45)) pts.push(i);
    const own = refDb ? null : sectionsCx(secs, fs, grid), ref = pts.map(i => Math.max(-40, refDb ? refDb[i] : 20 * Math.log10(Math.hypot(own.re[i], own.im[i]) + 1e-15))), fr = pts.map(i => grid[i]);
    let best = null;
    for (const n of taps ? [taps] : FIR_TAPS) {
      const h = cut(n), d = firDb(h, fs, fr); let err = 0, fErr = fr[0]; d.forEach((v, i) => { const e = Math.abs(Math.max(-40, v - gain) - ref[i]); if (e > err) { err = e; fErr = fr[i]; } });
      if (!best || err < best.err - 0.01) best = { h, taps: n, err, fErr, fs, phase, latencyMs: phase === 'lin' ? n / 2 / fs * 1000 : 0 };
      if (err <= 0.1) break;
    }
    return best;
  }
  // Arquivos: WAV mono de 32 bits em ponto flutuante, texto (um coeficiente por linha) ou binário de 32 bits (ponto flutuante, little-endian)
  function firWav(h, fs) {
    const b = new ArrayBuffer(58 + h.length * 4), v = new DataView(b), s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); v.setUint32(4, 50 + h.length * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 18, true); v.setUint16(20, 3, true); v.setUint16(22, 1, true); v.setUint32(24, fs, true); v.setUint32(28, fs * 4, true);
    v.setUint16(32, 4, true); v.setUint16(34, 32, true); v.setUint16(36, 0, true); s(38, 'fact'); v.setUint32(42, 4, true); v.setUint32(46, h.length, true); s(50, 'data'); v.setUint32(54, h.length * 4, true);
    h.forEach((x, i) => v.setFloat32(58 + i * 4, x, true)); return b;
  }
  const firTxt = h => Array.from(h, x => x.toExponential(9)).join('\n') + '\n';
  function firBin(h) { const b = new ArrayBuffer(h.length * 4), v = new DataView(b); h.forEach((x, i) => v.setFloat32(i * 4, x, true)); return b; }

  // =====================================================================
  // ---------- Tempo real: função de transferência de dois canais ----------
  // =====================================================================
  // Janela múltipla: FFT longa nos graves (resolução em frequência) e curta nos agudos (rejeita o som que chega tarde).
  // Cada item: [tamanho da FFT, até que frequência vale]
  const MULTI_WIN = [[32768, 125], [16384, 250], [8192, 500], [4096, 1000], [2048, 2500], [1024, Infinity]];
  function tfBand(N, fMax = Infinity) {
    const win = new Float64Array(N); let wsum = 0; for (let i = 0; i < N; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); wsum += win[i]; }
    const z = () => new Float64Array(N / 2 + 1);
    return { N, fMax, win, wsum, Sxx: z(), Syy: z(), Gyy: z(), Sxr: z(), Sxi: z(), Lx: z(), cn: z(), act: z(), last: z(), peak: z(), n: 0, re: new Float64Array(N), im: new Float64Array(N) };
  }
  const tfPlan = mode => mode === 'mtw' ? MULTI_WIN.map(([N, f]) => tfBand(N, f)) : [tfBand(1 << +mode)];
  function tfReset(b) { b.n = 0; for (const k of ['Sxx', 'Syy', 'Gyy', 'Sxr', 'Sxi', 'Lx', 'cn', 'act', 'last', 'peak']) b[k].fill(0); }
  // Soma um quadro (y = microfone, x = referência já alinhada). al = peso do passado (0–1; 1 = média infinita).
  // No começo a média é aritmética, para a curva assentar logo em vez de ficar presa ao primeiro quadro.
  // gate = { dt } (segundos entre quadros): só entra na função de transferência a frequência em que a referência tem sinal agora.
  // As outras ficam com o último valor bom. Sem isso, nas pausas da música a média esquece o sinal e acumula só ruído.
  // Critério: até 20 dB abaixo da média recente daquela frequência e acima de −90 dBFS por 1/3 de oitava (silêncio digital ou chiado do cabo).
  // Recusada, a média recente cai 20 dB em 10 s: se o volume baixar de vez, a medição volta sozinha.
  // Syy (usado no RTA) recebe todos os quadros; Gyy, só os aceitos.
  function tfAdd(b, y, x, al, gate = null) {
    const { N, win, re, im } = b, a = Math.min(al, b.n / (b.n + 1)), c = 1 - a; b.n++;
    const dt = gate ? gate.dt : 0, slow = 1 - Math.exp(-dt / 3), fall = Math.exp(-dt / 2.17), ka = Math.exp(-dt / 1), floor = 1e-9 * b.wsum * b.wsum * 1.5 / 4;
    for (let i = 0; i < N; i++) { re[i] = x[i] * win[i]; im[i] = y[i] * win[i]; }
    fft(re, im); // dois sinais reais numa FFT só: X = (Z[k] + Z*[N−k]) / 2, Y = (Z[k] − Z*[N−k]) / 2j
    for (let k = 0; k <= N / 2; k++) {
      const j = (N - k) & (N - 1), xr = (re[k] + re[j]) / 2, xi = (im[k] - im[j]) / 2, yr = (im[k] + im[j]) / 2, yi = (re[j] - re[k]) / 2;
      const syy = yr * yr + yi * yi, sxx = xr * xr + xi * xi;
      b.Syy[k] = a * b.Syy[k] + c * syy; b.last[k] = syy; if (syy > b.peak[k]) b.peak[k] = syy;
      if (gate) {
        const ok = sxx * Math.max(1, 0.2316 * k) >= floor && sxx >= 0.01 * b.Lx[k]; // 0,2316·k = raias em 1/3 de oitava
        b.act[k] = b.n === 1 ? +ok : ka * b.act[k] + (ok ? 1 - ka : 0);
        if (!ok) { b.Lx[k] *= fall; continue; }
        b.Lx[k] += Math.max(slow, 1 / (b.cn[k] + 1)) * (sxx - b.Lx[k]);
      } else b.act[k] = 1;
      const n = b.cn[k]++, p = Math.min(al, n / (n + 1)), q = 1 - p;
      b.Sxx[k] = p * b.Sxx[k] + q * sxx; b.Gyy[k] = p * b.Gyy[k] + q * syy;
      b.Sxr[k] = p * b.Sxr[k] + q * (yr * xr + yi * xi); b.Sxi[k] = p * b.Sxi[k] + q * (yi * xr - yr * xi);
    }
  }
  // Lê as bandas acumuladas na grade do app, com transição de 1/3 de oitava entre janelas.
  // avg 'cx': |Sxy/Sxx| (rejeita reverberação e ruído) · 'pow': √(Syy/Sxx) (inclui a energia reverberante)
  // act: 0 a 1, quanto do último segundo teve sinal na referência. Onde nunca houve, coerência 0 e o valor do vizinho com dados.
  function tfRead(bands, fs, avg = 'cx', grid = GRID) {
    const n = grid.length, P = new Float64Array(n), C = new Float64Array(n), R = new Float64Array(n), I = new Float64Array(n), T = new Float64Array(n), V = new Float64Array(n), hw = 1 / 6;
    const ramp = (f, edge) => edge === Infinity ? 0 : edge <= 0 ? 1 : Math.max(0, Math.min(1, (Math.log2(f / edge) + hw) / (2 * hw)));
    let lo = 0;
    for (const b of bands) {
      const w = new Float64Array(n); let i0 = -1, i1 = -1;
      for (let i = 0; i < n; i++) { w[i] = ramp(grid[i], lo) - ramp(grid[i], b.fMax); if (w[i] > 0) { if (i0 < 0) i0 = i; i1 = i; } }
      lo = b.fMax; if (i0 < 0) continue;
      const M = b.N / 2 + 1, h2 = new Float64Array(M), co = new Float64Array(M), hr = new Float64Array(M), hi = new Float64Array(M), has = new Float64Array(M), sub = grid.subarray(i0, i1 + 1); let gaps = false;
      for (let k = 0; k < M; k++) {
        if (!b.cn[k]) { gaps = true; continue; } has[k] = 1;
        const d = b.Sxx[k] + 1e-30, c2 = b.Sxr[k] * b.Sxr[k] + b.Sxi[k] * b.Sxi[k];
        hr[k] = b.Sxr[k] / d; hi[k] = b.Sxi[k] / d; h2[k] = avg === 'pow' ? b.Gyy[k] / d : c2 / (d * d); co[k] = c2 / (b.Sxx[k] * b.Gyy[k] + 1e-30);
      }
      const lin = S => powerToGrid(S, fs, b.N, sub).map(v => Math.pow(10, v / 10)), p = lin(h2), c = lin(co), t = lin(b.act), z = binsToGridCx(hr, hi, fs, b.N, sub);
      const sp = gaps ? lin(has) : null, sz = gaps ? binsToGridCx(has, has, fs, b.N, sub).re : null; // parte de cada ponto que tem dados
      for (let i = i0; i <= i1; i++) {
        const q = i - i0, u = sp ? (sp[q] > 1e-3 && sz[q] > 1e-3 ? 1 : 0) : 1; T[i] += w[i] * t[q]; if (!u) continue;
        const gp = w[i] / (sp ? sp[q] : 1), gz = w[i] / (sz ? sz[q] : 1);
        V[i] += w[i]; P[i] += gp * p[q]; C[i] += gp * c[q]; R[i] += gz * z.re[q]; I[i] += gz * z.im[q];
      }
    }
    const db = new Float64Array(n), ok = []; for (let i = 0; i < n; i++) if (V[i] > 1e-6) { ok.push(i); db[i] = 10 * Math.log10(P[i] / V[i] + 1e-30); C[i] = Math.min(1, C[i] / V[i]); R[i] /= V[i]; I[i] /= V[i]; }
    if (ok.length < n) for (let i = 0, j = 0; i < n; i++) if (V[i] <= 1e-6) {
      while (j < ok.length - 1 && Math.abs(ok[j + 1] - i) <= Math.abs(ok[j] - i)) j++;
      const s = ok[j]; C[i] = 0; db[i] = s === undefined ? -300 : db[s]; if (s !== undefined) { R[i] = R[s]; I[i] = I[s]; }
    }
    return { db, coh: C, re: R, im: I, act: T };
  }

  // ---------- Nível sonoro (SPL) ----------
  // Curvas A e C (fórmulas da IEC 61672-1), em dB, 0 dB em 1 kHz
  function weightDb(type, f) {
    const g = x => { const f2 = x * x, c = 12194 ** 2 * f2 / ((f2 + 20.598997 ** 2) * (f2 + 12194.217 ** 2)); return type === 'C' ? c : c * f2 / Math.sqrt((f2 + 107.65265 ** 2) * (f2 + 737.86223 ** 2)); };
    return f > 0 ? 20 * Math.log10(g(f) / g(1000)) : -300;
  }
  // Medidor: recebe blocos do microfone e devolve os níveis A e C, em dB re. fundo de escala (soma-se a calibração para ter dB SPL).
  // O filtro é aplicado na frequência, com a curva exata até Nyquist (um biquad comum erra nos agudos); os sinais A e C saem da mesma FFT.
  // calDb: resposta do microfone (dB) nas frequências calF, que é descontada.
  function splMeter(fs, block = 4096, calF = null, calDb = null) {
    const N = 16384, half = N / 2, skip = (N - block) / 2, Ha = new Float64Array(half + 1), Hc = new Float64Array(half + 1);
    const fr = Float64Array.from({ length: half }, (_, k) => (k + 1) * fs / N), mic = calF ? resampleToGrid(calF, calDb, fr) : null;
    for (let k = 1; k <= half; k++) { const m = mic ? mic[k - 1] : 0; Ha[k] = Math.pow(10, (weightDb('A', fr[k - 1]) - m) / 20); Hc[k] = Math.pow(10, (weightDb('C', fr[k - 1]) - m) / 20); }
    const buf = new Float64Array(N), re = new Float64Array(N), im = new Float64Array(N), aF = Math.exp(-1 / (fs * 0.125)), aS = Math.exp(-1 / fs);
    const ch = () => ({ fast: 0, slow: 0, sum: 0, max: 0, maxS: 0 }), M = { A: ch(), C: ch(), n: 0, seen: 0, on: false };
    const db = v => 10 * Math.log10(v + 1e-20);
    return {
      add(x) {
        buf.copyWithin(0, block); buf.set(x, N - block); M.seen += block; if (M.seen < N) return; // espera encher: antes disso o filtro veria um degrau
        re.set(buf); im.fill(0); fft(re, im);
        for (let k = 0; k < N; k++) { const j = k <= half ? k : N - k, r = re[k], i = im[k], a = Ha[j], c = Hc[j]; re[k] = r * a - i * c; im[k] = r * c + i * a; } // X·(A + jC)
        fft(re, im, true);
        for (const [o, y] of [[M.A, re], [M.C, im]]) for (let i = skip; i < skip + block; i++) {
          const p = y[i] * y[i]; if (!M.on && i === skip) { let s = 0; for (let q = skip; q < skip + block; q++) s += y[q] * y[q]; o.fast = o.slow = s / block; }
          o.fast = aF * o.fast + (1 - aF) * p; o.slow = aS * o.slow + (1 - aS) * p; o.sum += p; if (o.fast > o.max) o.max = o.fast; if (o.slow > o.maxS) o.maxS = o.slow;
        }
        M.on = true; M.n += block;
      },
      read: w => { const o = M[w]; return M.on ? { fast: db(o.fast), slow: db(o.slow), leq: M.n ? db(o.sum / M.n) : db(o.slow), max: db(o.max), maxS: db(o.maxS), sec: M.n / fs } : null; },
      reset() { for (const o of [M.A, M.C]) { o.sum = 0; o.max = o.fast; o.maxS = o.slow; } M.n = 0; },
    };
  }
  // O sinal é um tom? Devolve a frequência e quanto da energia está nela (para conferir se o calibrador está tocando)
  function toneCheck(x, fs) {
    const N = 1 << Math.floor(Math.log2(x.length)), re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im);
    const P = k => re[k] * re[k] + im[k] * im[k], k0 = Math.ceil(100 * N / fs); let pk = k0, tot = 0; for (let k = k0; k < N / 2; k++) { tot += P(k); if (P(k) > P(pk)) pk = k; }
    let s = 0; const w = Math.max(3, Math.round(pk * 0.02)); for (let k = Math.max(k0, pk - w); k <= pk + w && k < N / 2; k++) s += P(k);
    return { f: pk * fs / N, part: s / (tot + 1e-30) };
  }
  // Potência por fração de oitava (RTA): dB re. senoide de fundo de escala. Ruído rosa fica plano.
  function bandPower(b, S, fs, frac, freqs = GRID) {
    const sc = 4 / (b.wsum * b.wsum) / 1.5, n = S.length, C = new Float64Array(n + 1); for (let k = 0; k < n; k++) C[k + 1] = C[k] + S[k];
    const at = x => { x = Math.max(0, Math.min(n - 1e-9, x + 0.5)); const k = Math.floor(x); return C[k] + (x - k) * S[k]; }, h = Math.pow(2, 1 / (2 * frac));
    return Float64Array.from(freqs, f => 10 * Math.log10((at(f * h * b.N / fs) - at(f / h * b.N / fs)) * sc + 1e-20));
  }
  function bandCenters(frac, f1 = 20, f2 = 20000) { const o = []; for (let k = Math.ceil(Math.log2(f1 / 1000) * frac - 0.5); ; k++) { const f = 1000 * Math.pow(2, k / frac); if (f > f2 * 1.01) return o; o.push(f); } }

  // ---------- Fase: atraso de grupo e fase desdobrada ----------
  const argStep = (cx, i) => Math.atan2(cx.im[i] * cx.re[i - 1] - cx.re[i] * cx.im[i - 1], cx.re[i] * cx.re[i - 1] + cx.im[i] * cx.im[i - 1]);
  function groupDelay(cx, frac = 6, grid = GRID, ppo = PPO) { // ms; positivo = chega depois da referência
    const n = grid.length, h = Math.max(1, Math.round(ppo / (2 * frac))), acc = new Float64Array(n); for (let i = 1; i < n; i++) acc[i] = acc[i - 1] + argStep(cx, i);
    return Float64Array.from(grid, (_, i) => { const a = Math.max(0, i - h), b = Math.min(n - 1, i + h); return -(acc[b] - acc[a]) / (2 * Math.PI * (grid[b] - grid[a])) * 1000; });
  }
  function unwrapPhase(cx, center = 1000, grid = GRID) { // graus, contínua, ancorada na frequência central
    const n = grid.length, o = new Float64Array(n); let c = 0; while (c < n - 1 && grid[c] < center) c++;
    o[c] = Math.atan2(cx.im[c], cx.re[c]) * 180 / Math.PI;
    for (let i = c + 1; i < n; i++) o[i] = o[i - 1] + argStep(cx, i) * 180 / Math.PI;
    for (let i = c; i > 0; i--) o[i - 1] = o[i] - argStep(cx, i) * 180 / Math.PI;
    return o;
  }

  // ---------- Impulso: filtro de oitava, envelope (ETC) e curva de Schroeder ----------
  function octaveIR(ir, fs, fc) { // ida e volta: fase zero, não desloca a chegada
    if (!fc || fc * 1.42 > fs / 2) return Float64Array.from(ir);
    const c = rbj('BP', fc, 1.414, fs); return runBiquad(runBiquad(ir, c).reverse(), c).reverse();
  }
  function envelopeIR(x) { // módulo do sinal analítico
    const N = nextPow2(x.length), re = new Float64Array(N), im = new Float64Array(N); re.set(x); fft(re, im);
    for (let k = 1; k < N; k++) { const g = k < N / 2 ? 2 : k === N / 2 ? 1 : 0; re[k] *= g; im[k] *= g; }
    fft(re, im, true); return Float64Array.from(x, (_, i) => Math.hypot(re[i], im[i]));
  }
  function peakDb(x) { let m = 1e-30; for (const v of x) m = Math.max(m, Math.abs(v)); return Float64Array.from(x, v => Math.max(-120, 20 * Math.log10(Math.abs(v) / m + 1e-9))); }
  function schroederDb(x, start = 0) { const o = new Float64Array(x.length); let s = 0; for (let i = x.length - 1; i >= 0; i--) { s += x[i] * x[i]; o[i] = s; } const t = o[Math.max(0, start)] + 1e-30; return o.map(v => 10 * Math.log10(v / t + 1e-12)); }

  // ---------- Inteligibilidade: STI estimado pelo impulso (fórmula de Schroeder; pesos de voz masculina da IEC 60268-16) ----------
  // Só considera a sala (reverberação e ecos): o ruído ambiente e o nível da fala NÃO entram. h começa na chegada do som.
  function stiFromIR(h, fs) {
    const oct = [125, 250, 500, 1000, 2000, 4000, 8000], A = [0.085, 0.127, 0.230, 0.233, 0.309, 0.224, 0.173], B = [0.085, 0.078, 0.065, 0.011, 0.047, 0.095];
    const F = [0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5], blk = Math.max(1, Math.round(fs * 0.001)), mti = [];
    for (const fc of oct) {
      if (fc * 1.42 > fs / 2) return null;
      const y = octaveIR(h, fs, fc), nb = Math.floor(y.length / blk), e = new Float64Array(nb);
      for (let b = 0; b < nb; b++) for (let i = b * blk; i < (b + 1) * blk; i++) e[b] += y[i] * y[i];
      const t0 = Math.floor(nb * 0.8); let noise = 0, pk = 0; for (let b = t0; b < nb; b++) noise += e[b] / (nb - t0); for (const v of e) pk = Math.max(pk, v);
      if (10 * Math.log10(pk / (noise + 1e-30)) < 25) return null; // ruído demais para estimar
      let end = nb; for (let b = 0, s = 0; b + 20 <= nb; b++) { s = 0; for (let j = 0; j < 20; j++) s += e[b + j] / 20; if (s < noise * 2 && b > 20) { end = b; break; } }
      let m = 0;
      for (const f of F) { let c = 0, s = 0, t = 0; for (let b = 0; b < end; b++) { const v = e[b] - noise, w = 2 * Math.PI * f * b * blk / fs; c += v * Math.cos(w); s += v * Math.sin(w); t += v; }
        const r = Math.min(0.9999, Math.max(1e-4, Math.hypot(c, s) / t)); m += (Math.max(-15, Math.min(15, 10 * Math.log10(r / (1 - r)))) + 15) / 30; }
      mti.push(m / F.length);
    }
    let sti = 0; mti.forEach((v, k) => { sti += A[k] * v - (k < 6 ? B[k] * Math.sqrt(v * mti[k + 1]) : 0); });
    return Math.max(0, Math.min(1, sti));
  }

  // ---------- Média de posições ----------
  // 'pow': potência · 'npow': potência com níveis igualados na faixa [f1, f2] · 'db': aritmética em dB · 'wdb': dB ponderada pela confiança (coerência)
  function averageTraces(dbs, type = 'pow', weights = null, f1 = 225, f2 = 8800, grid = GRID) {
    const n = grid.length, off = dbs.map(() => 0);
    if (type === 'npow') { const mu = dbs.map(d => { let s = 0, c = 0; for (let i = 0; i < n; i++) if (grid[i] >= f1 && grid[i] <= f2) { s += d[i]; c++; } return s / (c || 1); }), g = mu.reduce((a, b) => a + b, 0) / mu.length; mu.forEach((m, k) => { off[k] = g - m; }); }
    return Float64Array.from(grid, (_, i) => {
      if (type === 'db') return dbs.reduce((s, d) => s + d[i], 0) / dbs.length;
      if (type === 'wdb') { let s = 0, w = 0; dbs.forEach((d, k) => { const c = Math.max(1e-3, weights && weights[k] ? weights[k][i] : 1); s += c * d[i]; w += c; }); return s / w; }
      return 10 * Math.log10(dbs.reduce((s, d, k) => s + Math.pow(10, (d[i] + off[k]) / 10), 0) / dbs.length);
    });
  }

  // ---------- Conferência com outro analisador (exportação ASCII do Smaart) ----------
  // Texto em colunas: frequência + (magnitude, fase, coerência) por curva; a linha acima do cabeçalho traz os nomes.
  // "*" = valor escondido pelo limite de coerência do analisador. Espectro (RTA) só tem magnitude e, às vezes, pico.
  function parseSmaart(text) {
    const L = text.split(/\r?\n/), h = L.findIndex(l => /frequency/i.test(l) && /magnitude/i.test(l)); if (h < 0) return null;
    const sep = L[h].includes('\t') ? '\t' : L[h].includes(';') ? ';' : ',', cell = l => l.split(sep).map(s => s.trim()), H = cell(L[h]), names = h > 0 ? cell(L[h - 1]) : [];
    const traces = []; let cur = null;
    H.forEach((c, k) => {
      if (k && /magnitude/i.test(c)) traces.push(cur = { name: names[k] || '', kDb: k, kPh: -1, kCo: -1, f: [], db: [], ph: [], coh: [], hidden: 0 });
      else if (cur && /phase/i.test(c)) cur.kPh = k; else if (cur && /coher/i.test(c)) cur.kCo = k;
    });
    const N = s => s === undefined || s === '' || s.includes('*') ? NaN : Number(sep === ',' ? s : s.replace(',', '.'));
    for (const l of L.slice(h + 1)) {
      const c = cell(l), f = N(c[0]); if (!(f > 0)) continue;
      for (const t of traces) { const v = N(c[t.kDb]); if (!Number.isFinite(v)) t.hidden++; t.f.push(f); t.db.push(v); t.ph.push(t.kPh < 0 ? NaN : N(c[t.kPh])); t.coh.push(t.kCo < 0 ? NaN : N(c[t.kCo])); }
    }
    return { type: traces.some(t => t.kPh >= 0) ? 'tf' : 'spec', traces };
  }
  // Curva importada → grade do app. Pontos escondidos ou fora do arquivo ficam com coerência 0 (não entram em conta nenhuma).
  // squared = false: o arquivo traz a raiz da coerência (padrão do Smaart); o app usa a forma ao quadrado.
  function smaartToGrid(t, squared = false, grid = GRID, ppo = PPO) {
    const ok = t.f.map((_, i) => i).filter(i => Number.isFinite(t.db[i])).sort((a, b) => t.f[a] - t.f[b]); if (ok.length < 10) return null;
    const f = ok.map(i => t.f[i]), v = ok.map(i => t.db[i]), db = resampleToGrid(f, v, grid), r = Math.pow(2, 0.5 / ppo); let a = 0, b = 0;
    for (let k = 0; k < grid.length; k++) { // arquivo com muitos pontos por célula (FFT linear): média de energia, para não sortear um bin
      while (a < f.length && f[a] < grid[k] / r) a++; while (b < f.length && f[b] < grid[k] * r) b++;
      if (b - a >= 3) { let s = 0; for (let i = a; i < b; i++) s += Math.pow(10, v[i] / 10); db[k] = 10 * Math.log10(s / (b - a)); }
    }
    let coh, phase; const hasC = t.coh.some(Number.isFinite), idx = t.f.map((_, i) => i).sort((x, y) => t.f[x] - t.f[y]);
    const raw = resampleToGrid(idx.map(i => t.f[i]), idx.map(i => !Number.isFinite(t.db[i]) ? 0 : !hasC ? 1 : Number.isFinite(t.coh[i]) ? t.coh[i] : 0), grid);
    if (hasC || ok.length < t.f.length) coh = raw.map((c, k) => { if (grid[k] < f[0] || grid[k] > f[f.length - 1]) return 0; c = Math.max(0, Math.min(1, c)); return squared || !hasC ? c : c * c; });
    if (ok.every(i => Number.isFinite(t.ph[i]))) {
      const u = [t.ph[ok[0]]]; for (let i = 1; i < ok.length; i++) { const d = t.ph[ok[i]] - t.ph[ok[i - 1]]; u.push(u[i - 1] + d - 360 * Math.round(d / 360)); }
      const p = resampleToGrid(f, u, grid), A = k => Math.pow(10, db[k] / 20), w = k => p[k] * Math.PI / 180;
      phase = { re: Float64Array.from(grid, (_, k) => A(k) * Math.cos(w(k))), im: Float64Array.from(grid, (_, k) => A(k) * Math.sin(w(k))) };
    }
    return { db, coh, phase };
  }
  // Compara a com b (dB na grade). Só usa pontos em que as duas coerências passam do limite.
  // trend: diferença sem o nível, alisada em 1/3 de oitava e limitada a ±6 dB (o que pode virar correção); o resto é diferença fina.
  function compareTraces(a, b, { cohA, cohB, cxA, cxB, thr = 0.7, frac = 6, fLo = 40, fHi = 16000 } = {}, grid = GRID, ppo = PPO) {
    const A = smooth(a, frac, grid), B = smooth(b, frac, grid), n = grid.length, use = []; let total = 0;
    for (let i = 0; i < n; i++) { if (grid[i] < fLo || grid[i] > fHi) continue; total++; if ((!cohA || cohA[i] >= thr) && (!cohB || cohB[i] >= thr)) use.push(i); }
    const coverage = use.length / total; if (use.length < ppo) return { ok: false, coverage };
    const mid = use.filter(i => grid[i] >= 200 && grid[i] <= 8000), offset = median((mid.length > ppo / 2 ? mid : use).map(i => A[i] - B[i]));
    const diff = new Float64Array(n).fill(NaN); for (const i of use) diff[i] = A[i] - B[i] - offset;
    const full = resampleToGrid(use.map(i => grid[i]), use.map(i => diff[i]), grid), hw = Math.round(ppo / 6), trend = new Float64Array(n), f0 = grid[use[0]], f1 = grid[use[use.length - 1]]; let peak = 0;
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0; for (let k = Math.max(0, i - hw); k <= Math.min(n - 1, i + hw); k++) { s += full[k]; c++; }
      const v = s / c, out = grid[i] < f0 ? Math.log2(f0 / grid[i]) : grid[i] > f1 ? Math.log2(grid[i] / f1) : 0;
      if (!out && Math.abs(v) > Math.abs(peak)) peak = v;
      trend[i] = Math.max(-6, Math.min(6, v)) * Math.max(0, 1 - out); // fora do trecho comparado a correção some em 1 oitava
    }
    const rms = L => L.length ? Math.sqrt(L.reduce((s, x) => s + x * x, 0) / L.length) : null; let max = 0, fMax = f0;
    for (const i of use) if (Math.abs(diff[i]) > Math.abs(max)) { max = diff[i]; fMax = grid[i]; }
    const bands = [[fLo, 200], [200, 2000], [2000, fHi]].map(([x, y]) => {
      const I = use.filter(i => grid[i] >= x && grid[i] < y); let all = 0; for (const f of grid) if (f >= x && f < y) all++;
      return { f1: x, f2: y, mean: I.length ? I.reduce((s, i) => s + diff[i], 0) / I.length : null, rms: rms(I.map(i => diff[i])), coverage: I.length / all };
    });
    let time = null; // atraso entre as duas, polaridade e espalhamento da fase depois de descontar o atraso
    if (cxA && cxB) {
      const J = use.map(i => [2 * Math.PI * grid[i], Math.atan2(cxA.im[i], cxA.re[i]) - Math.atan2(cxB.im[i], cxB.re[i])]); let best = { R: -1 };
      const at = ms => { let re = 0, im = 0; for (const [w, d] of J) { const p = d + w * ms / 1000; re += Math.cos(p); im += Math.sin(p); } const R = Math.hypot(re, im) / J.length; if (R > best.R) best = { R, ms, ang: Math.atan2(im, re) * 180 / Math.PI }; };
      for (let ms = -20; ms <= 20; ms += 0.02) at(ms); const c = best.ms; for (let ms = c - 0.02; ms <= c + 0.02; ms += 0.002) at(ms);
      time = { ms: best.ms, inverted: Math.abs(best.ang) > 120, spread: Math.sqrt(-2 * Math.log(Math.max(1e-9, Math.min(1, best.R)))) * 180 / Math.PI, clear: best.R > 0.6 };
    }
    return { ok: true, coverage, offset, diff, trend, trendPeak: peak, rms: rms(use.map(i => diff[i])), fine: rms(use.map(i => diff[i] - trend[i])), max, fMax, range: [f0, f1], bands, time };
  }
  // Aviso de coerência baixa: null quando está boa; senão as faixas ruins e a causa mais provável pelo formato da queda
  function cohAlert(coh, thr = 0.7, grid = GRID, f1 = 40, f2 = 16000, ph = null) { // ph: fase da mesma curva, para saber se o atraso está certo
    if (!coh) return null;
    const a = Math.max(0, grid.findIndex(f => f >= f1)); let b = grid.length - 1; while (b > a && grid[b] > f2) b--;
    const bad = new Uint8Array(grid.length); let n = 0; for (let i = a; i <= b; i++) if (coh[i] < thr) { bad[i] = 1; n++; }
    const frac = n / (b - a + 1); if (frac < 0.05) return null;
    const m = (x, y) => { let s = 0, c = 0; for (let i = a; i <= b; i++) if (grid[i] >= x && grid[i] < y) { s += coh[i]; c++; } return s / c; }, lo = m(40, 250), md = m(250, 2000), hi = m(2000, 16000);
    let cause = hi < lo - 0.2 && hi <= md ? 'delay' : lo < md - 0.2 && lo < hi ? 'low' : frac > 0.5 ? 'all' : 'part';
    if (ph && (cause === 'delay' || cause === 'all')) { const p = phaseDelay(ph, false, grid); if (p && p.fit0 >= FASE_OK) cause = 'sala'; }
    return { frac, level: frac > 0.5 ? 'err' : 'warn', bands: bandsBelow(bad, grid, a, b), cause, bad };
  }

  const api = { arrivalInfo, timeFault, preFiltered, parseSmaart, smaartToGrid, compareTraces, cohAlert, weightDb, splMeter, toneCheck, MULTI_WIN,tfPlan, tfReset, tfAdd, tfRead, bandPower, bandCenters, groupDelay, unwrapPhase, octaveIR, envelopeIR, peakDb, schroederDb, stiFromIR, averageTraces, timeShift, compareFilterResponse, quantizePeq, fdwLength, arrivalIndex, onsetIndex, smoothCx, binsToGridCx, positionReport, fft, nextPow2, logGrid, GRID, PPO, logSweep, pinkNoise, bandNoise, bandEdges, deconvolve, windowIR, powerToGrid, irToResponse,
    smooth, varFrac, resampleToGrid, parseFreqTable, parseCxTable, importCx, targetShape, autoLevel, harmLimit, fitTarget, biquad, filterDb, eqDb, autoEQ, maxQ, naturalLow, targetFloor, repeatGap, tailFalling,
    effQ, bq, qTop, verifyEq, wallDist, c50Mid,
    exportAPO, exportText, exportCamilla, exportBiquads, exportResponse, fdwResponse, xoSections, sectionsCx, deembed, designCrossover, designMulti, cutWarnings, wayLevels, exportSmaart, makeFir, firDb, firWav, firTxt, firBin, FIR_TAPS, mergePositions, explainXover, cxDb, exportXoverText, exportXoverCamilla, PA2, PROCESSORS, exportProcXover, exportProcRoom, q2bw, bw2q, exportPA2Xover, exportPA2Room, analyzeSweep, assess, diagnose, captureFault, refRatio, samePlace, phaseDelay, findNulls, findReflections, roomModes, median };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DSP = api;
})(typeof window !== 'undefined' ? window : globalThis);
