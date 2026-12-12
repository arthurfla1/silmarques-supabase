import { extrairPaginasPdf, pareceExtratoNubank, lerExtratoNubankPDF } from './extratoPdf';
import { lerExtratoPdfGenerico, tirarDadosPessoais } from './extratoPdfGenerico';
import { lerTextoDoArquivo, lerExtrato, tipoDoLancamento, formaDoLancamento, categoriaDoBanco, normalizar, parseValor, parseData, movimentoCofrinho } from './extratos';
import { CATEGORIA_COFRINHO_GUARDADO, CATEGORIA_COFRINHO_RESGATE } from './constants';
import { regraBate } from './criterios';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { supabase } from './supabase';

async function hashString(str) {
  const msgUint8 = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

const EXTENSOES_NAO_SUPORTADAS = {
  xls: 'Planilha do Excel (.xls/.xlsx) ainda não é lida. Abra no Excel ou Google Planilhas e salve como CSV, ou exporte em OFX no banco.',
  xlsx: 'Planilha do Excel (.xls/.xlsx) ainda não é lida. Abra no Excel ou Google Planilhas e salve como CSV, ou exporte em OFX no banco.',
};

const chaveDuplicata = (vencimento, descricao, valor) => `${vencimento}|${normalizar(descricao)}|${Number(valor).toFixed(2)}`;

/**
 * Lê o extrato (CSV ou OFX de vários bancos), classifica e devolve as contas prontas para a prévia.
 * contasExistentes: contas já cadastradas, para marcar o que seria importado em dobro.
 */
export async function processarExtratoCSV(file, householdId, defaultResponsavel, defaultVisibilidade, defaultCartao, contasExistentes = [], opcoes = {}) {
  // Na importação de vários arquivos os avisos são juntados e mostrados uma vez só.
  const avisar = opcoes.avisar || ((msg) => alert(msg));
  // 1. Ler o arquivo (UTF-8 ou Windows-1252) e reconhecer o formato
  const ext = String(file.name || '').toLowerCase().split('.').pop();
  if (EXTENSOES_NAO_SUPORTADAS[ext]) throw new Error(EXTENSOES_NAO_SUPORTADAS[ext]);
  let extrato;
  if (ext === 'pdf') {
    // PDF: hoje só o extrato da conta Nubank (o layout é fixo e dá para conferir com o resumo do próprio PDF).
    let paginas;
    try {
      paginas = await extrairPaginasPdf(file);
    } catch {
      throw new Error('Não consegui abrir este PDF. Se ele tiver senha, exporte de novo sem senha, ou use CSV/OFX.');
    }
    if (pareceExtratoNubank(paginas)) {
      extrato = lerExtratoNubankPDF(paginas); // layout conhecido, conferido com o resumo do PDF
    } else {
      extrato = lerExtratoPdfGenerico(paginas); // qualquer banco: data + valor por linha
      if (extrato.lancamentos.length === 0) {
        const model = criarModeloGemini();
        if (!model) {
          throw new Error('Não encontrei lançamentos neste PDF. Se ele for uma imagem (escaneado), exporte de novo pelo app ou site do banco, ou use CSV/OFX.');
        }
        extrato = await lerPdfComIA(paginas, model, extrato);
        if (extrato.lancamentos.length === 0) {
          throw new Error('Nem a leitura automática nem a IA encontraram lançamentos neste PDF. Exporte em CSV ou OFX pelo app ou site do banco.');
        }
      }
    }
  } else {
    const texto = await lerTextoDoArquivo(file);
    extrato = lerExtrato(texto, { nomeArquivo: file.name, cartao: !!defaultCartao });
  }
  if (extrato.formato === 'csv' && !extrato.cabecalho && extrato.lancamentos.length === 0) {
    throw new Error('Não consegui achar as colunas de data, descrição e valor neste arquivo. Confira se é o extrato exportado em CSV ou OFX pelo banco.');
  }

  // 2. Registrar a importação no banco
  const { data: importacao } = await supabase
    .from('importacoes')
    .insert({
      household_id: householdId,
      nome_arquivo: file.name,
      tipo_arquivo: extrato.formato,
      status: 'processando'
    })
    .select()
    .single();

  // 3. Lançamentos -> transações
  const transacoesBrutas = extrato.lancamentos.map(l => ({
    data: l.data,
    descricao: l.descricao,
    valor: Math.round(l.valor * 100) / 100,
    tipo_transacao: tipoDoLancamento(l, extrato.ehCartao, extrato.titular),
    forma: formaDoLancamento(l, extrato.ehCartao),
    categoriaBanco: categoriaDoBanco(l.categoriaBanco),
    cofrinho: movimentoCofrinho(l),
  }));

  // 4. Hash (base da deduplicação). Duas compras iguais no mesmo dia viram #1 e #2, não uma só.
  const ocorrencias = {};
  const transacoesNovas = [];
  for (const t of transacoesBrutas) {
    const base = `${t.data}_${t.descricao}_${t.valor}`;
    ocorrencias[base] = (ocorrencias[base] || 0) + 1;
    const hash = await hashString(ocorrencias[base] > 1 ? `${base}#${ocorrencias[base]}` : base);
    transacoesNovas.push({ ...t, hash });
  }

  // Marca o que já está cadastrado (mesmo hash, ou mesma data + descrição + valor).
  const hashesExistentes = new Set(contasExistentes.map(c => c.hash_dedup).filter(Boolean));
  // Também pergunta ao banco pelos hashes deste arquivo: a lista da tela pode não ter tudo
  // (o Supabase devolve no máximo 1000 linhas por consulta).
  const todosHashes = transacoesNovas.map(t => t.hash);
  for (let i = 0; i < todosHashes.length; i += 150) {
    const { data } = await supabase.from('contas').select('hash_dedup')
      .eq('household_id', householdId).in('hash_dedup', todosHashes.slice(i, i + 150));
    (data || []).forEach(c => c.hash_dedup && hashesExistentes.add(c.hash_dedup));
  }
  // Mesma data + descrição + valor (ex.: conta lançada à mão): conta QUANTAS já existem, para que
  // a 2ª compra igual no mesmo dia (que não estava na importação anterior) não seja descartada.
  const quantasExistem = {};
  contasExistentes.forEach(c => { const k = chaveDuplicata(c.vencimento, c.descricao, c.valor); quantasExistem[k] = (quantasExistem[k] || 0) + 1; });
  const vistasNoArquivo = {};

  if (transacoesNovas.length === 0) {
    return { transacoes: [], duplicados: 0, importacao_id: importacao?.id, formato: resumoFormato(extrato) };
  }

  // 5. Classificação
  const { data: regras } = await supabase.from('regras_classificacao').select('*').eq('household_id', householdId);
  
  const model = criarModeloGemini();

  const matchMap = {
    'agua': '💧 Água', 'energia': '⚡ Energia', 'internet': '🌐 Internet',
    'telefone': '📱 Telefone', 'condominio': '🏢 Condomínio', 'gas': '🔥 Gás',
    'streaming': '📺 Streaming', 'escola': '📚 Escola', 'cartoes': '💳 Cartões',
    'financiamentos': '🏦 Financiamentos', 'aluguel': '🏠 Aluguel', 'seguro': '🛡️ Seguro Residencial',
    'impostos': '🧾 Impostos', 'cinema': '🍿 Cinema', 'restaurantes': '🍽️ Restaurantes',
    'padaria': '🥖 Padaria', 'shopping': '🛍️ Compras em Shopping', 'online': '📦 Compras Online',
    'supermercado': '🛒 Supermercado', 'farmacia': '💊 Farmácia', 'transporte': '🚗 Transporte/Combustível',
    'pet': '🐶 Pet', 'salario': '💰 Salário', 'renda_extra': '🚀 Renda Extra / Freelance',
    'rendimentos': '📈 Rendimentos / Investimentos', 'presente': '🎁 Presente / Doação',
    'emprestimo': '🤝 Empréstimo Recebido', 'venda': '📦 Venda de Itens',
    'transferencia': '🔄 Transferência', 'outros': '✨ Outros'
  };

  const chavesPermitidas = Object.keys(matchMap).join(', ');

  // 1. Pre-process and find matching local rules
  const transacoesComIA = [];
  const paraInserir = [];
  
  for (let i = 0; i < transacoesNovas.length; i++) {
    const t = transacoesNovas[i];
    // Regra criada pelo usuário: compara sem acento/maiúscula; a mais específica (texto maior) ganha.
    const regra = (regras || [])
      .filter(r => r.palavra_chave && regraBate(r.palavra_chave, t.descricao))
      .sort((a, b) => b.palavra_chave.length - a.palavra_chave.length)[0];

    if (regra) {
      if (regra.tipo_transacao) t.tipo_transacao = regra.tipo_transacao;
      paraInserir[i] = { t, categoria: regra.categoria, confirmada: true };
    } else if (t.tipo_transacao === 'transferencia' && t.cofrinho) {
      // Aplicação / resgate de cofrinho ou caixinha: a categoria guarda se entrou ou saiu.
      paraInserir[i] = { t, categoria: t.cofrinho === 'guardado' ? CATEGORIA_COFRINHO_GUARDADO : CATEGORIA_COFRINHO_RESGATE, confirmada: true };
    } else if (t.tipo_transacao === 'transferencia') {
      // Transferência entre contas próprias, aplicação/resgate: não precisa de IA.
      paraInserir[i] = { t, categoria: '🔄 Transferência', confirmada: false };
    } else if (t.categoriaBanco) {
      // Categoria que o próprio banco mandou no arquivo: boa sugestão, mas o usuário confirma.
      paraInserir[i] = { t, categoria: t.categoriaBanco, confirmada: false };
    } else if (categoriaPorPalavra(t.descricao, t.tipo_transacao)) {
      // Palavras óbvias (iFood, farmácia, posto, rendimento...) já resolvem sem gastar IA.
      paraInserir[i] = { t, categoria: matchMap[categoriaPorPalavra(t.descricao, t.tipo_transacao)], confirmada: false };
    } else {
      paraInserir[i] = { t, categoria: '✨ Outros', confirmada: false };
      transacoesComIA.push({ index: i, descricao: t.descricao });
    }
  }

  // 2. Classificação em Lote com Gemini (apenas as que não tem regra local)
  //    Em blocos de até 80 transações (um mês cheio pode passar de 100).
  //    Na importação de vários arquivos, a mesma descrição não é perguntada de novo (cache).
  const cache = opcoes.cacheCategorias;
  const estadoIA = opcoes.estadoIA || {};
  const pendentes = [];
  for (const item of transacoesComIA) {
    const chave = normalizar(item.descricao);
    if (cache && cache.has(chave)) paraInserir[item.index].categoria = cache.get(chave);
    else pendentes.push({ ...item, chave });
  }
  // Cada descrição diferente é perguntada uma vez só (extrato repete muito "PIX ENVIADO FULANO").
  const porChave = new Map();
  pendentes.forEach(item => {
    if (!porChave.has(item.chave)) porChave.set(item.chave, { descricao: item.descricao, indices: [] });
    porChave.get(item.chave).indices.push(item.index);
  });
  const perguntar = [...porChave.values()];
  if (model && perguntar.length > 0 && !estadoIA.esgotada) {
    for (let ini = 0; ini < perguntar.length; ini += 150) {
      const bloco = perguntar.slice(ini, ini + 150);
      try {
        const prompt = `Classifique as seguintes transações bancárias.
Escolha apenas UMA chave desta lista para cada transação: ${chavesPermitidas}.
Retorne APENAS um array JSON válido (sem formatação markdown, sem blocos \`\`\`json), contendo APENAS strings, onde cada elemento corresponde, na mesma ordem exata, à categoria da transação correspondente.

Transações:
${bloco.map(x => `- ${x.descricao}`).join('\n')}`;

        const result = await model.generateContent(prompt);
        const text = result.response.text().trim().replace(/^```(json)?|```$/g, '').trim();

        let categoriasIA = [];
        try {
          categoriasIA = JSON.parse(text);
        } catch (e) {
          console.error('Falha ao fazer parse do JSON da IA:', text);
        }

        if (Array.isArray(categoriasIA)) {
          for (let j = 0; j < bloco.length; j++) {
            const resposta = String(categoriasIA[j] || '').toLowerCase().replace(/[^a-z_]/g, '');
            let categoriaFinal = '✨ Outros';
            if (matchMap[resposta]) categoriaFinal = matchMap[resposta];
            else {
              const achou = Object.keys(matchMap).find(k => resposta.includes(k));
              if (achou) categoriaFinal = matchMap[achou];
            }
            bloco[j].indices.forEach(idx => { paraInserir[idx].categoria = categoriaFinal; });
            if (cache && categoriaFinal !== '✨ Outros') cache.set(normalizar(bloco[j].descricao), categoriaFinal);
          }
        }
      } catch (e) {
        console.error('Erro na requisição em lote da IA:', e);
        estadoIA.esgotada = true; // não tenta de novo nos próximos arquivos desta importação
        avisar(mensagemErroIA(e));
        break; // IA fora do ar: o resto fica como "Outros" em vez de repetir o erro
      }
    }
  } else if (perguntar.length > 0 && !model) {
    avisar("API Key do Gemini ausente! As transações ficarão como 'Outros'. Verifique se a chave foi inserida corretamente na Vercel e se o deploy foi refeito.");
  }

  // 3. Montar array final
  const origem = extrato.banco && !['ofx', 'pdf'].includes(extrato.banco.id) ? `${extrato.banco.id}_${extrato.formato}` : extrato.formato;
  let duplicados = 0;
  const resultados = paraInserir.map(({ t, categoria, confirmada }) => {
    const chave = chaveDuplicata(t.data, t.descricao, t.valor);
    vistasNoArquivo[chave] = (vistasNoArquivo[chave] || 0) + 1;
    const duplicada = hashesExistentes.has(t.hash) || vistasNoArquivo[chave] <= (quantasExistem[chave] || 0);
    if (duplicada) duplicados++;
    return {
      household_id: householdId,
      descricao: t.descricao,
      categoria: categoria,
      valor: t.valor,
      vencimento: t.data,
      // Extrato de conta = já aconteceu (paga). Fatura de cartão = em aberto até pagar a fatura.
      status: extrato.ehCartao ? 'pendente' : 'paga',
      forma: t.forma,
      responsavel: defaultResponsavel || null,
      visibilidade: defaultVisibilidade || 'Geral',
      // Só fatura de cartão é ligada ao cartão escolhido; extrato da conta corrente não.
      cartao_id: extrato.ehCartao ? (defaultCartao || null) : null,
      tipo_transacao: t.tipo_transacao,
      natureza_custo: t.tipo_transacao === 'despesa' ? 'variavel' : null,
      banco: nomeDoBanco(extrato),
      hash_dedup: t.hash,
      importacao_id: importacao?.id,
      categoria_confirmada: confirmada,
      origem_importacao: origem,
      duplicada, // só para a tela de prévia; não vai para o banco
    };
  });

  return {
    transacoes: resultados,
    duplicados,
    importacao_id: importacao?.id,
    formato: resumoFormato(extrato),
  };
}

function resumoFormato(extrato) {
  return {
    tipo: extrato.formato,
    banco: extrato.banco?.nome || null,
    ehCartao: extrato.ehCartao,
    total: extrato.lancamentos.length,
    conferencia: extrato.conferencia || null,
    leituraAutomatica: !!extrato.leituraAutomatica,
    lidoPorIA: !!extrato.lidoPorIA,
  };
}

// Mantidos aqui porque outras partes do app e os testes importam deste arquivo.
export { parseValor, parseData };

/**
 * Lê vários extratos em sequência (ex.: 72 PDFs mensais). Um arquivo com problema não
 * derruba os outros. O que aparece repetido entre arquivos (meses que se sobrepõem) ou já
 * cadastrado vem marcado como duplicado. Avisos (ex.: IA fora do ar) são juntados, sem repetir.
 */
export async function processarVariosExtratos(files, householdId, defaultResponsavel, defaultVisibilidade, defaultCartao, contasExistentes = [], { onProgresso } = {}) {
  const lista = [...files].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  const avisos = new Set();
  const cacheCategorias = new Map();
  const estadoIA = {};
  const conhecidas = [...contasExistentes];
  const arquivos = [];
  const transacoes = [];
  for (let i = 0; i < lista.length; i++) {
    const f = lista[i];
    onProgresso?.({ atual: i + 1, total: lista.length, nome: f.name });
    try {
      const r = await processarExtratoCSV(f, householdId, defaultResponsavel, defaultVisibilidade, defaultCartao, conhecidas, {
        avisar: (msg) => avisos.add(msg),
        cacheCategorias,
        estadoIA,
      });
      r.transacoes.forEach(t => { t.arquivo = f.name; });
      transacoes.push(...r.transacoes);
      conhecidas.push(...r.transacoes.filter(t => !t.duplicada)
        .map(t => ({ hash_dedup: t.hash_dedup, vencimento: t.vencimento, descricao: t.descricao, valor: t.valor })));
      arquivos.push({ nome: f.name, ok: true, total: r.transacoes.length, duplicados: r.duplicados, formato: r.formato, importacao_id: r.importacao_id });
    } catch (e) {
      arquivos.push({ nome: f.name, ok: false, erro: e.message || 'Erro ao ler o arquivo.' });
    }
  }
  return {
    transacoes,
    arquivos,
    avisos: [...avisos],
    duplicados: transacoes.filter(t => t.duplicada).length,
  };
}

const CAMPOS_SO_DA_PREVIA = ['selected', 'justificativa', 'duplicada', 'arquivo', 'salva'];

/**
 * Grava as transações em blocos. O banco ignora o que já existe (mesmo hash na residência,
 * índice da migration 017), então repetir depois de uma falha não duplica nada.
 * Devolve os hashes gravados (ou já existentes) e, se algum bloco falhar, o erro.
 */
export async function salvarTransacoesImportadas(transacoes, { tamanhoBloco = 200, onProgresso } = {}) {
  const hashesSalvos = [];
  let inseridas = 0; // gravadas agora (o resto já existia e o banco ignorou)
  for (let i = 0; i < transacoes.length; i += tamanhoBloco) {
    const bloco = transacoes.slice(i, i + tamanhoBloco).map(t => {
      const linha = { ...t };
      CAMPOS_SO_DA_PREVIA.forEach(c => delete linha[c]);
      return linha;
    });
    let { data, error } = await supabase.from('contas')
      .upsert(bloco, { onConflict: 'household_id,hash_dedup', ignoreDuplicates: true })
      .select('hash_dedup');
    if (error && /no unique or exclusion constraint/i.test(error.message || '')) {
      // Banco ainda sem a migration 017: grava do jeito antigo.
      ({ data, error } = await supabase.from('contas').insert(bloco).select('hash_dedup'));
    }
    if (error) return { hashesSalvos, inseridas, erro: error.message || String(error) };
    inseridas += (data || []).length;
    hashesSalvos.push(...bloco.map(t => t.hash_dedup));
    onProgresso?.(Math.min(i + tamanhoBloco, transacoes.length), transacoes.length);
  }
  return { hashesSalvos, inseridas, erro: null };
}

function criarModeloGemini() {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenerativeAI(apiKey).getGenerativeModel({
    model: 'gemini-flash-latest',
    generationConfig: { responseMimeType: 'application/json' },
  });
}

/**
 * Último recurso para PDF de layout que a leitura automática não entendeu: manda o TEXTO
 * (sem CPF, CNPJ, agência e conta) para a IA montar a lista. Vem marcado para conferir.
 */
async function lerPdfComIA(paginas, model, base) {
  const linhas = paginas.flatMap(p => {
    const itens = [...p.itens].sort((a, b) => a.y - b.y || a.x - b.x);
    const out = [];
    for (const it of itens) {
      const ult = out[out.length - 1];
      if (ult && Math.abs(ult.y - it.y) <= 3) ult.t += '  ' + it.s; else out.push({ y: it.y, t: it.s });
    }
    return out.map(l => tirarDadosPessoais(l.t)).filter(Boolean);
  });
  const lancamentos = [];
  let ehCartao = false;
  for (let i = 0; i < linhas.length; i += 250) {
    const prompt = `Abaixo está o texto de um extrato bancário ou fatura de cartão brasileiro, linha a linha.
Extraia SOMENTE os lançamentos realizados (ignore saldos, totais, limites, resumos e lançamentos futuros).
Responda APENAS com JSON: {"fatura": true|false, "lancamentos": [{"data": "AAAA-MM-DD", "descricao": "texto", "valor": 12.34, "direcao": "entrada"|"saida"}]}
"valor" é sempre positivo; "direcao" é "saida" para gasto/débito/pagamento feito e "entrada" para crédito/recebimento/estorno.

${linhas.slice(i, i + 250).join('\n')}`;
    try {
      const r = await model.generateContent(prompt);
      const json = JSON.parse(r.response.text().trim().replace(/^```(json)?|```$/g, '').trim());
      if (json.fatura) ehCartao = true;
      for (const l of json.lancamentos || []) {
        const data = parseData(l.data);
        const valor = Math.abs(Number(l.valor));
        if (!data || !valor || !l.descricao) continue;
        lancamentos.push({ data, descricao: tirarDadosPessoais(String(l.descricao)).slice(0, 140), valor: Math.round(valor * 100) / 100, direcao: l.direcao === 'entrada' ? 'entrada' : 'saida', categoriaBanco: null });
      }
    } catch (e) {
      console.error('IA não conseguiu ler o PDF:', e);
      if (ehLimiteDaIA(e)) throw new Error(mensagemErroIA(e));
    }
  }
  return { ...base, lancamentos, ehCartao, lidoPorIA: true, leituraAutomatica: true, conferencia: null,
    banco: { ...base.banco, nome: base.banco.nome.replace('(PDF', '(PDF lido pela IA') } };
}

/** O Gemini grátis tem limite de pedidos por dia/minuto: erro 429 / "quota". */
export function ehLimiteDaIA(e) {
  const m = String(e?.message || e || '');
  return /\b429\b|quota|rate.?limit|resource.?exhausted|too many requests/i.test(m);
}

export function mensagemErroIA(e) {
  if (ehLimiteDaIA(e)) {
    return 'A IA que sugere as categorias atingiu o limite gratuito do Gemini (pedidos por dia). ' +
      'O extrato foi lido normalmente: os lançamentos que ela não classificou ficaram como "Outros" — ' +
      'dá para ajustar na revisão, ou importar de novo amanhã (não duplica).';
  }
  return 'A IA que sugere as categorias falhou (' + String(e?.message || e).slice(0, 160) + '). ' +
    'O extrato foi lido normalmente; os lançamentos sem categoria ficaram como "Outros".';
}

// Palavras que resolvem a categoria sem IA. Devolve a chave do matchMap ou null.
const PALAVRAS_CATEGORIA = [
  ['rendimentos', /\b(rend(imento)?s? pago|rendimento|juros (s\/ )?(capital|poupanca)|dividendo|remuneracao aplicacao)/],
  ['salario', /\b(salario|folha de pagamento|pagto salario|proventos|vencimentos)\b/],
  ['restaurantes', /\b(ifood|ifd\*|restaurante|lanchonete|burger|mcdonald|habib|pizzaria|churrascaria|rappi)/],
  ['padaria', /\b(padaria|panificadora|panificacao)/],
  ['supermercado', /\b(supermercado|supermerc|mercadinho|atacadao|assai|atacarejo|carrefour|gbarbosa|g barbosa|hiperideal|extra hiper|pao de acucar|mateus)/],
  ['farmacia', /\b(farmacia|drogaria|droga raia|drogasil|pague menos|panvel|pacheco)/],
  ['transporte', /\b(posto|combustive|auto posto|shell|ipiranga|petrobras|br mania|uber|99 ?app|99pop|estacionamento|pedagio|sem parar|veloe|conectcar)/],
  ['streaming', /\b(netflix|spotify|disney|prime video|amazon prime|hbo|max\.com|globoplay|youtube premium|deezer|apple\.com\/bill|paramount)/],
  ['energia', /\b(energisa|coelba|enel|neoenergia|cemig|copel|celpe|cosern|light s\.?a|equatorial)/],
  ['agua', /\b(deso|saneamento|sabesp|embasa|compesa|cagece|casal|caern|copasa|cedae)\b/],
  ['internet', /\b(internet|fibra|net virtua|brisanet|desktop)\b/],
  ['online', /\b(mercado ?livre|mercadolivre|shopee|amazon|magalu|magazine luiza|aliexpress|shein|americanas)/],
  ['impostos', /\b(iof|darf|ipva|iptu|das simples|gru|tributo|imposto)\b/],
  ['cartoes', /\b(pagamento (de )?fatura|pagto fatura|fatura cartao|pag fatura|int fatura)/],
  ['seguro', /\bseguro\b/],
  ['aluguel', /\baluguel\b/],
  ['condominio', /\bcondominio\b/],
  ['pet', /\b(petshop|pet shop|petz|cobasi|veterinari)/],
  ['cinema', /\b(cinema|cinemark|cinepolis|ingresso\.com)/],
];
export function categoriaPorPalavra(descricao, tipo) {
  const d = normalizar(descricao || '');
  for (const [chave, re] of PALAVRAS_CATEGORIA) {
    if (!re.test(d)) continue;
    // Entrada só pode ser categoria de entrada; saída só de saída.
    const deEntrada = ['rendimentos', 'salario'].includes(chave);
    if (tipo === 'receita' ? deEntrada : !deEntrada) return chave;
  }
  return null;
}

/** Nome limpo do banco do extrato ("Itaú (PDF, fatura)" -> "Itaú"); null se não reconhecido. */
export function nomeDoBanco(extrato) {
  const nome = String(extrato?.banco?.nome || '').replace(/\s*\(.*\)\s*$/, '').trim();
  if (!nome || /^(pdf|ofx|csv|desconhecido|gen[eé]rico|banco)$/i.test(nome) || /n[aã]o identificado|gen[eé]rico|desconhecido/i.test(nome)) return null;
  return nome;
}
