// ============================================================
// Extrato em PDF (hoje: conta Nubank).
// ------------------------------------------------------------
// extrairPaginasPdf(file)   -> lê o PDF no navegador com pdf.js e devolve o texto com a posição
//                              de cada pedaço: [{ largura, itens: [{ x, y, s }] }]
// lerExtratoNubankPDF(pags) -> transforma isso nos lançamentos, sem internet nem banco.
//
// O extrato da conta Nubank tem 4 colunas fixas:
//   data (01 FEV 2025) | tipo (Compra no débito / Total de saídas) | contraparte | valor
// e um resumo no topo (saldo inicial, entradas, saídas, saldo final), usado para conferir a leitura.
// ============================================================
import { parseData, parseValor } from './extratos';

/** Lê o PDF (no navegador) e devolve as páginas com os pedaços de texto e suas posições. */
export async function extrairPaginasPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const paginas = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    paginas.push({
      largura: vp.width,
      itens: tc.items
        .filter(i => i.str && i.str.trim())
        .map(i => ({ x: i.transform[4], y: vp.height - i.transform[5], w: i.width, s: i.str.trim() })),
    });
  }
  return paginas;
}

// ── Montagem das linhas ─────────────────────────────────────
function linhasDaPagina(pagina) {
  const itens = [...pagina.itens].sort((a, b) => a.y - b.y || a.x - b.x);
  const linhas = [];
  for (const it of itens) {
    const ultima = linhas[linhas.length - 1];
    if (ultima && Math.abs(ultima.y - it.y) <= 3) ultima.itens.push(it);
    else linhas.push({ y: it.y, itens: [it] });
  }
  linhas.forEach(l => l.itens.sort((a, b) => a.x - b.x));
  return linhas;
}

const DINHEIRO = /^[+-]?\s*(R\$\s*)?[+-]?\s*\d{1,3}(\.\d{3})*,\d{2}$/;
const DATA_NUBANK = /^\d{1,2} [A-ZÇ]{3} \d{4}$/i;
const TOTAL = /^Total de (entradas|sa[ií]das)$/i;
const RODAPE = /^(Tem alguma dúvida|metropolitanas\)|Caso a solução|disponíveis em nubank|Extrato gerado|O saldo líquido|Asseguramos|\d+ de \d+$)/i;

/** Tira CPF/CNPJ, banco, agência e conta: fica só o nome de quem pagou ou recebeu. */
export function limparContraparte(texto) {
  let t = String(texto || '').replace(/\s+/g, ' ').trim();
  const corte = t.search(/\s+-\s+(•|\*|\d{2,3}\.\d{3}\.\d{3}[/-])|\s+-?\s*\(\d{4}\)\s|\s+Agência:/);
  if (corte > 0) t = t.slice(0, corte);
  // CPF/CNPJ sem máscara colado no fim do nome ("FULANO 00848555503")
  t = t.replace(/\s*\b(\d{11}|\d{14})\b.*$/, '');
  return t.replace(/\s+-\s*$/, '').trim();
}

const RESUMO = {
  'saldo inicial': 'saldoInicial',
  'rendimento liquido': 'rendimento',
  'total de entradas': 'entradas',
  'total de saidas': 'saidas',
  'saldo final do periodo': 'saldoFinal',
};
const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** É extrato de conta Nubank? (tem a seção Movimentações com "Total de entradas/saídas") */
export function pareceExtratoNubank(paginas) {
  const textos = paginas.flatMap(p => p.itens.map(i => i.s));
  return textos.includes('Movimentações') && textos.some(s => TOTAL.test(s)) && textos.some(s => DATA_NUBANK.test(s));
}

export function lerExtratoNubankPDF(paginas) {
  const lancamentos = [];
  const resumo = {};
  let direcao = null, data = null, atual = null;

  paginas.forEach((pagina, nPag) => {
    const w = pagina.largura || 595;
    const col = (x) => (x < w * 0.17 ? 'data' : x < w * 0.40 ? 'tipo' : x < w * 0.75 ? 'desc' : 'valor');
    const linhas = linhasDaPagina(pagina);

    // Cabeçalho de toda página: nome, CPF, conta e o período. A tabela começa depois do período
    // (e, na 1ª página, depois de "Movimentações", porque antes vem o resumo).
    let inicio = linhas.findIndex(l => l.itens[0].x < w * 0.17 && /\bDE\b.*\d{4}/i.test(l.itens[0].s)) + 1;
    const mov = linhas.findIndex(l => l.itens.some(i => i.s === 'Movimentações'));
    if (mov >= 0) {
      // Resumo do topo (só na 1ª página)
      for (const l of linhas.slice(inicio, mov)) {
        for (let i = 0; i < l.itens.length - 1; i++) {
          const chave = RESUMO[semAcento(l.itens[i].s)];
          const v = parseValor(l.itens[i + 1].s);
          if (chave && !isNaN(v) && resumo[chave] === undefined) resumo[chave] = v;
        }
      }
      inicio = mov + 1;
    }
    if (nPag > 0 && inicio === 0) inicio = 0;

    for (const linha of linhas.slice(inicio)) {
      const primeiro = linha.itens[0];
      if (RODAPE.test(primeiro.s)) { atual = null; continue; }
      const porCol = { data: [], tipo: [], desc: [], valor: [] };
      linha.itens.forEach(i => porCol[col(i.x)].push(i.s));
      const valorTxt = porCol.valor.find(s => DINHEIRO.test(s));

      if (porCol.data.length) {
        const d = parseData(porCol.data[0]);
        if (!d) { atual = null; continue; } // texto do rodapé na coluna da esquerda
        data = d;
      }
      const tipo = porCol.tipo.join(' ').trim();
      if (TOTAL.test(tipo)) {
        direcao = /entradas/i.test(tipo) ? 'entrada' : 'saida';
        atual = null;
        continue;
      }
      if (tipo && valorTxt && data && direcao) {
        atual = {
          data,
          tipo,
          contraparte: porCol.desc.join(' '),
          valor: Math.abs(parseValor(valorTxt)),
          direcao,
        };
        lancamentos.push(atual);
        continue;
      }
      // Linha sem valor logo abaixo de um lançamento: continuação.
      // Na coluna do tipo ("Estorno - Transferência enviada pelo" / "Pix") ou da contraparte (CNPJ, banco...).
      if (!valorTxt && atual) {
        if (tipo) atual.tipo += ' ' + tipo;
        if (porCol.desc.length) atual.contraparte += ' ' + porCol.desc.join(' ');
      }
    }
  });

  const finais = lancamentos.map(l => {
    const nome = limparContraparte(l.contraparte);
    return {
      data: l.data,
      descricao: nome && nome.toLowerCase() !== l.tipo.toLowerCase() ? `${l.tipo} - ${nome}` : l.tipo,
      valor: l.valor,
      direcao: l.direcao,
      categoriaBanco: null,
    };
  });

  const soma = (dir) => Math.round(finais.filter(l => l.direcao === dir).reduce((s, l) => s + l.valor, 0) * 100) / 100;
  const conferencia = {
    ...resumo,
    somaEntradas: soma('entrada'),
    somaSaidas: soma('saida'),
  };
  if (resumo.entradas !== undefined && resumo.saidas !== undefined) {
    conferencia.ok = Math.abs(conferencia.somaEntradas - Math.abs(resumo.entradas)) < 0.005
      && Math.abs(conferencia.somaSaidas - Math.abs(resumo.saidas)) < 0.005;
  }

  return {
    lancamentos: finais,
    titular: titularDoPdf(paginas),
    formato: 'pdf',
    banco: { id: 'nubank', nome: 'Nubank (conta, PDF)', cartao: false },
    ehCartao: false,
    conferencia,
  };
}

/** Nome do titular: a linha de texto logo acima da que tem "CPF" na 1ª página. */
export function titularDoPdf(paginas) {
  const itens = [...(paginas[0]?.itens || [])].sort((a, b) => a.y - b.y || a.x - b.x);
  const iCpf = itens.findIndex(i => /\bCPF\b/i.test(i.s));
  if (iCpf <= 0) return null;
  const yCpf = itens[iCpf].y;
  const acima = itens.filter(i => i.y < yCpf - 2 && yCpf - i.y < 30);
  const yNome = Math.max(...acima.map(i => i.y));
  const nome = acima.filter(i => Math.abs(i.y - yNome) <= 3).map(i => i.s).join(' ').trim();
  return /^[A-Za-zÀ-ÿ' ]{5,}$/.test(nome) && nome.trim().split(/\s+/).length >= 2 ? nome.trim() : null;
}
