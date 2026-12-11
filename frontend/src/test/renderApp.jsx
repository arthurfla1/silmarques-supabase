import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi, expect } from 'vitest';
import { ThemeProvider } from '../context/contexts';
import { AuthProvider } from '../context/AuthContext';
import AppRoutes from '../App';

let lastPath = null;
function LocationSpy() {
  const loc = useLocation();
  lastPath = loc.pathname;
  return null;
}
export const currentPath = () => lastPath;

/**
 * Renderiza o app inteiro (tema + login + rotas) numa URL, como no navegador.
 * Falha o teste se alguma tela "explodir" (erro de renderização do React).
 */
export async function renderApp(path = '/') {
  const errors = [];
  const orig = console.error;
  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => {
    const msg = args.map(a => (a instanceof Error ? a.stack : String(a))).join(' ');
    // Avisos do React que não são quebra de tela ficam de fora.
    if (/Warning:|act\(|not wrapped in act|ReactDOMTestUtils|React Router Future Flag/.test(msg)) return;
    errors.push(msg);
  });
  const user = userEvent.setup();
  const utils = render(
    <ThemeProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <LocationSpy />
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>
  );
  // espera sair de qualquer "Carregando..."
  await waitFor(() => expect(screen.queryByText(/Carregando/i)).not.toBeInTheDocument(), { timeout: 5000 });
  return {
    ...utils,
    user,
    errors,
    restoreConsole: () => { spy.mockRestore(); console.error = orig; },
  };
}
