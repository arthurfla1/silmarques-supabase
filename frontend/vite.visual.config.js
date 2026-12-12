// Vite para os testes visuais: igual ao do app, mas o Supabase é o falso (sem internet, sem banco real).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const falso = fileURLToPath(new URL('./visual/supabaseVisual.js', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: [{ find: /^(\.\.?\/)+lib\/supabase(\.js)?$/, replacement: falso }] },
  // O app é servido em /visual/app.html; as rotas do React Router usam o hash do teste.
});
