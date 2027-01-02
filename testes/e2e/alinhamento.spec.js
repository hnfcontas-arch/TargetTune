const { test, expect } = require('@playwright/test');
const { Pagina, txt } = require('./pagina');
const { FALANTES, protecaoBW12, arquivo, desvioDaSoma } = require('./falantes');
const { grave, medio, agudo } = FALANTES;
let p;
test.beforeEach(async ({ page }) => { p = new Pagina(page); await p.abrir('vias'); });
test.afterEach(() => { expect(p.erros, 'erros de JavaScript na página').toEqual([]); });

async function importar(falantes, protecao = 'Medido sem filtro') {
  const nomes = ['grave', 'medio', 'agudo'];
  for (let i = 0; i < 3; i++) await p.importarVia(i, txt(nomes[i] + '.txt', arquivo(falantes[i])), i === 2 ? { protecao } : {});
}
const mostrar = (t, a, d) => test.info().annotations.push({ type: t, description: a.map(w => `${w.nome}: HP ${w.hp ? Math.round(w.hp.fc) + w.hp.tipo : '-'} LP ${w.lp ? Math.round(w.lp.fc) + w.lp.tipo : '-'} ${w.ganho} dB ${w.delay} ms${w.inv ? ' INV' : ''}`).join(' | ') + (d ? ` | desvio ${d.rms.toFixed(2)} RMS, ${d.max.toFixed(2)} máx` : '') });
const relativo = a => a[2].delay - a[0].delay;
function conferir(falantes, a) { const d = desvioDaSoma(falantes, a); mostrar('resultado', a, d); expect(d.rms, 'desvio RMS da soma').toBeLessThan(0.6); expect(d.max, 'maior desvio da soma').toBeLessThan(1.5); return d; }

test('sem todas as vias, não calcula e diz qual falta', async () => {
  await p.importarVia(0, txt('grave.txt', arquivo(grave))); await p.calcular();
  await expect(p.aviso).toContainText('sem medição com fase'); await expect(p.linhas).toHaveCount(0);
});

test('sem confirmar a referência de tempo, recusa o cálculo', async () => {
  await importar([grave, medio, agudo]); await p.calcular();
  await p.pergunta.getByRole('button', { name: 'É woofer comum' }).click();
  await expect.poll(() => p.dialogos.length).toBe(1);
  expect(p.dialogos[0]).toMatchObject({ tipo: 'alert', texto: expect.stringContaining('mesma referência de tempo') });
  await expect(p.linhas).toHaveCount(0);
});

test('o passo 2 só se fecha depois de confirmar os arquivos importados', async () => {
  const passo = id => p.page.locator(`details.step[data-step="${id}"]`);
  await importar([grave, medio, agudo]);
  await expect(passo('vias').locator('.stepsum')).toHaveText('falta confirmar os arquivos importados');
  await expect(p.confirmo).toBeVisible(); await expect(passo('calc')).not.toHaveAttribute('open');
  // ao voltar, o app abre no modo Sala e, no modo Vias, no passo 1 (áudio desligado); o 2 continua pendente
  await p.abrir('vias'); await expect(passo('vias').locator('.stepsum')).toHaveText('falta confirmar os arquivos importados'); await p.passo('vias');
  await p.confirmo.click();
  await expect(passo('calc')).toHaveAttribute('open'); await expect(passo('vias').locator('.stepsum')).toHaveText('3 de 3 vias medidas');
  await p.page.locator('#xoCalcBtn').click(); await expect(p.pergunta).toBeVisible(); expect(p.dialogos).toEqual([]);
});

test('os valores da tela, programados nos falantes, deixam a soma plana', async () => {
  const f = [grave, medio, agudo]; await importar(f); const a = await p.calcularTudo();
  expect(a.map(w => w.nome)).toEqual(['Grave', 'Médio', 'Agudo']);
  expect(a.map(w => w.inv), 'nenhuma via invertida').toEqual([false, false, false]);
  expect(a[0].lp.fc).toBeCloseTo(a[1].hp.fc, 0); expect(a[1].lp.fc).toBeCloseTo(a[2].hp.fc, 0);
  expect(a[1].ganho - a[0].ganho).toBeLessThan(-1); expect(a[2].ganho - a[1].ganho).toBeLessThan(-1); // médio e agudo tocam mais alto: o app atenua
  conferir(f, a);
});

test('agudo 0,50 ms mais longe: o delay relativo cai 0,50 ms', async ({ page }) => {
  await importar([grave, medio, agudo]); const a = await p.calcularTudo();
  const longe = { ...agudo, ms: agudo.ms + 0.5 };
  await page.evaluate(() => localStorage.clear()); await p.abrir('vias'); // recomeça do zero
  const f = [grave, medio, longe]; await importar(f); const b = await p.calcularTudo();
  mostrar('perto', a); expect(relativo(b) - relativo(a)).toBeCloseTo(-0.5, 1); conferir(f, b);
});

test('agudo ligado com a polaridade trocada: o app manda inverter', async () => {
  const f = [grave, medio, { ...agudo, inv: true }]; await importar(f); const a = await p.calcularTudo();
  expect(a.map(w => w.inv)).toEqual([false, false, true]); conferir(f, a);
  const sem = desvioDaSoma(f, a, { semAlinhar: true }); expect(sem.max, 'sem aplicar delay e polaridade a soma tem de piorar').toBeGreaterThan(3);
});

test('compensação de delay informada à mão entra na conta', async () => {
  // o analisador descontou 1 ms do agudo: no arquivo ele parece chegar antes
  await importar([grave, medio, { ...agudo, ms: agudo.ms - 1 }]); await p.preencherVia(2, 'dc', 1);
  await expect.poll(async () => (await p.chegadas())[2]).toBeCloseTo(2.70, 1); // o painel se redesenha logo depois de gravar o valor
  conferir([grave, medio, agudo], await p.calcularTudo());
});

test('ajuste de nível informado à mão entra no ganho', async () => {
  // o arquivo do agudo saiu 5 dB abaixo da escala dos outros
  await importar([grave, medio, { ...agudo, ganho: agudo.ganho - 5 }]); await p.preencherVia(2, 'lo', 5);
  conferir([grave, medio, agudo], await p.calcularTudo());
});

test('agudo medido com a proteção ligada: o app desconta o filtro', async () => {
  // proteção em 3 kHz, perto do corte: se o app não descontasse, a fase e o nível sairiam errados
  await p.passo('equip'); const fc = p.page.locator('#xoSetup [data-w="2"] [data-f="prot.fc"]'); await fc.fill('3000'); await fc.press('Tab');
  await importar([grave, medio, { ...agudo, filtros: [...agudo.filtros, protecaoBW12(3000)] }], 'Medido com o filtro');
  conferir([grave, medio, agudo], await p.calcularTudo()); // no processador o crossover substitui a proteção
});

test('mudar o nível de um arquivo apaga o resultado antigo', async () => {
  await importar([grave, medio, agudo]); await p.calcularTudo();
  await p.passo('vias'); await p.preencherVia(2, 'lo', 3); await expect(p.linhas).toHaveCount(0);
});
