// Alto-falantes simulados com resposta e atraso conhecidos. NÃO usa dsp.js: serve para conferir o app por fora.
// São os mesmos falantes que geraram testes/exemplo-rew-*.txt (ver testes/verificar.js).
const FS = 48000;
const C = { mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div: (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; } };
function bq(tipo, fc, q, ganho = 0) {
  const w = 2 * Math.PI * fc / FS, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (ganho / 40);
  if (tipo === 'LP') return { b: [(1 - c) / 2, 1 - c, (1 - c) / 2], a: [1 + al, -2 * c, 1 - al] };
  if (tipo === 'HP') return { b: [(1 + c) / 2, -(1 + c), (1 + c) / 2], a: [1 + al, -2 * c, 1 - al] };
  return { b: [1 + al * A, -2 * c, 1 - al * A], a: [1 + al / A, -2 * c, 1 - al / A] };
}
function resp(filtros, f) {
  const w = 2 * Math.PI * f / FS, pol = p => [p[0] + p[1] * Math.cos(w) + p[2] * Math.cos(2 * w), -(p[1] * Math.sin(w) + p[2] * Math.sin(2 * w))];
  return filtros.reduce((h, { b, a }) => C.mul(h, C.div(pol(b), pol(a))), [1, 0]);
}
const girar = (h, f, ms, g) => { const p = -2 * Math.PI * f * ms / 1000; return C.mul(h, [g * Math.cos(p), g * Math.sin(p)]); };
// Passa-altas/baixas pelo nome mostrado no app: "LR24", "BW12"…
function corte(lado, tipo, fc) {
  const ordem = +tipo.slice(2) / 6, lr = tipo.startsWith('LR'), n = lr ? ordem / 2 : ordem, out = [];
  if (n % 2 && !(lr && n === 1)) throw new Error('ordem ímpar não prevista: ' + tipo);
  if (lr && n === 1) return [bq(lado, fc, 0.5)]; // LR12 = dois de 1ª ordem = Q 0,5
  for (let k = 0; k < n / 2; k++) out.push(bq(lado, fc, 1 / (2 * Math.sin((2 * k + 1) * Math.PI / (2 * n)))));
  return lr ? [...out, ...out] : out;
}
const FALANTES = {
  grave: { ms: 3.00, ganho: 0, filtros: [bq('HP', 45, 0.7), bq('LP', 2500, 0.7), bq('PK', 1800, 2, 3), bq('PK', 4200, 3, 7)] },
  medio: { ms: 2.85, ganho: 3, filtros: [bq('HP', 180, 0.8), bq('LP', 7000, 0.7), bq('PK', 900, 2, -2)] },
  agudo: { ms: 2.70, ganho: 6, filtros: [bq('HP', 1100, 1.0), bq('PK', 12000, 2, 2)] },
};
const protecaoBW12 = fc => bq('HP', fc, Math.SQRT1_2);
const respFalante = (s, f) => girar(resp(s.filtros, f), f, s.ms, 10 ** (s.ganho / 20) * (s.inv ? -1 : 1));
// Exporta como o REW (ou CSV do Open Sound Meter): frequência, dB e fase em graus
function arquivo(s, { formato = 'rew' } = {}) {
  const L = formato === 'rew' ? ['* Measurement data measured by REW', '* Freq(Hz) SPL(dB) Phase(degrees)'] : ['Frequency;Magnitude;Phase;Coherence'];
  for (let f = 10; f <= 24000; f *= 2 ** (1 / 48)) {
    const h = respFalante(s, f), v = [f.toFixed(3), (20 * Math.log10(Math.hypot(...h)) + 85).toFixed(3), (Math.atan2(h[1], h[0]) * 180 / Math.PI).toFixed(4)];
    L.push(formato === 'rew' ? v.join(' ') : [...v, '0.98'].map(x => x.replace('.', ',')).join(';'));
  }
  return L.join('\n');
}
// Programa nos falantes o que o app mandou e devolve o quanto a soma foge de uma reta (dB, suavização 1/6 oitava)
function desvioDaSoma(falantes, ajustes, { semAlinhar = false, de = 60, ate = 16000 } = {}) {
  const fs = [], e = [];
  for (let f = de / 1.1; f <= ate * 1.1; f *= 2 ** (1 / 48)) {
    const s = falantes.reduce((t, fal, k) => {
      const a = ajustes[k], fl = [...(a.hp ? corte('HP', a.hp.tipo, a.hp.fc) : []), ...(a.lp ? corte('LP', a.lp.tipo, a.lp.fc) : []), ...a.eq.map(p => bq('PK', p.fc, p.q, p.ganho))];
      const h = girar(C.mul(respFalante(fal, f), resp(fl, f)), f, semAlinhar ? 0 : a.delay, 10 ** (a.ganho / 20) * (!semAlinhar && a.inv ? -1 : 1));
      return [t[0] + h[0], t[1] + h[1]];
    }, [0, 0]);
    fs.push(f); e.push(s[0] ** 2 + s[1] ** 2);
  }
  const d = fs.map((f, i) => { const j = e.slice(Math.max(0, i - 4), i + 5); return 10 * Math.log10(j.reduce((x, y) => x + y) / j.length); }).filter((_, i) => fs[i] >= de && fs[i] <= ate);
  const m = d.reduce((x, y) => x + y) / d.length, x = d.map(v => v - m);
  return { rms: Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length), max: Math.max(...x.map(Math.abs)) };
}
module.exports = { FALANTES, protecaoBW12, arquivo, desvioDaSoma };
