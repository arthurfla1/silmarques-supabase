import { describe, it, expect } from 'vitest';
import {
  bateNaBusca, aplicarFiltros, FILTROS_VAZIOS, filtrosAtivos, chaveDoGrupo, agruparParecidos,
  textoDaRegra, pegaPelaRegra, regraBate, alteracaoParaNatureza, naturezaEditavel, tipoDaNatureza,
} from './criterios';

const c = (o) => ({ id: Math.random().toString(36).slice(2), valor: 10, status: 'paga', tipo_transacao: 'despesa', categoria: '✨ Outros', vencimento: '2026-12-01', ...o });

describe('busca', () => {
  const x = c({ descricao: 'PAGAMENTO DE PIX QR CODE - Padaria São João', categoria: '🥖 Padaria', valor: 1287.91, banco: 'Itaú', forma: 'Pix' });
  it.each([
    ['padaria', true], ['sao joao', true], ['PIX itau', true], ['1287,91', true], ['1.287,91', true], ['1287', true],
    ['mercado', false], ['12,00', false], ['pix mercado', false],
  ])('"%s" -> %s', (termo, esperado) => expect(bateNaBusca(x, termo)).toBe(esperado));
});

describe('filtros', () => {
  const lista = [
    c({ descricao: 'A', valor: 50, banco: 'Itaú', origem_importacao: 'pdf', categoria_confirmada: false, vencimento: '2026-12-03' }),
    c({ descricao: 'B', valor: 500, tipo_transacao: 'receita', categoria: '💰 Salário', vencimento: '2026-12-01' }),
    c({ descricao: 'C', valor: 5, status: 'pendente', vencimento: '2000-01-01' }),
  ];
  it('combina natureza, valor, origem e revisar; ordena', () => {
    expect(aplicarFiltros(lista, { ...FILTROS_VAZIOS, natureza: 'despesa' }).map(x => x.descricao)).toEqual(['A', 'C']);
    expect(aplicarFiltros(lista, { ...FILTROS_VAZIOS, valorMin: '10', valorMax: '100' }).map(x => x.descricao)).toEqual(['A']);
    expect(aplicarFiltros(lista, { ...FILTROS_VAZIOS, origem: 'manual' }).map(x => x.descricao)).toEqual(['B', 'C']);
    expect(aplicarFiltros(lista, { ...FILTROS_VAZIOS, revisar: true }).map(x => x.descricao)).toEqual(['A']);
    expect(aplicarFiltros(lista, { ...FILTROS_VAZIOS, situacao: 'atrasado' }).map(x => x.descricao)).toEqual(['C']);
    expect(aplicarFiltros(lista, { ...FILTROS_VAZIOS, ordem: 'valor_desc' }).map(x => x.descricao)).toEqual(['B', 'A', 'C']);
    expect(filtrosAtivos({ ...FILTROS_VAZIOS, natureza: 'receita', banco: 'Itaú', revisar: true })).toBe(3);
  });
});

describe('agrupar parecidos', () => {
  it('ignora números; "começo" junta Pix de pessoas diferentes', () => {
    expect(chaveDoGrupo('IFOOD *PEDIDO 12345')).toBe(chaveDoGrupo('IFOOD *PEDIDO 99'));
    expect(chaveDoGrupo('PAGAMENTO DE PIX QR CODE - ROSANA DA SILVA', 'inicio')).toBe('pagamento de pix qr code');
    const g = agruparParecidos([
      c({ descricao: 'PAGAMENTO DE PIX QR CODE - ROSANA', valor: 30 }),
      c({ descricao: 'PAGAMENTO DE PIX QR CODE - LAYS', valor: 60, categoria: '🛒 Supermercado', categoria_confirmada: false }),
      c({ descricao: 'PIX RECEBIDO - ROBSON', tipo_transacao: 'receita', valor: 10 }),
    ], 'inicio');
    expect(g[0]).toMatchObject({ chave: 'pagamento de pix qr code', total: 90, natureza: 'despesa', misturado: true, revisar: 1 });
    expect(g[0].itens).toHaveLength(2);
  });
});

describe('regras', () => {
  it('texto sugerido = começo em comum, sem pontuação', () => {
    expect(textoDaRegra(['RESGATE - COFRINHOS'])).toBe('resgate cofrinhos');
    expect(textoDaRegra(['PAGAMENTO DE PIX QR CODE - ROSANA', 'PAGAMENTO DE PIX QR CODE - LAYS'])).toBe('pagamento de pix qr code');
  });
  it('compara sem acento nem pontuação', () => {
    expect(regraBate('resgate cofrinhos', 'ENTRADA - RESGATE COFRINHOS')).toBe(true);
    expect(regraBate('saida aplicacao', 'SAÍDA - APLICAÇÃO COFRINHOS')).toBe(true);
    expect(regraBate('ab', 'ABC')).toBe(false); // texto curto demais não vira regra
    expect(pegaPelaRegra([c({ descricao: 'Uber trip' }), c({ descricao: 'IFOOD' })], 'uber')).toHaveLength(1);
  });
});

describe('natureza escolhida -> o que é gravado', () => {
  it.each([
    ['despesa', '🛒 Supermercado', { tipo_transacao: 'despesa', categoria: '🛒 Supermercado', natureza_custo: 'variavel' }],
    ['receita', null, { tipo_transacao: 'receita', categoria: '✨ Outras Receitas', natureza_custo: null }],
    ['guardado', null, { tipo_transacao: 'transferencia', categoria: '🐷 Guardado no Cofrinho' }],
    ['resgate', '🛒 Supermercado', { tipo_transacao: 'transferencia', categoria: '🐷 Resgate do Cofrinho' }],
    ['movimentacao', null, { tipo_transacao: 'transferencia', categoria: '🔄 Transferência' }],
  ])('%s', (k, cat, esperado) => {
    expect(alteracaoParaNatureza(k, cat, { categoria: '✨ Outros' })).toMatchObject({ ...esperado, categoria_confirmada: true });
  });
  it('ida e volta', () => {
    expect(naturezaEditavel(c({ tipo_transacao: 'transferencia', categoria: '🐷 Resgate do Cofrinho' }))).toBe('resgate');
    expect(tipoDaNatureza('guardado')).toBe('transferencia');
    expect(tipoDaNatureza('receita')).toBe('receita');
  });
});

import { intervaloDoPeriodo, filtrarPorPeriodo, mesesComLancamentos, rotuloDoIntervalo, nomeDoMes } from './criterios';

describe('filtro de data do histórico', () => {
  const hoje = new Date(2026, 11, 12); // 12/12/2026
  it.each([
    ['mes', '2026-12-01', '2026-12-31'],
    ['mes_anterior', '2026-11-01', '2026-11-30'],
    ['30d', '2026-11-13', '2026-12-12'],
    ['3m', '2026-10-01', '2026-12-31'],
    ['ano', '2026-01-01', '2026-12-31'],
    ['m:2026-02', '2026-02-01', '2026-02-28'],
    ['m:2024-02', '2024-02-01', '2024-02-29'], // bissexto
    ['todos', null, null],
  ])('%s', (p, inicio, fim) => expect(intervaloDoPeriodo(p, {}, hoje)).toEqual({ inicio, fim }));

  it('datas escolhidas (podendo deixar uma ponta aberta)', () => {
    expect(intervaloDoPeriodo('custom', { inicio: '2026-11-05', fim: '2026-11-20' }, hoje)).toEqual({ inicio: '2026-11-05', fim: '2026-11-20' });
    expect(intervaloDoPeriodo('custom', { inicio: '2026-11-05' }, hoje)).toEqual({ inicio: '2026-11-05', fim: null });
  });

  it('filtra pelas pontas (incluídas) e lista os meses com lançamentos', () => {
    const l = [{ vencimento: '2026-11-04' }, { vencimento: '2026-11-05' }, { vencimento: '2026-11-20' }, { vencimento: '2026-11-21' }, { vencimento: '2025-01-10' }];
    expect(filtrarPorPeriodo(l, { inicio: '2026-11-05', fim: '2026-11-20' }).map(c => c.vencimento)).toEqual(['2026-11-05', '2026-11-20']);
    expect(filtrarPorPeriodo(l, { inicio: null, fim: null })).toHaveLength(5);
    expect(mesesComLancamentos(l)).toEqual(['2026-11', '2025-01']);
    expect(nomeDoMes('2026-11')).toBe('nov/2026');
  });

  it('rótulo do intervalo', () => {
    expect(rotuloDoIntervalo({ inicio: '2026-12-01', fim: '2026-12-31' })).toBe('01/12/2026 a 31/12/2026');
    expect(rotuloDoIntervalo({ inicio: '2026-12-01', fim: null })).toBe('a partir de 01/12/2026');
    expect(rotuloDoIntervalo({ inicio: null, fim: null })).toBe('todo o período');
  });
});
