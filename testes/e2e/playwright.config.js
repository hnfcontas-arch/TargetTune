// Testes no navegador. Uso: cd testes/e2e && npm install && npm test
// Usa o Google Chrome já instalado. Porta própria: a 8765 pode estar ocupada pelo app instalado.
const { defineConfig, devices } = require('@playwright/test');
const path = require('path');
const porta = process.env.PORTA || 8799, baseURL = `http://127.0.0.1:${porta}`; // PORTA e SAIDA: para rodar dois grupos ao mesmo tempo
module.exports = defineConfig({
  testDir: __dirname,
  outputDir: `resultados/${process.env.SAIDA || 'todos'}`,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60000,
  reporter: [['list']],
  use: { ...devices['Desktop Chrome'], channel: 'chrome', baseURL, locale: 'pt-BR', viewport: { width: 1440, height: 900 }, actionTimeout: 5000, screenshot: 'only-on-failure' },
  webServer: { command: `python3 -m http.server ${porta} --bind 127.0.0.1`, cwd: path.join(__dirname, '..', '..'), url: baseURL, reuseExistingServer: false, stderr: 'ignore' },
});
