/* TargetTune — interface, captura de áudio e gráficos */
(() => {
  'use strict';
  const D = window.DSP, G = D.GRID, $ = id => document.getElementById(id);
  // Cores dos gráficos (DESIGN.md): reservadas para dados. Não usam o azul de ação, o verde de "previsto" nem o âmbar do EQ.
  // Cada cor tem o seu par no tema claro. Os 12 pares foram escolhidos por cálculo (OKLab): o mais longe possível uns dos outros
  // e das cores de C, nos dois temas. A ordem alterna os matizes, para as primeiras medições nunca saírem parecidas.
  const PAR_CLARO = { '#3385ff': '#1d70ed', '#ff4733': '#c21300', '#ff33ff': '#da0bda', '#33ffff': '#009999', '#ff9466': '#a65430', '#c266ff': '#991ded', '#fc9cc2': '#ed1d70', '#af9cfc': '#461ded', '#33c2ff': '#006b99', '#ff66d1': '#a63083', '#e99cfc': '#8e30a6', '#33ff33': '#009900' };
  const COLORS = Object.keys(PAR_CLARO);
  const CORES_ANTES = ['#ff6b8b', '#7aa7ff', '#c792ea', '#5fd3c6', '#f0a6ca', '#b8c4ff', '#e8a87c', '#9ad1ff']; // automáticas até a 1.44: parecidas demais sem o traço
  const C = { target: '#e6e9ef', eq: '#f5c451', pred: '#4cc38a', coh: '#b9e03a', grid: '#262b35', gridMajor: '#343b48', gridMinor: '#1f242c', axis: '#9aa3b2', bg: '#16181d' };
  // Toda medição é uma linha contínua. A ativa é mais grossa e fica por cima; tracejado é só do que não foi medido (alvo, prevista, limites).
  const LINHA = { ativa: 3, outra: 1.8 };
  // Contorno da medição apontada na lista (st.hl), só enquanto o mouse está nela: halo da cor dela e uma borda clara (escura no tema claro). traca(cor, largura) desenha a curva uma vez
  const destaque = (traca, cor) => { traca(cor + '40', 10); traca('#e6e9ef', 4.8); traca(cor, 2.8); };
  const FONT = '"Segoe UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
  // Tema claro/escuro. Os gráficos são desenhados com as cores do tema escuro; no claro, ink() traduz cada cor:
  // cinzas têm a luminosidade invertida (fundo escuro → branco, texto claro → escuro) e cores de dados escurecem até L 42%,
  // para manter contraste sobre o branco. Assim nenhuma cor fixa no código de desenho precisa mudar.
  const isLight = () => document.documentElement.dataset.theme === 'light';
  const inkCache = new Map();
  function ink(c) {
    if (!isLight() || typeof c !== 'string' || c[0] !== '#') return c;
    let r = inkCache.get(c); if (r) return r;
    const par = PAR_CLARO[c.slice(0, 7).toLowerCase()]; if (par) { r = par + c.slice(7); inkCache.set(c, r); return r; }
    let h = c.slice(1); if (h.length <= 4) h = [...h].map(x => x + x).join('');
    const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255), a = h.length === 8 ? h.slice(6) : '';
    const mx = Math.max(...rgb), mn = Math.min(...rgb), L = (mx + mn) / 2, d = mx - mn, S = d ? d / (1 - Math.abs(2 * L - 1)) : 0;
    let H = 0; if (d) { const [R, G2, B] = rgb; H = mx === R ? ((G2 - B) / d) % 6 : mx === G2 ? (B - R) / d + 2 : (R - G2) / d + 4; H *= 60; if (H < 0) H += 360; }
    const cinza = d < 0.12; // pouca cor (fundo, grade, texto): inverte a luz; senão é cor de dado: escurece
    let L2 = cinza ? Math.min(0.97, Math.max(0.1, 1.04 - L)) : Math.min(L, 0.42), S2 = cinza ? S : Math.max(S, 0.6);
    const k = n => (n + H / 30) % 12, rgbDe = l => { const A2 = S2 * Math.min(l, 1 - l); return [0, 8, 4].map(n => l - A2 * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); };
    const lum = v => v.map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
    let out = rgbDe(L2);
    if (!cinza) while (lum(out) > 0.22 && L2 > 0.15) out = rgbDe(L2 -= 0.01); // contraste ≥ 3,3:1 sobre o fundo claro (WCAG 1.4.11)
    r = '#' + out.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('') + a;
    inkCache.set(c, r); return r;
  }
  function themeCanvas(ctx) { // passa toda cor do contexto 2D por ink()
    if (ctx.__ink) return; ctx.__ink = true;
    const proto = CanvasRenderingContext2D.prototype;
    for (const p of ['fillStyle', 'strokeStyle']) {
      const d = Object.getOwnPropertyDescriptor(proto, p);
      Object.defineProperty(ctx, p, { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, ink(v)); } });
    }
  }
  const menos = v => ((v < 0 ? '−' : '') + Math.abs(v)).replace('.', ','); // número na tela: menos tipográfico e vírgula
  // título dentro do gráfico com fundo, para não se misturar às curvas
  // na ampliação, o menu do gráfico fica no canto: o texto começa depois dele
  const titleW = ctx => { const t = ctx.canvas.parentElement.querySelector('.ctitle'); return t && t.offsetWidth ? t.offsetWidth + 10 : 0; };
  function chartTitle(ctx, text, x, y) {
    const dx = titleW(ctx); if (dx) { x += dx; y = Math.max(y, 22); }
    if (ctx.canvas.id === 'bottom') { const mx = ctx.canvas.clientWidth - x - 165, t0 = text; while (text.length > 12 && ctx.measureText(text).width > mx) text = t0.slice(0, text.length - 2).trimEnd() + '…'; } // à direita fica o seletor do gráfico
    const tw = ctx.measureText(text).width, al = ctx.textAlign;
    ctx.textAlign = 'left'; ctx.fillStyle = '#16181dd9'; ctx.fillRect(x - 4, y - 12, tw + 8, 16); ctx.fillStyle = C.axis; ctx.fillText(text, x, y); ctx.textAlign = al; // C.axis e não ctx.fillStyle: a cor lida do canvas já passou por ink()
  }

  // ---------------- Estado ----------------
  const st = {
    third: 'ir', // vista do gráfico extra da ampliação
    meas: [], active: null, activeBy: {}, cal: null, corr: null, house: null, filters: [], range: null,
    show: { meas: true, target: true, eq: true, pred: true, coh: true }, lockF: null,
    lower: 'ph', y: null, fileMode: null,
    audio: null, live: null, busy: false,
  };
  // Cor da próxima medição: a menos usada da paleta, para duas curvas só repetirem a cor depois da 12ª
  const corLivre = ms => { const usos = c => ms.filter(m => m.color === c).length; return COLORS.reduce((a, c) => usos(c) < usos(a) ? c : a); };
  function novasCores(ms) { for (const m of ms) if (CORES_ANTES.includes(m.color)) m.color = corLivre(ms); return ms; } // projetos antigos; cor escolhida pelo usuário fica
  const PRED_DASH = [18, 5]; // traço longo da curva prevista: ao lado da medição (contínua), a cor não basta (WCAG 1.4.1)

  // ---------------- Medição ativa de cada modo ----------------
  // st.active é a do modo na tela; a do outro modo fica em st.activeBy. Assim, medir uma via não troca a medição que o EQ de sala usa.
  const modeKey = () => st.mode === 'xover' ? 'xover' : 'room';
  const isXo = m => m.xoWay !== undefined || !!m.xoSum || !!(window.XO && XO.getState().xo.verifyId === m.id); // via ou soma do crossover
  // Uma via sozinha não é uma medição da sala: no modo Sala ela não entra no gráfico, na média nem nas "marcadas". A marca (m.visible) continua valendo nas Vias.
  const isVia = m => m.xoWay !== undefined, foraDaSala = m => isVia(m) && modeKey() === 'room', shown = m => m.visible && !foraDaSala(m);
  const naTela = m => m && (m.visible !== false || foraDaSala(m)) ? m : null; // a ativa também some do gráfico quando desmarcada
  function pickActive(mode, id) { // a guardada, se ainda existe; senão, uma do tipo certo
    const ult = fn => st.meas.filter(fn).pop(), m = st.meas.find(x => x.id === id)
      || (mode === 'room' ? st.meas.find(x => x.id === st.eqFor && !isXo(x)) || ult(x => !isXo(x)) : ult(isXo) || ult(() => true));
    return m ? m.id : null;
  }
  const allActive = () => ({ ...st.activeBy, [modeKey()]: st.active });
  // versões até a 1.37 guardavam uma só para os dois modos: se era uma via, não serve para a sala
  const readActive = d => d.activeBy ? { ...d.activeBy } : { xover: d.active, room: st.meas.some(m => m.id === d.active && !isXo(m)) ? d.active : null };

  // ---------------- Persistência ----------------
  const SETTINGS = ['procSel', 'micSel', 'dspState', 'outLvl', 'sig', 'sweepLen', 'reps', 'fftPow', 'avgT', 'winL', 'winR', 'smView', 'tType', 'tLevel', 'tAuto',
    'lfCut', 'lfSlope', 'hfCut', 'hfSlope', 'roomCurve', 'lfRise', 'lfRiseS', 'lfRiseE', 'hfFall', 'hfFallS', 'fLo', 'fHi', 'maxF', 'maxBoost',
    'overallBoost', 'maxCut', 'flat', 'smEq', 'eqFs', 'narrow', 'varyQ', 'allowLS', 'allowHS', 'cross',
    'cSnr', 'cThd', 'cRep', 'cCoh', 'cPos', 'cRefl', 'cRt', 'cC50', 'rD', 'envSel', 'qDef', 'rL', 'rW', 'rH', 'useW', 'noNull',
    'magAvg', 'cohBlank', 'liveSrc', 'avgType', 'tTol', 'phView', 'irView', 'irBand', 'irSch', 'rtaBand', 'rtaPeak', 'cmpNorm', 'keysOn', 'ovNames', 'ovLevel', 'cohAlertOn', 'smSq', 'smLvl', 'refGate', 'tFit', 'tFitAll', 'splW', 'splT', 'splRef', 'rgSom', 'rgHz', 'rgW', 'rgLvl', 'askName'];
  // ajustes que não existiam antes da 1.40: projeto antigo abre com o padrão, não com o que estava na tela
  const NOVOS = ['cC50', 'rD', 'envSel', 'qDef'], padrao = id => { const e = $(id); e.value = e.tagName === 'SELECT' ? ([...e.options].find(o => o.defaultSelected) || e.options[0]).value : e.defaultValue; };
  const val = id => { const e = $(id); return e.type === 'checkbox' ? e.checked : e.value; };
  const num = id => parseFloat($(id).value) || 0;
  function save() {
    stepsKick();
    try {
      const s = {}; SETTINGS.forEach(id => s[id] = val(id));
      localStorage.setItem('aeqm.settings', JSON.stringify(s));
      const typed = (k, v) => (v instanceof Float64Array || v instanceof Uint8Array) ? Array.from(v, x => Number.isFinite(x) ? +x.toPrecision(5) : 0) : v;
      localStorage.setItem('aeqm.data', JSON.stringify({ activeBy: allActive(),
        meas: st.meas.map(m => ({ ...m, db: Array.from(m.db, v => +v.toFixed(3)), ir: undefined })),
        active: st.active, cal: st.cal, corr: st.corr, house: st.house, filters: st.filters, range: st.range, eqBasis: st.eqBasis, eqFor: st.eqFor, projectName: st.projectName }, typed));
      draftOk('app', true);
    } catch (e) { console.warn('rascunho não gravado', e); draftOk('app', false); }
  }
  // Rascunho automático (no navegador) e arquivo do projeto. O rascunho não guarda o impulso e pode falhar por falta de espaço:
  // o cabeçalho mostra quando há algo que ainda não foi para o arquivo, e a falha do rascunho é avisada.
  const draft = { app: true, xo: true, saved: null, h: 0 };
  try { draft.saved = localStorage.getItem('aeqm.saved'); } catch (e) { /* sem acesso: conta como não salvo */ }
  const SO_TELA = new Set(['outLvl', 'sig', 'smView', 'avgT', 'phView', 'irView', 'irBand', 'irSch', 'rtaBand', 'rtaPeak', 'cmpNorm', 'keysOn', 'ovNames', 'ovLevel', 'cohAlertOn', 'liveSrc', 'splW', 'splT', 'splRef', 'rgSom', 'rgHz', 'rgW', 'rgLvl', 'askName']);
  const temTrabalho = () => !!(st.meas.length || st.filters.length);
  function workSig() { // resumo do que iria para o arquivo, sem o que só muda a tela; igual antes e depois de recarregar a página
    const s = SETTINGS.filter(id => !SO_TELA.has(id) && !(id === 'tLevel' && val('tAuto'))).map(id => val(id));
    const meas = st.meas.map(m => [String(m.id), m.name, m.color, m.note, m.off, m.dspState, m.dComp, m.lvlOff]);
    const t = JSON.stringify([s, meas, st.cal, st.corr, st.house, st.filters, st.range, st.eqBasis, window.XO ? XO.getState().xo : null],
      (k, v) => ArrayBuffer.isView(v) ? Array.from(v) : typeof v === 'number' ? +v.toPrecision(5) : v);
    let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0;
    return t.length + '-' + h;
  }
  const isDirty = () => temTrabalho() && workSig() !== draft.saved;
  function draftOk(k, ok) {
    const antes = draft.app && draft.xo; draft[k] = ok;
    // espera a mensagem da própria medição, para esta não ser coberta por ela
    if (antes && !ok) setTimeout(() => toast('O navegador não conseguiu guardar o rascunho automático (sem espaço ou bloqueado). Salve o projeto num arquivo para não perder o trabalho.', { err: true, act: ['Salvar projeto', () => $('btnSave').click()] }), 60);
    clearTimeout(draft.h); draft.h = setTimeout(syncDirty, 250);
  }
  function syncDirty() {
    const d = isDirty(), falha = d && !(draft.app && draft.xo), b = $('btnSave'), t = $('saveState');
    b.classList.toggle('dirty', d); b.classList.toggle('fail', falha);
    t.textContent = falha ? 'não salvo: rascunho automático parado' : d ? 'alterações não salvas' : ''; t.classList.toggle('fail', falha);
    t.title = falha ? 'O navegador não conseguiu guardar o rascunho. Se fechar agora, o trabalho recente se perde.' : 'O rascunho fica neste navegador, sem o impulso das medições. Salve o projeto para guardar tudo.';
    b.setAttribute('aria-label', 'Salvar' + (falha ? ' (não salvo: rascunho automático parado)' : d ? ' (há alterações não salvas)' : ''));
  }
  function markSaved(sig = workSig()) { draft.saved = sig; try { localStorage.setItem('aeqm.saved', sig); } catch (e) { /* vale até fechar */ } syncDirty(); }
  // só pergunta ao sair quando fechar perde trabalho de verdade
  window.addEventListener('beforeunload', e => { if (!(draft.app && draft.xo) && isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem('aeqm.settings') || '{}');
      for (const [k, v] of Object.entries(s)) { const e = $(k); if (!e) continue; if (e.type === 'checkbox') e.checked = v; else e.value = v; }
      const d = JSON.parse(localStorage.getItem('aeqm.data') || 'null');
      if (!('envSel' in s) && s.smEq === 'var' && !(d && d.meas && d.meas.length)) $('smEq').value = 'mid'; // sem trabalho em andamento: passa para o padrão novo
      if (d) { st.meas = novasCores(d.meas.map(m => ({ ...m, db: Float64Array.from(m.db) }))); st.active = d.active; st.cal = d.cal; st.corr = d.corr || null; st.house = d.house; st.range = d.range || null; st.filters = d.filters || []; st.eqBasis = d.eqBasis; st.eqFor = d.eqFor; st.projectName = d.projectName || ''; st.activeBy = readActive(d); st.active = pickActive('room', st.activeBy.room); }
    } catch (e) { /* ignora */ }
  }

  // ---------------- Utilidades ----------------
  // Aviso: 6 s na tela (8 s com "Desfazer"); erro fica até fechar. O tempo para enquanto o mouse ou o foco está no aviso.
  let undos = [], toastErr = false, toastDe = null;
  function toast(msg, { err = false, act = null } = {}) { // act: [texto, função], botão extra no aviso
    const t = $('toast'), m = $('toastMsg'); toastErr = err; m.setAttribute('role', err ? 'alert' : 'status'); m.textContent = msg;
    t.classList.toggle('err', err); t.classList.add('on'); $('toastUndo').hidden = !undos.length; toastTimer();
    const b = $('toastAct'); b.hidden = !act; b.textContent = act ? act[0] : ''; b.onclick = act ? () => { closeToast(); act[1](); } : null;
  }
  function toastTimer() { clearTimeout(toast.h); if (!toastErr) toast.h = setTimeout(closeToast, undos.length ? 8000 : 6000); }
  function closeToast() {
    const t = $('toast'), dentro = t.contains(document.activeElement); clearTimeout(toast.h); undos = []; toastErr = false;
    t.classList.remove('on'); $('toastMsg').textContent = ''; $('toastUndo').hidden = $('toastAct').hidden = true;
    if (dentro && toastDe && toastDe.isConnected) toastDe.focus();
  }
  // Exclusões seguidas se acumulam: "Desfazer" devolve todas, da última para a primeira
  function offerUndo(msg, fn) { undos.push(fn); toast(undos.length > 1 ? `${undos.length} itens excluídos.` : msg); }
  function runUndo() { const l = undos.reverse(); undos = []; const ok = l.map(f => f() !== false).every(Boolean); closeToast(); toast(ok ? 'Exclusão desfeita.' : 'Os filtros foram recalculados depois da exclusão: não dá para devolver o filtro antigo.'); }
  $('toastUndo').textContent = `Desfazer (${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'}Z)`;
  $('toastUndo').onclick = runUndo; $('toastX').onclick = closeToast;
  $('toast').addEventListener('mouseenter', () => clearTimeout(toast.h)); $('toast').addEventListener('mouseleave', () => $('toast').classList.contains('on') && toastTimer());
  $('toast').addEventListener('focusin', e => { clearTimeout(toast.h); if (!$('toast').contains(e.relatedTarget)) toastDe = e.relatedTarget; });
  $('toast').addEventListener('focusout', e => { if (!$('toast').contains(e.relatedTarget) && $('toast').classList.contains('on')) toastTimer(); });
  // Pergunta com botões nomeados, para quando "OK / Cancelar" seria ambíguo. botoes: [[valor, texto, classe]].
  // Devolve o valor do botão, ou null em Cancelar e Esc: null é sempre desistir, nunca uma resposta.
  function ask(titulo, texto, botoes) {
    const d = $('ask'), row = $('askBtns'); $('askTitle').textContent = titulo; $('askText').textContent = texto; row.innerHTML = '';
    return new Promise(res => {
      let r = null; d.onclose = () => res(r);
      for (const [v, t, c] of [...botoes, [null, 'Cancelar', '']]) { const b = document.createElement('button'); b.type = 'button'; b.className = c || ''; b.textContent = t; b.onclick = () => { r = v; d.close(); }; row.append(b); }
      d.showModal(); row.lastChild.focus(); // o foco começa em Cancelar: Enter sem ler não apaga nem responde nada
    });
  }
  $('ask').addEventListener('keydown', e => e.stopPropagation()); // os atalhos do app não valem com a pergunta aberta
  const setStatus = s => { $('status').textContent = s; $('status').title = s; };
  const ic = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`; // ícones do sprite em index.html
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const download = (name, data, type = 'text/plain') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  // frequência na tela, com vírgula. Arquivo exportado que outro programa lê usa ponto: não passe por aqui.
  const fmtHz = f => (f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + 'k' : f.toFixed(f < 100 ? 1 : 0).replace(/\.0$/, '')).replace('.', ',');
  const smoothArg = v => v === 'var' || v === 'mid' ? v : +v;
  const activeMeas = () => st.meas.find(m => m.id === st.active) || null;

  let calGrid = null;
  const calReset = () => { calGrid = null; qCache.clear(); };
  const micCal = () => st.cal ? D.resampleToGrid(st.cal.f, st.cal.v, G) : null;
  const corrOn = () => !!(st.corr && st.corr.on);
  function calCurve() { // o que se desconta das medições feitas aqui: microfone + correção tirada da conferência com o Smaart
    if (!st.cal && !corrOn()) return null;
    if (!calGrid) { const c = micCal(), k = corrOn() ? st.corr : null; calGrid = Float64Array.from(G, (_, i) => (c ? c[i] : 0) + (k ? k.v[i] + k.lvl : 0)); }
    return calGrid;
  }
  function rawDb(m) { const c = m.source === 'mic' ? micCal() : null; return c ? m.db.map((v, i) => v - c[i]) : m.db; } // sem a correção do Smaart
  function measDb(m) { // dados com calibração do microfone aplicada (só para medições feitas aqui)
    const c = m.source === 'mic' ? calCurve() : null;
    if (!c) return m.db;
    return m.db.map((v, i) => v - c[i]);
  }

  // ---------------- Qualidade ----------------
  function criteria(m) {
    return { fLo: m && m.xoRange ? m.xoRange[0] : num('fLo'), fHi: m && m.xoRange ? m.xoRange[1] : num('fHi'), minSnr: num('cSnr') || 30, maxThd: num('cThd') || 10, maxRep: num('cRep') || 1,
      cohThr: num('cCoh') || 0.7, cohWide: !(m && m.xoRange) && val('tType') !== 'sub', maxSpatial: num('cPos') || 5, reflDb: num('cRefl') || -10, maxRt: num('cRt') || 0.6, minC50: num('cC50'),
      calLoaded: !!st.cal, deviceLabel: (m && m.device) || '', via: !!(m && m.xoRange), room: { V: num('rL') * num('rW') * num('rH'), wall: num('rD') } };
  }
  const qCache = new Map();
  function quality(m) {
    if (!m) return null;
    const c = criteria(m), key = m.id + '|' + JSON.stringify(c);
    if (!qCache.has(key)) { if (qCache.size > 200) qCache.clear(); qCache.set(key, D.assess({ ...m, db: measDb(m) }, c, G)); }
    return qCache.get(key);
  }
  const SEV = { err: '✖', warn: '⚠', info: 'ℹ' };
  const scoreColor = v => v >= 75 ? 'var(--ok)' : v >= 50 ? 'var(--warn)' : 'var(--bad)';
  function renderQuality() {
    const P = $('qPanel'), m = activeMeas();
    if (!m) { P.innerHTML = '<div class="hint">Faça ou selecione uma medição.</div>'; return; }
    const a = quality(m), q = m.q || {};
    const cp = a.components, fmtV = (v, u) => v === null ? '—' : !isFinite(v) ? 'nenhuma' : `${Math.abs(v) < 10 ? v.toFixed(2).replace('.', ',') : v.toFixed(0)}${u ? ' ' + u : ''}`;
    let h = `<div class="score"><b style="color:${scoreColor(a.score)}">${a.score}</b><div>Índice de qualidade (heurístico) · ${a.rating}<span style="display:block">Não é probabilidade nem % de acerto: é uma nota de triagem.</span></div></div>
      <div class="hint">Como sai o número: 100 × (0,4 + 0,6 × cobertura) − 25 por erro − 7 por alerta = ${cp.base.toFixed(0)} − ${cp.errPen} (${cp.errors} erro${cp.errors === 1 ? '' : 's'}) − ${cp.warnPen} (${cp.warnings} alerta${cp.warnings === 1 ? '' : 's'})${cp.cohPen ? ` − ${cp.cohPen.toFixed(0)} (coerência baixa fora da faixa)` : ''} = <b>${a.score}</b>, limitado a 0–100. Cobertura = ${(cp.coverage * 100).toFixed(0)}% da faixa de ajuste com peso ≥ 0,5.</div>
      <table class="mini"><tr><th style="text-align:left">Critério verificável</th><th>Medido</th><th>Limite</th><th></th></tr>${a.criteria.map(c => `<tr><td style="text-align:left">${c.name}</td><td>${fmtV(c.value, c.unit)}</td><td>${c.limit.replace(".", ",")}${c.unit && c.value !== null ? ' ' + c.unit : ''}</td><td style="color:${c.ok === null ? 'var(--mut)' : c.ok ? 'var(--ok)' : 'var(--bad)'}">${c.ok === null ? 'não medido' : c.ok ? '✓' : '✖'}</td></tr>`).join('')}</table>`;
    if (m.source === 'demo' || m.source === 'file') h += `<div class="hint">${m.source === 'file' ? 'Medição importada' : 'Curva sintética'}: ${m.coh ? 'sem dados de SNR e distorção' : 'sem dados de SNR, distorção e coerência'} — a avaliação é parcial.</div>`;
    const dg = diag(m); if (dg && dg.items.length) h += `<button type="button" class="full${a.score < 75 ? ' pri' : ''}" data-diag="${m.id}">Como melhorar esta medição</button>`;
    h += a.findings.map(f => `<div class="fd ${f.sev}"><b>${SEV[f.sev]} ${f.title}</b><small>${f.detail}</small></div>`).join('') || '<div class="fd info"><b>Nenhum problema encontrado</b></div>';
    if (q.rt && q.rt.length) {
      h += '<table class="mini"><tr><th>Oitava</th>' + q.rt.map(b => `<th>${b.f >= 1000 ? b.f / 1000 + 'k' : b.f}</th>`).join('') + '</tr>'
        + '<tr><td>RT60 (s)</td>' + q.rt.map(b => `<td>${b.t20 ? b.t20.toFixed(2).replace('.', ',') : '—'}</td>`).join('') + '</tr>'
        + '<tr><td>EDT (s)</td>' + q.rt.map(b => `<td>${b.edt ? b.edt.toFixed(2).replace('.', ',') : '—'}</td>`).join('') + '</tr>'
        + '<tr><td>C50 (dB)</td>' + q.rt.map(b => `<td>${isFinite(b.c50) ? b.c50.toFixed(0) : '—'}</td>`).join('') + '</tr></table>';
    }
    if (Number.isFinite(q.sti)) { const s = q.sti, nota = s >= 0.75 ? 'excelente' : s >= 0.6 ? 'boa' : s >= 0.45 ? 'razoável' : s >= 0.3 ? 'fraca' : 'ruim';
      h += `<div class="hint">Inteligibilidade da fala (STI estimado pelo impulso): <b>${s.toFixed(2).replace('.', ',')}</b> · ${nota}. Considera só a reverberação e os ecos; ruído do ambiente e nível da voz não entram, então na prática pode ser pior.</div>`; }
    const L = num('rL'), W = num('rW'), H = num('rH');
    if (L > 0 || W > 0 || H > 0) {
      const modes = D.roomModes(L, W, H, 300);
      h += `<div class="hint">Modos axiais até 300 Hz (C=comprimento, L=largura, A=altura): ${modes.map(md => `${md.f.toFixed(0)}${md.dim}${md.n}`).join(' · ')}</div>`;
      const mid = (q.rt || []).filter(b => b.f >= 250 && b.f <= 1000 && b.t20).map(b => b.t20);
      if (L * W * H > 0 && mid.length) { const t = mid.reduce((x, y) => x + y) / mid.length; h += `<div class="hint">Volume ${(L * W * H).toFixed(1).replace('.', ',')} m³ · frequência de Schroeder ≈ ${Math.round(2000 * Math.sqrt(t / (L * W * H)))} Hz</div>`; }
    }
    P.innerHTML = h;
  }

  // ---------------- Curva-alvo ----------------
  function idxRange(lo, hi) { let a = G.findIndex(f => f >= lo); if (a < 0) a = 0; let b = G.length - 1; while (b > 0 && G[b] > hi) b--; return [a, b]; }
  function targetOpts() {
    const t = val('tType');
    return {
      lfCut: t === 'bass' ? (num('lfCut') || 80) : num('lfCut'), lfSlope: +val('lfSlope'),
      hfCut: t === 'sub' ? (num('hfCut') || 120) : num('hfCut'), hfSlope: +val('hfSlope'),
      lfRise: val('roomCurve') ? { gain: num('lfRise'), start: num('lfRiseS') || 25, end: num('lfRiseE') || 150 } : null,
      hfFall: val('roomCurve') ? { slope: num('hfFall'), start: num('hfFallS') || 1000 } : null,
      house: st.house,
    };
  }
  function computeTarget(m) {
    const shape = D.targetShape(targetOpts(), G);
    if (m && val('tAuto')) {
      const sm = D.smooth(measDb(m), smoothArg(val('smEq')), G);
      const [a, b] = idxRange(Math.max(num('fLo'), 20), Math.min(num('fHi'), 20000));
      $('tLevel').value = D.autoLevel(sm, shape, a, b).toFixed(1);
    }
    const lvl = num('tLevel');
    return shape.map(v => v + lvl);
  }

  // Ambientes: preenchem os campos do alvo e os limites. rise: [dB, de Hz, até Hz] · fall: [dB/oit, a partir de Hz] · rt: RT60 máx. · c50: mínimo (0 = não avaliar)
  // Os marcados com ap vêm das curvas da apostila de alinhamento (p. 11 e 12), aproximadas pelos campos do app (erro de até 0,4 dB; Olive, 0,7).
  const ENVS = {
    home: { n: 'Casa / home theater', rise: [6, 63, 300], fall: [0.9, 1000], rt: 0.6, c50: 0, ap: 1 },
    olive: { n: 'Casa, preferência média (Olive)', rise: [6.5, 50, 200], fall: [0.7, 1000], rt: 0.6, c50: 0, ap: 1 },
    cine: { n: 'Cinema (curva X)', rise: [0, 25, 150], fall: [3, 2000], rt: 0.8, c50: 0, t: 'Plana até 2 kHz e queda de 3 dB por oitava. Aproximação: confira a norma e o manual do processador de cinema.' },
    pa: { n: 'PA / show', rise: [6, 63, 300], fall: [1.4, 1500], rt: 1.5, c50: 0, ap: 1 },
    pag: { n: 'PA / show, mais grave', rise: [8, 50, 300], fall: [1.2, 1500], rt: 1.5, c50: 0, ap: 1 },
    igm: { n: 'Igreja com música', rise: [3, 63, 250], fall: [1, 2000], rt: 1.5, c50: 3, ap: 1 },
    igf: { n: 'Igreja, só fala', rise: [0, 63, 250], fall: [1, 2000], rt: 1, c50: 3, t: 'Sugestão do app: como a igreja com música, sem reforço de graves.' },
    ar: { n: 'Campo aberto', rise: [6, 63, 300], fall: [0.3, 2000], rt: 1.5, c50: 0, t: 'Sugestão do app: graves de PA e agudos quase planos. De longe, o ar atenua os agudos; não tente compensar tudo.' },
  };
  const envOf = () => ENVS[val('envSel')] || null;
  $('envSel').innerHTML = '<option value="" selected>Personalizado</option>' + Object.entries(ENVS).map(([k, e]) => `<option value="${k}">${e.n}</option>`).join('');
  function envInfo() {
    const e = envOf(), v = x => String(x).replace('.', ',');
    putText($('envInfo'), !e ? 'Escolha um ambiente para preencher o alvo, ou ajuste os campos.' : `${e.rise[0] ? `Graves +${v(e.rise[0])} dB` : 'Sem reforço de graves'}, agudos −${v(e.fall[0])} dB por oitava a partir de ${v(e.fall[1] / 1000)} kHz. ${e.t ? e.t + ' ' : ''}É um ponto de partida: ajuste ouvindo.`);
  }
  function applyEnv() {
    const e = envOf(); if (e) {
      $('roomCurve').checked = true; [['lfRise', e.rise[0]], ['lfRiseS', e.rise[1]], ['lfRiseE', e.rise[2]], ['hfFall', e.fall[0]], ['hfFallS', e.fall[1]], ['cRt', e.rt], ['cC50', e.c50], ['tTol', 3]].forEach(([id, v]) => $(id).value = v);
      const m = activeMeas(); if (m && val('tFit')) applyFit(m);
      const av = [st.house && 'A house curve carregada continua somada ao alvo.', st.filters.some(f => f.auto) && 'O alvo mudou: calcule os filtros de novo.'].filter(Boolean); if (av.length) toast(av.join(' '));
    }
    st.y = null; envInfo(); redraw(); save();
  }

  // Alvo calculado pela medição: preenche os campos da curva-alvo (o usuário vê e pode mudar ou desfazer)
  const FIT_IDS = ['tLevel', 'tAuto', 'lfCut', 'lfSlope', 'hfCut', 'hfSlope', 'hfFall'], FIT_WHY = {
    sub: 'a medição só tem graves. Se for um subwoofer, mude o Tipo para Subwoofer.', via: 'a medição não cobre a faixa completa. Isto vale para o sistema inteiro, não para uma via.',
    curta: 'sobra pouca faixa útil.', confianca: 'a medição tem pouca faixa confiável. Veja o índice de qualidade e meça de novo.', vazia: 'a medição não tem dados.' };
  function applyFit(m) { // devolve true se calculou
    const box = $('fitInfo'), say = t => { box.textContent = t; return false; };
    if (!m) return say('Selecione ou faça uma medição primeiro.');
    if (m.xoRange) return say('Nível não calculado: ' + FIT_WHY.via);
    const all = val('tFitAll'), r = D.fitTarget(measDb(m), { type: val('tType'), levelOnly: !all, keepFall: !!envOf() && val('roomCurve'), room: val('roomCurve'), opts: targetOpts(), weight: quality(m).weight }, G);
    if (!r.ok) return say('Nível não calculado: ' + FIT_WHY[r.why]);
    st.fitOld ||= Object.fromEntries(FIT_IDS.map(id => [id, val(id)]));
    $('tAuto').checked = false; $('tLevel').value = r.level; $('btnFitUndo').hidden = false;
    if (!all) { box.textContent = `Nível calculado por "${m.name}": ${menos(r.level.toFixed(1)).replace('.', ',')} dB. O formato do alvo não mudou.`; return true; }
    $('lfCut').value = r.lfCut; if (r.lfCut) $('lfSlope').value = String(r.lfSlope);
    if (r.hfCut || val('tType') !== 'sub') $('hfCut').value = r.hfCut; if (r.hfCut) $('hfSlope').value = String(r.hfSlope);
    if (r.hfFall !== null) $('hfFall').value = r.hfFall;
    const v = (x, d = 1) => menos(+x.toFixed(d)).replace('.', ','), cut = (f, s) => `${fmtHz(f).replace('.', ',')} Hz (${s} dB/oit)`;
    box.textContent = `Calculado por "${m.name}": nível ${v(r.level)} dB`
      + (r.hfFall !== null ? `, agudos −${v(r.hfFall)} dB/oit` : '') + '. ' + (envOf() ? 'Graves e agudos seguem o ambiente escolhido. ' : '')
      + (r.lfCut ? `A caixa desce até ${cut(r.lfCut, r.lfSlope)}. ` : '') + (r.hfCut ? `Nos agudos, vai até ${cut(r.hfCut, r.hfSlope)}. ` : '')
      + (!envOf() && val('roomCurve') && num('lfRise') ? `O reforço de graves (${v(num('lfRise'))} dB) é escolha sua e não mudou. ` : '') + (st.house ? 'Formato da house curve mantido. ' : '')
      + (r.clamped.includes('fall') ? 'Os agudos caem mais que o limite de 1,5 dB/oitava: confira a caixa, a mira e o microfone.' : '');
    return true;
  }

  // ---------------- Gráfico ----------------
  function setupCanvas(cv) {
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); themeCanvas(ctx);
    return { ctx, w: r.width, h: r.height };
  }
  const PAD = { l: 50, r: 14, t: 10, b: 22 };
  function freqAxes(ctx, w, h, y0, y1, yStep, yLabel = v => menos(+v.toFixed(0)), unit = 'dB') {
    const X = f => PAD.l + Math.log(f / 20) / Math.log(1000) * (w - PAD.l - PAD.r);
    const Y = v => PAD.t + (y1 - v) / (y1 - y0) * (h - PAD.t - PAD.b);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    ctx.font = '11px ' + FONT; ctx.lineWidth = 1;
    for (const f of [20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 20000]) {
      const major = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].includes(f);
      ctx.strokeStyle = major ? C.gridMajor : C.gridMinor; ctx.beginPath(); ctx.moveTo(X(f), PAD.t); ctx.lineTo(X(f), h - PAD.b); ctx.stroke();
      if (major) { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText(f < 1000 ? String(f) : f / 1000 + 'k', X(f), h - 6); }
    }
    const vTop = Math.floor(y1 / yStep) * yStep;
    for (let v = Math.ceil(y0 / yStep) * yStep; v <= y1; v += yStep) {
      ctx.strokeStyle = v === 0 && unit === 'dB' ? C.gridMajor : C.grid; ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(w - PAD.r, Y(v)); ctx.stroke();
      ctx.fillStyle = C.axis; ctx.textAlign = 'right'; ctx.fillText(yLabel(v) + (v === vTop && unit ? ' ' + unit : ''), PAD.l - 6, Y(v) + 4);
    }
    ctx.textAlign = 'right'; ctx.fillStyle = C.axis; ctx.fillText('Hz', PAD.l - 18, h - 6);
    return { X, Y };
  }
  function curve(ctx, X, Y, data, color, width = 1.5, dash = null, fLo = 20, fHi = 20000) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); let started = false;
    for (let i = 0; i < G.length; i++) {
      const f = G[i]; if (f < fLo || f > fHi || !isFinite(data[i])) continue;
      const x = X(f), y = Y(data[i]);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.restore();
  }

  // Medição feita com os filtros da tabela já programados: a previsão não soma o EQ outra vez
  const eqSig = fl => JSON.stringify((fl || []).filter(f => f.enabled !== false).map(f => [f.type, f.fc.toFixed(1), f.gain.toFixed(1), f.q.toFixed(2)]));
  const eqIn = m => !!(m && m.eqOn && st.filters.length && eqSig(m.eqOn) === eqSig(st.filters));
  const eqPred = m => eqIn(m) ? new Float64Array(G.length) : D.eqDb(st.filters, +val('eqFs'), G);
  const markEq = (m, fl = st.filters) => { m.eqOn = fl.filter(f => f.enabled !== false).map(f => ({ ...f })); m.dspState = 'app'; };
  let lastTop = null;
  function drawTop() {
    if (st.mode === 'xover' && window.XO) return window.XO.drawTop();
    const { ctx, w, h } = setupCanvas($('top'));
    const m = activeMeas(), target = computeTarget(m);
    const sv = smoothArg(val('smView'));
    if (!st.y) { const c = num('tLevel'); st.y = [c - 35, c + 20]; }
    const [y0, y1] = st.y;
    const { X, Y } = freqAxes(ctx, w, h, y0, y1, (y1 - y0) > 60 ? 10 : 5);
    const eq = D.eqDb(st.filters, +val('eqFs'), G);
    const series = {};
    if (st.range) { ctx.fillStyle = '#3da9fc12'; ctx.fillRect(X(st.range[0]), PAD.t, X(st.range[1]) - X(st.range[0]), h - PAD.t - PAD.b); }
    let temNulo = false, temFraca = false;
    if (m) { // trechos de baixa confiança (vermelho) e cancelamentos (roxo)
      const a = quality(m);
      for (let i = 0; i < G.length - 1; i++) {
        if (G[i] < 20 || G[i] > 20000) continue;
        const x0 = X(G[i]), x1 = X(G[i + 1]) + 0.5;
        if (a.noBoost[i]) { temNulo = true; ctx.fillStyle = '#a78bfa30'; ctx.fillRect(x0, PAD.t, x1 - x0, h - PAD.t - PAD.b); }
        else if (a.weight[i] < 0.5) { temFraca = true; ctx.fillStyle = `rgba(242,85,90,${0.28 * (1 - a.weight[i] / 0.5)})`; ctx.fillRect(x0, PAD.t, x1 - x0, h - PAD.t - PAD.b); }
      }
    }
    const tol = Math.max(0, num('tTol')); // faixa de tolerância em volta do alvo
    if (st.show.target && tol) {
      const on = G.map((f, i) => i).filter(i => G[i] >= 20 && G[i] <= 20000); ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, PAD.t, w - PAD.l - PAD.r, h - PAD.t - PAD.b); ctx.clip(); ctx.beginPath();
      on.forEach((i, k) => ctx[k ? 'lineTo' : 'moveTo'](X(G[i]), Y(target[i] + tol))); Array.from(on).reverse().forEach(i => ctx.lineTo(X(G[i]), Y(target[i] - tol)));
      ctx.closePath(); ctx.fillStyle = isLight() ? '#1a1d2314' : '#e6e9ef14'; ctx.fill(); ctx.restore();
    }
    const cohTop = st.live ? st.live.coh : m && m.coh; // coerência no quarto de cima do gráfico (0 a 1)
    if (st.show.coh && cohTop) {
      const hq = (h - PAD.t - PAD.b) / 4, Yc = v => PAD.t + (1 - v) * hq, bl = num('cohBlank');
      ctx.strokeStyle = C.gridMajor; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(PAD.l, Yc(0)); ctx.lineTo(w - PAD.r, Yc(0)); ctx.stroke(); ctx.setLineDash([]);
      curve(ctx, X, Yc, cohTop, C.coh + 'cc', 1.4); if (bl > 0) { ctx.strokeStyle = C.coh + '66'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(PAD.l, Yc(bl)); ctx.lineTo(w - PAD.r, Yc(bl)); ctx.stroke(); ctx.setLineDash([]); }
    }
    series.o = [];
    if (st.show.meas) for (const mm of st.meas) if (shown(mm) && mm.id !== st.active) {
      const off = ovOff(mm, m), v = D.smooth(measDb(mm), sv, G).map(x => x + off); series.o.push({ id: mm.id, name: mm.name, color: mm.color, v, off }); curve(ctx, X, Y, blank(v, mm.coh), mm.color, LINHA.outra);
    }
    const mSm = m ? D.smooth(measDb(m), sv, G).map(v => v + manOff(m)) : null;
    if (naTela(m) && st.show.meas) { series.m = mSm; curve(ctx, X, Y, blank(mSm, m.coh), m.color, LINHA.ativa); }
    const ap = st.hl && [...(series.m ? [{ id: m.id, v: mSm }] : []), ...series.o].find(c => c.id === st.hl); // apontada na lista: contorno, por cima das outras
    if (ap) { const x = st.meas.find(q => q.id === ap.id), v = blank(ap.v, x.coh); destaque((c, l) => curve(ctx, X, Y, v, c, l), x.color); }
    const al = cohCheck(); // faixa âmbar no pé do gráfico onde a coerência está abaixo do limite
    if (al) { ctx.fillStyle = '#f5a524'; for (let i = 0; i < G.length - 1; i++) if (al.bad[i]) ctx.fillRect(X(G[i]), h - PAD.b - 4, X(G[i + 1]) - X(G[i]) + 0.5, 4); }
    if (st.show.target) { series.t = target; curve(ctx, X, Y, target, C.target, 1.5, [6, 4]); }
    if (st.show.eq && st.filters.length) { const lvl = num('tLevel'); series.e = eq.map(v => v + lvl); curve(ctx, X, Y, series.e, C.eq, 1.5); }
    if (st.show.pred && m && st.filters.length && !eqIn(m)) { series.p = mSm.map((v, i) => v + eq[i]); curve(ctx, X, Y, series.p, C.pred, 2, PRED_DASH); }
    if (st.live) {
      const L = st.live;
      if (L.tf) {
        series.l = L.tf; ctx.lineWidth = 2; const bl = num('cohBlank');
        for (let i = 1; i < G.length; i++) { if (G[i - 1] < 20 || G[i] > 19000 || (L.coh && L.coh[i] < bl)) continue; const c = L.coh ? Math.max(0.12, Math.min(1, L.coh[i])) : 1;
          ctx.strokeStyle = `rgba(${liveRgb()},${c.toFixed(2)})`; ctx.beginPath(); ctx.moveTo(X(G[i - 1]), Y(L.tf[i - 1])); ctx.lineTo(X(G[i]), Y(L.tf[i])); ctx.stroke(); }
      }
      let cm = 0, n = 0; if (L.coh) G.forEach((f, i) => { if (f > 100 && f < 10000) { cm += L.coh[i]; n++; } });
      const blink = Math.floor(performance.now() / 600) % 2, txt = `● TEMPO REAL · ${srcName(L.kind)}${!L.hasRef ? ' · sem referência: só RTA e espectrograma' : L.lag !== null && st.audio ? ` · atraso ${(L.lag / st.audio.fs * 1000).toFixed(2).replace('.', ',')} ms${val('dlyTrack') ? ' (seguindo)' : ''}` : ' · procurando atraso…'}${n ? ` · coerência média ${(cm / n).toFixed(2).replace('.', ',')}` : ''}${L.quiet > 0.1 ? ` · ${Math.round(L.quiet * 100)}% da faixa sem sinal agora` : ''}`;
      ctx.font = 'bold 12px ' + FONT; const tw = ctx.measureText(txt).width + 14, ly = h - PAD.b - 24 - ($('bandKey').hidden ? 0 : 22); // embaixo: em cima ficam a legenda e a coerência
      ctx.fillStyle = '#16181de6'; ctx.fillRect(PAD.l + 6, ly, tw, 20); ctx.fillStyle = blink ? '#f25f5c' : '#ff8a87'; ctx.textAlign = 'left'; ctx.fillText(txt, PAD.l + 13, ly + 14);
    }
    $('emptyTop').hidden = !!(m || st.live); bandKey(temNulo, temFraca, !!st.range && !!m);
    const sw = $('legend').querySelector('[data-k="meas"] + i'); if (sw) sw.style.setProperty('--c', ink(m ? m.color : COLORS[0]));
    lastTop = { X, Y, series, w, h, target, m: mSm }; renderNames(m); renderSide(); placeLock(); bigRead(st.curF ?? null);
  }
  // "Igualar níveis": desloca as outras curvas para a altura medida da ativa, e soma o ajuste de cada uma (média de 200 Hz a 8 kHz; sub: 30 a 120 Hz). Só na tela.
  const manOff = m => m && Number.isFinite(m.off) ? m.off : 0; // ajuste em dB (arrastando a curva ou nos detalhes da medição): só desloca o desenho
  function ovOff(mm, m) {
    if (!val('ovLevel') || !m || mm === m) return manOff(mm);
    const [a, b] = val('tType') === 'sub' ? [gi(30), gi(120)] : [gi(200), gi(8000)], x = measDb(m), y = measDb(mm); let s = 0; for (let i = a; i <= b; i++) s += x[i] - y[i]; return s / (b - a + 1) + manOff(mm);
  }
  // Nomes das curvas sobrepostas, com o valor de cada uma na frequência do cursor
  function renderNames(m) {
    const el = $('ovList'), s = lastTop.series, rows = [...(s.m ? [{ id: m.id, name: m.name, color: m.color, v: s.m, off: manOff(m), on: true }] : []), ...s.o];
    st.names = rows; el.hidden = !val('ovNames') || rows.length < 2; if (el.hidden) return;
    const nMax = Math.max(2, Math.min(12, Math.floor((lastTop.h - 150) / 18))); // cabe abaixo da legenda
    const key = JSON.stringify([nMax, isLight(), rows.map(r => [r.name, r.color, r.off.toFixed(1)])]); if (el.dataset.key === key) return; el.dataset.key = key;
    el.replaceChildren(...rows.slice(0, nMax).map(r => { const d = document.createElement('div'), i = document.createElement('i'), n = document.createElement('span'), v = document.createElement('b'); i.innerHTML = `<svg width="30" height="4" aria-hidden="true"><path d="M0 2H30" stroke="${ink(r.color)}" stroke-width="${r.on ? 4 : 2.5}"/></svg>`; n.textContent = r.name + (Math.abs(r.off) >= 0.05 ? ` (${r.off > 0 ? '+' : '−'}${Math.abs(r.off).toFixed(1).replace('.', ',')} dB)` : ''); if (r.on) d.className = 'on'; d.append(i, n, v); return d; }));
    if (rows.length > nMax) { const d = document.createElement('div'); d.textContent = `e mais ${rows.length - nMax}`; el.append(d); }
  }
  // Aviso de coerência baixa: no tempo real (revisto a cada 2 s, para não piscar) e na medição ativa que tenha coerência
  const COH_CAUSE = { delay: 'Cai para os agudos: confira o atraso (Delay finder).', low: 'Pior nos graves: aumente o nível, use média mais lenta e procure ruído de fundo.', sala: 'O atraso está certo: é distância, reverberação ou ruído. Aproxime o microfone ou meça com Sweep.', all: 'Baixa em quase tudo: confira o atraso, o cabo de referência e o nível.', part: 'Pode ser ruído, reverberação ou cancelamento. Não decida EQ por esses trechos.' };
  const cohThr = () => num('cCoh') || 0.7, cohOf = m => m && m.coh ? D.cohAlert(m.coh, cohThr(), G, 40, 16000, m.phase) : null;
  const cohBands = al => al.bands.slice(0, 3).map(b => b.replace(/\./g, ',')).join('; ') + (al.bands.length > 3 ? ` e mais ${al.bands.length - 3}` : '') || 'trechos estreitos';
  let cohT = 0;
  function cohCheck() {
    const L = st.live, m = activeMeas(), el = $('cohWarn');
    const al = !val('cohAlertOn') ? null : L ? (L.hasRef && L.n > 8 && L.coh ? D.cohAlert(L.coh, cohThr(), G, 40, 16000, L.phRaw) : null) : st.show.meas ? cohOf(m) : null;
    if (!L || performance.now() - cohT > 2000) { cohT = performance.now();
      el.hidden = !al; if (al) { el.className = 'cohwarn room-only ' + al.level; putText(el, `⚠ ${L ? 'Coerência baixa' : `Coerência baixa em "${m.name}"`}: ${cohBands(al)} (limite ${String(cohThr()).replace('.', ',')}). ${COH_CAUSE[al.cause]}`); } }
    return al;
  }
  // some com os trechos em que a coerência fica abaixo do limite escolhido (medições sem coerência aparecem inteiras)
  const blank = (db, coh) => { const t = num('cohBlank'); return t > 0 && coh ? db.map((v, i) => coh[i] < t ? NaN : v) : db; };
  const liveRgb = () => isLight() ? '26,29,35' : '255,255,255'; // curva do tempo real: branca no escuro, quase preta no claro
  const SRC = { pink: 'ruído rosa', file: 'música', none: 'sinal externo' }, srcName = k => SRC[k] || SRC.pink;

  // fase complexa disponível para a medição (sweep do app ou arquivo com fase: m.cx; captura do tempo real: m.phase)
  const phaseOf = m => m && (m.cx || m.phase) ? (m.cx || m.phase) : null;
  // atraso de grupo ou fase desdobrada, para as mesmas medições do gráfico de fase
  function drawPhaseAlt(ctx, w, h, m, mode) {
    const sv = smoothArg(val('smView')) || 24, F0 = 1000, rows = [], bl = num('cohBlank');
    const eqOn = !eqIn(m) && st.filters.some(f => f.enabled !== false), FS = +val('eqFs');
    const calc = (cx, db, coh) => { // sem sinal útil (40 dB abaixo do máximo) ou coerência baixa: não desenha
      const s = D.smoothCx(cx.re, cx.im, sv, G); let mx = -1e9; G.forEach((f, i) => { if (f >= 20 && f <= 20000) mx = Math.max(mx, db[i]); });
      const v = mode === 'gd' ? D.groupDelay(s, 6, G) : D.unwrapPhase(s, F0, G); return v.map((x, i) => db[i] < mx - 40 || (coh && coh[i] < Math.max(bl, 0)) ? NaN : x);
    };
    for (const mm of st.meas) { if (!shown(mm) || mm === m) continue; const p = phaseOf(mm); if (p) rows.push([mm.name, calc(p, D.cxDb(p.re, p.im), mm.coh), mm.color, 1.5]); }
    const p = phaseOf(naTela(m));
    if (p) { const db = D.cxDb(p.re, p.im); rows.push([m.name, calc(p, db, m.coh), m.color, 2.6]);
      if (eqOn && st.show.pred) { const f = D.sectionsCx(st.filters.filter(x => x.enabled !== false).map(x => D.bq(x, FS)), FS, G);
        rows.push(['prevista', calc({ re: p.re.map((r, i) => r * f.re[i] - p.im[i] * f.im[i]), im: p.re.map((r, i) => r * f.im[i] + p.im[i] * f.re[i]) }, db, m.coh), C.pred, 1.4, PRED_DASH]); } }
    if (st.live && st.live.phRaw) rows.push(['tempo real', calc(st.live.phRaw, st.live.tf, st.live.coh), '#ffffff', 1.8]);
    const main = rows.filter(r => r[3] > 1.5), vals = []; for (const r of main.length ? main : rows) r[1].forEach((v, i) => { if (G[i] >= 30 && G[i] <= 16000 && isFinite(v)) vals.push(v); });
    vals.sort((a, b) => a - b); const q = t => vals.length ? vals[Math.floor(t * (vals.length - 1))] : 0, gd = mode === 'gd', step = v => [0.5, 1, 2, 5, 10, 20, 50, 100].find(s => v / s <= 9) || 200;
    const lo = gd ? Math.min(-2, q(0.02) - 1) : Math.floor(Math.min(-180, q(0.01)) / 180) * 180, hi = gd ? Math.max(5, q(0.97) * 1.15) : Math.ceil(Math.max(180, q(0.99)) / 180) * 180;
    const { X, Y } = freqAxes(ctx, w, h, lo, hi, gd ? step(hi - lo) : Math.max(90, Math.ceil((hi - lo) / 8 / 90) * 90), v => menos(+v.toFixed(1)) + (gd ? '' : '°'), gd ? 'ms' : '');
    ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, PAD.t, w - PAD.l - PAD.r, h - PAD.t - PAD.b); ctx.clip();
    for (const [, v, c, lw, dash] of rows) curve(ctx, X, Y, v, c, lw, dash || null); ctx.restore();
    ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis;
    chartTitle(ctx, gd ? 'Atraso de grupo: quanto cada faixa chega depois da referência' : 'Fase desdobrada, ancorada em 1 kHz', PAD.l + 4, 16);
    if (!rows.length) { ctx.textAlign = 'center'; ctx.fillStyle = C.axis; ctx.fillText('Precisa de uma medição com fase (sweep ou captura do tempo real).', w / 2, h / 2); }
    lowRead = i => rows.slice(-3).filter(r => isFinite(r[1][i])).map(r => `${r[0]} ${r[1][i].toFixed(gd ? 2 : 0).replace('.', ',')}${gd ? ' ms' : '°'}`).join(' · ');
  }
  function drawPhase(ctx, w, h, m) {
    if (val('phView') !== 'wrap') return drawPhaseAlt(ctx, w, h, m, val('phView'));
    const { X, Y } = freqAxes(ctx, w, h, -180, 180, 45, v => menos(v) + '°', '');
    ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis;
    const sv = smoothArg(val('smView')), eqOn = st.filters.some(f => f.enabled !== false);
    const plot = (cx, mag, color, width, dash, alphaOf, coh) => { // fase embrulhada; some onde a magnitude está 40 dB abaixo do máximo (sem sinal útil)
      let mx = -1e9; for (let i = 0; i < G.length; i++) if (G[i] >= 20 && G[i] <= 20000) mx = Math.max(mx, mag[i]);
      ctx.lineWidth = width; ctx.setLineDash(dash || []); let prev = null;
      if (!alphaOf) { ctx.strokeStyle = color; ctx.beginPath(); } // um traçado só: por segmentos, o tracejado não aparecia
      for (let i = 1; i < G.length; i++) {
        if (G[i - 1] < 20 || G[i] > 20000 || mag[i] < mx - 40 || (coh && coh[i] < num('cohBlank'))) { prev = null; continue; }
        const ph = Math.atan2(cx.im[i], cx.re[i]) * 180 / Math.PI;
        const liga = prev !== null && Math.abs(ph - prev) < 180;
        if (!alphaOf) ctx[liga ? 'lineTo' : 'moveTo'](X(G[i]), Y(ph));
        else if (liga) { ctx.strokeStyle = color.replace('A', alphaOf(i).toFixed(2)); ctx.beginPath(); ctx.moveTo(X(G[i - 1]), Y(prev)); ctx.lineTo(X(G[i]), Y(ph)); ctx.stroke(); }
        prev = ph;
      }
      if (!alphaOf) ctx.stroke();
      ctx.setLineDash([]);
    };
    const sm = cx => sv ? D.smoothCx(cx.re, cx.im, sv, G) : cx;
    let drawn = 0;
    for (const mm of st.meas) { if (!shown(mm) || mm === m) continue; const p = phaseOf(mm); if (!p) continue; plot(sm(p), D.cxDb(p.re, p.im), mm.color, 1.5, null, null, mm.coh); drawn++; }
    const p = phaseOf(naTela(m));
    if (p) {
      const s = sm(p); plot(s, D.cxDb(p.re, p.im), m.color, LINHA.ativa, null, null, m.coh); drawn++;
      lowRead = i => `fase ${menos(Math.round(Math.atan2(s.im[i], s.re[i]) * 180 / Math.PI))}°`;
      if (eqOn && st.show.pred) { // fase prevista com o EQ: soma a fase dos filtros (biquads) à fase medida
        const F = D.sectionsCx(st.filters.filter(f => f.enabled !== false).map(f => D.bq(f, +val('eqFs'))), +val('eqFs'), G);
        const pr = { re: s.re.map((r, i) => r * F.re[i] - s.im[i] * F.im[i]), im: s.re.map((r, i) => r * F.im[i] + s.im[i] * F.re[i]) };
        plot(pr, D.cxDb(p.re, p.im), C.pred, 1.4, PRED_DASH);
      }
    }
    const ap = st.meas.find(x => x.id === st.hl && (x === m ? naTela(m) : shown(x))), pa = ap && phaseOf(ap); if (pa) { const s = sm(pa), mag = D.cxDb(pa.re, pa.im); destaque((c, l) => plot(s, mag, c, l, null, null, ap.coh), ap.color); }
    if (st.live && st.live.ph) { const L = st.live; plot(L.ph, L.tf, `rgba(${liveRgb()},A)`, 1.8, null, i => L.coh ? Math.max(0.12, Math.min(1, L.coh[i])) : 1, L.coh); drawn++; lowRead = i => `fase ${menos(Math.round(Math.atan2(L.ph.im[i], L.ph.re[i]) * 180 / Math.PI))}°`; }
    const title = st.live ? 'Fase em tempo real (referência: atraso do Delay finder) — mais apagada onde a coerência é baixa'
      : `Fase${m ? ' — ' + m.name : ''} · referência de tempo: chegada do impulso${eqOn && p && st.show.pred ? ' · tracejada: prevista com o EQ (a fase dos filtros)' : ''}`;
    chartTitle(ctx, title, PAD.l + 4, 16);
    if (!drawn) { ctx.textAlign = 'center'; ctx.fillStyle = C.axis;
      ctx.fillText(m && !p ? `"${m.name}" não tem fase: só medições por sweep, capturas do ruído rosa ou arquivos com coluna de fase têm.` : 'A fase aparece aqui após medir com sweep ou ligar o ruído rosa.', w / 2, h / 2); }
  }

  // O gráfico de baixo e o extra (só na ampliação) usam o mesmo desenho; vivo: só o que muda no tempo real
  const VIVOS = ['rta', 'coh', 'ph', 'sg', 'cmp'], lowReads = {}, viewOf = id => id === 'third' ? st.third : st.lower;
  function drawBottom(vivo = false) {
    if (st.mode === 'xover' && window.XO) return window.XO.drawBottom();
    for (const id of ['third', 'bottom']) {
      if (!$(id).offsetParent) { lowReads[id] = null; continue; }
      if (vivo && !VIVOS.includes(viewOf(id))) continue;
      lowRead = null; drawLower($(id), viewOf(id)); lowReads[id] = lowRead;
    }
  }
  function drawLower(cv, view) {
    const { ctx, w, h } = setupCanvas(cv), m = activeMeas();
    if (view === 'cmp') return drawCompare(ctx, w, h, m);
    if (view === 'sg') return drawSpectrogram(ctx, w, h);
    if (view === 'ph') return drawPhase(ctx, w, h, m);
    if (view === 'ir') {
      ctx.fillStyle = '#16181d'; ctx.fillRect(0, 0, w, h);
      ctx.font = '11px ' + FONT; ctx.fillStyle = C.axis;
      // todas as medições visíveis com impulso, no mesmo eixo de tempo absoluto (0 = início da gravação)
      const list = st.meas.filter(x => x.ir && (shown(x) || x === naTela(m)));
      if (!list.length) { ctx.textAlign = 'center'; ctx.fillText('Resposta ao impulso aparece aqui após medir com sweep (fica só na sessão atual).', w / 2, h / 2); return; }
      const ref = m && m.ir ? m : list[0], dl = list.map(x => x.delayMs);
      const zoom = st.irZoom !== false;
      let t0, t1;
      if (zoom) { t0 = Math.min(...dl) - 3; t1 = Math.max(...dl) + 12; }
      else { t0 = Math.min(...list.map(x => x.delayMs - x.irLeft / x.fs * 1000)); t1 = Math.max(...list.map(x => x.delayMs + (x.ir.length - x.irLeft) / x.fs * 1000)); }
      const X = t => PAD.l + (t - t0) / (t1 - t0) * (w - PAD.l - PAD.r), iv = val('irView'), isDb = iv !== 'lin', band = +val('irBand'), FLOOR = -70;
      const Y = isDb ? v => 34 + Math.min(1, v / FLOOR) * (h - 54) : v => h / 2 - v * (h / 2 - 34);
      const span = t1 - t0, stepT = [0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(v => span / v <= 12) || 500;
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.textAlign = 'center'; ctx.fillStyle = C.axis;
      for (let t = Math.ceil(t0 / stepT) * stepT; t <= t1; t += stepT) { ctx.beginPath(); ctx.moveTo(X(t), 34); ctx.lineTo(X(t), h - 20); ctx.stroke(); ctx.fillText(menos(+t.toFixed(1)) + ' ms', X(t), h - 6); }
      if (isDb) { ctx.textAlign = 'right'; for (let v = 0; v >= FLOOR; v -= 10) { ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(w - PAD.r, Y(v)); ctx.stroke(); ctx.fillText(menos(v) + (v ? '' : ' dB'), PAD.l - 6, Y(v) + 4); } }
      else { ctx.beginPath(); ctx.moveTo(PAD.l, h / 2); ctx.lineTo(w - PAD.r, h / 2); ctx.stroke(); }
      ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, 0, w - PAD.l - PAD.r, h); ctx.clip();
      // curvas (cada uma normalizada pelo próprio pico, com sinal: mostra polaridade)
      for (const x of [...list.filter(v => v !== ref), ref]) {
        const ir = irData(x, iv, band), fs = x.fs, L = x.irLeft, off = x.delayMs; let pk = isDb ? 1 : 1e-30; if (!isDb) for (const v of ir) pk = Math.max(pk, Math.abs(v));
        const i0 = Math.max(0, Math.floor(L + (t0 - off) * fs / 1000)), i1 = Math.min(ir.length, Math.ceil(L + (t1 - off) * fs / 1000));
        const step = Math.max(1, Math.floor((i1 - i0) / (w * 2)));
        ctx.strokeStyle = x.color; ctx.lineWidth = x === ref ? 2 : 1.2; ctx.beginPath(); let first = true;
        for (let i = i0; i < i1; i += step) { let a = isDb ? -999 : 0; for (let k = i; k < Math.min(i1, i + step); k++) if (isDb ? ir[k] > a : Math.abs(ir[k]) > Math.abs(a)) a = ir[k];
          const px = X(off + (i - L) / fs * 1000), py = Y(a / pk); first ? ctx.moveTo(px, py) : ctx.lineTo(px, py); first = false; }
        ctx.stroke();
        if (x === ref && isDb && val('irSch')) { // decaimento: integral da energia de trás para a frente
          const s = irData(x, 'sch', band); ctx.strokeStyle = C.pred; ctx.lineWidth = 2; ctx.beginPath(); first = true;
          for (let i = Math.max(i0, L); i < i1; i += step) { const px = X(off + (i - L) / fs * 1000), py = Y(s[i]); first ? ctx.moveTo(px, py) : ctx.lineTo(px, py); first = false; } ctx.stroke();
        }
      }
      // reflexões da medição ativa
      if (zoom || list.length === 1) for (const r of (ref.q && ref.q.reflections) || []) {
        const t = ref.delayMs + r.ms; if (t < t0 || t > t1) continue;
        ctx.strokeStyle = r.db > num('cRefl') ? '#f5a52499' : '#5b647599'; ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(X(t), h / 2 - 20); ctx.lineTo(X(t), h - 22); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = ctx.strokeStyle; ctx.textAlign = 'left'; ctx.fillText(`reflexão +${r.ms.toFixed(1).replace('.', ',')} ms ${r.db.toFixed(0).replace('.', ',')} dB`, X(t) + 3, h - 26);
      }
      // marcação do delay de cada medição: linha no pico + rótulo com o valor e a diferença para a medição ativa
      const sorted = [...list].sort((p, q) => p.delayMs - q.delayMs); let lastX = -1e9, row = 0;
      for (const x of sorted) {
        const px = X(x.delayMs); row = px - lastX < 150 ? row + 1 : 0; lastX = px;
        ctx.strokeStyle = x.color; ctx.lineWidth = x === ref ? 2.4 : 1.2;
        ctx.beginPath(); ctx.moveTo(px, 46 + row * 14); ctx.lineTo(px, h - 20); ctx.stroke();
        const d = x.delayMs - ref.delayMs, lab = x === ref ? `${x.delayMs.toFixed(2).replace('.', ',')} ms (ativa)` : `${x.delayMs.toFixed(2).replace('.', ',')} ms · ${d >= 0 ? '+' : ''}${d.toFixed(2).replace('.', ',')} ms (${(d * 34.3).toFixed(1).replace('.', ',')} cm)`;
        ctx.font = (x === ref ? 'bold ' : '') + '11px ' + FONT; const tw = ctx.measureText(lab).width + 8;
        const lx = Math.min(w - PAD.r - tw, px + 3); ctx.fillStyle = '#16181de6'; ctx.fillRect(lx, 46 + row * 14 - 10, tw, 13);
        ctx.fillStyle = x.color; ctx.textAlign = 'left'; ctx.fillText(lab, lx + 4, 46 + row * 14);
      }
      ctx.restore();
      ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis;
      const rtB = band && ref.q && ref.q.rt && ref.q.rt.find(b => b.f === band);
      chartTitle(ctx, `${list.length} medição(ões) · atraso = pico do impulso · ${zoom ? 'zoom no pico' : 'janela inteira'}${rtB && rtB.t20 ? ` · RT60 em ${fmtHz(band)} Hz: ${rtB.t20.toFixed(2).replace('.', ',')} s` : ''}`, PAD.l + 4, 16);
      putText($('irZoomBtn'), zoom ? 'Janela inteira' : 'Zoom no pico');
      return;
    }
    if (view === 'q') {
      const { X, Y } = freqAxes(ctx, w, h, 0, 100, 20, undefined, '');
      if (!m) return;
      const q = m.q || {}, c = criteria(m), a = quality(m), cl = v => Math.min(99, Math.max(0, v));
      const items = [];
      const line = (v, col) => { ctx.save(); ctx.strokeStyle = col; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(PAD.l, Y(v)); ctx.lineTo(w - PAD.r, Y(v)); ctx.stroke(); ctx.restore(); };
      if (q.snr) { line(c.minSnr, '#4cc38a88'); curve(ctx, X, Y, Array.from(q.snr, cl), '#4cc38a', 1.5); items.push(['SNR (dB)', '#4cc38a']); }
      if (q.thdR) { line(-20 * Math.log10(c.maxThd / 100), '#f5a52488'); curve(ctx, X, Y, Array.from(q.thdR, cl), '#f5a524', 1.5, null, 20, D.harmLimit(m.band ? m.band[1] : 22000) / 2); items.push(['Distorção: dB abaixo da fundamental (20 dB = 10%)', '#f5a524']); }
      if (q.repStd) { curve(ctx, X, Y, Array.from(q.repStd, v => cl(v * 10)), '#a78bfa', 1.3); items.push(['Dif. entre repetições ×10 dB', '#a78bfa']); }
      if (m.spatialStd) { curve(ctx, X, Y, Array.from(m.spatialStd, v => cl(v * 10)), '#f472b6', 1.3); items.push(['Desvio entre posições ×10 dB', '#f472b6']); }
      if (m.coh) { curve(ctx, X, Y, Array.from(m.coh, v => cl(v * 100)), C.coh, 1.3); items.push(['Coerência ×100', C.coh]); }
      for (let i = 0; i < G.length - 1; i++) { if (G[i] < 20 || G[i] > 20000) continue; const v = a.weight[i];
        ctx.fillStyle = `hsl(${Math.round(120 * v)},70%,45%)`; ctx.fillRect(X(G[i]), h - PAD.b - 7, X(G[i + 1]) - X(G[i]) + 0.5, 7); }
      items.push(['Faixa inferior: confiança usada no EQ (vermelho → verde)', '#8d96a7']);
      ctx.textAlign = 'left'; ctx.font = '11px ' + FONT;
      const lw = Math.max(...items.map(([t]) => ctx.measureText('■ ' + t).width)) + 12;
      const qy = PAD.t + (titleW(ctx) ? 24 : 0); ctx.fillStyle = '#16181de6'; ctx.fillRect(PAD.l + 2, qy + 2, lw, items.length * 14 + 6);
      items.forEach(([t, col], k) => { ctx.fillStyle = col; ctx.fillText('■ ' + t, PAD.l + 6, qy + 14 + k * 14); });
      if (!items.length || items.length === 1) { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('Sem dados de qualidade (medição importada ou sintética).', w / 2, h / 2); }
      return;
    }
    if (view === 'rta') {
      const { X, Y } = freqAxes(ctx, w, h, -120, 0, 20, undefined, 'dBFS');
      const L = st.live, n = +val('rtaBand');
      if (L && L.rta) {
        ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, PAD.t, w - PAD.l - PAD.r, h - PAD.t - PAD.b); ctx.clip();
        if (!n) { curve(ctx, X, Y, L.rta, COLORS[1], 1.3); if (val('rtaPeak')) curve(ctx, X, Y, L.rtaPk, C.eq, 1); }
        else { const hw = Math.pow(2, 1 / (2 * n)), fc = D.bandCenters(n), base = Y(-120);
          fc.forEach(f => { const i = gi(f), x0 = X(f / hw) + 0.5, bw = Math.max(1, X(f * hw) - X(f / hw) - 1), y = Y(L.rta[i]); ctx.fillStyle = COLORS[1] + 'bb'; ctx.fillRect(x0, y, bw, base - y);
            if (val('rtaPeak')) { ctx.fillStyle = C.eq; ctx.fillRect(x0, Y(L.rtaPk[i]) - 1, bw, 2); } }); }
        ctx.restore();
        lowRead = i => `RTA ${L.rta[i].toFixed(1).replace('.', ',')} dBFS` + (val('rtaPeak') ? ` · pico ${L.rtaPk[i].toFixed(1).replace('.', ',')}` : '');
      } else { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('RTA do microfone (dBFS): ligue o tempo real (passo 2).', w / 2, h / 2); }
      return;
    }
    if (view === 'coh') {
      const { X, Y } = freqAxes(ctx, w, h, 0, 1, 0.25, v => v.toFixed(2).replace('.', ','), '');
      const co = st.live && st.live.coh ? st.live.coh : naTela(m) && m.coh;
      let others = 0; for (const x of st.meas) if (shown(x) && x.coh && x.coh !== co) { curve(ctx, X, Y, x.coh, x.color, 1.5); others++; }
      { const y = Y(cohThr()); ctx.strokeStyle = '#f5a524'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(w - PAD.r, y); ctx.stroke(); ctx.setLineDash([]); }
      if (co) { curve(ctx, X, Y, co, st.live || !others ? C.coh : m.color, 2.4); lowRead = i => `coerência ${co[i].toFixed(2).replace('.', ',')}`; }
      else if (!others) { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('Coerência (0–1): aparece no tempo real, nas curvas capturadas dele e nas importadas do Smaart.', w / 2, h / 2); }
      return;
    }
    // Filtros individuais
    const fs = +val('eqFs'); let mn = -6, mx = 6;
    const curves = st.filters.map(f => D.filterDb(f, fs, G)), tot = D.eqDb(st.filters, fs, G);
    for (const v of tot) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
    const { X, Y } = freqAxes(ctx, w, h, Math.floor(mn / 3) * 3 - 3, Math.ceil(mx / 3) * 3 + 3, 3);
    curves.forEach((c, i) => curve(ctx, X, Y, c, COLORS[i % COLORS.length] + 'aa', 1));
    curve(ctx, X, Y, tot, C.eq, 2); lowRead = i => `EQ ${tot[i] >= 0 ? '+' : ''}${tot[i].toFixed(1).replace('.', ',')} dB`;
  }
  let lowRead = null; // valor do gráfico de baixo no índice i da grade, para a leitura do cursor
  const gi = f => Math.min(G.length - 1, Math.max(0, Math.round(Math.log2(f / G[0]) * D.PPO)));
  const irCache = new Map();
  function irData(m, view, band) { // impulso filtrado, em dB ou envelope; guarda o resultado porque o cálculo é pesado
    if (view === 'lin' && !band) return m.ir;
    const key = [m.id, view, band].join('|'); let r = irCache.get(key); if (r && r.src === m.ir) return r.v;
    const x = band ? D.octaveIR(m.ir, m.fs, band) : m.ir, v = view === 'lin' ? x : view === 'sch' ? D.schroederDb(x, m.irLeft) : D.peakDb(view === 'etc' ? D.envelopeIR(x) : x);
    if (irCache.size > 24) irCache.clear(); irCache.set(key, { src: m.ir, v }); return v;
  }
  // Comparar: cada medição visível (e o tempo real) menos a referência escolhida
  function drawCompare(ctx, w, h, m) {
    const ref = st.meas.find(x => String(x.id) === $('cmpRef').value), sv = smoothArg(val('smView')), rows = [];
    if (ref) {
      const sm = x => D.smooth(measDb(x), sv, G).map(v => v + manOff(x)), base = sm(ref), [a, b] = val('tType') === 'sub' ? [gi(30), gi(120)] : [gi(200), gi(8000)];
      const add = (name, db, coh, color, lw) => { let off = 0; if (val('cmpNorm')) { for (let i = a; i <= b; i++) off += db[i] - base[i]; off /= b - a + 1; } rows.push([name, blank(db.map((v, i) => v - base[i] - off), coh), color, lw, off]); };
      for (const x of st.meas) if (x !== ref && (shown(x) || x === naTela(m))) add(x.name, sm(x), x.coh, x.color, x === m ? 2.6 : 1.5);
      if (st.live && st.live.tf) add('tempo real', st.live.tf, st.live.coh, '#ffffff', 2);
    }
    const { X, Y } = freqAxes(ctx, w, h, -18, 18, 6, v => (v > 0 ? '+' : '') + menos(v));
    ctx.strokeStyle = C.target; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(PAD.l, Y(0)); ctx.lineTo(w - PAD.r, Y(0)); ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.beginPath(); ctx.rect(PAD.l, PAD.t, w - PAD.l - PAD.r, h - PAD.t - PAD.b); ctx.clip(); for (const [, v, c, lw] of rows) curve(ctx, X, Y, v, c, lw); ctx.restore();
    ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis;
    if (ref) chartTitle(ctx, `Diferença para "${ref.name}" (linha do zero)`, PAD.l + 4, 16);
    if (!rows.length) { ctx.textAlign = 'center'; ctx.fillStyle = C.axis; ctx.fillText(ref ? 'Marque outra medição na lista ou ligue o tempo real para comparar.' : 'Escolha a medição de referência no canto deste gráfico (ou tecle Q para usar a ativa).', w / 2, h / 2); }
    lowRead = i => rows.slice(-3).filter(r => isFinite(r[1][i])).map(r => `Δ ${r[0]} ${r[1][i] >= 0 ? '+' : ''}${r[1][i].toFixed(1).replace('.', ',')} dB`).join(' · ');
  }
  // Espectrograma: uma linha por atualização, a mais nova em cima
  const SG = { W: 480, H: 220 }; SG.ix = Array.from({ length: SG.W }, (_, i) => gi(20 * Math.pow(1000, (i + 0.5) / SG.W)));
  function sgColor(t) { const P = [[0, 0, 4], [66, 10, 104], [147, 38, 103], [221, 81, 58], [252, 165, 10], [252, 255, 164]], x = Math.max(0, Math.min(0.9999, t)) * 5, k = Math.floor(x), u = x - k; return P[k].map((v, c) => v + (P[k + 1][c] - v) * u); }
  function sgPush(L, row) { // row: dB por coluna
    if (!L.sg) { L.sg = document.createElement('canvas'); L.sg.width = SG.W; L.sg.height = SG.H; L.sgT = []; const c = L.sg.getContext('2d'); c.fillStyle = '#000004'; c.fillRect(0, 0, SG.W, SG.H); L.sgTop = -60; }
    const c = L.sg.getContext('2d'); let mx = -200; for (const v of row) mx = Math.max(mx, v); L.sgTop = Math.max(mx, L.sgTop - 0.15);
    c.drawImage(L.sg, 0, 1); const im = c.createImageData(SG.W, 1);
    for (let i = 0; i < SG.W; i++) { const p = sgColor((row[i] - L.sgTop + 50) / 50); im.data.set([p[0], p[1], p[2], 255], i * 4); }
    c.putImageData(im, 0, 0); L.sgT.unshift(performance.now()); L.sgT.length = Math.min(L.sgT.length, SG.H);
  }
  function drawSpectrogram(ctx, w, h) {
    const L = st.live, dt = L && L.sgT && L.sgT.length > 2 ? (L.sgT[0] - L.sgT[L.sgT.length - 1]) / (L.sgT.length - 1) / 1000 : 0.12, T = dt * SG.H;
    const { X } = freqAxes(ctx, w, h, -T, 0, 5, v => menos(+v.toFixed(0)), 's');
    if (!L || !L.sg) { ctx.fillStyle = C.axis; ctx.textAlign = 'center'; ctx.fillText('Espectrograma: ligue o tempo real (passo 2). Frequência na horizontal, tempo descendo.', w / 2, h / 2); return; }
    ctx.imageSmoothingEnabled = false; ctx.drawImage(L.sg, PAD.l, PAD.t, w - PAD.l - PAD.r, h - PAD.t - PAD.b);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { ctx.beginPath(); ctx.moveTo(X(f), PAD.t); ctx.lineTo(X(f), h - PAD.b); ctx.stroke(); }
    ctx.font = '11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = C.axis; chartTitle(ctx, 'Do preto (50 dB abaixo) ao amarelo-claro (mais forte)', PAD.l + 4, 22);
    lowRead = i => `agora ${L.rtaNow[i].toFixed(1).replace('.', ',')} dBFS`;
  }
  const redraw = () => { syncBig(); drawTop(); drawBottom(); updateKPIs(); renderQuality(); if (window.XO && st.mode === 'xover') window.XO.render(); };

  // ---------------- Legenda, leitura do cursor, zoom ----------------
  // Nome das faixas coloridas do gráfico de cima: só as que estão na tela
  function bandKey(nulo, fraca, faixa) {
    const el = $('bandKey'), key = [nulo, fraca, faixa, isLight()].join(); if (el.dataset.key === key) return; el.dataset.key = key;
    el.innerHTML = [[nulo, 'nulo', 'Cancelamento: não reforçar'], [fraca, 'fraca', 'Baixa confiança'], [faixa, 'faixa', 'Faixa do Auto-EQ']].filter(x => x[0]).map(([, c, t]) => `<span><i class="${c}"></i>${t}</span>`).join('');
    el.hidden = !(nulo || fraca || faixa);
  }
  function buildLegend() {
    const m = activeMeas(), items = [['meas', 'Medição', m ? m.color : COLORS[0]], ['target', 'Alvo', C.target, 'dash'], ['eq', 'EQ', C.eq], ['pred', 'Prevista', C.pred, 'dashl'], ['coh', 'Coerência', C.coh]];
    $('legend').innerHTML = items.map(([k, n, c, dash]) => `<label><input type="checkbox" data-k="${k}" ${st.show[k] ? 'checked' : ''}><i class="${dash || ''}" style="--c:${ink(c)}"></i>${n}</label>`).join('');
    $('legend').querySelectorAll('input').forEach(i => i.onchange = () => { st.show[i.dataset.k] = i.checked; drawTop(); });
  }
  // Cursor: a mesma frequência nos dois gráficos. Ctrl+clique fixa um segundo cursor e a leitura mostra a diferença.
  const NOTAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const nota = f => { const n = Math.round(12 * Math.log2(f / 440)) + 69; return NOTAS[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1); };
  const ondaDe = f => { const l = 343 / f; return (l >= 1 ? l.toFixed(1) + ' m' : (l * 100).toFixed(l < 0.1 ? 1 : 0) + ' cm').replace('.', ','); };
  const cursF = e => { const r = e.target.getBoundingClientRect(), f = 20 * Math.pow(1000, (e.clientX - r.left - PAD.l) / (r.width - PAD.l - PAD.r)); return f >= 20 && f <= 20000 ? f : null; };
  const xOf = (f, w) => PAD.l + Math.log(f / 20) / Math.log(1000) * (w - PAD.l - PAD.r);
  const freqOn = id => id === 'top' || viewOf(id) !== 'ir';
  function placeLine(cls, f) { document.querySelectorAll('.' + cls).forEach(el => { const cv = el.parentElement.querySelector('canvas'); el.hidden = f === null || !lastTop || st.mode === 'xover' || !freqOn(cv.id); if (!el.hidden) el.style.left = xOf(f, cv.clientWidth) + 'px'; }); }
  function placeLock() { placeLine('xlock', st.lockF); syncBig(); if (st.curF) readCursor(st.curF); }
  function readCursor(f) {
    st.curF = f; if (f) st.lastF = f; placeLine('xcur', f); bigRead(f);
    const nm = $('ovList'); if (!nm.hidden && st.names) st.names.forEach((r, k) => { const b = nm.children[k] && nm.children[k].querySelector('b'); if (b) b.textContent = f === null || !isFinite(r.v[gi(f)]) ? '' : r.v[gi(f)].toFixed(1).replace('.', ',').replace('-', '−'); });
    if (!lastTop || f === null) { putText($('readout'), ''); return; }
    const i = gi(f), s = lastTop.series, v = x => x.toFixed(1).replace('.', ','), names = [['m', 'medição'], ['t', 'alvo'], ['p', 'prevista'], ['l', 'tempo real']].filter(([k]) => s[k] && isFinite(s[k][i]));
    const lin = [`${fmtHz(f).replace('.', ',')} Hz · ${nota(f)} · onda de ${ondaDe(f)}`, names.map(([k, n]) => `${n} ${v(s[k][i])}`).join('  ·  ') + (names.length ? ' dB' : '')];
    for (const r of [lowReads.third, lowReads.bottom]) if (r) lin.push(r(i));
    if (st.lockF) lin.push(lockTxt(f));
    putText($('readout'), lin.filter(Boolean).join('\n'));
  }
  function lockTxt(f) {
    const i = gi(f), s = lastTop.series, v = x => x.toFixed(1).replace('.', ','), j = gi(st.lockF), oct = Math.log2(f / st.lockF), k = s.l ? 'l' : s.m ? 'm' : null; return `fixo em ${fmtHz(st.lockF).replace('.', ',')} Hz: ${k ? `${k === 'l' ? 'tempo real' : 'medição'} ${v(s[k][j])} dB, Δ ${s[k][i] - s[k][j] >= 0 ? '+' : ''}${v(s[k][i] - s[k][j])} dB, ` : ''}${oct >= 0 ? '+' : ''}${oct.toFixed(2).replace('.', ',')} oitava`;
  }
  const cursorOn = id => st.mode !== 'xover' && freqOn(id);
  const fixar = f => { if (f) { st.lockF = st.lockF && Math.abs(Math.log2(f / st.lockF)) < 0.03 ? null : f; placeLock(); } };
  const sayCursor = (cv, f) => { cv.setAttribute('aria-valuenow', Math.round(f)); cv.setAttribute('aria-valuetext', $('readout').textContent.replace(/k Hz/g, ' quilohertz').replace(/\n/g, '. ') || `${Math.round(f)} Hz`); };
  for (const id of ['third', 'top', 'bottom']) {
    $(id).addEventListener('mousemove', e => { if (st.mode === 'xover') return; readCursor(freqOn(id) ? cursF(e) : null); });
    $(id).addEventListener('mouseleave', () => readCursor(null));
    $(id).addEventListener('click', e => { if (!(e.ctrlKey || e.metaKey) || st.mode === 'xover' || !freqOn(id)) return; fixar(cursF(e)); });
    // Teclado: setas andam 1/12 de oitava (Shift: 1 oitava), Home/End vão às pontas, Enter fixa o cursor
    $(id).addEventListener('keydown', e => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && id === 'top' && cursorOn(id) && /^Arrow(Up|Down)$/.test(e.key)) { const m = naTela(activeMeas()); if (m) { e.preventDefault(); mudaOff(m, manOff(m) + (e.key === 'ArrowUp' ? 0.5 : -0.5)); fimOff(m); } return; }
      if (e.ctrlKey || e.metaKey || e.altKey || !cursorOn(id)) return;
      const n = Math.round(D.PPO / 12), k = { ArrowRight: n, ArrowUp: n, ArrowLeft: -n, ArrowDown: -n, PageUp: D.PPO, PageDown: -D.PPO }[e.key]; let f = st.curF || st.keyF || 1000;
      if (k) f = G[gi(f) + (e.shiftKey && Math.abs(k) === n ? Math.sign(k) * D.PPO : k)] || (k > 0 ? 20000 : 20); else if (e.key === 'Home') f = 20; else if (e.key === 'End') f = 20000; else if (e.key !== 'Enter') return;
      e.preventDefault(); st.keyF = f = Math.min(20000, Math.max(20, f)); if (e.key === 'Enter') fixar(f); readCursor(f); sayCursor($(id), f);
    });
    $(id).addEventListener('focus', () => { if (cursorOn(id) && $(id).matches(':focus-visible')) { const f = st.keyF || 1000; readCursor(f); sayCursor($(id), f); } });
    $(id).addEventListener('blur', () => readCursor(null));
  }
  // ---------------- Selecionar e arrastar uma curva (modo Sala) ----------------
  // Clicar na curva a torna ativa; arrastar sobe ou desce só o desenho dela (m.off), para comparar com as outras
  function apontar(id) { if ((st.hl ?? null) === id) return; st.hl = id; if (st.mode !== 'xover' && lastTop) { drawTop(); drawBottom(); } } // destaca nos gráficos a medição apontada na lista
  for (const [lista, linha, chave] of [['bigList', '.br', 'k'], ['mList', '.item', 'mid']]) {
    const idDe = e => { const d = e.target.closest(linha), m = d && st.meas.find(x => String(x.id) === d.dataset[chave]); return m ? m.id : null; }, el = $(lista);
    el.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') apontar(idDe(e)); }); el.addEventListener('pointerleave', () => apontar(null));
    el.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) apontar(idDe(e)); }); el.addEventListener('focusout', () => apontar(null)); // pelo teclado também
  }
  // Os nomes dentro do gráfico deixam o mouse passar (para arrastar a curva que está atrás): aqui só se vê sobre qual ele está
  const nomeEm = e => { const el = $('ovList'); if (el.hidden || !st.names) return null; const k = [...el.children].findIndex(d => { const r = d.getBoundingClientRect(); return d.querySelector('b') && r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY < r.bottom; }); return k >= 0 && st.names[k] ? st.names[k].id : null; };
  let arr = null; // arraste em andamento: { m, y0, off0, moveu }
  const TOL = 9; // distância, em pixels, para "pegar" uma curva
  function curvaEm(e) {
    if (st.mode === 'xover' || !lastTop || !st.show.meas) return null;
    const r = $('top').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, { X, Y, series: s, w, h } = lastTop;
    if (x < PAD.l || x > w - PAD.r || y < PAD.t || y > h - PAD.b) return null;
    const f = q => 20 * Math.pow(1000, (q - PAD.l) / (w - PAD.l - PAD.r)), a = Math.max(1, gi(f(x - TOL))), b = gi(f(x + TOL)); let melhor = null, d = TOL;
    for (const c of [...(s.m ? [{ id: st.active, v: s.m }] : []), ...s.o]) {
      let q = Infinity; for (let i = a; i <= b; i++) { // distância até cada trecho da linha, e não só até os pontos: vales são quase verticais
        const x0 = X(G[i - 1]), y0 = Y(c.v[i - 1]), dx = X(G[i]) - x0, dy = Y(c.v[i]) - y0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy))), k = Math.hypot(x0 + t * dx - x, y0 + t * dy - y); if (k < q) q = k; }
      if (c.id === st.active) q = Math.max(0, q - 3); // onde as curvas se encostam, vale a que já está selecionada
      if (q < d) { d = q; melhor = c.id; }
    }
    return st.meas.find(m => m.id === melhor) || null;
  }
  function mudaOff(m, v) { m.off = Math.round(Math.max(-60, Math.min(60, v)) * 10) / 10 || undefined; drawTop(); }
  function fimOff(m) { renderList(); drawBottom(); save(); setStatus(manOff(m) ? `"${m.name}": ${dB(manOff(m))} na tela` : `"${m.name}": na altura medida`); }
  function etiqueta(e) { // quanto subiu ou desceu, ao lado do ponteiro
    const t = $('dragTag'), r = $('top').getBoundingClientRect(); t.hidden = !e; if (!e) return;
    putText(t, dB(manOff(arr.m))); t.style.borderColor = ink(arr.m.color); const x = e.clientX - r.left, y = e.clientY - r.top;
    t.style.left = (x + 16 + t.offsetWidth > r.width ? x - 16 - t.offsetWidth : x + 16) + 'px'; t.style.top = Math.max(4, Math.min(r.height - t.offsetHeight - 4, y - 14)) + 'px';
  }
  { const T = $('top');
    T.addEventListener('pointerdown', e => {
      if (e.button || e.ctrlKey || e.metaKey || arr) return; const m = curvaEm(e); if (!m) return;
      if (m.id !== st.active) { st.active = m.id; renderList(); buildLegend(); redraw(); save(); } // a escala vertical fica: a curva não foge do ponteiro
      arr = { m, y0: e.clientY, off0: manOff(m), moveu: false }; T.setPointerCapture(e.pointerId); T.style.cursor = 'ns-resize'; drawTop();
    });
    T.addEventListener('pointermove', e => {
      if (!arr) { if (e.pointerType === 'mouse') apontar(nomeEm(e)); const m = e.pointerType === 'mouse' && !e.buttons && curvaEm(e); T.style.cursor = !m ? '' : m.id === st.active ? 'ns-resize' : 'pointer'; return; }
      if (!arr.moveu && Math.abs(e.clientY - arr.y0) < 3) return; // um clique tremido só seleciona
      arr.moveu = true; const [a, b] = st.y, h = lastTop.h - PAD.t - PAD.b; mudaOff(arr.m, arr.off0 - (e.clientY - arr.y0) * (b - a) / h); etiqueta(e);
    });
    const solta = desfaz => { if (!arr) return; const { m, off0, moveu } = arr; if (desfaz && moveu) mudaOff(m, off0); etiqueta(null); arr = null; T.style.cursor = ''; drawTop(); if (moveu) fimOff(m); };
    T.addEventListener('pointerleave', () => { if (!arr) apontar(null); });
    T.addEventListener('pointerup', () => solta(false)); T.addEventListener('pointercancel', () => solta(true)); T.addEventListener('lostpointercapture', () => solta(false));
    T.addEventListener('touchstart', e => { if (e.touches.length === 1 && curvaEm(e.touches[0])) e.preventDefault(); }, { passive: false }); // no toque: arrastar a curva em vez de rolar a página
  }
  $('kOz').onclick = () => { const m = activeMeas(); if (m) { mudaOff(m, 0); fimOff(m); $('top').focus(); } };
  // Escala vertical: a roda do mouse e os botões usam a mesma função, nos dois modos
  const yKey = () => st.mode === 'xover' ? 'yXo' : 'y', empilhado = matchMedia('(max-width:900px), (max-height:500px)'); // mesma condição do CSS
  function zoomY(k, pan = 0) {
    const y = st[yKey()]; if (!y) return; const [a, b] = y, span = b - a, c = (a + b) / 2 + pan * span, ns = k === 1 ? span : Math.max(10, Math.min(150, span * k));
    st[yKey()] = [c - ns / 2, c + ns / 2]; drawTop();
  }
  $('top').addEventListener('wheel', e => {
    const zoom = e.shiftKey || e.ctrlKey; if (empilhado.matches && !zoom) return; // tela empilhada: a roda rola a página
    e.preventDefault(); if (zoom) zoomY((e.deltaY || e.deltaX) > 0 ? 1.15 : 0.87); else zoomY(1, -Math.sign(e.deltaY) * 0.05);
  }, { passive: false });
  const resetY = () => { st[yKey()] = null; drawTop(); };
  $('top').addEventListener('dblclick', e => { if (!curvaEm(e)) resetY(); }); // em cima de uma curva, dois cliques são só seleção
  $('zoomCtl').onclick = $('bigBar').onclick = e => { const b = e.target.closest('button[data-z]'); if (b) ({ in: () => zoomY(0.8), out: () => zoomY(1.25), up: () => zoomY(1, 0.1), down: () => zoomY(1, -0.1), reset: resetY })[b.dataset.z](); };

  // ---------------- Lista de medições ----------------
  function fillFcSelects() {
    smFill();
    for (const id of ['fcOff', 'fcOn', 'cmpRef', 'vA', 'vB']) { const el = $(id); if (!el) continue; const cur = el.value;
      el.innerHTML = '<option value="">—</option>' + st.meas.map(m => `<option value="${m.id}">${m.name}</option>`).join(''); el.value = st.meas.some(m => String(m.id) === cur) ? cur : ''; }
  }
  function runFilterCheck() {
    const off = st.meas.find(m => String(m.id) === $('fcOff').value), on = st.meas.find(m => String(m.id) === $('fcOn').value), out = $('fcOut');
    if (!off || !on || off === on) { out.innerHTML = '<div class="fd warn"><small>Escolha duas medições diferentes (EQ desligado e EQ ligado).</small></div>'; return; }
    const fl = st.filters.filter(f => f.enabled !== false); if (!fl.length) { out.innerHTML = '<div class="fd warn"><small>Não há filtros ativos na tabela para comparar.</small></div>'; return; }
    const eq = D.eqDb(fl, +val('eqFs'), G), sm = x => D.smooth(x.db, 24, G);
    const r = D.compareFilterResponse(sm(off), sm(on), eq, G, 30, 16000), good = r.ok;
    out.innerHTML = `<div class="fd ${good ? 'info' : 'warn'}"><b>${good ? '✓ O processador aplica os filtros como o app prevê' : '⚠ O processador não bate com a previsão'}</b><small>
      Diferença (ligado − desligado − previsto), ${fmtHz(r.range[0])}–${fmtHz(r.range[1])} Hz, suavização 1/24 oit: RMS ${r.rms.toFixed(2).replace('.', ',')} dB (tolerância 0,25), maior ${r.max >= 0 ? '+' : ''}${r.max.toFixed(2).replace('.', ',')} dB em ${fmtHz(r.fMax)} Hz (tolerância 0,5). Deslocamento de nível descontado: ${r.offset >= 0 ? '+' : ''}${r.offset.toFixed(2).replace('.', ',')} dB.
      ${good ? '' : 'Confira se os valores digitados são os da tabela, se o EQ certo foi ligado e se nada mais mudou entre as duas medições (ganho, crossover, limitador). Se bater fora disso, o processador implementa o filtro de outro jeito: anote a diferença e use a medição, não a previsão.'}
      ${off.source !== 'mic' || on.source !== 'mic' ? '<br>Atenção: uma das medições não é um sweep feito no app.' : ''}</small></div>`;
  }
  // Conferência acústica: antes × depois no mesmo lugar, contra o que os filtros deveriam fazer
  function runVerify() {
    const pega = id => st.meas.find(m => String(m.id) === $(id).value), a = pega('vA'), b = pega('vB'), out = $('vOut'), v = (x, d = 1) => menos(+x.toFixed(d)).replace('.', ','), aviso = t => { out.innerHTML = `<div class="fd warn"><small>${t}</small></div>`; };
    if (!a || !b || a === b) return aviso('Escolha duas medições diferentes: antes e depois do EQ.');
    const fl = (b.eqOn || st.filters).filter(f => f.enabled !== false); if (!fl.length) return aviso('Não há filtros ligados na tabela para conferir.');
    const w = m => ({ db: measDb(m), weight: quality(m).weight, delayMs: m.posIds ? undefined : m.delayMs }), range = st.range || [num('fLo'), num('fHi')], fs = +val('eqFs'), r = D.verifyEq(w(a), w(b), fl, fs, range, G);
    if (r.few) return aviso('Os filtros agem em pouca faixa confiável: não dá para conferir.');
    const t = D.targetShape(targetOpts(), G), lv = num('tLevel'), [i0, i1] = idxRange(...range), sv = smoothArg(val('smEq')), eq = D.eqDb(fl, fs, G);
    const dev = x => { const s = D.smooth(x, sv, G); let e = 0; for (let i = i0; i <= i1; i++) e += (s[i] - t[i] - lv) ** 2; return v(Math.sqrt(e / (i1 - i0 + 1))); };
    const L = [], add = (sev, tt, d) => L.push(`<div class="fd ${sev}"><b>${SEV[sev]} ${tt}</b><small>${d}</small></div>`), troca = r.qd !== r.cur;
    if (r.moved) add('warn', 'Parece outro lugar do microfone', `${r.dt > 0.15 ? `O atraso mudou ${v(r.dt, 2)} ms. ` : ''}Mesmo onde os filtros não agem, a resposta mudou ${v(r.noise)} dB. Repita a medição no mesmo ponto; o resultado abaixo pode enganar.`);
    if (!r.applied) add('warn', 'O EQ não aparece na segunda medição', 'Confira se os filtros foram programados, se o EQ está ligado e se a ordem das medições está certa.');
    else {
      if (troca && !r.moved) add('warn', `O processador faz filtros mais ${r.qd ? 'largos' : 'estreitos'} do que o app previu`, `Com a outra definição do Q, o erro da previsão cai de ${v(r.rmsBy[r.cur], 2)} para ${v(r.rmsBy[r.qd], 2)} dB. Troque a definição, volte à medição sem EQ e calcule de novo.<br><button type="button" data-v="q">Usar esta definição do Q</button>`);
      if (r.gain < 0.8 || r.gain > 1.2) add('warn', `Ganho diferente do pedido (${v(r.gain * 100, 0)}%)`, 'Confira os ganhos digitados e se não há outro EQ ligado.');
      if (!L.length) { if (r.rms <= Math.max(1, 1.5 * r.noise)) add('info', 'O processador fez o que os filtros pedem', `Diferença de ${v(r.rms, 2)} dB em relação à previsão. O que ainda falta para o alvo vem da sala ou dos limites do Auto-EQ, não do processador.`);
        else add('warn', 'O resultado não bate com a previsão', `Diferença de ${v(r.rms, 2)} dB; a maior, de ${v(r.max)} dB, perto de ${fmtHz(r.fMax)} Hz. Confira os valores digitados.`); }
    }
    const jaEsta = b.eqOn && eqSig(b.eqOn) === eqSig(fl);
    out.innerHTML = L.join('') + `<table class="mini vtab"><tr><th style="text-align:left">Desvio do alvo (RMS)</th><th>dB</th></tr><tr><td style="text-align:left">Antes</td><td>${dev(measDb(a))}</td></tr><tr><td style="text-align:left">Previsto</td><td>${dev(measDb(a).map((x, i) => x + eq[i]))}</td></tr><tr><td style="text-align:left">Medido depois</td><td>${dev(measDb(b))}</td></tr></table>`
      + `<div class="hint">Mudança de nível fora dos filtros: ${v(r.offset)} dB.${a.posIds ? ' O “antes” é uma média: compare com a média das mesmas posições medidas com o EQ.' : ''}</div>`
      + (r.applied && !jaEsta ? '<div class="hint">Marque a segunda medição como feita com o EQ, para o app não somar os filtros de novo.</div><button type="button" class="full" data-v="m">Marcar como medida com este EQ</button>' : '');
    out.onclick = e => { const k = e.target.dataset && e.target.dataset.v; if (k === 'q') { $('qDef').value = r.qd || 'rbj'; if (b.eqOn) b.eqOn = setQd(b.eqOn); qDefChanged(); runVerify(); } if (k === 'm') { markEq(b, fl); renderList(); redraw(); save(); runVerify(); setStatus(`"${b.name}" marcada como medida com o EQ`); } };
  }
  // Medida como "plano", mas a resposta mudou como os filtros pedem: provavelmente o EQ já estava ligado
  function askEq(m) {
    const a = eqMeas(), fl = st.filters.filter(f => f.enabled !== false); if (!a || a === m || m.eqOn || m.dspState !== 'flat' || !fl.length || !st.range) return;
    const w = x => ({ db: measDb(x), weight: quality(x).weight, delayMs: x.posIds ? undefined : x.delayMs }), r = D.verifyEq(w(a), w(m), fl, +val('eqFs'), st.range, G);
    if (r.few || !r.applied || r.moved) return;
    toast(`"${m.name}" parece ter sido medida já com o EQ ligado. Marque, para o app não somar os filtros de novo.`, { act: ['Marcar', () => { markEq(m, fl); renderList(); redraw(); save(); }] });
  }
  function verifyDefaults() { // sugere o par mais provável, sem trocar o que a pessoa escolheu
    if (!$('vA').value && st.eqFor && st.meas.some(m => m.id === st.eqFor)) $('vA').value = String(st.eqFor);
    if (!$('vB').value) { const k = st.meas.findIndex(m => String(m.id) === $('vA').value), x = k >= 0 && st.meas.slice(k + 1).filter(m => !m.posIds && !isVia(m)).pop(); if (x) $('vB').value = String(x.id); }
  }
  function renderList() {
    fillFcSelects(); verifyDefaults();
    const L = $('mList'), a = document.activeElement, linha = L.contains(a) && a.closest('[data-mid]'), foco = linha && [linha.dataset.mid, a.dataset.a]; // o foco volta ao mesmo botão
    if (!st.meas.length) { L.innerHTML = '<div class="hint">Nenhuma medição ainda. Meça, importe um .txt (REW/OSM) ou use a sala de demonstração.</div>'; return; }
    L.innerHTML = '';
    for (const m of st.meas) {
      const d = document.createElement('div'), bad = cohOf(m), on = m.id === st.active; d.className = 'item' + (on ? ' active' : ''); d.dataset.mid = m.id; if (bad) d.title = `Coerência baixa: ${cohBands(bad)}. ${COH_CAUSE[bad.cause]}`;
      d.innerHTML = `<input type="checkbox" data-a="ver" ${shown(m) ? 'checked' : ''} ${foraDaSala(m) ? 'disabled' : ''}><input type="color" class="sw" data-a="cor" value="${m.color}"><button type="button" class="nm" data-a="ativa" aria-pressed="${on}">${bad ? '<svg class="gl gl-warn" role="img" aria-label="Coerência baixa:"><use href="#i-alert"/></svg>' : ''}<span></span></button><button type="button" class="det${m.note ? ' has' : ''}" data-a="det" aria-expanded="${st.det === m.id}">${ic('info')}</button><button type="button" data-a="ren">${ic('edit')}</button><button type="button" data-a="del">✕</button>`;
      const [cb, cor, name, det, ren, del] = d.children, dica = (e, t, curta) => { e.setAttribute('aria-label', t); e.title = curta; };
      name.querySelector('span').textContent = rowName(m); name.title = m.name + (on ? ' (ativa)' : ': clique para tornar ativa') + (m.note ? '\n' + m.note : '');
      dica(cb, `Mostrar "${m.name}" e incluir na média`, 'mostrar / incluir na média'); if (foraDaSala(m)) dica(cb, `"${m.name}" é uma via: não entra no gráfico nem na média da sala`, 'Via: só aparece no modo Vias. Para ver aqui, clique no nome'); dica(cor, `Cor da curva "${m.name}"`, 'cor da curva'); dica(ren, `Renomear "${m.name}"`, 'renomear'); dica(del, `Excluir "${m.name}"`, 'excluir');
      dica(det, `${m.note ? 'Tem observações. ' : ''}Observações e ajuste em dB de "${m.name}"`, `${m.note ? 'Tem observações. ' : ''}Observações e ajuste em dB`);
      det.onclick = () => { st.det = st.det === m.id ? null : m.id; renderList(); if (st.det) { const t = L.querySelector('.mdet textarea'); if (t) t.focus(); } };
      cb.onchange = () => { m.visible = cb.checked; save(); drawTop(); drawBottom(); syncFlut(); };
      cor.oninput = () => { m.color = cor.value; drawTop(); drawBottom(); }; cor.onchange = () => { save(); buildLegend(); };
      name.onclick = () => { st.active = m.id; if (!foraDaSala(m)) m.visible = true; st.y = null; renderList(); redraw(); save(); };
      ren.onclick = () => { const n = prompt('Nome da medição', m.name); if (n) { m.name = n; renderList(); save(); } };
      del.onclick = () => removeMeas(m);
      L.appendChild(d); if (st.det === m.id) L.appendChild(measDetails(m));
    }
    if (foco) focusMeas(...foco);
  }
  const rowName = m => m.name + (manOff(m) ? ` (${dB(manOff(m))})` : '');
  const focusMeas = (id, a) => { const e = $('mList').querySelector(`[data-mid="${id}"] [data-a="${a}"]`); if (e) e.focus(); return !!e; };
  function removeMeas(m) {
    const i = st.meas.indexOf(m), modo = modeKey(), ativa = st.active === m.id, sel = ['cmpRef', 'fcOff', 'fcOn', 'smA', 'smB'].filter(id => $(id).value === String(m.id));
    st.meas = st.meas.filter(x => x !== m); if (ativa) st.active = pickActive(modo); if (st.det === m.id) st.det = null;
    renderList(); redraw(); save();
    const viz = st.meas[Math.min(i, st.meas.length - 1)]; if (viz) focusMeas(viz.id, 'del'); else $('btnImport').focus();
    offerUndo(`"${m.name}" excluída.`, () => {
      st.meas.splice(Math.min(i, st.meas.length), 0, m); if (ativa && modeKey() === modo) { st.active = m.id; st.y = null; } else if (ativa) st.activeBy[modo] = m.id;
      renderList(); sel.forEach(id => { $(id).value = String(m.id); }); redraw(); save(); focusMeas(m.id, 'ativa');
    });
  }
  // Detalhes de uma medição: observações, ajuste em dB na tela e de onde ela veio
  function measDetails(m) {
    const d = document.createElement('div'); d.className = 'mdet';
    d.innerHTML = `<label class="f full">Observações<textarea rows="3" maxlength="2000" placeholder="Ex.: 12 m da caixa, público sentado, ar-condicionado ligado"></textarea></label>
      <label class="f">Ajuste na tela (dB)</label><div class="row"><input type="number" step="0.5" min="-60" max="60" aria-label="Ajuste na tela em dB"><button type="button">Zerar</button></div>
      <div class="hint">O ajuste só sobe ou desce o desenho. Auto-EQ, médias, desvio do alvo e exportação usam o valor medido.</div><div class="hint" data-k="info"></div>`;
    const ta = d.querySelector('textarea'), n = d.querySelector('input'), z = d.querySelector('button'), src = { mic: 'medida neste app', avg: 'média de posições', file: 'importada', demo: 'simulada' }[m.source] || '—';
    ta.value = m.note || ''; n.value = manOff(m);
    ta.onchange = () => { m.note = ta.value.trim() || undefined; save(); const b = d.previousElementSibling && d.previousElementSibling.querySelector('.det'); if (b) { b.classList.toggle('has', !!m.note); b.title = (m.note ? 'Tem observações. ' : '') + 'Observações e ajuste em dB'; b.setAttribute('aria-label', `${b.title} de "${m.name}"`); } };
    const put = v => { m.off = Math.max(-60, Math.min(60, Number.isFinite(v) ? v : 0)) || undefined; drawTop(); drawBottom(); };
    n.oninput = () => put(parseFloat(n.value)); const nome = () => { const e = d.previousElementSibling && d.previousElementSibling.querySelector('.nm span'); if (e) e.textContent = rowName(m); n.value = manOff(m); save(); }; // só o texto: redesenhar a lista tiraria o foco daqui
    n.onchange = () => { put(parseFloat(n.value)); nome(); }; z.onclick = () => { put(0); nome(); };
    const when = m.date ? new Date(m.date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'data não registrada', q = m.q || {};
    d.querySelector('[data-k=info]').textContent = [src, when, m.device, m.mic, Number.isFinite(m.delayMs) ? `atraso ${n1(m.delayMs, 2)} ms` : '', Number.isFinite(q.peakIn) ? `pico ${n1(q.peakIn).replace('-', '−')} dBFS` : '', Number.isFinite(m.spl) ? `nível ${n1(m.spl)} dB(A)` : ''].filter(Boolean).join(' · ');
    return d;
  }
  function addMeasurement(m) {
    m.id = Date.now() + Math.random(); m.date = m.date || new Date().toISOString(); m.color = m.color || corLivre(st.meas); m.visible = true;
    st.meas.push(m);
    if (isXo(m) && modeKey() === 'room') st.activeBy.xover = m.id; else { st.active = m.id; st.y = null; } // trocou de modo durante a medição da via
    renderList(); redraw(); save();
  }

  // ---------------- Áudio ----------------
  // Escolhas da placa ficam à parte: as listas só existem depois que o navegador libera os dispositivos
  const AUDIO_IDS = ['inDev', 'inCh', 'refCh', 'outDev', 'outCh', 'srSel'];
  const AP = Object.assign({ inDev: '', inCh: '0', refCh: 'int', outDev: '', outCh: 'lr', srSel: '' }, (() => { try { return JSON.parse(localStorage.getItem('aeqm.audio') || '{}'); } catch (e) { return {}; } })());
  const saveAP = () => { try { localStorage.setItem('aeqm.audio', JSON.stringify(AP)); } catch (e) { /* ignora */ } };
  const canSink = 'setSinkId' in (window.AudioContext || window.webkitAudioContext || function () {}).prototype;
  // o macOS pode mostrar uma placa USB como dois dispositivos (entrada e saída) de mesmo nome
  const devName = d => d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim().toLowerCase();
  const AUDIO_HINT = 'Clique em Detectar placas para liberar o acesso e ver os nomes dos dispositivos.';
  function fillSel(id, opts) { // opts: [valor, texto]; mantém visível uma escolha salva que não está disponível agora
    const e = $(id); if (!opts.some(o => o[0] === AP[id])) opts = [...opts, [AP[id], '(indisponível) escolha salva']];
    e.replaceChildren(...opts.map(([v, t]) => new Option(t, v))); e.value = AP[id];
  }
  function fillChannels(nIn, nOut) {
    const tag = i => i < 2 ? (i ? ' (dir.)' : ' (esq.)') : '', rng = n => Array.from({ length: n }, (_, i) => i);
    const ext = v => /^\d+$/.test(v) ? +v + 1 : 0;
    if (!st.audio) { nIn = Math.max(nIn, ext(AP.inCh), ext(AP.refCh)); nOut = Math.max(nOut, ext(AP.outCh)); }
    fillSel('inCh', rng(nIn).map(i => [String(i), `Entrada ${i + 1}${tag(i)}`]));
    fillSel('refCh', [['int', 'Interna (digital)'], ...rng(nIn).map(i => [String(i), `Cabo na entrada ${i + 1}`])]);
    fillSel('outCh', [['lr', 'L + R (saídas 1 e 2)'], ...rng(nOut).map(i => [String(i), `Saída ${i + 1}${tag(i)}`])]);
  }
  async function listDevices() {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.deviceId && d.deviceId !== 'default');
    const of = (k, t) => [['', 'Padrão do sistema'], ...devs.filter(d => d.kind === k).map((d, i) => [d.deviceId, d.label || `${t} ${i + 1}`])];
    st.devs = devs;
    if (devs.some(d => d.kind === 'audioinput')) fillSel('inDev', of('audioinput', 'Entrada')); else $('inDev').replaceChildren(new Option('Padrão do sistema', ''));
    if (canSink && devs.some(d => d.kind === 'audiooutput')) fillSel('outDev', of('audiooutput', 'Saída')); else $('outDev').replaceChildren(new Option('Padrão do sistema', ''));
    $('outDev').disabled = !canSink;
    if (!st.audio) $('audioInfo').textContent = canSink ? AUDIO_HINT : 'Este navegador não permite escolher a placa de saída: defina a saída nos Ajustes do Sistema › Som, ou use o Chrome.';
  }
  async function detectDevices() {
    if (!st.audio) { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); await listDevices(); s.getTracks().forEach(t => t.stop()); }
    else await listDevices();
    const n = k => st.devs.filter(d => d.kind === k).length;
    setStatus(`${n('audioinput')} entrada(s) e ${n('audiooutput')} saída(s) de áudio encontradas`);
  }
  // Captura de 2 canais em blocos de 4096. Roda na thread de áudio (AudioWorklet): desenhar gráficos não faz perder amostras.
  // Navegador sem AudioWorklet: cai no ScriptProcessor, que divide a thread com a tela.
  const CAPTURE_SRC = `registerProcessor('aeq-capture', class extends AudioWorkletProcessor {
    constructor() { super(); this.n = 0; this.novo(); }
    novo() { this.m = new Float32Array(4096); this.r = new Float32Array(4096); }
    process(inputs) {
      const i = inputs[0], m = i[0], r = i[1] || i[0], k = m ? m.length : 128;
      if (m) { this.m.set(m, this.n); this.r.set(r, this.n); }
      this.n += k;
      if (this.n >= 4096) { this.port.postMessage([this.m, this.r], [this.m.buffer, this.r.buffer]); this.n = 0; this.novo(); }
      return true;
    }
  });`;
  async function captureNode(ctx) {
    if (ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([CAPTURE_SRC], { type: 'text/javascript' }));
      try {
        await ctx.audioWorklet.addModule(url);
        return new AudioWorkletNode(ctx, 'aeq-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete' });
      } catch (e) { console.warn('AudioWorklet indisponível, usando ScriptProcessor', e); } finally { URL.revokeObjectURL(url); }
    }
    return ctx.createScriptProcessor(4096, 2, 1);
  }
  async function startAudio() {
    stopAudio();
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive', ...(AP.srSel ? { sampleRate: +AP.srSel } : {}) });
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: {
        deviceId: AP.inDev ? { exact: AP.inDev } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: { ideal: 32 }, ...(AP.srSel ? { sampleRate: { ideal: +AP.srSel } } : {}) } });
      if (canSink && AP.outDev) await ctx.setSinkId(AP.outDev);
      await ctx.resume();
      const track = stream.getAudioTracks()[0], ts = track.getSettings(), src = ctx.createMediaStreamSource(stream), chCount = ts.channelCount || 1;
      const ch = +AP.inCh, ref = AP.refCh === 'int' ? -1 : +AP.refCh;
      if (ch >= chCount) { AP.inCh = '0'; fillChannels(chCount, 2); throw new Error(`a entrada ${ch + 1} não existe nesta placa (o navegador vê ${chCount}). Voltei para a entrada 1; ative de novo.`); }
      if (ref >= chCount || ref === ch) { AP.refCh = 'int'; fillChannels(chCount, 2); throw new Error('o loopback precisa de uma entrada existente e diferente da do microfone. Voltei para a referência interna; ative de novo.'); }
      const split = ctx.createChannelSplitter(Math.max(2, chCount)), merger = ctx.createChannelMerger(2);
      const out = ctx.createGain(); out.gain.value = Math.pow(10, num('outLvl') / 20);
      src.connect(split); split.connect(merger, ch, 0);
      if (ref < 0) out.connect(merger, 0, 1); else split.connect(merger, ref, 1);
      const nOut = Math.max(2, ctx.destination.maxChannelCount || 2);
      try { ctx.destination.channelCount = nOut; ctx.destination.channelInterpretation = 'discrete'; } catch (e) { /* mantém estéreo */ }
      const outMerger = ctx.createChannelMerger(ctx.destination.channelCount); outMerger.connect(ctx.destination);
      const proc = await captureNode(ctx), mute = ctx.createGain(); mute.gain.value = 0;
      merger.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      const tap = ctx.createAnalyser(); tap.fftSize = 4096; out.connect(tap); // só para o VU saber se o app está tocando algo
      const RING = 1 << 19;
      const a = st.audio = { ctx, stream, out, outMerger, nOut: ctx.destination.channelCount, nIn: chCount, extRef: ref >= 0, proc, fs: ctx.sampleRate, mic: new Float32Array(RING), ref: new Float32Array(RING), w: 0, RING, rec: null, peak: -120, peakHold: -120, tap, tapBuf: new Float32Array(4096), vu: vuNew(), inKey: track.label + '|' + ch };
      const onBlock = (m, r) => {
        let pk = 0, pr = 0;
        for (let i = 0; i < m.length; i++) { a.mic[a.w] = m[i]; a.ref[a.w] = r[i]; a.w = (a.w + 1) & (RING - 1); const v = Math.abs(m[i]); if (v > pk) pk = v; const u = Math.abs(r[i]); if (u > pr) pr = u; }
        if (a.rec) { a.rec.mic.push(Float32Array.from(m)); a.rec.ref.push(Float32Array.from(r)); }
        a.peak = 20 * Math.log10(pk + 1e-9); a.peakHold = Math.max(a.peakHold - 0.5, a.peak);
        vuFeed(a, pk, pr, m.length / a.fs); splFeed(a, m, pk);
      };
      if (proc.port) proc.port.onmessage = e => onBlock(e.data[0], e.data[1]);
      else proc.onaudioprocess = e => onBlock(e.inputBuffer.getChannelData(0), e.inputBuffer.getChannelData(1));
      track.onended = () => { if (st.audio === a) { stopAudio(); toast('A placa de entrada foi desconectada.', { err: true }); } };
      await listDevices();
      if (a.nOut <= +AP.outCh) { AP.outCh = 'lr'; toast('A saída salva não existe nesta placa. Voltei para L + R.'); }
      fillChannels(chCount, a.nOut); routeOut(AP.outCh); saveAP();
      document.dispatchEvent(new Event('aeq-audio'));
      $('btnAudio').textContent = 'Desativar áudio'; $('btnAudio').className = 'full';
      $('btnMeasure').disabled = false; $('btnPink').disabled = false; $('btnTest').disabled = false; $('btnFind').disabled = false; $('btnLevels').disabled = false; $('btnVuCheck').disabled = false; $('btnRg').disabled = false;
      // resumo e alertas da placa
      const warn = [], dIn = st.devs.find(d => d.kind === 'audioinput' && d.deviceId === ts.deviceId), dOut = st.devs.find(d => d.kind === 'audiooutput' && d.deviceId === AP.outDev);
      if (ts.sampleRate && ts.sampleRate !== ctx.sampleRate) warn.push(`a entrada está em ${ts.sampleRate} Hz e o app em ${ctx.sampleRate} Hz (há conversão). Iguale na Configuração de Áudio e MIDI do Mac.`);
      if (ts.echoCancellation || ts.noiseSuppression || ts.autoGainControl) warn.push('o navegador manteve processamento de voz ligado; a medição pode ficar errada.');
      if (dIn && dOut && dIn.groupId && dOut.groupId && dIn.groupId !== dOut.groupId && devName(dIn) !== devName(dOut) && ref < 0) warn.push('entrada e saída parecem ser placas diferentes: os relógios podem derivar e afetar delay e fase. Prefira a mesma placa, principalmente no modo Vias.');
      $('audioInfo').textContent = `${ctx.sampleRate} Hz · ${chCount} entrada(s) · ${a.nOut} saída(s) · referência ${ref < 0 ? 'interna' : 'na entrada ' + (ref + 1)}` + warn.map(w => `\n⚠ ${w}`).join('');
      setStatus(`Áudio ativo · ${ctx.sampleRate} Hz · ${chCount} canal(is) de entrada`);
      meterLoop();
    } catch (e) {
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (st.audio && st.audio.ctx === ctx) stopAudio(); else ctx.close();
      saveAP(); throw e;
    }
  }
  const audioError = err => {
    const t = { NotAllowedError: 'acesso ao microfone negado. Libere no navegador e em Ajustes do Sistema › Privacidade › Microfone.', NotFoundError: 'placa não encontrada. Conecte-a e clique em Detectar placas.',
      OverconstrainedError: 'a placa de entrada salva não está conectada. Escolha outra.' }[err.name] || err.message;
    toast('Não foi possível abrir o áudio: ' + t, { err: true }); setStatus('Erro de áudio'); $('audioInfo').textContent = '⚠ ' + t;
  };
  // bipe de 1 kHz, 20 dB abaixo do nível de saída, só no canal escolhido
  async function testOutput() {
    const a = st.audio; if (!a || a.rec || st.live) { toast('Pare a medição antes de testar a saída.'); return; }
    const o = a.ctx.createOscillator(), g = a.ctx.createGain(), t = a.ctx.currentTime + 0.05;
    lockAudio(true); a.vu.mute = true; // bipes são 20 dB mais baixos: não servem para julgar o nível
    try {
      o.frequency.value = 1000; g.gain.setValueAtTime(0, t);
      for (let k = 0; k < 3; k++) { const b = t + k * 0.4; g.gain.setValueAtTime(0, b); g.gain.linearRampToValueAtTime(0.1, b + 0.02); g.gain.setValueAtTime(0.1, b + 0.2); g.gain.linearRampToValueAtTime(0, b + 0.22); }
      o.connect(g); g.connect(a.out); o.start(t); o.stop(t + 1.2);
      setStatus(`Testando ${$('outCh').selectedOptions[0].textContent}: 3 bipes`); await sleep(1500);
      setStatus('Teste concluído. Sem som? Confira placa, canal e volume.');
    } finally { g.disconnect(); a.vu.mute = false; lockAudio(false); }
  }
  // ---------------- Checar níveis (como o "Check levels" do REW) ----------------
  // 1 s de silêncio (ruído de fundo) + sweep curto com o mesmo nível e faixa da medição; o pico do sweep é o pico que a medição terá
  const dbfs = v => 20 * Math.log10(v + 1e-12);
  const stats = arr => { let p = 0, s = 0, n = 0; for (const x of arr) for (let i = 0; i < x.length; i++) { const v = x[i]; p = Math.max(p, Math.abs(v)); s += v * v; n++; } return { peak: dbfs(p), rms: dbfs(Math.sqrt(s / Math.max(1, n))) }; };
  async function checkLevels({ f1 = 15, f2 = 22000, out = AP.outCh, label = '' } = {}) {
    const a = st.audio; if (!a) throw new Error('ative o áudio primeiro.');
    if (a.rec) throw new Error('aguarde a medição terminar.');
    const tocava = stopGen(); stopLive(); vuReset(a); lockAudio(true); const prev = a.route; routeOut(out);
    try {
      setStatus(`Checando níveis${label ? ' — ' + label : ''}: silêncio, medindo o ruído…`); if (tocava) await sleep(1500); // deixa o som do gerador sumir da sala
      a.rec = { mic: [], ref: [] }; await sleep(1000); const quiet = a.rec; a.rec = null;
      const T = 1.5, sw = D.logSweep(a.fs, T, f1, f2), buf = a.ctx.createBuffer(1, sw.length, a.fs); buf.copyToChannel(sw, 0);
      setStatus(`Checando níveis${label ? ' — ' + label : ''}: tocando sweep curto…`);
      a.rec = { mic: [], ref: [] }; const s = a.ctx.createBufferSource(); s.buffer = buf; s.connect(a.out); s.start(a.ctx.currentTime + 0.1);
      await sleep((T + 0.6) * 1000); const loud = a.rec; a.rec = null;
      if (st.audio !== a) throw new Error('o áudio foi interrompido.');
      const n = stats(quiet.mic), sig = stats(loud.mic), ref = stats(loud.ref), outDb = num('outLvl');
      const r = { noise: n.rms, noisePeak: n.peak, peak: sig.peak, rms: sig.rms, snr: sig.rms - n.rms, ref: a.extRef ? ref.peak : null, out: outDb, items: [], suggest: 0 };
      const add = (sev, title, detail) => r.items.push({ sev, title, detail }), TARGET = -12;
      if (n.peak < -110 && sig.peak < -110) add('err', 'Microfone sem sinal', 'Nada chega à entrada. Confira o cabo, o canal do microfone, o +48V ligado na UMC22 e o ganho da entrada.');
      else if (r.snr < 10) add('err', 'O som não chega ao microfone', `O sweep ficou só ${r.snr.toFixed(0)} dB acima do silêncio. Confira a placa e o canal de saída, mutes no DSP, amplificador ligado e volume.`);
      else {
        if (sig.peak > -1) add('err', 'Saturação (clipping)', `Pico de ${sig.peak.toFixed(1).replace('.', ',')} dBFS. Baixe o ganho do microfone na placa ou o nível de saída.`);
        else if (sig.peak > -6) add('warn', 'Nível alto', `Pico de ${sig.peak.toFixed(1).replace('.', ',')} dBFS, pouca folga. Ideal entre -20 e -6 dBFS.`);
        else if (sig.peak < -40) add('err', 'Nível muito baixo', `Pico de ${sig.peak.toFixed(1).replace('.', ',')} dBFS. Suba o nível de saída, o amplificador ou o ganho do microfone.`);
        else if (sig.peak < -20) add('warn', 'Nível baixo', `Pico de ${sig.peak.toFixed(1).replace('.', ',')} dBFS. Ideal entre -20 e -6 dBFS.`);
        else add('ok', 'Nível de entrada bom', `Pico de ${sig.peak.toFixed(1).replace('.', ',')} dBFS (ideal entre -20 e -6).`);
        if (r.snr < 30) add('err', 'Ruído de fundo alto', `Sinal só ${r.snr.toFixed(0)} dB acima do ruído. Faça silêncio, desligue ventiladores e ar-condicionado ou suba o nível.`);
        else if (r.snr < 45) add('warn', 'Relação sinal/ruído razoável', `${r.snr.toFixed(0)} dB. Use um sweep mais longo ou mais repetições para compensar.`);
        else add('ok', 'Relação sinal/ruído boa', `${r.snr.toFixed(0)} dB acima do ruído de fundo.`);
        if (sig.peak > -6 || sig.peak < -20) r.suggest = Math.round(Math.max(-30, Math.min(10, TARGET - sig.peak)));
      }
      if (n.rms > -50) add('warn', 'Ruído de fundo forte na entrada', `${n.rms.toFixed(0)} dBFS RMS em silêncio: ambiente barulhento, zumbido no cabo ou ganho do microfone alto demais.`);
      if (a.extRef) { if (ref.peak < -50) add('err', 'Loopback sem sinal', 'Confira o cabo da saída para a entrada de referência.'); else if (ref.peak > -0.5) add('err', 'Loopback saturando', 'Reduza o ganho da entrada de referência.'); }
      const ts = a.stream.getAudioTracks()[0].getSettings(); if (ts.echoCancellation || ts.autoGainControl || ts.noiseSuppression) add('warn', 'Processamento de voz ligado', 'O navegador está alterando o sinal do microfone.');
      if (r.suggest > 0 && outDb + r.suggest > 0) add('info', 'Nível do app no máximo', `Faltam ${(outDb + r.suggest).toFixed(0)} dB que o app não consegue dar: suba o amplificador ou o ganho do microfone na placa.`);
      r.ok = !r.items.some(i => i.sev === 'err');
      setStatus(`Checagem de níveis: ${r.ok ? (r.items.some(i => i.sev === 'warn') ? 'aceitável, com ressalvas' : 'OK para medir') : 'corrija antes de medir'}`);
      return r;
    } finally { a.rec = null; lockAudio(false); if (st.audio === a) routeOut(prev); }
  }
  function renderLevels(el, r, onApply) {
    if (!r) { el.innerHTML = ''; return; }
    const ic = { ok: '✓', warn: '⚠', err: '✖', info: 'ℹ' }, cls = { ok: 'info', warn: 'warn', err: 'err', info: 'info' };
    const bar = (v, lo, hi) => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100));
    let h = `<div class="lvl full"><div class="lvlrow"><span>Pico</span><i><b style="width:${bar(r.peak, -60, 0)}%;background:${r.peak > -1 ? 'var(--bad)' : r.peak > -6 || r.peak < -20 ? 'var(--warn)' : 'var(--ok)'}"></b><u style="left:${bar(-20, -60, 0)}%;width:${bar(-6, -60, 0) - bar(-20, -60, 0)}%"></u></i><em>${r.peak.toFixed(1).replace('.', ',')} dBFS</em></div>
      <div class="lvlrow"><span>Ruído</span><i><b style="width:${bar(r.noise, -120, 0)}%;background:#8d96a7"></b></i><em>${r.noise.toFixed(0)} dBFS</em></div>
      <div class="lvlrow"><span>S/R</span><i><b style="width:${bar(r.snr, 0, 90)}%;background:${r.snr < 30 ? 'var(--bad)' : r.snr < 45 ? 'var(--warn)' : 'var(--ok)'}"></b></i><em>${r.snr.toFixed(0)} dB</em></div>
      ${r.ref !== null ? `<div class="lvlrow"><span>Loop</span><i><b style="width:${bar(r.ref, -60, 0)}%;background:#3da9fc"></b></i><em>${r.ref.toFixed(1).replace('.', ',')} dBFS</em></div>` : ''}</div>`;
    h += r.items.map(i => `<div class="fd ${cls[i.sev]}"><b>${ic[i.sev]} ${i.title}</b><small>${i.detail}</small></div>`).join('');
    if (r.suggest) h += `<button class="full" data-apply>${r.suggest > 0 ? 'Subir' : 'Baixar'} o nível do app em ${Math.abs(r.suggest)} dB (de ${r.out} para ${Math.max(-40, Math.min(0, r.out + r.suggest))} dB)</button>`;
    el.innerHTML = h;
    const b = el.querySelector('[data-apply]'); if (b) b.onclick = () => { setOutLevel(r.out + r.suggest); b.disabled = true; b.textContent = 'Nível ajustado. Cheque de novo para confirmar.'; onApply && onApply(); };
  }
  function setOutLevel(db) { $('outLvl').value = Math.max(-40, Math.min(0, Math.round(db))); $('outLvl').dispatchEvent(new Event('input')); }

  function lockAudio(on) { if (on) stopGen(); for (const id of [...AUDIO_IDS, 'btnAudio', 'btnDetect', 'btnTest', 'btnFind', 'btnLevels', 'btnVuCheck', 'btnPink', 'btnRg']) $(id).disabled = on || (id === 'outDev' && !canSink) || (['btnTest', 'btnFind', 'btnLevels', 'btnVuCheck', 'btnPink', 'btnRg'].includes(id) && !st.audio); }
  // Nível de saída: o controle da placa e os botões − / + do ruído rosa mostram e mudam o mesmo valor
  function levelUi() {
    const v = num('outLvl'), off = val('liveSrc') === 'none'; // sinal externo: o app não toca nada
    $('outLvlV').textContent = v; $('genV').textContent = `${String(v).replace('-', '−')} dB`;
    $('genDn').disabled = off || v <= -40; $('genUp').disabled = off || v >= 0;
  }
  function stepLevel(d) {
    if (val('sig') !== 'live' || val('liveSrc') === 'none' || st.busy || st.audio && st.audio.rec) return; // não muda o nível no meio de uma medição
    setOutLevel(num('outLvl') + d);
  }
  // spec: 'lr' (canais 1+2) ou índice do canal físico de saída
  function routeOut(spec) {
    const a = st.audio; if (!a) return;
    try { a.out.disconnect(a.outMerger); } catch (e) { /* não conectado */ }
    const chans = spec === 'lr' || spec === undefined || spec === '' ? [0, 1] : [Math.min(+spec, a.nOut - 1)];
    for (const c of chans) a.out.connect(a.outMerger, 0, c);
    a.route = spec;
  }
  // ---------------- Gerador de sinal: tom senoidal ou ruído em banda ----------------
  // Tem nível próprio e vai direto ao canal de saída: não passa pela referência nem muda o nível das medições. Qualquer medição, teste ou sinal do app o desliga.
  const RG_HZ = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000]; // terços de oitava (IEC 61260)
  const rgTxt = f => String(+f.toFixed(f < 100 ? 1 : 0)).replace('.', ',') + ' Hz';
  let rgFc = 1000;
  function rgUi() { // campos → tela; valor inválido volta ao anterior
    const v = parseFloat($('rgHz').value); if (v > 0) rgFc = Math.max(20, Math.min(20000, v)); $('rgHz').value = +rgFc.toFixed(1);
    const near = RG_HZ.reduce((b, f, i) => Math.abs(Math.log(f / rgFc)) < Math.abs(Math.log(RG_HZ[b] / rgFc)) ? i : b, 0), db = num('rgLvl'), [lo, hi] = D.bandEdges(rgFc, +val('rgW')), on = !!st.gen;
    $('rgF').value = near; $('rgF').setAttribute('aria-valuetext', rgTxt(rgFc));
    $('rgLvlV').textContent = String(db).replace('-', '−'); $('rgLvl').setAttribute('aria-valuetext', `${db} dB`);
    const tom = val('rgSom') === 'sine'; $('rgW').hidden = $('rgWLab').hidden = tom;
    putText($('rgInfo'), tom ? 'Uma frequência só. Na sala, o volume muda bastante conforme o lugar em que você ouve.' : `Faixa: ${rgTxt(lo)} a ${rgTxt(hi)}`);
    if ($('btnRg').dataset.on !== String(on)) { $('btnRg').dataset.on = on; $('btnRg').className = (on ? 'stop' : 'go') + ' full'; $('btnRg').innerHTML = on ? ic('stop') + 'Desligar gerador' : ic('speaker') + 'Ligar gerador'; }
  }
  const rgStatus = () => setStatus(`Gerador ligado: ${val('rgSom') === 'sine' ? 'tom' : 'ruído'} de ${rgTxt(rgFc)}, ${String(num('rgLvl')).replace('-', '−')} dB`);
  function rgRoute() {
    const a = st.audio, g = st.gen; if (!a || !g) return; g.lvl.disconnect();
    for (const c of AP.outCh === 'lr' || !AP.outCh ? [0, 1] : [Math.min(+AP.outCh, a.nOut - 1)]) g.lvl.connect(a.outMerger, 0, c);
  }
  function rgFade(v, s) { const t = st.audio.ctx.currentTime; try { v.fade.gain.cancelScheduledValues(t); v.fade.gain.setTargetAtTime(0, t, s / 4); v.src.stop(t + s * 2); } catch (e) { /* já parado */ } }
  const RG_RMS = Math.pow(10, -18 / 20); // mesmo volume elétrico do ruído em banda: −18 dBFS RMS com o nível em 0 dB
  function rgPlay(subida) { // troca o som com transição suave
    const a = st.audio, g = st.gen, tom = val('rgSom') === 'sine', t = a.ctx.currentTime;
    if (tom && g.v && g.v.tom) { g.v.src.frequency.setTargetAtTime(rgFc, t, 0.015); return; } // já é um tom: só desliza até a nova frequência, sem estalo
    const v = { tom, src: tom ? a.ctx.createOscillator() : a.ctx.createBufferSource(), fade: a.ctx.createGain() }, alto = tom ? RG_RMS * Math.SQRT2 : 1;
    if (tom) { v.src.type = 'sine'; v.src.frequency.value = rgFc; }
    else { const x = D.bandNoise(a.fs, rgFc, +val('rgW')), buf = a.ctx.createBuffer(1, x.length, a.fs); buf.copyToChannel(x, 0); v.src.buffer = buf; v.src.loop = true; }
    v.fade.gain.setValueAtTime(0, t); v.fade.gain.linearRampToValueAtTime(alto, t + subida); v.src.connect(v.fade); v.fade.connect(g.lvl); v.src.start();
    if (g.v) rgFade(g.v, 0.1); g.v = v;
  }
  function startGen() {
    const a = st.audio; if (!a) return;
    if (st.busy || a.rec || a.splRun) { toast('Aguarde a medição terminar.'); return; }
    if (st.live && st.live.kind !== 'none') stopLive();
    st.gen = { lvl: a.ctx.createGain(), v: null }; st.gen.lvl.gain.value = Math.pow(10, num('rgLvl') / 20);
    rgRoute(); rgPlay(0.5); rgUi(); rgStatus();
  }
  function stopGen() { // devolve true se estava tocando
    clearTimeout(stopGen.t); const g = st.gen; if (!g) return false;
    if (g.v) rgFade(g.v, 0.05); st.gen = null; rgUi(); setStatus('Gerador desligado'); return true;
  }
  function rgChange() { rgUi(); save(); if (!st.gen) return; clearTimeout(stopGen.t); stopGen.t = setTimeout(() => { if (st.gen) { rgPlay(0.1); rgStatus(); } }, 120); } // espera o controle parar
  $('btnRg').onclick = () => st.gen ? stopGen() : startGen();
  $('rgF').oninput = () => { $('rgHz').value = RG_HZ[+$('rgF').value]; rgChange(); };
  $('rgHz').onchange = $('rgW').onchange = $('rgSom').onchange = rgChange;
  $('rgLvl').oninput = () => { rgUi(); save(); if (st.gen) { st.gen.lvl.gain.setTargetAtTime(Math.pow(10, num('rgLvl') / 20), st.audio.ctx.currentTime, 0.03); rgStatus(); } };

  function stopAudio() {
    stopGen(); stopLive();
    const a = st.audio; if (!a) return;
    a.stream.getTracks().forEach(t => t.stop()); a.ctx.close(); st.audio = null; splT0 = 0;
    $('btnAudio').textContent = 'Ativar áudio'; $('btnAudio').className = 'pri full'; $('btnMeasure').disabled = true; $('btnPink').disabled = true; $('btnTest').disabled = true; $('btnFind').disabled = true; $('btnLevels').disabled = true; $('btnVuCheck').disabled = true; $('btnRg').disabled = true; $('audioInfo').textContent = ''; setStatus('Parado');
  }
  // ---------------- VU de microfone e referência ----------------
  // Limites iguais aos de checkLevels: microfone ideal entre -20 e -6 dBFS e saturado acima de -1; loopback sem sinal abaixo de -50 e saturado acima de -0,5.
  // A referência interna é o próprio sinal digital: pode chegar a 0 dBFS sem saturar.
  const VU_STEPS = [-60, -50, -40, -35, -30, -25, -20, -16, -12, -9, -6, -3]; // o último LED (vermelho) é o de saturação e fica aceso até zerar
  function vuNew() { const c = () => ({ lvl: -120, hold: -120, holdT: 0, run: -Infinity, clip: false }); return { mic: c(), ref: c(), t: 0, playT: 0, lastPlay: -9, mute: false }; }
  function vuReset(a) { const mute = a.vu.mute; a.vu = vuNew(); a.vu.mute = mute; }
  function vuFeed(a, pkMic, pkRef, dt) { // um bloco de áudio
    const V = a.vu; V.t += dt;
    a.tap.getFloatTimeDomainData(a.tapBuf);
    let on = false; for (const v of a.tapBuf) if (Math.abs(v) > 1e-4) { on = true; break; }
    if (on && !V.mute) { V.playT += dt; V.lastPlay = V.t; }
    const tocando = V.t - V.lastPlay < 0.5; // folga para a latência da placa e a chegada do som
    for (const [k, pk] of [['mic', pkMic], ['ref', pkRef]]) {
      const c = V[k], db = 20 * Math.log10(pk + 1e-9);
      c.lvl = Math.max(c.lvl - 20 * dt, db); // queda de 20 dB/s
      if (db >= c.hold || V.t - c.holdT > 1.5) { c.hold = db; c.holdT = V.t; }
      if (db > (k === 'mic' ? -1 : a.extRef ? -0.5 : 0.01)) c.clip = true;
      // nível usado no check: no ruído rosa, o pico recente (acompanha o ajuste do ganho); no sweep, o maior pico desde o início
      if (tocando && !V.mute) c.run = st.live ? c.hold : Math.max(c.run, db);
    }
  }
  function vuVerdict(a, k) { // [ícone, texto]
    const V = a.vu, c = V[k], n = db1(c.run), tocando = V.t - V.lastPlay < 0.5;
    const cedo = c.run === -Infinity || V.playT < 1 || (tocando && !st.live) || a.rec; // sweep começa nos graves: só julga "baixo" no fim
    if (k === 'mic') {
      if (c.clip) return ['err', 'Saturou. Baixe o ganho do microfone ou o nível de saída e zere os picos.'];
      if (V.t > 1 && c.hold < -110) return ['err', 'Sem sinal. Confira o cabo, o canal e o +48 V.'];
      if (c.run > -6) return ['warn', `Alto: ${n} dBFS, pouca folga. Ideal entre −20 e −6.`];
      if (c.run >= -20) return ['ok', `Bom: ${n} dBFS (ideal entre −20 e −6).`];
      if (cedo) return ['info', tocando ? 'Ouvindo o sinal…' : 'Toque o ruído rosa ou um sweep para conferir.'];
      return c.run < -40 ? ['err', `Muito baixo: ${n} dBFS. Suba o ganho do microfone ou o volume.`] : ['warn', `Baixo: ${n} dBFS. Ideal entre −20 e −6.`];
    }
    if (c.clip) return ['err', a.extRef ? 'Saturou. Reduza o ganho da entrada de referência e zere os picos.' : 'Sinal digital acima de 0 dBFS. Baixe o nível de saída.'];
    if (!a.extRef) return c.run > -80 ? ['ok', `Boa: ${n} dBFS, sinal digital do app.`] : ['info', 'Referência interna: aparece quando o app toca um sinal.'];
    if (c.run >= -40) return ['ok', `Boa: ${n} dBFS, sinal chegando pelo cabo.`];
    if (c.run === -Infinity || V.playT < 1 || a.rec) return ['info', tocando ? 'Ouvindo o sinal…' : 'Toque o ruído rosa ou um sweep para conferir.'];
    return c.run < -50 ? ['err', 'Sem sinal no loopback. Confira o cabo e o canal.'] : ['warn', `Baixa: ${n} dBFS. Suba o ganho da entrada de referência.`];
  }
  const VU_ICO = { ok: ['check', 'ok'], warn: ['alert', 'warn'], err: ['error', 'err'], info: ['info', 'info'] };
  const db1 = v => v.toFixed(1).replace('-', '−').replace('.', ',');
  // escreve só quando muda e sem trocar nós: o MutationObserver da acessibilidade não precisa rodar a cada quadro
  const putText = (el, t) => { if (!el.firstChild) el.append(t); else if (el.firstChild.nodeValue !== t) el.firstChild.nodeValue = t; };
  const putAttr = (el, n, v) => { if (el.getAttribute(n) !== v) el.setAttribute(n, v); };
  document.querySelectorAll('.leds').forEach(e => { e.innerHTML = VU_STEPS.map(d => `<i data-z="${d >= -6 ? 'w' : 'g'}"></i>`).join('') + '<i data-z="c"></i>'; });
  document.querySelectorAll('.vuscale').forEach(e => { e.innerHTML = VU_STEPS.map(d => `<span>${[-60, -40, -20, -12, -6].includes(d) ? menos(d) : ''}</span>`).join('') + '<span>clip</span>'; });
  const vuAlvos = { mic: [...document.querySelectorAll('.leds[data-vu="mic"]')], ref: [...document.querySelectorAll('.leds[data-vu="ref"]')] };
  function drawVu() {
    const a = st.audio, ruins = [];
    for (const k of ['mic', 'ref']) {
      const c = a ? a.vu[k] : null;
      for (const e of vuAlvos[k]) [...e.children].forEach((led, i) => {
        const ult = i === VU_STEPS.length, prox = i + 1 < VU_STEPS.length ? VU_STEPS[i + 1] : Infinity;
        led.toggleAttribute('data-on', !!c && (ult ? c.clip : c.lvl >= VU_STEPS[i] || (c.hold >= VU_STEPS[i] && c.hold < prox)));
      });
      const [sev, t] = a ? vuVerdict(a, k) : ['info', 'Áudio desligado. Ative no passo 1 (Equipamento).'], [ico, cls] = VU_ICO[sev];
      if (sev === 'err') ruins.push((k === 'mic' ? 'microfone: ' : 'referência: ') + t);
      if ($('vuPop').hidden) continue;
      putText($('vuName-' + k), k === 'mic' ? 'Microfone' : !a ? 'Referência' : a.extRef ? `Referência (cabo na entrada ${+AP.refCh + 1})` : 'Referência (interna)');
      putText($('vuVal-' + k), c && c.hold > -110 ? `${db1(c.hold)} dBFS` : '—');
      putText($('vuTxt-' + k), t);
      const g = $('vuIco-' + k); putAttr(g, 'class', 'gl gl-' + cls); putAttr(g.firstElementChild, 'href', '#i-' + ico);
    }
    putAttr($('btnVu'), 'aria-label', 'Níveis do microfone e da referência' + (ruins.length ? '. Problema: ' + ruins.join(' ') : ''));
  }
  function showVu(on) { if (on) showSpl(false); $('vuPop').hidden = !on; $('btnVu').setAttribute('aria-expanded', on); drawVu(); }
  $('btnVu').onclick = () => showVu($('vuPop').hidden);
  $('vuClose').onclick = () => { showVu(false); $('btnVu').focus(); };
  $('btnVuZero').onclick = () => { if (st.audio) vuReset(st.audio); drawVu(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('vuPop').hidden) { e.stopImmediatePropagation(); const dentro = $('vuPop').contains(document.activeElement); showVu(false); if (dentro) $('btnVu').focus(); } });
  function meterLoop() {
    drawVu(); drawSpl();
    const a = st.audio; if (!a) { $('inMeter').style.width = '0'; return; }
    const p = Math.max(0, Math.min(1, (a.peakHold + 60) / 60));
    const b = $('inMeter'); b.style.width = (p * 100) + '%'; b.style.background = a.peakHold > -1 ? 'var(--bad)' : a.peakHold > -6 ? 'var(--warn)' : 'var(--ok)';
    putText($('inPeak'), `Pico de entrada: ${a.peakHold.toFixed(1).replace('.', ',')} dBFS` + (a.peakHold > -1 ? ' — CLIPANDO, reduza o nível' : ''));
    requestAnimationFrame(meterLoop);
  }
  // ---------------- Medidor de SPL (nível sonoro) ----------------
  // A calibração (dB SPL − dBFS) vale para uma entrada com um ganho: fica guardada neste navegador por placa e canal.
  const SPLC = (() => { try { return JSON.parse(localStorage.getItem('aeqm.spl')) || {}; } catch (e) { return {}; } })();
  const splCal = () => st.audio && SPLC[st.audio.inKey] || null, splSave = () => { try { localStorage.setItem('aeqm.spl', JSON.stringify(SPLC)); } catch (e) { /* ignora */ } };
  const splNew = (a, n) => D.splMeter(a.fs, n, st.cal && st.cal.f, st.cal && st.cal.v);
  function splFeed(a, m, pk) {
    if (!a.spl || a.splMic !== st.cal) { a.spl = splNew(a, m.length); a.splMic = st.cal; a.splClip = false; } // trocou o arquivo do microfone: recomeça
    a.spl.add(m); if (pk > 0.891) a.splClip = true; // −1 dBFS
    const c = a.splRun; if (c) { c.M.add(m); c.raw.push(Float32Array.from(m)); c.pk = Math.max(c.pk, pk); const r = c.M.read(c.w); if (r) c.lv.push(r); }
  }
  let splT0 = 0;
  function drawSpl() { // número pequeno no cabeçalho (sempre) e placar (quando aberto)
    if (performance.now() - splT0 < 200) return; splT0 = performance.now();
    const a = st.audio, c = splCal(), w = val('splW'), t = val('splT'), r = a && a.spl ? a.spl.read(w) : null, off = c ? c.off : 0, f = v => v < -150 ? '—' : n1(v + off).replace('-', '−');
    const now = r ? f(t === 'fast' ? r.fast : t === 'leq' ? r.leq : r.slow) : '—', un = (c || !a ? 'dB' : 'dBFS') + `(${w})`;
    putText($('splMini'), now); putText($('splMiniU'), !a ? 'SPL' : c ? un : 'dBFS');
    if ($('splPop').hidden) return;
    putText($('splNow'), now); putText($('splUnit'), un + { fast: ' Fast', leq: ' Leq', slow: ' Slow' }[t]);
    putText($('splLeqN'), `L${w}eq`); putText($('splLeq'), r ? f(r.leq) : '—'); putText($('splMax'), r ? f(t === 'fast' ? r.max : r.maxS) : '—');
    const s = r ? Math.floor(r.sec) : 0; putText($('splSec'), r ? (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') : '—');
    putText($('splInfo'), !a ? 'Ative o áudio no passo 1 para medir.' : a.splClip ? 'A entrada saturou: Leq e máximo estão abaixo do valor real. Baixe o ganho, recalibre e zere.' : c ? `Calibrado em ${c.date} (${c.how}). Vale só com o mesmo ganho na placa.` : 'Sem calibração: o valor é relativo (dBFS), não é o volume real.');
    $('splInfo').classList.toggle('bad', !!(a && (a.splClip || !c))); $('btnSplCal').disabled = !a || !!a.splRun; $('btnSplClr').hidden = !c;
    putText($('splIn'), a ? `${$('inDev').selectedOptions[0]?.textContent || 'Microfone'} · canal ${+a.inKey.split('|').pop() + 1}` : '—');
    putText($('splRaw'), r && r.slow > -150 ? `${db1(r.slow)} dBFS(${w})` : '—'); putText($('splOff'), c ? `${db1(c.off)} dB SPL` : 'não calibrado');
  }
  function splFullUi(on) { $('splPop').toggleAttribute('data-full', on); const b = $('splFull'), t = on ? 'Voltar ao tamanho normal' : 'Placar em tela cheia'; b.innerHTML = ic(on ? 'min' : 'max'); b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-pressed', on); }
  function showSpl(on) {
    if (on) { showVu(false); splT0 = 0; } else splFullUi(false);
    $('splPop').hidden = !on; $('btnSpl').setAttribute('aria-expanded', on); $('bbSpl').setAttribute('aria-pressed', on); drawSpl();
  }
  const splBack = () => [$('btnSpl'), $('bbSpl')].find(b => b.offsetParent)?.focus(); // o botão visível: cabeçalho ou barra da ampliação
  $('btnSpl').onclick = $('bbSpl').onclick = () => showSpl($('splPop').hidden);
  $('splClose').onclick = () => { showSpl(false); splBack(); };
  $('splFull').onclick = () => splFullUi(!$('splPop').hasAttribute('data-full'));
  $('btnSplCfg').onclick = () => { const on = $('splCalBox').hidden; $('splCalBox').hidden = !on; $('btnSplCfg').setAttribute('aria-expanded', on); };
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('splPop').hidden || $('ask').open) return; e.stopImmediatePropagation();
    if ($('splPop').hasAttribute('data-full')) { splFullUi(false); return; }
    const dentro = $('splPop').contains(document.activeElement); showSpl(false); if (dentro) splBack();
  });
  // Calibra com um calibrador acústico (tom de 1 kHz em 94 ou 114 dB) ou copiando a leitura de um decibelímetro
  async function splCalibrate() {
    const a = st.audio, ref = val('splRef'), tone = /^\d+$/.test(ref), w = ref === 'C' ? 'C' : 'A', lido = parseFloat($('splRead').value);
    if (!a) throw new Error('ative o áudio primeiro.'); if (a.rec || st.busy) throw new Error('aguarde a medição terminar.');
    if (tone && (st.gen || st.live && st.live.kind !== 'none')) throw new Error('desligue o sinal do app: só o calibrador pode tocar.');
    if (!tone && !(lido >= 30 && lido <= 140)) throw new Error('digite a leitura do decibelímetro, entre 30 e 140 dB.');
    const run = a.splRun = { M: splNew(a, 4096), raw: [], lv: [], pk: 0, w }, seg = tone ? 4 : 8;
    try {
      setStatus(tone ? 'Calibrando: ouvindo o calibrador por 4 s…' : 'Calibrando por 8 s: mantenha o volume constante…'); await sleep(seg * 1000 + 400);
    } finally { a.splRun = null; }
    if (st.audio !== a) throw new Error('o áudio foi interrompido.');
    const r = run.M.read(w), half = run.lv.slice(Math.floor(run.lv.length / 2)).map(x => x.slow), span = Math.max(...half) - Math.min(...half);
    if (!r || r.leq < -75) throw new Error('quase não chega som ao microfone. Confira a entrada e o ganho.');
    if (run.pk > 0.891) throw new Error('a entrada saturou. Baixe o ganho do microfone e repita.');
    if (tone) { const t = D.toneCheck(concat(run.raw), a.fs); if (Math.abs(t.f - 1000) > 50 || t.part < 0.8) throw new Error(`não ouvi um tom limpo de 1 kHz (o mais forte está em ${hzTxt(t.f)}). Encaixe bem o microfone no calibrador ligado.`); }
    if (span > (tone ? 0.5 : 3)) throw new Error(`o nível variou ${n1(span)} dB durante a leitura. ${tone ? 'Encaixe melhor o calibrador' : 'Use um som constante, como o ruído rosa'} e repita.`);
    const off = (tone ? +ref : lido) - r.leq;
    SPLC[a.inKey] = { off: +off.toFixed(2), date: new Date().toLocaleDateString('pt-BR'), how: tone ? `calibrador de ${ref} dB` : 'decibelímetro' }; splSave(); splReset();
    setStatus(`SPL calibrado: fundo de escala ${n1(off)} dB`); toast('SPL calibrado. Não mexa mais no ganho da placa; se mexer, calibre de novo.');
  }
  function splReset() { const a = st.audio; if (a && a.spl) { a.spl.reset(); a.splClip = false; } splT0 = 0; drawSpl(); }
  const splRefUi = () => { const t = /^\d+$/.test(val('splRef')); $('splRead').hidden = $('splReadLbl').hidden = t; putText($('splHow'), t ? 'Encaixe o microfone no calibrador, ligue-o e clique em Calibrar. Precisa ser um tom de 1 kHz.' : 'Ligue o ruído rosa, ponha o decibelímetro ao lado do microfone, digite o que ele mostra (resposta Slow) e clique em Calibrar. O erro do decibelímetro passa para cá.'); };
  $('btnSplCal').onclick = () => splCalibrate().catch(e => { setStatus('SPL não calibrado'); toast('SPL não calibrado: ' + e.message, { err: true }); });
  $('btnSplClr').onclick = () => { if (st.audio && confirm('Remover a calibração de SPL desta entrada?')) { delete SPLC[st.audio.inKey]; splSave(); splReset(); } };
  splFullUi(false); $('btnSplZero').onclick = splReset; $('splRef').addEventListener('change', splRefUi); for (const id of ['splW', 'splT']) $(id).addEventListener('change', () => { splT0 = 0; drawSpl(); });
  const concat = arr => { const n = arr.reduce((s, x) => s + x.length, 0), o = new Float64Array(n); let k = 0; for (const x of arr) { o.set(x, k); k += x.length; } return o; };

  // --- Sweep ---
  const POST = 2.0, POST_MAX = 7; // s gravados após o sweep (cauda + região de ruído usada no cálculo de SNR); em sala muito viva, grava até a cauda sumir
  function processSweep({ recs, fs, T, peakIn, name, device, processing, f1 = 15, f2: f2in = 22000 }) {
    const n = Math.min(...recs.map(r => Math.min(r.y.length, r.x.length)));
    const f2 = Math.min(f2in, fs * 0.48), irs = [], pks = [], arrs = [];
    for (const r of recs) { const ir = D.deconvolve(r.y.subarray(0, n), r.x.subarray(0, n), fs, f1, f2); irs.push(ir); const a = D.arrivalInfo(ir, fs); pks.push(a.i); arrs.push(a); }
    const ir = new Float64Array(irs[0].length); for (const x of irs) for (let i = 0; i < ir.length; i++) ir[i] += x[i] / irs.length;
    const L = num('winL') || 125, R = num('winR') || 500;
    // quanto foi gravado depois do fim do sweep (pela referência), na menor das repetições: define onde ler o ruído e até onde vai a cauda
    const post = Math.min(...recs.map((r, j) => { let mx = 0, e = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(r.x[i])); for (let i = n - 1; i > 0; i--) if (Math.abs(r.x[i]) > mx * 0.1) { e = i; break; } return (n - e - pks[j]) / fs; }));
    const w = D.windowIR(ir, fs, L, R), db = D.irToResponse(w.ir, fs, G);
    const q = D.analyzeSweep({ ir, irs: irs.length > 1 ? irs : null, pks, pk: w.peakIndex, fs, T, f1, f2, winL: L, winR: R, peakIn, post, arr: { leak: arrs.some(a => a.leak), out: arrs.map(a => a.out).find(v => v !== null) ?? null } });
    q.processing = processing; q.T = T; q.reps = recs.length;
    const cx = D.fdwResponse(ir, w.peakIndex, fs, 8, G); // magnitude + fase (janela dependente da frequência), p/ crossover
    return { name, db, source: 'mic', fs, ir: w.ir, irLeft: Math.round(L * fs / 1000), delayMs: w.delayMs, q, device, cx: { re: cx.re, im: cx.im, pk: w.peakIndex }, band: [f1, f2] };
  }
  const lastSec = (blocks, n) => { let k = blocks.length, c = 0; while (k > 0 && c < n) c += blocks[--k].length; return concat(blocks.slice(k)); }; // últimos n valores gravados (arredondado para cima em blocos)
  async function recordSweeps({ f1 = 15, f2 = 22000, out = 'lr', label = '' } = {}) {
    stopLive();
    const a = st.audio, fs = a.fs, T = +val('sweepLen'), reps = +val('reps');
    const sw = D.logSweep(fs, T, f1, f2);
    const buf = a.ctx.createBuffer(1, sw.length, fs); buf.copyToChannel(sw, 0);
    const prevRoute = a.route; routeOut(out); lockAudio(true);
    const recs = []; let clip = -120, tail = POST; vuReset(a);
    try {
    for (let r = 0; r < reps; r++) {
      setStatus(`Medindo ${label}… sweep ${r + 1}/${reps} — silêncio, por favor`);
      a.rec = { mic: [], ref: [] }; a.peakHold = -120;
      const s = a.ctx.createBufferSource(); s.buffer = buf; s.connect(a.out);
      s.start(a.ctx.currentTime + 0.35);
      await sleep((T + 0.35 + tail) * 1000);
      // 1º sweep: se a sala ainda está soando, continua gravando até a cauda sumir no ruído; as repetições usam o mesmo tempo
      while (!r && tail < POST_MAX && a.rec && D.tailFalling(lastSec(a.rec.mic, fs * 0.9), fs)) { setStatus(`Medindo ${label}… gravando o resto da reverberação`); await sleep(500); tail += 0.5; }
      const rec = a.rec; a.rec = null; clip = Math.max(clip, a.peakHold);
      recs.push({ y: concat(rec.mic), x: concat(rec.ref) });
    }
    } finally { a.rec = null; lockAudio(false); if (st.audio === a) routeOut(prevRoute); }
    if (st.audio !== a) throw new Error('o áudio foi interrompido durante a medição.');
    if (a.extRef) { // loopback por cabo: sem sinal ou saturado não há referência válida
      let p = 0; for (const r of recs) for (const v of r.x) p = Math.max(p, Math.abs(v));
      const d = 20 * Math.log10(p + 1e-9);
      if (d < -50) throw new Error(`sem sinal no loopback (${d.toFixed(0)} dBFS). Confira o cabo da saída para a entrada de referência ou use a referência interna.`);
      if (d > -0.5) throw new Error('o loopback está saturando. Reduza o ganho da entrada de referência.');
    }
    setStatus('Analisando…'); await sleep(20);
    const semRef = recs.map((r, j) => D.refRatio(r.x, sw, fs) < 0.25 ? j + 1 : 0).filter(Boolean); // confere cada repetição: uma só sem referência já estraga a média
    if (semRef.length) setStatus('Parado');
    if (semRef.length) throw new Error(`o sweep não apareceu na referência (repetição ${semRef.join(', ')}). ${a.extRef ? 'Confira o cabo do loopback e o canal de referência, ou use a referência interna.' : 'Feche outros programas de áudio.'} Nada foi salvo; meça de novo.`);
    const ts = a.stream.getAudioTracks()[0].getSettings();
    return { recs, fs, T, peakIn: clip, f1, f2, device: $('inDev').selectedOptions[0]?.textContent || '', processing: !!(ts.echoCancellation || ts.autoGainControl || ts.noiseSuppression) };
  }
  async function measureSweep() {
    const m = processSweep({ ...await recordSweeps({ out: AP.outCh }), name: val('mName') });
    m.dspState = val('dspState'); const comEq = st.filters.length && st.eqFor; if (m.dspState === 'app' && comEq) markEq(m); m.mic = MICS[val('micSel')] || ''; addMeasurement(m); bumpName(); showDelay(m.delayMs, undefined, 'Atraso do último sweep');
    const qa = quality(m);
    setStatus(`Medição pronta · qualidade ${qa.score}/100 · atraso ${m.delayMs.toFixed(1).replace('.', ',')} ms · pico ${m.q.peakIn.toFixed(1).replace('.', ',')} dBFS`);
    if (qa.score < 50) st.lower = 'q'; syncTabs(); drawBottom(); nameNew(m).then(ok => ok && askEq(m));
  }
  function bumpName() { const n = $('mName'); const m = n.value.match(/^(.*?)(\d+)$/); if (m) n.value = m[1] + (+m[2] + 1); }

  // Nome dado na hora: a medição já está guardada com o nome sugerido, então fechar a pergunta não perde nada.
  // Devolve false se a pessoa descartou a medição.
  function nameNew(m, { fixa = false } = {}) { // fixa: via ou verificação, que o crossover usa; não se descarta por aqui
    const a = quality(m), dg = diag(m), ruim = dg && a.score < 75 && dg.items[0];
    const igual = !fixa && !isVia(m) && !a.components.falha && st.meas.find(x => x !== m && !isVia(x) && x.dspState === m.dspState && !!x.eqOn === !!m.eqOn && D.samePlace(x, m, G)), aviso = igual ? `Parece o mesmo lugar de "${igual.name}". Se era para ser outra posição, mude o microfone de 30 a 50 cm e meça de novo.` : '';
    if (!val('askName')) { if (ruim) toast(`Qualidade ${a.score}/100. O que mais pesou: ${ruim.title}.`, diagAct(m)); else if (aviso) toast(aviso); return Promise.resolve(true); }
    putText($('nameSame'), aviso); $('nameSame').hidden = !aviso;
    const d = $('nameAsk'), i = $('nameIn'), sug = m.name, q = $('nameQ'), teve = document.activeElement; let sai = '';
    i.value = sug; $('nameKeep').checked = true; $('nameDel').hidden = fixa; $('nameTips').hidden = !(dg && dg.items.length && a.score < 75);
    q.innerHTML = '<b></b><span></span>'; q.firstChild.style.color = scoreColor(a.score); q.firstChild.textContent = `${a.score}/100`; q.lastChild.textContent = `Qualidade: ${a.rating}.${ruim ? ` O que mais pesou: ${ruim.title}.` : ''}`;
    return new Promise(res => {
      for (const [id, v] of [['nameDel', 'del'], ['nameTips', 'dicas'], ['nameOk', 'ok']]) $(id).onclick = e => { e.preventDefault(); sai = v; d.close(); };
      d.onclose = () => {
        if ($('nameKeep').checked === false) { $('askName').checked = false; save(); }
        if (teve && teve.isConnected && teve !== document.body) teve.focus();
        if (sai === 'del') { removeMeas(m); return res(false); }
        const n = i.value.replace(/[<>&"]/g, '').trim(); // o nome entra em tabelas montadas como HTML
        if (sai && n && n !== sug) {
          m.name = n; renderList(); redraw(); save();
          const s = n.replace(/ \(RT\)$/, '').match(/^(.*?)(\d+)$/); if (s && !fixa) $('mName').value = s[1] + (+s[2] + 1); // "Palco 1" → a próxima sugestão é "Palco 2"
        }
        if (sai === 'dicas') showDiag(m); res(true);
      };
      d.showModal(); i.focus(); i.select();
    });
  }
  $('nameAsk').addEventListener('keydown', e => e.stopPropagation()); // os atalhos do app não valem aqui
  $('nameIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('nameOk').click(); } });

  // ---------------- Diagnóstico: por que a nota saiu baixa e o que fazer ----------------
  const dCache = new Map();
  function diag(m) { // só para o que tem dados de qualidade
    if (!m || m.source === 'file' || m.source === 'file-cx') return null;
    const c = criteria(m);
    if (m.coh) { // um sweep do mesmo projeto diz quanto som direto chega ao microfone
      const s = [...st.meas].reverse().find(x => x.source === 'mic' && !isVia(x) && x.q && x.q.rt && x.q.snr && D.median(Array.from(x.q.snr)) >= 20 && !D.captureFault(x)), b = s && s.q.rt.find(x => x.f === 1000);
      if (b && b.drr < -3) c.direto = { nome: s.name, drr: b.drr };
    }
    const key = m.id + '|' + JSON.stringify(c); if (!dCache.has(key)) { if (dCache.size > 60) dCache.clear(); dCache.set(key, D.diagnose({ ...m, db: measDb(m) }, c, G)); }
    return dCache.get(key);
  }
  const diagAct = m => { const g = diag(m); return g && g.items.length && quality(m).score < 75 ? { act: ['Como melhorar', () => showDiag(m)] } : {}; };
  const ACOES = { levels: () => 'Checar níveis agora', delay: () => 'Abrir o Delay finder', sweep: a => `Usar sweep de ${a.T} s e ${a.reps} repetições`, range: a => `Começar o Auto-EQ em ${a.lo} Hz` };
  let diagId = null, diagDe = null;
  function showDiag(m) {
    const g = diag(m), P = $('diagPop'); if (!g) return; if (P.hidden) diagDe = document.activeElement; diagId = m.id;
    const v = quality(m).score, sala = g.items.filter(i => i.onde === 'sala').length, fazer = g.items.length - sala;
    $('diagName').textContent = m.name; $('diagNow').textContent = v; $('diagNow').style.color = scoreColor(v); $('diagEst').hidden = g.best === null; $('diagBest').textContent = g.best ?? ''; $('diagBest').style.color = scoreColor(g.best);
    $('diagSum').textContent = g.best === null ? 'Resolva o primeiro item e meça de novo. Só então o app consegue avaliar o resto.' : !g.items.length ? 'Nada a corrigir: esta medição serve para calcular o EQ.' : !fazer ? 'O que tira pontos vem da sala. Repetir a medição não muda a nota: faça a média de 3 a 9 posições.'
      : `Corrija na ordem abaixo e meça de novo. A nota estimada supõe que ${fazer === 1 ? 'esse item foi resolvido' : 'esses itens foram resolvidos'}${sala ? '; o que é da sala continua pesando' : ''}.`;
    const G1 = [['medir', 'Ao medir'], ['equip', 'No equipamento'], ['sala', 'Da sala: não depende de medir de novo']], tag = Object.fromEntries(G1);
    $('diagBody').replaceChildren(...g.items.map((it, k) => {
      const d = document.createElement('div'); d.className = 'fd ' + (it.onde === 'sala' ? 'info' : it.gain >= 20 ? 'err' : 'warn');
      d.innerHTML = '<b><span></span><em></em></b><small><i></i><p></p><ul></ul></small>'; d.querySelector('span').textContent = `${k + 1}. ${it.title}`; d.querySelector('em').textContent = it.gain ? `−${it.gain} pts` : ''; d.querySelector('i').textContent = tag[it.onde]; d.querySelector('p').textContent = it.why;
      d.querySelector('ul').append(...it.steps.map(t => Object.assign(document.createElement('li'), { textContent: t })));
      if (it.act && !(it.act.k === 'range' && isVia(m))) { const b = document.createElement('button'); b.type = 'button'; b.textContent = ACOES[it.act.k](it.act); b.onclick = () => diagDo(it.act); d.append(b); }
      return d;
    }));
    if (P.hidden) { showVu(false); showSpl(false); } P.hidden = false; P.scrollTop = 0; $('diagX').focus();
  }
  function closeDiag() { const P = $('diagPop'); if (P.hidden) return; const dentro = P.contains(document.activeElement); P.hidden = true; diagId = null; if (dentro && diagDe && diagDe.isConnected && diagDe.offsetParent) diagDe.focus(); }
  function diagDo(a) {
    const set = (id, v) => { const e = $(id); e.value = String(v); e.dispatchEvent(new Event('change', { bubbles: true })); };
    if (a.k === 'sweep') { set('sweepLen', a.T); set('reps', a.reps); save(); toast(`Próximas medições: sweep de ${a.T} s, ${a.reps} repetições.`); return; }
    if (a.k === 'range') { const m = st.meas.find(x => x.id === diagId); set('fLo', a.lo); redraw(); save(); if (m) showDiag(m); toast(`O Auto-EQ agora começa em ${a.lo} Hz. A nota foi recalculada para essa faixa.`); return; }
    if (!st.audio) { toast('Ative o áudio no passo 1 (Equipamento) primeiro.'); return; }
    closeDiag(); setBig('');
    if (st.mode === 'xover') { toast('Use o botão de níveis ao lado da via, no passo 2.'); return; }
    setSig(a.k === 'delay' ? 'live' : val('sig')); openStep('medir', 'sec-sig', a.k === 'delay' ? 'btnFind' : 'btnLevels'); if (a.k === 'levels') $('btnLevels').click();
  }
  $('diagX').onclick = closeDiag;
  document.addEventListener('click', e => { const b = e.target.closest('[data-diag]'); if (b) { const m = st.meas.find(x => String(x.id) === b.dataset.diag); if (m) showDiag(m); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('diagPop').hidden && !$('ask').open) { e.stopImmediatePropagation(); closeDiag(); } });

  // --- Tempo real (função de transferência de dois canais; sinal: ruído rosa, música ou externo) ---
  let music = null; // { name, data: Float32Array, fs }
  const liveLabel = on => on ? ic('stop') + 'Desligar ' + (st.live ? srcName(st.live.kind) : 'tempo real') : ic('speaker') + ({ file: 'Tocar música e medir', none: 'Ouvir sinal externo' }[val('liveSrc')] || 'Ligar ruído rosa');
  function syncLiveUi() {
    syncBig();
    if (!st.live) $('btnPink').innerHTML = liveLabel(false);
    $('btnReset').disabled = !st.live; $('dlyUp').disabled = $('dlyDn').disabled = !st.live;
    levelUi();
    const k = val('liveSrc'), ext = AP.refCh !== 'int';
    putText($('srcInfo'), k === 'file' ? (music ? `Música: ${music.name}. Use uma faixa cheia, com graves e agudos; o app ignora as frequências que ela não está tocando.` : 'Escolha um arquivo de áudio ao ligar. Ele toca em loop, só neste computador.')
      : k === 'none' ? (ext ? 'O app não toca nada: mede o sinal que chega no cabo de referência, como a saída da mesa de som.' : 'O app não toca nada. Sem cabo de referência, só o RTA e o espectrograma funcionam.') : '');
  }
  async function loadMusic(file) {
    const a = st.audio; if (!a) throw new Error('ative o áudio primeiro.');
    if (file.size > 80e6) throw new Error('arquivo grande demais (máximo 80 MB).');
    const b = await a.ctx.decodeAudioData(await file.arrayBuffer()), n = Math.min(b.length, b.sampleRate * 600), d = new Float32Array(n); let pk = 0;
    for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] += x[i] / b.numberOfChannels; }
    for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); if (!(pk > 0)) throw new Error('o arquivo está em silêncio.');
    for (let i = 0; i < n; i++) d[i] *= 0.5 / pk; // pico em −6 dBFS
    music = { name: file.name, data: d, fs: b.sampleRate };
  }
  function startLive() {
    const a = st.audio, fs = a.fs, kind = val('liveSrc') || 'pink'; vuReset(a);
    let src = null, fade = null;
    if (kind !== 'none') {
      stopGen();
      const sig = kind === 'file' ? music : { data: D.pinkNoise(fs), fs };
      const buf = a.ctx.createBuffer(1, sig.data.length, sig.fs); buf.copyToChannel(sig.data, 0);
      src = a.ctx.createBufferSource(); src.buffer = buf; src.loop = true; fade = a.ctx.createGain(); // entra em 0,5 s, sem susto
      fade.gain.setValueAtTime(0, a.ctx.currentTime); fade.gain.linearRampToValueAtTime(1, a.ctx.currentTime + 0.5); src.connect(fade); fade.connect(a.out); src.start();
    }
    const hasRef = kind !== 'none' || a.extRef, mode = val('fftPow');
    const L = st.live = { src, fade, kind, hasRef, mode, bands: D.tfPlan(mode), lag: manualLag(), n: 0, w: a.w, t0: performance.now(), trackT: 0, trackN: 0 };
    $('btnPink').innerHTML = liveLabel(true); $('btnPink').className = 'stop full pn-only'; $('btnCapture').style.display = hasRef ? '' : 'none'; syncLiveUi();
    if (!hasRef) { if (!['rta', 'sg'].includes(st.lower)) { st.lower = 'rta'; syncTabs(); } }
    else if (st.lower === 'ir' || st.lower === 'q' || st.lower === 'eq') { st.lower = 'ph'; syncTabs(); }
    setStatus(!hasRef ? 'Tempo real: só RTA e espectrograma (sem referência)' : L.lag === null ? 'Tempo real: procurando atraso…' : `Tempo real · atraso ${(L.lag / a.fs * 1000).toFixed(2).replace('.', ',')} ms (fixo)`);
    L.timer = setInterval(liveTick, 120);
  }
  function stopLive() {
    const L = st.live; if (!L) return;
    clearInterval(L.timer); try { L.src.stop(); L.fade.disconnect(); } catch (e) { /* já parado, ou sem sinal próprio */ }
    st.live = null;
    $('btnPink').className = 'go full pn-only'; $('btnCapture').style.display = 'none'; syncLiveUi(); setStatus('Tempo real desligado');
    redraw();
  }
  function readRing(arr, end, n, a) { const o = new Float64Array(n); for (let i = 0; i < n; i++) o[i] = arr[(end - n + i + a.RING * 4) & (a.RING - 1)]; return o; }
  function findDelay(a) { // resposta ao impulso estimada do ruído (H = Y·X* / |X|²) + primeira chegada, como no sweep
    const n = 1 << 16, M = n * 2, end = a.w;
    const y = readRing(a.mic, end, n, a), x = readRing(a.ref, end, n, a);
    const yr = new Float64Array(M), yi = new Float64Array(M), xr = new Float64Array(M), xi = new Float64Array(M);
    yr.set(y); xr.set(x); D.fft(yr, yi); D.fft(xr, xi);
    let px = 0; for (let k = 0; k < M; k++) px += xr[k] * xr[k] + xi[k] * xi[k]; const eps = 1e-3 * px / M;
    for (let k = 0; k < M; k++) { const r = yr[k] * xr[k] + yi[k] * xi[k], i = yi[k] * xr[k] - yr[k] * xi[k], d = xr[k] * xr[k] + xi[k] * xi[k] + eps; yr[k] = r / d; yi[k] = i / d; }
    D.fft(yr, yi, true);
    const h = yr.subarray(0, n / 2), best = D.arrivalIndex(h, a.fs);
    let mx = 0, s = 0, s2 = 0; for (let k = 0; k < h.length; k++) { const v = Math.abs(h[k]); mx = Math.max(mx, v); s += v; s2 += v * v; }
    const m = s / h.length, sd = Math.sqrt(Math.max(1e-30, s2 / h.length - m * m));
    return { lag: best, conf: (mx - m) / sd }; // conf: altura do pico em desvios-padrão do resto
  }
  function showDelay(ms, conf, how) {
    $('dlyMs').value = ms.toFixed(2);
    const ext = st.audio && st.audio.extRef;
    $('dlyInfo').textContent = `${how}: ${ms.toFixed(2).replace('.', ',')} ms` + (ext ? ` ≈ ${(ms * 0.343).toFixed(2).replace('.', ',')} m até o microfone` : ' (inclui a latência da placa: compare entre caixas, a diferença é o que vale)')
      + (conf === undefined ? '' : conf < 8 ? ' · ⚠ pico fraco: aumente o nível ou reduza o ruído e tente de novo' : ' · pico claro');
  }
  const manualLag = () => { const v = $('dlyMs').value; return v === '' || !st.audio ? null : Math.max(0, Math.round(+v * st.audio.fs / 1000)); };
  async function delayFinder() {
    const a = st.audio; if (!a) return;
    if (a.rec || st.busy) { toast('Aguarde a medição terminar.'); return; }
    if (st.live && !st.live.hasRef) { toast('Sem referência não há atraso para medir. Use o cabo de referência ou o ruído rosa.'); return; }
    $('btnFind').disabled = true;
    try {
      let src = null;
      if (!st.live) { // toca ruído rosa só para achar o atraso
        stopGen();
        const noise = D.pinkNoise(a.fs), buf = a.ctx.createBuffer(1, noise.length, a.fs); buf.copyToChannel(noise, 0);
        routeOut(AP.outCh); src = a.ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(a.out); src.start();
        setStatus('Delay finder: tocando ruído rosa…'); await sleep(2000);
      }
      if (st.audio !== a) throw new Error('o áudio foi interrompido.');
      const r = findDelay(a); if (src) src.stop();
      if (a.extRef) { let p = 0; for (let i = 0; i < 4096; i++) p = Math.max(p, Math.abs(a.ref[(a.w - 1 - i) & (a.RING - 1)])); if (p < 0.003) throw new Error('sem sinal no loopback. Confira o cabo ou use a referência interna.'); }
      const ms = r.lag / a.fs * 1000;
      if (r.conf < 8) { $('dlyInfo').textContent = `⚠ Pico fraco (resultado ${ms.toFixed(2).replace('.', ',')} ms não aplicado): aumente o nível, faça silêncio ou confira se o som chega ao microfone, e tente de novo.`; setStatus('Delay finder: resultado pouco confiável, não aplicado'); return; }
      showDelay(ms, r.conf, 'Delay finder');
      if (st.live) { st.live.lag = r.lag; resetLive(); }
      setStatus(`Atraso encontrado: ${ms.toFixed(2).replace('.', ',')} ms` + (r.conf < 8 ? ' (pouco confiável)' : ''));
    } catch (e) { toast('Delay finder: ' + e.message, { err: true }); }
    $('btnFind').disabled = !st.audio;
  }
  function resetLive() { const L = st.live; if (!L) return; L.n = 0; L.bands.forEach(D.tfReset); L.w = st.audio ? st.audio.w : 0; }
  function setLag(lag, how) { // muda o atraso com o tempo real ligado e recomeça a média
    const L = st.live, a = st.audio; if (!L || !a) return; L.lag = Math.max(0, lag); const ms = L.lag / a.fs * 1000;
    $('dlyMs').value = ms.toFixed(2); putText($('dlyInfo'), `${how}: ${ms.toFixed(2).replace('.', ',')} ms (${L.lag} amostras)`); resetLive();
  }
  // Seguir o atraso: mede de novo a cada 1 s e só muda quando duas medidas seguidas concordam (±2 amostras) e fogem da atual
  function trackDelay(a, L) {
    if (performance.now() - L.trackT < 1000) return; L.trackT = performance.now();
    const r = findDelay(a); if (r.conf < 8 || Math.abs(r.lag - L.lag) <= 3) { L.trackN = 0; return; }
    if (L.trackN && Math.abs(r.lag - L.trackLag) <= 2) { L.trackN = 0; setLag(r.lag, 'Atraso seguido'); } else { L.trackN = 1; L.trackLag = r.lag; }
  }
  function liveTick() {
    const a = st.audio, L = st.live; if (!a || !L) return;
    if (performance.now() - L.t0 < (L.hasRef ? 2000 : 700)) return; // enche o buffer e espera a entrada gradual do sinal
    if (L.hasRef && L.lag === null) {
      const r = findDelay(a); L.lag = r.lag; showDelay(r.lag / a.fs * 1000, r.conf, 'Atraso automático'); setStatus(`Tempo real · atraso ${(L.lag / a.fs * 1000).toFixed(2).replace('.', ',')} ms · ${L.mode === 'mtw' ? 'janela múltipla' : 'FFT ' + (1 << +L.mode)}`);
    }
    if (L.hasRef && val('dlyTrack')) trackDelay(a, L);
    const end = a.w, novo = (end - L.w + a.RING) & (a.RING - 1); if (!novo && L.n) return; L.w = end; L.n++;
    const lag = L.lag || 0, al = +val('avgT'), gated = L.hasRef && val('refGate');
    for (const b of L.bands) { // janelas curtas cabem várias vezes entre duas atualizações: usa todas, com 50% de sobreposição
      const hop = b.N / 2, nf = Math.max(1, Math.min(12, Math.round(novo / hop))), ak = Math.pow(al, 1 / nf);
      for (let j = nf - 1; j >= 0; j--) D.tfAdd(b, readRing(a.mic, end - j * hop, b.N, a), readRing(a.ref, end - j * hop - lag, b.N, a), ak, gated ? { dt: Math.max(1, novo) / a.fs / nf } : null);
    }
    const cal = calCurve(), sv = smoothArg(val('smView')), comCal = d => cal ? d.map((v, i) => v - cal[i]) : d, mc = micCal(), comMic = d => mc ? d.map((v, i) => v - mc[i]) : d;
    const bR = L.bands.find(b => b.N === 16384) || L.bands[0], nb = +val('rtaBand') || 24;
    L.rta = comMic(D.bandPower(bR, bR.Syy, a.fs, nb)); L.rtaNow = comMic(D.bandPower(bR, bR.last, a.fs, 24)); if (val('rtaPeak')) L.rtaPk = comMic(D.bandPower(bR, bR.peak, a.fs, nb));
    sgPush(L, SG.ix.map(i => L.rtaNow[i]));
    if (L.hasRef) {
      const r = D.tfRead(L.bands, a.fs, val('magAvg'), G);
      let quiet = 0, tot = 0; for (let i = gi(40); i <= gi(16000); i++) { tot++; if (r.act[i] < 0.1) quiet++; } L.quiet = quiet / tot; // parte da faixa sem sinal na referência agora
      L.raw = r.db; L.phRaw = { re: r.re, im: r.im }; L.ph = sv ? D.smoothCx(r.re, r.im, sv, G) : L.phRaw;
      L.tf = comCal(D.smooth(r.db, sv, G)); // a captura guarda a curva crua: a calibração entra depois, em measDb
      L.coh = D.smooth(r.coh.map(v => 10 * Math.log10(v + 1e-12)), 12, G).map(v => Math.pow(10, v / 10));
      if (!st.y && L.n === 3) { const med = L.tf[gi(1000)]; st.y = [med - 35, med + 20]; }
    }
    drawTop(); drawBottom(true);
  }
  // ---------------- Auto-EQ ----------------
  // Definição do Q do processador (ver qFactor em dsp.js). Só entra no cálculo quando não é a padrão; sem perfil, limita o Q digitado a 16, o teto mais comum
  const qOpts = () => val('qDef') === 'sym' ? { qDef: 'sym', qMax: curProc() ? D.qTop(curProc()) : 16 } : {};
  const setQd = fl => { fl.forEach(f => { if (val('qDef') === 'sym') f.qd = 'sym'; else delete f.qd; }); return fl; };
  function qDefChanged() {
    setQd(st.filters); renderTable(); redraw(); save(); const tinha = window.XO && XO.getState().res; document.dispatchEvent(new Event('aeq-proc'));
    const t = [st.filters.some(f => f.auto) && 'Os filtros da tabela continuam os mesmos; a previsão mudou. Volte à medição sem EQ e calcule de novo.', tinha && 'O crossover também precisa ser calculado de novo.'].filter(Boolean); if (t.length) toast(t.join(' '));
  }
  function eqSettings() {
    return {
      fs: +val('eqFs'), fLo: num('fLo'), fHi: num('fHi'), maxFilters: Math.max(1, num('maxF')),
      maxBoost: num('maxBoost'), overallBoost: num('overallBoost'), maxCut: Math.min(0, num('maxCut')), flatness: Math.max(0.1, num('flat')),
      allowNarrow: val('narrow'), varyQ: val('varyQ'), allowLS: val('allowLS'), allowHS: val('allowHS'), shelfMax: 12,
      restrictToCrossings: val('cross'), ...qOpts(),
    };
  }
  function runEQ(optimizeOnly) {
    const m = activeMeas(); if (!m) { toast('Selecione ou faça uma medição primeiro.'); return; }
    const s = eqSettings();
    const manual = st.filters.filter(f => !f.auto);
    s.fixed = manual;
    if (optimizeOnly) { s.initial = st.filters.filter(f => f.auto && f.enabled !== false); if (!s.initial.length) { toast('Não há filtros automáticos para otimizar.'); return; } }
    const basis = m.dspState || 'other';
    if (basis !== 'flat' && basis !== 'app' && !confirm(`O estado do EQ do processador durante "${m.name}" ${basis === 'mixed' ? 'não é o mesmo em todas as posições' : 'é desconhecido'}.\n\nSe já havia um EQ de sala programado, o novo cálculo pode corrigir de novo o que já foi corrigido. O recomendado é zerar o EQ de sala, marcar "Plano" e medir de novo.\n\nCalcular mesmo assim?`)) return;
    const qa = quality(m);
    if (val('useW')) s.weight = qa.weight;
    if (val('noNull')) s.noBoost = qa.noBoost;
    if (qa.score < 50 && !confirm(`A medição "${m.name}" tem índice de qualidade ${qa.score}/100 (${qa.rating}).\n\n` +
      qa.findings.filter(f => f.sev !== 'info').map(f => '• ' + f.title).join('\n') + '\n\nOs filtros podem ficar errados. Calcular mesmo assim?')) return;
    if (val('tFit') && !optimizeOnly && !applyFit(m)) toast($('fitInfo').textContent + ' Usei o alvo que já estava na tela.');
    const target = computeTarget(m), sm = D.smooth(measDb(m), smoothArg(val('smEq')), G);
    const t0 = performance.now();
    s.boostFrom = D.naturalLow(sm, target, G); // não força o sub abaixo do que ele reproduz
    s.floor = D.targetFloor(targetOpts()); // nem gasta filtro onde o próprio alvo já cortou os graves
    const r = D.autoEQ(sm, target, s, G);
    st.filters = pa2Round([...manual, ...r.filters].sort((a, b) => a.fc - b.fc)); st.range = r.range; st.eqBasis = basis; st.eqFor = m.id;
    renderTable(); redraw(); save();
    setStatus(`Auto-EQ: ${r.filters.length} filtro(s) · ${fmtHz(r.range[0])}–${fmtHz(r.range[1])} Hz`);
    drawBottom();
  }
  function rms(m) {
    if (!m || !st.range) return null;
    const target = D.targetShape(targetOpts(), G).map(v => v + num('tLevel'));
    const sm = D.smooth(measDb(m), smoothArg(val('smEq')), G), eq = eqPred(m);
    const [a, b] = idxRange(st.range[0], st.range[1]);
    let s0 = 0, s1 = 0; for (let i = a; i <= b; i++) { const d = sm[i] - target[i]; s0 += d * d; s1 += (d + eq[i]) ** 2; }
    return [Math.sqrt(s0 / (b - a + 1)), Math.sqrt(s1 / (b - a + 1))];
  }
  function preamp() { const eq = D.eqDb(st.filters, +val('eqFs'), G); let mx = 0; G.forEach((f, i) => { if (f >= 20 && f <= 20000) mx = Math.max(mx, eq[i]); }); return -Math.ceil(mx * 10) / 10; }
  function updateKPIs() {
    const am0 = activeMeas(), r = rms(am0), dentro = eqIn(am0);
    const vg = (v, d) => menos(+v.toFixed(d)).replace('.', ','), temEq = !dentro && st.filters.some(f => f.enabled !== false);
    $('kBefore').textContent = r ? vg(r[0], 2) : '—';
    $('kArrow').hidden = !(r && temEq); $('kAfter').textContent = r && temEq ? vg(r[1], 2) : '';
    // com média de posições, o número que importa é o das posições, não o da curva média (que esconde as diferenças entre elas)
    const pr = r && temEq && am0.posIds && st.eqFor === am0.id ? posRows(am0).filter(x => x.role === 'ajuste') : [], md = k => pr.reduce((s, x) => s + x[k], 0) / pr.length;
    if (pr.length > 1) { $('kBefore').textContent = vg(md('before'), 2); $('kAfter').textContent = vg(md('after'), 2); }
    $('kLab').textContent = pr.length > 1 ? `Desvio do alvo, média de ${pr.length} posições` : 'Desvio do alvo (RMS)';
    const dl = pr.length > 1 ? md('after') - md('before') : r && temEq ? r[1] - r[0] : null;
    $('kDelta').textContent = dl === null ? '' : (dl <= 0 ? '▼ ' : '▲ ') + vg(Math.abs(dl), 2); $('kDelta').className = 'delta' + (dl === null ? '' : dl <= 0 ? ' good' : ' bad');
    $('kDelta').setAttribute('aria-label', dl === null ? '' : `${dl <= 0 ? 'melhora de' : 'piora de'} ${vg(Math.abs(dl), 2)} dB`);
    $('kPre').textContent = st.filters.length ? vg(preamp(), 1) : '—';
    const tl = num('tTol'); let tolTxt = ''; // quanto da faixa está dentro da tolerância (com o EQ previsto, se houver)
    if (am0 && tl > 0) { const t = D.targetShape(targetOpts(), G), lv = num('tLevel'), sm = D.smooth(measDb(am0), smoothArg(val('smEq')), G), eq = eqPred(am0), [a, b] = st.range ? idxRange(...st.range) : idxRange(num('fLo'), num('fHi'));
      const pct = e => { let c = 0; for (let i = a; i <= b; i++) if (Math.abs(sm[i] + (e ? eq[i] : 0) - t[i] - lv) <= tl) c++; return Math.round(c / (b - a + 1) * 100); };
      if (b > a) tolTxt = ` · dentro de ±${vg(tl, 1)} dB: ${pct(false)}%${temEq ? ` → ${pct(true)}%` : ''}${st.range ? '' : ` (${fmtHz(num('fLo'))}–${fmtHz(num('fHi'))} Hz)`}`; }
    $('kTol').textContent = (pr.length > 1 ? ` · na curva média ${vg(r[0], 1)} → ${vg(r[1], 1)} dB` : '') + tolTxt; $('kTol').parentNode.title = $('kTol').parentNode.textContent;
    // o EQ foi calculado para outra medição: os números acima não dizem se ele é bom
    const ef = eqMeas(), outra = ef && am0 && ef.id !== am0.id && temEq; $('kFor').hidden = !outra && !dentro; $('kFor').classList.toggle('ok', dentro); $('kFor').textContent = dentro ? 'Resultado medido, já com este EQ' : outra ? `EQ calculado para “${ef.name}”, não para “${am0.name}”` : '';
    $('kRange').textContent = st.range ? `${fmtHz(st.range[0])}–${fmtHz(st.range[1])} Hz`.replace(/\./g, ',') : 'definida pelo Auto-EQ';
    const am = activeMeas(), qa = quality(am); $('kQ').textContent = qa ? qa.score : '—'; $('kQ').style.color = qa ? scoreColor(qa.score) : ''; $('kQname').textContent = am ? am.name : 'nenhuma medição ativa';
    const n = st.filters.length, nOn = st.filters.filter(f => f.enabled !== false).length; $('kCount').textContent = n ? `${nOn} de ${n} ligados` : 'nenhum';
    ['kBefore', 'kPre', 'kQ'].forEach(id => $(id).closest('.val').classList.toggle('semvalor', $(id).textContent === '—'));
    $('kMode').textContent = st.filters.length ? ({ flat: 'substituição completa', app: 'incremental (soma ao EQ já programado)' }[st.eqBasis] || 'estado do processador desconhecido') : '—';
    $('kMode').style.color = st.filters.length && !['flat', 'app'].includes(st.eqBasis) ? 'var(--warn)' : ''; $('kMode').title = $('kMode').textContent;
    renderPosReport(); boostHint();
  }
  function posRows(m) {
    const ids = m.posIds || [], list = [];
    for (const id of ids) { const x = st.meas.find(v => v.id === id); if (x) list.push({ x, role: 'ajuste' }); }
    for (const x of st.meas) if (x.visible && x !== m && !ids.includes(x.id) && !x.posIds && !isVia(x) && !eqIn(x)) list.push({ x, role: 'validação' }); // uma via sozinha não é uma posição
    if (!list.length || !st.range) return [];
    const shape = D.targetShape(targetOpts(), G), eq = D.eqDb(st.filters, +val('eqFs'), G), [a, b] = idxRange(st.range[0], st.range[1]), sv = smoothArg(val('smEq'));
    return D.positionReport(list.map(({ x, role }) => ({ name: x.name, role, db: D.smooth(measDb(x), sv, G) })), eq, shape, a, b, G);
  }
  // Efeito previsto do EQ em cada posição: as que entraram na média (ajuste) e as outras visíveis (validação)
  // EQ calculado de uma medição só (sem média de posições)
  const eqMeas = () => st.meas.find(x => x.id === st.eqFor);
  const singlePos = () => { const m = eqMeas(); return !!(m && !m.posIds && m.source !== 'demo' && st.filters.some(f => f.auto)); };
  // O limite total vale para a soma dos filtros e pode anular o limite por filtro
  function boostHint() {
    const a = num('maxBoost'), b = num('overallBoost'), on = a > b; $('boostHint').hidden = !on;
    putText($('boostHint'), on ? `⚠ Cada filtro pode reforçar até ${n1(a)} dB, mas a soma deles está limitada a ${n1(b)} dB pelo “Reforço máx. total”${document.body.classList.contains('basic') ? ' (aparece nas opções avançadas)' : ''}. Reforçar mais gasta potência e raramente ajuda.` : '');
  }
  function renderPosReport() {
    const P = $('posReport'); if (!P) return; const aberto = !!P.querySelector('details[open]');
    const m = st.meas.find(x => x.id === st.eqFor) || activeMeas(); // a medição para a qual o EQ foi calculado
    if (!m || !st.filters.length || !st.range) { P.innerHTML = ''; return; }
    const rep = posRows(m); if (!rep.length && singlePos()) { P.innerHTML = '<div class="hint" style="padding:4px 12px;color:var(--warn)">⚠ <b>Este EQ vale só para o ponto medido.</b> A 30–50 cm dali ele pode ajudar pouco ou até piorar, principalmente nos graves. Para uma área de escuta, meça de 3 a 9 posições, use “Média das marcadas” e recalcule; aqui aparece então o efeito em cada posição.</div>'; return; }
    if (!rep.length) { P.innerHTML = '<div class="hint" style="padding:4px 12px">Efeito por posição: meça mais de uma posição (e faça a média) para ver quem melhora e quem piora com este EQ.</div>'; return; }
    const bad = rep.filter(r => r.delta > 0.5), local = rep.filter(r => r.delta <= 0.5 && r.worseAt && r.worseAt.db > 3);
    const nBom = rep.filter(r => r.delta < -0.5).length, nIgual = rep.length - nBom - bad.length;
    P.innerHTML = `<details class="posrep" ${aberto ? 'open' : ''}><summary>Efeito por posição: ${[nBom && `melhora em ${nBom}`, nIgual && `muda pouco em ${nIgual}`, bad.length && `<b style="color:var(--bad)">piora em ${bad.length}</b>`].filter(Boolean).join(' · ')}</summary><section><div class="hint"><b>Efeito previsto por posição</b> do EQ calculado para "${m.name}" (erro RMS em relação ao alvo, ${fmtHz(st.range[0])}–${fmtHz(st.range[1])} Hz, descontado o nível de cada posição; é previsão, não medição)</div>
      <table style="width:auto"><thead><tr><th style="text-align:left;min-width:220px">Posição</th><th>Uso</th><th>Antes</th><th>Depois</th><th>Δ</th><th style="text-align:left">Observação</th></tr></thead><tbody>${rep.map(r => `<tr>
      <td style="text-align:left">${r.name}</td><td>${r.role}</td><td>${r.before.toFixed(2).replace('.', ',')} dB</td><td>${r.after.toFixed(2).replace('.', ',')} dB</td>
      <td style="color:${r.delta > 0.5 ? 'var(--bad)' : r.delta < -0.5 ? 'var(--ok)' : 'inherit'}"><b>${r.delta > 0 ? '+' : ''}${r.delta.toFixed(2).replace('.', ',')}</b></td>
      <td style="text-align:left">${r.delta > 0.5 ? '<b style="color:var(--bad)">piora no geral</b>' : r.delta < -0.5 ? 'melhora no geral' : 'pouca mudança'}${r.worseAt ? ` · piora até ${r.worseAt.db.toFixed(1).replace('.', ',')} dB perto de ${fmtHz(r.worseAt.f)} Hz` : ''}</td></tr>`).join('')}</tbody></table>
      ${local.length && !bad.length ? `<div class="hint">As posições melhoram no geral, mas pioram mais de 3 dB em frequências isoladas (veja a coluna Observação): são ressonâncias que mudam de lugar entre as posições. Se incomodar, reduza o ganho ou alargue o filtro perto dessas frequências.</div>` : ''}
      ${bad.length ? `<div class="hint" style="color:var(--warn)">⚠ O EQ piora no geral: ${bad.map(r => r.name).join(', ')}. Opções: menos filtros ou filtros mais largos nessa região, reduzir o ganho do filtro perto da frequência indicada, ou mudar a caixa/o ouvinte de lugar. Um EQ não corrige cancelamentos que mudam de posição para posição.</div>` : ''}</section></details>`;
  }

  // A11: com o perfil PA2, os filtros ficam nos valores que o processador aceita (o que está na tela = o que vai na folha)
  const curProc = () => D.PROCESSORS[val('procSel')] || null; // perfil do processador escolhido (null = genérico)
  const pa2Round = fl => curProc() ? D.quantizePeq(fl, curProc()) : fl;
  // ---------------- Tabela de filtros ----------------
  // O que cada campo do filtro aceita: limites do processador escolhido ou, sem ele, só o que o cálculo suporta
  function filterLimits() {
    const L = curProc(), bwQ = b => 1 / (2 * Math.sinh(Math.LN2 / 2 * b));
    return L ? { nome: ` no ${L.name}`, fc: [20, 20000], gain: [-L.peqGain, L.peqGain], q: L.bwOct ? [bwQ(L.bwMax), bwQ(L.bwMin)] : [L.qMin, L.qMax] }
      : { nome: '', fc: [5, 20000], gain: [-Infinity, Infinity], q: [0.05, Infinity] };
  }
  function renderTable() {
    const tb = $('fTable'); tb.innerHTML = '';
    st.filters.forEach((f, i) => {
      const bw = 2 / Math.LN2 * Math.asinh(1 / (2 * f.q));
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${i + 1}</td><td><input type="checkbox" ${f.enabled !== false ? 'checked' : ''}></td>
        <td><select><option ${f.type === 'PK' ? 'selected' : ''}>PK</option><option ${f.type === 'LS' ? 'selected' : ''}>LS</option><option ${f.type === 'HS' ? 'selected' : ''}>HS</option></select></td>
        <td><input type="number" step="0.1" value="${f.fc.toFixed(1)}"></td><td><input type="number" step="0.1" value="${f.gain.toFixed(1)}"></td>
        <td><input type="number" step="0.01" value="${f.q.toFixed(2)}"></td><td class="bw">${bw.toFixed(3).replace('.', ',')}</td>
        <td><input type="checkbox" ${f.auto ? 'checked' : ''} title="desmarcado = filtro manual fixo (o Auto-EQ não mexe)"></td><td><button>✕</button></td>`;
      const ins = tr.querySelectorAll('input'), sel = tr.querySelector('select');
      const CAMPOS = [[ins[1], 'fc', 'Frequência', ' Hz', 1], [ins[2], 'gain', 'Ganho', ' dB', 1], [ins[3], 'q', 'Q', '', 2]], n = (v, d) => String(+v.toFixed(d)).replace('.', ',').replace('-', '−');
      // Valor fora do limite não entra no filtro nem é trocado em silêncio: fica no campo, marcado, com o motivo embaixo
      const confere = () => {
        const lim = filterLimits(), erros = [];
        for (const [el, k, rot, un, d] of CAMPOS) {
          const v = +el.value, [a, b] = lim[k], folga = 0.5 * 10 ** -d, ruim = el.value !== '' && (v < a - folga || v > b + folga);
          if (ruim) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'ferr-' + i); erros.push(`${rot}: ${v > b ? 'máximo' : 'mínimo'} de ${n(v > b ? b : a, d)}${un}${lim.nome}. O filtro continua em ${n(f[k], d)}${un}.`); }
          else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
        }
        let e = tr.nextElementSibling; if (!e || !e.classList.contains('ferr')) e = null;
        if (!erros.length) { if (e) e.remove(); return; }
        if (!e) { e = document.createElement('tr'); e.className = 'ferr'; e.innerHTML = `<td colspan="9"><span id="ferr-${i}" role="alert"></span></td>`; tr.after(e); }
        e.querySelector('span').textContent = erros.join(' ');
      };
      const ok = el => !el.hasAttribute('aria-invalid');
      const mostra = () => { CAMPOS.forEach(([el, k, , , d]) => { if (ok(el)) el.value = f[k].toFixed(d); }); tr.querySelector('.bw').textContent = (2 / Math.LN2 * Math.asinh(1 / (2 * f.q))).toFixed(3).replace('.', ','); }; // atualiza a linha sem recriá-la, para o foco não se perder
      const upd = () => { confere(); f.enabled = ins[0].checked; f.type = sel.value; if (ok(ins[1])) f.fc = +ins[1].value || f.fc; if (ok(ins[2])) f.gain = +ins[2].value || 0; if (ok(ins[3])) f.q = +ins[3].value || f.q; f.auto = ins[4].checked; redraw(); save(); };
      ins.forEach(x => x.onchange = () => { upd(); if (curProc()) Object.assign(f, D.quantizePeq([f], curProc())[0]); mostra(); redraw(); save(); }); sel.onchange = upd;
      tr.querySelector('button').onclick = () => {
        const lista = st.filters, k = lista.indexOf(f); lista.splice(k, 1); renderTable(); redraw(); save();
        const foca = n => { const rs = tb.querySelectorAll('tr:not(.ferr)'), b = rs[Math.min(n, rs.length - 1)]?.querySelector('button') || $('btnAdd'); b.focus(); }; foca(k);
        offerUndo(`Filtro ${k + 1} (${fmtHz(f.fc)} Hz) excluído.`, () => { if (st.filters !== lista) return false; lista.splice(Math.min(k, lista.length), 0, f); renderTable(); redraw(); save(); foca(k); });
      };
      tb.appendChild(tr);
    });
  }

  // ---------------- Importação ----------------
  $('fileIn').onchange = async e => {
    const files = [...e.target.files], file = files[0]; e.target.value = ''; if (!file) return;
    if (st.fileMode === 'meas') { // uma ou várias medições; as do Smaart trazem fase e coerência
      let n = 0; const ruins = [];
      for (const fl of files) { const txt = await fl.text(), nome = fl.name.replace(/\.[^.]+$/, ''); n += importSmaart(txt, nome) || (() => {
        const t = D.parseFreqTable(txt); if (t.f.length < 5) { ruins.push(fl.name); return 0; }
        if (t.dropped || t.duplicates) toast(`${fl.name}: ${t.dropped ? `${t.dropped} linha(s) com valor inválido (ex.: -inf, nan) ignorada(s)` : ''}${t.dropped && t.duplicates ? ' · ' : ''}${t.duplicates ? `${t.duplicates} frequência(s) repetida(s) ignorada(s)` : ''}. Confira se o arquivo exportado está completo.`);
        addMeasurement({ name: nome, db: D.resampleToGrid(t.f, t.v, G), source: 'file', dspState: val('dspState') }); return 1; })(); }
      if (n) setStatus(`${n} curva(s) importada(s)`); if (ruins.length) toast('Não encontrei colunas de frequência/dB em: ' + ruins.join(', '), { err: true });
      return;
    }
    const txt = await file.text(), t = D.parseFreqTable(txt);
    if (t.f.length < 5) { toast('Não encontrei colunas de frequência/dB nesse arquivo.', { err: true }); return; }
    if (t.dropped || t.duplicates) toast(`${file.name}: ${t.dropped ? `${t.dropped} linha(s) com valor inválido (ex.: -inf, nan) ignorada(s)` : ''}${t.dropped && t.duplicates ? ' · ' : ''}${t.duplicates ? `${t.duplicates} frequência(s) repetida(s) ignorada(s)` : ''}. Confira se o arquivo exportado está completo.`);
    if (st.fileMode === 'cal') { st.cal = { f: t.f, v: t.v, name: file.name }; calReset(); calInfoTxt(); redraw(); save(); }
    if (st.fileMode === 'house') { st.house = { f: t.f, v: t.v, name: file.name }; houseInfoTxt(); redraw(); save(); }
  };
  const pick = mode => { st.fileMode = mode; $('fileIn').multiple = mode === 'meas'; $('fileIn').click(); };

  // ---------------- Conferência com o Smaart ----------------
  const limpo = s => (s || '').replace(/[<>&"]/g, '').trim();
  function importSmaart(txt, nome) { // devolve quantas curvas entraram (0 = não é exportação do Smaart)
    const s = D.parseSmaart(txt); if (!s) return 0; let n = 0;
    for (const t of s.traces) {
      const r = D.smaartToGrid(t, val('smSq'), G); if (!r) continue;
      const base = s.traces.length > 1 ? limpo(t.name) || `${limpo(nome)} ${n + 1}` : limpo(nome) || limpo(t.name);
      addMeasurement({ name: 'Smaart · ' + base + (s.type === 'spec' ? ' (RTA)' : ''), db: r.db, coh: r.coh, phase: r.phase, source: 'file', app: s.type === 'tf' ? 'smaart' : undefined, sq: val('smSq'), dspState: val('dspState') }); n++;
    }
    if (n && s.type === 'spec') toast('É um espectro (RTA), sem fase nem coerência: não serve para a conferência. Exporte a curva da função de transferência.');
    return n;
  }
  async function pasteSmaart(txt) {
    const n = importSmaart(txt, ''); if (n) { setStatus(`${n} curva(s) colada(s) do Smaart`); if (D.parseSmaart(txt).type === 'tf') toast(`${n} curva(s) do Smaart importada(s).`); }
    else toast('A área de transferência não tem uma curva do Smaart. Lá, selecione a curva guardada e tecle Ctrl + C.');
  }
  function smFill() {
    const fill = (id, list, def) => { const el = $(id), cur = el.value; el.replaceChildren(new Option('—', ''), ...list.map(m => new Option(m.name, m.id))); el.value = list.some(m => String(m.id) === cur) ? cur : def ? String(def.id) : ''; };
    const mine = st.meas.filter(m => m.source === 'mic'), sm = st.meas.filter(m => m.app === 'smaart');
    fill('smA', mine, mine.find(m => m.id === st.active) || mine[mine.length - 1]); fill('smB', sm, sm[sm.length - 1]);
  }
  const dB = (v, d = 1) => `${v >= 0.5 * 10 ** -d ? '+' : v <= -0.5 * 10 ** -d ? '−' : ''}${Math.abs(v).toFixed(d).replace('.', ',')} dB`, n1 = (v, d = 1) => v.toFixed(d).replace('.', ',');
  const hzTxt = f => f >= 1000 ? `${+(f / 1000).toFixed(1)} kHz`.replace('.', ',') : `${Math.round(f)} Hz`;
  function smCompare(corrected) {
    const a = st.meas.find(m => String(m.id) === val('smA')), b = st.meas.find(m => String(m.id) === val('smB')); if (!a || !b) return null;
    const cohA = a.coh || (a.q && a.q.snr ? Float64Array.from(a.q.snr, s => { const r = Math.pow(10, s / 10); return r / (1 + r); }) : undefined);
    return { a, b, r: D.compareTraces(corrected ? measDb(a) : rawDb(a), measDb(b), { cohA, cohB: b.coh, cxA: phaseOf(a), cxB: phaseOf(b), thr: cohThr() }, G) };
  }
  function smVerdict(r) { // limites heurísticos: separam "já concordam", "dá para corrigir" e "é melhor medir de novo"
    if (!r.ok || r.coverage < 0.5) return { sev: 'err', t: 'Não dá para comparar com segurança', d: `Só ${Math.round(r.coverage * 100)}% da faixa de 40 Hz a 16 kHz tem coerência acima de ${n1(cohThr(), 2)} nas duas medições (preciso de pelo menos 50%). Acerte o atraso e o nível no app em que ela está baixa e meça de novo.` };
    if (Math.abs(r.trendPeak) > 6) return { sev: 'err', t: 'Diferença grande demais para corrigir', d: `Passa de 6 dB depois de alisada (${dB(r.trendPeak)}). Isso não é calibração: confira se é a mesma caixa, o mesmo EQ, o mesmo canal e se o arquivo do microfone está carregado em só um dos apps.` };
    if (r.fine > 3) return { sev: 'err', t: 'As curvas diferem no detalhe, não na tendência', d: `Sobram ${n1(r.fine)} dB de diferença irregular. É sinal de microfone mexido, reflexões vistas de outro jeito ou médias curtas. Meça de novo sem mexer em nada.` };
    if (r.rms <= 1 && Math.abs(r.trendPeak) <= 1.5) return { sev: 'info', t: '✓ Os dois apps concordam', d: 'A diferença está dentro do que se espera de duas medições seguidas. Não há o que corrigir.' };
    return { sev: 'warn', t: 'Há uma diferença sistemática que dá para corrigir', d: 'Antes de aplicar, confira se o arquivo de calibração do microfone está carregado nos dois apps, ou em nenhum: é a causa mais comum.', fix: true };
  }
  function runSmaart(show = true) {
    const x = smCompare(false), out = $('smOut'); $('smApply').disabled = true; st.smFix = null;
    if (!x) { out.innerHTML = '<div class="fd warn"><small>Escolha uma medição feita aqui (sweep ou captura) e uma curva do Smaart.</small></div>'; return; }
    const { a, b, r } = x, c = corrOn() ? smCompare(true).r : null; let v = smVerdict(r), h; if (v.fix && c && c.ok && c.rms <= 1 && Math.abs(c.trendPeak) <= 1.5) v = { ...v, sev: 'info', t: '✓ A correção ativa resolve a diferença', d: 'Confirme em outra posição do microfone: a correção só vale se também funcionar lá.' };
    h = `<div class="fd ${v.sev}"><b>${v.t}</b><small>${v.d}</small></div>`;
    if (r.ok) {
      h += `<table class="mini"><tr><th style="text-align:left">AutoEQ − Smaart</th><th>média</th><th>RMS</th><th>comparado</th></tr>${r.bands.map(q => `<tr><td style="text-align:left">${hzTxt(q.f1)} a ${hzTxt(q.f2)}</td><td>${q.mean === null ? '—' : dB(q.mean)}</td><td>${q.rms === null ? '—' : n1(q.rms) + ' dB'}</td><td>${Math.round(q.coverage * 100)}%</td></tr>`).join('')}</table>
        <div class="hint">Nível descontado: ${dB(r.offset)}. RMS total ${n1(r.rms)} dB, maior diferença ${dB(r.max)} em ${hzTxt(r.fMax)} (suavização 1/6 de oitava).${r.time && r.time.clear ? ` Fase: ${r.time.inverted ? '<b>polaridade invertida entre os apps</b>, ' : ''}espalhamento de ${Math.round(r.time.spread)}° depois de descontar ${n1(Math.abs(r.time.ms), 2)} ms de atraso.` : r.time ? ' Fase: não deu para comparar com segurança.' : ''}${c && c.ok ? `<br>Com a correção ativa: RMS ${n1(c.rms)} dB, maior ${dB(c.max)}.` : ''}</div>`;
      if (v.fix) { st.smFix = { r, b }; $('smApply').disabled = false; }
    }
    out.innerHTML = h;
    if (show) { st.meas.forEach(m => m.visible = m === a || m === b); st.active = a.id; st.y = null; renderList(); $('cmpRef').value = String(b.id); st.lower = 'cmp'; syncTabs(); redraw(); save(); }
  }
  const corrChanged = () => { calReset(); calInfoTxt(); redraw(); save(); if (val('smA') && val('smB') && $('smOut').innerHTML) runSmaart(false); };
  $('smRun').onclick = () => runSmaart();
  $('smApply').onclick = () => { const s = st.smFix; if (!s) return; st.corr = { v: Array.from(s.r.trend, v => +v.toFixed(3)), lvl: val('smLvl') ? +s.r.offset.toFixed(2) : 0, name: s.b.name, date: new Date().toLocaleDateString('pt-BR'), on: true }; corrChanged(); setStatus('Correção pelo Smaart aplicada. Confirme medindo em outra posição nos dois apps.'); };
  $('corrOn').onchange = () => { if (st.corr) { st.corr.on = $('corrOn').checked; corrChanged(); } };
  $('corrX').onclick = () => { if (st.corr && confirm('Remover a correção feita pelo Smaart?')) { st.corr = null; corrChanged(); } };
  $('smFile').onclick = () => pick('meas');
  $('smPaste').onclick = async () => { try { pasteSmaart(await navigator.clipboard.readText()); } catch (e) { toast('O navegador não liberou a área de transferência. Clique fora dos campos e tecle Ctrl + V.'); } };
  document.addEventListener('paste', e => { if (st.mode === 'xover' || e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return; const t = e.clipboardData && e.clipboardData.getData('text/plain'); if (t && D.parseSmaart(t)) { e.preventDefault(); pasteSmaart(t); } });
  $('smSq').addEventListener('change', () => { const q = val('smSq'); for (const m of st.meas) if (m.app === 'smaart' && m.coh && m.sq !== q) { m.coh = Float64Array.from(m.coh, c => q ? Math.sqrt(c) : c * c); m.sq = q; } qCache.clear(); renderList(); redraw(); save(); if ($('smOut').innerHTML) runSmaart(false); });
  const showOnly = fn => { st.meas.forEach(m => { if (!foraDaSala(m)) m.visible = fn(m); }); renderList(); redraw(); save(); };
  $('ovAll').onclick = () => showOnly(() => true); $('ovNone').onclick = () => showOnly(m => m.id === st.active);
  // microfone: só orientação de ligação e calibração (o app não inventa curva de calibração para nenhum modelo)
  const MICS = { ecm999: 'Superlux ECM999', rtam: 'dbx RTA-M', ecm8000: 'Behringer ECM8000', emm6: 'Dayton Audio EMM-6', umik1: 'miniDSP UMIK-1', other: '' };
  function micInfoTxt() {
    const v = val('micSel'), usb = v === 'umik1';
    $('micInfo').innerHTML = v === 'other' ? 'Use um microfone de medição omnidirecional. Microfone de voz não serve para EQ.'
      : usb ? 'Microfone USB: escolha o próprio UMIK-1 em "Placa de entrada". Carregue o arquivo de calibração do SEU exemplar (pelo número de série) em "Calibração mic…".'
      : `${MICS[v]}: microfone condensador com cabo XLR. Ligue na entrada 1 da UMC22 com o <b>+48V (phantom) ligado</b> e o Direct Monitor desligado. Se você tiver o arquivo de calibração do seu exemplar, carregue em "Calibração mic…". Sem ele, a resposta do próprio microfone entra junto na medição.`;
  }
  $('micSel').addEventListener('change', () => { micInfoTxt(); save(); });
  const calInfoTxt = () => {
    const c = st.corr; $('calInfo').innerHTML = (st.cal ? `Calibração: ${st.cal.name} <a href="#" id="calX">remover</a>` : 'Sem arquivo de calibração.') + (corrOn() ? `<br><b>Correção pelo Smaart ativa</b> (${c.date}). Veja em Conferir com o Smaart.` : '');
    $('corrBox').hidden = !c; $('corrOn').checked = corrOn(); if (c) { let p = 0; for (const v of c.v) if (Math.abs(v) > Math.abs(p)) p = v; putText($('corrTxt'), `${c.name}, ${c.date}: até ${dB(p)}${c.lvl ? `, nível ${dB(c.lvl)}` : ''}`); }
  };
  const houseInfoTxt = () => $('houseInfo').innerHTML = st.house ? `House curve: ${st.house.name} <a href="#" id="houseX">remover</a>` : '';
  document.addEventListener('click', e => {
    if (e.target.id === 'calX') { e.preventDefault(); st.cal = null; calReset(); calInfoTxt(); redraw(); save(); }
    if (e.target.id === 'houseX') { e.preventDefault(); st.house = null; houseInfoTxt(); redraw(); save(); }
  });

  // Sala de demonstração: simulação física (sweep → sala com modos, reflexões e reverberação → microfone com ruído)
  function applyBq(x, c) { const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
  function fftConv(a, b, len) {
    const N = D.nextPow2(a.length + b.length), ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
    ar.set(a); br.set(b); D.fft(ar, ai); D.fft(br, bi);
    for (let k = 0; k < N; k++) { const r = ar[k] * br[k] - ai[k] * bi[k]; ai[k] = ar[k] * bi[k] + ai[k] * br[k]; ar[k] = r; }
    D.fft(ar, ai, true); return ar.subarray(0, len);
  }
  function simulatePosition(pos, seed) {
    const fs = 48000, T = 1.5, sw = D.logSweep(fs, T, 15, 22000);
    let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
    const gauss = () => { let v = 0; for (let i = 0; i < 6; i++) v += rnd(); return v; };
    let ir = new Float64Array(Math.round(fs * 0.9)); ir[100] = 1;
    for (const r of pos.refl) ir[100 + Math.round(r.ms * fs / 1000)] += r.g;
    const tau = 0.42 / 6.91; for (let i = 100 + Math.round(fs * 0.006); i < ir.length; i++) ir[i] += 0.035 * gauss() * Math.exp(-(i - 100) / fs / tau);
    for (const f of pos.modes) ir = applyBq(ir, D.biquad(f.type, f.fc, f.gain, f.q, fs));
    const recs = [], pre = Math.round(0.35 * fs), len = pre + sw.length + Math.round(POST * fs);
    for (let r = 0; r < 2; r++) {
      const x = new Float64Array(len); x.set(sw, pre);
      const y = fftConv(x, ir, len); for (let i = 0; i < len; i++) y[i] = y[i] * 0.12 + pos.noise * gauss();
      recs.push({ x, y });
    }
    let pk = 0; for (const v of recs[0].y) pk = Math.max(pk, Math.abs(v));
    return processSweep({ recs, fs, T, peakIn: 20 * Math.log10(pk), name: pos.name, device: 'Microfone de medição (simulado)', processing: false });
  }
  async function demoRoom() {
    const base = [{ type: 'LS', fc: 32, gain: -10, q: 0.7 }, { type: 'HS', fc: 9000, gain: -4, q: 0.7 }];
    const modes = (d, k) => [{ fc: 38, g: 8, q: 6 }, { fc: 57, g: -10, q: 9 }, { fc: 86, g: 9, q: 7 }, { fc: 131, g: 6, q: 4 }, { fc: 210, g: -6, q: 5 }, { fc: 420, g: 3, q: 2.5 }]
      .map((m, i) => ({ type: 'PK', fc: m.fc * (1 + d * ((i % 3) - 1)), gain: m.g * (1 + k * (i % 2 ? 1 : -1)), q: m.q }));
    const P = [
      { name: 'Demo · posição 1 (centro)', modes: [...base, ...modes(0, 0)], refl: [{ ms: 5.2, g: 0.3 }, { ms: 9, g: 0.25 }], noise: 3e-4 },
      { name: 'Demo · posição 2 (40 cm à esq.)', modes: [...base, ...modes(0.03, 0.25)], refl: [{ ms: 4.1, g: 0.3 }, { ms: 8, g: 0.2 }], noise: 3e-4 },
      { name: 'Demo · posição 3 (mic sobre a mesa)', modes: [...base, ...modes(-0.03, -0.2)], refl: [{ ms: 1.4, g: 0.75 }, { ms: 6, g: 0.25 }], noise: 3e-4 },
    ];
    $('btnDemo').disabled = true;
    const made = [];
    for (let i = 0; i < P.length; i++) {
      setStatus(`Simulando medição ${i + 1}/3 (sweep na sala virtual)…`); await sleep(30);
      const m = simulatePosition(P[i], 1234 + i * 77); m.source = 'mic'; m.dspState = 'flat'; addMeasurement(m); made.push(m);
    }
    st.meas.forEach(m => { if (!foraDaSala(m)) m.visible = made.includes(m); });
    $('btnAvg').click();
    $('btnDemo').disabled = false;
    setStatus('Demonstração pronta: 3 posições e a média');
  }

  // ---------------- Exportação ----------------
  /* Quadro "Filtros FIR", usado nos dois modos. o = {lin: aceita fase linear, note, jobs()}; jobs() devolve {fs, items: [{name, secs(fs), gain, ref}], done} ou null.
   * A escolha fica neste navegador. fs = taxa em que a previsão foi calculada: é o padrão, porque perto do limite digital os filtros mudam com a taxa. */
  const FIR_DEF = { taps: '0', fs: '0', phase: 'min', fmt: 'wav' };
  const firCfg = (() => { try { return { ...FIR_DEF, ...JSON.parse(localStorage.getItem('aeqm.fir') || '{}') }; } catch (e) { return { ...FIR_DEF }; } })();
  function firPanel(el, o) {
    const P = curProc(), sel = (k, lab, opts) => `<label class="f">${lab}</label><select data-fir="${k}" aria-label="FIR: ${lab.toLowerCase()}">${opts.map(([v, t]) => `<option value="${v}" ${String(firCfg[k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    el.innerHTML = `<details class="full firbox" ${firPanel.open ? 'open' : ''}><summary class="hint"><b>Filtros FIR</b> (convolução)</summary><div class="g2">
      ${sel('fmt', 'Formato', [['wav', 'WAV, 32 bits float'], ['txt', 'Texto, um por linha'], ['bin', 'Binário .bin, 32 bits float']])}
      ${sel('taps', 'Coeficientes', [['0', 'Automático'], ...D.FIR_TAPS.map(n => [String(n), String(n)])])}
      ${sel('fs', 'Taxa (Hz)', [['0', 'A mesma do cálculo'], ['44100', '44100'], ['48000', '48000'], ['96000', '96000']])}
      ${o.lin ? sel('phase', 'Fase', [['min', 'A mesma dos filtros (sem atraso)'], ['lin', 'Linear (atrasa o som)']]) : ''}
      <div class="hint full">${o.note}${P && !P.fir ? ` O perfil do ${P.name} não prevê FIR: use em programa ou aparelho que aceite, como Equalizer APO, CamillaDSP ou miniDSP 2x4 HD.` : ''}${P && P.fir ? ` O ${P.name} aceita poucos coeficientes (cerca de 2048 por canal; confira no manual). Escolha até esse número e veja a diferença informada: correções nos graves podem não caber.` : ''} A taxa do arquivo tem de ser a do aparelho.</div>
      <button data-firgo class="full">Exportar FIR</button><div data-firout class="hint full" role="status"></div></div></details>`;
    el.querySelector('details').ontoggle = e => { firPanel.open = e.target.open; };
    el.querySelectorAll('[data-fir]').forEach(s => s.onchange = () => { firCfg[s.dataset.fir] = s.value; try { localStorage.setItem('aeqm.fir', JSON.stringify(firCfg)); } catch (e) { /* ignora */ } });
    const go = el.querySelector('[data-firgo]'), out = el.querySelector('[data-firout]');
    go.onclick = async () => {
      const J = await o.jobs(); if (!J) return;
      const fs = +firCfg.fs || J.fs, lin = o.lin && firCfg.phase === 'lin', lines = [], T = { wav: 'audio/wav', txt: 'text/plain', bin: 'application/octet-stream' }; let bad = false;
      go.disabled = true; out.textContent = 'Calculando…'; await sleep(20);
      try {
        for (const it of J.items) {
          const r = D.makeFir({ secs: it.secs(fs), gain: it.gain || 0, fs, taps: +firCfg.taps, phase: lin ? 'lin' : 'min', refDb: it.ref }, G);
          download(`${it.name.replace(/[^\p{L}\p{N}]+/gu, '_')}_FIR_${fs}Hz_${r.taps}.${firCfg.fmt}`, firCfg.fmt === 'wav' ? D.firWav(r.h, fs) : firCfg.fmt === 'bin' ? D.firBin(r.h) : D.firTxt(r.h), T[firCfg.fmt]); await sleep(350);
          if (r.err > 0.5) bad = true;
          lines.push(`<b>${limpo(it.name)}</b>: ${r.taps} coeficientes · diferença máxima de ${n1(r.err, 2)} dB${r.err > 0.1 ? ` (perto de ${hzTxt(r.fErr)})` : ''}${lin ? ` · atraso de ${n1(r.latencyMs)} ms` : ''}`);
        }
        out.innerHTML = (bad ? `<span class="firbad"><b>Atenção:</b> o FIR não segue bem a curva prevista. ${+firCfg.taps ? 'Aumente os coeficientes.' : 'Use a taxa do cálculo.'}</span><br>` : '') + lines.join('<br>') + (J.done ? '<br>' + J.done : '');
      } catch (e) { out.textContent = ''; toast('FIR não exportado: ' + e.message, { err: true }); }
      go.disabled = false;
    };
  }
  const roomFir = () => firPanel($('firRoom'), { lin: true,
    note: 'Os filtros ligados na tabela, num arquivo só. O volume já desce o necessário para não saturar. Desligue o EQ equivalente no processador, senão a correção dobra. Fase linear pode causar pré-eco nos graves.',
    jobs: () => { if (!needF()) return null; const on = st.filters.filter(f => f.enabled !== false), fs = +val('eqFs'); if (!on.length) { toast('Todos os filtros estão desligados.'); return null; }
      return { fs, items: [{ name: 'EQ_de_sala', gain: preamp(), secs: r => on.map(f => D.bq(f, r)), ref: D.eqDb(on, fs, G) }], done: st.eqBasis === 'flat' ? '' : limpo(modeNote()) }; } });

  // Medições no formato de texto do Smaart. Vias medidas em sequência saem com a mesma referência de tempo, para o alinhamento poder ser visto lá.
  async function exportSmaartFiles(list) {
    if (!list.length) { toast('Nenhuma medição para exportar.'); return; }
    const tOf = m => m.cx ? m.cx.pk / m.fs + (m.source === 'file-cx' ? (+m.dComp || 0) / 1000 : 0) : null;
    const vias = list.length > 1 && list.every(m => m.cx && m.xoWay !== undefined && m.session === list[0].session), t0 = vias ? Math.min(...list.map(tOf)) : 0; let semFase = 0, semCoh = 0;
    for (const m of list) {
      const ph = phaseOf(m), snr = !m.coh && m.q && m.q.snr, coh = m.coh || (snr ? Float64Array.from(snr, d => { const s = 10 ** (d / 10); return s / (1 + s); }) : null), lvl = m.source === 'file-cx' ? +m.lvlOff || 0 : 0;
      if (!ph) semFase++; else if (!coh) semCoh++;
      download(`${m.name.replace(/[\\/:*?"<>|]+/g, '-')} (Smaart).txt`, D.exportSmaart(m.name, measDb(m).map(v => v + lvl), { phase: ph, coh, shift: vias ? tOf(m) - t0 : 0, squared: val('smSq') }, G)); await sleep(350);
    }
    toast(`${list.length === 1 ? 'Arquivo exportado' : list.length + ' arquivos exportados'}. No Smaart: File > Import > ASCII.${vias ? ' As vias têm a mesma referência de tempo.' : ''}${semFase ? ` ${semFase} sem fase: só magnitude.` : ''}${semCoh ? ` ${semCoh} sem coerência medida: a coluna sai como 1.` : ''}`);
  }
  $('smExp').onclick = () => { const m = activeMeas(); exportSmaartFiles(m ? [m] : []); };
  $('smExpAll').onclick = () => exportSmaartFiles(st.meas.filter(shown));
  const needF = () => { if (!st.filters.length) { toast('Calcule ou adicione filtros primeiro.'); return false; } return true; };
  const modeNote = () => ({ flat: 'SUBSTITUIÇÃO COMPLETA: a medição foi feita com o EQ de sala do processador PLANO. Programe estes filtros no lugar de qualquer EQ de sala anterior.',
    app: 'INCREMENTAL: a medição foi feita com o EQ anterior deste app JÁ PROGRAMADO. Estes filtros SE SOMAM aos que já estão no processador: não apague os anteriores. Se faltarem bandas, zere o EQ, meça de novo marcando "Plano" e calcule o conjunto completo.' }[st.eqBasis]
    || 'ATENÇÃO: o estado do EQ do processador durante a medição é DESCONHECIDO. Antes de programar, zere o EQ de sala, meça de novo marcando "Plano" e recalcule; senão a correção pode ficar dobrada.');
  const posNote = p => singlePos() ? `${p}ATENÇÃO: EQ calculado de UMA posição só (${eqMeas().name}). Ele vale para aquele ponto; para uma área de escuta, meça de 3 a 9 posições e recalcule pela média.\n` : '';
  const info = () => { const m = activeMeas(); return `Medição: ${m ? m.name : '—'} · alvo ${num('tLevel').toFixed(1)} dB · faixa ${st.range ? st.range.map(f => fmtHz(f).replace(',', '.')).join('–') + ' Hz' : '—'} · fs ${val('eqFs')} Hz · preamp ${preamp().toFixed(1)} dB${val('qDef') === 'sym' ? ' · Q na definição do processador (filtros mais largos)' : ''} · índice de qualidade ${m ? quality(m).score + '/100' : '—'}${corrOn() ? ` · correção pelo Smaart ativa (${st.corr.date})` : ''}`; };
  $('exAPO').onclick = () => needF() && download('autoeq_apo.txt', '# ' + modeNote() + '\n' + posNote('# ') + D.exportAPO(st.filters, preamp()));
  $('exTxt').onclick = () => needF() && download('autoeq_filtros.txt', modeNote() + '\n' + posNote('') + D.exportText(st.filters, info()));
  $('exCam').onclick = () => needF() && download('autoeq_camilladsp.yml', '# ' + modeNote() + '\n' + posNote('# ') + D.exportCamilla(st.filters));
  $('exBq').onclick = () => needF() && download('autoeq_biquads.txt', D.exportBiquads(st.filters, +val('eqFs')));
  $('exResp').onclick = () => { const m = activeMeas(); if (m) download(m.name + '.txt', D.exportResponse(measDb(m), G, m.note)); };
  $('exPred').onclick = () => { const m = activeMeas(); if (m && needF()) { const eq = eqPred(m); download(m.name + '_prevista.txt', D.exportResponse(measDb(m).map((v, i) => v + eq[i]), G)); } };
  $('exPA2').onclick = () => { const P = curProc(); if (!needF() || !P) return; try { download(`${P.name.replace(/[^\w]+/g, '_')}_eq_sala.txt`, D.exportProcRoom(st.filters, P, modeNote() + (singlePos() ? '\n' + posNote('').trim() : ''))); } catch (e) { toast('Não exportado: ' + e.message, { err: true }); } };
  $('exCopy').onclick = async () => { if (!needF()) return; await navigator.clipboard.writeText(D.exportAPO(st.filters, preamp())); toast('Filtros copiados no formato Equalizer APO.'); };

  // ---------------- Ligações de UI ----------------
  let lowAntes = null;
  function syncTabs() {
    if (st.third === st.lower) st.third = lowAntes && lowAntes !== st.lower ? lowAntes : st.lower === 'ir' ? 'ph' : 'ir'; // os dois nunca mostram a mesma vista
    lowAntes = st.lower;
    $('lowerTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === st.lower));
    let n = 0; $('lowCtl').querySelectorAll('[data-for]').forEach(e => { e.hidden = e.dataset.for !== st.lower; if (!e.hidden) n++; }); $('lowCtl').hidden = !n;
    $('irSch').disabled = val('irView') === 'lin'; if (!$('helpPop').hidden) renderHelp();
    syncBig(); if (st.curF === null || st.curF === undefined) placeLine('xlock', st.lockF);
  }
  $('lowerTabs').onclick = e => { if (e.target.dataset.v) { st.lower = e.target.dataset.v; syncTabs(); drawBottom(); } };
  $('btnAudio').onclick = () => st.audio ? stopAudio() : startAudio().catch(audioError);
  $('btnDetect').onclick = () => detectDevices().catch(audioError);
  for (const id of ['third', 'bottom']) $(id).addEventListener('click', e => { if (!e.ctrlKey && viewOf(id) === 'ir' && st.mode !== 'xover') { st.irZoom = st.irZoom === false; drawBottom(); } });
  $('btnFind').onclick = delayFinder;
  $('btnLevels').onclick = async () => { try { renderLevels($('lvlBox'), await checkLevels()); } catch (e) { toast('Checar níveis: ' + e.message, { err: true }); } };
  $('btnVuCheck').onclick = async () => { $('vuLvlBox').innerHTML = ''; try { renderLevels($('vuLvlBox'), await checkLevels()); } catch (e) { toast('Checar níveis: ' + e.message, { err: true }); } };
  $('dlyMs').addEventListener('change', () => { const L = st.live; if (!L) return; const g = manualLag(); if (g === null) { L.lag = null; L.t0 = performance.now(); } else { L.lag = g; $('dlyInfo').textContent = `Atraso fixado à mão: ${(+$('dlyMs').value).toFixed(2).replace('.', ',')} ms`; } resetLive(); });
  $('btnTest').onclick = () => testOutput().catch(e => toast(e.message, { err: true }));
  AUDIO_IDS.forEach(id => $(id).onchange = () => {
    AP[id] = $(id).value; saveAP(); syncLiveUi();
    if (!st.audio) return;
    if (id === 'outCh') { routeOut(AP.outCh); rgRoute(); } else startAudio().catch(audioError);
  });
  $('outLvl').oninput = () => { levelUi(); if (st.audio) st.audio.out.gain.value = Math.pow(10, num('outLvl') / 20); save(); };
  const cap = document.createElement('button'); cap.id = 'btnCapture'; cap.className = 'full'; cap.innerHTML = ic('camera') + 'Capturar curva atual'; cap.style.display = 'none';
  $('btnPink').after(cap); cap.classList.add('pn-only');
  cap.onclick = () => {
    const L = st.live, a = st.audio; if (!L || !L.raw) return;
    const ts = a.stream.getAudioTracks()[0].getSettings();
    const lv = splCal() && a.spl && a.spl.read('A');
    const m = { name: val('mName') + ' (RT)', spl: lv ? +(lv.slow + splCal().off).toFixed(1) : undefined, db: Float64Array.from(L.raw), coh: Float64Array.from(L.coh), phase: L.phRaw ? { re: Float64Array.from(L.phRaw.re), im: Float64Array.from(L.phRaw.im) } : undefined, dspState: val('dspState'), source: 'mic', device: $('inDev').selectedOptions[0]?.textContent || '',
      q: { peakIn: a.peakHold, processing: !!(ts.echoCancellation || ts.autoGainControl || ts.noiseSuppression) } };
    addMeasurement(m); bumpName(); if (!val('askName')) { const al = cohOf(m); toast(`Curva capturada · índice de qualidade ${quality(m).score}/100` + (al ? ` · ⚠ coerência baixa em ${cohBands(al)}` : ''), diagAct(m)); } else nameNew(m);
  };
  $('btnPink').onclick = e => {
    if (e.detail) $('btnPink').blur(); // clique de mouse: solta o foco, para a barra de espaço capturar em vez de desligar
    if (!st.audio) { toast('Ative o áudio no passo 1 (Equipamento) primeiro.'); return; }
    if (st.live) { stopLive(); return; }
    if (st.busy || st.audio.rec) { toast('Aguarde a medição terminar.'); return; }
    if (val('liveSrc') === 'file' && !music) { $('musicIn').click(); return; }
    routeOut(AP.outCh); startLive();
  };
  $('musicIn').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { setStatus('Lendo a música…'); await loadMusic(f); syncLiveUi(); setStatus(`Música pronta: ${f.name}`); if (!st.live && !st.busy && st.audio && !st.audio.rec) { routeOut(AP.outCh); startLive(); } }
    catch (err) { toast('Não abriu a música: ' + err.message, { err: true }); setStatus('Parado'); }
  };
  $('liveSrc').addEventListener('change', () => { if (st.live) stopLive(); if (val('liveSrc') === 'file') music = null; syncLiveUi(); });
  $('fftPow').addEventListener('change', () => { const L = st.live; if (L) { L.mode = val('fftPow'); L.bands = D.tfPlan(L.mode); L.w = st.audio.w; L.n = 0; } });
  $('avgT').addEventListener('change', resetLive); $('refGate').addEventListener('change', resetLive);
  $('btnReset').onclick = resetLive;
  const nudge = d => { const L = st.live; if (L && L.lag !== null && L.hasRef) setLag(L.lag + d, 'Atraso ajustado à mão'); };
  $('dlyUp').onclick = () => nudge(1); $('dlyDn').onclick = () => nudge(-1);
  $('genUp').onclick = e => stepLevel(e.shiftKey ? 5 : 1); $('genDn').onclick = e => stepLevel(e.shiftKey ? -5 : -1);
  for (const id of ['phView', 'irView', 'irBand', 'irSch', 'rtaBand', 'cmpRef', 'cmpNorm']) $(id).addEventListener('change', () => { syncTabs(); save(); drawBottom(); });
  $('rtaPeak').addEventListener('change', () => { const L = st.live; if (L) { for (const b of L.bands) b.peak.fill(0); L.rtaPk = L.rta; } save(); drawBottom(); });
  $('irZoomBtn').onclick = () => { st.irZoom = st.irZoom === false; drawBottom(); };

  // ---------------- Ajuda: como ler cada gráfico, e atalhos ----------------
  const LER = {
    top: ['Magnitude (em cima)', 'Quanto cada frequência chega ao microfone, em relação ao sinal enviado. Compare com o alvo tracejado; a faixa sombreada é a tolerância. Morros largos respondem bem ao EQ. Vales estreitos e fundos são cancelamentos: reforçar só gasta potência. O que aparece em uma posição só não deve ser corrigido.'],
    ph: ['Fase', 'Linha plana: tudo chega junto. Descendo para a direita: o som chega depois da referência; subindo: antes. Para somar duas caixas, as linhas precisam andar juntas na faixa em que as duas tocam: até 60° ajuda bastante, 120° não soma nada, 180° cancela. Um salto de +180 para −180 é só a volta da escala. O atraso de grupo mostra a mesma coisa em milissegundos: plano é bom, e subir nos graves é normal.'],
    ir: ['Impulso', 'O primeiro pico é o som direto. Os seguintes são reflexões: uma a 10 dB ou menos do direto, nos primeiros 20 ms, causa filtro pente. Pico para baixo indica polaridade invertida. Em Log ou Envelope, a descida reta é a reverberação e o trecho plano no fim é o ruído. A curva de Schroeder mostra o decaimento sem as oscilações; duas inclinações apontam ambientes acoplados ou ruído.'],
    rta: ['RTA', 'O espectro do que o microfone ouve, sem comparar com o que foi enviado. Serve para achar microfonia, zumbido e ver o equilíbrio de um programa. Com ruído rosa, o RTA em oitavas fica plano num sistema plano. Não use para EQ de sala quando houver referência: a magnitude já desconta o sinal.'],
    sg: ['Espectrograma', 'O RTA ao longo do tempo: mais novo em cima, cor mais clara é mais forte. Uma linha vertical que persiste quando o resto some é ressonância, microfonia ou zumbido. Vales verticais fixos com ruído rosa indicam filtro pente.'],
    coh: ['Coerência', 'De 0 a 1, quanto do que chegou ao microfone veio do sinal enviado. Acima de 0,8 pode confiar; abaixo de 0,5 a curva não serve para decidir. Cai com ruído, reverberação, atraso errado, distorção e nos vales de cancelamento. Se cai mais quanto mais agudo, confira primeiro o atraso. A linha tracejada âmbar é o limite do aviso (Critérios de qualidade).'],
    cmp: ['Comparar', 'Cada curva menos a referência. Na linha do zero, são iguais. Serve para ver o que um ajuste mudou, se duas caixas são iguais e quanto a resposta varia de um lugar para outro. "Igualar nível" tira a diferença de volume e deixa só a de timbre.'],
    eq: ['Filtros', 'Cada filtro e a soma deles. A soma não deve passar do headroom indicado embaixo. Muitos filtros estreitos juntos costumam indicar que a medição tem detalhe demais para corrigir.'],
    q: ['Qualidade', 'Até onde a medição merece confiança. A barra de baixo vai do vermelho ao verde e é o peso que o Auto-EQ usa. Veja o painel Analisar para a causa de cada problema.'],
  };
  const LER_XO = {
    top: ['Magnitude das vias (em cima)', 'Antes do cálculo, cada linha é uma via como foi medida. Depois, as linhas fortes são as vias já com corte, ganho e EQ, e as finas são as medições originais. A linha mais grossa é a soma prevista: ela deve acompanhar o alvo tracejado. As linhas verticais marcam os cortes. Um buraco na soma bem no corte costuma ser delay ou polaridade; longe dele, é a própria caixa ou a sala. Depois de verificar, a linha verde é a soma medida.'],
    phase: ['Fase das vias', 'Olhe só perto de cada corte, onde as duas vias tocam juntas. Linhas sobrepostas ali somam por inteiro; até 60° de diferença a perda é pequena; 120° não soma nada; 180° cancela. Longe do corte, uma via está bem mais baixa que a outra e a diferença de fase quase não importa. Um salto de +180 para −180 é só a volta da escala.'],
    ir: ['Impulso das vias', 'Mostra quando o som de cada via chega ao microfone, com a posição medida e a posição depois do delay calculado. Os picos não precisam ficar exatamente juntos: o filtro de corte também atrasa o som, mais nos graves, e o app acerta a fase no corte, que é o que define a soma. Pico para baixo indica polaridade invertida.'],
  };
  const KEYS_XO = [['F', 'amplia os gráficos ou volta'], ['?', 'abre esta ajuda'], ['Esc', 'fecha painéis e avisos e sai da ampliação'], ['Ctrl/⌘ + Z', 'desfaz a exclusão enquanto o aviso está na tela']];
  const KEYS = [['G', 'liga ou desliga o tempo real'], ['Espaço', 'captura a curva do tempo real'], ['V', 'recomeça a média'], ['L', 'procura o atraso (Delay finder)'], ['D', 'liga ou desliga o seguir atraso'], [', .', 'atraso −1 / +1 amostra'], ['+ −', 'nível do ruído rosa ou da música, 1 dB por toque'], ['C', 'mostra ou esconde a coerência'],
    ['Q', 'compara com a medição ativa'], ['P', 'retém os picos do RTA'], ['X', 'mostra ou esconde o alvo'], ['Z', 'passa para a próxima medição'], ['1 a 8', 'troca o gráfico de baixo'], ['M', 'abre ou fecha a lista de medições sobre os gráficos'], ['F', 'amplia os gráficos ou volta'], ['Ctrl + clique', 'fixa o cursor e mostra a diferença'], ['Arrastar a curva', 'sobe ou desce a medição, só na tela'], ['Alt + ↑ ↓', 'com o foco no gráfico, sobe ou desce a medição ativa 0,5 dB'], ['← →', 'com o foco no gráfico, move o cursor (Shift: 1 oitava); Enter fixa'], ['Ctrl/⌘ + Z', 'desfaz a exclusão enquanto o aviso está na tela'], ['Esc', 'fecha painéis e avisos, solta o cursor fixo e sai da ampliação'], ['?', 'abre esta ajuda']];
  function renderHelp() {
    const xo = st.mode === 'xover', T = xo ? LER_XO : LER;
    $('helpBody').innerHTML = (xo ? ['top', 'phase', 'ir'] : ['top', st.lower]).map(k => `<h3>${T[k][0]}</h3><p>${T[k][1]}</p>`).join('') + (xo ? '' : '<div class="hint">Troque a aba do gráfico de baixo para ler sobre os outros.</div>');
    $('helpKeysT').textContent = `Atalhos (modo ${xo ? 'Vias / Crossover' : 'Sala / EQ'})`;
    $('helpKeys').innerHTML = (xo ? KEYS_XO : KEYS).map(([k, t]) => `<div><kbd>${k}</kbd> ${t}</div>`).join('');
  }
  function showHelp(on) { $('helpPop').hidden = !on; $('btnHelp').setAttribute('aria-expanded', on); if (on) { renderHelp(); $('helpClose').focus(); } }
  function footOpen(on) { document.body.classList.toggle('footopen', on); $('btnFoot').setAttribute('aria-expanded', on); redraw(); const b = [...document.querySelectorAll('[data-foot]')].find(x => x.offsetParent); if (b) b.focus(); }
  document.querySelector('footer').addEventListener('click', e => { if (e.target.closest('[data-foot]')) footOpen(!document.body.classList.contains('footopen')); });
  // Gráficos ampliados: '' (normal), 'both', 'top' ou 'bottom'. Só muda o layout; não é salvo
  const BIG = { both: 'os gráficos', top: 'o gráfico de cima', bottom: 'o gráfico de baixo' }, bigOf = () => document.body.dataset.big || '';
  function bigButtons() {
    document.querySelectorAll('button[data-big]').forEach(b => {
      const k = b.dataset.big, on = bigOf() === k, t = on ? 'Voltar ao tamanho normal' : k === 'both' && bigOf() ? 'Ver os outros gráficos' : `Ampliar ${BIG[k]}`;
      b.innerHTML = ic(on ? 'min' : 'max') + (k === 'both' ? `<span class="lbl">${on ? 'Voltar' : bigOf() ? 'Ver os outros' : 'Ampliar'}</span>` : ''); b.title = t + (on ? ' (Esc)' : k === 'both' && !bigOf() ? ' (F)' : ''); b.setAttribute('aria-label', t);
    });
  }
  function setBig(k) {
    if (k === bigOf()) return; st.hl = null; // a lista apontada pode sumir da tela
    if (k && !$('vuPop').hidden) showVu(false); // o botão que o fecha some com o cabeçalho
    if (k) { document.body.classList.remove('footopen'); document.querySelectorAll('[data-foot]').forEach(b => b.setAttribute('aria-expanded', false)); document.body.dataset.big = k; scrollTo(0, 0); } else delete document.body.dataset.big;
    bigButtons(); syncBig(); redraw(); const f = document.activeElement; // o controle em foco pode ter sumido da tela
    if (f && f !== document.body && !f.offsetParent) [...document.querySelectorAll('button[data-big]')].find(b => b.offsetParent)?.focus();
  }
  document.addEventListener('click', e => { const b = e.target.closest('button[data-big]'); if (b) setBig(bigOf() === b.dataset.big ? '' : b.dataset.big); });
  for (const e of [$('emMeasure'), $('emXoMeasure'), document.querySelector('.skip')]) e.addEventListener('click', () => setBig(''), true); // levam aos ajustes, que ficam escondidos
  // Quais gráficos aparecem na ampliação e se a lista está aberta: preferência de tela, guardada no navegador
  const big = { hide: innerHeight < 700 ? ['third'] : [], side: true }; try { Object.assign(big, JSON.parse(localStorage.getItem('aeqm.big') || '{}')); } catch (e) { /* fica o padrão */ }
  const CHARTS = ['third', 'top', 'low'], bigVis = () => bigOf() === 'both' ? CHARTS.filter(k => !big.hide.includes(k)) : [bigOf() === 'bottom' ? 'low' : 'top'];
  function bigStore() { try { localStorage.setItem('aeqm.big', JSON.stringify(big)); } catch (e) { /* só não guarda */ } syncBig(); redraw(); }
  function toggleChart(k) {
    const v = bigVis(), n = v.includes(k) ? v.filter(x => x !== k) : [...v, k]; if (!n.length) return;
    big.hide = CHARTS.filter(x => !n.includes(x)); bigStore(); if (bigOf() !== 'both') setBig('both');
  }
  const xoLow = () => window.XO ? window.XO.lower : 'phase', setText = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  function syncBig() { // menus, botões e lista da ampliação acompanham o resto do app
    if (!bigOf()) return;
    const xo = st.mode === 'xover', opts = [...(xo ? $('xoLow') : $('lowerTabs')).querySelectorAll('button')].map(b => [b.dataset.v, b.textContent]), nome = v => (opts.find(o => o[0] === v) || ['', ''])[1];
    const low = xo ? xoLow() : st.lower, third = xo ? (low === 'ir' ? 'phase' : 'ir') : st.third, vis = bigVis();
    for (const [id, v] of [['lowSel', low], ['thirdSel', third]]) { const e = $(id), key = opts.map(o => o[0]).join(); if (e.dataset.key !== key) { e.dataset.key = key; e.innerHTML = opts.map(([a, b]) => `<option value="${a}">${b}</option>`).join(''); } e.value = v; }
    document.body.dataset.hide = big.hide.join(' '); document.body.toggleAttribute('data-noside', !big.side);
    $('bigBar').querySelectorAll('[data-chart]').forEach(b => { const k = b.dataset.chart, on = vis.includes(k); if (k !== 'top') setText(b, nome(k === 'low' ? low : third)); b.setAttribute('aria-pressed', on); b.title = on ? 'Esconder este gráfico' : 'Mostrar este gráfico'; });
    $('bigBar').querySelector('[data-side]').setAttribute('aria-pressed', big.side);
    document.querySelectorAll('[data-hide-chart]').forEach(b => { b.disabled = vis.length < 2; });
    $('bbLock').setAttribute('aria-pressed', !!st.lockF); setText($('bbLock'), st.lockF ? 'Soltar cursor' : 'Fixar cursor'); $('bbLock').title = st.lockF ? 'Solta o cursor fixo' : 'Fixa o cursor na última frequência lida e mostra a diferença (Ctrl + clique no gráfico)';
    const L = st.live; $('bbCap').disabled = !(L && L.hasRef); $('bbReset').disabled = !L; $('bbCap').title = L ? 'Captura a curva do tempo real (Espaço)' : 'Precisa do tempo real ligado (tecla G)'; $('bbReset').title = L ? 'Recomeça a média do tempo real (V)' : 'Precisa do tempo real ligado (tecla G)';
    if ($('bbSm').innerHTML !== $('smView').innerHTML) $('bbSm').innerHTML = $('smView').innerHTML; $('bbSm').value = val('smView');
    let n = 0; $('thirdCtl').querySelectorAll('[data-for]').forEach(e => { e.hidden = e.dataset.for !== st.third; if (!e.hidden) n++; }); $('thirdCtl').hidden = !n;
    $('thirdCtl').querySelectorAll('[data-src]').forEach(e => { const o = $(e.dataset.src); if (o.type === 'button') setText(e, o.textContent); else if (o.type === 'checkbox') e.checked = o.checked; else { if (e.options.length !== o.options.length || o.id === 'cmpRef') e.innerHTML = o.innerHTML; e.value = o.value; } e.disabled = o.disabled; });
  }
  // As opções do gráfico extra são cópias das do gráfico de baixo: mexer numa muda a outra
  for (const e of $('lowCtl').children) { const c = e.cloneNode(true); for (const x of [c, ...c.querySelectorAll('[id]')]) if (x.id) { x.dataset.src = x.id; x.removeAttribute('id'); } $('thirdCtl').append(c); }
  $('thirdCtl').addEventListener('change', e => { const o = $(e.target.dataset.src); if (!o) return; if (o.type === 'checkbox') o.checked = e.target.checked; else o.value = e.target.value; o.dispatchEvent(new Event('change', { bubbles: true })); });
  $('thirdCtl').addEventListener('click', e => { if (e.target.dataset.src === 'irZoomBtn') { $('irZoomBtn').click(); syncBig(); } });
  $('lowSel').onchange = $('thirdSel').onchange = e => {
    const v = e.target.value; if (st.mode === 'xover') { window.XO.toggleLower(); syncBig(); return; }
    if (e.target.id === 'lowSel') st.lower = v; else if (v === st.lower) { st.lower = st.third; st.third = v; } else st.third = v;
    syncTabs(); drawBottom();
  };
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-hide-chart]'), t = e.target.closest('[data-chart]'); if (c || t) toggleChart(c ? c.dataset.hideChart : t.dataset.chart);
    if (e.target.closest('[data-side]')) { big.side = !big.side; bigStore(); }
    if ((c || e.target.closest('.bigside [data-side]')) && !document.activeElement.offsetParent) $('bigBar').querySelector(c ? `[data-chart=${c.dataset.hideChart}]` : '[data-side]').focus(); // o botão clicado sumiu
  });
  $('bbCap').onclick = () => cap.click(); $('bbReset').onclick = resetLive;
  $('bbLock').onclick = () => { if (st.lockF) { st.lockF = null; placeLock(); bigRead(null); } else fixar(st.lastF || 1000); bigRead(st.curF ?? null); };
  $('bbSm').onchange = e => { $('smView').value = e.target.value; $('smView').dispatchEvent(new Event('change', { bubbles: true })); };
  // Lista de medições ao lado dos gráficos. Os cliques passam pela lista do painel, para as duas fazerem o mesmo
  function renderSide() {
    syncFlut(); if (!(bigOf() || flut.on) || st.mode === 'xover' || !lastTop) return;
    const s = lastTop.series, el = $('bigList'), ms = st.meas.filter(m => !foraDaSala(m) || m.id === st.active);
    const fx = [['t', 'Alvo', C.target, [6, 4]], ['p', 'Prevista', C.pred, PRED_DASH], ['l', 'Tempo real', '#ffffff', null]].filter(r => s[r[0]]);
    const key = JSON.stringify([isLight(), st.active, ms.map(m => [m.id, rowName(m), m.color, shown(m), notaDe(m)]), fx.map(r => r[0])]); if (el.dataset.key === key) return; el.dataset.key = key;
    const a = document.activeElement, foco = el.contains(a) && a.closest('.br') && [a.closest('.br').dataset.k, a.className ? '.' + a.className : a.tagName];
    const linha = (k, nome, cor, dash, on) => { const d = document.createElement('div'); d.className = 'br' + (on ? ' on' : ''); d.dataset.k = k; d.innerHTML = `<svg width="22" height="4" aria-hidden="true"><path d="M0 2H22" stroke="${ink(cor)}" stroke-width="${on ? 4 : 2.5}" stroke-dasharray="${(dash || []).join(' ')}"/></svg><span class="bn fx"></span><b></b>`; d.querySelector('.bn').textContent = nome; return d; };
    el.replaceChildren(...ms.map(m => {
      const on = m.id === st.active, d = linha(m.id, '', m.color, null, on), cb = document.createElement('input'), b = document.createElement('button'), clica = q => { const x = $('mList').querySelector(`[data-mid="${m.id}"] [data-a="${q}"]`); if (x) x.click(); };
      cb.type = 'checkbox'; cb.checked = shown(m); cb.disabled = foraDaSala(m); cb.setAttribute('aria-label', `Mostrar "${m.name}" e incluir na média`); cb.title = 'mostrar / incluir na média'; cb.onchange = () => clica('ver');
      b.type = 'button'; b.className = 'bn'; b.textContent = rowName(m); b.setAttribute('aria-pressed', on); b.title = on ? 'Medição ativa' : 'Tornar ativa'; b.onclick = () => clica('ativa');
      d.prepend(cb); d.querySelector('.bn').replaceWith(b);
      const v = notaDe(m); if (v !== null) { const n = document.createElement('button'); n.type = 'button'; n.className = 'bq'; n.dataset.diag = m.id; n.textContent = v; n.style.color = scoreColor(v); n.title = `Qualidade ${v}/100. Clique para ver como melhorar`; n.setAttribute('aria-label', `Qualidade de "${m.name}": ${v} de 100. Ver como melhorar`); d.append(n); }
      return d;
    }), ...(fx.length && ms.length ? [Object.assign(document.createElement('div'), { className: 'bsep' })] : []), ...fx.map(r => linha(r[0], r[1], r[2], r[3], false)));
    if (!el.children.length) el.innerHTML = '<div class="hint">Nenhuma medição ainda.</div>';
    if (foco) { const e = [...el.children].find(x => x.dataset.k === foco[0])?.querySelector(foco[1]); if (e) e.focus(); }
  }
  const notaDe = m => diag(m) ? quality(m).score : null;
  // A mesma lista, flutuando sobre os gráficos no tamanho normal. Aberta ou fechada e o lugar ficam guardados no navegador
  const flut = { on: false, x: null, y: null }; try { Object.assign(flut, JSON.parse(localStorage.getItem('aeqm.flut') || '{}')); } catch (e) { /* fica o padrão */ }
  const flutStore = () => { try { localStorage.setItem('aeqm.flut', JSON.stringify(flut)); } catch (e) { /* só não guarda */ } };
  function syncFlut() {
    const ms = st.meas.filter(m => !foraDaSala(m)), on = flut.on && !bigOf() && st.mode !== 'xover', b = $('btnFlut'), el = $('bigSide');
    b.setAttribute('aria-expanded', flut.on); setText($('flutN'), ms.length ? `${ms.filter(shown).length}/${ms.length}` : ''); document.body.toggleAttribute('data-flut', on);
    if (!on || flut.x === null || empilhado.matches) { el.style.left = el.style.top = el.style.right = ''; return; }
    el.style.right = 'auto'; el.style.left = Math.max(4, Math.min(innerWidth - el.offsetWidth - 4, flut.x)) + 'px'; el.style.top = Math.max(4, Math.min(innerHeight - 80, flut.y)) + 'px'; // nunca sai da janela
  }
  function showFlut(on) { apontar(null); flut.on = on; flutStore(); syncFlut(); if (lastTop) { renderSide(); sideRead(st.curF ?? null); } }
  $('btnFlut').onclick = () => showFlut(!flut.on);
  $('flutX').onclick = () => { showFlut(false); $('btnFlut').focus(); };
  $('sideAll').onclick = () => $('ovAll').click(); $('sideOne').onclick = () => $('ovNone').click();
  { const el = $('bigSide'), h = el.querySelector('.sh'); let p = null; // arrastar pelo título
    h.addEventListener('pointerdown', e => { if (bigOf() || empilhado.matches || e.button || e.target.closest('button')) return; const r = el.getBoundingClientRect(); p = [e.clientX - r.left, e.clientY - r.top]; h.setPointerCapture(e.pointerId); e.preventDefault(); });
    h.addEventListener('pointermove', e => { if (p) { flut.x = e.clientX - p[0]; flut.y = e.clientY - p[1]; syncFlut(); } });
    for (const t of ['pointerup', 'pointercancel']) h.addEventListener(t, () => { if (p) { p = null; flutStore(); } });
    h.addEventListener('dblclick', e => { if (!bigOf() && !e.target.closest('button')) { flut.x = flut.y = null; flutStore(); syncFlut(); } }); }
  addEventListener('resize', syncFlut);
  function sideRead(f) { // valor de cada curva no cursor
    if (!(bigOf() || flut.on) || st.mode === 'xover' || !lastTop) return;
    const g = f ?? st.lockF ?? null, i = g === null ? 0 : gi(g), s = lastTop.series;
    for (const d of $('bigList').children) { const b = d.querySelector('b'); if (!b) continue; const k = d.dataset.k, r = s[k] || (st.names || []).find(x => String(x.id) === k)?.v; putText(b, g !== null && r && Number.isFinite(r[i]) ? r[i].toFixed(1).replace('-', '−').replace('.', ',') : ''); }
  }
  // Leitura grande, no tamanho normal e na ampliação: no cursor ou, sem ele, no cursor fixo
  function bigRead(f) {
    sideRead(f);
    if (st.mode === 'xover' || !lastTop) return;
    const g = f ?? st.lockF ?? null, i = g === null ? 0 : gi(g), s = lastTop.series, L = st.live, m = activeMeas(), n = (x, d = 1) => (+x.toFixed(d) === 0 ? (0).toFixed(d) : x.toFixed(d)).replace('-', '−').replace('.', ','), ok = x => g !== null && Number.isFinite(x);
    const db = L ? L.tf && L.tf[i] : lastTop.m && lastTop.m[i], dv = db - (L ? 0 : manOff(m)) - lastTop.target[i], /* o desvio é o da medição: o ajuste na tela não entra */ co = L ? L.coh : m && m.coh, tol = num('tTol');
    if (lastTop.ph === undefined && g !== null) { // calculada uma vez por desenho
      const p = L ? L.ph : phaseOf(m), sv = smoothArg(val('smView')); lastTop.ph = null;
      if (p) { const mag = L ? L.tf : D.cxDb(p.re, p.im); let mx = -1e9; G.forEach((x, k) => { if (x >= 20 && x <= 20000) mx = Math.max(mx, mag[k]); }); lastTop.ph = { cx: L || !sv ? p : D.smoothCx(p.re, p.im, sv, G), mag, mx }; }
    }
    const P = lastTop.ph, ph = P && P.mag[i] >= P.mx - 40 && !(co && co[i] < num('cohBlank')) ? Math.atan2(P.cx.im[i], P.cx.re[i]) * 180 / Math.PI : NaN;
    const hz = g === null ? '—' : g < 1000 ? `${g < 100 ? n(g) : Math.round(g)} Hz` : `${n(g / 1000, 2)} kHz`;
    putText($('kF'), hz); putText($('kFl'), g === null ? 'frequência' : `${nota(g)} · ${f === null ? 'cursor fixo' : ondaDe(g)}`); putText($('kMl'), L ? 'tempo real' : m ? m.name : 'medição'); $('kM').style.color = L || !m ? '' : ink(m.color); // o número tem a cor da curva
    putText($('kM'), ok(db) ? n(db) + ' dB' : '—'); putText($('kD'), ok(dv) ? (dv > 0.05 ? '+' : '') + n(dv) + ' dB' : '—'); $('kD').classList.toggle('far', ok(dv) && tol > 0 && Math.abs(dv) > tol);
    putText($('kP'), ok(ph) ? n(ph, 0) + '°' : '—'); putText($('kC'), ok(co && co[i]) ? n(co[i], 2) : '—');
    const o = manOff(m); putText($('kO'), m ? dB(o) : '—'); $('kO').classList.toggle('far', !!o); $('kOz').hidden = !o;
    const mais = g === null ? ['Passe o mouse sobre um gráfico para ler os valores.'] : [lowReads.third, lowReads.bottom].map(r => r ? r(i) : '').filter(t => t && !/^(fase|coerência) /.test(t));
    if (g !== null) mais.unshift([['t', 'alvo'], ['p', 'prevista']].filter(([k]) => s[k] && ok(s[k][i])).map(([k, r]) => `${r} ${n(s[k][i])} dB`).join(' · '));
    if (g !== null && f !== null && st.lockF) mais.unshift(lockTxt(f)); putText($('kX'), mais.filter(Boolean).join('\n'));
  }
  bigButtons();
  $('btnHelp').onclick = () => showHelp($('helpPop').hidden);
  $('helpClose').onclick = () => { showHelp(false); $('btnHelp').focus(); };
  $('keysOn').addEventListener('change', save);
  // Sobre: pelo ícone, pelo nome ou pelo fim do Como ler. A versão sai do endereço do script, para não ficar desatualizada.
  $('aboutV').textContent = ((document.querySelector('script[src^="dsp.js"]') || {}).src || '').match(/v=([\d.]+)|$/)[1] || '';
  $('btnAbout').onclick = document.querySelector('header h1').onclick = $('helpAbout').onclick = () => { showHelp(false); $('about').showModal(); $('aboutX').focus(); };
  $('aboutX').onclick = () => $('about').close();
  $('about').onclick = e => { if (e.target === $('about')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); } }; // clique fora
  $('about').addEventListener('keydown', e => e.stopPropagation());
  $('aboutCopy').onclick = async () => {
    const a = document.querySelector('#about a'); let ok = true; try { await navigator.clipboard.writeText(a.textContent); } catch { ok = false; getSelection().selectAllChildren(a); }
    $('aboutCopy').textContent = ok ? 'Copiado' : 'Selecionado: copie com ⌘C ou Ctrl+C'; setTimeout(() => { $('aboutCopy').textContent = 'Copiar'; }, 2500);
  };
  const flip = id => { $(id).checked = !$(id).checked; $(id).dispatchEvent(new Event('change', { bubbles: true })); };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (!$('helpPop').hidden) { showHelp(false); $('btnHelp').focus(); } else if ($('toast').classList.contains('on')) closeToast(); else if (st.lockF) { st.lockF = null; placeLock(); } else if (bigOf()) { if (!$('ask').open) setBig(''); } else if (document.body.classList.contains('footopen')) footOpen(false); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && undos.length && !e.target.closest?.('input:not([type=checkbox]):not([type=color]), textarea')) { e.preventDefault(); runUndo(); return; }
    if (st.mode === 'xover' && !'?fF'.includes(e.key) || !val('keysOn') || e.ctrlKey || e.metaKey || e.altKey || e.repeat && !',.'.includes(e.key)) return;
    const t = e.target; if (t.closest && t.closest('input:not([type=checkbox]), select, textarea, [contenteditable]')) return;
    if (e.key === ' ' && t.closest && t.closest('button, summary, a, input, [role=dialog]')) return; // espaço continua acionando o controle em foco
    const k = e.key.toLowerCase(), tabs = [...$('lowerTabs').querySelectorAll('button')];
    if (bigOf() && !bigVis().includes('low') && (k === 'q' || /^[1-8]$/.test(k))) toggleChart('low'); // o atalho troca o gráfico de baixo: mostra-o
    const act = { m: () => { if (bigOf()) { big.side = !big.side; bigStore(); } else showFlut(!flut.on); }, f: () => setBig(bigOf() ? '' : 'both'), g: () => { setSig('live'); $('btnPink').click(); }, ' ': () => st.live && cap.click(), v: resetLive, l: () => st.audio && delayFinder(), d: () => { flip('dlyTrack'); toast('Seguir o atraso: ' + (val('dlyTrack') ? 'ligado' : 'desligado')); }, ',': () => nudge(-1), '.': () => nudge(1), '+': () => stepLevel(1), '=': () => stepLevel(1), '-': () => stepLevel(-1),
      c: () => { st.show.coh = !st.show.coh; buildLegend(); drawTop(); }, x: () => { st.show.target = !st.show.target; buildLegend(); drawTop(); }, p: () => { flip('rtaPeak'); toast('Reter picos: ' + (val('rtaPeak') ? 'ligado' : 'desligado')); },
      q: () => { if (st.active === null) return; fillFcSelects(); $('cmpRef').value = String(st.active); st.lower = 'cmp'; syncTabs(); drawBottom(); },
      z: () => { const v = st.meas.filter(m => shown(m) || m.id === st.active); if (v.length < 2) return; st.active = v[(v.findIndex(m => m.id === st.active) + 1) % v.length].id; renderList(); redraw(); save(); }, '?': () => showHelp($('helpPop').hidden) }[k]
      || (/^[1-9]$/.test(k) && tabs[k - 1] ? () => { st.lower = tabs[k - 1].dataset.v; syncTabs(); drawBottom(); } : null);
    if (act) { e.preventDefault(); act(); }
  });
  function setSig(v) {
    $('sig').value = v; if (v === 'sweep') stopLive();
    const sec = $('sig').closest('div'); sec.classList.toggle('sig-live', v === 'live'); sec.classList.toggle('sig-sweep', v !== 'live');
    $('sigTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.s === v)); save();
  }
  $('sigTabs').onclick = e => { if (e.target.dataset.s) setSig(e.target.dataset.s); };
  $('btnMeasure').onclick = async () => {
    if (!st.audio) return;
    if (st.live) stopLive();
    if (st.busy) return; st.busy = true; $('btnMeasure').disabled = true;
    try { await measureSweep(); } catch (err) { toast('Erro na medição: ' + err.message, { err: true }); console.error(err); }
    st.busy = false; $('btnMeasure').disabled = false;
  };
  $('btnAvg').onclick = () => {
    // média anterior não é uma posição: entrar de novo daria peso dobrado às posições dela
    const marcadas = st.meas.filter(m => shown(m) && !isVia(m)), sel = marcadas.filter(m => !m.posIds), fora = marcadas.length - sel.length;
    if (sel.length < 2) { toast('Marque pelo menos 2 posições para tirar a média. Vias e médias anteriores não entram.'); return; }
    const tipo = val('avgType') || 'pow', dbs = sel.map(m => measDb(m));
    // confiança por frequência: a coerência medida ou, nos sweeps, a equivalente calculada do sinal/ruído: S / (S + N)
    const conf = sel.map(m => m.coh ? m.coh : m.q && m.q.snr ? Float64Array.from(m.q.snr, s => { const r = Math.pow(10, s / 10); return r / (1 + r); }) : null);
    const db = D.averageTraces(dbs, tipo, conf, ...(val('tType') === 'sub' ? [30, 120] : [225, 8800]), G);
    const sm = dbs.map(d => D.smooth(d, 6, G)), spatialStd = new Float64Array(G.length);
    for (let i = 0; i < G.length; i++) { const mu = sm.reduce((s, d) => s + d[i], 0) / sm.length; spatialStd[i] = Math.sqrt(sm.reduce((s, d) => s + (d[i] - mu) ** 2, 0) / (sm.length - 1)); }
    const comb = (key, fn) => { const arr = sel.map(m => m.q && m.q[key]).filter(Boolean); if (!arr.length) return undefined; return Float64Array.from(G, (_, i) => fn(arr.map(x => x[i]))); };
    const q = { snr: comb('snr', v => Math.min(...v)), thdR: comb('thdR', v => Math.min(...v)), repStd: comb('repStd', v => Math.max(...v)),
      rt: (sel.find(m => m.q && m.q.rt) || {}).q?.rt, processing: sel.some(m => m.q && m.q.processing) };
    const pk = sel.map(m => m.q && m.q.peakIn).filter(v => v !== undefined); if (pk.length) q.peakIn = Math.max(...pk);
    const cohs = sel.filter(m => m.coh); const coh = cohs.length ? Float64Array.from(G, (_, i) => Math.min(...cohs.map(m => m.coh[i]))) : undefined;
    const sourceFindings = [];
    for (const m of sel) for (const f of quality(m).findings) if (['refl', 'jit', 'lat', 'time', 'leak', 'mute', 'noref'].includes(f.code)) sourceFindings.push({ ...f, pos: m.name });
    const same = []; for (const m of sel) { const g = same.find(g => D.samePlace(g[0], m, G)); if (g) g.push(m); else same.push([m]); } // posições em que o microfone não saiu do lugar
    const ds = new Set(sel.map(m => m.dspState || 'other'));
    const comEq = sel.every(m => m.eqOn && eqSig(m.eqOn) === eqSig(sel[0].eqOn)) ? sel[0].eqOn : undefined; // todas com o mesmo EQ: a média também
    addMeasurement({ eqOn: comEq, name: `Média (${sel.length} posições${{ npow: ', níveis igualados', wdb: ', dB pela confiança', db: ', dB' }[tipo] || ''})`, db, source: sel.every(m => m.source === 'demo') ? 'demo' : 'avg', spatialStd, positions: sel.length, posIds: sel.map(m => m.id), dspState: ds.size === 1 ? [...ds][0] : 'mixed', q, coh, sourceFindings, same: same.filter(g => g.length > 1).map(g => g.map(m => m.name)),
      device: sel[0].device || '', fs: sel[0].fs });
    if (fora) toast(`Média de ${sel.length} posições. ${fora === 1 ? 'A média anterior marcada ficou' : `As ${fora} médias anteriores marcadas ficaram`} de fora.`);
  };
  $('btnImport').onclick = () => pick('meas');
  $('btnCal').onclick = () => pick('cal');
  $('btnHouse').onclick = () => pick('house');
  $('btnDemo').onclick = demoRoom;
  $('btnFit').onclick = () => { if (applyFit(activeMeas())) { st.y = null; setStatus('Alvo ajustado pela medição'); if (st.filters.some(f => f.auto)) toast('O alvo mudou. Calcule os filtros de novo.'); } redraw(); save(); };
  $('btnFitUndo').onclick = () => { const o = st.fitOld; if (o) for (const id of FIT_IDS) { if ($(id).type === 'checkbox') $(id).checked = o[id]; else $(id).value = o[id]; } st.fitOld = null; $('btnFitUndo').hidden = true; $('fitInfo').textContent = 'Alvo anterior restaurado.'; st.y = null; redraw(); save(); };
  $('btnEQ').onclick = () => runEQ(false);
  $('btnOpt').onclick = () => runEQ(true);
  $('btnClear').onclick = () => { st.filters = st.filters.filter(f => !f.auto); st.range = null; renderTable(); redraw(); save(); };
  $('btnAdd').onclick = () => { st.filters.push(...setQd([{ type: 'PK', fc: 100, gain: -3, q: 4, enabled: true, auto: false }])); st.filters.sort((a, b) => a.fc - b.fc); renderTable(); redraw(); save(); };
  document.querySelectorAll('aside input, aside select').forEach(e => { if (![...AUDIO_IDS, 'outLvl'].includes(e.id)) e.addEventListener('change', () => { save(); redraw(); }); });
  $('tLevel').addEventListener('change', () => { $('tAuto').checked = false; st.y = null; save(); redraw(); });
  window.addEventListener('resize', redraw);
  // botão de tema (claro/escuro), guardado neste navegador
  function applyTheme(t, salvar) {
    if (t === 'light') document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
    const b = $('btnTheme'), claro = t === 'light';
    b.innerHTML = ic(claro ? 'moon' : 'sun'); b.title = claro ? 'Tema escuro' : 'Tema claro';
    b.setAttribute('aria-label', claro ? 'Mudar para o tema escuro' : 'Mudar para o tema claro');
    document.querySelector('meta[name="theme-color"]').content = claro ? '#ffffff' : '#16181d';
    if (salvar) { try { localStorage.setItem('aeqm.theme', t); } catch (e) {} buildLegend(); renderList(); redraw(); }
  }
  applyTheme(isLight() ? 'light' : 'dark', false);
  $('btnTheme').onclick = () => applyTheme(isLight() ? 'dark' : 'light', true);
  navigator.mediaDevices?.addEventListener?.('devicechange', () => listDevices().catch(() => {}));

  // Perfil do processador: no PA2 o Auto-EQ só pode usar o que cabe nele
  function applyProc() {
    roomFir();
    const L = curProc(), p = !!L, roomMax = L ? (L.roomPeqMax || L.peqMax) : 30;
    if (p) {
      $('maxF').value = Math.min(num('maxF'), roomMax); $('maxCut').value = Math.max(num('maxCut'), -L.peqGain); $('maxBoost').value = Math.min(num('maxBoost'), L.peqGain);
      if (![...$('eqFs').options].some(o => o.value === String(L.fs))) $('eqFs').add(new Option(String(L.fs))); $('eqFs').value = String(L.fs); if (!L.shelf) $('allowLS').checked = $('allowHS').checked = false;
    }
    $('maxF').max = roomMax; $('eqFs').disabled = p; $('allowLS').disabled = $('allowHS').disabled = p && !L.shelf; $('exPA2').style.display = p ? '' : 'none';
    if (p) $('exPA2').textContent = `Folha para ${L.name}`;
    const c = v => String(v).replace('.', ',');
    if (!p) { $('procInfo').innerHTML = 'Sem limites de aparelho: o app usa os valores das opções.'; return; }
    const linhas = [
      ['Vias por canal', L.roomOnly ? 'não tem crossover (só EQ de sala)' : `até ${L.maxWays}`],
      ...(L.roomOnly ? [] : [['PEQ por saída', `${L.peqMax} bandas`]]),
      ['PEQ na entrada (EQ de sala)', L.roomPeqMax ? `${L.roomPeqMax} bandas` : 'não tem'],
      ['Ganho do PEQ', `±${c(L.peqGain)} dB`],
      [L.bwOct ? 'Largura do PEQ' : 'Q do PEQ', L.bwOct ? `${c(L.bwMin)} a ${c(L.bwMax)} oitava` : `${c(L.qMin)} a ${c(L.qMax)}`],
      ['Delay por saída', `até ${c(L.delayMax)} ms (passo ${c(L.delayStep)} ms)`],
      ['Taxa interna', `${c(L.fs / 1000)} kHz`],
    ];
    const notas = (L.notes || '').replace(/ASSUMID[OA]S?/g, m => `<span class="tag" title="O manual não informa: o app usa um valor conservador">${m}</span>`);
    $('procInfo').innerHTML = `<table class="limits" aria-label="Limites do ${L.name}">${linhas.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</table>`
      + (notas ? `<details class="full"><summary class="hint">Observações do manual</summary><div class="hint">${notas}</div></details>` : '')
      + (L.sources && L.sources.length ? `<div class="hint">Fonte: ${L.sources.map((u, i) => `<a href="${u}" target="_blank" rel="noopener">manual${L.sources.length > 1 ? ' ' + (i + 1) : ''}</a>`).join(' · ')}</div>` : '');
  }
  $('fcRun').onclick = runFilterCheck; $('vRun').onclick = runVerify;
  $('qDef').addEventListener('change', qDefChanged); $('envSel').addEventListener('change', applyEnv);
  for (const id of ['lfRise', 'lfRiseS', 'lfRiseE', 'hfFall', 'hfFallS', 'roomCurve']) $(id).addEventListener('change', () => { if (envOf()) { $('envSel').value = ''; envInfo(); save(); } }); // mexeu na curva: passa a ser personalizada
  $('procSel').addEventListener('change', () => { applyProc(); st.filters = pa2Round(st.filters); renderTable(); redraw(); save(); document.dispatchEvent(new Event('aeq-proc')); });
  ['maxF', 'maxCut', 'maxBoost'].forEach(id => $(id).addEventListener('change', () => { applyProc(); save(); }));

  // ---------------- API para o módulo de crossover (xover.js) ----------------
  window.AEQ = { titleW, syncBig, ink, isLight, ic, FONT, chartTitle, menos, curProc: () => curProc(), ask, firPanel, st, D, G, $, val, num, toast, setStatus, nameNew, sleep, download, fmtHz, COLORS, C, PAD, setupCanvas, freqAxes, curve,
    targetOpts, computeTarget, quality, checkLevels, renderLevels, measDb, addMeasurement, recordSweeps, processSweep, redraw, renderList, save, draftOk, simulate: { applyBq, fftConv },
    get audio() { return st.audio; }, activeMeas };
  function setMode(mode) {
    const de = modeKey();
    if (mode !== de) {
      st.activeBy[de] = st.active; const a = pickActive(mode, st.activeBy[mode]);
      if (a !== st.active) { st.active = a; st.y = null; }
      st.mode = mode; renderList(); save();
    }
    st.mode = mode;
    document.body.classList.toggle('xo', mode === 'xover');
    document.querySelectorAll('#modeTabs button').forEach(b => b.classList.toggle('on', b.dataset.m === mode));
    buildSteps(mode);
    if (!$('helpPop').hidden) renderHelp();
    redraw();
  }

  // ---------------- Passos do painel (DESIGN.md, etapa 3) ----------------
  // As seções continuam as mesmas (mesmos ids e código); aqui elas só são agrupadas em passos numerados, um conjunto por modo.
  const STEPS = {
    room: [
      { id: 'equip', t: 'Equipamento', secs: ['sec-audio', 'sec-gen', 'sec-mic', 'sec-proc'] },
      { id: 'medir', t: 'Medir', secs: ['sec-sig'] },
      { id: 'analisar', t: 'Analisar', secs: ['sec-meas', 'sec-smaart', 'sec-q', 'sec-crit'] },
      { id: 'corrigir', t: 'Corrigir', secs: ['sec-target', 'sec-autoeq'] },
      { id: 'exportar', t: 'Exportar e conferir', secs: ['sec-export', 'sec-verify', 'sec-check'] },
    ],
    xover: [
      { id: 'equip', t: 'Equipamento e sistema', secs: ['sec-audio', 'sec-gen', 'sec-mic', 'sec-proc', 'sec-xo1'] },
      { id: 'vias', t: 'Medir cada via', secs: ['sec-xo2'] },
      { id: 'calc', t: 'Calcular, verificar e exportar', secs: ['sec-xo3'] },
      { id: 'apoio', t: 'Apoio: medições, qualidade e alvo', secs: ['sec-meas', 'sec-q', 'sec-crit', 'sec-target'], extra: true },
    ],
  };
  const ui = (() => { try { return JSON.parse(localStorage.getItem('aeqm.ui')) || {}; } catch { return {}; } })();
  delete ui.open; // até a 1.37 guardava todos os passos como abertos
  // Básico: só o necessário para medir e corrigir. Avançado: tudo. Os valores escondidos continuam valendo, por isso a contagem dos alterados.
  const ADV = ['srSel', 'reps', 'winL', 'fftPow', 'magAvg', 'cohAlertOn', 'cohBlank', 'refGate', 'dlyTrack', 'ovNames', 'ovLevel', 'avgType', 'tFit', 'tFitAll', 'tTol', 'lfCut', 'hfCut', 'lfRiseS', 'hfFall', 'btnHouse',
    'overallBoost', 'maxCut', 'flat', 'smEq', 'eqFs', 'narrow', 'varyQ', 'allowLS', 'allowHS', 'cross', 'useW', 'noNull', 'btnOpt', 'qDef', 'exCam', 'exBq', 'exResp', 'exPred', 'sec-smaart', 'sec-crit', 'sec-check'];
  ADV.forEach(id => { let e = $(id); if (e.closest('label.chk')) e = e.closest('label.chk'); else if (e.parentNode.classList.contains('row')) e = e.parentNode; e.classList.add('adv'); const p = e.previousElementSibling; if (p && p.matches('label.f') && !e.matches('details, button, label')) p.classList.add('adv'); });
  function advCount() {
    let n = 0; document.querySelectorAll('#steps .adv input, #steps input.adv, #steps .adv select, #steps select.adv').forEach(e => { if (e.closest('#xoSetup') || e.closest('#sec-smaart, #sec-check')) return;
      const P = curProc(); if (P && ((e.id === 'maxCut' && +e.value === -P.peqGain) || (e.id === 'eqFs' && +e.value === P.fs))) return; // limite do processador, não escolha do usuário
      if (e.type === 'checkbox') n += e.checked !== e.defaultChecked; else if (e.tagName === 'SELECT') { const d = [...e.options].find(o => o.defaultSelected) || e.options[0]; n += !!d && e.value !== d.value; } else n += e.value !== e.defaultValue; });
    return n + (st.mode === 'xover' && window.XO && XO.advChanged ? XO.advChanged() : 0);
  }
  function syncAdv() {
    const on = !!ui.adv; document.body.classList.toggle('basic', !on); $('advTabs').querySelectorAll('button').forEach(b => { const x = (b.dataset.adv === '1') === on; b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); });
    const n = on ? 0 : advCount(); $('advNote').hidden = !n; $('advNote').textContent = n === 1 ? '1 ajuste avançado está fora do padrão e continua valendo.' : `${n} ajustes avançados estão fora do padrão e continuam valendo.`;
  }
  $('advTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; ui.adv = b.dataset.adv === '1'; saveUi(); syncAdv(); };
  const saveUi = () => { try { localStorage.setItem('aeqm.ui', JSON.stringify(ui)); } catch {} };
  let exportedAt = 0;
  // Só o primeiro passo pendente começa aberto. O que a pessoa abre ou fecha vale até fechar o app ou trocar de projeto (novo = true).
  let abertos = {}, antes = {};
  function buildSteps(mode, novo) {
    const host = $('steps'), hold = $('secHold');
    if (novo) abertos = {}; else host.querySelectorAll('.step').forEach(d => { abertos[d.dataset.key] = d.open; });
    const info = STEPS[mode].map(S => S.extra ? 'ok' : stepInfo(mode, S.id).state), vez = info.findIndex(s => s !== 'ok'); antes = {};
    host.querySelectorAll('details[id^="sec-"]').forEach(d => hold.append(d));
    host.innerHTML = '';
    STEPS[mode].forEach((S, k) => {
      const key = mode + ':' + S.id, d = document.createElement('details');
      d.className = 'step'; d.dataset.step = S.id; d.dataset.key = key; d.open = abertos[key] ?? k === vez;
      d.innerHTML = `<summary class="stephead"><span class="stepnum${S.extra ? ' extra' : ''}" aria-hidden="true">${S.extra ? '' : k + 1}</span><span class="stepttl"><h2><b>${S.extra ? '' : `<span class="sr">${k + 1} · </span>`}${S.t}</b></h2><small class="stepsum"></small></span><span class="stepst" aria-hidden="true"></span><svg class="ic chev" aria-hidden="true"><use href="#i-chev"/></svg></summary><div class="stepbody"></div>`;
      const body = d.querySelector('.stepbody'); S.secs.forEach(id => body.append($(id)));
      host.append(d);
    });
    updateSteps();
  }
  function stepInfo(mode, id) {
    const a = st.audio, P = curProc(), nF = st.filters.length, plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
    const equip = () => ({ state: a ? 'ok' : 'todo', sum: [P ? P.name : 'processador genérico', MICS[val('micSel')] || 'microfone', a ? `áudio ativo, ${String(a.fs / 1000).replace('.', ',')} kHz` : 'áudio desligado'].join(' · ') });
    if (mode === 'room') {
      if (id === 'equip') return equip();
      if (id === 'medir') { const n = st.meas.filter(m => !isXo(m)).length; return n ? { state: 'ok', sum: plural(n, 'medição de sala', 'medições de sala') } : { state: 'todo', sum: 'nenhuma medição ainda' }; }
      if (id === 'analisar') { const m = activeMeas(), q = quality(m); return !m ? { state: 'todo', sum: 'escolha uma medição' } : { state: q.score >= 75 ? 'ok' : 'warn', sum: `${m.name} · qualidade ${q.score}/100` }; }
      if (id === 'corrigir') return nF ? { state: 'ok', sum: plural(nF, 'filtro de EQ', 'filtros de EQ') } : { state: 'todo', sum: 'Auto-EQ ainda não calculado' };
      if (id === 'exportar') return exportedAt ? { state: 'ok', sum: 'exportado nesta sessão' } : { state: 'todo', sum: nF ? 'pronto para exportar' : 'calcule o EQ antes' };
    } else {
      const X = window.XO && XO.getState(), xo = X && X.xo, res = X && X.res;
      if (id === 'equip') { const e = equip(); if (xo) e.sum = `${xo.nWays} via${xo.nWays > 1 ? 's' : ''} · ` + e.sum; return e; }
      if (id === 'vias' && xo) { const n = xo.ways.filter(w => w.measId && st.meas.some(m => m.id === w.measId)).length; const np = Math.max(1, +xo.nPos || 1), ok = Array.from({ length: np }, (_, p) => xo.ways.every(w => st.meas.some(m => m.id === (p ? (w.extra || [])[p - 1] : w.measId)))).filter(Boolean).length;
        // vias importadas: sem a confirmação da referência de tempo o cálculo é recusado, então o passo ainda não acabou
        const confirmar = n === xo.ways.length && n > 1 && !xo.importOk && xo.ways.some(w => [w.measId, ...(w.extra || []).slice(0, np - 1)].some(i => st.meas.some(m => m.id === i && m.source === 'file-cx')));
        if (confirmar) return { state: 'todo', sum: 'falta confirmar os arquivos importados' };
        return { state: n < xo.ways.length ? 'todo' : ok < np ? 'warn' : 'ok', sum: np > 1 ? `${ok} de ${np} posições completas` : `${n} de ${xo.ways.length} vias medidas` }; }
      if (id === 'calc') { if (!res) return { state: 'todo', sum: 'ainda não calculado' }; const np = (res.problems || []).length;
        return { state: np ? 'warn' : 'ok', sum: `planura prevista ±${(res.multi ? res.multi.media : res.flatness).toFixed(1).replace('.', ',')} dB` + (np ? ` · ${plural(np, 'aviso', 'avisos')}` : '') }; }
      if (id === 'apoio') return { state: '', sum: plural(st.meas.length, 'medição', 'medições') };
    }
    return { state: 'todo', sum: '' };
  }
  const STATE_TXT = { ok: 'pronto', warn: 'atenção', todo: 'pendente' };
  function updateSteps() {
    syncAdv();
    let concluiu = -1; const passos = [...$('steps').querySelectorAll('.step')], estados = [];
    passos.forEach((d, k) => {
      const { state, sum } = stepInfo(st.mode === 'xover' ? 'xover' : 'room', d.dataset.step), num = d.querySelector('.stepnum');
      estados[k] = state; if (antes[d.dataset.key] === 'todo' && state !== 'todo') concluiu = k; antes[d.dataset.key] = state;
      if (!num.classList.contains('extra')) { num.className = 'stepnum' + (state === 'ok' || state === 'warn' ? ' ' + state : ''); const s = d.querySelector('.stepst'), e = state === 'ok' ? 'check' : state === 'warn' ? 'alert' : ''; if (s.dataset.e !== e) { s.dataset.e = e; s.className = 'stepst ' + state; s.innerHTML = e ? ic(e) : ''; } }
      const s = d.querySelector('.stepsum'); s.textContent = sum; s.className = 'stepsum' + (state === 'warn' ? ' warn' : '');
      d.querySelector('summary').setAttribute('aria-label', `${d.querySelector('.stepttl b').textContent}: ${state ? STATE_TXT[state] + '. ' : ''}${sum}`);
    });
    // Ao terminar o equipamento ou a medição das vias, segue para o passo seguinte. Nos outros a pessoa costuma continuar no mesmo passo
    // (mais posições, ajuste dos filtros, resultado do cálculo): ali só muda quando ela clica.
    const d = passos[concluiu]; if (d && d.open && ['equip', 'vias'].includes(d.dataset.step) && passos[concluiu + 1]) abrePasso(passos[concluiu + 1]);
  }
  // Um passo aberto por vez: abrir um recolhe os outros
  function abrePasso(d) {
    if (d.open) return;
    const P = $('passos'), R = getComputedStyle(P).overflowY === 'visible' ? document.scrollingElement : P, topo = () => d.getBoundingClientRect().top, y = topo(), foco = document.activeElement;
    const outros = [...$('steps').querySelectorAll('.step[open]')], perde = outros.some(x => x.querySelector('.stepbody').contains(foco));
    outros.forEach(x => { x.open = false; }); d.open = true;
    R.scrollTop += topo() - y; // o título clicado não sai do lugar quando os de cima encolhem
    const r = d.getBoundingClientRect(), t0 = R === P ? P.getBoundingClientRect().top : 0, t1 = t0 + R.clientHeight;
    if (r.top < t0 || r.bottom > t1) R.scrollTop += r.top - t0; // não cabe: começa pelo título
    if (perde) d.querySelector('summary').focus({ preventScroll: true });
  }
  $('steps').addEventListener('click', e => { const h = e.target.closest('.stephead'); if (!h || h.parentNode.open) return; e.preventDefault(); abrePasso(h.parentNode); });
  function stepsKick() { if (stepsKick.f) stepsKick.f(); } // chamado por save(), que pode rodar antes desta parte existir
  let stepsAgendado = false;
  const stepsAgenda = () => { if (!stepsAgendado) { stepsAgendado = true; requestAnimationFrame(() => { stepsAgendado = false; updateSteps(); }); } };
  $('sec-export').addEventListener('click', e => { if (e.target.closest('button')) { exportedAt = Date.now(); stepsAgenda(); } });
  new MutationObserver(stepsAgenda).observe($('status'), { childList: true, characterData: true, subtree: true });
  document.addEventListener('aeq-proc', stepsAgenda);
  // gráfico vazio: leva ao passo certo (sem áudio ativo, primeiro o passo 1)
  function openStep(id, secId, focusId) {
    const d = $('steps').querySelector(`.step[data-step="${id}"]`); if (d) abrePasso(d);
    if (secId) $(secId).open = true;
    const el = focusId && $(focusId); if (el) { el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); setTimeout(() => el.focus(), 250); }
  }
  $('emMeasure').onclick = () => { if (!st.audio) { openStep('equip', 'sec-audio', 'btnAudio'); toast('Ative o áudio primeiro (passo 1).'); } else openStep('medir', 'sec-sig', 'btnMeasure'); };
  $('emDemo').onclick = () => $('btnDemo').click();
  $('emXoDemo').onclick = () => $('xoDemo').click();
  $('emXoMeasure').onclick = () => {
    if (!st.audio) { openStep('equip', 'sec-audio', 'btnAudio'); toast('Ative o áudio primeiro (passo 1).'); return; }
    openStep('vias'); const b = $('steps').querySelector('.step[data-step="vias"] button[data-m="0"]'); if (b) { b.scrollIntoView({ block: 'center' }); b.focus(); }
  };
  stepsKick.f = stepsAgenda;
  $('modeTabs').onclick = e => { if (e.target.dataset.m) setMode(e.target.dataset.m); };

  // ---------------- Projeto: salvar / abrir / novo ----------------
  // Arquivo .json com TUDO: ajustes, medições (com impulso e fase), calibração, alvo, filtros e o crossover calculado.
  // Vetores numéricos são gravados em binário base64 (exato para Float64; o impulso vai em Float32 para o arquivo não ficar enorme).
  const PROJ_FORMAT = 'AutoEQ Meter project'; // identificador interno: fica com o nome antigo para os projetos abrirem em qualquer versão
  const b64 = buf => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = str => { const s = atob(str), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  const TYPED = { f64: Float64Array, f32: Float32Array, u8: Uint8Array };
  const packer = (k, v) => v instanceof Float64Array ? { __t: 'f64', d: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) }
    : v instanceof Float32Array ? { __t: 'f32', d: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) }
    : v instanceof Uint8Array ? { __t: 'u8', d: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) } : v;
  const unpacker = (k, v) => typeof v === 'string' ? v.replace(/</g, '‹') // arquivo de terceiros: nome de medição não pode virar HTML
    : v && typeof v === 'object' && v.__t && TYPED[v.__t] ? new TYPED[v.__t](unb64(v.d)) : v;
  const safeName = n => (n || '').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\.aeqm(\.json)?$|\.json$/i, '') || 'projeto';
  function projectData() {
    const settings = {}; SETTINGS.forEach(id => settings[id] = val(id));
    const meas = st.meas.map(m => ({ ...m, ir: m.ir ? Float32Array.from(m.ir) : undefined }));
    return { format: PROJ_FORMAT, version: 1, name: st.projectName || '', savedAt: new Date().toISOString(), mode: st.mode, settings,
      data: { meas, active: st.active, activeBy: allActive(), cal: st.cal, corr: st.corr, house: st.house, filters: st.filters, range: st.range, eqBasis: st.eqBasis, eqFor: st.eqFor },
      xover: window.XO ? window.XO.getState() : null };
  }
  function applyProject(p) {
    if (!p || p.format !== PROJ_FORMAT) throw new Error('não é um arquivo de projeto do TargetTune');
    stopGen(); if (st.live) stopLive?.(); closeToast(); // o "Desfazer" pendente era do projeto anterior
    for (const [k, v] of Object.entries(p.settings || {})) { const e = $(k); if (!e) continue; if (e.type === 'checkbox') e.checked = v; else e.value = v; }
    for (const id of NOVOS) if (!(id in (p.settings || {}))) padrao(id);
    const d = p.data || {};
    st.meas = novasCores((d.meas || []).map(m => ({ ...m, db: Float64Array.from(m.db), ir: m.ir ? Float64Array.from(m.ir) : undefined })));
    st.active = null; st.mode = p.mode === 'xover' ? 'xover' : 'room'; st.cal = d.cal || null; st.corr = d.corr || null; st.house = d.house || null; st.filters = d.filters || []; st.range = d.range || null;
    st.eqBasis = d.eqBasis; st.eqFor = d.eqFor; calGrid = null; qCache.clear(); st.y = null;
    st.projectName = p.name || ''; showProjectName();
    setSig(val('sig') === 'live' ? 'live' : 'sweep'); applyProc(); levelUi(); rgUi();
    syncTabs(); syncLiveUi(); irCache.clear(); splRefUi(); drawSpl(); st.det = null; st.fitOld = null; $('btnFitUndo').hidden = true; $('fitInfo').textContent = '';
    if (window.XO) window.XO.restore(p.xover);
    st.activeBy = readActive(d); st.active = pickActive(st.mode, st.activeBy[st.mode]); // depois do XO: ele diz qual é a soma das vias
    renderList(); renderTable(); calInfoTxt(); houseInfoTxt(); envInfo(); micInfoTxt(); $('vOut').innerHTML = ''; save(); setMode(st.mode); buildSteps(st.mode, true); markSaved();
  }
  function showProjectName() { $('projName').textContent = st.projectName ? '· ' + st.projectName : ''; document.title = (st.projectName ? st.projectName + ' — ' : '') + 'TargetTune'; }
  async function saveProject() { // devolve true só se salvou (cancelar a janela não salva)
    if (!st.meas.length && !st.filters.length) { toast('Não há medições nem cálculos para salvar.'); return; }
    const def = st.projectName || `AutoEQ ${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}`;
    let name, handle = null;
    if (window.showSaveFilePicker) { // Chrome/Edge: janela "Salvar como" (escolhe nome e pasta)
      try { handle = await window.showSaveFilePicker({ suggestedName: safeName(def) + '.aeqm.json', types: [{ description: 'Projeto TargetTune', accept: { 'application/json': ['.json'] } }] }); }
      catch (e) { if (e.name === 'AbortError') return; handle = null; }
      if (handle) name = safeName(handle.name);
    }
    if (!handle) { const n = prompt('Nome do projeto (arquivo para abrir depois):', def); if (n === null) return; name = safeName(n); }
    st.projectName = name; showProjectName();
    setStatus('Salvando projeto…'); await sleep(20);
    const sig = workSig(), text = JSON.stringify(projectData(), packer);
    if (handle) { const w = await handle.createWritable(); await w.write(text); await w.close(); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name + '.aeqm.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    save(); markSaved(sig); setStatus(`Projeto "${name}" salvo · ${st.meas.length} medição(ões) · ${(text.length / 1048576).toFixed(1).replace('.', ',')} MB`); toast(`Projeto "${name}" salvo.`); return true;
  }
  $('btnSave').onclick = () => saveProject().catch(e => { toast('Não salvou: ' + e.message, { err: true }); console.error(e); });
  $('btnOpen').onclick = () => $('projIn').click();
  $('projIn').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    if (st.meas.length && !confirm(`Abrir "${file.name}"?\n\nAs medições e cálculos atuais serão substituídos. Se quiser guardá-los, cancele e use "Salvar" antes.`)) return;
    try { setStatus('Abrindo projeto…'); await sleep(20); const p = JSON.parse(await file.text(), unpacker); applyProject(p);
      if (!p.name) { st.projectName = safeName(file.name); showProjectName(); }
      setStatus(`Projeto "${st.projectName}" aberto · ${st.meas.length} medição(ões)${p.savedAt ? ' · salvo em ' + new Date(p.savedAt).toLocaleString('pt-BR') : ''}`); }
    catch (err) { toast('Não abriu: ' + err.message, { err: true }); console.error(err); setStatus('Parado'); }
  };
  $('btnNew').onclick = async () => {
    if (st.meas.length || st.filters.length) {
      const r = await ask('Começar um projeto novo?', 'Todas as medições, os filtros de EQ, o crossover e os cálculos serão apagados, e não dá para desfazer. Os ajustes da placa de áudio e de medição continuam.', [['salvar', 'Salvar e começar', 'pri'], ['descartar', 'Começar sem salvar', 'stop']]);
      if (!r) return;
      if (r === 'salvar' && !await saveProject().catch(e => { toast('Não salvou: ' + e.message, { err: true }); })) return; // não salvou: não apaga
    }
    stopGen(); if (st.live) stopLive?.(); closeToast();
    st.meas = []; st.active = null; st.activeBy = {}; st.filters = []; st.range = null; st.eqBasis = undefined; st.eqFor = undefined; st.y = null; qCache.clear();
    st.projectName = ''; showProjectName(); $('mName').value = 'Posição 1';
    if (window.XO) window.XO.reset();
    renderList(); renderTable(); save(); redraw(); buildSteps(modeKey(), true); setStatus('Projeto novo: nenhuma medição.');
  };

  // lista de processadores, agrupada por marca, a partir dos perfis do dsp.js
  (() => { const sel = $('procSel'), cur = sel.value, groups = {};
    Object.values(D.PROCESSORS).forEach(P => (groups[P.brand || P.name.split(' ')[0]] ||= []).push(P));
    sel.innerHTML = Object.entries(groups).map(([b, list]) => `<optgroup label="${b}">${list.map(P => `<option value="${P.id}">${P.name}</option>`).join('')}</optgroup>`).join('') + '<option value="gen">Outro / genérico</option>';
    sel.value = D.PROCESSORS[cur] || cur === 'gen' ? cur : 'pa2'; })();
  // ---------------- Acessibilidade (DESIGN.md, etapa 1) ----------------
  // Liga cada campo ao rótulo visível ao lado; campos em grupo (ex.: "de / até") recebem um nome a partir do rótulo do grupo.
  // Roda no início e sempre que os painéis são redesenhados. Só mexe em atributos de acessibilidade.
  const PARTES = { winL: 'esquerda', winR: 'direita', rL: 'comprimento', rW: 'largura', rH: 'altura', tLevel: 'nível', lfCut: 'frequência', lfSlope: 'inclinação',
    hfCut: 'frequência', hfSlope: 'inclinação', lfRiseS: 'de (Hz)', lfRiseE: 'até (Hz)', hfFall: 'queda (dB/oit)', hfFallS: 'a partir de (Hz)', fLo: 'de (Hz)', fHi: 'até (Hz)', safeLo: 'mínima', safeHi: 'máxima' };
  let a11yN = 0;
  const txt = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const emLinha = el => el.parentElement && el.parentElement.matches('.row') ? el.parentElement : null;
  function groupLabel(el) {
    let p = (emLinha(el) || el).previousElementSibling;
    while (p && p.matches('.hint, br, small')) p = p.previousElementSibling;
    return p && p.tagName === 'LABEL' && !p.querySelector('input, select, textarea') ? p : null;
  }
  // símbolos de estado em texto (✓ ⚠ ✖ ⏱ ℹ) viram ícones desenhados: no Windows alguns saem como emoji colorido
  const GLIFOS = { '✓': ['check', 'ok', 'OK'], '✔': ['check', 'ok', 'OK'], '⚠': ['alert', 'warn', 'Atenção'], '✖': ['error', 'err', 'Erro'], '⏱': ['clock', 'warn', 'Tempo'], 'ℹ': ['info', 'info', 'Informação'] };
  const GLIFO_RE = /[✓✔⚠✖⏱ℹ]️?/;
  function glyphPass() {
    for (const root of [$('passos'), document.querySelector('footer'), $('toast'), $('vuLvlBox')]) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => GLIFO_RE.test(n.nodeValue) && !n.parentElement.closest('option, select, textarea, button, script, style') ? 1 : 2 });
      const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
      for (const n of nodes) {
        const frag = document.createDocumentFragment();
        n.nodeValue.split(/([✓✔⚠✖⏱ℹ]️?)/).forEach(part => {
          const g = GLIFOS[part.replace('️', '')];
          if (!g) { if (part) frag.append(part); return; }
          const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          sv.setAttribute('class', `gl gl-${g[1]}`); sv.setAttribute('role', 'img'); sv.setAttribute('aria-label', g[2]);
          sv.innerHTML = `<use href="#i-${g[0]}"/>`; frag.append(sv);
        });
        n.replaceWith(frag);
      }
    }
  }
  function a11yPass() {
    glyphPass();
    document.querySelectorAll('input, select, textarea').forEach(el => {
      if (el.type === 'hidden' || el.type === 'file' || el.hidden || el.getAttribute('aria-label') || (el.labels && el.labels.length)) return;
      const td = el.closest('td');
      if (td) { // tabela de filtros: nome da coluna + número da linha
        const th = td.closest('table').querySelector(`thead th:nth-child(${td.cellIndex + 1}), tr:first-child th:nth-child(${td.cellIndex + 1})`);
        el.setAttribute('aria-label', `${txt(th) || 'Valor'}, filtro ${td.parentElement.rowIndex}`); return;
      }
      const lab = groupLabel(el), linha = emLinha(el), irmaos = linha ? [...linha.querySelectorAll(':scope > input, :scope > select')] : [el];
      if (lab && !linha && !lab.htmlFor) { if (!el.id) el.id = 'campo-' + (++a11yN); lab.htmlFor = el.id; return; }
      if (lab) { const parte = PARTES[el.id] || PARTES[el.dataset.f] || (irmaos.length > 1 ? `${irmaos.indexOf(el) + 1} de ${irmaos.length}` : ''); el.setAttribute('aria-label', txt(lab) + (parte ? ' — ' + parte : '')); return; }
      const titulo = linha && [...linha.children].find(c => c.matches('b, strong, span') && txt(c));
      if (el.dataset.f === 'name') { el.setAttribute('aria-label', `Nome da ${txt(titulo) || 'via'}`); return; }
      if (titulo) { el.setAttribute('aria-label', txt(titulo)); return; }
      if (el.title) el.setAttribute('aria-label', el.title);
      else if (el.placeholder) el.setAttribute('aria-label', el.placeholder);
    });
    // botões de escolha: anunciam qual está ligado
    document.querySelectorAll('#modeTabs button, #lowerTabs button, #xoLow button, #sigTabs button, .seg button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('on')));
    // botões só com símbolo (✕, ↑…) ganham nome; na tabela, com o número do filtro
    const SIMB = { '✕': 'Remover', '×': 'Remover', '↑': 'Subir', '↓': 'Descer', '+': 'Adicionar' };
    document.querySelectorAll('button').forEach(b => {
      const t = txt(b); if (b.getAttribute('aria-label') || /[\p{L}\d]/u.test(t)) return;
      const tr = b.closest('tr'); b.setAttribute('aria-label', (b.title || SIMB[t] || 'Botão') + (tr && tr.rowIndex ? ` filtro ${tr.rowIndex}` : ''));
    });
    // emojis dos botões não são lidos; o nome vem do texto
    document.querySelectorAll('#projBtns button').forEach(b => { if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', txt(b).replace(/^\W+\s*/u, '')); });
    // descrição dos gráficos
    const curvas = [...document.querySelectorAll('#legend label')].filter(l => { const c = l.querySelector('input'); return !c || c.checked; }).map(txt).filter(Boolean);
    const xo = document.body.classList.contains('xo');
    $('top').setAttribute('aria-label', xo ? 'Gráfico de magnitude das vias e da soma' : `Gráfico de magnitude, 20 Hz a 20 kHz${curvas.length ? ': ' + curvas.join(', ') : ''}`);
    const vis = document.querySelector('#lowerTabs button.on');
    for (const id of ['third', 'top', 'bottom']) { // com cursor, o gráfico é um controle deslizante de frequência; sem cursor, uma imagem
      const c = $(id), on = cursorOn(id); c.setAttribute('role', on ? 'slider' : 'img');
      if (on) { c.tabIndex = 0; c.setAttribute('aria-valuemin', 20); c.setAttribute('aria-valuemax', 20000); if (!c.hasAttribute('aria-valuenow')) { c.setAttribute('aria-valuenow', 1000); c.setAttribute('aria-valuetext', '1000 Hz'); } }
      else ['tabindex', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].forEach(a => c.removeAttribute(a));
    }
    $('bottom').setAttribute('aria-label', xo ? ($('xoLow').dataset.v === 'ir' ? 'Gráfico do impulso das vias' : 'Gráfico de fase das vias') : `Gráfico de baixo: ${txt(vis) || 'fase'}`);
    $('third').setAttribute('aria-label', `Gráfico extra: ${txt($('thirdSel').selectedOptions[0] || vis)}`);
  }
  let a11yAgendado = false;
  const a11yAgenda = () => { if (!a11yAgendado) { a11yAgendado = true; requestAnimationFrame(() => { a11yAgendado = false; a11yPass(); }); } };
  new MutationObserver(a11yAgenda).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'checked'] });
  document.addEventListener('change', a11yAgenda);
  a11yAgenda();
  // ---------------- Inicialização ----------------
  load(); setSig(val('sig') === 'live' ? 'live' : 'sweep'); applyProc(); levelUi(); rgUi();
  buildLegend(); renderList(); renderTable(); calInfoTxt(); houseInfoTxt(); envInfo(); micInfoTxt(); syncTabs(); syncLiveUi(); showProjectName(); splRefUi();
  buildSteps(st.mode === 'xover' ? 'xover' : 'room');
  fillChannels(2, 2); $('srSel').value = AP.srSel;
  if (navigator.mediaDevices) listDevices().catch(() => {});
  else { $('btnAudio').disabled = $('btnDetect').disabled = true; setStatus('Este navegador não dá acesso ao microfone aqui — abra via http://localhost'); }
  requestAnimationFrame(redraw); draft.h = setTimeout(syncDirty, 250);
})();
