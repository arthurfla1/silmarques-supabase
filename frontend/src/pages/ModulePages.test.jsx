import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, waitFor, within, fireEvent } from '@testing-library/react';
import { renderApp } from '../test/renderApp';
import { sb } from '../test/setup';
import { HH, dia } from '../test/fixtures';
import { paginasNubankExemplo } from '../test/nubankPdfFixture';

// Os PDFs têm testes próprios (pdfGenerator.test.js); aqui só conferimos que a tela chama.
const pdf = vi.hoisted(() => ({ os: vi.fn(async () => true), veiculo: vi.fn(async () => true) }));
vi.mock('../lib/pdfGenerator', () => ({ generateOSReport: pdf.os, generateVehicleReport: pdf.veiculo }));
// Leitura de PDF de extrato: o pdf.js fica de fora; o teste entrega o texto com posições.
const pdfMock = vi.hoisted(() => ({ paginas: null }));
vi.mock('../lib/extratoPdf', async (original) => ({ ...(await original()), extrairPaginasPdf: async () => pdfMock.paginas }));

let app;
afterEach(() => { expect(app?.errors ?? []).toEqual([]); app?.restoreConsole(); app = null; });

const modal = (titulo) => within(screen.getByRole('heading', { name: titulo }).closest('.fadein'));
const setValue = (el, value) => fireEvent.change(el, { target: { value } });
const texto = () => document.body.textContent.replace(/\s+/g, ' ');
const ultimoInsert = (tabela) => sb().callsFor(tabela, 'insert').at(-1)?.payload;
// A importação grava em blocos com upsert "ignorar duplicada" (migration 017).
const ultimaImportacao = () => sb().callsFor('contas', 'upsert').at(-1)?.payload;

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

  it('histórico usa a palavra certa para cada natureza e separa os totais', async () => {
    sb().db.contas.push(
      { id: 'c-cof', household_id: HH, descricao: 'SAÍDA - APLICACAO COFRINHOS', categoria: '🐷 Guardado no Cofrinho', valor: 500, vencimento: dia(0), status: 'paga', visibilidade: 'Geral', tipo_transacao: 'transferencia' },
      { id: 'c-tr', household_id: HH, descricao: 'PIX para minha outra conta', categoria: '🔄 Transferência', valor: 700, vencimento: dia(0), status: 'paga', visibilidade: 'Geral', tipo_transacao: 'transferencia' },
    );
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: 'Histórico de Contas' }));
    const linha = (d) => screen.getByText(d).closest('.card, [class*="card"], div[style*="flex-wrap"]') || screen.getByText(d).parentElement.parentElement.parentElement;
    expect(linha('Salário Arthur').textContent).toContain('Recebida');
    expect(linha('Salário Arthur').textContent).not.toMatch(/\bPaga\b/);
    expect(screen.getByText('Salário Arthur').style.textDecoration).toBe('none'); // receita não fica riscada
    expect(linha('SAÍDA - APLICACAO COFRINHOS').textContent).toContain('Guardado');
    expect(linha('PIX para minha outra conta').textContent).toContain('Realizada');
    expect(linha('Conta de Luz').textContent).toContain('Vencida');
    const tot = screen.getByTestId('totais-contas').textContent.replace(/\s+/g, ' ');
    expect(tot).toContain('ReceitasR$ 3.000,00');
    expect(tot).not.toContain('R$ 4.370,50'); // nada de somar salário + contas + cofrinho num "total"
    const fora = screen.getByTestId('fora-do-saldo').textContent.replace(/\s+/g, ' ');
    expect(fora).toContain('Guardado R$ 500,00');
    expect(fora).toContain('Entre contas / fatura R$ 700,00');
    // filtro por natureza
    await app.user.click(screen.getByRole('button', { name: 'Receitas' }));
    expect(screen.queryByText('Conta de Luz')).toBeNull();
    expect(screen.getByText('Salário Arthur')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: '🐷 Reservas' }));
    expect(screen.getByText('SAÍDA - APLICACAO COFRINHOS')).toBeInTheDocument();
    expect(screen.queryByText('Salário Arthur')).toBeNull();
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
    await waitFor(() => expect(sb().callsFor('contas', 'upsert').length).toBeGreaterThan(0));
    const gravadas = ultimaImportacao();
    expect(sb().callsFor('contas', 'upsert').at(-1).opts).toEqual({ onConflict: 'household_id,hash_dedup', ignoreDuplicates: true });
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
    await waitFor(() => expect(ultimaImportacao()).toBeTruthy());
    expect(ultimaImportacao().map(t => t.descricao)).toEqual(['Uber *Trip']);
  });

  it('extrato de outro banco: mostra o formato, desmarca o que já existe e não grava duplicada', async () => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
    const m = modal('Importar Extrato Bancário');
    const br = (iso) => iso.split('-').reverse().join('/');
    const conteudo = `Extrato de: Agência: 1234 | Conta: 56789-0
Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)
${br(dia(-5))};Supermercado do Mês;1;;-800,00;100,00
${br(dia(-4))};PIX RECEBIDO;2;250,00;;350,00
`;
    await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), new File([conteudo], 'bradesco.csv', { type: 'text/csv' }));
    await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
    await screen.findByText('PIX RECEBIDO');
    const formato = screen.getByTestId('formato-extrato').textContent.replace(/\s+/g, ' ');
    expect(formato).toContain('Bradesco');
    expect(formato).toContain('extrato de conta');
    expect(formato).toContain('1 já existiam');
    const dup = screen.getAllByText('Supermercado do Mês').map(e => e.closest('tr')).find(Boolean);
    expect(within(dup).getByRole('checkbox')).not.toBeChecked();
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações/ }));
    await waitFor(() => expect(ultimaImportacao()).toBeTruthy());
    expect(ultimaImportacao().map(t => [t.descricao, t.tipo_transacao, t.forma])).toEqual([['PIX RECEBIDO', 'receita', 'Pix']]);
    ultimaImportacao().forEach(t => expect(t).not.toHaveProperty('duplicada'));
    expect(await screen.findByText(/novas transações foram adicionadas/)).toHaveTextContent('1 novas');
  });

  it('PDF da conta Nubank: mostra que a leitura bateu com o resumo do extrato', async () => {
    pdfMock.paginas = paginasNubankExemplo();
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
    const m = modal('Importar Extrato Bancário');
    await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), new File(['%PDF'], 'Nubank Extrato 2026-03.pdf', { type: 'application/pdf' }));
    await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
    await screen.findByText('Compra no débito - Padaria Exemplo');
    expect(screen.getByTestId('formato-extrato')).toHaveTextContent('Nubank (conta, PDF)');
    expect(screen.getByTestId('conferencia-extrato').textContent.replace(/\s+/g, ' ')).toContain('Conferido com o resumo do extrato: entradas R$ 2.550,00 e saídas R$ 1.120,40');
  });

  it('PDF de outro banco: lê automaticamente e mostra a conferência pelos saldos', async () => {
    const L = (y, ...cels) => cels.map(([x, s]) => ({ x, y, w: s.length * 5, s }));
    pdfMock.paginas = [{ largura: 595, itens: [
      ...L(40, [40, 'Data'], [100, 'Lançamentos'], [416, 'Valor (R$)'], [500, 'Saldo (R$)']),
      ...L(60, [40, '03/11/2026'], [524, '90,00']),
      ...L(80, [40, '03/11/2026'], [100, 'COMPRA DEBITO LOJA EXEMPLO'], [436, '-10,00']),
      ...L(100, [40, '02/11/2026'], [524, '100,00']),
    ] }];
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
    const m = modal('Importar Extrato Bancário');
    await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), new File(['%PDF'], 'extrato.pdf', { type: 'application/pdf' }));
    await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
    await screen.findByText('COMPRA DEBITO LOJA EXEMPLO');
    expect(screen.getByTestId('conferencia-extrato').textContent.replace(/\s+/g, ' ')).toContain('Conferido com os saldos do próprio extrato: de R$ 100,00 a R$ 90,00');
  });

  it('PDF sem nada reconhecível (e sem IA) explica o que fazer', async () => {
    pdfMock.paginas = [{ largura: 595, itens: [{ x: 50, y: 50, w: 100, s: 'Documento qualquer' }] }];
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
    const m = modal('Importar Extrato Bancário');
    await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), new File(['%PDF'], 'doc.pdf', { type: 'application/pdf' }));
    await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
    expect(await screen.findByText(/Não encontrei lançamentos neste PDF/)).toBeInTheDocument();
  });

  it('vários arquivos de uma vez: resumo por arquivo, repetido entre arquivos desmarcado', async () => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
    const m = modal('Importar Extrato Bancário');
    const out = new File(['Data,Valor,Identificador,Descrição\n01/10/2026,-50,a,Padaria Exemplo\n31/10/2026,-20,b,Café Exemplo\n'], '2026-10.csv', { type: 'text/csv' });
    const nov = new File(['Data,Valor,Identificador,Descrição\n31/10/2026,-20,b,Café Exemplo\n02/11/2026,-30,c,Mercado Exemplo\n'], '2026-11.csv', { type: 'text/csv' });
    const ruim = new File(['nome;idade\nAna;30\n'], 'lista.csv', { type: 'text/csv' });
    await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), [nov, ruim, out]);
    expect(m.getByText('3 arquivos selecionados')).toBeInTheDocument();
    await app.user.click(m.getByRole('button', { name: /Analisar 3 Arquivos/ }));
    const resumo = await screen.findByTestId('arquivos-extrato');
    const texto = resumo.textContent.replace(/\s+/g, ' ');
    expect(texto).toContain('2 de 3 arquivos lidos');
    expect(texto).toContain('1 repetidos ficaram desmarcados');
    expect(texto).toContain('✗ lista.csv');
    const cafes = screen.getAllByRole('checkbox', { name: 'Importar Café Exemplo' });
    expect(cafes.map(c => c.checked)).toEqual([true, false]);
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações \(3\)/ }));
    expect(await screen.findByText(/novas transações foram adicionadas/)).toHaveTextContent('3 novas');
    expect(ultimaImportacao().map(t => t.descricao)).toEqual(['Padaria Exemplo', 'Café Exemplo', 'Mercado Exemplo']);
  });

  it('se a gravação cair no meio, avisa o que foi salvo e continua de onde parou ao clicar de novo', async () => {
    app = await renderApp('/contas');
    await abrirPreviaImportacao(app);
    sb().failNext('contas', 'upsert', 'conexão perdida');
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações/ }));
    expect(await screen.findByText(/O restante não foi perdido/)).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações \(2\)/ }));
    expect(await screen.findByText(/novas transações foram adicionadas/)).toHaveTextContent('2 novas');
    expect(sb().db.contas.filter(c => ['Uber *Trip', 'Padaria'].includes(c.descricao))).toHaveLength(2);
  });

  it('fechar a janela com a análise pronta pede confirmação', async () => {
    app = await renderApp('/contas');
    await abrirPreviaImportacao(app);
    window.confirm.mockReturnValueOnce(false);
    const fechar = screen.getByRole('heading', { name: 'Importar Extrato Bancário' }).closest('.fadein').querySelector('button');
    await app.user.click(fechar);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('Fechar sem salvar?'));
    expect(screen.getByText('Uber *Trip')).toBeInTheDocument();
  });

  it('mesmo mês em duas vezes (dia 1–15 e depois o mês todo): a 2ª só grava o que é novo', async () => {
    const ATE_15 = 'Data,Valor,Identificador,Descrição\n01/12/2026,3000,a,Salário Exemplo\n10/12/2026,-45.90,c,Padaria Exemplo\n15/12/2026,-7.50,d,Café Exemplo\n';
    const MES = ATE_15 + '15/12/2026,-7.50,e,Café Exemplo\n20/12/2026,-89.90,f,Mercado Exemplo\n';
    const importar = async (nome, conteudo) => {
      await app.user.click(screen.getByRole('button', { name: /Importar Extrato/ }));
      const m = modal('Importar Extrato Bancário');
      await app.user.upload(m.getByLabelText(/Selecionar Arquivo/), new File([conteudo], nome, { type: 'text/csv' }));
      await app.user.click(m.getByRole('button', { name: /Analisar Arquivo/ }));
      await screen.findByTestId('formato-extrato');
    };
    app = await renderApp('/contas');

    await importar('dez-1a15.csv', ATE_15);
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações \(3\)/ }));
    expect(await screen.findByText(/novas transações foram adicionadas/)).toHaveTextContent('3 novas');
    await app.user.click(screen.getByRole('button', { name: 'Voltar para Contas' }));

    await importar('dez-completo.csv', MES);
    expect(screen.getByTestId('formato-extrato').textContent.replace(/\s+/g, ' ')).toContain('3 já existiam e ficaram desmarcados');
    expect(screen.getAllByRole('checkbox', { name: 'Importar Café Exemplo' }).map(c => c.checked)).toEqual([false, true]);
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações \(2\)/ }));
    expect(await screen.findByText(/novas transações foram adicionadas/)).toHaveTextContent('2 novas');
    expect(sb().db.contas.filter(c => (c.vencimento || '').startsWith('2026-12') && c.hash_dedup)).toHaveLength(5);
  });

  it('o campo interno "selected" não vai para o banco', async () => {
    app = await renderApp('/contas');
    await abrirPreviaImportacao(app);
    const linha = screen.getByText('Padaria').closest('tr');
    const caixa = within(linha).getByRole('checkbox');
    await app.user.click(caixa);
    await app.user.click(caixa);
    await app.user.click(screen.getByRole('button', { name: /Confirmar e Salvar Transações/ }));
    await waitFor(() => expect(ultimaImportacao()).toBeTruthy());
    ultimaImportacao().forEach(t => expect(t).not.toHaveProperty('selected'));
  });
});

// ── CARTÕES ─────────────────────────────────────────────────────────────────
describe('Cartões', () => {
  const abrirCartoes = async () => {
    app = await renderApp('/contas');
    await app.user.click(screen.getByRole('button', { name: 'Meus Cartões' }));
  };

  it('mostra o cartão com banco, titular e bandeira, e vira no clique', async () => {
    await abrirCartoes();
    const cartao = screen.getByRole('button', { name: /Nubank Roxinho: mostrar o verso/ });
    expect(cartao).toHaveAttribute('aria-pressed', 'false');
    expect(cartao.textContent).toContain('Nubank');
    expect(cartao.textContent).toContain('ARTHUR TESTE');
    expect(cartao.textContent).toContain('Mastercard');
    await app.user.click(cartao);
    expect(screen.getByRole('button', { name: /Nubank Roxinho: mostrar a frente/ })).toHaveAttribute('aria-pressed', 'true');
    // Verso: fechamento, vencimento e melhor dia de compra (dia seguinte ao fechamento)
    expect(cartao.textContent).toContain('dia 3');
    expect(cartao.textContent).toContain('dia 10');
    expect(cartao.textContent).toContain('dia 4');
  });

  it('"Ver detalhes" abre o painel com fatura e faturas anteriores, sem virar o cartão de novo', async () => {
    await abrirCartoes();
    const cartao = screen.getByRole('button', { name: /Nubank Roxinho/ });
    await app.user.click(cartao);
    await app.user.click(within(cartao).getByRole('button', { name: 'Ver detalhes' }));
    const painel = screen.getByRole('region', { name: 'Detalhes do cartão Nubank Roxinho' });
    expect(painel.textContent).toContain('Nenhum lançamento em aberto.');
    expect(painel.textContent.replace(/\s+/g, ' ')).toContain('R$ 800,00'); // fatura paga vira "fatura anterior"
    expect(cartao).toHaveAttribute('aria-pressed', 'true');
    await app.user.click(within(painel).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('region', { name: /Detalhes do cartão/ })).not.toBeInTheDocument();
  });

  it('Novo cartão grava final, validade e acabamento', async () => {
    await abrirCartoes();
    await app.user.click(screen.getByRole('button', { name: 'Novo Cartão' }));
    const m = modal('Novo Cartão');
    await app.user.type(m.getByLabelText(/^Nome ou Apelido/), 'C6 Carbon');
    await app.user.type(m.getByLabelText(/^Limite/), '5000');
    await app.user.type(m.getByLabelText(/^Final do cartão/), '55a10'); // letras são ignoradas e corta em 4
    await app.user.type(m.getByLabelText(/^Validade/), '1132');
    await app.user.selectOptions(m.getByLabelText(/^Banco Emissor/), 'C6 Bank');
    await app.user.selectOptions(m.getByLabelText(/^Bandeira/), 'Elo');
    await app.user.selectOptions(m.getByLabelText(/^Acabamento/), 'metal');
    await app.user.click(m.getByRole('button', { name: 'Salvar Cartão' }));
    await waitFor(() => expect(ultimoInsert('cartoes')).toBeTruthy());
    expect(ultimoInsert('cartoes')).toMatchObject({ nome: 'C6 Carbon', limite: 5000, final_numero: '5510', validade: '11/32', acabamento: 'metal', banco: 'C6 Bank', bandeira: 'Elo', household_id: HH });
  });

  it('escolher a linha do banco já sugere acabamento e bandeira; trocar de banco limpa a linha', async () => {
    await abrirCartoes();
    await app.user.click(screen.getByRole('button', { name: 'Novo Cartão' }));
    const m = modal('Novo Cartão');
    await app.user.type(m.getByLabelText(/^Nome ou Apelido/), 'Roxinho UV');
    await app.user.type(m.getByLabelText(/^Limite/), '9000');
    await app.user.selectOptions(m.getByLabelText(/^Banco Emissor/), 'Nubank');
    await app.user.selectOptions(m.getByLabelText(/^Linha do cartão/), 'Ultravioleta');
    expect(m.getByLabelText(/^Acabamento/)).toHaveValue('metal');
    expect(m.getByLabelText(/^Bandeira/).textContent).toContain('Padrão (Mastercard Black)');
    await app.user.click(m.getByRole('button', { name: 'Salvar Cartão' }));
    await waitFor(() => expect(ultimoInsert('cartoes')).toBeTruthy());
    expect(ultimoInsert('cartoes')).toMatchObject({ banco: 'Nubank', linha: 'Ultravioleta', acabamento: 'metal', bandeira: null });
  });

  it('banco sem linhas cadastradas não mostra o campo de linha', async () => {
    await abrirCartoes();
    await app.user.click(screen.getByRole('button', { name: 'Novo Cartão' }));
    const m = modal('Novo Cartão');
    await app.user.selectOptions(m.getByLabelText(/^Banco Emissor/), 'Wise');
    expect(m.queryByLabelText(/^Linha do cartão/)).not.toBeInTheDocument();
  });

  it('cartão sem final e validade grava vazio (null) e acabamento padrão', async () => {
    await abrirCartoes();
    await app.user.click(screen.getByRole('button', { name: 'Novo Cartão' }));
    const m = modal('Novo Cartão');
    await app.user.type(m.getByLabelText(/^Nome ou Apelido/), 'Simples');
    await app.user.type(m.getByLabelText(/^Limite/), '100');
    await app.user.click(m.getByRole('button', { name: 'Salvar Cartão' }));
    await waitFor(() => expect(ultimoInsert('cartoes')).toBeTruthy());
    expect(ultimoInsert('cartoes')).toMatchObject({ final_numero: null, validade: null, acabamento: 'padrao', bandeira: null, linha: null });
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
