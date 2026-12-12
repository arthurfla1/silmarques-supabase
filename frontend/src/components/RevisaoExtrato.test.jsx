import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act, waitFor } from '@testing-library/react';

// O importador é simulado: assim o teste decide quando a leitura termina.
const leitura = { resolver: null, rejeitar: null, progresso: null };
vi.mock('../lib/importer', () => ({
  processarVariosExtratos: vi.fn((files, hh, resp, vis, cartao, existentes, { onProgresso }) => {
    leitura.progresso = onProgresso;
    return new Promise((res, rej) => { leitura.resolver = res; leitura.rejeitar = rej; });
  }),
  salvarTransacoesImportadas: vi.fn(async (lista) => ({ inseridas: lista.length, hashesSalvos: lista.map(t => t.hash_dedup) })),
}));
vi.mock('../lib/supabase', () => ({ supabase: { from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) } }));

import { ImportacaoProvider, useImportacao } from '../context/ImportacaoContext';
import { ImportacaoGlobal } from './RevisaoExtrato';
import { salvarTransacoesImportadas } from '../lib/importer';

const T = (o) => ({ hash_dedup: Math.random().toString(36), selected: true, categoria_confirmada: true, forma: 'Pix', ...o });
const RESULTADO = {
  arquivos: [{ nome: 'itau.pdf', ok: true, total: 5, formato: { banco: 'Itaú (PDF)', tipo: 'pdf', ehCartao: false, conferencia: { porSaldos: true, ok: true, saldoInicial: 100, saldoFinal: 90 } } }],
  duplicados: 1,
  avisos: ['A IA que sugere as categorias atingiu o limite gratuito do Gemini (pedidos por dia).'],
  transacoes: [
    T({ descricao: 'Salario Mercado Livre', valor: 2196.51, vencimento: '2026-11-30', tipo_transacao: 'receita', categoria: '💰 Salário' }),
    T({ descricao: 'Padaria Pão Quente', valor: 15, vencimento: '2026-12-02', tipo_transacao: 'despesa', categoria: '✨ Outros', categoria_confirmada: false }),
    T({ descricao: 'SAÍDA - APLICACAO COFRINHOS', valor: 500, vencimento: '2026-12-03', tipo_transacao: 'transferencia', categoria: '🐷 Guardado no Cofrinho' }),
    T({ descricao: 'Conta de Luz', valor: 120, vencimento: '2026-12-04', tipo_transacao: 'despesa', categoria: '🏠 Moradia / Contas de Casa' }),
    T({ descricao: 'Mercado já importado', valor: 80, vencimento: '2026-12-01', tipo_transacao: 'despesa', categoria: '🛒 Supermercado', duplicada: true }),
  ],
};

function Disparar() {
  const { iniciar, versao } = useImportacao();
  return <>
    <button onClick={() => iniciar({ files: [new File(['x'], 'itau.pdf'), new File(['y'], 'nubank.csv')], householdId: 'hh' })}>começar</button>
    <span data-testid="versao">{versao}</span>
  </>;
}
const montar = () => render(<ImportacaoProvider><Disparar /><ImportacaoGlobal /></ImportacaoProvider>);
const terminarLeitura = async (r = RESULTADO) => { await act(async () => { leitura.resolver(structuredClone(r)); }); };

beforeEach(() => { vi.spyOn(window, 'confirm').mockReturnValue(true); });
afterEach(() => { vi.restoreAllMocks(); });

describe('importação em segundo plano', () => {
  it('lê em segundo plano, mostra o progresso no canto e avisa quando fica pronta', async () => {
    montar();
    fireEvent.click(screen.getByText('começar'));
    expect(screen.getByTestId('lendo-extrato')).toBeInTheDocument();
    act(() => leitura.progresso({ atual: 2, total: 2, nome: 'nubank.csv' }));
    expect(screen.getByTestId('lendo-extrato')).toHaveTextContent('Lendo 2 de 2');
    expect(screen.getByTestId('progresso-importacao')).toHaveTextContent('nubank.csv');

    // Continua usando o app: a janela fecha e fica o indicador no canto
    fireEvent.click(screen.getByRole('button', { name: 'Continuar usando o app' }));
    expect(screen.queryByTestId('lendo-extrato')).toBeNull();
    expect(screen.getByTestId('importacao-flutuante')).toHaveTextContent('Lendo extrato 2/2...');

    // Terminou: pop-up de pronto
    await terminarLeitura();
    const aviso = screen.getByRole('alertdialog', { name: 'Extrato pronto' });
    expect(aviso).toHaveTextContent('5 lançamentos lidos de 2 arquivos');
    fireEvent.click(within(aviso).getByRole('button', { name: 'Conferir agora' }));
    expect(screen.getByRole('heading', { name: 'Conferir lançamentos do extrato' })).toBeInTheDocument();
  });

  it('"Depois" esconde o pop-up e deixa um botão discreto para voltar à conferência', async () => {
    montar();
    fireEvent.click(screen.getByText('começar'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar usando o app' }));
    await terminarLeitura();
    fireEvent.click(screen.getByRole('button', { name: 'Depois' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const pilula = screen.getByTestId('importacao-flutuante');
    expect(pilula).toHaveTextContent('Extrato pronto · conferir 4'); // o repetido vem desmarcado
    fireEvent.click(pilula);
    expect(screen.getByText('Padaria Pão Quente')).toBeInTheDocument();
  });

  it('janela aberta durante a leitura vira a conferência sozinha quando termina', async () => {
    montar();
    fireEvent.click(screen.getByText('começar'));
    await terminarLeitura();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByText('Salario Mercado Livre')).toBeInTheDocument();
  });

  it('erro na leitura aparece no pop-up', async () => {
    montar();
    fireEvent.click(screen.getByText('começar'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar usando o app' }));
    await terminarLeitura({ arquivos: [{ nome: 'x.csv', ok: false, erro: 'Formato não reconhecido' }], transacoes: [], duplicados: 0, avisos: [] });
    expect(screen.getByRole('alertdialog', { name: 'Erro ao ler o extrato' })).toHaveTextContent('Formato não reconhecido');
  });

  it('com a aba em segundo plano, avisa também pelo navegador (se permitido)', async () => {
    const Notif = vi.fn(); Notif.permission = 'granted'; Notif.requestPermission = vi.fn();
    vi.stubGlobal('Notification', Notif);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    montar();
    fireEvent.click(screen.getByText('começar'));
    await terminarLeitura();
    expect(Notif).toHaveBeenCalledWith('Extrato pronto para conferir', expect.objectContaining({ body: '5 lançamentos lidos de 2 arquivo(s).' }));
    delete document.hidden; vi.unstubAllGlobals();
  });
});

describe('tela de conferência', () => {
  const abrirConferencia = async () => { montar(); fireEvent.click(screen.getByText('começar')); await terminarLeitura(); };
  const rodape = () => screen.getByRole('button', { name: /Confirmar e Salvar Transações/ });

  it('resumo no topo: o que vai salvar, entradas, saídas, cofrinho e as conferências', async () => {
    await abrirConferencia();
    const t = document.body.textContent.replace(/\s+/g, ' ');
    expect(t).toContain('Para salvar4 de 5');
    expect(t).toContain('EntradasR$ 2.196,51');
    expect(t).toContain('SaídasR$ 135,00'); // o repetido (80) não conta
    expect(t).toContain('Cofrinho e transf.R$ 500,00');
    expect(screen.getByTestId('formato-extrato')).toHaveTextContent('Itaú (PDF) · extrato de conta · 5 lançamentos · 30/11/2026 a 04/12/2026 · 1 já existiam');
    expect(screen.getByTestId('conferencia-extrato')).toHaveTextContent('Conferido com os saldos do próprio extrato');
    expect(screen.getByTestId('aviso-importacao')).toHaveTextContent('limite gratuito do Gemini'); // aviso dentro da tela, não alert()
    expect(rodape()).toHaveTextContent('(4)');
  });

  it('filtros com contagem e busca', async () => {
    await abrirConferencia();
    const filtros = within(screen.getByRole('group', { name: 'Filtrar lançamentos' }));
    expect(filtros.getByRole('button', { name: 'Entradas 1' })).toBeInTheDocument();
    fireEvent.click(filtros.getByRole('button', { name: 'Saídas 3' }));
    expect(screen.getAllByTestId('linha-revisao')).toHaveLength(3);
    fireEvent.click(filtros.getByRole('button', { name: '⚠️ IA sugeriu 1' }));
    expect(screen.getAllByTestId('linha-revisao').map(l => l.querySelector('.rx-desc').textContent)).toEqual(['Padaria Pão Quente']);
    fireEvent.click(filtros.getByRole('button', { name: 'Todos 5' }));
    fireEvent.change(screen.getByLabelText('Buscar no extrato'), { target: { value: '120,00' } });
    expect(screen.getAllByTestId('linha-revisao').map(l => l.querySelector('.rx-desc').textContent)).toEqual(['Conta de Luz']);
  });

  it('mudar a natureza ajusta tipo e categoria; "marcar todos" vale só para o filtro', async () => {
    await abrirConferencia();
    fireEvent.change(screen.getByLabelText('Natureza de Padaria Pão Quente'), { target: { value: 'guardado' } });
    expect(screen.getByLabelText('Categoria de Padaria Pão Quente')).toHaveValue('🐷 Guardado no Cofrinho');
    expect(document.body.textContent.replace(/\s+/g, ' ')).toContain('Cofrinho e transf.R$ 515,00');
    fireEvent.click(within(screen.getByRole('group', { name: 'Filtrar lançamentos' })).getByRole('button', { name: /^Saídas/ }));
    // Saídas mostradas: Conta de Luz (marcada) e o repetido (desmarcado)
    fireEvent.click(screen.getByLabelText('Marcar todos os mostrados')); // 1º clique: marca as duas
    expect(rodape()).toHaveTextContent('(5)');
    fireEvent.click(screen.getByLabelText('Marcar todos os mostrados')); // 2º: desmarca as duas
    expect(rodape()).toHaveTextContent('(3)'); // salário, padaria (agora cofrinho) e o cofrinho — o resto do extrato não mudou
  });

  it('salvar: grava só os marcados, mostra a conclusão com totais e avisa as telas para recarregar', async () => {
    await abrirConferencia();
    fireEvent.click(screen.getByLabelText('Importar Conta de Luz'));
    fireEvent.click(rodape());
    await waitFor(() => expect(screen.getByTestId('importacao-concluida')).toBeInTheDocument());
    expect(salvarTransacoesImportadas.mock.calls.at(-1)[0].map(t => t.descricao)).toEqual(['Salario Mercado Livre', 'Padaria Pão Quente', 'SAÍDA - APLICACAO COFRINHOS']);
    const fim = screen.getByTestId('importacao-concluida').textContent.replace(/\s+/g, ' ');
    expect(fim).toContain('3 novas transações foram adicionadas');
    expect(fim).toContain('EntradasR$ 2.196,51');
    expect(fim).toContain('SaídasR$ 15,00');
    expect(screen.getByTestId('versao')).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para Contas' }));
    expect(screen.queryByTestId('importacao-concluida')).toBeNull();
  });
});
