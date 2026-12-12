import { describe, it, expect } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DashboardContasView, datasDoPeriodo } from './DashboardContasView';
import { valorNaFatura, faturaDoCartao, resumoCofrinho } from '../lib/constants';
import { resumoCartao } from '../components/CartaoVisual';

const conta = (o) => ({ id: Math.random().toString(36).slice(2), valor: 100, status: 'paga', tipo_transacao: 'despesa', categoria: 'X', visibilidade: 'Individual', ...o });
const texto = () => document.body.textContent.replace(/\s+/g, ' ');

describe('fatura do cartão (regra única para cartões e dashboard)', () => {
  const c = 'cartao-1';
  const lanc = [
    conta({ cartao_id: c, status: 'pendente', valor: 300 }),                               // compra: soma
    conta({ cartao_id: c, status: 'pendente', valor: 50, tipo_transacao: 'receita' }),     // estorno: desconta
    conta({ cartao_id: c, status: 'pendente', valor: 1000, tipo_transacao: 'transferencia' }), // pagamento da fatura: não entra
    conta({ cartao_id: c, status: 'paga', valor: 999 }),                                   // já paga: não entra
    conta({ cartao_id: 'outro', status: 'pendente', valor: 77 }),
    conta({ status: 'pendente', valor: 88 }),                                              // sem cartão
  ];
  it('compra soma, estorno desconta; transferência, pagas e outros cartões ficam de fora', () => {
    expect(lanc.map(valorNaFatura)).toEqual([300, -50, 0, 0, 77, 0]);
    expect(faturaDoCartao(c, lanc)).toBe(250);
  });
  it('fatura nunca fica negativa', () => {
    expect(faturaDoCartao(c, [conta({ cartao_id: c, status: 'pendente', valor: 40, tipo_transacao: 'receita' })])).toBe(0);
  });
  it('painel do cartão usa a mesma regra: lista compra e estorno, categorias só de compras', () => {
    const r = resumoCartao({ id: c, limite: 1000 }, lanc);
    expect(r.fatura).toBe(250);
    expect(r.disponivel).toBe(750);
    expect(r.pendentes).toHaveLength(2);
    expect(r.categorias).toEqual([['X', 300]]);
  });
});

describe('filtro de período do dashboard', () => {
  const hoje = new Date(2026, 11, 12);
  it.each([
    ['mes_atual', '2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30'],
    ['mes_anterior', '2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31'],
    ['trimestre_atual', '2026-10-01', '2026-12-31', '2026-07-01', '2026-09-30'],
    ['ano_atual', '2026-01-01', '2026-12-31', '2025-01-01', '2025-12-31'],
    ['m:2021-03', '2021-03-01', '2021-03-31', '2021-02-01', '2021-02-28'],
    ['m:2021-01', '2021-01-01', '2021-01-31', '2020-12-01', '2020-12-31'],
    ['a:2021', '2021-01-01', '2021-12-31', '2020-01-01', '2020-12-31'],
  ])('%s', (p, ini, fim, iniAnt, fimAnt) => {
    expect(datasDoPeriodo(p, hoje)).toEqual({ inicio: ini, fim, inicioAnt: iniAnt, fimAnt });
  });
  it('todo o período não tem limite nem comparação', () => {
    expect(datasDoPeriodo('tudo', hoje)).toEqual({ inicio: null, fim: null, inicioAnt: null, fimAnt: null });
  });
});

describe('dashboard com lançamentos antigos (ex.: extratos de 2021 importados)', () => {
  const contas = [
    conta({ vencimento: '2021-03-05', valor: 200, categoria: '🛒 Supermercado' }),
    conta({ vencimento: '2021-03-10', valor: 1000, tipo_transacao: 'receita' }),
    conta({ vencimento: '2021-02-10', valor: 50, categoria: '🛒 Supermercado' }),
    conta({ vencimento: '2021-03-12', valor: 500, tipo_transacao: 'transferencia' }),
  ];
  const props = { contas, allContas: contas, cartoes: [], investimentos: [], allInvestimentos: [] };

  it('abre no mês mais recente com dados (o mês atual está vazio) e mostra os valores', () => {
    render(<DashboardContasView {...props} />);
    expect(screen.getByLabelText('Período')).toHaveValue('m:2021-03');
    expect(texto()).toContain('ReceitasR$ 1.000,00');
    expect(texto()).toContain('Despesas TotaisR$ 200,00'); // transferência não entra
    expect(texto()).toContain('Saldo LíquidoR$ 800,00');
  });

  it('o filtro lista os meses e anos que têm lançamentos, e "Todo o período" soma tudo', () => {
    render(<DashboardContasView {...props} />);
    const sel = screen.getByLabelText('Período');
    expect(within(sel).getByRole('option', { name: 'Mar/2021' })).toBeInTheDocument();
    expect(within(sel).getByRole('option', { name: 'Fev/2021' })).toBeInTheDocument();
    expect(within(sel).getByRole('option', { name: 'Ano 2021' })).toBeInTheDocument();
    fireEvent.change(sel, { target: { value: 'tudo' } });
    expect(texto()).toContain('Despesas TotaisR$ 250,00');
    fireEvent.change(sel, { target: { value: 'm:2021-02' } });
    expect(texto()).toContain('Despesas TotaisR$ 50,00');
  });

  it('limite disponível desconta só a fatura em aberto (não as receitas nem o extrato da conta)', () => {
    const cartao = { id: 'k', nome: 'Nubank', limite: 3000 };
    const lanc = [
      conta({ vencimento: '2021-03-01', cartao_id: 'k', status: 'pendente', valor: 400 }),
      conta({ vencimento: '2021-03-02', cartao_id: 'k', status: 'pendente', valor: 13000, tipo_transacao: 'receita' }),
    ];
    render(<DashboardContasView {...props} contas={lanc} allContas={lanc} cartoes={[cartao]} />);
    expect(texto()).toContain('Disponível: R$ 3.000,00'); // receita maior que a compra: fatura 0, nunca negativa
  });
});

describe('tema (modo claro e escuro)', () => {
  it('toda cor var(--sm-...) usada nas telas existe no tema', () => {
    const tema = readFileSync(join(__dirname, '../theme.css'), 'utf8');
    const definidas = new Set([...tema.matchAll(/(--sm-[a-z-]+)\s*:/g)].map(m => m[1]));
    const arquivos = [];
    const varrer = (d) => readdirSync(d).forEach(f => {
      const p = join(d, f);
      if (statSync(p).isDirectory()) varrer(p);
      else if (/\.jsx?$/.test(f) && !/\.test\./.test(f)) arquivos.push(p);
    });
    varrer(join(__dirname, '..'));
    const faltando = [];
    for (const a of arquivos) {
      for (const m of readFileSync(a, 'utf8').matchAll(/var\((--sm-[a-z-]+)/g)) if (!definidas.has(m[1])) faltando.push(`${a.split('/src/')[1]}: ${m[1]}`);
    }
    expect(faltando).toEqual([]);
  });
});

describe('cofrinhos no dashboard', () => {
  const G = '🐷 Guardado no Cofrinho', R = '🐷 Resgate do Cofrinho';
  const lanc = [
    conta({ vencimento: '2026-11-01', valor: 500, tipo_transacao: 'transferencia', categoria: G }),
    conta({ vencimento: '2026-11-03', valor: 300, tipo_transacao: 'transferencia', categoria: G }),
    conta({ vencimento: '2026-11-10', valor: 120.5, tipo_transacao: 'transferencia', categoria: R }),
    conta({ vencimento: '2026-11-12', valor: 80, tipo_transacao: 'despesa', categoria: '🛒 Supermercado' }),
    conta({ vencimento: '2026-11-15', valor: 1000, tipo_transacao: 'receita', categoria: '💰 Salário' }),
  ];
  it('resumo: guardado, resgatado e o que ficou', () => {
    expect(resumoCofrinho(lanc)).toEqual({ guardado: 800, resgatado: 120.5, liquido: 679.5, qtd: 3 });
  });
  it('mostra o quadro do cofrinho e não mistura com receitas e despesas', () => {
    render(<DashboardContasView contas={lanc} allContas={lanc} cartoes={[]} investimentos={[]} allInvestimentos={[]} />);
    const q = screen.getByTestId('resumo-cofrinho').textContent.replace(/\s+/g, ' ');
    expect(q).toContain('GuardadoR$ 800,00');
    expect(q).toContain('ResgatadoR$ 120,50');
    expect(q).toContain('Ficou guardadoR$ 679,50');
    expect(texto()).toContain('Despesas TotaisR$ 80,00');
    expect(texto()).toContain('ReceitasR$ 1.000,00');
  });
  it('sem movimentação de cofrinho, o quadro não aparece', () => {
    render(<DashboardContasView contas={lanc.slice(3)} allContas={lanc.slice(3)} cartoes={[]} investimentos={[]} allInvestimentos={[]} />);
    expect(screen.queryByTestId('resumo-cofrinho')).toBeNull();
  });
});

describe('KPIs do dashboard de contas', () => {
  const G = '🐷 Guardado no Cofrinho';
  const lanc = [
    conta({ vencimento: '2021-03-05', valor: 2000, tipo_transacao: 'receita', categoria: '💰 Salário' }),
    conta({ vencimento: '2021-03-06', valor: 500, tipo_transacao: 'receita', categoria: '🚀 Renda Extra / Freelance', status: 'pendente' }),
    conta({ vencimento: '2021-03-07', valor: 600 }),
    conta({ vencimento: '2021-03-08', valor: 100, status: 'pendente' }),           // a pagar, já vencida
    conta({ vencimento: '2021-03-09', valor: 400, tipo_transacao: 'transferencia', categoria: G }),
    conta({ vencimento: '2021-02-05', valor: 1000, tipo_transacao: 'receita', categoria: '💰 Salário' }),
    conta({ vencimento: '2021-02-07', valor: 1400 }),
  ];
  it('receitas com recebido/a receber, variação vs mês anterior, % guardado e vencido', () => {
    render(<DashboardContasView contas={lanc} allContas={lanc} cartoes={[]} investimentos={[]} allInvestimentos={[]} />);
    const k = screen.getByTestId('kpis-contas').textContent.replace(/\s+/g, ' ');
    expect(k).toContain('ReceitasR$ 2.500,00');
    expect(k).toContain('Recebido R$ 2.000,00 · A receber R$ 500,00');
    expect(k).toContain('▲ 150% vs período anterior');      // receitas 1000 -> 2500
    expect(k).toContain('Despesas TotaisR$ 700,00');
    expect(k).toContain('▼ 50% vs período anterior');       // despesas 1400 -> 700
    expect(k).toContain('Guardou 20% do que recebeu');      // 400 de 2000 recebidos
    expect(k).toContain('A pagarR$ 100,00');
    expect(k).toContain('Vencido: R$ 100,00');
  });
});
