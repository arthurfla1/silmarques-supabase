// Conferência do extrato (depois da leitura) e o aviso global da importação em segundo plano.
import React, { useMemo, useState } from 'react';
import { Search, CheckCircle2, AlertTriangle, FileText, Loader2, X, Minimize2, ArrowDownLeft, ArrowUpRight, PiggyBank } from 'lucide-react';
import { Modal, Btn, Input, ErrorBanner } from './ui';
import { fmtMoney, fmtDate, naturezaDe } from '../lib/constants';
import { NATUREZAS_EDITAVEIS, naturezaEditavel, categoriasDaNatureza, alteracaoParaNatureza, bateNaBusca } from '../lib/criterios';
import { salvarTransacoesImportadas } from '../lib/importer';
import { supabase } from '../lib/supabase';
import { useImportacao } from '../context/ImportacaoContext';

const POR_PAGINA = 150;
const r2 = (v) => Math.round(v * 100) / 100;

const CSS = `
.rx-resumo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:10px}
.rx-kpi{background:var(--sm-bg);border:1px solid var(--sm-border);border-radius:12px;padding:12px 14px;min-width:0}
.rx-kpi-t{font-size:11.5px;font-weight:600;color:var(--sm-text-soft);display:flex;align-items:center;gap:6px;text-transform:uppercase;letter-spacing:.02em}
.rx-kpi-v{font-family:Outfit,sans-serif;font-size:clamp(16px,4.4vw,20px);font-weight:700;color:var(--sm-text);margin-top:4px;white-space:nowrap}
.rx-kpi-s{font-size:11.5px;color:var(--sm-text-faint);margin-top:2px}
.rx-aviso{display:flex;gap:10px;align-items:flex-start;border-radius:12px;padding:10px 14px;font-size:13px;line-height:1.45}
.rx-ok{background:var(--sm-green-light);color:var(--sm-green)}
.rx-alerta{background:var(--sm-amber-light);color:var(--sm-amber)}
.rx-erro{background:var(--sm-red-light);color:var(--sm-red)}
.rx-chips{display:flex;gap:6px;flex-wrap:wrap}
.rx-chip{padding:6px 12px;border-radius:999px;font-size:12.5px;font-weight:600;border:1px solid var(--sm-border);background:transparent;color:var(--sm-text-soft);cursor:pointer;white-space:nowrap}
.rx-chip[aria-pressed="true"]{background:var(--sm-text);color:var(--sm-surface);border-color:var(--sm-text)}
.rx-lista{display:flex;flex-direction:column;border:1px solid var(--sm-border);border-radius:14px;overflow:hidden}
.rx-cab,.rx-linha{display:grid;grid-template-columns:18px 76px minmax(0,1fr) 190px 210px 120px;align-items:center;column-gap:14px;padding:10px 16px}
.rx-cab{background:var(--sm-bg);font-size:11.5px;font-weight:600;color:var(--sm-text-soft);text-transform:uppercase;letter-spacing:.02em;position:sticky;top:0;z-index:1}
.rx-linha{border-top:1px solid var(--sm-border);background:var(--sm-surface);min-height:58px}
.rx-linha[data-off="true"]{background:var(--sm-bg)}
.rx-linha[data-off="true"] .rx-desc,.rx-linha[data-off="true"] .rx-valor{color:var(--sm-text-faint)}
.rx-data{font-size:13px;color:var(--sm-text-soft);white-space:nowrap}
.rx-desc{font-size:14px;font-weight:600;color:var(--sm-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-sub{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:3px;font-size:11.5px;color:var(--sm-text-soft)}
.rx-tag{padding:1px 7px;border-radius:999px;font-weight:600;font-size:11px;white-space:nowrap}
.rx-sel{width:100%;height:34px;padding:0 30px 0 10px;border-radius:9px;border:1px solid var(--sm-border);background:var(--sm-bg);color:var(--sm-text);font-size:13px;cursor:pointer;
  appearance:none;background-image:url('data:image/svg+xml;utf8,<svg fill="%23888" height="20" viewBox="0 0 24 24" width="20" xmlns="http://www.w3.org/2000/svg"><path d="M7 10l5 5 5-5z"/></svg>');background-repeat:no-repeat;background-position:right 6px center}
.rx-sel-mini{height:24px;font-size:11.5px;padding:0 22px 0 8px;width:auto;border-radius:999px;background-position:right 2px center}
.rx-valor{font-family:Outfit,sans-serif;font-weight:700;font-size:15px;text-align:right;white-space:nowrap}
.rx-rodape{position:sticky;bottom:-1px;background:var(--sm-surface);border-top:1px solid var(--sm-border);margin:0 -20px -20px;padding:14px 20px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;z-index:2}
@media (max-width:900px){
  .rx-cab{display:none}
  .rx-linha{grid-template-columns:18px minmax(0,1fr) minmax(0,1fr);grid-template-areas:"chk desc desc" ". data valor" ". nat cat";row-gap:6px;column-gap:10px;padding:12px}
  .rx-kpi{padding:10px 12px}
  .rx-linha > :nth-child(1){grid-area:chk}.rx-linha > :nth-child(2){grid-area:data}.rx-linha > :nth-child(3){grid-area:desc}
  .rx-linha > :nth-child(4){grid-area:nat}.rx-linha > :nth-child(5){grid-area:cat}.rx-linha > :nth-child(6){grid-area:valor}
  .rx-desc{white-space:normal}
}
`;

const FILTROS = [
  { k: 'todos', l: 'Todos' },
  { k: 'receita', l: 'Entradas' },
  { k: 'despesa', l: 'Saídas' },
  { k: 'transferencia', l: '🐷 Cofrinho e transferências' },
  { k: 'ia', l: '⚠️ IA sugeriu' },
  { k: 'repetidos', l: 'Já existiam' },
];
const passa = (t, f) => (f === 'todos' ? true
  : f === 'ia' ? t.categoria_confirmada === false
  : f === 'repetidos' ? !!t.duplicada
  : (t.tipo_transacao || 'despesa') === f);

function Kpi({ icone: I, titulo, valor, sub, cor }) {
  return (
    <div className="rx-kpi">
      <div className="rx-kpi-t">{I && <I size={13} />} {titulo}</div>
      <div className="rx-kpi-v" style={cor ? { color: cor } : undefined}>{valor}</div>
      {sub && <div className="rx-kpi-s">{sub}</div>}
    </div>
  );
}

/** Mensagens de conferência (com os mesmos textos que os testes procuram). */
function Conferencias({ preview }) {
  const f = preview.formato;
  const conf = f?.conferencia;
  return (
    <>
      {conf?.porSaldos && (
        <div data-testid="conferencia-extrato" className={`rx-aviso ${conf.ok ? 'rx-ok' : 'rx-erro'}`}>
          {conf.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{conf.ok
            ? <>Conferido com os saldos do próprio extrato: de {fmtMoney(conf.saldoInicial)} a {fmtMoney(conf.saldoFinal)}, a soma dos lançamentos lidos fecha.</>
            : <>A soma lida não fecha com os saldos do extrato (de {fmtMoney(conf.saldoInicial)} a {fmtMoney(conf.saldoFinal)}). Confira antes de salvar.</>}</span>
        </div>
      )}
      {f?.leituraAutomatica && !conf && (
        <div data-testid="conferencia-extrato" className="rx-aviso rx-alerta">
          <AlertTriangle size={18} />
          <span>{f.lidoPorIA
            ? 'Este PDF foi lido pela IA (sem CPF e dados de conta). Confira datas e valores antes de salvar.'
            : 'Leitura automática de um PDF sem saldos para conferir. Revise datas e valores antes de salvar.'}</span>
        </div>
      )}
      {conf?.ok !== undefined && !conf?.porSaldos && (
        <div data-testid="conferencia-extrato" className={`rx-aviso ${conf.ok ? 'rx-ok' : 'rx-erro'}`}>
          {conf.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{conf.ok
            ? <>Conferido com o resumo do extrato: entradas {fmtMoney(conf.somaEntradas)} e saídas {fmtMoney(conf.somaSaidas)} batem com o PDF.</>
            : <>A soma lida (entradas {fmtMoney(conf.somaEntradas)}, saídas {fmtMoney(conf.somaSaidas)}) não bate com o resumo do PDF (entradas {fmtMoney(Math.abs(conf.entradas))}, saídas {fmtMoney(Math.abs(conf.saidas))}). Confira antes de salvar.</>}</span>
        </div>
      )}
      {(preview.avisos || []).map(a => (
        <div key={a} data-testid="aviso-importacao" className="rx-aviso rx-alerta"><AlertTriangle size={18} /><span>{a}</span></div>
      ))}
    </>
  );
}

function Linha({ t, idx, cartoes, ehCartao, onChange }) {
  const n = naturezaEditavel(t);
  const cats = categoriasDaNatureza(n);
  const opcoesCat = cats.includes(t.categoria) ? cats : [t.categoria, ...cats].filter(Boolean);
  const corValor = { receita: 'var(--sm-green)', reserva: 'var(--sm-blue)', movimentacao: 'var(--sm-text-soft)' }[naturezaDe(t)] || 'var(--sm-text)';
  const sinal = { receita: '+ ', despesa: '− ', reserva: '🐷 ', movimentacao: '↔ ' }[naturezaDe(t)];
  return (
    <div className="rx-linha" data-testid="linha-revisao" data-off={t.selected === false || t.salva ? 'true' : 'false'}>
      <input type="checkbox" aria-label={`Importar ${t.descricao}`} checked={t.selected !== false && !t.salva} disabled={!!t.salva}
        onChange={e => onChange(idx, { selected: e.target.checked })} style={{ width: 16, height: 16, cursor: 'pointer', margin: 0 }} />
      <span className="rx-data">{fmtDate(t.vencimento)}</span>
      <div style={{ minWidth: 0 }}>
        <div className="rx-desc" title={t.descricao}>{t.descricao}</div>
        <div className="rx-sub">
          {t.salva && <span className="rx-tag" style={{ background: 'var(--sm-green-light)', color: 'var(--sm-green)' }}>✓ Salva</span>}
          {!t.salva && t.justificativa && <span className="rx-tag" style={{ background: 'var(--sm-amber-light)', color: 'var(--sm-amber)' }}>{t.justificativa}</span>}
          {t.categoria_confirmada === false && !t.duplicada && <span className="rx-tag" style={{ background: 'var(--sm-amber-light)', color: 'var(--sm-amber)' }}>IA sugeriu</span>}
          {t.forma && <span>{t.forma}</span>}
          {n === 'despesa' && (
            <select aria-label={`Custo de ${t.descricao}`} className="rx-sel rx-sel-mini" value={t.natureza_custo || 'variavel'} onChange={e => onChange(idx, { natureza_custo: e.target.value })}>
              <option value="variavel">Variável</option>
              <option value="fixo">Fixo</option>
            </select>
          )}
          {ehCartao && cartoes.length > 0 && (
            <select aria-label={`Cartão de ${t.descricao}`} className="rx-sel rx-sel-mini" value={t.cartao_id || ''} onChange={e => onChange(idx, { cartao_id: e.target.value || null })}>
              <option value="">Sem cartão</option>
              {cartoes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          )}
        </div>
      </div>
      <select aria-label={`Natureza de ${t.descricao}`} className="rx-sel" value={n}
        onChange={e => { const k = e.target.value; const a = alteracaoParaNatureza(k, null, t); onChange(idx, { tipo_transacao: a.tipo_transacao, categoria: a.categoria, natureza_custo: a.natureza_custo, categoria_confirmada: true }); }}>
        {NATUREZAS_EDITAVEIS.map(x => <option key={x.k} value={x.k}>{x.l}</option>)}
      </select>
      <select aria-label={`Categoria de ${t.descricao}`} className="rx-sel" value={t.categoria}
        onChange={e => onChange(idx, { categoria: e.target.value, categoria_confirmada: true })}>
        {opcoesCat.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      <span className="rx-valor" style={{ color: corValor }}>{sinal}{fmtMoney(t.valor)}</span>
    </div>
  );
}

/** Tela de conferência dos lançamentos lidos + tela de conclusão. */
export function RevisaoExtrato() {
  const { job, atualizarPreview, marcarSalva, minimizar, descartar } = useImportacao();
  const preview = job.preview;
  const [filtro, setFiltro] = useState('todos');
  const [busca, setBusca] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [salvando, setSalvando] = useState(false);
  const [progresso, setProgresso] = useState('');
  const [erro, setErro] = useState('');

  const ts = preview.transacoes;
  const indices = useMemo(() => ts.map((t, i) => i).filter(i => passa(ts[i], filtro) && bateNaBusca(ts[i], busca)), [ts, filtro, busca]);
  const contagem = useMemo(() => Object.fromEntries(FILTROS.map(f => [f.k, ts.filter(t => passa(t, f.k)).length])), [ts]);
  const marcadas = ts.filter(t => t.selected !== false && !t.salva);
  const soma = (lista, pred) => r2(lista.filter(pred).reduce((s, t) => s + Number(t.valor || 0), 0));
  const entradas = soma(marcadas, t => naturezaDe(t) === 'receita');
  const saidas = soma(marcadas, t => naturezaDe(t) === 'despesa');
  const guardado = soma(marcadas, t => naturezaDe(t) === 'reserva' || naturezaDe(t) === 'movimentacao');
  const ehCartao = !!preview.formato?.ehCartao || ts.some(t => t.cartao_id);
  const visiveisMarcadas = indices.length > 0 && indices.every(i => ts[i].selected !== false || ts[i].salva);
  const datas = ts.map(t => t.vencimento).filter(Boolean).sort();

  const mudar = (idx, patch) => atualizarPreview(p => ({ ...p, transacoes: p.transacoes.map((t, i) => (i === idx ? { ...t, ...patch } : t)) }));
  const marcarVisiveis = (v) => {
    const alvo = new Set(indices);
    atualizarPreview(p => ({ ...p, transacoes: p.transacoes.map((t, i) => (alvo.has(i) && !t.salva ? { ...t, selected: v } : t)) }));
  };

  const salvar = async () => {
    setSalvando(true); setErro('');
    try {
      // Já salvas numa tentativa anterior ficam de fora: clicar de novo só continua de onde parou.
      const pendentes = ts.filter(t => t.selected !== false && !t.salva);
      const jaSalvas = ts.filter(t => t.salva).length;
      if (pendentes.length === 0 && jaSalvas === 0) throw new Error('Nenhuma transação selecionada para importação.');
      const r = await salvarTransacoesImportadas(pendentes, { onProgresso: (feitas, total) => setProgresso(`Salvando ${feitas} de ${total}...`) });
      // Marca como salvas só as linhas enviadas (a cópia repetida de outro arquivo tem o mesmo hash, mas não foi enviada).
      const salvas = new Set(r.hashesSalvos);
      const enviadas = new Set(pendentes);
      const transacoes = ts.map(t => (enviadas.has(t) && salvas.has(t.hash_dedup) ? { ...t, salva: true, selected: false } : t));
      const totalSalvas = transacoes.filter(t => t.salva).length;
      if (r.erro) {
        atualizarPreview(p => ({ ...p, transacoes, novasAntes: (p.novasAntes || 0) + r.inseridas }));
        throw new Error(`Foram salvas ${totalSalvas} de ${totalSalvas + pendentes.length - r.hashesSalvos.length}. O restante não foi perdido: clique em "Confirmar e Salvar" de novo para continuar (o que já foi salvo não é gravado duas vezes). Detalhe: ${r.erro}`);
      }
      // Fecha o registro de cada arquivo importado
      const porImportacao = {};
      transacoes.filter(t => t.salva && t.importacao_id).forEach(t => { porImportacao[t.importacao_id] = (porImportacao[t.importacao_id] || 0) + 1; });
      for (const [id, total] of Object.entries(porImportacao)) {
        await supabase.from('importacoes').update({ status: 'concluido', total_lancamentos: total }).eq('id', id);
      }
      const novasAgora = r.inseridas + (preview.novasAntes || 0);
      const salvasLista = transacoes.filter(t => t.salva);
      atualizarPreview(p => ({
        ...p, transacoes, importadas: novasAgora, jaExistiam: totalSalvas - novasAgora,
        totais: {
          entradas: soma(salvasLista, t => naturezaDe(t) === 'receita'),
          saidas: soma(salvasLista, t => naturezaDe(t) === 'despesa'),
          guardado: soma(salvasLista, t => naturezaDe(t) === 'reserva' || naturezaDe(t) === 'movimentacao'),
        },
      }));
      marcarSalva();
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
      setProgresso('');
    }
  };

  if (job.status === 'salva') {
    const t = preview.totais || {};
    return (
      <div data-testid="importacao-concluida" style={{ textAlign: 'center', padding: '28px 8px 8px' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--sm-green-light)', color: 'var(--sm-green)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
          <CheckCircle2 size={34} />
        </div>
        <h3 style={{ fontSize: 21, margin: '0 0 6px', color: 'var(--sm-text)' }}>Importação concluída!</h3>
        <p style={{ color: 'var(--sm-text-soft)', margin: '0 0 20px', fontSize: 14 }}>
          <strong style={{ color: 'var(--sm-text)' }}>{preview.importadas ?? 0}</strong> novas transações foram adicionadas.
          {preview.jaExistiam > 0 && <><br />{preview.jaExistiam} já estavam cadastradas e não foram repetidas.</>}
        </p>
        <div className="rx-resumo" style={{ textAlign: 'left', marginBottom: 22 }}>
          <Kpi icone={ArrowDownLeft} titulo="Entradas" valor={fmtMoney(t.entradas || 0)} cor="var(--sm-green)" />
          <Kpi icone={ArrowUpRight} titulo="Saídas" valor={fmtMoney(t.saidas || 0)} />
          <Kpi icone={PiggyBank} titulo="Cofrinho e transferências" valor={fmtMoney(t.guardado || 0)} cor="var(--sm-blue)" sub="fora do saldo" />
        </div>
        <Btn onClick={descartar}>Voltar para Contas</Btn>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <style>{CSS}</style>

      {/* Resumo */}
      <div data-testid="formato-extrato" style={{ fontSize: 13, color: 'var(--sm-text-soft)', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <FileText size={15} />
        {preview.formato
          ? <>Formato reconhecido: <strong style={{ color: 'var(--sm-text)' }}>{preview.formato.banco || `${preview.formato.tipo.toUpperCase()} genérico`}</strong>
            {' · '}{preview.formato.ehCartao ? 'fatura de cartão' : 'extrato de conta'}</>
          : <><strong style={{ color: 'var(--sm-text)' }}>{preview.arquivos.filter(a => a.ok).length}</strong> arquivos lidos</>}
        {' · '}{ts.length} lançamentos
        {datas.length > 0 && <>{' · '}{fmtDate(datas[0])} a {fmtDate(datas[datas.length - 1])}</>}
        {preview.duplicados > 0 && <> · <strong>{preview.duplicados}</strong> já existiam e ficaram desmarcados</>}
      </div>

      <div className="rx-resumo">
        <Kpi titulo="Para salvar" valor={`${marcadas.length} de ${ts.length}`} sub={preview.duplicados > 1 ? `${preview.duplicados} repetidos desmarcados` : preview.duplicados === 1 ? '1 repetido desmarcado' : 'nenhum repetido'} />
        <Kpi icone={ArrowDownLeft} titulo="Entradas" valor={fmtMoney(entradas)} cor="var(--sm-green)" sub="dos marcados" />
        <Kpi icone={ArrowUpRight} titulo="Saídas" valor={fmtMoney(saidas)} sub="dos marcados" />
        <Kpi icone={PiggyBank} titulo="Cofrinho e transf." valor={fmtMoney(guardado)} cor="var(--sm-blue)" sub="fora do saldo" />
      </div>

      <Conferencias preview={preview} />

      {preview.arquivos?.length > 1 && (
        <details data-testid="arquivos-extrato" open={preview.arquivos.some(a => !a.ok)} style={{ fontSize: 13, color: 'var(--sm-text-soft)', border: '1px solid var(--sm-border)', borderRadius: 12, padding: '10px 14px' }}>
          <summary style={{ cursor: 'pointer' }}>
            <strong>{preview.arquivos.filter(a => a.ok).length}</strong> de {preview.arquivos.length} arquivos lidos
            {' · '}{ts.length} lançamentos
            {preview.duplicados > 0 && <> · <strong>{preview.duplicados}</strong> repetidos ficaram desmarcados</>}
          </summary>
          <div style={{ maxHeight: 160, overflowY: 'auto', marginTop: 8 }}>
            {preview.arquivos.map(a => (
              <div key={a.nome} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '3px 0', color: a.ok ? 'inherit' : 'var(--sm-red)' }}>
                <span>{a.ok ? '✓' : '✗'} {a.nome}</span>
                <span style={{ whiteSpace: 'nowrap' }}>
                  {a.ok
                    ? <>{a.formato?.banco || a.formato?.tipo?.toUpperCase()} · {a.total} lanç.{a.formato?.conferencia?.ok === true ? ' · conferido' : a.formato?.conferencia?.ok === false ? ' · ⚠️ não bate com o resumo' : ''}</>
                    : a.erro}
                </span>
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Filtros e busca */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="rx-chips" role="group" aria-label="Filtrar lançamentos">
          {FILTROS.map(f => (
            <button key={f.k} type="button" className="rx-chip" aria-pressed={filtro === f.k} onClick={() => { setFiltro(f.k); setLimite(POR_PAGINA); }}>
              {f.l} <span style={{ opacity: 0.7 }}>{contagem[f.k]}</span>
            </button>
          ))}
        </div>
        <div style={{ position: 'relative', flex: '1 1 220px', marginLeft: 'auto' }}>
          <Search size={15} style={{ position: 'absolute', left: 11, top: 11, color: 'var(--sm-text-faint)' }} />
          <Input aria-label="Buscar no extrato" placeholder="Buscar descrição ou valor" value={busca} onChange={e => { setBusca(e.target.value); setLimite(POR_PAGINA); }} style={{ paddingLeft: 32, height: 36 }} />
        </div>
      </div>

      {/* Lista */}
      <div className="rx-lista">
        <div className="rx-cab">
          <input type="checkbox" aria-label="Marcar todos os mostrados" checked={visiveisMarcadas} onChange={e => marcarVisiveis(e.target.checked)} style={{ width: 16, height: 16, margin: 0, cursor: 'pointer' }} />
          <span>Data</span><span>Descrição</span><span>Natureza</span><span>Categoria</span><span style={{ textAlign: 'right' }}>Valor</span>
        </div>
        {indices.length === 0 && <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--sm-text-soft)' }}>Nenhum lançamento neste filtro.</div>}
        {indices.slice(0, limite).map(i => <Linha key={i} t={ts[i]} idx={i} cartoes={job.cartoes || []} ehCartao={ehCartao} onChange={mudar} />)}
        {indices.length > limite && (
          <div style={{ textAlign: 'center', padding: 12, borderTop: '1px solid var(--sm-border)' }}>
            <Btn variant="secondary" onClick={() => setLimite(n => n + 500)}>Mostrar mais ({indices.length - limite} restantes)</Btn>
          </div>
        )}
      </div>

      {erro && <ErrorBanner message={erro} />}

      <div className="rx-rodape">
        <div style={{ fontSize: 13, color: 'var(--sm-text-soft)', marginRight: 'auto' }}>
          {progresso || <><strong style={{ color: 'var(--sm-text)' }}>{marcadas.length}</strong> marcados · <span style={{ color: 'var(--sm-green)' }}>+ {fmtMoney(entradas)}</span> · − {fmtMoney(saidas)}</>}
        </div>
        <Btn variant="ghost" onClick={() => { if (confirm('Descartar esta leitura? Os lançamentos ainda não salvos serão perdidos.')) descartar(); }} disabled={salvando}>Descartar</Btn>
        <Btn variant="secondary" icon={Minimize2} onClick={minimizar} disabled={salvando}>Conferir depois</Btn>
        <Btn onClick={salvar} disabled={salvando}>
          {salvando ? 'Salvando...' : `Confirmar e Salvar Transações (${marcadas.length})`}
        </Btn>
      </div>
    </div>
  );
}

/** Tudo da importação que fica por cima do app: progresso, aviso de pronto e a janela de conferência. */
export function ImportacaoGlobal() {
  const { job, abrir, minimizar, verAviso, descartar } = useImportacao();
  if (!job) return null;
  const p = job.progresso || {};

  // Janela aberta
  if (job.aberta) {
    if (job.status === 'lendo') {
      return (
        <Modal title="Lendo extrato" onClose={minimizar} width={520}>
          <div data-testid="lendo-extrato" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '18px 6px 6px', textAlign: 'center' }}>
            <Loader2 size={34} className="sm-girando" color="var(--sm-red)" />
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--sm-text)' }}>{p.total > 1 ? `Lendo ${p.atual || 1} de ${p.total}` : 'Lendo o arquivo...'}</div>
            <div data-testid="progresso-importacao" style={{ fontSize: 13, color: 'var(--sm-text-soft)', wordBreak: 'break-all' }}>{p.nome}</div>
            {p.total > 1 && (
              <div style={{ width: '100%', height: 6, borderRadius: 3, background: 'var(--sm-border)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.round(((p.atual || 0) / p.total) * 100)}%`, height: '100%', background: 'var(--sm-red)', transition: 'width .3s' }} />
              </div>
            )}
            <p style={{ fontSize: 13, color: 'var(--sm-text-soft)', margin: 0 }}>Pode continuar usando o app: a leitura segue em segundo plano e avisamos quando estiver pronta.</p>
            <Btn variant="secondary" icon={Minimize2} onClick={minimizar}>Continuar usando o app</Btn>
          </div>
          <style>{'@keyframes sm-girar{to{transform:rotate(360deg)}}.sm-girando{animation:sm-girar 1s linear infinite}'}</style>
        </Modal>
      );
    }
    if (job.status === 'erro') {
      return (
        <Modal title="Não foi possível ler o extrato" onClose={descartar} width={560}>
          <ErrorBanner message={job.erro} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><Btn onClick={descartar}>Fechar</Btn></div>
        </Modal>
      );
    }
    return (
      <Modal title={job.status === 'salva' ? 'Extrato importado' : 'Conferir lançamentos do extrato'} onClose={job.status === 'salva' ? descartar : minimizar} width={job.status === 'salva' ? 620 : 1180}>
        <RevisaoExtrato />
      </Modal>
    );
  }

  // Janela fechada: aviso flutuante no canto
  const caixa = { position: 'fixed', right: 16, bottom: 16, zIndex: 900, background: 'var(--sm-surface)', color: 'var(--sm-text)', border: '1px solid var(--sm-border)', borderRadius: 16, boxShadow: '0 12px 32px rgba(0,0,0,.18)', maxWidth: 'calc(100vw - 32px)' };
  const estiloCelular = <style>{'@keyframes sm-girar{to{transform:rotate(360deg)}}.sm-girando{animation:sm-girar 1s linear infinite}@media(max-width:880px){.rx-flutuante{bottom:84px!important;left:16px;right:16px!important;width:auto!important}}'}</style>;
  if (job.status === 'lendo') {
    return (
      <button type="button" className="rx-flutuante" data-testid="importacao-flutuante" onClick={abrir} style={{ ...caixa, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', cursor: 'pointer', fontSize: 13 }}>
        <Loader2 size={18} className="sm-girando" color="var(--sm-red)" />
        <span>Lendo extrato{p.total > 1 ? ` ${p.atual || 1}/${p.total}` : ''}...</span>
        {estiloCelular}
      </button>
    );
  }
  if (job.status === 'salva') return null;
  const pronta = job.status === 'pronta';
  if (job.avisoVisto) {
    return (
      <button type="button" className="rx-flutuante" data-testid="importacao-flutuante" onClick={abrir} style={{ ...caixa, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
        {pronta ? <CheckCircle2 size={18} color="var(--sm-green)" /> : <AlertTriangle size={18} color="var(--sm-red)" />}
        {pronta ? `Extrato pronto · conferir ${job.preview.transacoes.filter(t => t.selected !== false && !t.salva).length}` : 'Erro na leitura · ver'}
        {estiloCelular}
      </button>
    );
  }
  return (
    <div role="alertdialog" className="rx-flutuante" aria-label={pronta ? 'Extrato pronto' : 'Erro ao ler o extrato'} data-testid="aviso-extrato-pronto" style={{ ...caixa, width: 360, padding: 16 }}>
      {estiloCelular}
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ width: 38, height: 38, flex: 'none', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: pronta ? 'var(--sm-green-light)' : 'var(--sm-red-light)', color: pronta ? 'var(--sm-green)' : 'var(--sm-red)' }}>
          {pronta ? <CheckCircle2 size={20} /> : <AlertTriangle size={20} />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{pronta ? 'Extrato pronto!' : 'Não deu para ler o extrato'}</div>
          <div style={{ fontSize: 13, color: 'var(--sm-text-soft)', marginTop: 3 }}>
            {pronta
              ? `${job.preview.transacoes.length} lançamentos lidos de ${job.nomes.length === 1 ? job.nomes[0] : `${job.nomes.length} arquivos`}. Confira antes de salvar.`
              : String(job.erro || '').slice(0, 140)}
          </div>
        </div>
        <button type="button" aria-label="Fechar aviso" onClick={verAviso} style={{ background: 'transparent', border: 'none', color: 'var(--sm-text-faint)', cursor: 'pointer', padding: 2 }}><X size={16} /></button>
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
        <Btn variant="secondary" onClick={verAviso}>Depois</Btn>
        <Btn onClick={abrir}>{pronta ? 'Conferir agora' : 'Ver detalhes'}</Btn>
      </div>
    </div>
  );
}
