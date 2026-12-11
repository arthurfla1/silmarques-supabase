import { describe, it, expect, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderApp, currentPath } from './test/renderApp';
import { resetSupabase, sb } from './test/setup';
import { buildFixtures } from './test/fixtures';

let app;
afterEach(() => {
  // Nenhuma tela pode ter "explodido" durante o teste.
  expect(app?.errors ?? []).toEqual([]);
  app?.restoreConsole();
  app = null;
});

const nav = () => within(document.querySelector('.sm-sidebar') || document.body);

describe('rotas e acesso', () => {
  it('sem login, qualquer página manda para /login', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    app = await renderApp('/contas');
    expect(currentPath()).toBe('/login');
    expect(screen.getByText('Bem-vindo de volta')).toBeInTheDocument();
  });

  it('membro pendente vai para a tela de aguardando aprovação', async () => {
    resetSupabase(buildFixtures({ status: 'pendente' }));
    app = await renderApp('/');
    await waitFor(() => expect(currentPath()).toBe('/aguardando-aprovacao'));
    expect(screen.getByText('Conta em análise')).toBeInTheDocument();
  });

  it('rota desconhecida volta para o início', async () => {
    app = await renderApp('/pagina-que-nao-existe');
    await waitFor(() => expect(currentPath()).toBe('/'));
    expect(screen.getByText(/Olá, Arthur/)).toBeInTheDocument();
  });

  it.each([
    '/', '/contas', '/compras', '/estoque', '/limpeza', '/veiculos',
    '/documentos', '/patrimonio', '/familia', '/relatorios',
    '/login', '/cadastro', '/recuperar', '/redefinir-senha', '/aguardando-aprovacao',
  ])('a página %s abre sem erro', async (rota) => {
    app = await renderApp(rota);
    expect(document.body.textContent.length).toBeGreaterThan(50);
  });

  it('Administrador vê todos os módulos no menu', async () => {
    app = await renderApp('/');
    ['Início', 'Contas', 'Compras', 'Estoque', 'Limpeza', 'Veículos', 'Documentos', 'Patrimônio', 'Família', 'Relatórios']
      .forEach(m => expect(nav().getAllByRole('link', { name: m }).length).toBeGreaterThan(0));
  });

  it('acesso personalizado (modulos) mostra só os módulos liberados + Início', async () => {
    resetSupabase(buildFixtures({ permissao: 'Colaborador', modulos: 'limpeza,compras' }));
    app = await renderApp('/');
    const links = [...document.querySelectorAll('aside nav a')].map(a => a.textContent);
    expect(links).toEqual(['Início', 'Compras', 'Limpeza']);
  });

  it('Colaborador sem acesso personalizado não vê Contas nem Família', async () => {
    resetSupabase(buildFixtures({ permissao: 'Colaborador' }));
    app = await renderApp('/');
    const links = [...document.querySelectorAll('aside nav a')].map(a => a.textContent);
    expect(links).not.toContain('Contas');
    expect(links).not.toContain('Família');
    expect(links).toContain('Início');
  });
});

describe('bloqueio de URL digitada direto', () => {
  it('Colaborador que digita /contas na barra é mandado de volta ao início', async () => {
    resetSupabase(buildFixtures({ permissao: 'Colaborador' }));
    app = await renderApp('/contas');
    await waitFor(() => expect(currentPath()).toBe('/'));
  });

  it('Colaborador com acesso personalizado a Contas consegue abrir /contas', async () => {
    resetSupabase(buildFixtures({ permissao: 'Colaborador', modulos: 'contas' }));
    app = await renderApp('/contas');
    await new Promise(r => setTimeout(r, 50));
    expect(currentPath()).toBe('/contas');
  });

  it('Morador restrito a Limpeza não abre /contas digitando a URL', async () => {
    resetSupabase(buildFixtures({ permissao: 'Morador', modulos: 'limpeza' }));
    app = await renderApp('/contas');
    await new Promise(r => setTimeout(r, 50));
    expect(currentPath()).toBe('/');
  });
});

describe('acesso personalizado com espaços na lista', () => {
  it('modulos "limpeza, compras" (com espaço) também libera Compras', async () => {
    resetSupabase(buildFixtures({ permissao: 'Colaborador', modulos: 'limpeza, compras' }));
    app = await renderApp('/compras');
    await new Promise(r => setTimeout(r, 50));
    expect(currentPath()).toBe('/compras');
  });
});

describe('layout (menu lateral)', () => {
  it('mostra nome, permissão e residência do usuário', async () => {
    app = await renderApp('/');
    const aside = document.querySelector('aside');
    expect(aside.textContent).toContain('Arthur Teste');
    expect(aside.textContent).toContain('Administrador');
    expect(aside.textContent).toContain('Casa Teste');
  });

  it('alterna modo escuro e lembra a escolha', async () => {
    app = await renderApp('/');
    await app.user.click(within(document.querySelector('aside')).getByRole('button', { name: /Modo escuro/ }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('sm_theme')).toBe('dark');
  });

  it('Sair desloga e volta para o login', async () => {
    app = await renderApp('/');
    await app.user.click(within(document.querySelector('aside')).getByRole('button', { name: /Sair/ }));
    await waitFor(() => expect(currentPath()).toBe('/login'));
    expect(sb().calls.some(c => c.op === 'signOut')).toBe(true);
  });
});
