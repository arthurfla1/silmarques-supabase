// Cofrinhos/caixinhas e rendimentos tirados dos extratos importados, por banco.
import { CATEGORIA_COFRINHO_GUARDADO, CATEGORIA_COFRINHO_RESGATE } from './constants';
import { normalizar } from './extratos';

const r2 = (v) => Math.round(v * 100) / 100;
const SEM_BANCO = 'Banco não identificado';

/** Rendimento = receita na categoria de rendimentos ou com "rendimento"/"rend pago"/"juros" na descrição. */
export function ehRendimento(c) {
  if (c.tipo_transacao !== 'receita') return false;
  if (c.categoria === '📈 Rendimentos / Investimentos') return true;
  return /\brend(imento)?s?\b|rend pago|juros|remuneracao/.test(normalizar(c.descricao || ''));
}

/**
 * Um resumo por banco: guardado, resgatado, rendimentos, o líquido do período
 * (guardado − resgatado + rendimentos) e o mês a mês (mais recente primeiro).
 * Só entram bancos com movimento de cofrinho ou rendimento.
 */
export function caixinhasDosExtratos(contas) {
  const porBanco = new Map();
  const pegar = (banco) => {
    if (!porBanco.has(banco)) porBanco.set(banco, { banco, guardado: 0, resgatado: 0, rendimentos: 0, qtd: 0, primeira: null, ultima: null, meses: new Map() });
    return porBanco.get(banco);
  };
  for (const c of contas) {
    const tipo = c.categoria === CATEGORIA_COFRINHO_GUARDADO ? 'guardado'
      : c.categoria === CATEGORIA_COFRINHO_RESGATE ? 'resgatado'
      : ehRendimento(c) ? 'rendimentos' : null;
    if (!tipo || c.status === 'pendente') continue;
    const b = pegar(c.banco || SEM_BANCO);
    const v = Number(c.valor || 0);
    b[tipo] += v;
    b.qtd++;
    const d = String(c.vencimento || '');
    if (d) {
      if (!b.primeira || d < b.primeira) b.primeira = d;
      if (!b.ultima || d > b.ultima) b.ultima = d;
      const m = d.slice(0, 7);
      if (!b.meses.has(m)) b.meses.set(m, { mes: m, guardado: 0, resgatado: 0, rendimentos: 0 });
      b.meses.get(m)[tipo] += v;
    }
  }
  return [...porBanco.values()].map(b => {
    const guardado = r2(b.guardado), resgatado = r2(b.resgatado), rendimentos = r2(b.rendimentos);
    return {
      banco: b.banco,
      identificado: b.banco !== SEM_BANCO,
      guardado, resgatado, rendimentos,
      liquido: r2(guardado - resgatado),
      // O rendimento do cofrinho fica dentro dele e não aparece no extrato da conta;
      // os "rendimentos" do extrato são da conta (ex.: aplicação automática). Por isso
      // a estimativa pelo extrato é só guardado − resgatado.
      saldoEstimado: r2(guardado - resgatado),
      temCofrinho: guardado > 0 || resgatado > 0,
      qtd: b.qtd, primeira: b.primeira, ultima: b.ultima,
      meses: [...b.meses.values()].sort((a, z) => z.mes.localeCompare(a.mes))
        .map(m => ({ ...m, guardado: r2(m.guardado), resgatado: r2(m.resgatado), rendimentos: r2(m.rendimentos) })),
    };
  }).sort((a, z) => (z.guardado + z.resgatado + z.rendimentos) - (a.guardado + a.resgatado + a.rendimentos));
}

/**
 * Valores para criar/atualizar a caixinha ligada ao extrato de um banco (nunca negativos).
 * valor_investido = o que entrou líquido pelo extrato (guardado − resgatado).
 * valor_atual = saldo no banco. Ao atualizar uma caixinha que já tinha saldo informado,
 * o rendimento já acumulado (atual − investido) é mantido e só os novos depósitos/resgates entram.
 */
export function valoresDaCaixinha(resumo, ligada = null) {
  const investido = Math.max(0, resumo.liquido);
  if (!ligada) return { valor_investido: investido, valor_atual: investido };
  const rendimentoAcumulado = Number(ligada.valor_atual || 0) - Number(ligada.valor_investido || 0);
  return { valor_investido: investido, valor_atual: r2(Math.max(0, investido + rendimentoAcumulado)) };
}

/** Rendimento do cofrinho = saldo informado − o que entrou líquido (e o % sobre isso). */
export function rendimentoDaCaixinha(caixinha) {
  if (!caixinha) return null;
  const investido = Number(caixinha.valor_investido || 0);
  const valor = r2(Number(caixinha.valor_atual || 0) - investido);
  return { valor, pct: investido > 0 ? Math.round((valor / investido) * 1000) / 10 : null };
}
