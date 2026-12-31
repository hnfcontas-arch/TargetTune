/* TargetTune — assistente de crossover multi-vias (questionário → medição por via → cortes, ganhos, delays, polaridade e EQ) */
(() => {
  'use strict';
  const A = window.AEQ, D = A.D, G = A.G, $ = A.$;
  const FONT = A.FONT;
  const WAY_DASH = [null, [10, 3], [2, 3], [12, 3, 2, 3]]; // além da cor, um traço por via (WCAG 1.4.1)
  const WAY_COLORS = ['#ff6b8b', '#7aa7ff', '#5fd3c6', '#c792ea']; // cores de dados (DESIGN.md), sem o azul de ação nem o âmbar do EQ
  const KINDS = {
    full: { label: 'Full range', safeLo: 50, safeHi: 18000, f1: 15, f2: 22000 },
    sub: { label: 'Subwoofer', safeLo: 20, safeHi: 120, f1: 15, f2: 2000 },
    woofer: { label: 'Low (woofer / mid-bass)', safeLo: 30, safeHi: 2500, f1: 15, f2: 22000 },
    mid: { label: 'Mid', safeLo: 250, safeHi: 6000, f1: 100, f2: 22000 },
    tweeter: { label: 'High (tweeter)', safeLo: 2000, safeHi: 20000, f1: 1000, f2: 22000 },
  };
  const NAMES = { full: 'Loudspeaker', sub: 'Subwoofer', woofer: 'Low', mid: 'Mid', tweeter: 'High' };
  const LAYOUT = { 1: ['full'], 2: ['woofer', 'tweeter'], 3: ['woofer', 'mid', 'tweeter'], 4: ['sub', 'woofer', 'mid', 'tweeter'] };
  // com 2 ou 3 vias, a mais grave pode ser um subwoofer: aí a via de cima começa mais embaixo e o corte sai na região do sub
  const LAYOUT2 = { gma: { label: 'No: low + high', kinds: ['woofer', 'tweeter'] }, sub: { label: 'Yes: sub + loudspeaker', kinds: ['sub', 'full'] } };
  const LAYOUT3 = { gma: { label: 'No: low + mid + high', kinds: ['woofer', 'mid', 'tweeter'] }, sub: { label: 'Yes: sub + mid-bass + high', kinds: ['sub', 'woofer', 'tweeter'] } };
  const layouts = n => n === 2 ? LAYOUT2 : n === 3 ? LAYOUT3 : null;
  function makeWays(n, layout) {
    const kinds = layouts(n) ? layouts(n)[layout || 'gma'].kinds : LAYOUT[n];
    return kinds.map((k, i) => { const w = makeWay(k, n);
      if (k === 'woofer') { if (kinds[i + 1] === 'tweeter') w.safeHi = 3000; if (kinds[i - 1] === 'sub') { w.safeLo = 60; w.name = 'Mid-bass'; } }
      if (k === 'full' && kinds[i - 1] === 'sub') w.safeLo = 60;
      return w; });
  }
  const ENV = { casa: { label: 'Home / home theater', delay: 5 }, carro: { label: 'Car audio', delay: 12 }, pa: { label: 'Stage / PA', delay: 20 }, estudio: { label: 'Studio / monitors', delay: 4 } };
  const SLOPES = { auto: 'Automatic (tests LR24, LR48, BW24, LR12)', LR24: 'Linkwitz-Riley 24 dB/oct', LR48: 'Linkwitz-Riley 48 dB/oct', LR12: 'Linkwitz-Riley 12 dB/oct', BW24: 'Butterworth 24 dB/oct', BW18: 'Butterworth 18 dB/oct', BW12: 'Butterworth 12 dB/oct' };
  const PROT = { none: 'None', BW12: 'Butterworth 12', LR24: 'Linkwitz-Riley 24', BW18: 'Butterworth 18', BW24: 'Butterworth 24' };

  const isLow = w => w.kind === 'sub' || w.kind === 'woofer' || w.kind === 'full'; // toca graves: precisa de proteção abaixo da sintonia
  const LOW = { none: 'Not provided', tune: 'Port tuning (Hz)', hpf: 'Manufacturer\'s high-pass (Hz)', sealed: 'Sealed box (no port)' };
  // passa-altas de proteção da via mais grave: o do fabricante, ou 10 % abaixo da sintonia do duto
  function lowGuard(w) {
    const L = w.low || {}; if (!(+L.fc > 0) || (L.mode !== 'tune' && L.mode !== 'hpf')) return null;
    const ok = proc() && proc().slopes && proc().slopes.length ? proc().slopes : ['BW24'];
    return { type: ['BW24', 'LR24', 'BW18', 'BW12'].find(t => ok.includes(t)) || ok[0], fc: L.mode === 'tune' ? Math.round(+L.fc * 9) / 10 : +L.fc };
  }
  // ---------------- Estado ----------------
  function makeWay(kind, nWays) {
    const k = KINDS[kind];
    return { name: NAMES[kind], kind, safeLo: k.safeLo, safeHi: kind === 'woofer' && nWays === 2 ? 3000 : kind === 'woofer' ? 1200 : k.safeHi,
      fsRes: '', diam: '', f1: k.f1, prot: kind === 'tweeter' ? { type: 'BW12', fc: 1500 } : { type: 'none', fc: '' }, out: 'lr', measId: null };
  }
  const XO_DEFAULT = () => ({ env: 'casa', nWays: 3, side: 'Left', slopes: 'auto', delayRange: 5, allowInvert: true, peqMax: 4, maxBoost: 3, ways: LAYOUT[3].map(k => makeWay(k, 3)), fixed: [], verifyId: null });
  let xo = load() || XO_DEFAULT();
  let res = null, sessionId = null, busy = false;
  // Posições do microfone: a 1 usa w.measId (como sempre foi); as outras ficam em w.extra. cur = posição aberta no passo 2.
  const MAX_POS = 5; let cur = 0;
  const nPos = () => Math.max(1, Math.min(MAX_POS, +xo.nPos || 1)), idOf = (w, p = cur) => p ? (w.extra || [])[p - 1] || null : w.measId;
  const setId = (w, id, p = cur) => { if (p) { w.extra = (w.extra || []).slice(); while (w.extra.length < p) w.extra.push(null); w.extra[p - 1] = id; } else w.measId = id; };
  const posDone = p => xo.ways.filter(w => { const m = meas(idOf(w, p)); return m && m.cx; }).length, posFull = p => posDone(p) === xo.ways.length;
  const ctlOf = p => p ? (xo.ctl || {})[p] : xo.control, flatAll = () => res.multi ? res.multi.media : res.flatness;
  function load() { try { return JSON.parse(localStorage.getItem('aeqm.xo') || 'null'); } catch (e) { return null; } }
  function save() { try { localStorage.setItem('aeqm.xo', JSON.stringify(xo)); A.draftOk('xo', true); } catch (e) { A.draftOk('xo', false); } }
  document.addEventListener('aeq-audio', () => { sessionId = 'S' + Date.now(); renderSetup(); });

  // Troca a composição (a via mais grave é ou não um sub) sem perder as medições, a proteção, a saída nem os nomes dados pelo usuário.
  function setLayout(v) {
    const de = makeWays(xo.nWays, xo.layout), antes = xo.ways;
    xo.layout = v; xo.fixed = []; res = null;
    xo.ways = makeWays(xo.nWays, v).map((w, i) => {
      const o = antes[i]; if (!o) return w;
      if (o.kind === w.kind && o.safeLo === w.safeLo && o.safeHi === w.safeHi) return o;
      const n = { ...w, name: o.name !== de[i].name ? o.name : w.name, prot: JSON.stringify(o.prot) === JSON.stringify(de[i].prot) ? w.prot : o.prot, out: o.out, diam: o.diam, measId: o.measId };
      if (o.extra) n.extra = o.extra; if (o.low) n.low = o.low;
      return n;
    });
    xo.ways.forEach((w, i) => [w.measId, ...(w.extra || [])].forEach(id => { const m = meas(id); if (m && m.xoWay === i) m.xoRange = wayRange(w, m); }));
  }

  const proc = () => A.curProc(); // perfil do processador (null = genérico)
  const nVias = () => `${xo.nWays} way${xo.nWays > 1 ? 's' : ''}`;
  const isPA2 = () => !!proc() && proc().id === 'pa2';
  function fitProc() { // ajusta o questionário ao que o processador aceita
    const P = proc(); if (!P || P.roomOnly) return;
    if (xo.nWays > P.maxWays) { xo.nWays = P.maxWays; xo.ways = makeWays(xo.nWays, xo.layout); xo.fixed = []; xo.verifyId = null; xo.nPos = 1; cur = 0; }
    xo.peqMax = Math.min(xo.peqMax, P.peqMax); xo.delayRange = Math.min(xo.delayRange, P.delayMax); xo.maxBoost = Math.min(xo.maxBoost, P.peqGain);
  }
  document.addEventListener('aeq-proc', () => { res = null; fitProc(); save(); renderSetup(); render(); A.redraw(); });

  const meas = id => A.st.meas.find(m => m.id === id) || null;
  // limites efetivos: segurança informada + Fs (agudo/médio: corte ≥ 2×Fs) + diâmetro (λ ≈ diâmetro efetivo)
  function effLimits(w) {
    let lo = +w.safeLo || 20, hi = +w.safeHi || 20000;
    if (+w.fsRes > 0 && (w.kind === 'tweeter' || w.kind === 'mid')) lo = Math.max(lo, 2 * +w.fsRes);
    if (+w.diam > 0 && w.kind !== 'tweeter' && w.kind !== 'full') hi = Math.min(hi, 343 / (0.8 * +w.diam * 0.0254));
    return [lo, hi];
  }

  // faixa em que a qualidade da via é avaliada: faixa útil ampliada (região de cruzamento) dentro do sweep
  function wayRange(w, m) { const [lo, hi] = effLimits(w), b = m.band || [20, 20000]; return [Math.max(lo / 1.5, b[0] * 1.2, 20), Math.min(hi * 1.5, b[1] / 1.1, 20000)]; }
  // ---------------- Questionário ----------------
  const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k == cur ? 'selected' : ''}>${typeof v === 'string' ? v : v.label}</option>`).join('');
  function outOptions(cur) {
    const a = A.audio, n = a ? a.nOut : 2;
    return `<option value="lr" ${cur === 'lr' ? 'selected' : ''}>L+R (the DSP splits the ways)</option>` + Array.from({ length: n }, (_, i) => `<option value="${i}" ${String(cur) === String(i) ? 'selected' : ''}>Output ${i + 1}</option>`).join('');
  }
  function renderSetup() { keepFocus(drawSetup); }
  function drawSetup() {
    const P = $('xoSetup');
    let h = `
      <label class="f">Environment</label><select data-k="env">${opt(ENV, xo.env)}</select>
      <label class="f">Number of ways</label><select data-k="nWays">${[1, 2, 3, 4].filter(n => !proc() || proc().roomOnly || n <= proc().maxWays).map(n => `<option value="${n}" ${n === xo.nWays ? 'selected' : ''}>${n}${n === 1 ? ' (full range)' : ''}</option>`).join('')}</select>
      ${layouts(xo.nWays) ? `<label class="f">Is the lowest way a subwoofer?</label><select data-k="layout">${opt(layouts(xo.nWays), xo.ways[0].kind === 'sub' ? 'sub' : 'gma')}</select>` : ''}
      <label class="f">Side / channel</label><input data-k="side" value="${xo.side}">
      <label class="f adv">Target for the sum of the ways</label><select class="adv" data-k="xoTarget" title="The goal of this mode is to integrate the ways. The room's tonal curve is left to the room EQ."><option value="flat" ${xo.xoTarget !== 'room' ? 'selected' : ''}>Flat (recommended for aligning ways)</option><option value="room" ${xo.xoTarget === 'room' ? 'selected' : ''}>Use the target curve from the Room tab</option></select>
      <label class="f adv">Filter slopes</label><select class="adv" data-k="slopes">${opt(SLOPES, xo.slopes)}</select>
      <label class="f adv">Delay search (± ms)</label><input class="adv" data-k="delayRange" type="number" step="1" value="${xo.delayRange}">
      <label class="f adv">EQ filters per way</label><input class="adv" data-k="peqMax" type="number" min="0" max="10" value="${xo.peqMax}">
      <label class="f adv">Max. EQ boost (dB)</label><input class="adv" data-k="maxBoost" type="number" step="0.5" value="${xo.maxBoost}">
      <label class="chk adv" title="Low-pass and high-pass with their own frequency (up to ±1/3 oct) and slope. Only used if the final predicted sum is better than with equal crossover points."><input type="checkbox" data-k="asym" ${xo.asym !== false ? 'checked' : ''}>Allow different crossover points for each way</label>
      <label class="chk adv"><input type="checkbox" data-k="allowInvert" ${xo.allowInvert ? 'checked' : ''}>Allow polarity inversion</label>`;
    xo.ways.forEach((w, i) => {
      const [lo, hi] = effLimits(w);
      h += `<div class="waycard full" data-w="${i}" style="border-left:3px solid ${A.ink(WAY_COLORS[i])}">
        <div class="row"><b>Way ${i + 1}</b><input data-f="name" value="${w.name}" style="flex:1"></div>
        <div class="g2">
          <label class="f">Type</label><select data-f="kind">${opt(KINDS, w.kind)}</select>
          <label class="f">Safe range (Hz)</label><div class="row"><input data-f="safeLo" type="number" value="${w.safeLo}"><input data-f="safeHi" type="number" value="${w.safeHi}"></div>
          <label class="f">Driver Fs (Hz, opt.)</label><input data-f="fsRes" type="number" value="${w.fsRes}" placeholder="e.g. 850">
          <label class="f adv">Diameter (in, opt.)</label><input class="adv" data-f="diam" type="number" step="0.5" value="${w.diam}" placeholder="e.g. 6.5">
          <label class="f adv">Sweep starts at (Hz)</label><input class="adv" data-f="f1" type="number" value="${w.f1}">
          <label class="f">DSP protection while measuring</label><div class="row"><select data-f="prot.type">${opt(PROT, w.prot.type)}</select><input data-f="prot.fc" type="number" value="${w.prot.fc}" placeholder="Hz"></div>
          ${i === 0 && isLow(w) ? `<label class="f" title="Below the port tuning the cone is unloaded and may be damaged">Low-frequency protection</label><div class="row"><select data-f="low.mode" aria-label="Low-frequency protection: type">${opt(LOW, (w.low && w.low.mode) || 'none')}</select>${w.low && (w.low.mode === 'tune' || w.low.mode === 'hpf') ? `<input data-f="low.fc" type="number" min="10" max="200" value="${w.low.fc || ''}" placeholder="Hz" aria-label="Low-frequency protection: frequency">` : ''}</div>` : ''}
          <label class="f adv">Audio output</label><select class="adv" data-f="out">${outOptions(w.out)}</select>
        </div>
        <div class="hint">Range used in the calculation: ${A.fmtHz(lo)}–${A.fmtHz(hi)} Hz${+w.fsRes > 0 && (w.kind === 'tweeter' || w.kind === 'mid') ? ' (≥ 2×Fs)' : ''}${+w.diam > 0 && w.kind !== 'tweeter' && w.kind !== 'full' ? ' (cone directivity limit)' : ''}${i === 0 && lowGuard(w) ? ` · protection high-pass: ${A.fmtHz(lowGuard(w).fc)} Hz` : ''}</div>
      </div>`;
    });
    P.innerHTML = h;
    P.querySelectorAll('[data-k]').forEach(e => e.onchange = () => {
      const k = e.dataset.k, v = e.type === 'checkbox' ? e.checked : e.type === 'number' ? +e.value : e.value;
      if (k === 'nWays') { xo.nWays = +v; xo.ways = makeWays(xo.nWays, xo.layout); xo.fixed = []; xo.verifyId = null; xo.nPos = 1; cur = 0; res = null; }
      else if (k === 'layout') setLayout(v);
      else if (k === 'env') { xo.env = v; xo.delayRange = ENV[v].delay; }
      else xo[k] = v;
      if (k === 'xoTarget' || k === 'asym') res = null;
      fitProc(); save(); depois(() => { renderSetup(); render(); A.redraw(); });
    });
    P.querySelectorAll('.waycard').forEach(card => {
      const w = xo.ways[+card.dataset.w];
      card.querySelectorAll('[data-f]').forEach(e => e.onchange = () => {
        const f = e.dataset.f, v = e.type === 'number' ? (e.value === '' ? '' : +e.value) : e.value;
        if (f === 'kind' && card.dataset.w === '0' && layouts(xo.nWays) && (v === 'sub') !== (w.kind === 'sub') && (v === 'sub' || v === 'woofer')) setLayout(v === 'sub' ? 'sub' : 'gma'); // a via de cima muda junto
        else if (f === 'kind') { const nw = makeWay(v, xo.nWays); Object.assign(w, { kind: v, safeLo: nw.safeLo, safeHi: nw.safeHi, f1: nw.f1, prot: nw.prot, name: w.name || nw.name }); }
        else if (f.startsWith('low.')) { w.low = { ...(w.low || {}), [f.slice(4)]: v }; res = null; }
        else if (f.startsWith('prot.')) w.prot[f.slice(5)] = v; else w[f] = v;
        save(); depois(() => { renderSetup(); render(); A.redraw(); });
      });
    });
  }

  // ---------------- Medição por via ----------------
  // ---------------- Chegada de cada via (pela primeira chegada do impulso) ----------------
  const fmtMs = v => v.toFixed(2);
  const bandName = k => { const P = proc(); return P && P.bandNames && P.bandNames[xo.ways.length] ? P.bandNames[xo.ways.length][k] : null; };
  function arrivals(p = cur) {
    const L = xo.ways.map((w, i) => { const m = meas(idOf(w, p)); return m && m.delayMs !== undefined && m.cx ? { i, name: w.name, t: m.delayMs + (m.source === 'file-cx' ? +m.dComp || 0 : 0), session: m.session, ir: m.ir, m } : null; }).filter(Boolean);
    if (L.length < 2) return null;
    const last = Math.max(...L.map(x => x.t)), first = Math.min(...L.map(x => x.t));
    L.forEach(x => { x.rel = x.t - first; x.align = last - x.t; });
    return { list: L, spread: last - first, sameSession: new Set(L.map(x => x.session)).size === 1, lastName: L.find(x => x.t === last).name };
  }
  function arrivalHtml() { // informativo: diferença entre os PICOS do impulso. Não é recomendação de delay.
    const ar = arrivals(); if (!ar) return '';
    let h = `<div class="fd ${ar.sameSession ? 'info' : 'err'} full"><b>ℹ Impulse peaks of the ways (informative, not the delay to apply)</b><small>`;
    if (!ar.sameSession) h += '<b>The ways come from different audio sessions (or mix an imported file with a measurement made here): neither the timings nor the delay calculation are valid.</b> Measure all of them again, in sequence, without turning the audio off, or import all of them from the same program with the same time reference.<br>';
    const sorted = [...ar.list].sort((a, b) => a.t - b.t);
    h += sorted.map(x => `<span style="color:${A.ink(WAY_COLORS[x.i])}">■</span> <b>${x.name}</b>: peak at ${fmtMs(x.t)} ms${x.rel < 0.005 ? ' (the first)' : ` (+${fmtMs(x.rel)} ms)`}`).join('<br>');
    h += `<br><b>Do not use this difference as the delay.</b> Ways covering different ranges have their peaks at different times even when they are aligned: the filters (of the processor and of the driver itself) delay low frequencies more. The delay of each way comes from <b>Calculate</b>, which compares the phase of the ways over the whole range where they overlap.</small></div>`;
    return h;
  }


  function renderMeasure() {
    const P = $('xoMeasure');
    const withCx = A.st.meas.filter(m => m.cx);
    if (cur >= nPos()) cur = 0;
    let h = `<div class="full posbar"><b>Microphone positions</b><div class="seg" role="group" aria-label="Microphone position">${Array.from({ length: nPos() }, (_, p) => `<button data-pos="${p}" class="${p === cur ? 'on' : ''}" aria-pressed="${p === cur}" title="Position ${p + 1}: ${posDone(p)} of ${xo.ways.length} ways measured">${p + 1}${posFull(p) ? ' ✓' : ''}</button>`).join('')}${nPos() < MAX_POS ? '<button data-posadd title="Add a position" aria-label="Add a position">+</button>' : ''}</div></div>
      <div class="hint full">${nPos() === 1 ? 'With 3 or more positions, the adjustment serves the listening area and not just one point. Measure ' + (xo.ways.length > 1 ? 'all the ways' : 'the loudspeaker') + ' here and click <b>+</b> for the next one.' : `Measure <b>all the ways</b> with the microphone fixed at position ${cur + 1} and only then move to another. Position 1 is the reference for the charts and for Verify.`}${cur ? ` <button data-posdel class="linkbtn">Remove position ${cur + 1}</button>` : ''}</div>
      <div class="hint full"><b>Before measuring:</b> ${xo.ways.length > 1 ? `microphone fixed at the listening position (do not move it between ways) · same volume and amplifier gains for all ways ·
      DSP without crossover/EQ/delay (only the protection entered) · <b>protect the tweeter</b> with the indicated high-pass before playing the sweep · play <b>only the way being measured</b> (mute the others).` : 'microphone fixed at the listening position · DSP without EQ (only the protection entered) · play <b>only this loudspeaker</b> (mute the others).'}</div>`;
    xo.ways.forEach((w, i) => {
      const m = meas(idOf(w)), q = m ? A.quality(m) : null;
      h += `<div class="item full wayrow" style="border-left:3px solid ${A.ink(WAY_COLORS[i])}">
        <span><b>${w.name}</b> ${m ? (m.source === 'file-cx' ? `· ${m.name} · <i title="Without the raw sweep data, noise, distortion and coherence cannot be measured">imported (quality cannot be verified)</i>` : `· <b title="Measurement quality index" style="color:${q.score >= 75 ? 'var(--ok)' : q.score >= 50 ? 'var(--warn)' : 'var(--bad)'}">${q.score}/100</b>`) : '· <i>not measured</i>'}</span>
        <button data-lv="${i}" aria-label="Check levels: ${w.name}" title="Check the levels of this way (silence + short sweep)">${A.ic('levels')}</button><button data-imp="${i}" aria-label="Import response: ${w.name}" title="Import the response of this way from another program (REW, Open Sound Meter, .frd): text file with frequency, magnitude and PHASE">${A.ic('open')}</button><button data-m="${i}">Measure</button>
        <select data-u="${i}" title="use an existing measurement (made with a sweep in this app)"><option value="">use…</option>${withCx.map(mm => `<option value="${mm.id}" ${mm.id === idOf(w) ? 'selected' : ''}>${mm.name}</option>`).join('')}</select>
      </div>`;
    });
    xo.ways.forEach(w => { const m = meas(idOf(w)); if (m && m.importWarn && m.importWarn.length) h += `<div class="fd warn full"><b>⚠ ${w.name}: imported file</b><small>${m.importWarn.join('<br>')}</small></div>`; });
    const impW = xo.ways.map((w, i) => ({ w, i, m: meas(idOf(w)) })).filter(x => x.m && x.m.source === 'file-cx');
    if (impW.length && xo.ways.length > 1) {
      h += `<div class="fd ${xo.importOk ? 'info' : 'warn'} full"><b>${xo.importOk ? '✓' : '⚠'} Imported ways: time reference and scale</b><small>
        For each file, enter the <b>delay compensation</b> the analyzer had applied to the measurement (REW: 0 if you used a loopback or acoustic reference without adjustment; OSM/Smaart: the value of the measurement's delay field) and a <b>level adjustment</b> if any file was exported with a different offset.<br>
        ${impW.map(x => `<span style="color:${A.ink(WAY_COLORS[x.i])}">■</span> <b>${x.w.name}</b>: compensation <input data-dc="${x.m.id}" type="number" step="0.01" value="${+x.m.dComp || 0}" style="width:70px"> ms · level <input data-lo="${x.m.id}" type="number" step="0.1" value="${+x.m.lvlOff || 0}" style="width:60px"> dB · resulting arrival ${fmtMs(x.m.delayMs + (+x.m.dComp || 0))} ms`).join('<br>')}<br>
        <label class="row"><input type="checkbox" id="xoImpOk" ${xo.importOk ? 'checked' : ''}> I confirm: all files were measured with the microphone in the same place, the <b>same time reference</b> and the <b>same level scale</b> (without normalizing each one).</label>
        Without this confirmation the app does not calculate delay or polarity.</small></div>`;
    }
    if (impW.length && xo.ways.length > 1) h += `<div class="hint full"><b>How to export:</b> the delays are only valid if <b>all the ways</b> were measured with the microphone in the same place and with the <b>same time reference</b>. REW: use a loopback or acoustic timing reference and export each measurement with <i>File → Export → Measurement as text</i>, without smoothing. Open Sound Meter: keep the same delay value for all ways and export each measurement as CSV. Do not mix imported ways with ways measured here.</div>`;
    const tBad = xo.ways.length > 1 ? xo.ways.map(w => timeText(w.name, meas(idOf(w)))).filter(Boolean) : [], filt = xo.ways.map((_, i) => filteredText(i)).filter(Boolean);
    if (tBad.length) h += `<div class="fd err full"><b>✖ Invalid timing: measure again before calculating</b><small>${tBad.join('<br>')}</small></div>`;
    if (filt.length) h += `<div class="fd warn full"><b>⚠ Way already filtered?</b><small>${filt.join('<br>')}</small></div>`;
    h += levelHtml();
    h += controlHtml();
    h += arrivalHtml();
    h += `<button id="xoDemo" class="full">Simulate a ${nVias()} system (demo)</button>`;
    P.innerHTML = h;
    P.querySelectorAll('[data-pos]').forEach(b => b.onclick = () => { cur = +b.dataset.pos; lvl = null; render(); A.redraw(); });
    const add = P.querySelector('[data-posadd]'), del = P.querySelector('[data-posdel]');
    if (add) add.onclick = () => { if (!posFull(nPos() - 1)) { A.toast(`First measure all the ways at position ${nPos()}.`); cur = nPos() - 1; render(); return; } xo.nPos = nPos() + 1; cur = xo.nPos - 1; save(); render(); A.redraw(); };
    if (del) del.onclick = () => { if (!confirm(`Remove position ${cur + 1} from the calculation?

The measurements stay in the list (Support).`)) return;
      xo.ways.forEach(w => { if (w.extra) w.extra.splice(cur - 1, 1); }); const c = {}; Object.entries(xo.ctl || {}).forEach(([p, v]) => { if (+p < cur) c[p] = v; else if (+p > cur) c[p - 1] = v; }); xo.ctl = c; xo.nPos = nPos() - 1; cur = 0; res = null; save(); render(); A.redraw(); };
    P.querySelectorAll('[data-m]').forEach(b => b.onclick = () => measureWay(+b.dataset.m));
    P.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => levelWay(+b.dataset.lv));
    P.querySelectorAll('[data-imp]').forEach(b => b.onclick = () => importWay(+b.dataset.imp));
    P.querySelectorAll('[data-dc],[data-lo]').forEach(inp => inp.onchange = () => { const m = meas(+(inp.dataset.dc || inp.dataset.lo)); if (!m) return;
      if (inp.dataset.dc) m.dComp = +inp.value || 0; else m.lvlOff = +inp.value || 0; res = null; A.save(); save(); depois(() => { render(); A.redraw(); }); });
    const ok = $('xoImpOk'); if (ok) ok.onchange = () => { xo.importOk = ok.checked; res = null; save(); render(); };
    if (lvl) { const d = document.createElement('div'); d.className = 'full'; P.appendChild(d); A.renderLevels(d, lvl.r); d.insertAdjacentHTML('afterbegin', `<div class="hint">Level check — way ${xo.ways[lvl.i] ? xo.ways[lvl.i].name : ''}</div>`); }
    P.querySelectorAll('[data-u]').forEach(s => s.onchange = () => { if (s.value) { const w = xo.ways[+s.dataset.u], m = meas(+s.value); setId(w, +s.value); if (m) m.xoRange = wayRange(w, m); res = null; save(); render(); A.redraw(); } });
    $('xoDemo').onclick = demo;
    const lr = $('xoLvRef'); if (lr) lr.onchange = () => { xo.lvRef = lr.value; save(); depois(renderMeasure); };
    const cb = $('xoCtl'); if (cb) cb.onclick = controlSweep;
  }
  let lvl = null;
  // ---------------- Importar a resposta de uma via (REW / OSM / .frd, com fase) ----------------
  function importWay(i) {
    const w = xo.ways[i], inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.txt,.csv,.frd,.dat,text/plain';
    inp.onchange = async () => {
      const file = inp.files[0]; if (!file) return;
      try {
        const r = D.importCx(D.parseCxTable(await file.text()), G);
        const hasProt = w.prot.type !== 'none' && +w.prot.fc > 0;
        const resp = hasProt ? await A.ask(`Way "${w.name}": was the protection filter on?`, `In step 1, this way has ${PROT[w.prot.type]} at ${w.prot.fc} Hz. If the file was measured with that filter in the processor, the app removes its effect from the response.`, [['com', 'Measured with the filter', ''], ['sem', 'Measured without the filter', '']]) : 'sem';
        if (!resp) return; // desistiu: não importa nada
        const prot = resp === 'com' ? { ...w.prot } : { type: 'none', fc: 0 };
        const m = { name: `${w.name}${cur ? ` · P${cur + 1}` : ''} · ${file.name.replace(/\.[^.]+$/, '')}`, db: r.db, source: 'file-cx', fs: 48000, delayMs: r.delayMs, session: 'arquivo',
          cx: { re: r.re, im: r.im, pk: r.delayMs / 1000 * 48000 }, band: r.band, importWarn: r.warn, xoWay: i, prot, dComp: 0, lvlOff: 0 };
        xo.importOk = false; // cada arquivo novo exige confirmar de novo referência de tempo e escala
        m.xoRange = wayRange(w, m); A.addMeasurement(m); setId(w, m.id); res = null; save(); render(); A.redraw();
        A.toast(r.warn.length ? '⚠ Imported with warnings: see below the way.' : `Imported: ${A.fmtHz(r.band[0])}–${A.fmtHz(r.band[1])} Hz, with phase.`);
      } catch (e) { A.toast('Could not import: ' + e.message, { err: true }); }
    };
    inp.click();
  }
  async function levelWay(i) {
    const w = xo.ways[i];
    if (!A.audio) { A.toast('Turn the audio on in step 1 (Equipment) first.'); return; }
    if (busy) return;
    const prot = w.prot.type !== 'none' && +w.prot.fc > 0 ? `${PROT[w.prot.type]} at ${w.prot.fc} Hz` : 'none';
    if (!confirm(`Check the levels of way "${w.name}"

Plays a 1.5 s sweep from ${w.f1} Hz to ${A.fmtHz(KINDS[w.kind].f2)} Hz.
• Only this way unmuted.
• DSP protection: ${prot}.

Continue?`)) return;
    if (w.kind === 'tweeter' && prot === 'none' && w.f1 < 1500 && !confirm('WARNING: tweeter without a protection filter. Continue anyway?')) return;
    busy = true;
    try { lvl = { i, r: await A.checkLevels({ f1: +w.f1 || 15, f2: KINDS[w.kind].f2, out: w.out, label: w.name }) }; }
    catch (e) { A.toast('Check levels: ' + e.message, { err: true }); }
    busy = false; renderMeasure();
  }
  // A14: sweep de controle — mede de novo a primeira via medida no app, depois de todas as outras, e compara o tempo de chegada.
  // Se a latência da placa mudou no meio da série (falha de buffer, troca de dispositivo), os delays calculados não valem.
  const CTL_TOL_MS = 0.05;
  // vias medidas por sweep NESTE app (a demonstração simulada não tem placa de áudio para conferir)
  const appWays = (p = cur) => xo.ways.map((w, i) => ({ w, i, m: meas(idOf(w, p)) })).filter(x => x.m && x.m.source !== 'file-cx' && x.m.cx && !/^demo/i.test(String(x.m.session || '')));
  const controlState = (p = cur) => {
    const list = appWays(p); if (list.length < 2) return { needed: false };
    const c = ctlOf(p), ids = list.map(x => x.m.id).join(',');
    if (!c || c.ids !== ids) return { needed: true, done: false };
    return { needed: true, done: true, ok: Math.abs(c.dtMs) <= CTL_TOL_MS, c };
  };
  function controlHtml() {
    const s = controlState(); if (!s.needed) return '';
    if (!s.done) return `<div class="fd warn full"><b>⏱ Control sweep (recommended before calculating)</b><small>Measures the first way again, without touching anything, and checks that the interface latency stayed the same throughout the series. A buffer glitch can shift the timing without warning, and then the delays between ways are wrong.</small><button id="xoCtl" class="full">⏱ Measure control sweep</button></div>`;
    return `<div class="fd ${s.ok ? 'info' : 'warn'} full"><b>${s.ok ? '✓ Timing check: stable latency' : '✖ Timing check: the latency CHANGED'}</b><small>${s.c.name}: arrival ${s.c.dtMs >= 0 ? '+' : ''}${s.c.dtMs.toFixed(3)} ms relative to the first measurement (tolerance ±0.05 ms ≈ 1.7 cm).
      ${s.ok ? '' : ' The delays between ways are not reliable: measure all the ways again, in sequence, without turning the audio off. If it happens again, increase the interface buffer or use a cable reference (loopback).'}</small><button id="xoCtl" class="full">⏱ Repeat control sweep</button></div>`;
  }
  async function controlSweep() {
    const list = appWays(); if (list.length < 2) return;
    const at = cur, first = list.slice().sort((p, q) => p.m.id - q.m.id)[0], w = first.w, m0 = first.m;
    if (!A.audio) { A.toast('Turn the audio on in step 1 (Equipment) first.'); return; }
    if (m0.session !== sessionId) { A.toast('The ways are from another audio session: measure all of them again before the control sweep.'); return; }
    const p0 = m0.prot || w.prot, prot = p0.type !== 'none' && +p0.fc > 0 ? `${PROT[p0.type]} at ${p0.fc} Hz` : 'none';
    if (!confirm(`Control sweep — way "${w.name}"

• Leave everything as it was when this way was measured: microphone, volume, gains and protection (${prot}).
• Play ONLY this way.

Measure now?`)) return;
    if (busy) return; busy = true;
    try {
      const rec = await A.recordSweeps({ f1: +w.f1 || 15, f2: KINDS[w.kind].f2, out: w.out, label: 'control ' + w.name });
      const m1 = A.processSweep({ ...rec, name: 'controle' });
      if (D.timeFault(m0) || D.timeFault(m1)) throw new Error(timeText(w.name, D.timeFault(m0) ? m0 : m1));
      const band = m0.band || [+w.f1 || 20, KINDS[w.kind].f2], lo = Math.max(band[0] * 2, effLimits(w)[0]), hi = Math.min(band[1] / 2, effLimits(w)[1]);
      const dt = D.timeShift({ ...m0.cx, fs: m0.fs }, { ...m1.cx, fs: m1.fs }, lo, hi, G);
      const ctl = { ids: list.map(x => x.m.id).join(','), dtMs: dt, name: w.name, t: Date.now() }; if (at) (xo.ctl ||= {})[at] = ctl; else xo.control = ctl; res = null; save();
      A.setStatus(`Control sweep: ${dt >= 0 ? '+' : ''}${dt.toFixed(3)} ms ${Math.abs(dt) <= CTL_TOL_MS ? '(stable)' : '(CHANGED)'}`);
    } catch (e) { A.toast('Error: ' + e.message, { err: true }); console.error(e); } finally { busy = false; }
    render(); A.redraw();
  }
  async function measureWay(i) {
    const w = xo.ways[i], a = A.audio;
    if (!a) { A.toast('Turn the audio on in step 1 (Equipment) first.'); return; }
    if (busy) return;
    const prot = w.prot.type !== 'none' && +w.prot.fc > 0 ? `${PROT[w.prot.type]} at ${w.prot.fc} Hz` : 'none';
    const at = cur, others = xo.ways.filter((_, k) => k !== i).map(x => x.name).join(', ');
    if (!confirm(`Measure way "${w.name}"

• Play ONLY this way (mute/turn off: ${others}).
• Protection filter active in the DSP: ${prot}.
• Sweep from ${w.f1} Hz to ${A.fmtHz(KINDS[w.kind].f2)} Hz.
• Microphone at position ${cur + 1}, not to be moved until all the ways are measured.

Continue?`)) return;
    if (w.kind === 'tweeter' && prot === 'none' && w.f1 < 1500 && !confirm('WARNING: a tweeter without a protection filter and a sweep starting below 1.5 kHz may damage the tweeter. Measure anyway?')) return;
    busy = true; let nova = null;
    try {
      const rec = await A.recordSweeps({ f1: +w.f1 || 15, f2: KINDS[w.kind].f2, out: w.out, label: w.name });
      const m = A.processSweep({ ...rec, name: `Way ${w.name}${at ? ` · P${at + 1}` : ''}` });
      m.session = sessionId; m.xoWay = i; m.xoRange = wayRange(w, m); m.prot = { ...w.prot }; // filtro ativo durante ESTA medição
      A.addMeasurement(m); setId(w, m.id, at); res = null; save();
      const q = A.quality(m);
      A.setStatus(`Way ${w.name} measured · quality index ${q.score}/100` + (q.score < 50 ? ' — repeat the measurement before calculating' : '')); nova = m;
    } catch (e) { A.toast('Error: ' + e.message, { err: true }); console.error(e); }
    busy = false; render(); A.redraw(); if (nova) A.nameNew(nova, { fixa: true });
  }

  // ---------------- Cálculo ----------------
  // Medição com tempo inválido: delay, polaridade, corte e nível sairiam errados. Devolve o motivo ou ''.
  function timeText(name, m) {
    const t = D.timeFault(m); if (!t) return '';
    return t === 'out' ? `${name}: the app could not find when the sound arrived (the peak fell at an impossible time). Raise the level of this way and measure again.`
      : `${name}: the repetitions arrived at different times (${m.q.jitterMs.toFixed(1)} ms). One of them failed: raise the level of this way, close other audio programs and measure again.`;
  }
  // A via medida já vem com o crossover do processador? Só examina as pontas que cruzam com outra via. Devolve o aviso ou ''.
  function filteredText(i, p = cur) {
    const w = xo.ways[i], m = meas(idOf(w, p)); if (xo.ways.length < 2 || !m || !m.db || D.timeFault(m)) return '';
    const pr = m.prot || w.prot, db = Float64Array.from(A.measDb(m)), band = (m.band || [20, 20000]).slice();
    if (pr.type !== 'none' && +pr.fc > 0) { const c = D.deembed({ re: new Float64Array(G.length).fill(1), im: new Float64Array(G.length) }, pr.type, +pr.fc, m.fs, G); for (let k = 0; k < db.length; k++) { const g = 20 * Math.log10(Math.hypot(c.re[k], c.im[k])); db[k] += g; if (g > 29) band[0] = Math.max(band[0], G[k]); } } // o desconto para em 30 dB: abaixo dali não dá para examinar
    const f = D.preFiltered(db, band, { hp: i > 0, lp: i < xo.ways.length - 1 }, G); if (!f.length) return '';
    return `${w.name} seems to be already filtered: ${f.map(x => `${x.side === 'lp' ? 'low-pass' : 'high-pass'} near ${A.fmtHz(x.fc)} Hz (${x.slope.toFixed(0)} dB/octave)`).join(' and ')}. If the processor crossover was on, turn it off and measure again: the calculated filter would add to the existing one.`;
  }
  const xoShape = () => xo.xoTarget === 'room' ? D.targetShape(A.targetOpts(), G) : new Float64Array(G.length);
  function buildWays(p = 0) {
    const out = [], problems = [];
    xo.ways.forEach((w, i) => {
      const m = meas(idOf(w, p));
      if (!m || !m.cx) { problems.push(`Way ${w.name}: no measurement with phase (measure with a sweep in the app or import a file with phase).`); return; }
      let cx = { re: Float64Array.from(m.cx.re), im: Float64Array.from(m.cx.im) };
      const corr = A.measDb(m); // aplica a calibração do microfone na magnitude
      for (let k = 0; k < G.length; k++) { const g = Math.pow(10, (corr[k] - m.db[k]) / 20); cx.re[k] *= g; cx.im[k] *= g; }
      let pk = m.cx.pk;
      if (m.source === 'file-cx') { // arquivo: soma a compensação de delay que o analisador aplicou e o ajuste de nível informado
        pk += (+m.dComp || 0) / 1000 * m.fs; const g = Math.pow(10, (+m.lvlOff || 0) / 20); for (let k = 0; k < G.length; k++) { cx.re[k] *= g; cx.im[k] *= g; } }
      const pr = m.prot || w.prot; // o filtro que estava ligado quando a medição foi feita
      if (pr.type !== 'none' && +pr.fc > 0) cx = D.deembed(cx, pr.type, +pr.fc, m.fs, G);
      const [lo, hi] = effLimits(w), qa = A.quality(m);
      if (m.source !== 'file-cx' && qa.score < 50) problems.push(`Way ${w.name}: measurement with a quality index of ${qa.score}/100.`);
      out.push({ m, name: w.name, kind: w.kind, re: cx.re, im: cx.im, pk, fs: m.fs, imported: m.source === 'file-cx', safeLo: lo, safeHi: hi, q: m.q ? { thdR: m.q.thdR, snr: m.q.snr } : null, refl: m.q && m.q.reflections ? m.q.reflections : null, weight: qa.weight, session: m.session, band: m.band, protect: i === 0 ? lowGuard(w) : null });
    });
    const sessions = new Set(out.map(w => w.session));
    if (out.length === xo.ways.length && sessions.size > 1) problems.push('The ways were measured in different audio sessions (the audio was turned off/on or the device changed). The latency may have changed: the calculated delays may be wrong. Measure all the ways again in sequence.');
    const fss = new Set(out.map(w => w.fs)); if (fss.size > 1) problems.push('The ways were measured with different sample rates.');
    // sem referência de tempo comum comprovada, o delay e a polaridade não podem ser calculados: recusa
    const refuse = [];
    out.forEach(w => { const t = timeText(w.name, w.m); if (t) (out.length > 1 ? refuse : problems).push(t); delete w.m; });
    xo.ways.forEach((w, i) => { const t = filteredText(i, p); if (t) problems.push(t); });
    if (out.length === xo.ways.length && sessions.size > 1) refuse.push(out.some(w => w.imported) && out.some(w => !w.imported)
      ? 'There are imported ways and ways measured here: they do not share the same time reference. Use only one of the sources.'
      : 'The ways were measured in different audio sessions: the interface latency may have changed between them. Measure all of them again, in sequence, without turning the audio off.');
    const ctl = controlState(p);
    if (ctl.needed && ctl.done && !ctl.ok) refuse.push(`The control sweep showed that the interface latency changed by ${ctl.c.dtMs.toFixed(3)} ms during the series. Measure all the ways again, in sequence.`);
    else if (ctl.needed && !ctl.done) problems.push('No control sweep: it was not checked whether the interface latency stayed stable while the ways were measured (control sweep button, in step 2).');
    if (out.length > 1 && out.some(w => w.imported) && !xo.importOk) refuse.push('Imported ways: confirm (box below the ways) that all files use the same time reference and the same level scale, and enter the delay compensation used in the analyzer.');
    const tag = t => p ? `Position ${p + 1}: ${t}` : t;
    return { ways: out, problems: problems.filter(t => !/different audio sessions/.test(t)).map(tag), refuse: refuse.map(tag) };
  }
  async function calculate() {
    if (proc() && proc().roomOnly) { A.toast(`The ${proc().name} has no crossover. Choose another processor in "Processor" or use Room / EQ mode.`); return; }
    // nunca respondeu se a via grave é um sub: pergunta uma vez, porque muda onde o corte pode ficar
    if (layouts(xo.nWays) && !xo.layout && posFull(0) && xo.ways[0].kind === 'woofer' && !xo.ways.some(w => /^demo/i.test((meas(w.measId) || {}).session || ''))) {
      const r = await A.ask('Is the lowest way a subwoofer?', `If it is, the crossover must be between 60 and 120 Hz, and the way above plays from 60 Hz up. If it is an ordinary woofer, the crossover can be higher. The measurements are kept.`, [['sub', 'It is a subwoofer', ''], ['gma', 'It is an ordinary woofer', '']]);
      if (!r) return;
      if (r === 'sub') setLayout('sub'); else xo.layout = 'gma'; save(); renderSetup(); render(); A.redraw();
    }
    const { ways, problems, refuse } = buildWays(0);
    if (ways.length < xo.ways.length) { A.toast(problems[0]); return; }
    const full = [0], left = [], soft = [], sets = [ways];
    for (let p = 1; p < nPos(); p++) { if (!posFull(p)) { left.push(p + 1); continue; } const b = buildWays(p); full.push(p); sets.push(b.ways); problems.push(...b.problems); refuse.push(...b.refuse); }
    if (new Set(sets.flat().map(w => w.fs)).size > 1 && !problems.some(p => /sample rates/.test(p))) problems.push('The positions were measured with different sample rates.');
    if (left.length) soft.push(`Position ${left.join(' and ')} left out of the calculation. Ways are missing: measure all of them at that position and calculate again, or remove the position in step 2.`);
    if (full.length === 1) soft.push('Calculated from a single position. The adjustment is valid for that point and may be worse elsewhere. For a listening area, measure all the ways at 2 more positions (+ button in step 2) and calculate again.');
    if (refuse.length) { alert('Delay and polarity cannot be calculated without reliable timing for all the ways:\n\n' + refuse.map(p => '• ' + p).join('\n')); return; }
    const blocking = problems.filter(p => /sample rates/.test(p));
    if (problems.length && !confirm('Warning:\n\n' + problems.map(p => '• ' + p).join('\n') + '\n\nCalculate anyway?')) return;
    A.setStatus(xo.nWays > 1 ? 'Calculating crossover points, gains, delays and polarity…' : 'Calculating the loudspeaker EQ…'); $('xoCalcBtn').disabled = true; await A.sleep(30);
    const t0 = performance.now();
    try {
      res = await D.designMulti(sets, {
        target: xoShape(), slopes: (xo.slopes === 'auto' ? ['LR24', 'LR48', 'BW24', 'LR12'] : [xo.slopes]).filter(t => !proc() || proc().slopes.includes(t)),
        delayRange: xo.delayRange, asym: xo.asym !== false, allowInvert: xo.allowInvert, peqMax: xo.peqMax, maxBoost: xo.maxBoost, eqFs: proc() ? proc().fs : ways[0].fs, fixed: xo.fixed, limits: proc(), qDef: A.val('qDef') === 'sym' ? 'sym' : undefined,
      }, G, async (i, n) => { if (n > 1) { A.setStatus(i < n ? `Calculating ${i + 1} of ${n}…` : 'Comparing the settings at all positions…'); await A.sleep(20); } });
      if (res.multi) res.multi.ids = full.map(p => p + 1);
      const P = proc(); if (P) res.ways.forEach(w => { if (w.delayMs > P.delayMax + 1e-6) problems.push(`Way ${w.name}: a delay of ${w.delayMs.toFixed(2)} ms exceeds the ${P.delayMax} ms limit of the ${P.name}. Move the loudspeakers physically closer and measure again.`); });
      res.ways.forEach((w, k) => { const kind = xo.ways[k].kind; if ((kind === 'tweeter' || kind === 'mid') && w.hp && genericSafe(k)) { w.provisional = true; problems.push(provisionalText(k)); } });
      res.eqFs = proc() ? proc().fs : ways[0].fs; res.cutWarn = D.cutWarnings(res, ways); problems.unshift(...res.cutWarn.map(c => c.text)); // o mais grave primeiro
      const w0 = xo.ways[0], lowMode = (w0.low && w0.low.mode) || 'none';
      if (isLow(w0) && !res.guard && lowMode !== 'sealed') problems.push(`${w0.name} has no protection high-pass. In a ported box, below the tuning the cone moves too much and may be damaged at high volume. Under "Low-frequency protection" (step 1), enter the port tuning or the manufacturer's high-pass and calculate again, or program the manufacturer's one in the processor.`);
      res.why = D.explainXover(res, { allowInvert: xo.allowInvert, low: lowMode }, G);
      { // reflexão de uma posição só se cancela na média: avisa quando aparece na maioria
        const cnt = new Map(); sets.forEach(ws => reflectionWarnings(ws).forEach(r => { const k = r.k + '|' + r.fc, c = cnt.get(k) || { ...r, n: 0 }; c.n++; cnt.set(k, c); }));
        res.reflWarn = [...cnt.values()].filter(r => r.n > sets.length / 2).map(r => sets.length > 1 ? { ...r, text: `${r.text} It appears at ${r.n} of ${sets.length} positions.` } : r); }
      problems.push(...res.reflWarn.map(r => r.text), ...soft); res.soft = soft;
      res.problems = problems; res.blocking = blocking.length > 0; res.colors = WAY_COLORS;
      A.setStatus(`Crossover calculated in ${((performance.now() - t0) / 1000).toFixed(1)} s · predicted flatness ±${flatAll().toFixed(1)} dB${res.multi ? ` (average of ${res.multi.n} positions)` : ''}`);
    } catch (e) { A.toast('Calculation error: ' + e.message, { err: true }); console.error(e); }
    $('xoCalcBtn').disabled = false; render(); A.redraw();
  }

  // ---------------- Verificação ----------------
  async function verify() {
    if (!res) { A.toast('Calculate the crossover first.'); return; }
    if (!A.audio) { A.toast('Turn the audio on in step 1 (Equipment).'); return; }
    if (!confirm('Final verification\n\nEnter the calculated crossover points, gains, delays, polarities and EQs in the DSP, turn ALL the ways on and place the microphone at position 1 (the first one where you measured the ways).\n\nMeasure the complete system now?')) return;
    if (busy) return; busy = true;
    try {
    const rec = await A.recordSweeps({ f1: 15, f2: 22000, out: 'lr', label: 'complete system' });
    const m = A.processSweep({ ...rec, name: 'Complete system (verification)' }); m.session = sessionId; m.xoSum = true;
    A.addMeasurement(m); xo.verifyId = m.id; save(); render(); A.redraw();
    A.setStatus('Complete system measured · result in step 3'); A.nameNew(m, { fixa: true });
    } catch (e) { A.setStatus('Stopped'); A.toast('Error: ' + e.message, { err: true }); console.error(e); } finally { busy = false; }
  }
  function verifyReport() {
    const m = meas(xo.verifyId); if (!m || !res) return null;
    // a previsão vem das respostas com janela dependente da frequência (menos sala); a medição tem que usar a mesma janela, senão a própria sala vira "erro"
    const corr = A.measDb(m), raw = m.cx ? D.cxDb(Float64Array.from(m.cx.re), Float64Array.from(m.cx.im)).map((x, i) => x + corr[i] - m.db[i]) : corr;
    const v = D.smooth(raw, 6, G), p = D.smooth(D.cxDb(res.sum.re, res.sum.im), 6, G);
    const idx = f => G.findIndex(g => g >= f), lo = idx(Math.max(60, res.usable[0].lo)), hi = idx(Math.min(16000, res.usable[res.usable.length - 1].hi));
    const diffs = []; for (let i = lo; i <= hi; i++) diffs.push(v[i] - p[i]);
    const off = D.median(diffs); let s = 0, worst = 0, wf = 0;
    for (let i = lo; i <= hi; i++) { const d = v[i] - p[i] - off; s += d * d; if (Math.abs(d) > Math.abs(worst)) { worst = d; wf = G[i]; } }
    const rmsd = Math.sqrt(s / (hi - lo + 1));
    const near = res.pairs.find(pp => Math.abs(Math.log2(wf / pp.fc)) < 0.6);
    return { rms: rmsd, worst, wf, offset: off, near, m, ok: rmsd < 1.5 && Math.abs(worst) < 4, v: v.map(x => x - off) };
  }

  // ---------------- Render (resultados / rodapé) ----------------
  const nm = t => t ? t.replace('LR', 'LR ').replace('BW', 'BW ') + ' dB/oct' : '';
  function renderCalc() {
    const P = $('xoCalc');
    let h = `<button id="xoCalcBtn" class="pri full">${A.ic('tune')}${xo.nWays > 1 ? 'Calculate crossover points, gains, delays and phase' : 'Calculate the loudspeaker EQ'}</button>`;
    if (res) h += headHtml();
    h += `<button id="xoVerify" class="full" ${res ? '' : 'disabled'}>Verify: measure complete system</button>`;
    const vr = verifyReport();
    if (vr) {
      const ok = vr.ok;
      h += `<div class="fd ${ok ? 'info' : 'warn'}"><b>${ok ? '✓ Settings confirmed by the measurement' : '⚠ Measurement differs from the prediction'}</b><small>RMS deviation ${vr.rms.toFixed(1)} dB · largest difference ${vr.worst.toFixed(1)} dB at ${A.fmtHz(vr.wf)} Hz.
        ${ok ? '' : vr.near ? `Near the ${Math.round(vr.near.fc)} Hz crossover: check the delay and polarity entered in the DSP, the filter slope and that the microphone was not moved. Test: invert the polarity of ${res.ways[vr.near.b].name} — a deep dip should appear at ~${Math.round(vr.near.fc)} Hz; if it does not, the alignment is not applied.` : 'Check the gains and EQ entered in the DSP; changes in the environment or in the microphone position also alter the result.'}</small></div>`;
    }
    h += `<div class="row full"><button id="xoExTxt" ${res ? '' : 'disabled'}>${proc() ? 'Sheet ' + proc().name : 'Report .txt'}</button><button id="xoExCam" ${res ? '' : 'disabled'} ${proc() ? 'hidden' : ''}>CamillaDSP</button><button id="xoCopy" ${res ? '' : 'disabled'}>Copy</button></div>`;
    if (res) h += '<div id="firXo" class="full"></div>' + resultHtml();
    P.innerHTML = h;
    $('xoCalcBtn').onclick = calculate; $('xoVerify').onclick = verify;
    const meta = () => `${ENV[xo.env].label} · side ${xo.side} · ${nVias()} · ${new Date().toLocaleString(undefined)}`;
    const sheet = () => { const warn = [...(res.cutWarn || []).map(c => '⚠ ' + c.text), ...res.ways.map((w, k) => w.provisional ? '⚠ ' + provisionalText(k) : null).filter(Boolean)]; return (warn.length ? ['WARNING — READ BEFORE PROGRAMMING', ...warn, '', ''].join('\n') : '') + (isPA2() ? D.exportPA2Xover(res, meta()) : proc() ? D.exportProcXover(res, proc(), meta()) : D.exportXoverText(res, meta())) + whyText(); };
    if (res) {
      A.firPanel($('firXo'), { lin: res.ways.length === 1, note: `${res.ways.length > 1 ? 'One file per way, with' : 'With'} high-pass, low-pass and EQ. In the processor, turn these three off and keep the <b>gain, polarity and delay</b> from the sheet.${res.ways.length > 1 ? ' The phase is the same as that of the filters, because with linear phase the calculated delays would no longer be valid.' : ''}`, jobs: firJobs });
      $('xoExTxt').onclick = () => A.download(`crossover_${xo.side}.txt`, sheet());
      $('xoExCam').onclick = () => A.download(`crossover_${xo.side}.yml`, (res.cutWarn || []).map(c => `# WARNING: ${c.text}
`).join('') + D.exportXoverCamilla(res));
      $('xoCopy').onclick = async () => { await navigator.clipboard.writeText(sheet()); A.toast('Report copied.'); };
    }
    P.querySelectorAll('[data-fix]').forEach(cb => cb.onchange = () => {
      const k = +cb.dataset.fix;
      xo.fixed[k] = cb.checked ? { fc: +P.querySelector(`[data-fc="${k}"]`).value, type: P.querySelector(`[data-ft="${k}"]`).value } : null;
      save(); calculate();
    });
    P.querySelectorAll('[data-fc],[data-ft]').forEach(e => e.onchange = () => {
      const k = +(e.dataset.fc ?? e.dataset.ft); xo.fixed[k] = { fc: +P.querySelector(`[data-fc="${k}"]`).value, type: P.querySelector(`[data-ft="${k}"]`).value }; save(); calculate();
    });
  }
  async function firJobs() {
    const c = res.cutWarn || []; if (c.length && await A.ask('Export FIR with a crossover point outside the limit?', c.map(x => x.text).join(' '), [['sim', 'Export anyway', 'stop']]) !== 'sim') return null;
    const fs = res.eqFs || (proc() ? proc().fs : (meas(xo.ways[0].measId) || {}).fs) || 48000;
    const secs = (w, r) => [...D.xoSections('HP', w.hp && w.hp.type, w.hp && w.hp.fc, r), ...D.xoSections('LP', w.lp && w.lp.type, w.lp && w.lp.fc, r), ...w.peq.filter(f => f.enabled !== false).map(f => D.bq(f, r))];
    return { fs, items: res.ways.map((w, k) => { const F = D.sectionsCx(secs(w, fs), fs, G); return { name: `${xo.side}_way${k + 1}_${w.name}`, secs: r => secs(w, r), ref: D.cxDb(F.re, F.im) }; }), done: 'Gain, polarity and delay are not in the FIR: program those from the sheet.' };
  }
  // Nível de cada via até o alvo, antes mesmo de calcular. A comparação muda só o volume geral: a diferença ENTRE as vias é sempre a mesma.
  const LEVEL_MAX = 15; // dB: diferença maior que isto entre vias quase sempre é erro de medição, e não ganho a corrigir
  function levelHtml() {
    if (xo.ways.length < 2 || !posFull(0)) return '';
    let L; try { const sets = []; for (let p = 0; p < nPos(); p++) if (posFull(p)) sets.push(buildWays(p).ways); L = { v: D.wayLevels(sets, xoShape(), G), n: sets.length }; } catch (e) { return ''; }
    if (!L.v.every(Number.isFinite)) return '';
    for (let p = 0; p < nPos(); p++) if (posFull(p) && xo.ways.some(w => D.timeFault(meas(idOf(w, p))))) return `<div class="fd warn full"><b>Level between the ways: not calculated</b><small>${nPos() > 1 ? `At position ${p + 1} there is` : 'There is'} a way with invalid timing. The level would be wrong: measure it again.</small></div>`;
    const r = xo.lvRef, ref = r === 'mean' ? L.v.reduce((s, x) => s + x, 0) / L.v.length : /^[0-3]$/.test(r) && +r < L.v.length ? L.v[+r] : Math.min(...L.v), up = L.v.some(x => x - ref < -0.5), longe = Math.max(...L.v) - Math.min(...L.v) > LEVEL_MAX;
    const act = d => longe ? 'Check the measurement' : Math.abs(d) < 0.5 ? 'Level OK: leave it' : d > 0 ? `<b>Attenuate ${num(d)} dB</b>` : `<b>Boost ${num(-d)} dB</b>`;
    return `<div class="fd info full"><b>Level between the ways</b><small>Difference of each way from the one chosen below, with the target curve already removed${L.n > 1 ? `, averaged over ${L.n} positions` : ''}.</small>
      <div class="row"><label for="xoLvRef">Compare with</label><select id="xoLvRef" style="flex:1"><option value="min">the weakest way (attenuate only)</option><option value="mean" ${r === 'mean' ? 'selected' : ''}>the average of the ways</option>${xo.ways.map((w, i) => `<option value="${i}" ${r === String(i) ? 'selected' : ''}>${w.name}</option>`).join('')}</select></div>
      <table class="xr-pos lvtab"><thead><tr><th>Way</th><th>Difference</th><th>What to do</th></tr></thead><tbody>${xo.ways.map((w, i) => { const d = L.v[i] - ref; return `<tr><td><span style="color:${A.ink(WAY_COLORS[i])}">■</span> ${w.name}</td><td>${d > 0.05 ? '+' : ''}${num(Math.abs(d) < 0.05 ? 0 : d)} dB</td><td>${act(d)}</td></tr>`; }).join('')}</tbody></table>
      ${longe ? `<small><b>⚠ Difference too large: do not apply it yet.</b> More than ${LEVEL_MAX} dB between ways usually means a way measured without signal, with another way playing or with the wrong safe range. Check and measure again.</small>` : ''}
      <small>${up ? 'Boosting uses amplifier power (3 dB = double). If you can, attenuate the others instead. ' : ''}If the way already had gain in the processor when measured, add this to it. <b>Calculate</b> uses the weakest way as the reference and already puts these gains in the sheet: do not apply them twice.${xo.ways.some(w => (meas(w.measId) || {}).source === 'file-cx') && !xo.importOk ? ' With imported files, this is only valid if they all share the same level scale.' : ''}</small></div>`;
  }
  // os mesmos porquês, em texto, no fim da folha exportada
  function whyText() {
    const y = whyOf(), L = ['', 'WHY THESE VALUES'];
    res.pairs.forEach((p, k) => { const w = y.pairs[k]; if (w) L.push('', `${res.ways[p.a].name} + ${res.ways[p.b].name}`, `  Crossover: ${w.cut}`, `  Slope: ${w.slope}`, `  Phase: ${w.phase}`); });
    res.ways.forEach((r, k) => { const w = y.ways[k]; if (w) L.push('', r.name, `  High-pass: ${w.hp}`, `  Gain: ${w.gain}`, `  Delay: ${w.delay}`, `  Polarity: ${w.pol}`, ...r.peq.map((f, i) => `  EQ ${fz(f.fc)}: ${w.peq[i]}`)); });
    if (res.multi) L.push('', `RESULT AT EACH POSITION (${res.multi.n})`, ...res.multi.pos.map((p, i) => `  Position ${(res.multi.ids || [])[i] || i + 1}: flatness ±${num(p.flat)} dB · loss where the ways meet ${num(Math.min(0, p.loss))} dB`));
    return y.ways.length ? L.join('\n') + '\n' : '';
  }
  // faixa segura ainda é o valor genérico do tipo de falante (o usuário não informou o modelo / limites)?
  function genericSafe(k) { const w = xo.ways[k], defs = makeWays(xo.nWays, xo.layout), d = defs[k] && defs[k].kind === w.kind ? defs[k] : makeWay(w.kind, xo.nWays);
    return +w.safeLo === d.safeLo && +w.safeHi === d.safeHi && !(+w.fsRes > 0) && !(+w.diam > 0); }
  function provisionalText(k) {
    const w = xo.ways[k], r = res.ways[k], cut = r.hp ? Math.round(r.hp.fc) : null, p = w.prot && w.prot.type !== 'none' && +w.prot.fc > 0 ? w.prot : null;
    return `${w.name}: driver model/limits not provided, generic safe range. The ${cut} Hz high-pass is PROVISIONAL. `
      + (p ? (cut < +p.fc ? `It is BELOW the current protection (${p.fc} Hz): keep the current protection until you confirm the manufacturer's limit.` : `It is above the current protection (${p.fc} Hz).`) : 'Do not program a high-pass lower than the one that already protects this driver today (loudspeaker preset).')
      + ' Enter the model or the range recommended by the manufacturer in the questionnaire to clear this warning.';
  }
  // A12: reflexão forte que cai DENTRO da janela usada na frequência de corte (a resposta nessa região mistura som direto e sala)
  function reflectionWarnings(ways) {
    const out = [];
    res.pairs.forEach(p => {
      const winMs = D.fdwLength(p.fc) * 1000;
      for (const k of [p.a, p.b]) {
        const w = ways[k];
        if (w.imported) { out.push({ k, fc: p.fc, text: `Reflections not checked for ${w.name}, ${Math.round(p.fc)} Hz crossover: imported file, reflections within the ${winMs.toFixed(1)} ms window cannot be checked. Check in the source analyzer.`, unknown: true }); continue; }
        const r = (w.refl || []).filter(x => x.db > -10 && x.ms < winMs).sort((x, y) => y.db - x.db)[0];
        if (r) out.push({ k, fc: p.fc, text: `Strong reflection in ${w.name}, near the ${Math.round(p.fc)} Hz crossover: a reflection of ${r.db.toFixed(0)} dB at ${r.ms.toFixed(1)} ms (≈ ${(r.ms * 34.3).toFixed(0)} cm of extra path) falls within the ${winMs.toFixed(1)} ms window used at that frequency. Near the crossover, magnitude and phase mix direct sound and room, and the delay and polarity may come out wrong. Move the microphone away from the floor, tables and walls, or measure all the ways closer to the loudspeaker (same position for all), and measure again.` });
      }
    });
    return out;
  }
  // A13: função de custo usada, com os pesos e o valor de cada termo na solução escolhida
  function costHtml() {
    const c = res.cost; if (!c) return '';
    const f = v => v.toFixed(2), W = Object.fromEntries(Object.entries(c.pesos).map(([k, v]) => [k, String(v)]));
    const rows = res.pairs.map(p => { const t = p.cost.termos, q = p.cost.penalidades;
      return `<tr><td style="text-align:left">${res.ways[p.a].name} ↔ ${res.ways[p.b].name}</td><td>${f(t.alvo)}</td><td>${f(t.coer)}</td><td>${f(t.desempate)}</td><td>${f(q.centro + q.buraco + q.inclinacao + q.assimetria)}</td><td><b>${f(p.cost.total)}</b></td></tr>`; }).join('');
    const g = c.global, a = c.assimetria || {};
    return `<details class="full"><summary class="hint">Cost function: weights and value of each term</summary><div class="fd info"><small>
      <b>Per pair</b> (range from fc/3 to 3·fc): cost = ${W.alvo}·E<sub>target</sub> + ${W.coer}·E<sub>coherence</sub> + ${W.desempate}·|Δ group delay| + penalties.
      E<sub>target</sub> = RMS deviation of the sum from the target (dB). E<sub>coherence</sub> = RMS loss of the sum relative to the sum of the magnitudes, weighted around the crossover (dB). The tie-breaker is in ms (weight in dB/ms).
      Penalties: crossover far from the center of the possible region (${W.centro}), gap between the ways (${W.buraco}), slope other than LR24, asymmetric crossover points (${W.assim} per third of an octave of separation).
      <table style="width:auto;margin:4px 0"><thead><tr><th style="text-align:left">Pair</th><th>E target</th><th>E coh.</th><th>Δ GD (ms)</th><th>Penal.</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>
      <b>Global</b> (sum of all the ways, full usable range): ${W.alvo}·E<sub>target</sub> + ${W.coer}·E<sub>coherence</sub> = ${f(g.antes)} before the joint delay refinement → ${f(g.depois)} after${g.mudou ? ` (delays adjusted by ${g.deltaMs.map(v => v.toFixed(3)).join(' / ')} ms)` : ' (the refinement did not change the delays)'}. Final terms, after rounding: E<sub>target</sub> ${f(g.termos.alvo)} dB · E<sub>coherence</sub> ${f(g.termos.coer)} dB.<br>
      ${a.testada ? `Equal × independent crossover points: global cost ${f(a.simetrico)} × ${f(a.assimetrico)} → ${a.usouAssimetrico ? '<b>used different crossover points</b>' : 'kept equal crossover points'} (switching requires a gain ≥ 0.02).<br>` : ''}
      Maximum EQ boost per way (headroom to reserve): ${c.headroomDb.map((v, k) => `${res.ways[k].name} ${v.toFixed(1)} dB`).join(' · ')} · EQ filters in total: ${c.nFiltros}.<br>
      <b>Not included in the cost</b>: ${res.multi ? 'coverage outside the measured positions. The values above are from the initial calculation; the final choice and the delays come from the score at all positions (deviation from the target + loss in the overlaps).' : 'variation between positions (only one was measured).'} The weights were tuned on the synthetic cases in testes/verificar.js, not on real measurements.
    </small></div></details>`;
  }
  function originHtml() {
    const src = xo.ways.map(w => { const m = meas(w.measId); return m && m.source === 'file-cx' ? 'imported file' : 'measured here'; });
    const defs = makeWays(xo.nWays, xo.layout), safe = xo.ways.map((w, k) => { const d = defs[k] && defs[k].kind === w.kind ? defs[k] : makeWay(w.kind, xo.nWays), [lo, hi] = effLimits(w);
      return `${w.name} ${A.fmtHz(lo)}–${A.fmtHz(hi)} Hz (${genericSafe(k) ? '<b>generic value for this driver type</b>' : 'entered by you'})`; });
    return `<details class="full"><summary class="hint">Where these numbers come from · what this calculation optimizes and what it does not assess</summary><div class="fd info"><small>
      <b>Goal of this mode</b>: to integrate the ways of ONE loudspeaker (or sub + loudspeaker fed by the same signal) ${res.multi ? `at the ${res.multi.n} measured positions` : 'AT THE microphone POINT'}: sum of the ways close to the target ${xo.xoTarget === 'room' ? '(target curve from the Room tab)' : '(flat)'} and equal phases in the overlap range. The EQ per way only makes broad corrections in the lows (Q ≤ 2 below 300 Hz); room modes are left to the room EQ.<br>
      <b>Does not assess</b>: places outside the measured positions, coverage and directivity, power and distortion at high volume, a sub elsewhere in the room, support loudspeakers (fills and delays). For those cases, measure at more points and check with the Verify button.<br>
      <b>Calculated from the measured responses</b> (${xo.ways.map((w, k) => `${w.name}: ${src[k]}`).join(' · ')}): crossover points, slope, gains, delays, polarity, PEQ and the predicted sum.
      The app mathematically applies each filter to the response (magnitude and phase) of each way, sums the ways and searches for the values that bring the sum closest to the target. No value is taken from a table.<br>
      <b>Protection filter removed from each measurement</b> (it must be the one that was actually on, otherwise the calculation is wrong): ${xo.ways.map(w => { const m = meas(w.measId), p = m && (m.prot || w.prot); return `${w.name}: ${p && p.type !== 'none' && +p.fc > 0 ? `${PROT[p.type]} ${p.fc} Hz` : 'none'}`; }).join(' · ')}.<br>
      <b>Assumptions that do not come from the measurement</b>: safe range of each driver (${safe.join(' · ')}), which limits where the crossover point can be; the target curve; ${isPA2() ? 'the limits of the PA2 (manual: delay up to 10 ms in 0.02 ms steps, 8 PEQ per output, ±12 dB)' : 'the limits of the chosen processor'}.<br>
      <b>Validity</b>: the prediction is valid for ${res.multi ? 'the measured positions; the charts show position 1' : 'the microphone position used in the measurements'}. It does not know how much power each driver can handle. After programming the processor, measure again with all the ways on (<b>Verify</b> button) to confirm.</small></div></details>`;
  }
  // ---------------- Quadro do resultado ----------------
  const num = (v, d = 1) => v.toFixed(d).replace('-', '−');
  const whyOf = () => { if (res.why) return res.why; try { return res.why = D.explainXover(res, { allowInvert: xo.allowInvert }, G); } catch (e) { return { pairs: [], ways: [] }; } }; // projetos salvos antes da 1.30
  const fz = f => f >= 1000 ? num(f / 1000, 2).replace(/\.?0+$/, '') + ' kHz' : num(f, f < 100 ? 1 : 0).replace(/\.0$/, '') + ' Hz';
  // uma decisão: rótulo, valor em destaque e o porquê logo abaixo
  const dec = (lab, val, why, cls = '') => `<div class="xr-dec"><dt>${lab}</dt><dd><span class="xr-val ${cls}">${val}</span>${why ? `<small>${why}</small>` : ''}</dd></div>`;
  function warnHtml() { // cada aviso vira uma linha; o texto completo abre no clique
    const L = res.problems || []; if (!L.length) return '';
    const cut = t => { const m = t.match(/^(.{20,}?[.:])\s+(.+)$/s); return m ? [m[1].replace(/[:.]$/, ''), m[2][0].toUpperCase() + m[2].slice(1)] : [t, '']; };
    const line = t => { const [a, b] = cut(t); return b ? `<details><summary>${a}</summary><p>${b}</p></details>` : `<p>${a}</p>`; }, hard = L.filter(isPending), soft = L.filter(t => !isPending(t));
    return (hard.length ? `<section class="xr-warn"><h4>To resolve (${hard.length})</h4>${hard.map(line).join('')}</section>` : '') + (soft.length ? `<section class="xr-warn soft"><h4>Good to know (${soft.length})</h4>${soft.map(line).join('')}</section>` : '');
  }
  function pairHtml(p, k, why) {
    const f = xo.fixed[k] || {}, w = why.pairs[k] || {}, na = res.ways[p.a].name, nb = res.ways[p.b].name, ph = Math.abs(p.phaseDiff);
    const bad = (res.cutWarn || []).filter(c => c.pair === k), badTxt = bad.map(c => ` <b>${c.side === 'hp' ? `Below the safe limit of ${res.ways[c.k].name}` : `Above the recommended limit of ${res.ways[c.k].name}`} (${fz(c.limit)}).</b>`).join('');
    const dot = i => `<i class="xr-dot" style="background:${A.ink(WAY_COLORS[i])}"></i>`;
    return `<article class="xr-card"><h4>${dot(p.a)}${na} <span class="xr-sep">+</span> ${dot(p.b)}${nb}</h4><dl>
      ${p.asym ? dec('Crossover', `${na} up to ${fz(p.lpFc)}<br>${nb} from ${fz(p.hpFc)}`, w.cut) + dec('Slope', `${SLOPES[p.lpType]} (${na})<br>${SLOPES[p.hpType]} (${nb})`, w.slope)
        : dec('Crossover', `${fz(p.fc)}`, (w.cut || '') + badTxt, p.gap || bad.length ? 'warn' : '') + dec('Slope', SLOPES[p.type], w.slope)}
      ${dec('Phase at the crossover', `${num(p.phaseDiff, 0)}° of difference`, w.phase, ph > 60 ? 'warn' : '')}</dl>
      <details class="xr-fix" ${f.fc ? 'open' : ''}><summary>${f.fc ? 'Crossover point set by you' : 'I want another crossover point'}</summary><div class="row"><label class="row"><input type="checkbox" data-fix="${k}" ${f.fc ? 'checked' : ''}>lock at</label>
      <input data-fc="${k}" type="number" aria-label="Crossover frequency" value="${Math.round(f.fc || p.fc)}" style="width:70px"> Hz <select data-ft="${k}" aria-label="Slope">${opt(SLOPES, f.type || p.type).replace(/<option value="auto"[^<]*<\/option>/, '')}</select></div></details></article>`;
  }
  function wayHtml(w, k, why) {
    const y = why.ways[k] || {}, b = bandName(k), last = res.ways.length - 1, flt = f => `${fz(f.fc)} <em>${SLOPES[f.type] || f.type}</em>`;
    const eq = w.peq.map((f, i) => `<li><b>${fz(f.fc)}</b> ${f.gain > 0 ? '+' : ''}${num(f.gain)} dB · Q ${num(f.q)}${y.peq && y.peq[i] ? `<small>${y.peq[i]}</small>` : ''}</li>`).join('');
    return `<article class="xr-card" style="border-left-color:${A.ink(WAY_COLORS[k])}"><h4>${w.name}${b ? `<span class="xr-band">${proc().name}: ${b}</span>` : ''}</h4><dl>
      ${dec('High-pass', w.hp ? flt(w.hp) + (w.provisional ? ' · provisional' : '') : 'Off', y.hp, w.provisional || (res.cutWarn || []).some(c => c.k === k && c.side === 'hp') || (k === 0 && !w.hp && !((xo.ways[0].low || {}).mode === 'sealed')) ? 'warn' : '')}
      ${k < last ? dec('Low-pass', w.lp ? flt(w.lp) : 'Off', y.lp) : ''}
      ${dec('Gain', `${num(w.gain)} dB`, y.gain)}
      ${dec('Delay', w.delayMs > 0.005 ? `${num(w.delayMs, 2)} ms <em>(${num(w.delayMs * 34.3)} cm)</em>` : '0 ms', y.delay)}
      ${dec('Polarity', w.pol < 0 ? 'Inverted' : 'Normal', y.pol, w.pol < 0 ? 'warn' : '')}
      ${dec('EQ', w.peq.length ? `<ul>${eq}</ul>` : 'No filters', w.peq.length ? '' : 'The response is already within about 1 dB of the target where it can be corrected, or what is missing should not be boosted.')}</dl></article>`;
  }
  // pendências: avisos que precisam ser resolvidos antes de programar. Reflexões são só informação sobre a confiança do cálculo.
  const isPending = t => !(res.reflWarn || []).some(r => r.text === t) && !(res.soft || []).includes(t), pending = () => (res.problems || []).filter(isPending).length;
  function headHtml() { // o selo só libera para programar quando não há pendência; a planura sozinha não diz se é seguro
    const f = flatAll(), n = pending(), all = (res.problems || []).length, word = f <= 1 ? 'very flat' : f <= 2 ? 'good' : 'uneven', ok = !n && f <= 2;
    const title = n ? `Resolve ${n === 1 ? '1 pending item' : n + ' pending items'} before programming` : f > 2 ? 'Uneven sum: review before programming' : 'Ready to program and verify';
    return `<div class="xr full"><div class="xr-head ${ok ? 'ok' : 'warn'}"><b>${title}</b><small>Predicted sum ${word}: <strong>±${num(f)} dB</strong> relative to the target, ${res.multi ? `averaged over ${res.multi.n} positions` : 'at the microphone point only'}.${!n && all ? ' Also read the warnings below.' : ''}</small></div>
      ${warnHtml()}</div>`;
  }
  function multiHtml() { // como o mesmo ajuste se comporta em cada posição, e quanto cada uma, sozinha, teria pedido
    const M = res.multi; if (!M) return '';
    const lost = v => v > -0.05 ? '0' : num(v), bad = M.pos.filter(p => p.loss < -1.5).length, rg = (a, u, d = 0) => a[1] - a[0] < (d ? 0.05 : 1) ? `${num(a[0], d)} ${u}` : `${num(a[0], d)} to ${num(a[1], d)} ${u}`;
    return `<h3>The same settings at each position</h3><article class="xr-card"><table class="xr-pos"><thead><tr><th>Pos.</th><th>Flatness</th><th>Average loss</th><th>Worst point</th></tr></thead><tbody>${M.pos.map((p, i) => `<tr><td>${(M.ids || [])[i] || i + 1}</td><td>±${num(p.flat)} dB</td><td class="${p.loss < -1.5 ? 'warn' : ''}">${lost(p.loss)} dB</td><td>${p.worst < -1 ? `${num(p.worst)} dB<br>${fz(p.wf)}` : '—'}</td></tr>`).join('')}</tbody></table>
      <small ${M.pairs.length ? '' : 'hidden'}>Average loss: how far the sum falls below the ideal where the ways play together. ${bad ? `At ${bad} of ${M.n} positions the ways sum poorly (more than 1.5 dB of average loss). Moving the loudspeaker or the sub usually helps more than the processor.` : 'The ways sum well at all measured positions.'}</small>
      ${M.pairs.map((p, k) => `<small>${res.ways[k].name} + ${res.ways[k + 1].name}: each position on its own would call for a crossover point of ${rg(p.fc, 'Hz')} and a relative delay of ${rg(p.delay, 'ms', 2)}${p.inv ? `, and ${p.inv} of ${M.n} with the other polarity` : ''}. The suggested value is the one that best serves them all.</small>`).join('')}</article>`;
  }
  function resultHtml() {
    const why = whyOf();
    return `<div class="xr full">${multiHtml()}
      ${res.pairs.length ? '<h3>Where the ways meet</h3>' : ''}${res.pairs.map((p, k) => pairHtml(p, k, why)).join('')}
      <h3>${res.ways.length > 1 ? 'What to program for each way' : 'What to program for the loudspeaker'}</h3>${res.ways.map((w, k) => wayHtml(w, k, why)).join('')}
      <div class="xr-tech adv">${originHtml()}${costHtml()}</div></div>`;
  }
  function renderFooter() {
    const P = $('xoFooter');
    const c = (v, d) => v.toFixed(d);
    if (!res) { P.innerHTML = `<div class="eqbar"><h2>Way settings</h2><span class="count">Answer the questionnaire, measure each way and click <b>Calculate</b>.</span></div>`; return; }
    const dmax = Math.max(...res.ways.map(w => w.delayMs)), inv = res.ways.filter(w => w.pol < 0).length, vr = verifyReport();
    let h = `<div class="ftop"><div class="kpis" role="group" aria-label="Crossover result">
      <div class="kpi-t main"><span class="lab">Predicted flatness of the sum (RMS)</span><span class="val">±${c(flatAll(), 1)} <small>dB</small>${vr ? ` <span class="delta ${vr.ok ? 'good' : 'bad'}" title="RMS deviation between the measured and the predicted sum">measurement differs by ${c(vr.rms, 1)} dB</span>` : ''}</span><span class="sub">${nVias()} · side ${xo.side}${res.multi ? ` · average of ${res.multi.n} positions` : ''}</span></div>
      <div class="kpi-t"><span class="lab">Longest delay</span><span class="val">${c(dmax, 2)} <small>ms</small></span><span class="sub">${c(dmax * 34.3, 1)} cm (ms × 34.3)</span></div>
      <div class="kpi-t"><span class="lab">Polarity</span><span class="val txt" style="${inv ? 'color:var(--warn)' : ''}">${inv ? `${inv} way${inv > 1 ? 's' : ''} with inverted polarity` : 'all normal'}</span><span class="sub">check in the processor</span></div>
      <div class="kpi-t"><span class="lab">Warnings</span><span class="val">${(res.problems || []).length}</span><span class="sub">${(res.problems || []).length ? 'see step 3' : 'none'}</span></div>
    </div><div class="eqbar"><h2>Way settings</h2><span class="ftools"><button data-foot type="button" aria-expanded="${document.body.classList.contains('footopen')}" title="Hides the bottom chart to fit the whole table (Esc goes back)"><span class="ft-off">See all ways</span><span class="ft-on">Back to normal size</span></button></span></div></div>
      <table><thead><tr><th></th><th style="text-align:left">Way</th><th>High-pass</th><th>Low-pass</th><th>Gain</th><th>Delay</th><th>Polarity</th><th style="text-align:left">Parametric EQ</th></tr></thead><tbody>`;
    res.ways.forEach((w, k) => {
      h += `<tr><td><i class="sw" style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${A.ink(WAY_COLORS[k])}"></i></td><td style="text-align:left"><b>${w.name}</b></td>
        <td>${w.hp ? `${fz(w.hp.fc)} ${w.hp.type}${w.provisional ? ' <b style="color:var(--warn)" title="Generic safe range: confirm the manufacturer\'s limit">⚠ provisional</b>' : ''}` : '—'}</td><td>${w.lp ? `${fz(w.lp.fc)} ${w.lp.type}` : '—'}</td>
        <td>${num(w.gain)} dB</td><td title="${c(w.delayMs * 34.3, 1)} cm"><b>${c(w.delayMs, 2)} ms</b></td>
        <td>${w.pol < 0 ? '<b style="color:var(--warn)">inverted</b>' : 'normal'}</td>
        <td class="xr-chips">${w.peq.length ? w.peq.map(f => `<span>${fz(f.fc)} <b>${f.gain > 0 ? '+' : ''}${num(f.gain)} dB</b> Q ${num(f.q)}</span>`).join('') : '—'}</td></tr>`;
    });
    P.innerHTML = h + '</tbody></table><div class="hint" style="padding:6px 12px">The reason for each value is in step 3, in the right-hand panel.</div>';
  }
  // Os painéis são recriados a cada mudança: devolve o foco ao controle equivalente
  function keepFocus(fn) {
    const a = document.activeElement, host = a && a.closest('#xoSetup, #xoMeasure, #xoCalc, #xoFooter'); let sel = null;
    if (host) {
      const at = [...a.attributes].filter(x => x.name.startsWith('data-')), card = a.closest('[data-w]');
      if (at.length) sel = `#${host.id} ${card ? `[data-w="${card.dataset.w}"] ` : ''}${at.map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('')}`; else if (a.id && !a.id.startsWith('campo-')) sel = '#' + a.id;
    }
    fn(); if (sel && !a.isConnected) { const e = document.querySelector(sel); if (e) e.focus({ preventScroll: true }); }
  }
  // Com Tab, o "change" chega antes de o foco andar: redesenha só depois, senão o próximo campo já não existe
  const depois = fn => setTimeout(fn, 0);
  function render() { keepFocus(() => { renderMeasure(); renderCalc(); renderFooter(); }); }

  // ---------------- Gráficos ----------------
  function wayDb(k) { // resposta medida (calibrada e sem a proteção), para exibição
    const w = xo.ways[k], m = meas(idOf(w, res ? 0 : cur)); if (!m || !m.cx) return null;
    let cx = { re: m.cx.re, im: m.cx.im };
    if (w.prot.type !== 'none' && +w.prot.fc > 0) cx = D.deembed(cx, w.prot.type, +w.prot.fc, m.fs, G);
    const corr = A.measDb(m);
    return D.smooth(D.cxDb(cx.re, cx.im).map((v, i) => v + corr[i] - m.db[i]), 12, G);
  }
  function drawTop() {
    const { ctx, w, h } = A.setupCanvas($('top'));
    const raws = xo.ways.map((_, k) => wayDb(k));
    let ref = res ? res.Lsys : null;
    if (ref === null) { const v = raws.filter(Boolean).map(r => D.median(r.slice(G.findIndex(f => f >= 200), G.findIndex(f => f >= 5000)))); ref = v.length ? Math.max(...v) : 0; }
    if (!A.st.yXo || A.st.yXoRef !== ref) { A.st.yXo = [ref - 40, ref + 15]; A.st.yXoRef = ref; }
    const [y0, y1] = A.st.yXo, { X, Y } = A.freqAxes(ctx, w, h, y0, y1, 5);
    const shape = xoShape(); // o mesmo alvo usado no cálculo
    A.curve(ctx, X, Y, res && res.target ? res.target : shape.map(v => v + ref), A.C.target, 1.3, [6, 4]);
    raws.forEach((r, k) => r && A.curve(ctx, X, Y, r, WAY_COLORS[k] + (res ? '55' : 'ff'), res ? 1 : 1.6, res ? [3, 3] : WAY_DASH[k]));
    if (res) {
      res.procs.forEach((p, k) => A.curve(ctx, X, Y, D.smooth(D.cxDb(p.re, p.im), 12, G), WAY_COLORS[k], 1.8, WAY_DASH[k]));
      A.curve(ctx, X, Y, D.smooth(D.cxDb(res.sum.re, res.sum.im), 12, G), '#ffffff', 2.4);
      const vr = verifyReport(); if (vr) A.curve(ctx, X, Y, vr.v, '#4cc38a', 2);
      ctx.font = '11px ' + FONT;
      res.pairs.forEach(p => { ctx.strokeStyle = '#ffffff55'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(X(p.fc), 10); ctx.lineTo(X(p.fc), h - 22); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#e6e9ef'; ctx.textAlign = 'center'; ctx.fillText(`${A.fmtHz(p.fc)} Hz`, X(p.fc), h - 62); }); // acima dos botões de escala
    }
    // legenda
    const items = xo.ways.map((wy, k) => [wy.name, WAY_COLORS[k], WAY_DASH[k]]).concat([['Target', A.C.target, [6, 4]]], res ? [['Predicted sum', '#fff']] : [], verifyReport() ? [['Measured sum', '#4cc38a']] : []);
    ctx.font = '12px ' + FONT; ctx.textAlign = 'left'; let x = w - 14 - items.reduce((s, [t]) => s + ctx.measureText(t).width + 42, 0);
    items.forEach(([t, c, dash]) => { ctx.strokeStyle = c; ctx.lineWidth = 2.5; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(x, 15.5); ctx.lineTo(x + 28, 15.5); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#e6e9ef'; ctx.fillText(t, x + 33, 19); x += ctx.measureText(t).width + 42; });
    $('emptyXo').hidden = raws.some(Boolean);
  }
  let lowerView = 'phase';
  function toggleLower() { lowerView = lowerView === 'phase' ? 'ir' : 'phase'; const b = $('xoLow'); b.dataset.v = lowerView; b.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === lowerView)); A.syncBig(); drawBottom(); }
  $('bottom').addEventListener('click', () => { if (A.st.mode === 'xover') toggleLower(); });
  $('xoLow').onclick = e => { const v = e.target.dataset.v; if (e.target.matches('button') && v !== lowerView) toggleLower(); };
  function drawImpulses(cv) {
    const { ctx, w, h } = A.setupCanvas(cv), PAD = A.PAD, ar = arrivals(res ? 0 : cur);
    ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, w, h); ctx.font = '11px ' + FONT; ctx.fillStyle = A.C.axis; ctx.textAlign = 'left';
    const list = ar ? ar.list.filter(x => x.ir) : [];
    if (list.length < 2) { ctx.textAlign = 'center'; ctx.fillText(ar ? 'The impulse is only kept while the page is open: measure the ways again to see it. The delays shown are still valid.' : 'Impulse of the ways: measure at least 2 ways.', w / 2, h / 2); return; }
    const del = k => res && res.ways[k] ? res.ways[k].delayMs : null;
    const ends = list.flatMap(x => [x.t, x.t + (del(x.i) || 0)]);
    const t0 = Math.min(...ends) - 0.8, t1 = Math.max(...ends) + 1.6;
    const X = t => PAD.l + (t - t0) / (t1 - t0) * (w - PAD.l - PAD.r), Y = v => h / 2 + 30 - v * (h / 2 - 60);
    const span = t1 - t0, st = [0.1, 0.2, 0.5, 1, 2, 5].find(v => span / v <= 12) || 10;
    ctx.strokeStyle = A.C.grid; ctx.textAlign = 'center';
    for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) { ctx.beginPath(); ctx.moveTo(X(t), 40); ctx.lineTo(X(t), h - 20); ctx.stroke(); ctx.fillText(A.menos(+t.toFixed(2)) + ' ms', X(t), h - 6); }
    ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, 0, w - PAD.l - PAD.r, h); ctx.clip();
    list.forEach(x => {
      const ir = x.ir, fs = x.m.fs, L = x.m.irLeft; let pk = 0; for (const v of ir) pk = Math.max(pk, Math.abs(v));
      const i0 = Math.max(0, Math.floor(L + (t0 - x.t) * fs / 1000)), i1 = Math.min(ir.length, Math.ceil(L + (t1 - x.t) * fs / 1000));
      ctx.strokeStyle = WAY_COLORS[x.i]; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = i0; i < i1; i++) { const px = X(x.t + (i - L) / fs * 1000), py = Y(ir[i] / pk); i === i0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
      ctx.stroke();
    });
    // marcações: chegada medida (linha cheia) e posição depois do delay calculado (tracejada)
    const marks = []; list.forEach(x => { marks.push({ x, t: x.t, lab: `${x.name}: arrives at ${fmtMs(x.t)} ms`, dash: false });
      const d = del(x.i); if (d > 0.005) marks.push({ x, t: x.t + d, lab: `${x.name} + ${fmtMs(d)} ms of delay`, dash: true }); });
    marks.sort((a, b) => a.t - b.t).forEach((mk, n) => {
      const px = X(mk.t), y = 46 + n * 13; ctx.strokeStyle = WAY_COLORS[mk.x.i]; ctx.lineWidth = mk.dash ? 1.2 : 2; ctx.setLineDash(mk.dash ? [5, 3] : []);
      ctx.beginPath(); ctx.moveTo(px, y + 2); ctx.lineTo(px, h - 20); ctx.stroke(); ctx.setLineDash([]);
      const tw = ctx.measureText(mk.lab).width + 8, lx = Math.min(w - PAD.r - tw, px + 3);
      ctx.fillStyle = '#16181de6'; ctx.fillRect(lx, y - 10, tw, 13); ctx.fillStyle = WAY_COLORS[mk.x.i]; ctx.textAlign = 'left'; ctx.fillText(mk.lab, lx + 4, y);
    });
    ctx.restore(); ctx.fillStyle = A.C.axis; ctx.textAlign = 'left';
    A.chartTitle(ctx, `Impulse of the ways — solid line: measured arrival${res ? ' · dashed: after the calculated delay' : ''} · peaks ${fmtMs(ar.spread)} ms apart (informative)`, PAD.l + 4, 18);
    if (!ar.sameSession) { ctx.fillStyle = '#f25f5c'; ctx.fillText('Warning: ways measured in different sessions, the time comparison is not valid', PAD.l + 4 + A.titleW(ctx), A.titleW(ctx) ? 36 : 32); }
  }
  function drawBottom() { // o gráfico extra (só na ampliação) mostra a outra vista
    if ($('bottom').offsetParent) drawLow($('bottom'), lowerView);
    if ($('third').offsetParent) drawLow($('third'), lowerView === 'ir' ? 'phase' : 'ir');
  }
  function drawLow(cv, view) {
    if (view === 'ir') return drawImpulses(cv);
    const { ctx, w, h } = A.setupCanvas(cv);
    const { X, Y } = A.freqAxes(ctx, w, h, -180, 180, 90, v => A.menos(v) + '°', '');
    ctx.font = '11px ' + FONT; ctx.fillStyle = A.C.axis; ctx.textAlign = 'left';
    A.chartTitle(ctx, res ? 'Phase of each way after adjustment. Overlapping phases at the crossover = coherent sum.' : 'Phase of each way (after calculating)', 56, 22);
    if (!res) return;
    const sm = res.procs.map(p => ({ re: D.smooth(Array.from(p.re), 0), im: p.im }));
    res.procs.forEach((p, k) => {
      const mag = D.cxDb(p.re, p.im), mx = Math.max(...mag.filter((_, i) => G[i] > 20 && G[i] < 20000));
      ctx.strokeStyle = WAY_COLORS[k]; ctx.lineWidth = 1.6; ctx.setLineDash(WAY_DASH[k] || []); ctx.beginPath(); let prev = null;
      for (let i = 0; i < G.length; i++) {
        if (G[i] < 20 || G[i] > 20000 || mag[i] < mx - 24) { prev = null; continue; }
        const ph = Math.atan2(p.im[i], p.re[i]) * 180 / Math.PI, x = X(G[i]), y = Y(ph);
        if (prev === null || Math.abs(ph - prev) > 180) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        prev = ph;
      }
      ctx.stroke(); ctx.setLineDash([]);
    });
    void sm;
    res.pairs.forEach(p => { ctx.strokeStyle = '#ffffff55'; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(X(p.fc), 10); ctx.lineTo(X(p.fc), h - 22); ctx.stroke(); ctx.setLineDash([]); });
  }

  // ---------------- Demonstração (simulação física) ----------------
  async function demo() {
    const fs = 48000, { applyBq, fftConv } = A.simulate;
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const gauss = () => { let v = 0; for (let i = 0; i < 6; i++) v += rnd(); return v; };
    const hp = (fc, q) => D.xoSections('HP', 'BW12', fc, fs).map(() => rbj2('HP', fc, q)), lp = (fc, q) => [rbj2('LP', fc, q)];
    function rbj2(kind, fc, q) { const w0 = 2 * Math.PI * fc / fs, c = Math.cos(w0), al = Math.sin(w0) / (2 * q), a0 = 1 + al;
      const b = kind === 'HP' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [(1 - c) / 2, 1 - c, (1 - c) / 2]; return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: -2 * c / a0, a2: (1 - al) / a0 }; }
    const pk = (fc, g, q) => D.biquad('PK', fc, g, q, fs);
    const DR = {
      sub: { secs: [...hp(25, 0.7), ...lp(250, 0.7), pk(45, 3, 2)], gain: 2, arr: 4.6 },
      full: { secs: [...hp(65, 0.7), ...lp(17000, 0.7), pk(160, 3, 2), pk(1200, -3, 1.5), pk(3500, 4, 2)], gain: 2, arr: 3.0 },
      woofer: { secs: [...hp(45, 0.7), ...lp(3000, 0.7), pk(1800, 3, 2), pk(4200, 7, 3)], gain: 0, arr: 3.0 },
      mid: { secs: [...hp(150, 0.8), ...lp(7000, 0.7), pk(900, -2, 2)], gain: 3, arr: 2.85 },
      tweeter: { secs: [...hp(900, 1.2), pk(12000, 2, 2)], gain: 6, arr: 2.70 },
    };
    const demoSession = 'demo-' + Date.now();
    const DP = [[0, 6, 0.4], [0.35, 4.3, -0.35], [-0.3, 8.1, 0.45], [0.5, 5.2, 0.3], [-0.45, 9.4, -0.4]]; // por posição: diferença de caminho da via de cima (ms), reflexão (ms, ganho)
    for (let p = 0; p < nPos(); p++) for (let i = 0; i < xo.ways.length; i++) {
      const w = xo.ways[i], d = DR[w.kind], [dx, rt, rg] = DP[p]; A.setStatus(`Simulating ${nPos() > 1 ? `position ${p + 1}, ` : 'measurement of '}way ${w.name}…`); await A.sleep(20);
      const T = 1.5, f1 = +w.f1 || 15, f2 = KINDS[w.kind].f2, sw = D.logSweep(fs, T, f1, f2), pre = Math.round(0.35 * fs), len = pre + sw.length + 2 * fs;
      const room = new Float64Array(Math.round(fs * 0.6)), a0 = Math.round((d.arr + (i ? 0 : dx)) * fs / 1000);
      room[a0] = 1; room[a0 + Math.round((rt + (p ? i * 0.7 : 0)) * fs / 1000)] += rg;
      for (let k = a0 + Math.round(0.01 * fs); k < room.length; k++) room[k] += 0.02 * gauss() * Math.exp(-(k - a0) / fs / 0.05);
      const recs = [];
      for (let r = 0; r < 2; r++) {
        const x = new Float64Array(len); x.set(sw, pre);
        let drive = x; if (w.prot.type !== 'none' && +w.prot.fc > 0) for (const c of D.xoSections('HP', w.prot.type, +w.prot.fc, fs)) drive = applyBq(drive, c);
        let sp = drive; for (const c of d.secs) sp = applyBq(sp, c);
        const g = Math.pow(10, d.gain / 20) * 0.07, y = fftConv(sp, room, len); for (let k = 0; k < len; k++) y[k] = y[k] * g + 7e-6 * gauss();
        recs.push({ x, y });
      }
      let pkIn = 0; for (const v of recs[0].y) pkIn = Math.max(pkIn, Math.abs(v));
      const m = A.processSweep({ recs, fs, T, f1, f2, peakIn: 20 * Math.log10(pkIn), name: `Demo · way ${w.name}${p ? ` · P${p + 1}` : ''}`, device: 'Measurement microphone (simulated)', processing: false });
      m.session = demoSession; m.xoWay = i; m.xoRange = wayRange(w, m); A.addMeasurement(m); setId(w, m.id, p);
    }
    save(); render(); await calculate();
  }

  // ---------------- Inicialização ----------------
  window.XO = { drawTop, drawBottom, toggleLower, get lower() { return lowerView; }, get result() { return res; }, render: () => { renderSetup(); render(); },
    // projeto: estado do questionário + resultado do cálculo (salvar / abrir / novo)
    getState: () => ({ xo, res }),
    advChanged: () => { const d = XO_DEFAULT(), P = proc(); return (xo.xoTarget === 'room') + (xo.slopes !== d.slopes) + (xo.delayRange !== ENV[xo.env].delay && !(P && xo.delayRange === P.delayMax)) + (xo.peqMax !== d.peqMax) + (xo.maxBoost !== d.maxBoost) + (xo.asym === false) + !xo.allowInvert
      + xo.ways.reduce((s, w) => s + (+w.diam > 0) + (+w.f1 !== KINDS[w.kind].f1) + (w.out !== 'lr'), 0); },
    restore: s => { cur = 0; xo = (s && s.xo) || XO_DEFAULT(); res = (s && s.res) || null; lvl = null; save(); renderSetup(); render(); },
    reset: () => { cur = 0; xo = XO_DEFAULT(); res = null; lvl = null; save(); renderSetup(); render(); } };
  fitProc(); renderSetup(); render();
})();
