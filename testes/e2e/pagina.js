// O que uma pessoa faz e lê na tela do TargetTune
const { expect } = require('@playwright/test');
const numero = s => parseFloat(s.replace('−', '-').replace(',', '.'));
const hz = s => { const m = s.match(/([\d,]+)\s*(kHz|Hz)/); return numero(m[1]) * (m[2] === 'kHz' ? 1000 : 1); };
const txt = (nome, conteudo) => ({ name: nome, mimeType: 'text/plain', buffer: Buffer.from(conteudo) });

class Pagina {
  constructor(page) {
    this.page = page; this.erros = []; this.dialogos = [];
    page.on('pageerror', e => this.erros.push(e.message));
    page.on('console', m => { if (m.type() === 'error') this.erros.push(m.text()); });
    page.on('dialog', async d => { this.dialogos.push({ tipo: d.type(), texto: d.message() }); await d.accept(); });
    this.lista = page.locator('#mList .item'); this.status = page.locator('#status'); this.aviso = page.locator('#toastMsg');
    this.vias = page.locator('#xoMeasure .wayrow'); this.confirmo = page.locator('#xoImpOk'); this.pergunta = page.locator('#ask');
    this.linhas = page.locator('#xoFooter tbody tr');
  }
  async abrir(modo) {
    await this.page.goto('/'); await expect(this.page.locator('#modeTabs')).toBeVisible();
    if (modo === 'vias') await this.page.getByRole('button', { name: 'Vias / Crossover' }).click();
  }
  async passo(id) { // abre o passo do painel se ele estiver fechado
    const d = this.page.locator(`details.step[data-step="${id}"]`);
    if (!await d.evaluate(e => e.open)) await d.locator('summary').first().click();
  }
  async escolher(botao, arquivos) { const [fc] = await Promise.all([this.page.waitForEvent('filechooser'), botao.click()]); await fc.setFiles(arquivos); }
  async importarVia(i, arq, { protecao, entra = true } = {}) {
    await this.passo('vias');
    await this.escolher(this.vias.nth(i).locator('[data-imp]'), arq);
    if (protecao) await this.pergunta.getByRole('button', { name: protecao, exact: true }).click();
    if (entra) await expect(this.vias.nth(i)).toContainText('importada'); // a leitura do arquivo é assíncrona
  }
  campoVia(i, tipo) { return this.page.locator(`#xoMeasure [data-${tipo}]`).nth(i); } // dc = compensação (ms), lo = nível (dB)
  async preencherVia(i, tipo, v) { await this.passo('vias'); await this.campoVia(i, tipo).fill(String(v)); await this.campoVia(i, tipo).press('Tab'); await expect(this.campoVia(i, tipo)).toHaveValue(String(v)); }
  async chegadas() { await this.passo('vias'); const t = await this.page.locator('#xoMeasure .fd', { hasText: 'referência de tempo e escala' }).innerText(); return [...t.matchAll(/chegada resultante (−?[\d,]+) ms/g)].map(m => numero(m[1])); }
  async calcular() { await this.passo('calc'); await this.page.locator('#xoCalcBtn').click(); }
  async calcularTudo() { // confirma a referência, calcula, responde que o grave é woofer e devolve o que a tabela mostra
    await this.passo('vias'); await this.confirmo.check(); await this.calcular();
    await this.pergunta.getByRole('button', { name: 'É woofer comum' }).click();
    await expect(this.status).toContainText('Crossover calculado', { timeout: 40000 });
    return this.ajustes();
  }
  async ajustes() {
    const out = [];
    for (const tr of await this.linhas.all()) {
      const c = await tr.locator('td').allInnerTexts(), f = s => /Hz/.test(s) ? { fc: hz(s), tipo: s.match(/(LR|BW)\d+/)[0] } : null;
      const eq = (await tr.locator('.xr-chips span').allInnerTexts()).map(s => ({ fc: hz(s), ganho: numero(s.match(/([+−]?[\d,]+) dB/)[1]), q: numero(s.match(/Q ([\d,]+)/)[1]) }));
      out.push({ nome: c[1].trim(), hp: f(c[2]), lp: f(c[3]), ganho: numero(c[4]), delay: numero(c[5]), inv: /invertida/.test(c[6]), eq });
    }
    return out;
  }
}
module.exports = { Pagina, txt };
