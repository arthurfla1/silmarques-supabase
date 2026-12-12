import React, { useState } from 'react';
import { PiggyBank, Link as LinkIcon, RefreshCw, Plus } from 'lucide-react';
import { Card, Btn, ErrorBanner } from './ui';
import { fmtMoney, fmtDate } from '../lib/constants';
import { caixinhasDosExtratos, valoresDaCaixinha } from '../lib/caixinhas';

const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = (m) => `${NOMES_MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

function Kpi({ titulo, valor, cor = 'var(--sm-text)', sub }) {
  return (
    <div style={{ background: 'var(--sm-bg)', borderRadius: 10, padding: '10px 12px', minWidth: 0 }}>
      <div style={{ fontSize: 11.5, color: 'var(--sm-text-soft)', fontWeight: 600 }}>{titulo}</div>
      <div style={{ fontSize: 18, fontWeight: 700, color: cor, fontFamily: 'Outfit', whiteSpace: 'nowrap' }}>{valor}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--sm-text-faint)' }}>{sub}</div>}
    </div>
  );
}

/**
 * Cofrinhos e rendimentos achados nos extratos, por banco, com atalho para
 * criar a caixinha ou atualizá-la pelos valores do extrato.
 */
export function CaixinhasDoExtrato({ contas, caixinhas, visibilidade = 'Geral', onSalvar }) {
  const [salvando, setSalvando] = useState(null);
  const [erro, setErro] = useState('');
  const resumos = caixinhasDosExtratos(contas);
  if (resumos.length === 0) return null;

  const salvar = async (r, ligada) => {
    setSalvando(r.banco); setErro('');
    const valores = valoresDaCaixinha(r);
    const payload = ligada
      ? { ...ligada, ...valores }
      : { nome: `Cofrinho ${r.banco}`, tipo: 'Outros', moeda: 'BRL', corretora: r.identificado ? r.banco : null, is_caixinha: true, banco_extrato: r.banco, visibilidade, ...valores };
    const ok = await onSalvar(payload, ligada?.id);
    setSalvando(null);
    if (ok === false) setErro('Não foi possível salvar a caixinha.');
  };

  return (
    <section aria-label="Cofrinhos e rendimentos dos extratos" style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <PiggyBank size={18} color="var(--sm-blue)" />
        <h4 style={{ margin: 0, fontSize: 15, color: 'var(--sm-text)' }}>Cofrinhos e rendimentos nos seus extratos</h4>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--sm-text-soft)', marginBottom: 12 }}>
        Somado dos extratos importados, por banco. Conta só o período importado: se o cofrinho já tinha dinheiro antes, ajuste o valor da caixinha depois.
      </div>
      {erro && <ErrorBanner message={erro} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: 14 }}>
        {resumos.map(r => {
          const ligada = caixinhas.find(c => c.banco_extrato === r.banco);
          const maior = Math.max(1, ...r.meses.slice(0, 6).map(m => Math.max(m.guardado, m.resgatado)));
          return (
            <Card key={r.banco} style={{ padding: 16 }}>
              <div data-testid="caixinha-extrato" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{r.banco}</div>
                <div style={{ fontSize: 11.5, color: 'var(--sm-text-faint)' }}>{r.primeira ? `${fmtDate(r.primeira)} a ${fmtDate(r.ultima)}` : ''} · {r.qtd} movimentos</div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <Kpi titulo="🐷 Guardado" valor={fmtMoney(r.guardado)} />
                <Kpi titulo="Resgatado" valor={fmtMoney(r.resgatado)} />
                <Kpi titulo="📈 Rendimentos" valor={fmtMoney(r.rendimentos)} cor="var(--sm-green)" />
                <Kpi titulo={r.liquido >= 0 ? 'Ficou guardado' : 'Saiu mais do que entrou'} valor={fmtMoney(Math.abs(r.liquido))} cor={r.liquido >= 0 ? 'var(--sm-blue)' : 'var(--sm-amber)'} sub="guardado − resgatado" />
              </div>

              {r.meses.length > 0 && r.temCofrinho && (
                <div style={{ marginTop: 12 }}>
                  {r.meses.slice(0, 6).map(m => (
                    <div key={m.mes} style={{ display: 'grid', gridTemplateColumns: '46px 1fr 1fr', gap: 6, alignItems: 'center', fontSize: 11.5, margin: '4px 0' }}>
                      <span style={{ color: 'var(--sm-text-soft)' }}>{nomeMes(m.mes)}</span>
                      <div title={`Guardado ${fmtMoney(m.guardado)}`} style={{ height: 8, background: 'var(--sm-border)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: `${(m.guardado / maior) * 100}%`, height: '100%', background: 'var(--sm-blue)' }} />
                      </div>
                      <div title={`Resgatado ${fmtMoney(m.resgatado)}`} style={{ height: 8, background: 'var(--sm-border)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: `${(m.resgatado / maior) * 100}%`, height: '100%', background: 'var(--sm-amber)' }} />
                      </div>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--sm-text-faint)', marginTop: 4 }}>
                    <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: 'var(--sm-blue)' }} /> guardado</span>
                    <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: 'var(--sm-amber)' }} /> resgatado</span>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <span style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>
                  {ligada ? <><LinkIcon size={12} style={{ verticalAlign: -1 }} /> Ligado à caixinha <strong style={{ color: 'var(--sm-text)' }}>{ligada.nome}</strong> ({fmtMoney(ligada.valor_atual)})</> : 'Ainda não ligado a uma caixinha'}
                </span>
                {r.temCofrinho && (
                  <Btn variant={ligada ? 'secondary' : 'primary'} icon={ligada ? RefreshCw : Plus} disabled={salvando === r.banco} onClick={() => salvar(r, ligada)}>
                    {salvando === r.banco ? 'Salvando...' : ligada ? 'Atualizar pelo extrato' : 'Criar caixinha'}
                  </Btn>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
