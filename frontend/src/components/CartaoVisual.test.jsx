import { describe, it, expect } from 'vitest';
import { diasAteDia, melhorDiaCompra, resumoCartao } from './CartaoVisual';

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
