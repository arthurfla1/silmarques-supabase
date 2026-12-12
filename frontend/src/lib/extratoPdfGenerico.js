// ============================================================
// Extrato / fatura em PDF de qualquer banco (layout desconhecido).
// ------------------------------------------------------------
// Recebe as páginas com o texto e a posição de cada pedaço (extrairPaginasPdf) e procura
// linhas com DATA + VALOR. Entende:
//  * datas "01/12/2026", "01/12" (ano pelo contexto), "01 DEZ", "01 dez 2026",
//    "Segunda, 3 de novembro de 2026" (data como título do grupo, lançamentos embaixo);
//  * valores "1.234,56", "-R$ 1.234,56", "R$ -50,00", "50,00 D", "50,00 C", "(50,00)";
//  * colunas Crédito/Débito/Entrada/Saída/Valor/Saldo (pela posição do cabeçalho);
//  * seções "Entradas"/"Saídas", "Créditos"/"Débitos", "Pagamentos e créditos";
//  * fatura de cartão (gasto sem sinal) x extrato de conta;
//  * linhas de saldo, totais e resumo (ignoradas).
// Dados pessoais (CPF, CNPJ, agência, conta) são tirados da descrição.
// O resultado vem marcado como "conferir" porque o layout não é conhecido.
// ============================================================
import { parseData, parseValor, normalizar } from './extratos';
import { CARTOES_BANCOS } from './constants';
import { titularDoPdf } from './extratoPdf';

// ── Datas ───────────────────────────────────────────────────
const MESES = { jan: 1, janeiro: 1, fev: 2, fevereiro: 2, mar: 3, marco: 3, abr: 4, abril: 4, mai: 5, maio: 5, jun: 6, junho: 6, jul: 7, julho: 7, ago: 8, agosto: 8, set: 9, setembro: 9, out: 10, outubro: 10, nov: 11, novembro: 11, dez: 12, dezembro: 12 };
const dois = (n) => String(n).padStart(2, '0');

/** Data com ou sem ano. Sem ano, usa o ano de referência (e o anterior se cair no "futuro"). */
export function parseDataFlex(texto, ref) {
  const t = normalizar(texto).replace(/^(segunda|terca|quarta|quinta|sexta|sabado|domingo)(-feira)?,?\s*/, '');
  const completa = parseData(texto) || parseData(t);
  if (completa) return completa;
  let m = t.match(/^(\d{1,2}) de ([a-z]+) de (\d{4})$/);
  if (m && MESES[m[2]]) return validar(m[3], MESES[m[2]], m[1]);
  let dia, mes;
  m = t.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (m) { dia = +m[1]; mes = +m[2]; }
  m = m || t.match(/^(\d{1,2})(?: de |[ /.-])([a-z]{3,9})\.?$/);
  if (m && !dia && MESES[m[2]]) { dia = +m[1]; mes = MESES[m[2]]; }
  if (!dia || !ref) return null;
  let ano = Number(ref.slice(0, 4));
  let d = validar(ano, mes, dia);
  // Fatura de janeiro com compras de dezembro: se passou da data de referência, é do ano anterior.
  if (d && d > somarDias(ref, 10)) d = validar(ano - 1, mes, dia);
  return d;
}
function validar(a, m, d) {
  const dt = new Date(Number(a), Number(m) - 1, Number(d));
  if (dt.getMonth() !== Number(m) - 1 || Number(d) < 1) return null;
  return `${a}-${dois(m)}-${dois(d)}`;
}
function somarDias(iso, n) {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(a, m - 1, d + n);
  return `${dt.getFullYear()}-${dois(dt.getMonth() + 1)}-${dois(dt.getDate())}`;
}

// O trecho é só a data (sem descrição grudada)?
function pareceSoData(t) {
  const n = normalizar(t).replace(/^(segunda|terca|quarta|quinta|sexta|sabado|domingo)(-feira)?,?\s*/, '');
  return /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?( \d{1,2}:\d{2}(:\d{2})?)?$/.test(n)
    || /^\d{4}-\d{2}-\d{2}$/.test(n)
    || /^\d{1,2}( de |[ /.-])[a-z]{3,9}\.?(( de |[ /.-])\d{2,4})?$/.test(n);
}

// ── Valores ─────────────────────────────────────────────────
const DINHEIRO = /^[+-]?(R\$)?[+-]?\d{1,3}(\.\d{3})*,\d{2}[CD-]?$|^\(?(R\$)?\d{1,3}(\.\d{3})*,\d{2}\)$/i;
export const ehDinheiro = (s) => DINHEIRO.test(String(s).replace(/\s+/g, ''));

// ── Linhas ──────────────────────────────────────────────────
function montarLinhas(pagina) {
  const itens = [...pagina.itens]
    .map(i => ({ ...i, w: i.w ?? i.s.length * 5 }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const linhas = [];
  for (const it of itens) {
    const ultima = linhas[linhas.length - 1];
    if (ultima && Math.abs(ultima.y - it.y) <= 3) ultima.itens.push(it);
    else linhas.push({ y: it.y, itens: [it] });
  }
  for (const l of linhas) {
    l.itens.sort((a, b) => a.x - b.x);
    // Junta "R$" / "-" / "-R$" soltos com o número ao lado, e "50,00" + "D"/"C".
    const juntos = [];
    for (const it of l.itens) {
      const ant = juntos[juntos.length - 1];
      if (ant && /^[+-]?(R\$)?[+-]?$/i.test(ant.s.replace(/\s+/g, '')) && /^[+-]?\d/.test(it.s)) {
        ant.s = `${ant.s}${it.s}`; ant.w = it.x + it.w - ant.x; continue;
      }
      if (ant && ehDinheiro(ant.s) && /^[CD]$/i.test(it.s)) { ant.s = `${ant.s}${it.s}`; ant.w = it.x + it.w - ant.x; continue; }
      juntos.push({ ...it });
    }
    l.itens = juntos;
    l.texto = juntos.map(i => i.s).join(' ');
  }
  return linhas;
}

/** Tira CPF, CNPJ, agência e conta do texto (nunca vão para a descrição). */
export function tirarDadosPessoais(texto) {
  return String(texto || '')
    .replace(/[•*x]{2,3}\.?\d{3}\.\d{3}-[•*x]{2}/gi, '')
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-?\d{0,2}\b/g, '')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\b/g, '') // raiz do CNPJ (MEI): "44.575.690 FULANO"
    .replace(/\b\d{11}\b|\b\d{14}\b/g, '')
    .replace(/\(?\d{4}\)?\s*Ag(ência|encia|\.)?:?\s*\d+.*$/i, '')
    .replace(/\bAg(ência|encia|\.)?:?\s*\d+\s*(\/|-)?\s*(C\/?C|Conta)?:?\s*[\d-]*.*$/i, '')
    .replace(/\bConta:?\s*[\d.-]+\b/gi, '')
    .replace(/\s+-\s*(-\s*)*$/g, '')
    .replace(/^\s*-\s+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Trechos do documento que não são lançamentos realizados.
const INICIO_IGNORADO = /^(lancamentos futuros|saidas futuras|entradas futuras|agendamentos|posicao consolidada|informacoes adicionais|aviso\b|limites\b|limite da conta\b)/;
const FIM_IGNORADO = /^(lancamentos|movimentacoes|extrato( conta corrente)?|transacoes)$/;
const IGNORAR = /^(total|subtotal|saldo|s a l d o|limite|vencimento|pagamento minimo|valor (total|minimo|do documento)|fatura anterior|resumo|melhor (data|dia)|data de (vencimento|fechamento|emissao)|periodo|encargos (do|da) (proxima|fatura)|juros (do|da) proxima|cet|custo efetivo|taxa de juros|iof (financiado|previsto)|lancamentos (futuros|anteriores)|movimentacoes|extrato|pagina|valores em)/;
const SECAO_ENTRADA = /^(total de )?(entradas|creditos|recebimentos|pagamentos e creditos|creditos e estornos|depositos)\b/;
const SECAO_SAIDA = /^(total de )?(saidas|debitos|despesas|compras( e saques)?|lancamentos nacionais|lancamentos internacionais|gastos)\b/;
const PALAVRA_ENTRADA = /\b(recebid[oa]s?|credito em conta|depositos?|estornos?|salario|rendimentos?|rend pago|resgates?|devolucao|reembolsos?|cashback)\b/;
const PALAVRA_SAIDA = /\b(enviad[oa]|pagamento|compra|debito|saque|tarifa|boleto|aplicacao|transferencia para)\b/;
const EH_FATURA = /\bfatura\b|pagamento minimo|limite (total|disponivel)|melhor (data|dia) de compra/;
const EH_CONTA = /extrato (de )?conta|conta corrente|saldo (anterior|inicial|do dia)/;

// Banco pelo site do rodapé (mais confiável) ou pelo topo da 1ª página — nunca pelos lançamentos,
// que citam outros bancos ("Mercado Pago", "Itaú Unibanco" como recebedor...).
const SITES = [
  [/nubank\.com\.br|\bnu pagamentos\b/, 'Nubank'], [/itau\.com\.br/, 'Itaú'], [/bb\.com\.br/, 'Banco do Brasil'],
  [/bradesco\.com\.br|banco\.bradesco/, 'Bradesco'], [/santander\.com\.br/, 'Santander'], [/caixa\.gov\.br/, 'Caixa'],
  [/bancointer\.com\.br|inter\.co\b/, 'Inter'], [/c6bank\.com\.br/, 'C6 Bank'], [/mercadopago\.com/, 'Mercado Pago'],
  [/picpay\.com/, 'PicPay'], [/btgpactual\.com/, 'BTG Pactual'], [/xpi\.com\.br/, 'XP'], [/sicoob\.com\.br/, 'Sicoob'],
  [/sicredi\.com\.br/, 'Sicredi'], [/americanexpress\.com/, 'American Express'], [/pagbank|pagseguro/, 'PagBank'],
];
function nomeDoBanco(textoTodo, topo) {
  const t = normalizar(textoTodo);
  const site = SITES.find(([re]) => re.test(t));
  if (site) return site[1];
  const cab = normalizar(topo);
  const achou = CARTOES_BANCOS
    .filter(b => b.nome !== 'Outro')
    .sort((a, b) => b.nome.length - a.nome.length)
    .find(b => new RegExp(`\\b${normalizar(b.nome).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(cab));
  if (achou) return achou.nome;
  if (/\bitau\b/.test(cab)) return 'Itaú';
  return null;
}

export function lerExtratoPdfGenerico(paginas) {
  const linhasPorPagina = paginas.map(montarLinhas);
  const todasLinhas = linhasPorPagina.flat();
  const textoTodo = todasLinhas.map(l => l.texto).join('\n');
  const textoNorm = normalizar(textoTodo);
  const ehCartao = EH_FATURA.test(textoNorm) && !EH_CONTA.test(textoNorm);
  // Extrato que marca saída com "-" (ou "D"): o que vem sem sinal é entrada.
  const valoresDoDoc = todasLinhas.flatMap(l => l.itens).filter(i => ehDinheiro(i.s)).map(i => i.s.replace(/\s+/g, ''));
  const usaSinalNaSaida = valoresDoDoc.filter(v => /^-|^R\$-|D$/i.test(v)).length >= 3;

  // Data de referência (para datas sem ano): a maior data completa do documento.
  const completas = [...textoTodo.matchAll(/\b(\d{1,2}\/\d{1,2}\/\d{4})\b|\b(\d{1,2} de [a-zç]+ de \d{4})\b/gi)]
    .map(m => parseDataFlex(m[0])).filter(Boolean).sort();
  const ref = completas[completas.length - 1] || null;

  const lancamentos = [];
  const eventos = []; // lançamentos e saldos do dia, na ordem do documento (para conferir)
  let modo = null, ultimaData = null, ignorando = false;

  linhasPorPagina.forEach((linhas, nPag) => {
    const largura = paginas[nPag].largura || 595;
    let colunas = null; // { credito, debito, valor, saldo } -> centro x
    let ultimoLanc = null;

    for (const linha of linhas) {
      const norm = normalizar(linha.texto);
      if (INICIO_IGNORADO.test(norm)) { ignorando = true; ultimoLanc = null; continue; }
      if (FIM_IGNORADO.test(norm)) { ignorando = false; ultimoLanc = null; continue; }
      if (ignorando) continue;

      // Cabeçalho da tabela: guarda onde ficam as colunas de valor.
      const nomes = linha.itens.map(i => ({ n: normalizar(i.s).replace(/\(r\$\)|r\$|[():]/g, '').trim(), c: i.x + i.w / 2 }));
      const acha = (re) => nomes.find(x => re.test(x.n))?.c;
      const cab = { credito: acha(/^(credito|creditos|entrada|entradas)$/), debito: acha(/^(debito|debitos|saida|saidas)$/), valor: acha(/^valor( lancamento)?$/), saldo: acha(/^saldo$/) };
      const temData = nomes.some(x => /^data/.test(x.n));
      if (temData && (cab.credito || cab.debito || cab.valor)) { colunas = cab; ultimoLanc = null; continue; }

      // Data no começo da linha (1, 2 ou 3 pedaços: "01/12", "01 DEZ", "01" "DEZ" "2026")
      // Pega o menor pedaço que é data; se o próximo pedaço completar a data (o ano), usa também.
      let data = null, usados = 0;
      if (linha.itens[0].x <= largura * 0.35) {
        for (let k = 1; k <= Math.min(3, linha.itens.length); k++) {
          const trecho = linha.itens.slice(0, k).map(i => i.s).join(' ');
          if (!/^[\d\s/.,a-zA-ZçÇ-]+$/.test(trecho) || /\d+,\d{2}/.test(trecho)) break;
          const d = parseDataFlex(trecho, ref);
          if (d && pareceSoData(trecho)) { data = d; usados = k; }
          else if (data) break;
        }
      }

      const resto = linha.itens.slice(usados);
      const valores = resto.filter(i => ehDinheiro(i.s));
      const textos = resto.filter(i => !ehDinheiro(i.s));
      const descricaoBruta = textos.map(i => i.s).join(' ').trim();
      const descNorm = normalizar(descricaoBruta).replace(/^[^a-z0-9]+/, '');

      // Saldo do dia: data + só um número (na coluna de saldo, se houver), sem descrição.
      if (data && valores.length === 1 && !descricaoBruta) {
        const v = parseValor(valores[0].s.replace(/\s+/g, ''));
        if (!isNaN(v)) eventos.push({ tipo: 'saldo', data, valor: v });
        ultimaData = data; ultimoLanc = null;
        continue;
      }

      // Seções "Entradas" / "Saídas" (também "Total de entradas" do Nubank)
      if (SECAO_ENTRADA.test(descNorm) || (!descNorm && SECAO_ENTRADA.test(norm))) { modo = 'entrada'; if (data) ultimaData = data; ultimoLanc = null; continue; }
      if (SECAO_SAIDA.test(descNorm) || (!descNorm && SECAO_SAIDA.test(norm))) { modo = 'saida'; if (data) ultimaData = data; ultimoLanc = null; continue; }

      if (data && !valores.length) {
        // Só a data sozinha vira o "dia atual" (título do grupo). Linha com período
        // ("01 DE AGOSTO DE 2025 a 31 DE AGOSTO DE 2025", repetida no topo das páginas) não.
        if (!descricaoBruta) { ultimaData = data; ultimoLanc = null; continue; }
        if (/^(a|ate)\b/.test(descNorm)) { ultimoLanc = null; continue; }
      }

      if (!valores.length) {
        // Continuação logo abaixo: cada pedaço volta para a sua coluna
        // ("PAGAMENTO DE PIX QR" + "CODE" no tipo, "MARIA MADALENA DOS" + "SANTOS" na descrição).
        if (ultimoLanc && textos.length && linha.y - ultimoLanc.y < 26
            && textos.every(t => ultimoLanc.partes.some(p => Math.abs(p.x - t.x) < 15))) {
          for (const t of textos) ultimoLanc.partes.find(p => Math.abs(p.x - t.x) < 15).s += ' ' + t.s;
          ultimoLanc.y = linha.y;
        }
        continue;
      }
      const dataLanc = data || ultimaData;
      if (!dataLanc || !descricaoBruta || IGNORAR.test(descNorm)) { ultimoLanc = null; continue; }
      if (data) ultimaData = data;

      // Qual número é o valor e qual é o sentido
      let escolhido = null, direcao = null;
      const perto = (c) => valores.map(v => ({ v, d: Math.abs(v.x + v.w / 2 - c) })).sort((a, b) => a.d - b.d)[0];
      if (colunas && (colunas.credito || colunas.debito)) {
        const cand = valores.filter(v => !colunas.saldo || Math.abs(v.x + v.w / 2 - colunas.saldo) > 25);
        for (const v of cand) {
          const c = v.x + v.w / 2;
          const dc = colunas.credito ? Math.abs(c - colunas.credito) : Infinity;
          const dd = colunas.debito ? Math.abs(c - colunas.debito) : Infinity;
          if (Math.min(dc, dd) < 60) { escolhido = v; direcao = dc < dd ? 'entrada' : 'saida'; break; }
        }
      }
      if (!escolhido && colunas?.valor) { const p = perto(colunas.valor); if (p && p.d < 60) escolhido = p.v; }
      if (!escolhido) {
        const semSaldo = colunas?.saldo ? valores.filter(v => Math.abs(v.x + v.w / 2 - colunas.saldo) > 25) : valores;
        escolhido = (semSaldo.length ? semSaldo : valores)[0];
      }
      const bruto = escolhido.s.replace(/\s+/g, '');
      const num = parseValor(bruto);
      if (isNaN(num) || num === 0) continue;
      const temSinal = /^[+-]|^\(|[CD-]$/i.test(bruto.replace(/R\$/i, '')) || /^-?R\$-/.test(bruto);

      if (!direcao) {
        if (temSinal) direcao = num < 0 ? 'saida' : 'entrada';
        else if (ehCartao) direcao = /\b(pagamento (recebido|efetuado)|estorno|credito)\b/.test(descNorm) ? 'entrada' : 'saida';
        else if (modo) direcao = modo;
        else if (usaSinalNaSaida) direcao = 'entrada';
        else if (PALAVRA_ENTRADA.test(descNorm)) direcao = 'entrada';
        else if (PALAVRA_SAIDA.test(descNorm)) direcao = 'saida';
        else direcao = 'saida';
      }
      // Em fatura, valor negativo (pagamento/estorno) é dinheiro voltando para o cartão.
      if (ehCartao && temSinal) direcao = num < 0 ? 'entrada' : 'saida';

      ultimoLanc = { data: dataLanc, partes: textos.map(t => ({ x: t.x, s: t.s })), valor: Math.abs(num), direcao, y: linha.y };
      lancamentos.push(ultimoLanc);
      eventos.push({ tipo: 'lanc', ref: ultimoLanc });
    }
  });

  const banco = nomeDoBanco(textoTodo, (linhasPorPagina[0] || []).slice(0, 12).map(l => l.texto).join('\n'));
  return {
    titular: titularDoPdf(paginas),
    conferencia: conferirPorSaldos(eventos),
    lancamentos: lancamentos.map(l => ({
      data: l.data,
      descricao: tirarDadosPessoais(l.partes.map(p => p.s).join(' - ')) || 'Lançamento',
      valor: Math.round(l.valor * 100) / 100,
      direcao: l.direcao,
      categoriaBanco: null,
    })),
    formato: 'pdf',
    banco: { id: 'pdf', nome: `${banco || 'Banco não identificado'} (PDF${ehCartao ? ', fatura' : ''})`, cartao: ehCartao },
    ehCartao,
    leituraAutomatica: true,
  };
}

/**
 * Confere a leitura com os saldos do dia que o próprio PDF mostra: entre dois saldos,
 * a soma dos lançamentos lidos tem que dar a diferença. Funciona com o extrato do mais
 * novo para o mais antigo (Itaú) ou do mais antigo para o mais novo.
 */
export function conferirPorSaldos(eventos) {
  const idxSaldos = eventos.map((e, i) => (e.tipo === 'saldo' ? i : -1)).filter(i => i >= 0);
  if (idxSaldos.length < 2) return null;
  // Ordem do documento: pelas datas dos próprios saldos (ou dos lançamentos, se empatar).
  const dSaldos = idxSaldos.map(i => eventos[i].data);
  const datas = eventos.filter(e => e.tipo === 'lanc').map(e => e.ref.data);
  const decrescente = dSaldos[0] !== dSaldos[dSaldos.length - 1]
    ? dSaldos[0] > dSaldos[dSaldos.length - 1]
    : datas.length > 1 && datas[0] > datas[datas.length - 1];
  let trechos = 0, certos = 0;
  const falhas = [];
  for (let k = 0; k < idxSaldos.length - 1; k++) {
    const a = eventos[idxSaldos[k]], b = eventos[idxSaldos[k + 1]];
    const meio = eventos.slice(idxSaldos[k] + 1, idxSaldos[k + 1]).filter(e => e.tipo === 'lanc');
    const soma = meio.reduce((s, e) => s + (e.ref.direcao === 'entrada' ? e.ref.valor : -e.ref.valor), 0);
    const esperado = decrescente ? a.valor - b.valor : b.valor - a.valor;
    trechos++;
    if (Math.abs(soma - esperado) < 0.005) certos++;
    else falhas.push({ de: (decrescente ? b : a).data, ate: (decrescente ? a : b).data, lido: Math.round(soma * 100) / 100, esperado: Math.round(esperado * 100) / 100 });
  }
  const iIni = idxSaldos[decrescente ? idxSaldos.length - 1 : 0];
  const iFim = idxSaldos[decrescente ? 0 : idxSaldos.length - 1];
  const primeiro = eventos[iIni], ultimo = eventos[iFim];
  // Período inteiro: do primeiro ao último saldo. Diferenças que aparecem num trecho e voltam
  // no seguinte são movimentações automáticas que o banco não lista (ex.: aplicação automática).
  const entre = eventos.slice(Math.min(iIni, iFim) + 1, Math.max(iIni, iFim)).filter(e => e.tipo === 'lanc');
  const somaTotal = entre.reduce((s, e) => s + (e.ref.direcao === 'entrada' ? e.ref.valor : -e.ref.valor), 0);
  const ok = Math.abs(primeiro.valor + somaTotal - ultimo.valor) < 0.005;
  return {
    porSaldos: true, trechos, certos, falhas, ok,
    saldoInicial: primeiro.valor, saldoFinal: ultimo.valor,
    somaEntradas: Math.round(entre.filter(e => e.ref.direcao === 'entrada').reduce((s, e) => s + e.ref.valor, 0) * 100) / 100,
    somaSaidas: Math.round(entre.filter(e => e.ref.direcao === 'saida').reduce((s, e) => s + e.ref.valor, 0) * 100) / 100,
  };
}
