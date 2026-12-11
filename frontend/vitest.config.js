import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Fuso de Sergipe/Fortaleza, para as datas dos testes baterem com o uso real.
process.env.TZ = 'America/Fortaleza';

// Configuração dos testes automatizados (separada do vite.config.js de produção).
// Rodar: npm test   |   Conferência completa (testes + build): npm run check
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
    testTimeout: 15000,
    env: {
      VITE_SUPABASE_URL: 'https://teste.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_publishable_TESTE',
      VITE_GEMINI_API_KEY: '',
    },
  },
});
