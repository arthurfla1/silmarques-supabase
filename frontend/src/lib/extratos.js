// ============================================================
// Leitor de extratos bancários (CSV e OFX) de vários bancos.
// ------------------------------------------------------------
// Não fala com a internet nem com o banco de dados: recebe o texto
// (ou o arquivo) e devolve uma lista de lançamentos normalizados:
//   { data: 'AAAA-MM-DD', descricao, valor (sempre positivo), direcao: 'entrada' | 'saida' }
//
// O que ele resolve sozinho:
//  * acentuação: arquivo em UTF-8 ou em Windows-1252/ISO-8859-1 (BB, Caixa, Bradesco);
//  * separador: vírgula, ponto e vírgula, tab ou barra vertical;
//  * linhas de cabeçalho do banco antes da tabela (agência, conta, período...);
//  * nomes de colunas diferentes (Data / Data Lançamento / Data_Mov / date...);
//  * valor numa coluna só, ou separado em Crédito e Débito, ou com coluna C/D;
//  * valores "1.234,56", "R$ -1.234,56", "1,234.56", "(50,00)", "50,00 D", "50,00-";
//  * datas "01/12/2026", "01/12/26", "2026-12-01", "01-12-2026", "20261201", "01 dez 2026";
//  * linhas de saldo e totais (ignoradas) e descrições que continuam na linha de baixo;
//  * fatura de cartão (gasto positivo) x extrato de conta (saída negativa);
//  * parcelas ("Parcela 2/10") anexadas à descrição;
//  * OFX de conta corrente e de cartão.
// ============================================================
import Papa from 'papaparse';

// ── Texto ───────────────────────────────────────────────────
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const normalizar = (s) => semAcento(s).toLowerCase().replace(/\s+/g, ' ').trim();

/** Lê o arquivo tentando UTF-8; se tiver byte inválido, usa Windows-1252 (padrão de bancos antigos). */
export async function lerTextoDoArquivo(file) {
  const buf = await file.arrayBuffer();
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    texto = new TextDecoder('windows-1252').decode(buf);
  }
  return texto.replace(/^﻿/, '');
}

// ── Valores ─────────────────────────────────────────────────
/**
 * Converte o valor do extrato em número (com sinal).
 * "1.234,56" -> 1234.56 · "1,234.56" -> 1234.56 · "23.45" -> 23.45 · "(50,00)" -> -50
 * "50,00 D" -> -50 · "50,00 C" -> 50 · "50,00-" -> -50 · "R$ -1.000,00" -> -1000
 */
export function parseValor(raw) {
  let s = String(raw ?? '').trim().replace(/−/g, '-');
  if (!s) return NaN;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  const sufixo = s.match(/\s*([CD])$/i);
  if (sufixo && /\d/.test(s.slice(0, -1))) { if (sufixo[1].toUpperCase() === 'D') negativo = true; s = s.slice(0, sufixo.index); }
  s = s.replace(/R\$|US\$|BRL|\s/gi, '');
  if (s.endsWith('-')) { negativo = !negativo; s = s.slice(0, -1); }
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('-')) { negativo = !negativo; s = s.slice(1); }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return NaN;

  const temPonto = s.includes('.'), temVirgula = s.includes(',');
  if (temPonto && temVirgula) {
    // O último separador é o decimal.
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (temVirgula) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) && !/^\d{1,3},\d{3}$/.test(s) ? s.replace(/,/g, '') : s.replace(/,/g, '.');
    if ((s.match(/\./g) || []).length > 1) return NaN;
  } else if (temPonto) {
    // "1.234" ou "1.234.567" = milhar brasileiro; "23.45" / "1234.5" = decimal.
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if ((s.match(/\./g) || []).length > 1) return NaN;
  }
  const n = parseFloat(s);
  if (isNaN(n)) return NaN;
  return negativo ? -n : n;
}

// ── Datas ───────────────────────────────────────────────────
const MESES = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
const montarData = (a, m, d) => {
  const ano = String(a).length === 2 ? `20${a}` : String(a);
  const mes = Number(m), dia = Number(d);
  if (!(mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31)) return null;
  const real = new Date(Number(ano), mes - 1, dia);
  if (real.getMonth() !== mes - 1) return null; // 31/02 etc.
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
};

/** Normaliza a data para AAAA-MM-DD. Data inválida vira null (a linha é ignorada). */
export function parseData(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return montarData(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[ T,].*)?$/);
  if (m) return montarData(m[3], m[2], m[1]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})(?:\d{6})?(?:\.\d+)?(?:\[.*\])?$/); // 20261201 / OFX 20261201120000[-3:BRT]
  if (m) return montarData(m[1], m[2], m[3]);
  m = normalizar(s).match(/^(\d{1,2})(?: de |[ /.-])([a-z]{3})[a-z]*\.?(?: de |[ /.-])(\d{4}|\d{2})$/);
  if (m && MESES[m[2]]) return montarData(m[3], MESES[m[2]], m[1]);
  return null;
}

// ── Colunas ─────────────────────────────────────────────────
// Cada lista é testada contra o nome da coluna normalizado (sem acento, minúsculo).
const COLUNAS = {
  data: [/^data$/, /^date$/, /^data (do )?lancamento$/, /^data de compra$/, /^data da compra$/, /^data_mov$/, /^data mov(imento)?$/, /^dt\.? ?(lancamento|mov(imento)?)?$/, /^release_date$/, /^data (da )?transacao$/, /^data de pagamento$/, /^dia$/, /^data e hora$/, /^data\/hora$/, /^data contabil$/],
  descricao: [/^title$/, /^descricao$/, /^description$/, /^historico$/, /^lancamento$/, /^estabelecimento$/, /^detalhes?$/, /^titulo$/, /^transaction_type$/, /^memo$/, /^identificacao$/, /^nome$/, /^descricao do lancamento$/, /^complemento$/, /^beneficiario$/, /^origem\/destino$/, /^categoria$/],
  valor: [/^valor$/, /^amount$/, /^valor \(?r\$\)?$/, /^valor \(?em r\$\)?$/, /^valor em reais$/, /^transaction_net_amount$/, /^valor rs$/, /^quantia$/, /^valor da transacao$/, /^valor final$/],
  credito: [/^credito( \(?r\$\)?)?$/, /^entradas?( ?\(?r\$\)?)?$/, /^valor credito$/],
  debito: [/^debito( \(?r\$\)?)?$/, /^saidas?( ?\(?r\$\)?)?$/, /^valor debito$/],
  tipo: [/^deb_cred$/, /^d\/c$/, /^c\/d$/, /^tipo( de)? (lancamento|transacao|movimento)$/, /^natureza$/, /^tipo$/, /^entrada\/saida$/],
  parcela: [/^parcelas?$/, /^installment$/, /^n(o|º)? ?parcela$/],
  categoriaBanco: [/^categoria$/, /^category$/],
};
// Colunas que nunca são o valor do lançamento.
const NAO_E_VALOR = /saldo|us\$|usd|dolar|cotacao|limite|iof|balance/;
// Quanto mais cedo na lista, melhor a coluna de descrição.
// O tipo do lançamento (Histórico/Lançamento: "Pix recebido") vem antes do detalhe (Descrição: "Cp: ... FULANO").
const PRIORIDADE_DESC = ['title', 'titulo', 'historico', 'lancamento', 'descricao', 'description', 'estabelecimento', 'detalhes', 'detalhe', 'memo', 'transaction_type', 'identificacao', 'nome', 'descricao do lancamento', 'complemento', 'beneficiario', 'origem/destino'];

const nomeColuna = (c) => normalizar(c).replace(/["']/g, '').replace(/\s*\(\s*/g, ' (').replace(/\s*\)\s*/g, ')').trim();
const casa = (nome, lista) => lista.some(re => re.test(nome));

/** Tenta entender uma linha como cabeçalho. Devolve o mapa de colunas ou null. */
export function mapearColunas(celulas) {
  const nomes = celulas.map(nomeColuna);
  const idx = (lista, filtro = () => true) => nomes.findIndex((n, i) => n && casa(n, lista) && filtro(n, i));
  const mapa = {
    data: idx(COLUNAS.data, n => n !== 'data contabil'),
    valor: idx(COLUNAS.valor, n => !NAO_E_VALOR.test(n)),
    credito: idx(COLUNAS.credito, n => !NAO_E_VALOR.test(n)),
    debito: idx(COLUNAS.debito, n => !NAO_E_VALOR.test(n)),
    tipo: idx(COLUNAS.tipo),
    parcela: idx(COLUNAS.parcela),
    categoriaBanco: idx(COLUNAS.categoriaBanco),
  };
  if (mapa.data < 0) mapa.data = idx(COLUNAS.data); // só "Data Contábil"
  // Valor em R$ tem preferência sobre um "valor" genérico (fatura C6: US$ e R$)
  const emReais = nomes.findIndex(n => /valor/.test(n) && /r\$|reais/.test(n) && !NAO_E_VALOR.test(n));
  if (emReais >= 0) mapa.valor = emReais;

  // Descrição: todas as colunas de texto conhecidas, na ordem de prioridade (Histórico + Descrição etc.)
  mapa.descricoes = nomes
    .map((n, i) => ({ n, i }))
    .filter(({ n, i }) => n && casa(n, COLUNAS.descricao) && i !== mapa.categoriaBanco && i !== mapa.tipo)
    .sort((a, b) => {
      const pa = PRIORIDADE_DESC.indexOf(a.n), pb = PRIORIDADE_DESC.indexOf(b.n);
      return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || a.i - b.i;
    })
    .map(({ i }) => i);
  if (mapa.descricoes.length === 0 && mapa.categoriaBanco >= 0) mapa.descricoes = [mapa.categoriaBanco];

  const temValor = mapa.valor >= 0 || (mapa.credito >= 0 && mapa.debito >= 0) || mapa.credito >= 0 || mapa.debito >= 0;
  if (mapa.data < 0 || !temValor || mapa.descricoes.length === 0) return null;
  mapa.nomes = nomes;
  return mapa;
}

// ── Separador e linhas ──────────────────────────────────────
export function detectarSeparador(texto) {
  const linhas = texto.split(/\r?\n/).filter(l => l.trim()).slice(0, 60);
  let melhor = ',', melhorNota = -1;
  for (const sep of [';', ',', '\t', '|']) {
    const contagens = linhas.map(l => Papa.parse(l, { delimiter: sep }).data[0]?.length || 1);
    const comColunas = contagens.filter(c => c >= 3);
    if (!comColunas.length) continue;
    const freq = {};
    comColunas.forEach(c => { freq[c] = (freq[c] || 0) + 1; });
    const [moda, vezes] = Object.entries(freq).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
    const nota = vezes * 10 + Number(moda);
    if (nota > melhorNota) { melhorNota = nota; melhor = sep; }
  }
  return melhor;
}

const LINHA_DE_SALDO = /^(s ?a ?l ?d ?o\b|saldo\b|(sub)?total( (geral|do dia|da fatura|de (creditos|debitos|lancamentos|compras)))?$|resumo\b|limite (disponivel|total|da conta|de credito)\b|initial_balance|final_balance|credit_balance|debit_balance)/;

// ── Bancos (só para mostrar ao usuário e marcar a origem) ──
function reconhecerBanco(nomes, nomeArquivo = '') {
  const tem = (...xs) => xs.every(x => nomes.includes(x));
  const arq = normalizar(nomeArquivo);
  if (tem('date', 'title', 'amount')) return { id: 'nubank', nome: 'Nubank (fatura do cartão)', cartao: true };
  if (tem('data', 'valor', 'identificador', 'descricao')) return { id: 'nubank', nome: 'Nubank (conta)', cartao: false };
  if (tem('data_mov', 'historico') || tem('data_mov', 'deb_cred')) return { id: 'caixa', nome: 'Caixa', cartao: false };
  if (nomes.some(n => /final do cartao|nome no cartao/.test(n))) return { id: 'c6', nome: 'C6 Bank (fatura do cartão)', cartao: true };
  if (tem('data lancamento', 'titulo', 'descricao') || nomes.some(n => /saldo do dia ?\(r\$\)/.test(n))) return { id: 'c6', nome: 'C6 Bank (conta)', cartao: false };
  if (tem('release_date') || nomes.includes('transaction_net_amount')) return { id: 'mercadopago', nome: 'Mercado Pago', cartao: false };
  if (tem('data lancamento', 'historico', 'descricao')) return { id: 'inter', nome: 'Inter (conta)', cartao: false };
  if (tem('lancamento', 'detalhes') || nomes.includes('tipo lancamento')) return { id: 'bb', nome: 'Banco do Brasil', cartao: false };
  if (nomes.some(n => /^docto/.test(n)) && nomes.some(n => /situacao/.test(n))) return { id: 'santander', nome: 'Santander', cartao: false };
  if (nomes.some(n => /^docto/.test(n))) return { id: 'bradesco', nome: 'Bradesco', cartao: false };
  if (tem('estabelecimento', 'portador')) return { id: 'xp', nome: 'XP (fatura do cartão)', cartao: true };
  if (tem('data', 'lancamento', 'categoria', 'tipo', 'valor')) return { id: 'inter', nome: 'Inter (fatura do cartão)', cartao: true };
  if (nomes.some(n => /ag\.?\/?origem/.test(n)) || /itau/.test(arq)) return { id: 'itau', nome: 'Itaú', cartao: false };
  return null;
}

const PISTAS_DE_CARTAO = /estabelecimento|data (de|da) compra|parcela|portador|final do cartao|nome no cartao|cotacao/;

// ── Leitura do CSV ──────────────────────────────────────────
function lerCSV(texto, opcoes = {}) {
  const sep = detectarSeparador(texto);
  const linhas = Papa.parse(texto, { delimiter: sep, skipEmptyLines: 'greedy' }).data
    .map(l => l.map(c => String(c ?? '').trim()));

  // Procura o cabeçalho nas primeiras linhas (os bancos colocam agência, conta, período... antes).
  let cab = -1, mapa = null;
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const m = mapearColunas(linhas[i]);
    if (m) { cab = i; mapa = m; break; }
  }

  const brutos = [];
  if (mapa) {
    let ultimo = null;
    for (const cel of linhas.slice(cab + 1)) {
      const get = (i) => (i >= 0 ? cel[i] ?? '' : '');
      const data = parseData(get(mapa.data));
      const partes = mapa.descricoes.map(get).filter(Boolean);
      const descricao = [...new Set(partes)].join(' - ').replace(/\s+/g, ' ').trim();

      let valor = NaN, direcao = null;
      if (mapa.credito >= 0 || mapa.debito >= 0) {
        const c = parseValor(get(mapa.credito)), d = parseValor(get(mapa.debito));
        if (!isNaN(c) && c !== 0) { valor = Math.abs(c); direcao = c < 0 ? 'saida' : 'entrada'; }
        else if (!isNaN(d) && d !== 0) { valor = Math.abs(d); direcao = 'saida'; }
      }
      if (isNaN(valor) && mapa.valor >= 0) {
        const v = parseValor(get(mapa.valor));
        if (!isNaN(v)) { valor = v; direcao = null; }
      }

      if (!data) {
        // Linha sem data e sem valor = continuação da descrição (ex.: Bradesco).
        if (ultimo && isNaN(valor) && descricao && !LINHA_DE_SALDO.test(normalizar(descricao))) {
          ultimo.descricao = `${ultimo.descricao} - ${descricao}`;
        }
        continue;
      }
      if (isNaN(valor) || valor === 0) continue;
      if (LINHA_DE_SALDO.test(normalizar(descricao))) continue;

      const tipo = normalizar(get(mapa.tipo));
      let sinalTipo = 0;
      if (/^(c|cr|credito|entrada|receita|crédito)$/.test(tipo)) sinalTipo = 1;
      else if (/^(d|db|debito|saida|despesa)$/.test(tipo)) sinalTipo = -1;

      // Parcela: coluna própria (C6, XP) ou dentro do "Tipo" (fatura Inter: "Parcela 2 de 10").
      const parcela = get(mapa.parcela) || (/parcela/i.test(get(mapa.tipo)) ? get(mapa.tipo) : '');
      const textoParcela = parcela && !/^(unica|única|0|1\/1|-|a vista)$/i.test(normalizar(parcela))
        ? (parcela.match(/(\d+)\s*(?:\/|de)\s*(\d+)/) ? ` (${parcela.match(/(\d+)\s*(?:\/|de)\s*(\d+)/).slice(1).join('/')})` : '')
        : '';

      ultimo = {
        data,
        descricao: (descricao || 'Lançamento') + textoParcela,
        valorComSinal: direcao ? (direcao === 'entrada' ? valor : -valor) : (sinalTipo ? Math.abs(valor) * sinalTipo : valor),
        sinalDefinido: !!direcao || !!sinalTipo,
        categoriaBanco: get(mapa.categoriaBanco) || null,
      };
      brutos.push(ultimo);
    }
  } else {
    // Sem cabeçalho (ex.: Itaú antigo "01/12/2026;PIX FULANO;-50,00"): acha data, valor e texto em cada linha.
    for (const cel of linhas) {
      const iData = cel.findIndex(c => parseData(c));
      if (iData < 0) continue;
      const numeros = cel.map((c, i) => ({ i, v: i !== iData && /\d/.test(c) ? parseValor(c) : NaN })).filter(x => !isNaN(x.v));
      if (!numeros.length) continue;
      const textos = cel.filter((c, i) => i !== iData && isNaN(parseValor(c)) && !parseData(c) && /[a-z]/i.test(c));
      const descricao = textos.sort((a, b) => b.length - a.length)[0] || 'Lançamento';
      if (LINHA_DE_SALDO.test(normalizar(descricao))) continue;
      // Com valor e saldo na linha, o valor é o primeiro número depois da descrição.
      brutos.push({ data: parseData(cel[iData]), descricao, valorComSinal: numeros[0].v, sinalDefinido: false, categoriaBanco: null });
    }
  }

  const banco = mapa ? reconhecerBanco(mapa.nomes, opcoes.nomeArquivo) : null;
  const pistaCartao = mapa ? mapa.nomes.some(n => PISTAS_DE_CARTAO.test(n)) : false;
  return { brutos, banco, pistaCartao, cabecalho: mapa?.nomes || null };
}

// ── Leitura do OFX ──────────────────────────────────────────
function lerOFX(texto) {
  const cartao = /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(texto);
  const tag = (bloco, nome) => {
    const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'));
    return m ? m[1].trim() : '';
  };
  const banco = tag(texto, 'ORG') || null;
  const brutos = [];
  for (const m of texto.matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|(?=<\/BANKTRANLIST>))/gi)) {
    const b = m[1];
    const data = parseData(tag(b, 'DTPOSTED'));
    const valor = parseValor(tag(b, 'TRNAMT'));
    const descricao = [tag(b, 'NAME'), tag(b, 'MEMO')].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' - ') || 'Lançamento';
    if (!data || isNaN(valor) || valor === 0) continue;
    // No OFX, negativo é sempre dinheiro saindo (débito na conta ou compra no cartão).
    brutos.push({ data, descricao, valorComSinal: valor, sinalDefinido: true, categoriaBanco: null, id: tag(b, 'FITID') || null });
  }
  return { brutos, cartao, banco: banco ? { id: 'ofx', nome: `${banco} (OFX${cartao ? ', cartão' : ''})`, cartao } : { id: 'ofx', nome: `OFX${cartao ? ' (cartão)' : ''}`, cartao } };
}

// ── Ponto de entrada ────────────────────────────────────────
/**
 * Lê o texto do extrato e devolve:
 *  { lancamentos: [{ data, descricao, valor, direcao, categoriaBanco }], formato, banco, ehCartao }
 * ehCartao: fatura de cartão (gasto vem positivo no CSV). opcoes.cartao (usuário escolheu um cartão)
 * só decide quando o banco não foi reconhecido.
 */
export function lerExtrato(texto, opcoes = {}) {
  const t = String(texto ?? '').replace(/^﻿/, '');
  const ehOFX = /<OFX>|OFXHEADER:/i.test(t);

  let r, ehCartao;
  if (ehOFX) {
    r = lerOFX(t);
    ehCartao = r.cartao;
    const lancamentos = r.brutos.map(b => ({
      data: b.data, descricao: b.descricao, valor: Math.abs(b.valorComSinal),
      direcao: b.valorComSinal < 0 ? 'saida' : 'entrada', categoriaBanco: null, id: b.id,
    }));
    return { lancamentos, formato: 'ofx', banco: r.banco, ehCartao };
  }

  r = lerCSV(t, opcoes);
  const semSinal = r.brutos.filter(b => !b.sinalDefinido);
  if (r.banco) ehCartao = r.banco.cartao;
  else if (opcoes.cartao === true) ehCartao = true; // usuário vinculou um cartão e o formato não é conhecido
  else if (r.pistaCartao) ehCartao = true;
  else if (semSinal.length >= 5) {
    // Sem pista no cabeçalho: na fatura quase tudo é positivo; no extrato da conta há muitas saídas negativas.
    ehCartao = semSinal.filter(b => b.valorComSinal > 0).length / semSinal.length >= 0.85;
  } else ehCartao = false;

  const lancamentos = r.brutos.map(b => {
    let entrada;
    if (b.sinalDefinido) entrada = b.valorComSinal > 0;
    else entrada = ehCartao ? b.valorComSinal < 0 : b.valorComSinal > 0;
    return { data: b.data, descricao: b.descricao, valor: Math.abs(b.valorComSinal), direcao: entrada ? 'entrada' : 'saida', categoriaBanco: b.categoriaBanco };
  });
  return { lancamentos, formato: 'csv', banco: r.banco, ehCartao, cabecalho: r.cabecalho };
}

// ── Tipo de transação e forma de pagamento ──────────────────
const PAGAMENTO_DE_FATURA = /pagamento (recebido|da fatura|de fatura|fatura|em loterica|cartao)|pgto\.? ?(da |de )?(fatura|cartao)|pag\.? ?fatura|fatura paga|pagto fatura|pagamento efetuado|pagamento - obrigado|pagamento obrigado|pagamento on ?-?line|inclusao de pagamento|pagamentos? validos/;
// Dinheiro que só muda de lugar (investimento, reserva, limite): não é gasto nem renda.
const MOVIMENTO_PROPRIO = /aplicacao|resgate|transf(erencia)? (entre contas|mesma titularidade)|guardado|caixinha|cofrinho|porquinho|compra de (bdr|acoes|cripto|nucoins)|venda de (bdr|acoes|cripto|nucoins)|reserva de ipo|limite adicional|valor mensal programado/;

// Cofrinho do Itaú, caixinha do Nubank, porquinho, RDB/CDB de liquidez, poupança, "Reserva"...
const COFRINHO = /cofrinho|cofre|\bcof\b|caixinha|porquinho|guardad|resgatad|\brdb\b|\bcdb\b|poupanca|aplic(acao|\.)?\b|\bresgate\b|\breserva\b/;
const NAO_E_COFRINHO = /limite adicional|reserva de ipo|\b(bdr|acoes|cripto|nucoins|fii|tesouro direto)\b|rend(imento)?s? pago|\brendimento/;

/**
 * Movimento de cofrinho/caixinha: 'guardado' (saiu da conta para guardar) ou 'resgate' (voltou).
 * A direção do extrato manda; sem ela, as palavras decidem. Rendimento não entra (é receita).
 */
export function movimentoCofrinho(l) {
  const d = normalizar(l?.descricao || '');
  if (!COFRINHO.test(d) || NAO_E_COFRINHO.test(d)) return null;
  if (l.direcao === 'saida') return 'guardado';
  if (l.direcao === 'entrada') return 'resgate';
  if (/aplic|guardad|\bsaida\b/.test(d)) return 'guardado';
  if (/resgat|\bentrada\b/.test(d)) return 'resgate';
  return null;
}

/** Decide receita / despesa / transferência a partir da direção e da descrição. */
export function tipoDoLancamento(l, ehCartao, titular = null) {
  const d = normalizar(l.descricao);
  if (PAGAMENTO_DE_FATURA.test(d) || MOVIMENTO_PROPRIO.test(d)) return 'transferencia';
  // Pix/TED para a própria pessoa (outra conta dela): é transferência, não gasto nem renda.
  if (titular && !ehCartao && d.includes(normalizar(titular))) return 'transferencia';
  if (ehCartao) return l.direcao === 'saida' ? 'despesa' : 'receita'; // entrada no cartão = estorno
  return l.direcao === 'entrada' ? 'receita' : 'despesa';
}

/** Forma de pagamento sugerida para a conta. */
export function formaDoLancamento(l, ehCartao) {
  if (ehCartao) return 'Cartão';
  const d = normalizar(l.descricao);
  if (/\bpix\b/.test(d)) return 'Pix';
  if (/boleto|pagto cobranca|pag(amento)? titulo|cobranca/.test(d)) return 'Boleto';
  if (/\bted\b|\bdoc\b|transf/.test(d)) return 'Transferência Bancária';
  if (/deb(ito)? aut|debito automatico/.test(d)) return 'Débito automático';
  if (/compra (no )?(cartao de )?debito|cartao debito|compra debito/.test(d)) return 'Cartão';
  if (/saque/.test(d)) return 'Dinheiro';
  return 'Débito automático';
}

// Categoria que o próprio banco colocou (Inter, C6, Nubank antigo) -> nossas categorias.
const CATEGORIAS_DO_BANCO = [
  [/supermercad|mercado|hortifruti|atacad/, '🛒 Supermercado'],
  [/restaurante|alimentacao|lanchonete|bar|delivery|food/, '🍽️ Restaurantes'],
  [/padaria/, '🥖 Padaria'],
  [/farmacia|drogaria|saude/, '💊 Farmácia'],
  [/transporte|combustivel|posto|uber|mobilidade|veiculo|estacionamento|pedagio/, '🚗 Transporte/Combustível'],
  [/streaming|assinatura|servicos digitais|entretenimento/, '📺 Streaming'],
  [/educacao|escola|curso/, '📚 Escola'],
  [/pet/, '🐶 Pet'],
  [/compras|vestuario|loja|departamento|eletronico|e-commerce|marketplace/, '📦 Compras Online'],
  [/telefon|celular/, '📱 Telefone'],
  [/internet/, '🌐 Internet'],
  [/seguro/, '🛡️ Seguro Residencial'],
  [/imposto|tributo|taxa/, '🧾 Impostos'],
  [/viagem|turismo|hotel|hospedagem|aereo|passagem/, '✨ Outros'],
];
export function categoriaDoBanco(texto) {
  const t = normalizar(texto);
  if (!t) return null;
  const achou = CATEGORIAS_DO_BANCO.find(([re]) => re.test(t));
  return achou && achou[1] !== '✨ Outros' ? achou[1] : null;
}
