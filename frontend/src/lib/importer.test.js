import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sb } from '../test/setup';
import { HH } from '../test/fixtures';
import { processarExtratoCSV, processarVariosExtratos, salvarTransacoesImportadas, parseValor, parseData } from './importer';
import { paginasNubankExemplo } from '../test/nubankPdfFixture';

// Ler o PDF de verdade (pdf.js) fica fora destes testes: aqui o "PDF" já vem como texto com posições.
const pdf = vi.hoisted(() => ({ paginas: null, erro: null }));
vi.mock('./extratoPdf', async (original) => ({
  ...(await original()),
  extrairPaginasPdf: async () => { if (pdf.erro) throw new Error(pdf.erro); return pdf.paginas; },
}));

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
  pdf.paginas = null; pdf.erro = null;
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

describe('processarExtratoCSV — vários bancos', () => {
  const BB = `"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"
"03/11/2026","Pix - Enviado","Maria","123","-80,00","Saída"
"04/11/2026","Pagamento de Boleto","ENERGISA SE","456","-210,45","Saída"
`;
  const INTER_CARTAO = `"Data","Lançamento","Categoria","Tipo","Valor"
"01/11/2026","IFOOD *RESTAURANTE","RESTAURANTES","Compra à vista","R$ 54,90"
"03/11/2026","MAGAZINE LUIZA","COMPRAS","Parcela 2 de 10","R$ 199,90"
`;

  it('marca a origem pelo banco reconhecido e a forma de pagamento de cada lançamento', async () => {
    const r = await processarExtratoCSV(csv('bb.csv', BB), HH);
    expect(r.formato).toMatchObject({ tipo: 'csv', banco: 'Banco do Brasil', ehCartao: false, total: 2 });
    expect(r.transacoes.map(t => [t.forma, t.origem_importacao, t.tipo_transacao])).toEqual([
      ['Pix', 'bb_csv', 'despesa'], ['Boleto', 'bb_csv', 'despesa'],
    ]);
    expect(sb().db.importacoes.at(-1).tipo_arquivo).toBe('csv');
  });

  it('categoria que o banco manda vira sugestão (não confirmada) e não vai para a IA', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    const r = await processarExtratoCSV(csv('inter.csv', INTER_CARTAO), HH);
    expect(r.transacoes.map(t => [t.descricao, t.categoria, t.categoria_confirmada])).toEqual([
      ['IFOOD *RESTAURANTE', '🍽️ Restaurantes', false],
      ['MAGAZINE LUIZA (2/10)', '📦 Compras Online', false],
    ]);
    expect(gemini.prompts).toHaveLength(0);
  });

  it('OFX é aceito e registrado como ofx', async () => {
    const ofx = '<OFX><BANKMSGSRSV1><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-45.90<FITID>1<MEMO>PIX PADARIA</STMTTRN></BANKMSGSRSV1></OFX>';
    const r = await processarExtratoCSV(csv('extrato.ofx', ofx), HH);
    expect(r.transacoes).toHaveLength(1);
    expect(r.transacoes[0]).toMatchObject({ valor: 45.9, vencimento: '2026-11-03', tipo_transacao: 'despesa', origem_importacao: 'ofx', forma: 'Pix' });
    expect(sb().db.importacoes.at(-1).tipo_arquivo).toBe('ofx');
  });

  it('o que já está cadastrado vem marcado como duplicado (mesma data, descrição e valor)', async () => {
    const existentes = [{ vencimento: '2026-11-03', descricao: 'pix - enviado - maria', valor: '80.00' }];
    const r = await processarExtratoCSV(csv('bb.csv', BB), HH, null, 'Geral', null, existentes);
    expect(r.duplicados).toBe(1);
    expect(r.transacoes.map(t => t.duplicada)).toEqual([true, false]);
  });

  it('também reconhece duplicada pelo hash de uma importação anterior', async () => {
    const primeira = await processarExtratoCSV(csv('bb.csv', BB), HH);
    const r = await processarExtratoCSV(csv('bb.csv', BB), HH, null, 'Geral', null, [{ hash_dedup: primeira.transacoes[1].hash_dedup, vencimento: 'x', descricao: 'y', valor: 0 }]);
    expect(r.transacoes.map(t => t.duplicada)).toEqual([false, true]);
  });

  it('duas compras iguais no mesmo dia geram hashes diferentes', async () => {
    const r = await processarExtratoCSV(csv('f.csv', 'date,title,amount\n2026-11-01,Café,7.5\n2026-11-01,Café,7.5\n'), HH);
    expect(r.transacoes).toHaveLength(2);
    expect(r.transacoes[0].hash_dedup).not.toBe(r.transacoes[1].hash_dedup);
  });

  it('PDF da conta Nubank: lê, confere com o resumo e registra como pdf', async () => {
    pdf.paginas = paginasNubankExemplo();
    const r = await processarExtratoCSV(csv('Nubank Extrato 2026-03.pdf', '%PDF'), HH);
    expect(r.formato).toMatchObject({ tipo: 'pdf', banco: 'Nubank (conta, PDF)', ehCartao: false, total: 7 });
    expect(r.formato.conferencia).toMatchObject({ ok: true, somaEntradas: 2550, somaSaidas: 1120.4 });
    expect(r.transacoes.map(t => [t.descricao, t.tipo_transacao, t.forma])).toEqual([
      ['Transferência recebida pelo Pix - EMPRESA EXEMPLO LTDA', 'receita', 'Pix'],
      ['Pagamento de fatura', 'transferencia', 'Débito automático'],
      ['Compra no débito - Padaria Exemplo', 'despesa', 'Cartão'],
      ['Transferência enviada pelo Pix - CICLANO DE TESTE', 'despesa', 'Pix'],
      ['Aplicação RDB', 'transferencia', 'Débito automático'],
      ['Compra no débito - Mercado Exemplo', 'despesa', 'Cartão'],
      ['Estorno - Transferência enviada pelo Pix - CICLANO DE TESTE', 'receita', 'Pix'],
    ]);
    expect(r.transacoes[0].origem_importacao).toBe('nubank_pdf');
    expect(sb().db.importacoes.at(-1).tipo_arquivo).toBe('pdf');
  });

  it('PDF que não é extrato Nubank, PDF que não abre e Excel explicam o que fazer, sem registrar importação', async () => {
    pdf.paginas = [{ largura: 595, itens: [{ x: 50, y: 50, s: 'Extrato Banco Qualquer' }] }];
    await expect(processarExtratoCSV(csv('outro.pdf', '%PDF'), HH)).rejects.toThrow(/só leio o extrato da conta Nubank/);
    pdf.erro = 'Invalid PDF structure';
    await expect(processarExtratoCSV(csv('quebrado.pdf', 'xx'), HH)).rejects.toThrow(/Não consegui abrir este PDF/);
    await expect(processarExtratoCSV(csv('extrato.xlsx', 'PK'), HH)).rejects.toThrow(/salve como CSV/);
    expect(sb().db.importacoes ?? []).toHaveLength(0);
  });

  it('arquivo que não parece extrato dá erro claro, sem registrar importação', async () => {
    await expect(processarExtratoCSV(csv('lista.csv', 'nome;idade\nAna;30\n'), HH)).rejects.toThrow(/colunas de data, descrição e valor/);
    expect(sb().db.importacoes ?? []).toHaveLength(0);
  });
});

describe('vários arquivos de uma vez', () => {
  const OUT = 'Data,Valor,Identificador,Descrição\n01/10/2026,-50,a,Padaria Exemplo\n31/10/2026,-20,b,Café Exemplo\n';
  const NOV = 'Data,Valor,Identificador,Descrição\n31/10/2026,-20,b,Café Exemplo\n02/11/2026,-30,c,Mercado Exemplo\n';

  it('lê na ordem dos nomes, marca o que se repete entre arquivos e segue mesmo com arquivo ruim', async () => {
    const etapas = [];
    const r = await processarVariosExtratos(
      [csv('2026-11.csv', NOV), csv('lista.csv', 'nome;idade\nAna;30\n'), csv('2026-10.csv', OUT)], HH, null, 'Geral', null, [],
      { onProgresso: (p) => etapas.push(`${p.atual}/${p.total} ${p.nome}`) });
    expect(etapas).toEqual(['1/3 2026-10.csv', '2/3 2026-11.csv', '3/3 lista.csv']);
    expect(r.arquivos.map(a => [a.nome, a.ok])).toEqual([['2026-10.csv', true], ['2026-11.csv', true], ['lista.csv', false]]);
    expect(r.arquivos[2].erro).toMatch(/colunas de data, descrição e valor/);
    expect(r.transacoes.map(t => [t.arquivo, t.descricao, t.duplicada])).toEqual([
      ['2026-10.csv', 'Padaria Exemplo', false],
      ['2026-10.csv', 'Café Exemplo', false],
      ['2026-11.csv', 'Café Exemplo', true],
      ['2026-11.csv', 'Mercado Exemplo', false],
    ]);
    expect(r.duplicados).toBe(1);
  });

  it('avisos da IA aparecem uma vez só, não um por arquivo', async () => {
    const r = await processarVariosExtratos([csv('a.csv', OUT), csv('b.csv', NOV)], HH);
    expect(window.alert).not.toHaveBeenCalled();
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0]).toMatch(/API Key do Gemini ausente/);
  });

  it('a IA não é perguntada de novo sobre a mesma descrição em outro arquivo', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    gemini.resposta = '["padaria","restaurantes"]';
    await processarVariosExtratos([csv('a.csv', OUT), csv('b.csv', 'Data,Valor,Identificador,Descrição\n05/11/2026,-9,x,Padaria Exemplo\n')], HH);
    expect(gemini.prompts).toHaveLength(1);
  });

  it('IA em blocos de 80 transações', async () => {
    vi.stubEnv('VITE_GEMINI_API_KEY', 'chave-teste');
    const linhas = Array.from({ length: 170 }, (_, i) => `2026-11-01,Loja ${i},${i + 1}`).join('\n');
    await processarExtratoCSV(csv('f.csv', `date,title,amount\n${linhas}\n`), HH);
    expect(gemini.prompts).toHaveLength(3);
  });

  const t = (h) => ({ household_id: HH, descricao: `D${h}`, categoria: 'x', valor: 1, vencimento: '2026-11-01', hash_dedup: `h${h}`, selected: true, justificativa: 'x', duplicada: false, arquivo: 'a.csv' });

  it('grava em blocos, sem os campos da prévia, ignorando o que já existe', async () => {
    sb().db.contas.push({ id: 'ja', household_id: HH, hash_dedup: 'h2', descricao: 'D2' });
    const progresso = [];
    const r = await salvarTransacoesImportadas([1, 2, 3, 4, 5].map(t), { tamanhoBloco: 2, onProgresso: (f, tot) => progresso.push(`${f}/${tot}`) });
    expect(r.erro).toBeNull();
    expect(progresso).toEqual(['2/5', '4/5', '5/5']);
    const chamadas = sb().callsFor('contas', 'upsert');
    expect(chamadas).toHaveLength(3);
    expect(chamadas[0].opts).toEqual({ onConflict: 'household_id,hash_dedup', ignoreDuplicates: true });
    chamadas.flatMap(c => c.payload).forEach(l => ['selected', 'justificativa', 'duplicada', 'arquivo', 'salva'].forEach(c => expect(l).not.toHaveProperty(c)));
    expect(sb().db.contas.filter(c => c.hash_dedup === 'h2')).toHaveLength(1); // não duplicou
  });

  it('se um bloco falha, diz o que já foi salvo; repetir grava só o resto, sem duplicar', async () => {
    const linhas = [1, 2, 3, 4].map(t);
    sb().failNext('contas', 'upsert', 'conexão perdida', 1); // 1º bloco grava, 2º falha
    const r1 = await salvarTransacoesImportadas(linhas, { tamanhoBloco: 2 });
    expect(r1).toEqual({ hashesSalvos: ['h1', 'h2'], inseridas: 2, erro: 'conexão perdida' });
    // r2 reenvia tudo: h1 e h2 já existem e são ignorados pelo banco; só h3 e h4 entram
    const r2 = await salvarTransacoesImportadas(linhas, { tamanhoBloco: 2 }); // clicou de novo
    expect(r2.erro).toBeNull();
    expect(r2.inseridas).toBe(2);
    expect(sb().db.contas.map(c => c.hash_dedup).filter(h => /^h\d$/.test(h || '')).sort()).toEqual(['h1', 'h2', 'h3', 'h4']);
  });

  it('banco ainda sem a migration 017: grava com insert normal', async () => {
    sb().failNext('contas', 'upsert', 'there is no unique or exclusion constraint matching the ON CONFLICT specification');
    const r = await salvarTransacoesImportadas([t(7)]);
    expect(r.erro).toBeNull();
    expect(sb().callsFor('contas', 'insert')).toHaveLength(1);
  });
});

// ── Cenário: importar o mesmo mês em duas vezes (dia 1 a 15, depois o mês todo) ──
describe('mesmo extrato importado em partes (1–15 e depois 1–30)', () => {
  // Extrato da conta Nubank em CSV. No dia 15 há 1 café na 1ª exportação e 2 cafés iguais na 2ª
  // (a 2ª compra aconteceu depois que o extrato parcial foi gerado).
  const ATE_15 = `Data,Valor,Identificador,Descrição
01/12/2026,3000.00,a,Transferência recebida - Salário
05/12/2026,-120.50,b,Pagamento de boleto efetuado - Internet
10/12/2026,-45.90,c,Compra no débito - Padaria Exemplo
15/12/2026,-7.50,d,Compra no débito - Café Exemplo
`;
  const MES_TODO = `Data,Valor,Identificador,Descrição
01/12/2026,3000.00,a,Transferência recebida - Salário
05/12/2026,-120.50,b,Pagamento de boleto efetuado - Internet
10/12/2026,-45.90,c,Compra no débito - Padaria Exemplo
15/12/2026,-7.50,d,Compra no débito - Café Exemplo
15/12/2026,-7.50,e,Compra no débito - Café Exemplo
20/12/2026,-89.90,f,Compra no débito - Mercado Exemplo
30/12/2026,-200.00,g,Transferência enviada pelo Pix - Fulano Exemplo
`;
  const contasDoMes = () => sb().db.contas.filter(c => (c.vencimento || '').startsWith('2026-12') && c.hash_dedup);

  async function importarESalvar(nome, conteudo, contasNaTela) {
    const r = await processarExtratoCSV(csv(nome, conteudo), HH, null, 'Geral', null, contasNaTela);
    const selecionadas = r.transacoes.filter(t => !t.duplicada);
    const s = await salvarTransacoesImportadas(selecionadas);
    return { r, s };
  }

  it('2ª importação: só entra o que é novo (inclusive o 2º café do dia 15), nada se repete', async () => {
    const um = await importarESalvar('dez-ate-15.csv', ATE_15, []);
    expect(um.r.duplicados).toBe(0);
    expect(um.s.inseridas).toBe(4);

    // Mesmo sem a tela ter carregado as contas (lista vazia), o banco é consultado pelos hashes.
    const dois = await importarESalvar('dez-completo.csv', MES_TODO, []);
    expect(dois.r.transacoes.map(t => [t.vencimento, t.descricao, t.duplicada])).toEqual([
      ['2026-12-01', 'Transferência recebida - Salário', true],
      ['2026-12-05', 'Pagamento de boleto efetuado - Internet', true],
      ['2026-12-10', 'Compra no débito - Padaria Exemplo', true],
      ['2026-12-15', 'Compra no débito - Café Exemplo', true],
      ['2026-12-15', 'Compra no débito - Café Exemplo', false], // o 2º café é novo
      ['2026-12-20', 'Compra no débito - Mercado Exemplo', false],
      ['2026-12-30', 'Transferência enviada pelo Pix - Fulano Exemplo', false],
    ]);
    expect(dois.s.inseridas).toBe(3);
    expect(contasDoMes()).toHaveLength(7);
  });

  it('mesmo se a pessoa marcar tudo de novo na 2ª vez, o banco não deixa duplicar', async () => {
    await importarESalvar('dez-ate-15.csv', ATE_15, []);
    const r = await processarExtratoCSV(csv('dez-completo.csv', MES_TODO), HH, null, 'Geral', null, []);
    const s = await salvarTransacoesImportadas(r.transacoes); // inclusive as marcadas como duplicadas
    expect(s.inseridas).toBe(3);
    expect(contasDoMes()).toHaveLength(7);
  });

  it('importar o mesmo arquivo de novo não grava nada', async () => {
    await importarESalvar('dez-completo.csv', MES_TODO, []);
    const de_novo = await importarESalvar('dez-completo.csv', MES_TODO, []);
    expect(de_novo.r.duplicados).toBe(7);
    expect(de_novo.s.inseridas).toBe(0);
    expect(contasDoMes()).toHaveLength(7);
  });

  it('conta editada depois de importada (categoria, descrição) continua sendo reconhecida pelo hash', async () => {
    await importarESalvar('dez-ate-15.csv', ATE_15, []);
    const padaria = sb().db.contas.find(c => c.descricao === 'Compra no débito - Padaria Exemplo');
    padaria.descricao = 'Padaria do bairro'; padaria.categoria = '🥖 Padaria';
    const dois = await importarESalvar('dez-completo.csv', MES_TODO, []);
    expect(dois.r.transacoes.find(t => t.descricao === 'Compra no débito - Padaria Exemplo').duplicada).toBe(true);
    expect(contasDoMes()).toHaveLength(7);
  });

  it('conta lançada à mão igual a uma do extrato fica marcada para você decidir (só a quantidade que existe)', async () => {
    const naTela = [{ vencimento: '2026-12-15', descricao: 'Compra no débito - Café Exemplo', valor: 7.5 }];
    const r = await processarExtratoCSV(csv('dez-completo.csv', MES_TODO), HH, null, 'Geral', null, naTela);
    const cafes = r.transacoes.filter(t => t.descricao.includes('Café'));
    expect(cafes.map(t => t.duplicada)).toEqual([true, false]);
  });

  it('PDF da conta Nubank: parcial (só a 1ª página) e depois o completo', async () => {
    pdf.paginas = paginasNubankExemplo().slice(0, 1); // extrato parcial: até o dia 03
    const um = await processarExtratoCSV(csv('Nubank Extrato 2026-03 parcial.pdf', '%PDF'), HH);
    await salvarTransacoesImportadas(um.transacoes);
    pdf.paginas = paginasNubankExemplo(); // mês completo
    const dois = await processarExtratoCSV(csv('Nubank Extrato 2026-03.pdf', '%PDF'), HH);
    expect(dois.transacoes.map(t => t.duplicada)).toEqual([true, true, true, true, false, false, false]);
    const s = await salvarTransacoesImportadas(dois.transacoes.filter(t => !t.duplicada));
    expect(s.inseridas).toBe(3);
    expect(sb().db.contas.filter(c => (c.vencimento || '').startsWith('2026-03') && c.hash_dedup)).toHaveLength(7);
  });
});
