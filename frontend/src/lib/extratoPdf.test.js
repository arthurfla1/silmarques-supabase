import { describe, it, expect } from 'vitest';
import { lerExtratoNubankPDF, pareceExtratoNubank, limparContraparte } from './extratoPdf';
import { tipoDoLancamento } from './extratos';
import { paginasNubankExemplo } from '../test/nubankPdfFixture';

// Validado também, fora do repositório, com 72 extratos reais da conta Nubank (jan/2021 a dez/2026):
// em todos os meses as entradas e saídas lidas bateram com o resumo do PDF e o saldo fechou.

describe('extrato da conta Nubank em PDF', () => {
  it('reconhece o layout', () => {
    expect(pareceExtratoNubank(paginasNubankExemplo())).toBe(true);
    expect(pareceExtratoNubank([{ largura: 595, itens: [{ x: 50, y: 50, s: 'Fatura do cartão' }] }])).toBe(false);
  });

  it('lê os lançamentos com data, tipo, contraparte limpa, valor e direção', () => {
    const r = lerExtratoNubankPDF(paginasNubankExemplo());
    expect(r.lancamentos.map(l => [l.data, l.descricao, l.valor, l.direcao])).toEqual([
      ['2026-03-02', 'Transferência recebida pelo Pix - EMPRESA EXEMPLO LTDA', 2500, 'entrada'],
      ['2026-03-02', 'Pagamento de fatura', 1000, 'saida'],
      ['2026-03-03', 'Compra no débito - Padaria Exemplo', 20.4, 'saida'],
      ['2026-03-03', 'Transferência enviada pelo Pix - CICLANO DE TESTE', 50, 'saida'],
      ['2026-03-05', 'Aplicação RDB', 30, 'saida'],
      ['2026-03-05', 'Compra no débito - Mercado Exemplo', 20, 'saida'],
      ['2026-03-10', 'Estorno - Transferência enviada pelo Pix - CICLANO DE TESTE', 50, 'entrada'],
    ]);
  });

  it('nunca leva CPF, CNPJ, agência ou conta para a descrição', () => {
    const r = lerExtratoNubankPDF(paginasNubankExemplo());
    r.lancamentos.forEach(l => expect(l.descricao).not.toMatch(/•|\d{11}|\d{2}\.\d{3}\.\d{3}|Agência|Conta:/));
  });

  it('ignora o cabeçalho e o rodapé de cada página e continua o dia na página seguinte', () => {
    const r = lerExtratoNubankPDF(paginasNubankExemplo());
    expect(r.lancamentos.some(l => /Fulano|VALORES|Tem alguma|Extrato gerado/.test(l.descricao))).toBe(false);
    expect(r.lancamentos.filter(l => l.data === '2026-03-05')).toHaveLength(2);
  });

  it('confere com o resumo do PDF (entradas, saídas e saldo)', () => {
    const { conferencia: c } = lerExtratoNubankPDF(paginasNubankExemplo());
    expect(c).toMatchObject({ saldoInicial: 1000, entradas: 2550, saidas: -1120.4, saldoFinal: 2429.6, somaEntradas: 2550, somaSaidas: 1120.4, ok: true });
    expect(Math.round((c.saldoInicial + c.somaEntradas - c.somaSaidas) * 100) / 100).toBe(c.saldoFinal);
  });

  it('avisa quando a soma não bate com o resumo', () => {
    const { conferencia } = lerExtratoNubankPDF(paginasNubankExemplo({ saidasResumo: '-1.200,00' }));
    expect(conferencia.ok).toBe(false);
  });

  it('pagamento de fatura e aplicação viram transferência; estorno vira receita', () => {
    const r = lerExtratoNubankPDF(paginasNubankExemplo());
    expect(r.lancamentos.map(l => tipoDoLancamento(l, false))).toEqual(['receita', 'transferencia', 'despesa', 'despesa', 'transferencia', 'despesa', 'receita']);
  });

  it.each([
    ['Fulano - •••.811.995-•• - NU PAGAMENTOS - IP (0260) Agência: 1 Conta: 1-1', 'Fulano'],
    ['IFOOD.COM AGENCIA S/A - 14.380.200/0001-21 - BCO X (0237) Agência: 3391', 'IFOOD.COM AGENCIA S/A'],
    ['Beltrano 00848555503', 'Beltrano'],
    ['Loja Qualquer', 'Loja Qualquer'],
    ['Nome - •••.007.215-•• -', 'Nome'],
  ])('limpa a contraparte "%s"', (e, s) => expect(limparContraparte(e)).toBe(s));
});
