import { describe, it, expect } from 'vitest';
import { naturezaDe, situacaoDe, acaoDeMarcar, totaisPorNatureza } from './constants';

const G = '🐷 Guardado no Cofrinho', R = '🐷 Resgate do Cofrinho';
const c = (o) => ({ valor: 100, status: 'paga', tipo_transacao: 'despesa', categoria: 'X', ...o });

describe('natureza financeira de cada lançamento', () => {
  it.each([
    [{ tipo_transacao: 'despesa' }, 'despesa'],
    [{ tipo_transacao: 'receita', categoria: '💰 Salário' }, 'receita'],
    [{ tipo_transacao: 'transferencia', categoria: '🔄 Transferência' }, 'movimentacao'],
    [{ tipo_transacao: 'transferencia', categoria: G }, 'reserva'],
    [{ tipo_transacao: 'transferencia', categoria: R }, 'reserva'],
    [{ tipo_transacao: undefined }, 'despesa'], // contas antigas sem tipo = conta a pagar
  ])('%o -> %s', (o, esperado) => expect(naturezaDe(c(o))).toBe(esperado));
});

describe('situação com a palavra certa', () => {
  it.each([
    // natureza          status      dias   rótulo esperado
    ['despesa',      'paga',     -5, 'Paga'],
    ['despesa',      'pendente', 10, 'A pagar'],
    ['despesa',      'pendente',  2, 'Vence em breve'],
    ['despesa',      'pendente', -1, 'Vencida'],
    ['receita',      'paga',     -5, 'Recebida'],
    ['receita',      'pendente',  5, 'A receber'],
    ['receita',      'pendente', -2, 'Atrasada'],
    ['transferencia','paga',     -5, 'Realizada'],
    ['transferencia','pendente', -5, 'Agendada'],
  ])('%s %s (%i dias) -> %s', (tipo, status, dias, rotulo) => {
    expect(situacaoDe(c({ tipo_transacao: tipo, status, categoria: tipo === 'transferencia' ? '🔄 Transferência' : 'X' }), dias).rotulo).toBe(rotulo);
  });

  it('salário nunca aparece como "Paga"', () => {
    const s = situacaoDe(c({ tipo_transacao: 'receita', categoria: '💰 Salário', status: 'paga' }), -12);
    expect(s).toMatchObject({ natureza: 'receita', rotulo: 'Recebida', feito: true, alerta: false });
  });

  it('cofrinho: guardado e resgatado, e nunca "vencido"', () => {
    expect(situacaoDe(c({ tipo_transacao: 'transferencia', categoria: G }), -3).rotulo).toBe('Guardado');
    expect(situacaoDe(c({ tipo_transacao: 'transferencia', categoria: R }), -3).rotulo).toBe('Resgatado');
    expect(situacaoDe(c({ tipo_transacao: 'transferencia', categoria: G, status: 'pendente' }), -3)).toMatchObject({ rotulo: 'Programado', alerta: false });
  });

  it('transferência entre contas agendada no passado não vira alerta', () => {
    expect(situacaoDe(c({ tipo_transacao: 'transferencia', categoria: '🔄 Transferência', status: 'pendente' }), -30).alerta).toBe(false);
  });

  it('botão de marcar usa o verbo da natureza', () => {
    expect(acaoDeMarcar(c({ tipo_transacao: 'receita', status: 'pendente' }))).toBe('Marcar como recebida');
    expect(acaoDeMarcar(c({ tipo_transacao: 'despesa', status: 'pendente' }))).toBe('Marcar como paga');
    expect(acaoDeMarcar(c({ tipo_transacao: 'transferencia', categoria: G, status: 'pendente' }))).toBe('Marcar como guardado');
    expect(acaoDeMarcar(c({ tipo_transacao: 'transferencia', categoria: '🔄 Transferência', status: 'pendente' }))).toBe('Marcar como realizada');
  });
});

describe('totais por natureza (o caso da tela: salário somava como "pago")', () => {
  const ontem = '2000-01-01', futuro = '2999-01-01';
  const lanc = [
    c({ tipo_transacao: 'receita', categoria: '💰 Salário', valor: 2196.51, vencimento: ontem }),
    c({ tipo_transacao: 'receita', categoria: '🚀 Renda Extra / Freelance', valor: 300, status: 'pendente', vencimento: futuro }),
    c({ valor: 250, vencimento: ontem }),                         // paga
    c({ valor: 120, status: 'pendente', vencimento: futuro }),    // a pagar
    c({ valor: 80, status: 'pendente', vencimento: ontem }),      // vencida
    c({ tipo_transacao: 'transferencia', categoria: G, valor: 1000, vencimento: ontem }),
    c({ tipo_transacao: 'transferencia', categoria: R, valor: 400, vencimento: ontem }),
    c({ tipo_transacao: 'transferencia', categoria: '🔄 Transferência', valor: 5000, vencimento: ontem }),
    c({ tipo_transacao: 'transferencia', categoria: G, valor: 777, status: 'pendente', vencimento: futuro }), // programado: fora
  ];
  it('separa recebido, pago, vencido e deixa cofrinho e transferência fora do saldo', () => {
    expect(totaisPorNatureza(lanc)).toEqual({
      recebido: 2196.51, aReceber: 300, pago: 250, aPagar: 200, vencido: 80,
      guardado: 1000, resgatado: 400, movimentado: 5000,
      receitas: 2496.51, despesas: 450, saldo: 2046.51,
    });
  });
});
