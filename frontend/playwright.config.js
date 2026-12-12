// Testes visuais (npm run test:visual): abrem a tela num Chrome de verdade em
// tamanho de computador, tablet e celular, nos temas claro e escuro, e medem a diagramação.
import { defineConfig } from '@playwright/test';

const telas = { computador: { width: 1280, height: 900 }, tablet: { width: 820, height: 1100 }, celular: { width: 390, height: 844 } };

export default defineConfig({
  testDir: './visual',
  testMatch: '*.visual.js',
  outputDir: './visual/resultado',
  reporter: [['list']],
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:5199',
    // Usa o Chrome instalado no computador (não precisa baixar navegador).
    channel: process.env.PW_CHANNEL ?? 'chrome',
  },
  projects: Object.entries(telas).map(([name, viewport]) => ({ name, use: { viewport } })),
  webServer: {
    command: 'npx vite --config vite.visual.config.js --port 5199 --strictPort',
    url: 'http://localhost:5199/visual/historico.html',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
