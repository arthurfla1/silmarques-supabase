import React, { useMemo, useState } from 'react';
import { CalendarDays, Search, SlidersHorizontal, CheckCircle2, Circle, Edit2, Trash2, Layers, List, X, Wand2, ChevronDown, ChevronUp } from 'lucide-react';
import { Card, Badge, Btn, Input, Select, IconBtn, EmptyState, ErrorBanner } from './ui';
import { Receipt } from 'lucide-react';
import { fmtMoney, fmtDate, situacaoDe, acaoDeMarcar, totaisPorNatureza } from '../lib/constants';
import {
  NATUREZAS_EDITAVEIS, naturezaEditavel, categoriasDaNatureza, alteracaoParaNatureza, tipoDaNatureza,
  FILTROS_VAZIOS, aplicarFiltros, filtrosAtivos, opcoesDe, agruparParecidos, textoDaRegra, pegaPelaRegra,
  PERIODOS_RAPIDOS, nomeDoMes, rotuloDoIntervalo,
} from '../lib/criterios';

const NATUREZA_CHIPS = [
  { k: 'todas', l: 'Todas' }, { k: 'despesa', l: 'Despesas' }, { k: 'receita', l: 'Receitas' },
  { k: 'reserva', l: '🐷 Reservas' }, { k: 'movimentacao', l: '↔ Entre contas' },
];
const ROTULO_NATUREZA = Object.fromEntries(NATUREZAS_EDITAVEIS.map(n => [n.k, n.l]));
const TODAS_CATEGORIAS = [...new Set(NATUREZAS_EDITAVEIS.flatMap(n => categoriasDaNatureza(n.k)))];
const POR_PAGINA = 80;

const chip = (ativo) => ({
  padding: '7px 13px', borderRadius: 999, fontSize: 13, fontWeight: 600, border: '1px solid var(--sm-border)',
  background: ativo ? 'var(--sm-red)' : 'transparent', color: ativo ? '#fff' : 'var(--sm-text-soft)', cursor: 'pointer', whiteSpace: 'nowrap',
});
const rotuloCampo = { fontSize: 11.5, fontWeight: 600, color: 'var(--sm-text-soft)', marginBottom: 4, display: 'block' };

/**
 * Histórico de lançamentos com busca, filtros, "agrupar parecidos" e edição em lote.
 * contas: já filtradas por visão e período. todasContas: todas da visão (para aplicar regra nos outros).
 */
export function HistoricoContas({ contas, todasContas = contas, regras = [], periodo, onPeriodo, datas = {}, onDatas, intervalo, mesesComDados = [], onAlterarVarios, onSalvarRegra, onExcluirRegra, onToggle, onEditar, onExcluir }) {
  const [f, setF] = useState(FILTROS_VAZIOS);
  const [painel, setPainel] = useState(false);
  const [modo, setModo] = useState('lista'); // 'lista' | 'grupos'
  const [modoGrupo, setModoGrupo] = useState('descricao');
  const [abertos, setAbertos] = useState({});
  const [selecao, setSelecao] = useState(() => new Set());
  const [limite, setLimite] = useState(POR_PAGINA);
  const [editandoId, setEditandoId] = useState(null);
  const [verRegras, setVerRegras] = useState(false);
  const set = (k, v) => { setF(prev => ({ ...prev, [k]: v })); setLimite(POR_PAGINA); };

  const filtradas = useMemo(() => aplicarFiltros(contas, f), [contas, f]);
  const tot = useMemo(() => totaisPorNatureza(filtradas), [filtradas]);
  const grupos = useMemo(() => (modo === 'grupos' ? agruparParecidos(filtradas, modoGrupo) : []), [modo, filtradas, modoGrupo]);
  const contagemNatureza = useMemo(() => {
    const base = aplicarFiltros(contas, { ...f, natureza: 'todas' });
    const m = { todas: base.length };
    base.forEach(c => { const n = situacaoDe(c).natureza; m[n] = (m[n] || 0) + 1; });
    return m;
  }, [contas, f]);
  const nFiltros = filtrosAtivos(f);
  const selecionadas = useMemo(() => contas.filter(c => selecao.has(c.id)), [contas, selecao]);

  const alternar = (ids, marcar) => setSelecao(prev => {
    const s = new Set(prev);
    ids.forEach(id => (marcar ? s.add(id) : s.delete(id)));
    return s;
  });
  const todasFiltradasMarcadas = filtradas.length > 0 && filtradas.every(c => selecao.has(c.id));

  return (
    <div>
      <style>{CSS_LINHA}</style>
      {/* Busca + modo de ver */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--sm-text-faint)' }} />
          <Input aria-label="Buscar lançamento" placeholder="Buscar por descrição, categoria, banco ou valor (ex.: pix, ifood, 60,00)" value={f.busca}
            onChange={e => set('busca', e.target.value)} style={{ paddingLeft: 36 }} />
        </div>
        {onPeriodo && (
          <div style={{ position: 'relative', flex: '0 1 200px', minWidth: 170 }}>
            <CalendarDays size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--sm-text-faint)', pointerEvents: 'none' }} />
            <Select aria-label="Período" value={periodo} onChange={e => { onPeriodo(e.target.value); setLimite(POR_PAGINA); }} style={{ paddingLeft: 36 }}>
              <optgroup label="Rápido">
                {PERIODOS_RAPIDOS.map(p => <option key={p.k} value={p.k}>{p.l}</option>)}
              </optgroup>
              {mesesComDados.length > 0 && (
                <optgroup label="Meses com lançamentos">
                  {mesesComDados.map(m => <option key={m} value={`m:${m}`}>{nomeDoMes(m)}</option>)}
                </optgroup>
              )}
            </Select>
          </div>
        )}
        <button type="button" onClick={() => setPainel(p => !p)} aria-expanded={painel} style={{ ...chip(painel || nFiltros > 0), display: 'flex', alignItems: 'center', gap: 6 }}>
          <SlidersHorizontal size={15} /> Filtros{nFiltros ? ` (${nFiltros})` : ''}
        </button>
        <div role="group" aria-label="Modo de exibição" style={{ display: 'flex', border: '1px solid var(--sm-border)', borderRadius: 999, overflow: 'hidden' }}>
          <button type="button" onClick={() => setModo('lista')} aria-pressed={modo === 'lista'} style={{ ...chip(modo === 'lista'), border: 'none', borderRadius: 0, display: 'flex', gap: 6, alignItems: 'center' }}><List size={15} /> Lista</button>
          <button type="button" onClick={() => setModo('grupos')} aria-pressed={modo === 'grupos'} style={{ ...chip(modo === 'grupos'), border: 'none', borderRadius: 0, display: 'flex', gap: 6, alignItems: 'center' }}><Layers size={15} /> Agrupar parecidos</button>
        </div>
        <Select aria-label="Ordenar" value={f.ordem} onChange={e => set('ordem', e.target.value)} style={{ width: 170 }}>
          <option value="data_desc">Mais recentes</option>
          <option value="data_asc">Mais antigos</option>
          <option value="valor_desc">Maior valor</option>
          <option value="valor_asc">Menor valor</option>
        </Select>
      </div>

      {onPeriodo && periodo === 'custom' && (
        <div data-testid="datas-periodo" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10, fontSize: 13, color: 'var(--sm-text-soft)' }}>
          <span>De</span>
          <Input type="date" aria-label="Data inicial" value={datas.inicio || ''} max={datas.fim || undefined} onChange={e => onDatas({ inicio: e.target.value })} style={{ width: 170 }} />
          <span>até</span>
          <Input type="date" aria-label="Data final" value={datas.fim || ''} min={datas.inicio || undefined} onChange={e => onDatas({ fim: e.target.value })} style={{ width: 170 }} />
        </div>
      )}

      {/* Natureza */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {NATUREZA_CHIPS.map(({ k, l }) => (
          <button key={k} type="button" onClick={() => set('natureza', k)} style={chip(f.natureza === k)}>
            {l} <span style={{ opacity: 0.75, fontWeight: 500 }}>{contagemNatureza[k] || 0}</span>
          </button>
        ))}
        <button type="button" onClick={() => set('revisar', !f.revisar)} style={chip(f.revisar)}>⚠️ IA sugeriu (revisar)</button>
      </div>

      {painel && (
        <Card style={{ marginBottom: 12, padding: 14 }}>
          <div data-testid="painel-filtros" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <label><span style={rotuloCampo}>Situação</span>
              <Select aria-label="Situação" value={f.situacao} onChange={e => set('situacao', e.target.value)}>
                <option value="todas">Todas</option>
                <option value="aberto">Em aberto (a pagar / a receber)</option>
                <option value="feito">Já pagas / recebidas / feitas</option>
                <option value="atrasado">Atrasadas / vencidas</option>
              </Select>
            </label>
            <label><span style={rotuloCampo}>Categoria</span>
              <Select aria-label="Categoria" value={f.categoria} onChange={e => set('categoria', e.target.value)}>
                <option value="">Todas</option>
                {opcoesDe(contas, 'categoria').map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
              </Select>
            </label>
            <label><span style={rotuloCampo}>Forma</span>
              <Select aria-label="Forma" value={f.forma} onChange={e => set('forma', e.target.value)}>
                <option value="">Todas</option>
                {opcoesDe(contas, 'forma').map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
              </Select>
            </label>
            <label><span style={rotuloCampo}>Banco do extrato</span>
              <Select aria-label="Banco" value={f.banco} onChange={e => set('banco', e.target.value)}>
                <option value="">Todos</option>
                {opcoesDe(contas, 'banco').map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
              </Select>
            </label>
            <label><span style={rotuloCampo}>Origem</span>
              <Select aria-label="Origem" value={f.origem} onChange={e => set('origem', e.target.value)}>
                <option value="todas">Importados e manuais</option>
                <option value="importado">Só importados de extrato</option>
                <option value="manual">Só lançados à mão</option>
              </Select>
            </label>
            <div><span style={rotuloCampo}>Valor (R$)</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <Input aria-label="Valor mínimo" inputMode="decimal" placeholder="de" value={f.valorMin} onChange={e => set('valorMin', e.target.value)} />
                <Input aria-label="Valor máximo" inputMode="decimal" placeholder="até" value={f.valorMax} onChange={e => set('valorMax', e.target.value)} />
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" onClick={() => { setF({ ...FILTROS_VAZIOS, ordem: f.ordem }); setLimite(POR_PAGINA); }} style={{ ...chip(false), display: 'flex', gap: 6, alignItems: 'center' }}><X size={14} /> Limpar filtros</button>
          </div>
        </Card>
      )}

      {/* Resumo do que está filtrado */}
      <div data-testid="resumo-filtro" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5, color: 'var(--sm-text-soft)', marginBottom: 10 }}>
        <strong style={{ color: 'var(--sm-text)' }}>{filtradas.length} lançamentos</strong>
        {intervalo && <span data-testid="intervalo-periodo" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><CalendarDays size={13} /> {rotuloDoIntervalo(intervalo)}</span>}
        {tot.despesas > 0 && <span>Despesas {fmtMoney(tot.despesas)}</span>}
        {tot.receitas > 0 && <span style={{ color: 'var(--sm-green)' }}>Receitas {fmtMoney(tot.receitas)}</span>}
        {(tot.guardado > 0 || tot.resgatado > 0) && <span style={{ color: 'var(--sm-blue)' }}>🐷 Guardado {fmtMoney(tot.guardado)} · Resgatado {fmtMoney(tot.resgatado)}</span>}
        {tot.movimentado > 0 && <span>↔ {fmtMoney(tot.movimentado)}</span>}
        {filtradas.length > 0 && (
          <label style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={todasFiltradasMarcadas} onChange={e => alternar(filtradas.map(c => c.id), e.target.checked)} />
            Selecionar os {filtradas.length} filtrados
          </label>
        )}
      </div>

      {selecionadas.length > 0 && (
        <BarraEmLote
          selecionadas={selecionadas}
          todasContas={todasContas}
          onLimpar={() => setSelecao(new Set())}
          onAplicar={async (dados) => { const ok = await aplicarAlteracao({ ...dados, onAlterarVarios, onSalvarRegra, todasContas }); if (ok) setSelecao(new Set()); return ok; }}
        />
      )}

      {filtradas.length === 0 ? <EmptyState icon={Receipt} title="Nenhum lançamento encontrado" subtitle={nFiltros || f.busca ? 'Tente tirar algum filtro.' : undefined} /> : modo === 'grupos' ? (
        <div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5, color: 'var(--sm-text-soft)', marginBottom: 10, flexWrap: 'wrap' }}>
            Agrupar pela
            <Select aria-label="Agrupar pela" value={modoGrupo} onChange={e => setModoGrupo(e.target.value)} style={{ width: 230 }}>
              <option value="descricao">descrição (ignora números)</option>
              <option value="inicio">começo da descrição (ex.: tipo do Pix)</option>
            </Select>
            <span>{grupos.length} grupos · selecione um grupo para mudar todos de uma vez</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {grupos.slice(0, limite).map(g => {
              const ids = g.itens.map(c => c.id);
              const marcado = ids.every(id => selecao.has(id));
              const aberto = !!abertos[g.chave];
              return (
                <Card key={g.chave} style={{ padding: 12 }}>
                  <div data-testid="grupo" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input type="checkbox" aria-label={`Selecionar grupo ${g.exemplo}`} checked={marcado} onChange={e => alternar(ids, e.target.checked)} />
                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{modoGrupo === 'inicio' ? g.chave.toUpperCase() : g.exemplo}</div>
                      <div style={{ fontSize: 12, color: 'var(--sm-text-soft)', marginTop: 2 }}>
                        {ROTULO_NATUREZA[g.natureza]} · {g.categoria}{g.misturado ? ' · ⚠️ misturado' : ''}{g.revisar ? ` · ${g.revisar} para revisar` : ''}
                      </div>
                    </div>
                    <Badge tone="neutral">{g.itens.length}×</Badge>
                    <div style={{ fontWeight: 700, fontFamily: 'Outfit', minWidth: 100, textAlign: 'right' }}>{fmtMoney(g.total)}</div>
                    <button type="button" onClick={() => setAbertos(a => ({ ...a, [g.chave]: !aberto }))} aria-label={aberto ? 'Esconder lançamentos' : 'Ver lançamentos'} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--sm-text-soft)' }}>
                      {aberto ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </button>
                  </div>
                  {aberto && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {g.itens.map(c => <LinhaLancamento key={c.id} c={c} compacta marcado={selecao.has(c.id)} onMarcar={v => alternar([c.id], v)} onToggle={onToggle} onEditar={onEditar} onExcluir={onExcluir} />)}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
          {grupos.length > limite && <div style={{ textAlign: 'center', marginTop: 12 }}><Btn variant="secondary" onClick={() => setLimite(l => l + POR_PAGINA)}>Mostrar mais grupos ({grupos.length - limite})</Btn></div>}
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtradas.slice(0, limite).map(c => (
              <React.Fragment key={c.id}>
                <LinhaLancamento c={c} marcado={selecao.has(c.id)} onMarcar={v => alternar([c.id], v)}
                  onToggle={onToggle} onEditar={onEditar} onExcluir={onExcluir}
                  onEdicaoRapida={() => setEditandoId(editandoId === c.id ? null : c.id)} />
                {editandoId === c.id && (
                  <EdicaoRapida c={c} todasContas={todasContas} onCancelar={() => setEditandoId(null)}
                    onAplicar={async (dados) => { const ok = await aplicarAlteracao({ ...dados, ids: [c.id], onAlterarVarios, onSalvarRegra, todasContas }); if (ok) setEditandoId(null); return ok; }} />
                )}
              </React.Fragment>
            ))}
          </div>
          {filtradas.length > limite && <div style={{ textAlign: 'center', marginTop: 12 }}><Btn variant="secondary" onClick={() => setLimite(l => l + POR_PAGINA)}>Mostrar mais ({filtradas.length - limite})</Btn></div>}
        </div>
      )}

      {/* Regras automáticas */}
      <Card style={{ marginTop: 16, padding: 14 }}>
        <button type="button" onClick={() => setVerRegras(v => !v)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600, fontSize: 14, color: 'var(--sm-text)', padding: 0 }}>
          <Wand2 size={16} /> Regras automáticas ({regras.length}) {verRegras ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        <div style={{ fontSize: 12, color: 'var(--sm-text-soft)', marginTop: 4 }}>
          Valem nas próximas importações: quando a descrição tiver o texto, o lançamento já entra com a natureza e a categoria da regra (sem gastar IA).
        </div>
        {verRegras && (
          regras.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--sm-text-soft)', marginTop: 10 }}>Nenhuma regra ainda. Crie marcando "Lembrar para as próximas importações" ao alterar lançamentos.</div>
            : <div data-testid="lista-regras" style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {regras.map(r => (
                <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, padding: '6px 0', borderBottom: '1px solid var(--sm-border)', flexWrap: 'wrap' }}>
                  <code style={{ background: 'var(--sm-bg)', padding: '2px 6px', borderRadius: 6 }}>{r.palavra_chave}</code>
                  <span style={{ color: 'var(--sm-text-soft)' }}>→</span>
                  <span>{r.tipo_transacao ? { despesa: 'Despesa', receita: 'Receita', transferencia: 'Transferência' }[r.tipo_transacao] + ' · ' : ''}{r.categoria}</span>
                  <span style={{ color: 'var(--sm-text-faint)', fontSize: 12 }}>{pegaPelaRegra(todasContas, r.palavra_chave).length} lançamentos batem</span>
                  <span style={{ marginLeft: 'auto' }}><IconBtn icon={Trash2} tone="red" title="Apagar regra" onClick={() => onExcluirRegra?.(r.id)} /></span>
                </div>
              ))}
            </div>
        )}
      </Card>
    </div>
  );
}

/** Grava a alteração (lote ou um só) e, se pedido, cria a regra e aplica nos outros que batem. */
async function aplicarAlteracao({ ids, natureza, categoria, situacao, regra, onAlterarVarios, onSalvarRegra, todasContas }) {
  const primeiro = todasContas.find(c => c.id === ids[0]) || {};
  let alteracao;
  if (natureza) alteracao = alteracaoParaNatureza(natureza, categoria, primeiro);
  else if (categoria) alteracao = { categoria, categoria_confirmada: true };
  else alteracao = { categoria_confirmada: true };
  if (situacao === 'feito') alteracao.status = 'paga';
  if (situacao === 'aberto') alteracao.status = 'pendente';

  let alvo = [...ids];
  if (regra?.texto && regra.aplicarOutros) {
    const extras = pegaPelaRegra(todasContas, regra.texto).map(c => c.id);
    alvo = [...new Set([...alvo, ...extras])];
  }
  const ok = await onAlterarVarios(alvo, alteracao);
  if (ok && regra?.texto) {
    const tipo = natureza ? tipoDaNatureza(natureza) : null;
    await onSalvarRegra({ palavra_chave: regra.texto, categoria: alteracao.categoria || primeiro.categoria, tipo_transacao: tipo });
  }
  return ok;
}

function CamposAlteracao({ natureza, setNatureza, categoria, setCategoria, situacao, setSituacao, permitirManter }) {
  const categorias = natureza ? categoriasDaNatureza(natureza) : TODAS_CATEGORIAS;
  return (
    <>
      <label style={{ flex: '1 1 190px' }}><span style={rotuloCampo}>Natureza</span>
        <Select aria-label="Nova natureza" value={natureza} onChange={e => { setNatureza(e.target.value); setCategoria(''); }}>
          {permitirManter && <option value="">Manter como está</option>}
          {NATUREZAS_EDITAVEIS.map(n => <option key={n.k} value={n.k}>{n.l}</option>)}
        </Select>
      </label>
      <label style={{ flex: '1 1 190px' }}><span style={rotuloCampo}>Categoria</span>
        <Select aria-label="Nova categoria" value={categoria} onChange={e => setCategoria(e.target.value)}>
          <option value="">{natureza ? 'Padrão da natureza' : 'Manter como está'}</option>
          {categorias.map(c => <option key={c} value={c}>{c}</option>)}
        </Select>
      </label>
      <label style={{ flex: '1 1 150px' }}><span style={rotuloCampo}>Situação</span>
        <Select aria-label="Nova situação" value={situacao} onChange={e => setSituacao(e.target.value)}>
          <option value="manter">Manter como está</option>
          <option value="feito">Já aconteceu (paga/recebida)</option>
          <option value="aberto">Em aberto</option>
        </Select>
      </label>
    </>
  );
}

function CamposRegra({ texto, setTexto, lembrar, setLembrar, aplicarOutros, setAplicarOutros, outros }) {
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, marginTop: 10 }}>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
        <input type="checkbox" checked={lembrar} onChange={e => setLembrar(e.target.checked)} /> Lembrar para as próximas importações quando tiver
      </label>
      <Input aria-label="Texto da regra" value={texto} onChange={e => setTexto(e.target.value)} disabled={!lembrar} style={{ flex: '1 1 200px', maxWidth: 320, padding: '6px 10px' }} />
      {lembrar && outros > 0 && (
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={aplicarOutros} onChange={e => setAplicarOutros(e.target.checked)} /> Aplicar também nos outros {outros} que já têm esse texto
        </label>
      )}
    </div>
  );
}

function BarraEmLote({ selecionadas, todasContas, onLimpar, onAplicar }) {
  const [natureza, setNatureza] = useState('');
  const [categoria, setCategoria] = useState('');
  const [situacao, setSituacao] = useState('manter');
  const [lembrar, setLembrar] = useState(false);
  const [texto, setTexto] = useState(() => textoDaRegra(selecionadas.map(c => c.descricao)));
  const [aplicarOutros, setAplicarOutros] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const ids = selecionadas.map(c => c.id);
  const outros = lembrar ? pegaPelaRegra(todasContas, texto).filter(c => !ids.includes(c.id)).length : 0;
  const total = selecionadas.reduce((s, c) => s + Number(c.valor || 0), 0);
  const nada = !natureza && !categoria && situacao === 'manter';

  return (
    <Card style={{ marginBottom: 12, padding: 14, border: '2px solid var(--sm-red)', position: 'sticky', top: 8, zIndex: 5 }}>
      <div data-testid="barra-lote" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <strong>{selecionadas.length} selecionados · {fmtMoney(total)}</strong>
        <button type="button" onClick={onLimpar} style={{ ...chip(false), display: 'flex', gap: 6, alignItems: 'center' }}><X size={14} /> Limpar seleção</button>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <CamposAlteracao permitirManter natureza={natureza} setNatureza={setNatureza} categoria={categoria} setCategoria={setCategoria} situacao={situacao} setSituacao={setSituacao} />
      </div>
      <CamposRegra texto={texto} setTexto={setTexto} lembrar={lembrar} setLembrar={setLembrar} aplicarOutros={aplicarOutros} setAplicarOutros={setAplicarOutros} outros={outros} />
      {erro && <div style={{ marginTop: 8 }}><ErrorBanner message={erro} /></div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <Btn disabled={salvando} onClick={async () => {
          setSalvando(true); setErro('');
          const ok = await onAplicar({ ids, natureza, categoria, situacao, regra: lembrar && texto.trim().length >= 3 ? { texto: texto.trim(), aplicarOutros } : null });
          setSalvando(false);
          if (!ok) setErro('Não foi possível salvar. Tente de novo.');
        }}>{salvando ? 'Salvando...' : nada ? `Confirmar ${selecionadas.length} como estão` : `Aplicar em ${selecionadas.length + (lembrar && aplicarOutros ? outros : 0)}`}</Btn>
      </div>
    </Card>
  );
}

function EdicaoRapida({ c, todasContas, onCancelar, onAplicar }) {
  const [natureza, setNatureza] = useState(naturezaEditavel(c));
  const [categoria, setCategoria] = useState(c.categoria || '');
  const [situacao, setSituacao] = useState('manter');
  const [lembrar, setLembrar] = useState(false);
  const [texto, setTexto] = useState(() => textoDaRegra([c.descricao]));
  const [aplicarOutros, setAplicarOutros] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const outros = lembrar ? pegaPelaRegra(todasContas, texto).filter(x => x.id !== c.id).length : 0;
  return (
    <Card style={{ padding: 14, marginTop: -4, background: 'var(--sm-bg)' }}>
      <div data-testid="edicao-rapida" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <CamposAlteracao natureza={natureza} setNatureza={setNatureza} categoria={categoria} setCategoria={setCategoria} situacao={situacao} setSituacao={setSituacao} />
      </div>
      <CamposRegra texto={texto} setTexto={setTexto} lembrar={lembrar} setLembrar={setLembrar} aplicarOutros={aplicarOutros} setAplicarOutros={setAplicarOutros} outros={outros} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        <Btn variant="secondary" onClick={onCancelar}>Cancelar</Btn>
        <Btn disabled={salvando} onClick={async () => {
          setSalvando(true);
          await onAplicar({ natureza, categoria, situacao, regra: lembrar && texto.trim().length >= 3 ? { texto: texto.trim(), aplicarOutros } : null });
          setSalvando(false);
        }}>{salvando ? 'Salvando...' : 'Salvar'}</Btn>
      </div>
    </Card>
  );
}

// Linha em colunas fixas: seleção | marcar | descrição + detalhes | situação | valor | ações.
// No celular vira duas linhas (valor ao lado do texto; situação e ações embaixo).
const CSS_LINHA = `
.hc-linha{display:grid;grid-template-columns:18px 32px minmax(0,1fr) 132px 136px 76px;grid-template-areas:"sel tog main sit val acoes";
  align-items:center;column-gap:14px;row-gap:8px;padding:12px 16px;min-height:68px;box-sizing:border-box;
  background:var(--sm-surface);border:1px solid var(--sm-border);border-radius:14px}
.hc-linha.hc-compacta{min-height:56px;padding:8px 12px}
.hc-sel{grid-area:sel;width:16px;height:16px;margin:0;cursor:pointer}
.hc-tog{grid-area:tog;display:flex;align-items:center;justify-content:center;background:transparent;border:none;padding:0;cursor:pointer;width:32px;height:32px}
.hc-main{grid-area:main;min-width:0;display:flex;flex-direction:column;gap:5px}
.hc-titulo{display:flex;align-items:center;gap:6px;min-width:0}
.hc-desc{font-weight:600;font-size:14.5px;line-height:1.3;color:var(--sm-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.hc-tag{flex:none;font-size:11px;font-weight:600;padding:2px 7px;border-radius:999px;white-space:nowrap;line-height:1.4}
.hc-tag-neutra{background:var(--sm-border);color:var(--sm-text-soft)}
.hc-tag-ia{background:var(--sm-amber-light);color:var(--sm-amber)}
.hc-meta{display:flex;align-items:center;gap:8px;min-width:0;font-size:12.5px;color:var(--sm-text-soft)}
.hc-cat{flex:none;display:inline-flex;align-items:center;gap:6px;max-width:230px;height:26px;padding:0 10px;border-radius:999px;
  border:1px solid var(--sm-border);background:var(--sm-bg);color:var(--sm-text);font-size:12.5px;font-weight:500;cursor:pointer;line-height:1}
.hc-cat span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hc-cat:hover{border-color:var(--sm-text-faint)}
.hc-info{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.hc-sit{grid-area:sit;justify-self:center}
.hc-val{grid-area:val;text-align:right;white-space:nowrap}
.hc-valor{font-weight:700;font-family:Outfit,sans-serif;font-size:15.5px;line-height:1.25}
.hc-data{font-size:12px;color:var(--sm-text-soft);margin-top:2px}
.hc-acoes{grid-area:acoes;display:flex;gap:6px;justify-content:flex-end}
@media (max-width:1024px){
  .hc-linha{grid-template-columns:18px 32px minmax(0,1fr) 112px 128px 76px}
  .hc-titulo{flex-wrap:wrap;row-gap:4px}
  .hc-desc{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;flex:0 1 auto;max-width:100%}
}
@media (max-width:720px){
  .hc-linha{grid-template-columns:18px 32px minmax(0,1fr) auto auto;grid-template-areas:"sel tog main main main" "sit sit sit val acoes";column-gap:10px;padding:12px}
  .hc-sit{justify-self:start;min-width:0}
  .hc-val{text-align:right}
  .hc-cat{max-width:160px}
}
`;

function LinhaLancamento({ c, marcado, onMarcar, onToggle, onEditar, onExcluir, onEdicaoRapida, compacta }) {
  const st = situacaoDe(c);
  const meta = [c.forma, c.banco, c.responsavel].filter(Boolean).join(' · ');
  const corValor = st.natureza === 'receita' ? 'var(--sm-green)' : st.natureza === 'reserva' ? 'var(--sm-blue)' : st.natureza === 'movimentacao' ? 'var(--sm-text-soft)' : 'var(--sm-text)';
  return (
    <div data-testid="linha-lancamento" className={`hc-linha${compacta ? ' hc-compacta' : ''}`}>
      <input className="hc-sel" type="checkbox" aria-label={`Selecionar ${c.descricao}`} checked={marcado} onChange={e => onMarcar(e.target.checked)} />
      <button type="button" className="hc-tog" onClick={() => onToggle(c)} title={acaoDeMarcar(c)} aria-label={acaoDeMarcar(c)} style={{ color: c.status === 'paga' ? 'var(--sm-green)' : 'var(--sm-text-faint)' }}>
        {c.status === 'paga' ? <CheckCircle2 size={22} /> : <Circle size={22} />}
      </button>
      <div className="hc-main">
        <div className="hc-titulo">
          <span className="hc-desc" title={c.descricao}>{c.descricao}</span>
          {c.visibilidade === 'Individual' && <span className="hc-tag hc-tag-neutra">Individual</span>}
          {c.categoria_confirmada === false && <span className="hc-tag hc-tag-ia">⚠️ IA sugeriu</span>}
        </div>
        <div className="hc-meta">
          {onEdicaoRapida
            ? <button type="button" className="hc-cat" onClick={onEdicaoRapida} title="Mudar natureza e categoria"><span>{c.categoria || 'Sem categoria'}</span><Edit2 size={12} color="var(--sm-text-faint)" /></button>
            : <span className="hc-cat" style={{ cursor: 'default' }}><span>{c.categoria}</span></span>}
          {meta && <span className="hc-info" title={meta}>{meta}</span>}
        </div>
      </div>
      <div className="hc-sit" data-testid="situacao"><Badge tone={st.tom}>{st.rotulo}</Badge></div>
      <div className="hc-val">
        <div className="hc-valor" data-testid="valor" style={{ color: corValor }}>{{ receita: '+ ', despesa: '− ', reserva: '🐷 ', movimentacao: '↔ ' }[st.natureza]}{fmtMoney(c.valor)}</div>
        <div className="hc-data">{fmtDate(c.vencimento)}</div>
      </div>
      <div className="hc-acoes" data-testid="acoes">
        <IconBtn icon={Edit2} title="Editar" onClick={() => onEditar(c)} />
        <IconBtn icon={Trash2} tone="red" title="Excluir" onClick={() => onExcluir(c.id)} />
      </div>
    </div>
  );
}
