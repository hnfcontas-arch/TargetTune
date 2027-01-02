const { test, expect } = require('@playwright/test');
const path = require('path');
const { Pagina, txt } = require('./pagina');
const { FALANTES, arquivo } = require('./falantes');
const exemplo = v => path.join(__dirname, '..', `exemplo-rew-${v}.txt`);
const curva = (page, hz) => page.evaluate(f => { const m = AEQ.activeMeas(), i = AEQ.G.findIndex(g => g >= f); return m.db[i]; }, hz);
let p;
test.beforeEach(({ page }) => { p = new Pagina(page); });
test.afterEach(() => { expect(p.erros, 'erros de JavaScript na página').toEqual([]); });

test.describe('Importar medição na sala', () => {
  test.beforeEach(async () => { await p.abrir('sala'); await p.passo('analisar'); });
  const importar = arqs => p.escolher(p.page.locator('#btnImport'), arqs);

  test('vários arquivos do REW de uma vez', async ({ page }) => {
    await importar(['grave', 'medio', 'agudo'].map(exemplo));
    await expect(p.status).toHaveText('3 curva(s) importada(s)');
    await expect(p.lista).toHaveCount(3);
    await expect(p.lista.locator('.nm')).toHaveText(['exemplo-rew-grave', 'exemplo-rew-medio', 'exemplo-rew-agudo']);
    expect(Math.abs(await curva(page, 5000) - 91)).toBeLessThan(1); // agudo (ativo): +6 dB sobre a referência de 85 dB
  });

  test('CSV com ponto e vírgula e vírgula decimal (Open Sound Meter)', async ({ page }) => {
    await importar(txt('osm.csv', arquivo(FALANTES.agudo, { formato: 'osm' })));
    await expect(p.lista).toHaveCount(1);
    expect(Math.abs(await curva(page, 5000) - 91)).toBeLessThan(1);
  });

  test('exportação do Smaart é reconhecida', async () => {
    const L = ['Caixa A\t\t\t', 'Frequency (Hz)\tMagnitude (dB)\tPhase (deg)\tCoherence'];
    for (let f = 20; f < 20000; f *= 2 ** (1 / 24)) L.push([f.toFixed(2), '-3.00', '0.0', '0.99'].join('\t'));
    await importar(txt('smaart.txt', L.join('\n')));
    await expect(p.lista.locator('.nm')).toHaveText(['Smaart · smaart']);
  });

  test('arquivo sem dados é recusado e os bons entram assim mesmo', async () => {
    await importar([txt('notas.txt', 'isto não é uma medição'), txt('ok.txt', arquivo(FALANTES.medio))]);
    await expect(p.aviso).toHaveText('Não encontrei colunas de frequência/dB em: notas.txt');
    await expect(p.lista.locator('.nm')).toHaveText(['ok']);
  });

  test('linha com -inf é ignorada e avisada', async () => {
    const L = arquivo(FALANTES.medio).split('\n'); L[5] = '11.000 -inf 0';
    await importar(txt('falha.txt', L.join('\n')));
    await expect(p.aviso).toContainText('1 linha(s) com valor inválido');
    await expect(p.lista).toHaveCount(1);
  });

  test('a medição continua lá depois de recarregar a página', async ({ page }) => {
    await importar(exemplo('medio')); await expect(p.lista).toHaveCount(1);
    await page.reload(); await expect(p.lista.locator('.nm')).toHaveText(['exemplo-rew-medio']);
  });
});

test.describe('Importar a resposta de uma via', () => {
  test.beforeEach(() => p.abrir('vias'));

  test('as três vias entram com o tempo de chegada certo', async () => {
    await p.importarVia(0, exemplo('grave')); await p.importarVia(1, exemplo('medio')); await p.importarVia(2, exemplo('agudo'), { protecao: 'Medido sem filtro' });
    for (let i = 0; i < 3; i++) await expect(p.vias.nth(i)).toContainText('importada');
    const t = await p.chegadas(); [3.00, 2.85, 2.70].forEach((v, i) => expect(Math.abs(t[i] - v), `via ${i + 1}: ${t[i]} ms`).toBeLessThan(0.1));
    await expect(p.confirmo).not.toBeChecked();
  });

  test('cancelar a pergunta da proteção não importa nada', async () => {
    await p.importarVia(2, exemplo('agudo'), { protecao: 'Cancelar', entra: false });
    await expect(p.vias.nth(2)).toContainText('não medida');
  });

  test('arquivo sem fase é recusado', async () => {
    await p.importarVia(0, txt('sem-fase.txt', arquivo(FALANTES.grave).split('\n').map(l => l.split(' ').slice(0, 2).join(' ')).join('\n')), { entra: false });
    await expect(p.aviso).toContainText('Não deu para importar'); await expect(p.vias.nth(0)).toContainText('não medida');
  });

  test('fase ruidosa entra com aviso', async () => {
    let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647 - 0.5;
    await p.importarVia(1, txt('ruim.txt', arquivo(FALANTES.medio).split('\n').map((l, i) => { const c = l.split(' '); return i < 2 ? l : `${c[0]} ${c[1]} ${(+c[2] + r() * 300).toFixed(2)}`; }).join('\n')));
    await expect(p.page.locator('#xoMeasure')).toContainText('A fase salta mais de 120°');
  });
});
