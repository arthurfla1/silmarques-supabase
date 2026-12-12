// Critérios do histórico de contas: busca, filtros, agrupamento de parecidos e
// a tradução de "natureza escolhida na tela" -> campos gravados no banco.
import {
  CONTA_CATEGORIAS, RECEITA_CATEGORIAS, TRANSFERENCIA_CATEGORIAS,
  CATEGORIA_COFRINHO_GUARDADO, CATEGORIA_COFRINHO_RESGATE,
  naturezaDe, situacaoDe,
} from './constants';
import { normalizar } from './extratos';

/** Naturezas que o usuário escolhe na tela (cofrinho separado em guardar e resgatar). */
export const NATUREZAS_EDITAVEIS = [
  { k: 'despesa', l: 'Despesa (eu pago)' },
  { k: 'receita', l: 'Receita (eu recebo)' },
  { k: 'guardado', l: '🐷 Guardar no cofrinho' },
  { k: 'resgate', l: '🐷 Resgate do cofrinho' },
  { k: 'movimentacao', l: '↔ Entre minhas contas / fatura' },
];

/** Natureza "editável" de um lançamento (cofrinho dividido em guardado/resgate). */
export function naturezaEditavel(c) {
  const n = naturezaDe(c);
  if (n !== 'reserva') return n;
  return c.categoria === CATEGORIA_COFRINHO_RESGATE ? 'resgate' : 'guardado';
}

/** Categorias que fazem sentido para cada natureza. */
export function categoriasDaNatureza(k) {
  if (k === 'receita') return RECEITA_CATEGORIAS;
  if (k === 'guardado') return [CATEGORIA_COFRINHO_GUARDADO];
  if (k === 'resgate') return [CATEGORIA_COFRINHO_RESGATE];
  if (k === 'movimentacao') return TRANSFERENCIA_CATEGORIAS.filter(c => c !== CATEGORIA_COFRINHO_GUARDADO && c !== CATEGORIA_COFRINHO_RESGATE);
  return CONTA_CATEGORIAS;
}

/**
 * Campos a gravar quando o usuário define natureza (+ categoria opcional).
 * A categoria só é mantida se combinar com a natureza; senão, usa a padrão.
 */
export function alteracaoParaNatureza(k, categoria, atual = {}) {
  const permitidas = categoriasDaNatureza(k);
  const escolhida = categoria && (permitidas.includes(categoria) || k === 'despesa' || k === 'receita') ? categoria : null;
  const base = { categoria_confirmada: true };
  if (k === 'despesa') {
    const cat = escolhida || (CONTA_CATEGORIAS.includes(atual.categoria) ? atual.categoria : '✨ Outros');
    return { ...base, tipo_transacao: 'despesa', categoria: cat, natureza_custo: atual.natureza_custo || 'variavel' };
  }
  if (k === 'receita') {
    const cat = escolhida || (RECEITA_CATEGORIAS.includes(atual.categoria) ? atual.categoria : '✨ Outras Receitas');
    return { ...base, tipo_transacao: 'receita', categoria: cat, natureza_custo: null };
  }
  if (k === 'guardado') return { ...base, tipo_transacao: 'transferencia', categoria: CATEGORIA_COFRINHO_GUARDADO, natureza_custo: null };
  if (k === 'resgate') return { ...base, tipo_transacao: 'transferencia', categoria: CATEGORIA_COFRINHO_RESGATE, natureza_custo: null };
  return { ...base, tipo_transacao: 'transferencia', categoria: escolhida || '🔄 Transferência', natureza_custo: null };
}

/** Natureza -> tipo_transacao gravado na regra automática. */
export const tipoDaNatureza = (k) => (k === 'despesa' || k === 'receita' ? k : 'transferencia');

// ── Busca ───────────────────────────────────────────────────────────────────
const soDigitos = (s) => String(s).replace(/[^\d,.-]/g, '');

/**
 * Busca livre: descrição, categoria, forma, responsável, banco e valor
 * ("60", "60,00", "1.287,91"). Várias palavras = todas precisam aparecer.
 */
export function bateNaBusca(c, termo) {
  const t = normalizar(termo || '');
  if (!t) return true;
  const alvo = normalizar([c.descricao, c.categoria, c.forma, c.responsavel, c.banco].filter(Boolean).join(' '));
  const valor = Number(c.valor || 0);
  const valorTxt = [valor.toFixed(2).replace('.', ','), valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 }), String(valor)];
  return t.split(' ').every(p => {
    if (alvo.includes(p)) return true;
    const n = soDigitos(p);
    return n.length > 0 && n === p && valorTxt.some(v => v === n || v.startsWith(n + ','));
  });
}

// ── Filtros avançados ───────────────────────────────────────────────────────
export const FILTROS_VAZIOS = {
  busca: '', natureza: 'todas', situacao: 'todas', categoria: '', forma: '', banco: '',
  origem: 'todas', revisar: false, valorMin: '', valorMax: '', ordem: 'data_desc',
};

export function aplicarFiltros(contas, f) {
  const min = f.valorMin === '' ? null : Number(String(f.valorMin).replace(',', '.'));
  const max = f.valorMax === '' ? null : Number(String(f.valorMax).replace(',', '.'));
  const lista = contas.filter(c => {
    if (!bateNaBusca(c, f.busca)) return false;
    const s = situacaoDe(c);
    if (f.natureza !== 'todas' && s.natureza !== f.natureza) return false;
    if (f.situacao === 'aberto' && s.feito) return false;
    if (f.situacao === 'feito' && !s.feito) return false;
    if (f.situacao === 'atrasado' && !s.alerta) return false;
    if (f.categoria && c.categoria !== f.categoria) return false;
    if (f.forma && (c.forma || '') !== f.forma) return false;
    if (f.banco && (c.banco || '') !== f.banco) return false;
    if (f.origem === 'importado' && !c.origem_importacao) return false;
    if (f.origem === 'manual' && c.origem_importacao) return false;
    if (f.revisar && c.categoria_confirmada !== false) return false;
    const v = Number(c.valor || 0);
    if (min !== null && !Number.isNaN(min) && v < min) return false;
    if (max !== null && !Number.isNaN(max) && v > max) return false;
    return true;
  });
  const ordens = {
    data_desc: (a, b) => String(b.vencimento).localeCompare(String(a.vencimento)),
    data_asc: (a, b) => String(a.vencimento).localeCompare(String(b.vencimento)),
    valor_desc: (a, b) => Number(b.valor) - Number(a.valor),
    valor_asc: (a, b) => Number(a.valor) - Number(b.valor),
  };
  return lista.sort(ordens[f.ordem] || ordens.data_desc);
}

/** Quantos filtros estão ligados (para o botão "Filtros (3)"). */
export function filtrosAtivos(f) {
  let n = 0;
  if (f.natureza !== 'todas') n++;
  if (f.situacao !== 'todas') n++;
  ['categoria', 'forma', 'banco', 'valorMin', 'valorMax'].forEach(k => { if (f[k] !== '' && f[k] != null) n++; });
  if (f.origem !== 'todas') n++;
  if (f.revisar) n++;
  return n;
}

/** Valores distintos (com contagem) para montar os selects de filtro. */
export function opcoesDe(contas, campo) {
  const m = new Map();
  contas.forEach(c => { const v = c[campo]; if (v) m.set(v, (m.get(v) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// ── Agrupar parecidos ───────────────────────────────────────────────────────
/**
 * Chave de agrupamento.
 *  - 'descricao': mesma descrição, ignorando números (datas, códigos, parcelas).
 *  - 'inicio': só o começo (antes de " - ", "*" ou do nome), ex. "PAGAMENTO DE PIX QR CODE".
 */
export function chaveDoGrupo(descricao, modo = 'descricao') {
  let d = normalizar(descricao || '').replace(/\d+([.,/]\d+)*/g, ' ').replace(/[^\w\s*-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (modo === 'inicio') {
    d = d.split(/\s+-\s+|\*/)[0].trim();
    const palavras = d.split(' ');
    if (palavras.length > 5) d = palavras.slice(0, 5).join(' ');
  }
  return d || '(sem descrição)';
}

export function agruparParecidos(contas, modo = 'descricao') {
  const grupos = new Map();
  for (const c of contas) {
    const k = chaveDoGrupo(c.descricao, modo);
    if (!grupos.has(k)) grupos.set(k, { chave: k, exemplo: c.descricao, itens: [], total: 0, naturezas: new Map(), categorias: new Map() });
    const g = grupos.get(k);
    g.itens.push(c);
    g.total += Number(c.valor || 0);
    const n = naturezaEditavel(c);
    g.naturezas.set(n, (g.naturezas.get(n) || 0) + 1);
    g.categorias.set(c.categoria, (g.categorias.get(c.categoria) || 0) + 1);
  }
  return [...grupos.values()]
    .map(g => ({
      ...g,
      total: Math.round(g.total * 100) / 100,
      natureza: [...g.naturezas.entries()].sort((a, b) => b[1] - a[1])[0][0],
      categoria: [...g.categorias.entries()].sort((a, b) => b[1] - a[1])[0][0],
      misturado: g.naturezas.size > 1 || g.categorias.size > 1,
      revisar: g.itens.filter(c => c.categoria_confirmada === false).length,
    }))
    .sort((a, b) => b.itens.length - a.itens.length || b.total - a.total);
}

/**
 * Texto sugerido para a regra automática a partir de várias descrições:
 * o maior começo em comum (palavras inteiras, sem números).
 */
export function textoDaRegra(descricoes) {
  const limpas = descricoes.map(d => chaveDoGrupo(d, 'descricao').split(' '));
  if (!limpas.length) return '';
  const comum = [];
  for (let i = 0; i < limpas[0].length; i++) {
    const p = limpas[0][i];
    if (limpas.every(l => l[i] === p)) comum.push(p); else break;
  }
  const texto = textoComparavel(comum.join(' '));
  return texto.length >= 3 ? texto : textoComparavel(chaveDoGrupo(descricoes[0], 'inicio'));
}

/** Texto para comparar com regra: sem acento, sem pontuação, espaços simples. */
export const textoComparavel = (s) => normalizar(s || '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** A regra vale para esta descrição? (mesma comparação no importador e na tela) */
export const regraBate = (palavra, descricao) => {
  const p = textoComparavel(palavra);
  return p.length >= 3 && textoComparavel(descricao).includes(p);
};

/** Lançamentos que uma regra pegaria. */
export function pegaPelaRegra(contas, palavra) {
  if (textoComparavel(palavra).length < 3) return [];
  return contas.filter(c => regraBate(palavra, c.descricao));
}
