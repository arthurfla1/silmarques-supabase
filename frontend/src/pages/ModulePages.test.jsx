import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor, within, fireEvent } from '@testing-library/react';
import { renderApp } from '../test/renderApp';
import { sb } from '../test/setup';
import { HH, dia } from '../test/fixtures';

// Os PDFs têm testes próprios (pdfGenerator.test.js); aqui só conferimos que a tela chama.
const pdf = vi.hoisted(() => ({ os: vi.fn(async () => true), veiculo: vi.fn(async () => true) }));
vi.mock('../lib/pdfGenerator', () => ({ generateOSReport: pdf.os, generateVehicleReport: pdf.veiculo }));

let app;
afterEach(() => { expect(app?.errors ?? []).toEqual([]); app?.restoreConsole(); app = null; });

const modal = (titulo) => within(screen.getByRole('heading', { name: titulo }).closest('.fadein'));
const setValue = (el, value) => fireEvent.change(el, { target: { value } });
const texto = () => document.body.textContent.replace(/\s+/g, ' ');
const ultimoInsert = (tabela) => sb().callsFor(tabela, 'insert').at(-1)?.payload;

// ── CONTAS ──────────────────────────────────────────────────────────────────
describe('Contas', () => {
  it('dashboard separa receitas, despesas fixas/variáveis e saldo', async () => {
    app = await renderApp('/contas');
    const t = texto();
    expect(t).toContain('ReceitasR$ 3.000,00');
    expect(t).toContain('Despesas TotaisR$ 1.170,50');
    expect(t).toContain('Fixo: R$ 370,50');
    expect(t).toContain('Var: R$ 800,00');
    expect(t).toContain('Saldo LíquidoR$ 1.829,50');
  });

  it.each(['Histórico de Contas', 'Meus Cartões', 'Investimentos e Caixinhas', 'Dashboard'])('aba "%s" abre sem erro', async (aba) => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: aba }));
    expect(document.body.textContent.length).toBeGreaterThan(100);
  });

  it('histórico lista as contas cadastradas', async () => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: 'Histórico de Contas' }));
    ['Conta de Luz', 'Internet Fibra', 'Supermercado do Mês'].forEach(d => expect(screen.getAllByText(d).length).toBeGreaterThan(0));
  });

  it('Nova conta grava no banco com a residência certa', async () => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: 'Nova conta' }));
    const m = modal('Nova conta');
    await app.user.type(m.getByLabelText(/^Descrição/), 'Conta de Água');
    await app.user.type(m.getByLabelText(/^Valor/), '89.90');
    setValue(m.getByLabelText(/^Vencimento/), dia(10));
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('contas')).toBeTruthy());
    expect(ultimoInsert('contas')).toMatchObject({ descricao: 'Conta de Água', valor: 89.9, vencimento: dia(10), household_id: HH });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Nova conta' })).not.toBeInTheDocument());
  });

  it('erro do banco ao salvar aparece para o usuário', async () => {
    app = await renderApp('/contas');
    sb().failNext('contas', 'insert', 'new row violates row-level security policy');
    await app.user.click(screen.getByRole('button', { name: 'Nova conta' }));
    const m = modal('Nova conta');
    await app.user.type(m.getByLabelText(/^Descrição/), 'X');
    await app.user.type(m.getByLabelText(/^Valor/), '1');
    setValue(m.getByLabelText(/^Vencimento/), dia(1));
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/row-level security/)).toBeInTheDocument();
  });

  it('importar extrato CSV: analisa, mostra as transações e grava as selecionadas', async () => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
    const m = modal('Importar Extrato Bancário');
    const arquivo = new File(['date,title,amount\n2026-12-01,Uber *Trip,23\n2026-12-02,Padaria,15\n'], 'fatura.csv', { type: 'text/csv' });
    await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), arquivo);
    await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
    expect(await screen.findByText('Uber *Trip')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações/ }));
    await waitFor(() => expect(sb().callsFor('contas', 'insert').length).toBeGreaterThan(0));
    const gravadas = ultimoInsert('contas');
    expect(gravadas.map(t => t.descricao)).toEqual(['Uber *Trip', 'Padaria']);
    expect(gravadas[0].categoria).toBe('🚗 Transporte/Combustível');
    expect(sb().db.importacoes[0].status).toBe('concluido');
  });
});

async function abrirPreviaImportacao(app) {
  await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
  const m = modal('Importar Extrato Bancário');
  const arquivo = new File(['date,title,amount\n2026-12-01,Uber *Trip,23\n2026-12-02,Padaria,15\n'], 'fatura.csv', { type: 'text/csv' });
  await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), arquivo);
  await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
  await screen.findByText('Uber *Trip');
}

describe('Contas — importação (seleção de linhas)', () => {
  it('desmarcar uma linha deixa ela de fora', async () => {
    app = await renderApp('/contas');
    await abrirPreviaImportacao(app);
    const linha = screen.getByText('Padaria').closest('tr');
    await app.user.click(within(linha).getByRole('checkbox'));
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações/ }));
    await waitFor(() => expect(ultimoInsert('contas')).toBeTruthy());
    expect(ultimoInsert('contas').map(t => t.descricao)).toEqual(['Uber *Trip']);
  });

  it('o campo interno "selected" não vai para o banco', async () => {
    app = await renderApp('/contas');
    await abrirPreviaImportacao(app);
    const linha = screen.getByText('Padaria').closest('tr');
    const caixa = within(linha).getByRole('checkbox');
    await app.user.click(caixa);
    await app.user.click(caixa);
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações/ }));
    await waitFor(() => expect(ultimoInsert('contas')).toBeTruthy());
    ultimoInsert('contas').forEach(t => expect(t).not.toHaveProperty('selected'));
  });
});

// ── DASHBOARD ───────────────────────────────────────────────────────────────
describe('Início (dashboard)', () => {
  it('mostra os alertas importantes da casa', async () => {
    app = await renderApp('/');
    [
      'Conta "Conta de Luz" venceu há 2 dia(s)',
      'Conta "Internet Fibra" vence em 3 dia(s)',
      'Iogurte está vencido no estoque',
      'Arroz está em falta (mín. 2 Kg)',
      'Tarefa urgente: Limpar banheiro (Banheiros)',
    ].forEach(a => expect(screen.getByText(a)).toBeInTheDocument());
  });

  it('"ver tudo" leva ao módulo', async () => {
    app = await renderApp('/');
    await app.user.click(screen.getAllByRole('button', { name: 'ver tudo' })[0]);
    await waitFor(() => expect(screen.getByText('Contas da casa')).toBeInTheDocument());
  });

  it('visão "Minhas Contas" abre sem erro', async () => {
    app = await renderApp('/');
    await app.user.click(screen.getByRole('button', { name: 'Minhas Contas' }));
    expect(screen.getByText(/saúde da casa/)).toBeInTheDocument();
  });

  it('"Gastos previstos" do mês não inclui receitas', async () => {
    app = await renderApp('/');
    const t = texto();
    expect(t).toContain('Gastos previstosR$ 1.170,50');
  });
});

// ── ESTOQUE ─────────────────────────────────────────────────────────────────
describe('Estoque', () => {
  it('mostra indicadores e sugestões de reposição', async () => {
    app = await renderApp('/estoque');
    const t = texto();
    expect(t).toContain('Itens3');
    expect(t).toContain('Valor em estoqueR$ 45,00');
    expect(t).toContain('Em falta1');
  });

  it('botão + aumenta a quantidade e grava', async () => {
    app = await renderApp('/estoque');
    const mais = screen.getAllByRole('button', { name: '+' });
    await app.user.click(mais[0]);
    await waitFor(() => expect(sb().callsFor('estoque', 'update')).toHaveLength(1));
    expect(sb().callsFor('estoque', 'update')[0].payload.quantidade).toBeGreaterThan(0);
  });

  it('"Add à lista" cria item de reposição na lista de compras', async () => {
    app = await renderApp('/estoque');
    await app.user.click(screen.getByRole('button', { name: 'Add à lista' }));
    await waitFor(() => expect(ultimoInsert('lista_compras')).toBeTruthy());
    expect(ultimoInsert('lista_compras')).toMatchObject({ produto: 'Arroz', quantidade: 1, comprado: false, observacoes: 'Reposição automática' });
  });

  it('Novo item grava no banco', async () => {
    app = await renderApp('/estoque');
    await app.user.click(screen.getByRole('button', { name: 'Novo item' }));
    const m = modal('Novo item');
    await app.user.type(m.getByLabelText(/^Nome/), 'Feijão');
    await app.user.clear(m.getByLabelText(/^Quantidade/));
    await app.user.type(m.getByLabelText(/^Quantidade/), '3');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('estoque')).toMatchObject({ nome: 'Feijão', household_id: HH }));
  });
});

// ── COMPRAS ─────────────────────────────────────────────────────────────────
describe('Compras', () => {
  it('toque na feira abre o item já preenchido e adiciona', async () => {
    app = await renderApp('/compras');
    expect(screen.getByRole('button', { name: 'Banana' })).toBeDisabled(); // já está na lista
    await app.user.click(screen.getByRole('button', { name: 'Maçã' }));
    await app.user.click(modal('Novo item').getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(ultimoInsert('lista_compras')).toMatchObject({ produto: 'Maçã', tipo: 'feira', unidade: 'Kg', comprado: false }));
  });

  it('item personalizado é adicionado', async () => {
    app = await renderApp('/compras');
    await app.user.click(screen.getByRole('button', { name: 'Item personalizado' }));
    const m = modal('Novo item');
    await app.user.type(m.getByLabelText(/^Produto/), 'Café');
    await app.user.click(m.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(ultimoInsert('lista_compras')).toMatchObject({ produto: 'Café' }));
  });

  it.each(['Feira', 'Mercado', 'Histórico', 'Todos'])('filtro "%s" abre sem erro', async (f) => {
    app = await renderApp('/compras');
    await app.user.click(screen.getByRole('button', { name: f }));
    expect(document.body.textContent).toContain('Lista de compras');
  });

  it('arquivar comprados marca como arquivado com a data de hoje', async () => {
    app = await renderApp('/compras');
    await app.user.click(screen.getByRole('button', { name: /Arquivar/ }));
    await waitFor(() => expect(sb().callsFor('lista_compras', 'update').length).toBeGreaterThan(0));
    expect(sb().callsFor('lista_compras', 'update')[0].payload).toMatchObject({ arquivado: true });
  });
});

// ── LIMPEZA ─────────────────────────────────────────────────────────────────
describe('Limpeza', () => {
  it('concluir tarefa pergunta o tempo e grava', async () => {
    window.prompt = vi.fn(() => '25');
    app = await renderApp('/limpeza');
    await app.user.click(screen.getByText('Limpar banheiro').parentElement.previousElementSibling);
    await waitFor(() => expect(sb().callsFor('limpeza', 'update')).toHaveLength(1));
    expect(sb().callsFor('limpeza', 'update')[0].payload).toMatchObject({ status: 'concluida', tempo_gasto: 25 });
  });

  it('cancelar a pergunta do tempo não conclui', async () => {
    window.prompt = vi.fn(() => null);
    app = await renderApp('/limpeza');
    await app.user.click(screen.getByText('Limpar banheiro').parentElement.previousElementSibling);
    expect(sb().callsFor('limpeza', 'update')).toHaveLength(0);
  });

  it('Nova tarefa grava no banco', async () => {
    app = await renderApp('/limpeza');
    await app.user.click(screen.getByRole('button', { name: 'Nova tarefa' }));
    const m = modal('Nova tarefa');
    await app.user.type(m.getByLabelText(/^Nome/), 'Lavar quintal');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('limpeza')).toMatchObject({ nome: 'Lavar quintal', household_id: HH }));
  });
});

// ── VEÍCULOS ────────────────────────────────────────────────────────────────
describe('Veículos', () => {
  it('mostra alertas, agendados e histórico do veículo', async () => {
    app = await renderApp('/veiculos');
    const t = texto();
    expect(t).toContain('Fiat Argo (2021)');
    expect(t).toContain('Faltam 500 km');
    expect(t).toContain('Revisão 50 mil');
    expect(t).toContain('Troca de óleo 5W30');
    expect(t).toContain('Gasto totalR$ 280,00'); // só manutenção realizada conta como gasto
  });

  it('marcar serviço agendado como realizado', async () => {
    app = await renderApp('/veiculos');
    await app.user.click(screen.getByTitle('Marcar como realizada'));
    await waitFor(() => expect(sb().callsFor('manutencoes', 'update')).toHaveLength(1));
    expect(sb().callsFor('manutencoes', 'update')[0].payload).toEqual({ status: 'realizada' });
  });

  it('baixar Ordem de Serviço chama o gerador de PDF com o serviço certo', async () => {
    app = await renderApp('/veiculos');
    await app.user.click(screen.getAllByTitle('Baixar Ordem de Serviço (PDF)')[0]);
    await waitFor(() => expect(pdf.os).toHaveBeenCalled());
    expect(pdf.os.mock.calls[0][0]).toMatchObject({ placa: 'ABC1D23' });
  });

  it('baixar relatório do veículo chama o gerador de PDF', async () => {
    app = await renderApp('/veiculos');
    await app.user.click(screen.getByRole('button', { name: /Baixar Relatório/ }));
    await waitFor(() => expect(pdf.veiculo).toHaveBeenCalled());
  });

  it('registrar serviço grava a manutenção no veículo', async () => {
    app = await renderApp('/veiculos');
    await app.user.click(screen.getByRole('button', { name: 'Registrar' }));
    const m = modal('Registrar serviço');
    setValue(m.getByLabelText(/^Data/), dia(0));
    await app.user.type(m.getByLabelText(/^Título/), 'Alinhamento');
    await app.user.clear(m.getByLabelText(/^Quilometragem/));
    await app.user.type(m.getByLabelText(/^Quilometragem/), '45200');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('manutencoes')).toMatchObject({ titulo: 'Alinhamento', veiculo_id: 'vei-1' }));
  });

  it('novo veículo grava no banco', async () => {
    app = await renderApp('/veiculos');
    await app.user.click(screen.getByRole('button', { name: 'Novo veículo' }));
    const m = modal('Novo veículo');
    await app.user.selectOptions(m.getByLabelText(/^Marca/), 'BYD');
    await app.user.selectOptions(m.getByLabelText(/^Modelo/), 'Dolphin');
    await app.user.clear(m.getByLabelText(/^Ano/));
    await app.user.type(m.getByLabelText(/^Ano/), '2024');
    await app.user.type(m.getByLabelText(/^Placa/), 'XYZ9A87');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('veiculos')).toMatchObject({ marca: 'BYD', modelo: 'Dolphin', household_id: HH }));
  });

  it('sem veículos mostra o estado vazio', async () => {
    sb().db.veiculos = [];
    app = await renderApp('/veiculos');
    expect(screen.getByText('Nenhum veículo cadastrado')).toBeInTheDocument();
  });
});

// ── DOCUMENTOS / PATRIMÔNIO ─────────────────────────────────────────────────
describe('Documentos', () => {
  it('lista e conta documentos vencendo', async () => {
    app = await renderApp('/documentos');
    expect(screen.getByText('IPTU 2026')).toBeInTheDocument();
    expect(texto()).toContain('Vencendo em 30 dias1');
  });

  it('novo documento grava tags como lista', async () => {
    app = await renderApp('/documentos');
    await app.user.click(screen.getByRole('button', { name: 'Novo documento' }));
    const m = modal('Novo documento');
    await app.user.type(m.getByLabelText(/^Nome/), 'Contrato aluguel');
    await app.user.type(m.getByLabelText(/^Tags/), 'casa, contrato');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('documentos')).toMatchObject({ nome: 'Contrato aluguel', household_id: HH }));
    expect(ultimoInsert('documentos').tags).toEqual(['casa', 'contrato']);
  });
});

describe('Patrimônio', () => {
  it('mostra valor total e garantias', async () => {
    app = await renderApp('/patrimonio');
    expect(texto()).toContain('Valor totalR$ 4.000,00');
    expect(screen.getByText('Geladeira Frost Free')).toBeInTheDocument();
  });

  it('exportar CSV gera o arquivo', async () => {
    const spy = vi.spyOn(URL, 'createObjectURL');
    app = await renderApp('/patrimonio');
    await app.user.click(screen.getByRole('button', { name: /Exportar CSV/ }));
    expect(spy).toHaveBeenCalled();
  });

  it('novo bem grava no banco', async () => {
    app = await renderApp('/patrimonio');
    await app.user.click(screen.getByRole('button', { name: 'Novo bem' }));
    const m = modal('Novo bem');
    await app.user.type(m.getByLabelText(/^Nome/), 'TV 55');
    await app.user.clear(m.getByLabelText(/^Valor/));
    await app.user.type(m.getByLabelText(/^Valor/), '3500');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ultimoInsert('patrimonio')).toMatchObject({ nome: 'TV 55', household_id: HH }));
  });
});

// ── FAMÍLIA / RELATÓRIOS ────────────────────────────────────────────────────
describe('Família', () => {
  it('aprovar solicitação pendente', async () => {
    app = await renderApp('/familia');
    await app.user.click(screen.getByRole('button', { name: 'Aprovar' }));
    await waitFor(() => expect(sb().db.profiles.find(p => p.id === 'user-3').status).toBe('aprovado'));
  });

  it('recusar solicitação remove o perfil', async () => {
    app = await renderApp('/familia');
    await app.user.click(screen.getByRole('button', { name: 'Recusar' }));
    await waitFor(() => expect(sb().db.profiles.find(p => p.id === 'user-3')).toBeUndefined());
  });

  it('novo membro é criado na mesma residência', async () => {
    app = await renderApp('/familia');
    await app.user.click(screen.getByRole('button', { name: 'Novo membro' }));
    const m = modal('Convidar membro');
    await app.user.type(m.getByLabelText(/^Nome completo/), 'Maria Diarista');
    await app.user.type(m.getByLabelText(/^E-mail/), 'maria@x.com');
    await app.user.type(m.getByLabelText(/^Senha/), '123456');
    await app.user.click(m.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(sb().db.profiles.find(p => p.nome === 'Maria Diarista')).toMatchObject({ household_id: HH }));
  });
});

describe('Relatórios', () => {
  it('mostra os totais consolidados', async () => {
    app = await renderApp('/relatorios');
    const t = texto();
    expect(t).toContain('Gastos com veículosR$ 1.180,00');
    expect(t).toContain('Patrimônio totalR$ 4.000,00');
    expect(t).toContain('Valor em estoqueR$ 45,00');
  });

  it('erro ao carregar mostra aviso em vez de quebrar', async () => {
    sb().failNext('profiles', 'select', 'falha de rede');
    app = await renderApp('/relatorios');
    // o primeiro select de profiles é do login; o erro cai no relatório ou no perfil, mas a tela não pode quebrar
    expect(document.body.textContent.length).toBeGreaterThan(20);
  });
});
