// O app inteiro (rotas, login, menu) com o Supabase falso, para os testes visuais de todas as telas.
// A tela é escolhida por ?rota=/contas e o tema por ?tema=escuro.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../src/context/AuthContext';
import { ThemeProvider } from '../src/context/contexts';
import AppRoutes from '../src/App';
import '../src/theme.css';

const q = new URLSearchParams(location.search);
try { localStorage.setItem('sm_theme', q.get('tema') === 'escuro' ? 'dark' : 'light'); } catch { /* sem storage */ }
if (q.get('tema') === 'escuro') document.documentElement.setAttribute('data-theme', 'dark');

ReactDOM.createRoot(document.getElementById('root')).render(
  <ThemeProvider>
    <AuthProvider>
      <MemoryRouter initialEntries={[q.get('rota') || '/']}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  </ThemeProvider>,
);
