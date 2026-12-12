import { describe, it, expect, vi } from 'vitest';
import { sb, resetSupabase } from '../test/setup';
import { buildFixtures, HH, USER_ID, dia } from '../test/fixtures';
import {
  authApi, contasApi, cartoesApi, estoqueApi, comprasApi, limpezaApi, veiculosApi,
  documentosApi, patrimonioApi, investimentosApi, dashboardApi,
} from './db';

describe('authApi', () => {
  it('getProfile devolve o perfil com o nome da residência', async () => {
    const p = await authApi.getProfile();
    expect(p.id).toBe(USER_ID);
    expect(p.household_id).toBe(HH);
    expect(p.household_nome).toBe('Casa Teste');
  });

  it('getProfile devolve null sem usuário logado', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    expect(await authApi.getProfile()).toBeNull();
  });

  it('getProfile usa "Minha Residência" quando a household não tem nome', async () => {
    const f = buildFixtures();
    delete f.tables.profiles[0].households;
    resetSupabase(f);
    expect((await authApi.getProfile()).household_nome).toBe('Minha Residência');
  });

  it('getMembers lista só quem é da mesma residência', async () => {
    sb().db.profiles.push({ id: 'estranho', household_id: 'outra-casa', nome: 'Vizinho' });
    const membros = await authApi.getMembers();
    expect(membros.map(m => m.id).sort()).toEqual(['user-1', 'user-2', 'user-3']);
  });

  it('login com senha errada lança erro com a mensagem do Supabase', async () => {
    await expect(authApi.login('a@b.com', 'senha-errada')).rejects.toThrow('Invalid login credentials');
  });

  it('login certo devolve o usuário', async () => {
    const u = await authApi.login('a@b.com', '123456');
    expect(u.email).toBe('a@b.com');
  });

  it('signup sem convite cria residência nova e entra como Administrador aprovado', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    const u = await authApi.signup({ householdNome: 'Casa Nova', nome: 'Fulano', email: 'f@x.com', password: '123456' });
    const casa = sb().db.households.find(h => h.nome === 'Casa Nova');
    expect(casa).toBeTruthy();
    const perfil = sb().db.profiles.find(p => p.id === u.id);
    expect(perfil).toMatchObject({ household_id: casa.id, permissao: 'Administrador', status: 'aprovado', nome: 'Fulano' });
  });

  it('signup com convite entra na residência existente como Morador pendente', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    const u = await authApi.signup({ nome: 'Convidado', email: 'c@x.com', password: '123456', inviteHouseholdId: HH });
    expect(sb().callsFor('households', 'insert')).toHaveLength(0);
    expect(sb().db.profiles.find(p => p.id === u.id)).toMatchObject({ household_id: HH, permissao: 'Morador', status: 'pendente' });
  });

  it('signup nunca grava permissão, status ou residência direto (só pelas funções seguras)', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    await authApi.signup({ householdNome: 'Casa Nova', nome: 'Fulano', email: 'f@x.com', password: '123456' });
    expect(sb().callsFor('rpc', 'criar_residencia')[0].payload).toEqual({ p_nome: 'Casa Nova' });
    sb().callsFor('profiles', 'update').forEach(c => {
      ['household_id', 'permissao', 'status', 'modulos'].forEach(campo => expect(c.payload).not.toHaveProperty(campo));
    });
  });

  it('signup com convite usa entrar_por_convite', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    await authApi.signup({ nome: 'C', email: 'c@x.com', password: '123456', inviteHouseholdId: HH });
    expect(sb().callsFor('rpc', 'entrar_por_convite')[0].payload).toEqual({ p_household: HH });
  });

  it('signup mostra o erro do banco se o convite for inválido', async () => {
    resetSupabase(buildFixtures({ logged: false }));
    await expect(authApi.signup({ nome: 'C', email: 'c@x.com', password: '1', inviteHouseholdId: 'nao-existe' })).rejects.toThrow('Convite inválido');
  });

  it('signup repassa erro do Supabase Auth', async () => {
    sb().failNext('auth', 'signUp', 'User already registered');
    await expect(authApi.signup({ nome: 'X', email: 'x@x.com', password: '1' })).rejects.toThrow('User already registered');
  });

  it('createMember coloca o novo membro na residência de quem criou', async () => {
    const m = await authApi.createMember({ nome: 'Diarista', email: 'd@x.com', password: '123456', permissao: 'Colaborador', modulos: 'limpeza' });
    expect(m).toMatchObject({ household_id: HH, permissao: 'Colaborador', modulos: 'limpeza', status: 'aprovado', nome: 'Diarista' });
    expect(sb().callsFor('rpc', 'vincular_membro')[0].payload).toMatchObject({ p_permissao: 'Colaborador', p_modulos: 'limpeza' });
  });

  it('createMember NÃO desloga o Administrador (cadastro em cliente separado)', async () => {
    await authApi.createMember({ nome: 'Diarista', email: 'd@x.com', password: '123456' });
    expect(sb().authUser.id).toBe(USER_ID);
    expect(sb().callsFor('auth', 'signUp')).toHaveLength(0);
    expect(sb().callsFor('auth', 'signUpSemSessao')).toHaveLength(1);
  });

  it('createMember por quem não é Administrador mostra o erro do banco', async () => {
    resetSupabase(buildFixtures({ permissao: 'Morador' }));
    await expect(authApi.createMember({ nome: 'X', email: 'x@x.com', password: '123456' })).rejects.toThrow('Só um Administrador');
  });

  it('updateMember / deleteMember alteram o perfil certo', async () => {
    const u = await authApi.updateMember('user-3', { status: 'aprovado' });
    expect(u.status).toBe('aprovado');
    await authApi.deleteMember('user-3');
    expect(sb().db.profiles.find(p => p.id === 'user-3')).toBeUndefined();
  });

  it('resetPasswordForEmail manda o link de volta para /redefinir-senha', async () => {
    await authApi.resetPasswordForEmail('a@b.com');
    const call = sb().callsFor('auth', 'resetPassword')[0];
    expect(call.payload.opts.redirectTo).toMatch(/\/redefinir-senha$/);
  });

  it('logout encerra a sessão', async () => {
    await authApi.logout();
    expect(sb().authUser).toBeNull();
  });
});

describe('CRUD genérico (makeTableApi)', () => {
  const apis = { contasApi, cartoesApi, estoqueApi, comprasApi, limpezaApi, documentosApi, patrimonioApi, investimentosApi };

  it.each(Object.keys(apis))('%s tem list/create/update/remove', (nome) => {
    const api = apis[nome];
    ['list', 'create', 'update', 'remove'].forEach(fn => expect(typeof api[fn]).toBe('function'));
  });

  it('list ordena pelo campo configurado (contas por vencimento, mais recente primeiro)', async () => {
    const contas = await contasApi.list();
    const venc = contas.map(c => c.vencimento);
    expect(venc).toEqual([...venc].sort().reverse());
    expect(sb().callsFor('contas', 'select')[0].order).toEqual({ col: 'vencimento', ascending: false });
  });

  it('list aplica filtros', async () => {
    const pagas = await contasApi.list({ status: 'paga' });
    expect(pagas.every(c => c.status === 'paga')).toBe(true);
    expect(pagas).toHaveLength(2);
  });

  it('create sempre grava o household_id do usuário logado', async () => {
    const c = await contasApi.create({ descricao: 'Água', categoria: '💧 Água', valor: 80, vencimento: dia(5) });
    expect(c.household_id).toBe(HH);
    expect(c.id).toBeTruthy();
  });

  it('create falha com mensagem clara se o usuário não tem residência', async () => {
    const f = buildFixtures();
    f.tables.profiles[0].household_id = null;
    resetSupabase(f);
    await expect(estoqueApi.create({ nome: 'X' })).rejects.toThrow('Usuário sem household');
  });

  it('update não deixa mudar id, household_id, created_at nem manutencoes', async () => {
    await contasApi.update('conta-1', { id: 'hack', household_id: 'outra', created_at: 'x', manutencoes: [], valor: 99 });
    const payload = sb().callsFor('contas', 'update')[0].payload;
    expect(payload).toEqual({ valor: 99 });
  });

  it('update de item Individual grava o dono (user_id) como o usuário logado', async () => {
    await contasApi.update('conta-1', { visibilidade: 'Individual' });
    expect(sb().callsFor('contas', 'update')[0].payload).toEqual({ visibilidade: 'Individual', user_id: USER_ID });
  });

  it('update de item Geral não mexe no dono', async () => {
    await contasApi.update('conta-1', { visibilidade: 'Geral', user_id: 'outro' });
    expect(sb().callsFor('contas', 'update')[0].payload).toEqual({ visibilidade: 'Geral' });
  });

  it('remove apaga só o item pedido', async () => {
    await contasApi.remove('conta-1');
    expect(sb().db.contas.map(c => c.id)).toEqual(['conta-2', 'conta-3', 'conta-4']);
  });

  it('erros do Supabase viram Error com a mensagem original', async () => {
    sb().failNext('contas', 'select', 'permission denied for table contas');
    await expect(contasApi.list()).rejects.toThrow('permission denied for table contas');
    sb().failNext('contas', 'insert', 'violates check constraint');
    await expect(contasApi.create({ descricao: 'x' })).rejects.toThrow('violates check constraint');
  });
});

describe('módulos com funções extras', () => {
  it('comprasApi.clearComprados apaga só os comprados da minha residência', async () => {
    sb().db.lista_compras.push({ id: 'lc-outra', household_id: 'outra', produto: 'X', comprado: true });
    await comprasApi.clearComprados();
    expect(sb().db.lista_compras.map(c => c.id).sort()).toEqual(['lc-1', 'lc-outra']);
  });

  it('limpezaApi.concluir marca concluída com tempo e data', async () => {
    const t = await limpezaApi.concluir('lim-1', 25);
    expect(t).toMatchObject({ status: 'concluida', tempo_gasto: 25 });
    expect(t.data_conclusao).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('limpezaApi.reabrir volta para pendente e limpa tempo/data', async () => {
    const t = await limpezaApi.reabrir('lim-2');
    expect(t).toMatchObject({ status: 'pendente', tempo_gasto: null, data_conclusao: null });
  });

  it('veiculosApi.list traz manutenções da mais nova para a mais antiga', async () => {
    const [v] = await veiculosApi.list();
    expect(v.manutencoes.map(m => m.id)).toEqual(['man-2', 'man-1']);
  });

  it('veiculosApi.list aguenta veículo sem manutenções', async () => {
    delete sb().db.veiculos[0].manutencoes;
    const [v] = await veiculosApi.list();
    expect(v.manutencoes).toEqual([]);
  });

  it('veiculosApi.create já devolve lista de manutenções vazia', async () => {
    const v = await veiculosApi.create({ marca: 'BYD', modelo: 'Dolphin', ano: 2024, placa: 'XYZ9A87' });
    expect(v).toMatchObject({ household_id: HH, manutencoes: [] });
  });

  it('veiculosApi.update ignora campos que não podem mudar', async () => {
    await veiculosApi.update('vei-1', { id: 'x', user_id: 'x', household_id: 'x', created_at: 'x', manutencoes: [], km: 46000 });
    expect(sb().callsFor('veiculos', 'update')[0].payload).toEqual({ km: 46000 });
  });

  it('manutenções: adicionar, editar e remover', async () => {
    const m = await veiculosApi.addManutencao('vei-1', { data: dia(0), categoria: 'Pneus', titulo: 'Troca de pneus', valor: 1200, km: 45100 });
    expect(m.veiculo_id).toBe('vei-1');
    const u = await veiculosApi.updateManutencao(m.id, { id: 'x', veiculo_id: 'x', created_at: 'x', valor: 1300 });
    expect(sb().callsFor('manutencoes', 'update')[0].payload).toEqual({ valor: 1300 });
    expect(u.valor).toBe(1300);
    await veiculosApi.removeManutencao(m.id);
    expect(sb().db.manutencoes).toHaveLength(0);
  });
});

describe('dashboardApi.resumo', () => {
  it('separa contas vencidas e próximas do vencimento', async () => {
    const r = await dashboardApi.resumo();
    expect(r.contas_vencidas.map(c => c.id)).toEqual(['conta-1']);
    expect(r.contas_vencidas[0].dias).toBe(-2);
    expect(r.contas_proximas.map(c => c.id)).toEqual(['conta-2']);
  });

  it('estoque: em falta, vencendo em até 5 dias e vencidos', async () => {
    const r = await dashboardApi.resumo();
    expect(r.itens_falta.map(i => i.nome)).toEqual(['Arroz']);
    expect(r.itens_vencendo.map(i => i.nome)).toEqual(['Leite']);
    expect(r.itens_vencidos.map(i => i.nome)).toEqual(['Iogurte']);
  });

  it('limpeza: pendentes, urgentes e concluídas hoje', async () => {
    const r = await dashboardApi.resumo();
    expect(r.tarefas_pendentes).toHaveLength(1);
    expect(r.tarefas_urgentes.map(t => t.nome)).toEqual(['Limpar banheiro']);
    expect(r.tarefas_concluidas_hoje).toBe(1);
  });

  it('veículos: avisa troca de óleo perto e seguro vencendo em 30 dias', async () => {
    const r = await dashboardApi.resumo();
    expect(r.manutencoes_proximas).toEqual([
      { veiculo: 'Fiat Argo', tipo: 'Troca de óleo', detalhe: '500 km restantes' },
      { veiculo: 'Fiat Argo', tipo: 'Seguro', detalhe: 'vence em 20 dias' },
    ]);
  });

  it('veículos: km já passou da troca mostra 0 km, e seguro vencido aparece como vencido', async () => {
    Object.assign(sb().db.veiculos[0], { km: 46000, seguro_vencimento: dia(-1) });
    const r = await dashboardApi.resumo();
    expect(r.manutencoes_proximas[0].detalhe).toBe('0 km restantes');
    expect(r.manutencoes_proximas[1].detalhe).toBe('vencido');
  });

  it('garantias e documentos vencendo em até 30 dias', async () => {
    const r = await dashboardApi.resumo();
    expect(r.garantias_proximas.map(b => b.nome)).toEqual(['Geladeira Frost Free']);
    expect(r.documentos_vencendo.map(d => d.nome)).toEqual(['IPTU 2026']);
  });

  it('lista de compras pendente traz só os não comprados', async () => {
    const r = await dashboardApi.resumo();
    expect(r.lista_compras_pendentes.map(c => c.produto)).toEqual(['Banana']);
  });

  it('saúde da casa: 100% quando está tudo em dia', async () => {
    resetSupabase({ user: buildFixtures().user, tables: { profiles: buildFixtures().tables.profiles } });
    const r = await dashboardApi.resumo();
    expect(r.health_pct).toBe(100);
    expect(r.financeiro).toEqual({ gastos_mes: 0, gastos_pagos: 0, gastos_pendentes: 0 });
  });

  it('saúde da casa cai com problemas (fixtures têm problemas em todas as 6 áreas)', async () => {
    const r = await dashboardApi.resumo();
    expect(r.health_pct).toBe(0);
  });

  it('não quebra se uma tabela vier com erro (trata como vazia)', async () => {
    sb().failNext('estoque', 'select', 'falhou');
    const r = await dashboardApi.resumo();
    expect(r.itens_falta).toEqual([]);
  });

  it('gastos do mês contam conta que vence no dia 1º do mês atual', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T15:00:00Z'));
    resetSupabase({
      user: buildFixtures().user,
      tables: { profiles: buildFixtures().tables.profiles, contas: [{ id: 'c', household_id: HH, descricao: 'Aluguel', valor: 1000, vencimento: '2026-12-01', status: 'pendente' }] },
    });
    const r = await dashboardApi.resumo();
    expect(r.financeiro.gastos_mes).toBe(1000);
  });
});

describe('dashboardApi.resumo — financeiro', () => {
  it('gastos do mês, pagos e pendentes contam só despesas (salário e fatura ficam de fora)', async () => {
    sb().db.contas.push({ id: 'fat', household_id: HH, descricao: 'Pagamento fatura', valor: 999, vencimento: dia(0), status: 'paga', tipo_transacao: 'transferencia' });
    const r = await dashboardApi.resumo();
    expect(r.financeiro.gastos_pagos).toBe(800);
    expect(r.financeiro.gastos_pendentes).toBe(250.5 + 120);
  });
});

describe('dashboardApi.relatorios', () => {
  it('soma totais de contas, veículos, patrimônio e estoque', async () => {
    const r = await dashboardApi.relatorios();
    expect(r.totais).toEqual({
      contas: 250.5 + 120 + 800, // só despesas: o salário (receita) não é gasto
      veiculos: 280 + 900,
      patrimonio: 4000,
      estoque: 1 * 6 + 6 * 5 + 3 * 3,
    });
  });

  it('conta pagas/pendentes e tarefas', async () => {
    const r = await dashboardApi.relatorios();
    // "contas" = despesas: o salário recebido não conta como conta paga
    expect(r).toMatchObject({ contas_pagas: 1, contas_pendentes: 2, tarefas_concluidas: 1, tarefas_pendentes: 1 });
  });

  it('agrupa gastos por categoria do maior para o menor', async () => {
    const r = await dashboardApi.relatorios();
    expect(r.gastos_por_categoria_contas.map(c => c.name)).toEqual(['🛒 Supermercado', '⚡ Energia', '🌐 Internet']);
  });

  it('cofrinho, transferência entre contas e receita não entram nos gastos', async () => {
    const base = { household_id: HH, status: 'paga', visibilidade: 'Geral', vencimento: '2026-12-01' };
    sb().db.contas.push(
      { ...base, id: 'r1', descricao: 'Cofrinho', categoria: '🐷 Guardado no Cofrinho', valor: 1000, tipo_transacao: 'transferencia' },
      { ...base, id: 'r2', descricao: 'Pix p/ minha conta', categoria: '🔄 Transferência', valor: 128791.91, tipo_transacao: 'transferencia' },
      { ...base, id: 'r3', descricao: 'Rendimento', categoria: '📈 Rendimentos / Investimentos', valor: 1, tipo_transacao: 'receita' },
    );
    const r = await dashboardApi.relatorios();
    expect(r.totais.contas).toBe(1170.5);
    expect(r.gastos_por_categoria_contas.map(c => c.name)).not.toContain('🔄 Transferência');
    expect(r.gastos_por_categoria_contas.map(c => c.name)).not.toContain('🐷 Guardado no Cofrinho');
  });

  it('com muitas categorias, mostra as 7 maiores e junta o resto em "Outras categorias"', async () => {
    const cats = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    cats.forEach((c, i) => sb().db.contas.push({ id: `m${i}`, household_id: HH, descricao: c, categoria: c, valor: 1000 - i * 10, status: 'paga', visibilidade: 'Geral', tipo_transacao: 'despesa', vencimento: '2026-12-01' }));
    const r = await dashboardApi.relatorios();
    expect(r.gastos_por_categoria_contas).toHaveLength(8);
    expect(r.gastos_por_categoria_contas.at(-1)).toEqual({ name: 'Outras categorias', valor: 930 + 920 + 910 + 800 + 250.5 + 120 });
  });

  it('gráficos por patrimônio, veículo e ambiente', async () => {
    const r = await dashboardApi.relatorios();
    expect(r.valor_patrimonio_por_categoria).toEqual([{ name: 'Eletrodomésticos', valor: 4000 }]);
    expect(r.gastos_por_veiculo).toEqual([{ name: 'Fiat Argo', valor: 1180 }]);
    expect(r.tempo_por_ambiente).toEqual([{ name: 'Sala', valor: 12 }]);
  });
});
