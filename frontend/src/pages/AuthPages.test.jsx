import { describe, it, expect, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderApp, currentPath } from '../test/renderApp';
import { resetSupabase, sb } from '../test/setup';
import { buildFixtures, HH } from '../test/fixtures';

let app;
afterEach(() => { expect(app?.errors ?? []).toEqual([]); app?.restoreConsole(); app = null; });

const campo = (re) => screen.getByLabelText(re);

describe('Login', () => {
  it('entra com e-mail e senha e vai para o início', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    app = await renderApp('/login');
    await app.user.type(campo(/^E-mail/), 'arthur@teste.com');
    await app.user.type(campo(/^Senha/), '123456');
    await app.user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(currentPath()).toBe('/'));
    expect(await screen.findByText(/Olá, Arthur/)).toBeInTheDocument();
  });

  it('senha errada mostra o erro e continua no login', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    app = await renderApp('/login');
    await app.user.type(campo(/^E-mail/), 'arthur@teste.com');
    await app.user.type(campo(/^Senha/), 'senha-errada');
    await app.user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText(/Invalid login credentials/)).toBeInTheDocument();
    expect(currentPath()).toBe('/login');
  });
});

describe('Cadastro', () => {
  it('cria residência nova e o usuário vira administrador', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    app = await renderApp('/cadastro');
    await app.user.clear(campo(/^Nome da residência/));
    await app.user.type(campo(/^Nome da residência/), 'Casa Nova');
    await app.user.type(campo(/^Seu nome completo/), 'Fulano de Tal');
    await app.user.type(campo(/^E-mail/), 'fulano@x.com');
    await app.user.type(campo(/^Senha/), '123456');
    await app.user.click(screen.getByRole('button', { name: /Criar residência e entrar/ }));
    await waitFor(() => expect(sb().db.households.some(h => h.nome === 'Casa Nova')).toBe(true));
    const perfil = sb().db.profiles.find(p => p.nome === 'Fulano de Tal');
    expect(perfil).toMatchObject({ permissao: 'Administrador', status: 'aprovado' });
  });

  it('link de convite mostra o nome da residência e entra como pendente', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    app = await renderApp(`/cadastro?convite=${HH}`);
    expect(await screen.findByText(/Casa Teste/)).toBeInTheDocument();
    expect(sb().callsFor('rpc', 'nome_residencia_convite')[0].payload).toEqual({ p_household: HH });
    await app.user.type(campo(/^Seu nome completo/), 'Convidado');
    await app.user.type(campo(/^E-mail/), 'conv@x.com');
    await app.user.type(campo(/^Senha/), '123456');
    await app.user.click(screen.getAllByRole('button').find(b => b.type === 'submit'));
    await waitFor(() => expect(sb().db.profiles.find(p => p.nome === 'Convidado')).toMatchObject({ household_id: HH, status: 'pendente' }));
    expect(sb().callsFor('households', 'insert')).toHaveLength(0);
  });
});

describe('Recuperar e redefinir senha', () => {
  it('envia o link de recuperação para o e-mail', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    app = await renderApp('/recuperar');
    await app.user.type(campo(/^E-mail/), 'arthur@teste.com');
    await app.user.click(screen.getByRole('button', { name: /Enviar link/ }));
    await waitFor(() => expect(sb().callsFor('auth', 'resetPassword')).toHaveLength(1));
    expect(sb().callsFor('auth', 'resetPassword')[0].payload.email).toBe('arthur@teste.com');
  });

  it('nova senha curta é recusada antes de ir ao servidor', async () => {
    app = await renderApp('/redefinir-senha');
    await app.user.type(campo(/^Nova senha/), '123');
    await app.user.type(campo(/^Confirmar nova senha/), '123');
    await app.user.click(screen.getByRole('button', { name: /Salvar nova senha/ }));
    expect(await screen.findByText(/pelo menos 6 caracteres/)).toBeInTheDocument();
    expect(sb().callsFor('auth', 'updateUser')).toHaveLength(0);
  });

  it('senhas diferentes são recusadas', async () => {
    app = await renderApp('/redefinir-senha');
    await app.user.type(campo(/^Nova senha/), '1234567');
    await app.user.type(campo(/^Confirmar nova senha/), '7654321');
    await app.user.click(screen.getByRole('button', { name: /Salvar nova senha/ }));
    await new Promise(r => setTimeout(r, 50));
    expect(sb().callsFor('auth', 'updateUser')).toHaveLength(0);
  });

  it('senha válida é salva', async () => {
    app = await renderApp('/redefinir-senha');
    await app.user.type(campo(/^Nova senha/), '1234567');
    await app.user.type(campo(/^Confirmar nova senha/), '1234567');
    await app.user.click(screen.getByRole('button', { name: /Salvar nova senha/ }));
    await waitFor(() => expect(sb().callsFor('auth', 'updateUser')).toHaveLength(1));
  });
});
