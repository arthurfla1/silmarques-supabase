import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fmtDate, fmtMoney, todayStr, addDays, daysUntil, clamp, downloadCSV,
  CONTA_CATEGORIAS, RECEITA_CATEGORIAS, CAR_BRANDS, CARTOES_BANCOS, CARTOES_BANDEIRAS, CARTOES_ACABAMENTOS, VISIBILIDADE_OPCOES, PERMISSOES,
} from './constants';

describe('formatação', () => {
  it('fmtDate converte AAAA-MM-DD para DD/MM/AAAA sem erro de fuso', () => {
    expect(fmtDate('2026-01-01')).toBe('01/01/2026');
    expect(fmtDate('2026-12-31')).toBe('31/12/2026');
  });
  it('fmtDate devolve travessão quando não há data', () => {
    expect(fmtDate(null)).toBe('—');
    expect(fmtDate('')).toBe('—');
    expect(fmtDate(undefined)).toBe('—');
  });
  it('fmtMoney formata em reais', () => {
    const norm = (s) => s.replace(/\s/g, ' ');
    expect(norm(fmtMoney(1234.5))).toBe('R$ 1.234,50');
    expect(norm(fmtMoney(0))).toBe('R$ 0,00');
    expect(norm(fmtMoney('99.9'))).toBe('R$ 99,90');
  });
  it('fmtMoney trata valores inválidos como zero', () => {
    const norm = (s) => s.replace(/\s/g, ' ');
    expect(norm(fmtMoney(null))).toBe('R$ 0,00');
    expect(norm(fmtMoney('abc'))).toBe('R$ 0,00');
    expect(norm(fmtMoney(undefined))).toBe('R$ 0,00');
  });
  it('fmtMoney mostra negativos', () => {
    expect(fmtMoney(-10)).toContain('10,00');
    expect(fmtMoney(-10)).toContain('-');
  });
});

describe('datas', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
  });

  it('todayStr devolve a data de hoje em AAAA-MM-DD', () => {
    expect(todayStr()).toBe('2026-12-11');
  });
  it('addDays soma e subtrai dias, inclusive virando o ano', () => {
    expect(addDays(1)).toBe('2026-12-12');
    expect(addDays(-11)).toBe('2026-11-30');
    expect(addDays(21)).toBe('2027-01-01');
  });
  it('daysUntil conta dias até a data (negativo = já passou)', () => {
    expect(daysUntil('2026-12-11')).toBe(0);
    expect(daysUntil('2026-12-14')).toBe(3);
    expect(daysUntil('2026-12-01')).toBe(-10);
    expect(daysUntil(null)).toBeNull();
  });

  it('todayStr às 22h30 (horário local) ainda deve ser hoje', () => {
    vi.setSystemTime(new Date('2026-12-12T01:30:00Z')); // 11/12 22:30 em Fortaleza
    expect(todayStr()).toBe('2026-12-11');
  });

  it('addDays às 23h (horário local) conta a partir de hoje, não de amanhã', () => {
    vi.setSystemTime(new Date('2026-12-12T02:00:00Z')); // 11/12 23:00 em Fortaleza
    expect(addDays(0)).toBe('2026-12-11');
    expect(addDays(1)).toBe('2026-12-12');
    expect(daysUntil('2026-12-11')).toBe(0);
  });
});

describe('clamp', () => {
  it('limita o valor ao intervalo', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(99, 0, 10)).toBe(10);
  });
});

describe('listas fixas', () => {
  it('categorias de contas e receitas não têm repetidas', () => {
    expect(new Set(CONTA_CATEGORIAS).size).toBe(CONTA_CATEGORIAS.length);
    expect(new Set(RECEITA_CATEGORIAS).size).toBe(RECEITA_CATEGORIAS.length);
  });
  it('toda marca de carro tem pelo menos um modelo', () => {
    Object.entries(CAR_BRANDS).forEach(([marca, modelos]) => {
      expect(modelos.length, marca).toBeGreaterThan(0);
    });
  });
  it('bancos de cartão: nomes únicos, separados por país e "Outro" por último', () => {
    const nomes = CARTOES_BANCOS.map(b => b.nome);
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(nomes.at(-1)).toBe('Outro');
    CARTOES_BANCOS.forEach(b => expect(['Brasil', 'Exterior', 'Outro']).toContain(b.pais));
    // Os nomes antigos continuam existindo (cartões já cadastrados usam eles)
    ['Nubank', 'Banco do Brasil', 'Itaú', 'C6 Bank', 'Bradesco', 'Santander', 'Caixa', 'Inter', 'XP', 'BTG Pactual'].forEach(n => expect(nomes).toContain(n));
  });
  it('linhas dos bancos: nome e bandeira, sem repetir, e acabamento/cor válidos', () => {
    const comLinhas = CARTOES_BANCOS.filter(b => b.linhas);
    expect(comLinhas.length).toBeGreaterThanOrEqual(11);
    const acabamentos = CARTOES_ACABAMENTOS.map(a => a.valor);
    comLinhas.forEach(b => {
      const nomes = b.linhas.map(l => l.nome);
      expect(new Set(nomes).size).toBe(nomes.length);
      b.linhas.forEach(l => {
        expect(l.nome).toBeTruthy();
        expect(l.bandeira).toBeTruthy();
        if (l.acabamento) expect(acabamentos).toContain(l.acabamento);
        if (l.cor) expect(l.cor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      });
    });
  });
  it('acabamentos batem com o CHECK da migration 016', () => {
    expect(CARTOES_ACABAMENTOS.map(a => a.valor)).toEqual(['padrao', 'gold', 'platinum', 'black', 'metal']);
    expect(CARTOES_BANDEIRAS).toContain('Elo');
  });
  it('todo banco de cartão tem nome, cor hex e bandeira', () => {
    CARTOES_BANCOS.forEach(b => {
      expect(b.nome).toBeTruthy();
      expect(b.cor).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(b.bandeira).toBeTruthy();
    });
  });
  it('visibilidade e permissões batem com o que o banco aceita (CHECK das migrations)', () => {
    expect(VISIBILIDADE_OPCOES).toEqual(['Geral', 'Individual']);
    expect(PERMISSOES).toEqual(['Administrador', 'Morador', 'Colaborador']);
  });
});

describe('downloadCSV', () => {
  it('gera CSV com cabeçalho, aspas escapadas e dispara o download', async () => {
    let blob;
    const spy = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { blob = b; return 'blob:x'; });
    downloadCSV([{ nome: 'Arroz "Tipo 1"', qtd: 2 }, { nome: 'Feijão', qtd: null }], 'estoque.csv');
    const text = await blob.text();
    expect(text).toBe('nome,qtd\n"Arroz ""Tipo 1""","2"\n"Feijão",""');
    spy.mockRestore();
  });
  it('não faz nada com lista vazia', () => {
    const spy = vi.spyOn(URL, 'createObjectURL');
    downloadCSV([], 'x.csv');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
