import React, { useState, useMemo } from 'react';
import { Card, SectionHeader, Select, Metric, ProgressBar, EmptyState } from '../components/ui';
import { fmtMoney, fmtDate, faturaDoCartao, resumoCofrinho, totaisPorNatureza } from '../lib/constants';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid, Legend } from 'recharts';
import { TrendingUp, TrendingDown, CreditCard, DollarSign, PieChart as PieChartIcon, Activity } from 'lucide-react';

const COLORS = ['#D32F2F','#1565C0','#2E7D32','#B8740A','#6A4C93','#00897B', '#E64A19', '#FBC02D', '#8E24AA', '#0097A7'];

const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const nomeMes = (aaaamm) => { const [a, m] = aaaamm.split('-'); return `${NOMES_MES[Number(m) - 1]}/${a}`; };
const ultimoDia = (a, m) => new Date(a, m, 0).getDate();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Período do filtro -> { inicio, fim, inicioAnt, fimAnt } em AAAA-MM-DD (fim incluso).
 * Valores: mes_atual, mes_anterior, trimestre_atual, ano_atual, tudo, m:AAAA-MM, a:AAAA
 */
export function datasDoPeriodo(periodo, hoje = new Date()) {
  const ano = hoje.getFullYear(), mes = hoje.getMonth() + 1;
  const mesInteiro = (a, m) => {
    const d0 = new Date(a, m - 1, 1), ant = new Date(a, m - 2, 1);
    return { inicio: iso(d0), fim: iso(new Date(a, m - 1, ultimoDia(a, m))), inicioAnt: iso(ant), fimAnt: iso(new Date(ant.getFullYear(), ant.getMonth(), ultimoDia(ant.getFullYear(), ant.getMonth() + 1))) };
  };
  const anoInteiro = (a) => ({ inicio: `${a}-01-01`, fim: `${a}-12-31`, inicioAnt: `${a - 1}-01-01`, fimAnt: `${a - 1}-12-31` });
  if (periodo === 'tudo') return { inicio: null, fim: null, inicioAnt: null, fimAnt: null };
  if (periodo === 'mes_anterior') { const d = new Date(ano, mes - 2, 1); return mesInteiro(d.getFullYear(), d.getMonth() + 1); }
  if (periodo === 'trimestre_atual') {
    const t = Math.floor((mes - 1) / 3) * 3 + 1;
    const ini = new Date(ano, t - 1, 1), fim = new Date(ano, t + 2, 0), iniAnt = new Date(ano, t - 4, 1), fimAnt = new Date(ano, t - 1, 0);
    return { inicio: iso(ini), fim: iso(fim), inicioAnt: iso(iniAnt), fimAnt: iso(fimAnt) };
  }
  if (periodo === 'ano_atual') return anoInteiro(ano);
  if (periodo?.startsWith('m:')) { const [a, m] = periodo.slice(2).split('-').map(Number); return mesInteiro(a, m); }
  if (periodo?.startsWith('a:')) return anoInteiro(Number(periodo.slice(2)));
  return mesInteiro(ano, mes); // mes_atual
}

const kpiTitulo = { fontSize: 12, color: 'var(--sm-text-soft)', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase' };
const kpiValor = { fontSize: 'clamp(19px, 2.4vw, 24px)', fontWeight: 800, color: 'var(--sm-text)', whiteSpace: 'nowrap' };
const kpiSub = { fontSize: 12, marginTop: 6, color: 'var(--sm-text-soft)', fontWeight: 500 };

/** "▲ 12% vs período anterior" — verde quando é bom (receita subindo, despesa caindo). */
function Variacao({ pct, bomSeSobe = false }) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;
  const bom = pct === 0 ? null : (pct > 0) === bomSeSobe;
  const cor = bom === null ? 'var(--sm-text-soft)' : bom ? 'var(--sm-green)' : 'var(--sm-red)';
  return <div style={{ fontSize: 11.5, marginTop: 4, color: cor, fontWeight: 600 }}>{pct > 0 ? '▲' : pct < 0 ? '▼' : '='} {Math.abs(pct)}% vs período anterior</div>;
}

const dentro = (c, ini, fim) => !!c.vencimento && (!ini || c.vencimento >= ini) && (!fim || c.vencimento <= fim);

export function DashboardContasView({ contas, allContas, cartoes, investimentos, allInvestimentos }) {
  // Meses e anos que têm lançamentos (para o filtro), do mais novo para o mais antigo
  const mesesComDados = useMemo(() => [...new Set(contas.filter(c => c.vencimento).map(c => String(c.vencimento).slice(0, 7)))].sort().reverse(), [contas]);
  const anosComDados = useMemo(() => [...new Set(mesesComDados.map(m => m.slice(0, 4)))], [mesesComDados]);
  // Abre no mês atual; se ele estiver vazio, no mês mais recente que tem lançamentos.
  const [periodo, setPeriodo] = useState(() => {
    const atual = iso(new Date()).slice(0, 7);
    const meses = [...new Set(contas.filter(c => c.vencimento).map(c => String(c.vencimento).slice(0, 7)))].sort().reverse();
    return meses.length && !meses.includes(atual) ? `m:${meses[0]}` : 'mes_atual';
  });

  const p = datasDoPeriodo(periodo);

  // Filtros
  const contasCurrent = contas.filter(c => dentro(c, p.inicio, p.fim));
  const contasPast = p.inicioAnt ? contas.filter(c => dentro(c, p.inicioAnt, p.fimAnt)) : [];

  // Totais de Gastos
  const despesasCurrent = contasCurrent.filter(c => c.tipo_transacao !== 'receita' && c.tipo_transacao !== 'transferencia');
  const receitasCurrent = contasCurrent.filter(c => c.tipo_transacao === 'receita');
  
  const totalDespesas = despesasCurrent.reduce((acc, c) => acc + Number(c.valor), 0);
  const totalFixo = despesasCurrent.filter(c => c.natureza_custo === 'fixo').reduce((acc, c) => acc + Number(c.valor), 0);
  const totalVariavel = despesasCurrent.filter(c => c.natureza_custo !== 'fixo').reduce((acc, c) => acc + Number(c.valor), 0);
  const totalReceitas = receitasCurrent.reduce((acc, c) => acc + Number(c.valor), 0);
  const saldoLiquido = totalReceitas - totalDespesas;
  
  const despesasPast = contasPast.filter(c => c.tipo_transacao !== 'receita' && c.tipo_transacao !== 'transferencia');
  const totalPast = despesasPast.reduce((acc, c) => acc + Number(c.valor), 0);
  
  const diffPercent = totalPast > 0 ? ((totalDespesas - totalPast) / totalPast) * 100 : (totalDespesas > 0 ? 100 : 0);
  const isUp = diffPercent > 0;

  // Gastos por Categoria (Current vs Past) - Apenas Despesas
  const categoryCurrent = {};
  despesasCurrent.forEach(c => {
    categoryCurrent[c.categoria] = (categoryCurrent[c.categoria] || 0) + Number(c.valor);
  });
  
  const categoryPast = {};
  despesasPast.forEach(c => {
    categoryPast[c.categoria] = (categoryPast[c.categoria] || 0) + Number(c.valor);
  });

  const pieData = Object.keys(categoryCurrent).map(k => ({
    name: k,
    value: categoryCurrent[k]
  })).sort((a,b) => b.value - a.value);

  // Cartões e Limites
  const limiteTotal = cartoes.reduce((acc, c) => acc + Number(c.limite || 0), 0);
  // Limite usado = faturas em aberto dos cartões mostrados (compras − estornos; pagamentos não entram)
  const limiteUsado = cartoes.reduce((acc, cartao) => acc + faturaDoCartao(cartao.id, allContas || contas), 0);
  const limiteDisponivel = limiteTotal - limiteUsado;

  const barChartCartoes = cartoes.map(cartao => {
    const gastoCartao = faturaDoCartao(cartao.id, allContas || contas);
    return {
      name: cartao.nome,
      Limite: Number(cartao.limite || 0),
      Usado: gastoCartao
    };
  });

  // Cofrinhos / caixinhas: dinheiro guardado e resgatado no período (não é gasto nem renda)
  const cofrinho = resumoCofrinho(contasCurrent);

  // KPIs pela natureza financeira, com comparação ao período anterior
  const nat = totaisPorNatureza(contasCurrent);
  const natAnt = totaisPorNatureza(contasPast);
  const variacao = (atual, anterior) => (anterior > 0 ? Math.round(((atual - anterior) / anterior) * 100) : null);
  const varReceitas = p.inicioAnt ? variacao(nat.receitas, natAnt.receitas) : null;
  const varDespesas = p.inicioAnt ? variacao(nat.despesas, natAnt.despesas) : null;
  // Quanto do que entrou foi para o cofrinho (guardado − resgatado), em %.
  const taxaPoupanca = nat.recebido > 0 ? Math.round((cofrinho.liquido / nat.recebido) * 100) : null;

  // Investimentos
  const totalInvestido = investimentos.filter(i => !i.is_caixinha).reduce((acc, i) => acc + Number(i.valor_atual), 0);
  const totalCaixinhas = investimentos.filter(i => i.is_caixinha).reduce((acc, i) => acc + Number(i.valor_atual), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      
      {/* Controles */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ fontSize: 18, color: 'var(--sm-text)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={20} color="var(--sm-red)" /> Visão Geral
        </h3>
        <Select aria-label="Período" value={periodo} onChange={e => setPeriodo(e.target.value)} style={{ width: 220 }}>
          <optgroup label="Rápido">
            <option value="mes_atual">Mês Atual</option>
            <option value="mes_anterior">Mês Anterior</option>
            <option value="trimestre_atual">Trimestre Atual</option>
            <option value="ano_atual">Ano Atual</option>
            <option value="tudo">Todo o período</option>
          </optgroup>
          {mesesComDados.length > 0 && (
            <optgroup label="Meses com lançamentos">
              {mesesComDados.map(m => <option key={m} value={`m:${m}`}>{nomeMes(m)}</option>)}
            </optgroup>
          )}
          {anosComDados.length > 0 && (
            <optgroup label="Anos">
              {anosComDados.map(a => <option key={a} value={`a:${a}`}>Ano {a}</option>)}
            </optgroup>
          )}
        </Select>
      </div>

      {/* Cards de Topo */}
      <div className="grid-4" data-testid="kpis-contas" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 14 }}>
        <Card style={{ padding: 16, borderLeft: '4px solid var(--sm-green)' }}>
          <div style={kpiTitulo}>Receitas</div>
          <div style={kpiValor}>{fmtMoney(totalReceitas)}</div>
          <div style={kpiSub}>Recebido {fmtMoney(nat.recebido)} · A receber {fmtMoney(nat.aReceber)}</div>
          <Variacao pct={varReceitas} bomSeSobe />
        </Card>

        <Card style={{ padding: 16, borderLeft: '4px solid var(--sm-red)' }}>
          <div style={kpiTitulo}>Despesas Totais</div>
          <div style={kpiValor}>{fmtMoney(totalDespesas)}</div>
          <div style={{ ...kpiSub, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <span>Fixo: {fmtMoney(totalFixo)}</span>
            <span>Var: {fmtMoney(totalVariavel)}</span>
          </div>
          <Variacao pct={varDespesas} />
        </Card>

        <Card style={{ padding: 16, borderLeft: saldoLiquido >= 0 ? '4px solid var(--sm-green)' : '4px solid var(--sm-red)' }}>
          <div style={kpiTitulo}>Saldo Líquido</div>
          <div style={{ ...kpiValor, color: saldoLiquido >= 0 ? 'var(--sm-text)' : 'var(--sm-red)' }}>{fmtMoney(saldoLiquido)}</div>
          <div style={kpiSub}>
            {taxaPoupanca !== null && cofrinho.qtd > 0
              ? `${taxaPoupanca >= 0 ? 'Guardou' : 'Tirou do cofrinho'} ${Math.abs(taxaPoupanca)}% do que recebeu`
              : 'Receitas − despesas'}
          </div>
        </Card>

        <Card style={{ padding: 16, borderLeft: nat.vencido > 0 ? '4px solid var(--sm-red)' : '4px solid var(--sm-border)' }}>
          <div style={kpiTitulo}>A pagar</div>
          <div style={kpiValor}>{fmtMoney(nat.aPagar)}</div>
          <div style={{ ...kpiSub, color: nat.vencido > 0 ? 'var(--sm-red)' : 'var(--sm-text-soft)' }}>
            {nat.vencido > 0 ? `Vencido: ${fmtMoney(nat.vencido)}` : 'Nada vencido'}
          </div>
        </Card>

        <Card style={{ padding: 16 }}>
          <div style={kpiTitulo}>Limites de Cartão</div>
          <div style={kpiValor}>{fmtMoney(limiteTotal)}</div>
          <div style={{ ...kpiSub, fontSize: 13 }}>
            Disponível: <strong>{fmtMoney(limiteDisponivel)}</strong>
          </div>
        </Card>
      </div>

      {cofrinho.qtd > 0 && (
        <div data-testid="resumo-cofrinho">
        <Card style={{ padding: 16, borderLeft: '4px solid var(--sm-blue)', display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
          <div style={{ fontSize: 12, color: 'var(--sm-text-soft)', fontWeight: 600, textTransform: 'uppercase', minWidth: 140 }}>
            🐷 Cofrinhos no período
            <div style={{ fontWeight: 400, textTransform: 'none', marginTop: 4, color: 'var(--sm-text-faint)' }}>
              Não entra em receitas nem despesas
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Guardado</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sm-text)' }}>{fmtMoney(cofrinho.guardado)}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Resgatado</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sm-text)' }}>{fmtMoney(cofrinho.resgatado)}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>{cofrinho.liquido >= 0 ? 'Ficou guardado' : 'Saiu do cofrinho'}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: cofrinho.liquido >= 0 ? 'var(--sm-green)' : 'var(--sm-amber)' }}>{fmtMoney(Math.abs(cofrinho.liquido))}</div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--sm-text-faint)' }}>{cofrinho.qtd} movimentações</div>
        </Card>
        </div>
      )}

      {/* Gráficos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 20 }}>
        
        {/* Gráfico de Pizza: Categorias */}
        <Card style={{ padding: 20 }}>
          <h4 style={{ margin: '0 0 16px 0', fontSize: 15, color: 'var(--sm-text)' }}>Distribuição de Gastos (Período Selecionado)</h4>
          {pieData.length > 0 ? (
            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="45%" innerRadius="45%" outerRadius="72%" paddingAngle={2} dataKey="value" nameKey="name">
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => fmtMoney(value)} contentStyle={{ background: 'var(--sm-surface)', border: '1px solid var(--sm-border)', borderRadius: 8, color: 'var(--sm-text)' }} itemStyle={{ color: 'var(--sm-text)' }} labelStyle={{ color: 'var(--sm-text-soft)' }} />
                  <Legend wrapperStyle={{ color: 'var(--sm-text-soft)', fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState icon={PieChartIcon} title="Sem gastos" desc="Não há despesas no período selecionado."/>
          )}
        </Card>

        {/* Gráfico de Barras: Limites */}
        <Card style={{ padding: 20 }}>
          <h4 style={{ margin: '0 0 16px 0', fontSize: 15, color: 'var(--sm-text)' }}>Uso de Limite por Cartão</h4>
          {barChartCartoes.length > 0 ? (
            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barChartCartoes} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--sm-border)" />
                  <XAxis type="number" tickFormatter={(v) => `R$${(v/1000).toFixed(0)}k`} tick={{ fill: 'var(--sm-text-soft)', fontSize: 12 }} stroke="var(--sm-border)" />
                  <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12, fill: 'var(--sm-text-soft)' }} stroke="var(--sm-border)" />
                  <Tooltip formatter={(value) => fmtMoney(value)} contentStyle={{ background: 'var(--sm-surface)', border: '1px solid var(--sm-border)', borderRadius: 8, color: 'var(--sm-text)' }} itemStyle={{ color: 'var(--sm-text)' }} labelStyle={{ color: 'var(--sm-text-soft)' }} />
                  <Legend wrapperStyle={{ color: 'var(--sm-text-soft)', fontSize: 12 }} />
                  <Bar dataKey="Limite" fill="var(--sm-text-faint)" radius={[0, 4, 4, 0]} barSize={12} />
                  <Bar dataKey="Usado" fill="var(--sm-red)" radius={[0, 4, 4, 0]} barSize={12} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
             <EmptyState icon={CreditCard} title="Sem cartões" desc="Nenhum cartão cadastrado."/>
          )}
        </Card>

      </div>

      {/* Comparativo de Categorias detalhado */}
      <Card style={{ padding: 20 }}>
         <h4 style={{ margin: '0 0 16px 0', fontSize: 15, color: 'var(--sm-text)' }}>Comparativo de Categorias (Selecionado vs Anterior)</h4>
         <div style={{ display: 'grid', gap: 12 }}>
            {Object.keys(categoryCurrent).length > 0 ? (
              Object.keys(categoryCurrent).sort((a,b)=> categoryCurrent[b] - categoryCurrent[a]).map(cat => {
                const valAtual = categoryCurrent[cat];
                const valAnt = categoryPast[cat] || 0;
                const variacao = valAnt > 0 ? ((valAtual - valAnt) / valAnt) * 100 : 100;
                const isMaior = variacao > 0;
                return (
                  <div key={cat} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px 16px', padding: '10px 12px', background: 'var(--sm-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--sm-border)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--sm-text)', flex: '1 1 140px', minWidth: 0 }}>{cat}</div>
                    <div style={{ flex: '1 1 260px', display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11, color: 'var(--sm-text-soft)' }}>Atual</div>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{fmtMoney(valAtual)}</div>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11, color: 'var(--sm-text-soft)' }}>Anterior</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--sm-text-soft)' }}>{fmtMoney(valAnt)}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: isMaior ? 'var(--sm-red)' : 'var(--sm-green)', fontSize: 13, fontWeight: 600 }}>
                        {isMaior ? <TrendingUp size={16}/> : <TrendingDown size={16}/>}
                        {Math.abs(variacao).toFixed(1)}%
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ color: 'var(--sm-text-soft)', fontSize: 14 }}>Não há dados para comparar.</div>
            )}
         </div>
      </Card>

    </div>
  );
}
