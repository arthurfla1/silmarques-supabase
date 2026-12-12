import { extrairPaginasPdf, pareceExtratoNubank, lerExtratoNubankPDF } from './extratoPdf';
import { lerTextoDoArquivo, lerExtrato, tipoDoLancamento, formaDoLancamento, categoriaDoBanco, normalizar, parseValor, parseData } from './extratos';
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
    if (!pareceExtratoNubank(paginas)) {
      throw new Error('Por enquanto, em PDF só leio o extrato da conta Nubank. Para os outros bancos (e para a fatura do cartão), exporte o extrato em CSV ou OFX no app ou site do banco.');
    }
    extrato = lerExtratoNubankPDF(paginas);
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
    tipo_transacao: tipoDoLancamento(l, extrato.ehCartao),
    forma: formaDoLancamento(l, extrato.ehCartao),
    categoriaBanco: categoriaDoBanco(l.categoriaBanco),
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
  
  let genAI = null;
  let model = null;
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (apiKey) {
    genAI = new GoogleGenerativeAI(apiKey);
    model = genAI.getGenerativeModel({ 
      model: "gemini-flash-latest",
      generationConfig: { responseMimeType: "application/json" }
    });
  }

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
    const regra = regras?.find(r => t.descricao.toLowerCase().includes(r.palavra_chave.toLowerCase()));
    
    if (regra) {
      paraInserir[i] = { t, categoria: regra.categoria, confirmada: true };
    } else if (t.categoriaBanco) {
      // Categoria que o próprio banco mandou no arquivo: boa sugestão, mas o usuário confirma.
      paraInserir[i] = { t, categoria: t.categoriaBanco, confirmada: false };
    } else {
      paraInserir[i] = { t, categoria: '✨ Outros', confirmada: false };
      transacoesComIA.push({ index: i, descricao: t.descricao });
    }
  }

  // 2. Classificação em Lote com Gemini (apenas as que não tem regra local)
  //    Em blocos de até 80 transações (um mês cheio pode passar de 100).
  //    Na importação de vários arquivos, a mesma descrição não é perguntada de novo (cache).
  const cache = opcoes.cacheCategorias;
  const perguntar = [];
  for (const item of transacoesComIA) {
    const chave = normalizar(item.descricao);
    if (cache && cache.has(chave)) paraInserir[item.index].categoria = cache.get(chave);
    else perguntar.push(item);
  }
  if (model && perguntar.length > 0) {
    for (let ini = 0; ini < perguntar.length; ini += 80) {
      const bloco = perguntar.slice(ini, ini + 80);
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
            const idxObj = bloco[j];
            let resposta = (categoriasIA[j] || '').toLowerCase().replace(/[^a-z_]/g, '');

            let categoriaFinal = '✨ Outros';
            if (matchMap[resposta]) categoriaFinal = matchMap[resposta];
            else {
              const achou = Object.keys(matchMap).find(k => resposta.includes(k));
              if (achou) categoriaFinal = matchMap[achou];
            }
            paraInserir[idxObj.index].categoria = categoriaFinal;
            if (cache && categoriaFinal !== '✨ Outros') cache.set(normalizar(idxObj.descricao), categoriaFinal);
          }
        }
      } catch (e) {
        console.error('Erro na requisição em lote da IA:', e);
        avisar('Erro na IA: ' + e.message);
        break; // IA fora do ar: o resto fica como "Outros" em vez de repetir o erro
      }
    }
  } else if (perguntar.length > 0 && !model) {
    avisar("API Key do Gemini ausente! As transações ficarão como 'Outros'. Verifique se a chave foi inserida corretamente na Vercel e se o deploy foi refeito.");
  }

  // 3. Montar array final
  const origem = extrato.banco && extrato.banco.id !== 'ofx' ? `${extrato.banco.id}_${extrato.formato}` : extrato.formato;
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
      status: 'pendente',
      forma: t.forma,
      responsavel: defaultResponsavel || null,
      visibilidade: defaultVisibilidade || 'Geral',
      cartao_id: defaultCartao || null,
      tipo_transacao: t.tipo_transacao,
      natureza_custo: t.tipo_transacao === 'despesa' ? 'variavel' : null,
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
