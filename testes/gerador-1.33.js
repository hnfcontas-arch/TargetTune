// Gerador de ruído em banda (versão 1.33.0). Uso: node testes/gerador-1.33.js
const D = require('../dsp.js');
let ok = true; const check = (t, c) => { console.log((c ? '  ok    ' : '  FALHA ') + t); if (!c) ok = false; };
const db = v => 20 * Math.log10(v + 1e-30);
for (const fs of [44100, 48000, 96000]) {
  let rms = 0, pico = 0, fora = -300, emenda = 0, plano = 0;
  for (const fc of [20, 100, 1000, 3150, 20000]) for (const oct of [1, 1 / 3, 1 / 6]) {
    const x = D.bandNoise(fs, fc, oct), n = x.length, [lo, hi] = D.bandEdges(fc, oct);
    let e = 0, p = 0, dm = 0; for (let i = 0; i < n; i++) { e += x[i] * x[i]; p = Math.max(p, Math.abs(x[i])); if (i) dm = Math.max(dm, Math.abs(x[i] - x[i - 1])); }
    rms = Math.max(rms, Math.abs(db(Math.sqrt(e / n)) + 18)); pico = Math.max(pico, p); emenda = Math.max(emenda, Math.abs(x[0] - x[n - 1]) / dm);
    const re = Float64Array.from(x), im = new Float64Array(n); D.fft(re, im);
    let den = 0, out = 0, a = 0, b = 0; const meio = Math.sqrt(lo * hi);
    for (let k = 1; k < n / 2; k++) { const f = k * fs / n, w = re[k] ** 2 + im[k] ** 2; if (f >= lo - 1e-9 && f <= hi + 1e-9) { den += w; if (f < meio) a += w; else b += w; } else out += w; }
    fora = Math.max(fora, 10 * Math.log10(out / den + 1e-30)); if (fc >= 100) plano = Math.max(plano, Math.abs(10 * Math.log10(a / b)));
  }
  console.log(`${fs} Hz`);
  check(`RMS igual em todas as frequências (desvio máx. ${rms.toFixed(4)} dB)`, rms < 0.01);
  check(`não satura no nível máximo (pico ${db(pico).toFixed(1)} dBFS)`, pico < 0.98);
  check(`energia fora da faixa escolhida: ${fora.toFixed(0)} dB`, fora < -80);
  check(`energia igual por oitava dentro da faixa (diferença ${plano.toFixed(2)} dB)`, plano < 0.1);
  check('emenda do loop sem salto', emenda <= 1);
}
const pk = D.pinkNoise(48000); let e = 0; for (const v of pk) e += v * v; console.log(`(ruído rosa do app, para comparar: ${db(Math.sqrt(e / pk.length)).toFixed(1)} dBFS RMS)`);
console.log(ok ? '\ntudo certo' : '\nhá falhas'); process.exit(ok ? 0 : 1);
