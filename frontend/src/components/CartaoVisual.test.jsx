import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { diasAteDia, melhorDiaCompra, resumoCartao, pagamentosDaFatura, CartaoDetalhes } from './CartaoVisual';

describe('cálculos do cartão', () => {
  const hoje = new Date(2026, 11, 11); // 11/12/2026

  it('diasAteDia conta até o dia neste mês ou no próximo', () => {
    expect(diasAteDia(15, hoje)).toBe(4);
    expect(diasAteDia(11, hoje)).toBe(0);
    expect(diasAteDia(5, hoje)).toBe(25);   // 05/01/2027
    expect(diasAteDia(null, hoje)).toBeNull();
  });

  it('diasAteDia usa o último dia quando o mês é mais curto', () => {
    expect(diasAteDia(31, new Date(2027, 1, 10))).toBe(18); // 28/02/2027
  });

  it('melhor dia de compra é o dia seguinte ao fechamento', () => {
    expect(melhorDiaCompra(3)).toBe(4);
    expect(melhorDiaCompra(31)).toBe(1);
  });

  it('resumoCartao separa fatura aberta, categorias e faturas pagas por mês', () => {
    const cartao = { id: 'c1', limite: 1000 };
    const contas = [
      { id: 1, cartao_id: 'c1', status: 'pendente', valor: 300, categoria: 'Mercado', vencimento: '2026-12-10' },
      { id: 2, cartao_id: 'c1', status: 'pendente', valor: 100, categoria: 'Mercado', vencimento: '2026-12-05' },
      { id: 3, cartao_id: 'c1', status: 'pendente', valor: 50, categoria: 'Lazer', vencimento: '2026-12-08' },
      { id: 4, cartao_id: 'c1', status: 'paga', valor: 700, vencimento: '2026-11-10' },
      { id: 5, cartao_id: 'c1', status: 'paga', valor: 20, vencimento: '2026-11-02' },
      { id: 6, cartao_id: 'outro', status: 'pendente', valor: 999 },
    ];
    const r = resumoCartao(cartao, contas);
    expect(r.fatura).toBe(450);
    expect(r.disponivel).toBe(550);
    expect(r.pctUsado).toBe(45);
    expect(r.pendentes.map(c => c.id)).toEqual([1, 3, 2]);
    expect(r.categorias).toEqual([['Mercado', 400], ['Lazer', 50]]);
    expect(r.anteriores).toEqual([['2026-11', 720]]);
  });

  it('resumoCartao não passa de 100% nem fica com disponível negativo', () => {
    const r = resumoCartao({ id: 'c', limite: 100 }, [{ id: 1, cartao_id: 'c', status: 'pendente', valor: 250 }]);
    expect(r.pctUsado).toBe(100);
    expect(r.disponivel).toBe(0);
  });
});

import { linhaDoCartao } from './CartaoVisual';
describe('linha do cartão', () => {
  it('acha a linha pelo banco e pelo nome; banco ou linha desconhecidos dão null', () => {
    expect(linhaDoCartao({ banco: 'Itaú', linha: 'The One' })).toMatchObject({ bandeira: 'Mastercard Black', acabamento: 'metal' });
    expect(linhaDoCartao({ banco: 'Itaú', linha: 'Inventada' })).toBeNull();
    expect(linhaDoCartao({ banco: 'Wise', linha: 'Qualquer' })).toBeNull();
    expect(linhaDoCartao({ banco: 'Nubank' })).toBeNull();
  });
});

describe('pagamentos da fatura achados no extrato da conta', () => {
  const itau = { id: 'k-itau', nome: 'Itaú Click', banco: 'Itaú', limite: 8000, dia_fechamento: 3, dia_vencimento: 10 };
  const nubank = { id: 'k-nu', nome: 'Arthur Nubank', banco: 'Nubank', limite: 3000, dia_fechamento: 27, dia_vencimento: 1 };
  const conta = (o) => ({ id: Math.random().toString(36).slice(2), status: 'paga', tipo_transacao: 'despesa', categoria: '✨ Outros', ...o });
  const extrato = [
    conta({ descricao: 'PAGAMENTO DE PIX QR CODE - ITAU UNIBANCO HOLDING S A', valor: 1287.91, vencimento: '2026-12-05', banco: 'Itaú' }),
    conta({ descricao: 'PAGAMENTO DE PIX QR CODE - ITAU UNIBANCO HOLDING S A', valor: 900, vencimento: '2026-11-05', banco: 'Itaú' }),
    conta({ descricao: 'Pagamento de fatura', valor: 450, vencimento: '2026-11-02', banco: 'Nubank', tipo_transacao: 'transferencia', categoria: '🔄 Transferência' }),
    conta({ descricao: 'REND PAGO APLIC AUT MAIS', valor: 0.5, vencimento: '2026-11-03', banco: 'Itaú', tipo_transacao: 'receita' }),
    conta({ descricao: 'SAÍDA - APLICACAO COFRINHOS', valor: 500, vencimento: '2026-11-04', banco: 'Itaú', tipo_transacao: 'transferencia', categoria: '🐷 Guardado no Cofrinho' }),
    conta({ descricao: 'PIX RECEBIDO ITAU UNIBANCO', valor: 50, vencimento: '2026-11-06', tipo_transacao: 'receita' }),
    conta({ descricao: 'Pagamento de fatura', valor: 999, vencimento: '2026-11-02', banco: 'Inter' }), // de outro banco
    conta({ descricao: 'Compra Itaú', valor: 70, vencimento: '2026-11-07', cartao_id: 'k-itau' }), // do próprio cartão
  ];

  it('acha os pagamentos do Itaú pela descrição e o do Nubank pelo "Pagamento de fatura" no extrato Nubank', () => {
    expect(pagamentosDaFatura(itau, extrato).map(c => c.valor)).toEqual([1287.91, 900]);
    expect(pagamentosDaFatura(nubank, extrato).map(c => c.valor)).toEqual([450]);
    expect(pagamentosDaFatura({ ...itau, banco: 'Outro' }, extrato)).toEqual([]);
  });

  it('resumo: média paga, último pagamento e se já tem fatura importada', () => {
    const r = resumoCartao(itau, extrato);
    expect(r.mesesPagos).toEqual([['2026-12', 1287.91], ['2026-11', 900]]);
    expect(r.mediaPaga).toBe(1093.96);
    expect(r.ultimoPagamento.valor).toBe(1287.91);
    expect(r.temFaturaImportada).toBe(true);
    expect(resumoCartao(nubank, extrato).temFaturaImportada).toBe(false);
  });

  it('painel sem fatura importada explica e oferece importar a fatura deste cartão', () => {
    const importar = vi.fn();
    render(<CartaoDetalhes cartao={nubank} resumo={resumoCartao(nubank, extrato)} onImportarFatura={importar} onFechar={() => {}} />);
    expect(screen.getByTestId('sem-fatura').textContent).toContain('Nenhuma fatura deste cartão foi importada');
    expect(screen.getByTestId('pagamentos-conta').textContent.replace(/\s+/g, ' ')).toContain('R$ 450,00');
    expect(document.body.textContent).toContain('Último pagamento');
    fireEvent.click(screen.getByRole('button', { name: 'Importar fatura deste cartão' }));
    expect(importar).toHaveBeenCalled();
  });
});
