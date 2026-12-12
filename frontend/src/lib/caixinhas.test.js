import { describe, it, expect } from 'vitest';
import { caixinhasDosExtratos, valoresDaCaixinha, ehRendimento, rendimentoDaCaixinha } from './caixinhas';

const G = '🐷 Guardado no Cofrinho', R = '🐷 Resgate do Cofrinho';
const c = (o) => ({ status: 'paga', tipo_transacao: 'transferencia', ...o });

describe('cofrinhos e rendimentos por banco', () => {
  const lanc = [
    c({ banco: 'Itaú', categoria: G, valor: 1000, vencimento: '2026-11-02' }),
    c({ banco: 'Itaú', categoria: G, valor: 500, vencimento: '2026-12-02' }),
    c({ banco: 'Itaú', categoria: R, valor: 300, vencimento: '2026-12-10' }),
    c({ banco: 'Itaú', tipo_transacao: 'receita', categoria: '📈 Rendimentos / Investimentos', descricao: 'REND PAGO APLIC AUT MAIS', valor: 1.25, vencimento: '2026-12-01' }),
    c({ banco: 'Nubank', categoria: R, valor: 80, vencimento: '2026-12-05' }),
    c({ banco: 'Itaú', categoria: G, valor: 999, vencimento: '2026-12-20', status: 'pendente' }), // programado: não conta
    c({ banco: 'Itaú', tipo_transacao: 'despesa', categoria: '🛒 Supermercado', valor: 50, vencimento: '2026-12-03' }),
    c({ categoria: G, valor: 10, vencimento: '2026-12-04' }), // sem banco
  ];
  it('soma guardado, resgatado e rendimentos de cada banco, com o mês a mês', () => {
    const [itau, ...resto] = caixinhasDosExtratos(lanc);
    expect(itau).toMatchObject({ banco: 'Itaú', guardado: 1500, resgatado: 300, rendimentos: 1.25, liquido: 1200, saldoEstimado: 1200, qtd: 4, primeira: '2026-11-02', ultima: '2026-12-10', temCofrinho: true });
    expect(itau.meses.map(m => [m.mes, m.guardado, m.resgatado, m.rendimentos])).toEqual([['2026-12', 500, 300, 1.25], ['2026-11', 1000, 0, 0]]);
    expect(resto.map(r => [r.banco, r.liquido, r.identificado])).toEqual([['Nubank', -80, true], ['Banco não identificado', 10, false]]);
  });
  it('valores para criar a caixinha: o que entrou líquido, nunca negativo', () => {
    expect(valoresDaCaixinha({ liquido: -80 })).toEqual({ valor_investido: 0, valor_atual: 0 });
    expect(valoresDaCaixinha({ liquido: 1200 })).toEqual({ valor_investido: 1200, valor_atual: 1200 });
  });

  it('o caso do Itaú: saldo informado mostra o rendimento do cofrinho, e atualizar pelo extrato não apaga esse rendimento', () => {
    const ligada = { valor_investido: 10742.08, valor_atual: 11478.76 };
    expect(rendimentoDaCaixinha(ligada)).toEqual({ valor: 736.68, pct: 6.9 });
    // novo extrato: guardou mais 500
    expect(valoresDaCaixinha({ liquido: 11242.08 }, ligada)).toEqual({ valor_investido: 11242.08, valor_atual: 11978.76 });
    // resgatou tudo além do rendimento
    expect(valoresDaCaixinha({ liquido: -1000 }, ligada)).toEqual({ valor_investido: 0, valor_atual: 736.68 });
  });

  it('rendimento: categoria ou texto, só em receita', () => {
    expect(ehRendimento(c({ tipo_transacao: 'receita', descricao: 'Rendimento caixinha' }))).toBe(true);
    expect(ehRendimento(c({ tipo_transacao: 'receita', descricao: 'Salário' }))).toBe(false);
    expect(ehRendimento(c({ tipo_transacao: 'despesa', descricao: 'juros cheque especial' }))).toBe(false);
  });
});
