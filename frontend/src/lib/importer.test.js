import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sb } from '../test/setup';
import { HH } from '../test/fixtures';
import { processarExtratoCSV, parseValor, parseData } from './importer';

// Gemini falso: cada teste define o que a "IA" responde.
const gemini = vi.hoisted(() => ({ resposta: '[]', erro: null, prompts: [] }));
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return {
        generateContent: async (prompt) => {
          gemini.prompts.push(prompt);
          if (gemini.erro) throw new Error(gemini.erro);
          return { response: { text: () => gemini.resposta } };
        },
      };
    }
  },
}));

const csv = (nome, conteudo) => new File([conteudo], nome, { type: 'text/csv' });

// Formato da fatura do cartão Nubank
const CARTAO = `date,title,amount
2026-12-01,Uber *Trip,23
2026-12-02,Padaria Pão Quente,15
2026-12-03,Pagamento recebido,-500
2026-12-04,Estorno Loja X,-40
2026-12-05,Linha sem valor,
`;

// Formato do extrato da conta Nubank
const CONTA = `Data,Valor,Identificador,Descrição
01/12/2026,3000,abc,Transferência recebida - Salário
02/12/2026,-120,def,Pagamento de boleto - Internet
`;

beforeEach(() => {
  gemini.resposta = '[]'; gemini.erro = null; gemini.prompts = [];
  vi.stubEnv('VITE_GEMINI_API_KEY', '');
});
afterEach(() => vi.unstubAllEnvs());

describe('processarExtratoCSV — leitura do arquivo', () => {
  it('registra a importação no banco com nome do arquivo', async () => {
    const r = await processarExtratoCSV(csv('fatura.csv', CARTAO), HH);
    const imp = sb().db.importacoes[0];
    expect(imp).toMatchObject({ household_id: HH, nome_arquivo: 'fatura.csv', tipo_arquivo: 'csv', status: 'processando' });
    expect(r.importacao_id).toBe(imp.id);
  });

  it('cartão: ignora linhas sem valor e classifica tipo de transação', async () => {
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(transacoes.map(t => [t.descricao, t.valor, t.tipo_transacao])).toEqual([
      ['Uber *Trip', 23, 'despesa'],
      ['Padaria Pão Quente', 15, 'despesa'],
      ['Pagamento recebido', 500, 'transferencia'],
      ['Estorno Loja X', 40, 'receita'],
    ]);
  });

  it('conta: valor positivo é receita, negativo é despesa', async () => {
    const { transacoes } = await processarExtratoCSV(csv('c.csv', CONTA), HH);
    expect(transacoes.map(t => [t.valor, t.tipo_transacao])).toEqual([[3000, 'receita'], [120, 'despesa']]);
  });

  it('aceita valor no formato brasileiro 1.234,56', async () => {
    const { transacoes } = await processarExtratoCSV(csv('c.csv', 'Data,Valor,Descrição\n2026-12-01,"-1.234,56",Notebook\n'), HH);
    expect(transacoes[0].valor).toBe(1234.56);
  });

  it('monta a conta com os padrões escolhidos na tela', async () => {
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH, 'Arthur', 'Individual', 'cartao-1');
    expect(transacoes[0]).toMatchObject({
      household_id: HH, vencimento: '2026-12-01', status: 'pendente', forma: 'Cartão',
      responsavel: 'Arthur', visibilidade: 'Individual', cartao_id: 'cartao-1',
      natureza_custo: 'variavel', origem_importacao: 'nubank_csv',
    });
    expect(transacoes[2].natureza_custo).toBeNull(); // transferência não tem natureza de custo
  });

  it('gera hash igual para a mesma transação (base da deduplicação)', async () => {
    const a = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    const b = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(a.transacoes.map(t => t.hash_dedup)).toEqual(b.transacoes.map(t => t.hash_dedup));
    expect(a.transacoes[0].hash_dedup).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(a.transacoes.map(t => t.hash_dedup)).size).toBe(4);
  });

  it('arquivo sem transações válidas devolve lista vazia', async () => {
    const r = await processarExtratoCSV(csv('vazio.csv', 'date,title,amount\n'), HH);
    expect(r.transacoes).toEqual([]);
  });

  it('valor com centavos no formato do Nubank (23.45) é lido como 23,45', async () => {
    const { transacoes } = await processarExtratoCSV(csv('f.csv', 'date,title,amount\n2026-12-01,Uber,23.45\n'), HH);
    expect(transacoes[0].valor).toBe(23.45);
  });

  it('data DD/MM/AAAA do extrato da conta é convertida para AAAA-MM-DD', async () => {
    const { transacoes } = await processarExtratoCSV(csv('c.csv', CONTA), HH);
    expect(transacoes[0].vencimento).toBe('2026-12-01');
  });
});

describe('parseValor / parseData', () => {
  it.each([
    ['23.45', 23.45], ['-23.45', -23.45], ['23', 23], ['1234.5', 1234.5],
    ['1.234,56', 1234.56], ['-1.234,56', -1234.56], ['10,5', 10.5], ['R$ 1.000,00', 1000],
  ])('valor "%s" -> %s', (entrada, esperado) => expect(parseValor(entrada)).toBe(esperado));

  it('valor vazio ou inválido vira NaN (linha é ignorada)', () => {
    expect(parseValor('')).toBeNaN();
    expect(parseValor(undefined)).toBeNaN();
    expect(parseValor('abc')).toBeNaN();
  });

  it.each([
    ['2026-12-01', '2026-12-01'], ['2026-12-01T10:00:00', '2026-12-01'],
    ['01/12/2026', '2026-12-01'], ['1/2/2026', '2026-02-01'], ['05/03/26', '2026-03-05'],
    ['32/01/2026', null], ['01/13/2026', null], ['ontem', null], ['', null], [undefined, null],
  ])('data "%s" -> %s', (entrada, esperado) => expect(parseData(entrada)).toBe(esperado));
});

describe('processarExtratoCSV — classificação de categoria', () => {
  it('regra local (palavra-chave) tem prioridade e já vem confirmada', async () => {
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(transacoes[0]).toMatchObject({ descricao: 'Uber *Trip', categoria: '🚗 Transporte/Combustível', categoria_confirmada: true });
  });

  it('sem chave do Gemini: avisa o usuário e deixa como Outros (não confirmada)', async () => {
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('API Key do Gemini ausente'));
    expect(transacoes[1]).toMatchObject({ categoria: '✨ Outros', categoria_confirmada: false });
  });

  it('com Gemini: manda só o que não tem regra e aplica as categorias na ordem', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    gemini.resposta = '```json\n["padaria","transferencia","Compras Online"]\n```';
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(gemini.prompts).toHaveLength(1);
    expect(gemini.prompts[0]).not.toContain('Uber');
    expect(transacoes.map(t => t.categoria)).toEqual([
      '🚗 Transporte/Combustível', '🥖 Padaria', '🔄 Transferência', '📦 Compras Online',
    ]);
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('Gemini respondendo categoria inventada cai em Outros', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    gemini.resposta = '["xpto","???","outros"]';
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(transacoes.slice(1).map(t => t.categoria)).toEqual(['✨ Outros', '✨ Outros', '✨ Outros']);
  });

  it('Gemini devolvendo texto que não é JSON não quebra a importação', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gemini.resposta = 'Desculpe, não consegui.';
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(transacoes).toHaveLength(4);
    expect(transacoes[1].categoria).toBe('✨ Outros');
  });

  it('Gemini fora do ar: avisa o erro e segue com Outros', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    gemini.erro = 'quota exceeded';
    const { transacoes } = await processarExtratoCSV(csv('f.csv', CARTAO), HH);
    expect(window.alert).toHaveBeenCalledWith('Erro na IA: quota exceeded');
    expect(transacoes).toHaveLength(4);
  });
});
