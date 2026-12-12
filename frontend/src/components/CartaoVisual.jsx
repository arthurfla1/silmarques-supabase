import { useState } from 'react';
import { Edit2, Trash2, Wifi } from 'lucide-react';
import { fmtMoney, CARTOES_BANCOS, valorNaFatura, faturaDoCartao, naturezaDe } from '../lib/constants';
import { normalizar } from '../lib/extratos';

// ── Cálculos usados pelo cartão e pelo painel ──────────────────────────────
// Dias até a próxima vez que cair o dia `dia` do mês (0 = hoje).
export function diasAteDia(dia, hoje = new Date()) {
  const d = Number(dia);
  if (!d) return null;
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const ultimoDoMes = (a, m) => new Date(a, m + 1, 0).getDate();
  let alvo = new Date(base.getFullYear(), base.getMonth(), Math.min(d, ultimoDoMes(base.getFullYear(), base.getMonth())));
  if (alvo < base) {
    const a = base.getMonth() === 11 ? base.getFullYear() + 1 : base.getFullYear();
    const m = (base.getMonth() + 1) % 12;
    alvo = new Date(a, m, Math.min(d, ultimoDoMes(a, m)));
  }
  return Math.round((alvo - base) / 86400000);
}

// Melhor dia de compra = dia seguinte ao fechamento.
export const melhorDiaCompra = (fechamento) => (Number(fechamento) % 31) + 1;

// Como o banco do cartão aparece na descrição do pagamento feito pela conta.
const NOMES_NO_EXTRATO = {
  'Nubank': ['nu pagamentos', 'nubank', 'nu financeira'],
  'Itaú': ['itau unibanco', 'itaucard', 'itau'],
  'Bradesco': ['bradesco', 'bradescard'],
  'Banco do Brasil': ['banco do brasil', 'ourocard'],
  'Caixa': ['caixa economica', 'cef '],
  'Santander': ['santander'],
  'Inter': ['banco inter', 'inter&co', 'inter s a'],
  'C6 Bank': ['banco c6', 'c6 bank', 'c6 s a', 'c6 s.a'],
  'XP': ['banco xp', 'xp investimentos'],
  'BTG Pactual': ['btg pactual', 'banco btg'],
  'PicPay': ['picpay'],
  'Mercado Pago': ['mercado pago', 'mercadopago'],
  'PagBank': ['pagbank', 'pagseguro'],
  'Neon': ['neon pagamentos', 'banco neon'],
  'Next': ['next '],
  'Banco Pan': ['banco pan'],
  'Banco Original': ['banco original'],
  'Will Bank': ['will bank', 'willbank'],
  'Porto Bank': ['porto seguro', 'porto bank'],
  'Sicoob': ['sicoob'], 'Sicredi': ['sicredi'], 'Banrisul': ['banrisul'],
  'American Express': ['american express', 'amex'],
};
const PALAVRA_DE_PAGAMENTO = /pagamento|pagto|pgto|\bpag\b|fatura|boleto|\bpix\b|\bted\b|debito automatico|deb aut/;
const PAGAMENTO_DE_FATURA_NO_PROPRIO_BANCO = /pagamento (de |da )?fatura|pagto fatura|pgto fatura|pag fatura|fatura (do )?cartao/;

/**
 * Pagamentos da fatura deste cartão feitos pela CONTA (extrato da conta corrente):
 *  - descrição com o nome do banco do cartão + palavra de pagamento (ex.: "PIX QR CODE - ITAU UNIBANCO");
 *  - ou "Pagamento de fatura" num extrato do mesmo banco do cartão (ex.: conta Nubank pagando o cartão Nubank).
 * Não entram: lançamentos do próprio cartão, receitas e cofrinho.
 */
export function pagamentosDaFatura(cartao, contas) {
  const nomes = NOMES_NO_EXTRATO[cartao.banco] || (cartao.banco && cartao.banco !== 'Outro' ? [normalizar(cartao.banco)] : []);
  if (!nomes.length) return [];
  return contas.filter(c => {
    if (c.cartao_id) return false;
    const n = naturezaDe(c);
    if (n === 'receita' || n === 'reserva') return false;
    const d = ` ${normalizar(c.descricao || '')} `;
    const citaBanco = nomes.some(nome => d.includes(nome));
    if (citaBanco && (PALAVRA_DE_PAGAMENTO.test(d) || c.categoria === '💳 Cartões')) return true;
    return c.banco === cartao.banco && PAGAMENTO_DE_FATURA_NO_PROPRIO_BANCO.test(d);
  }).sort((a, b) => String(b.vencimento).localeCompare(String(a.vencimento)));
}

export function resumoCartao(cartao, contas) {
  const doCartao = contas.filter(c => c.cartao_id === cartao.id);
  // Na fatura em aberto: compras (somam) e estornos/créditos (descontam). Pagamento da fatura não entra.
  const pendentes = doCartao.filter(c => valorNaFatura(c) !== 0)
    .sort((a, b) => String(b.vencimento).localeCompare(String(a.vencimento)));
  const fatura = faturaDoCartao(cartao.id, contas);
  const limite = Number(cartao.limite) || 0;

  const porCategoria = {};
  pendentes.filter(c => valorNaFatura(c) > 0).forEach(c => { const k = c.categoria || 'Sem categoria'; porCategoria[k] = (porCategoria[k] || 0) + Number(c.valor || 0); });

  const porMes = {};
  doCartao.filter(c => c.status === 'paga' && c.vencimento && c.tipo_transacao !== 'transferencia' && c.tipo_transacao !== 'receita').forEach(c => {
    const k = String(c.vencimento).slice(0, 7);
    porMes[k] = (porMes[k] || 0) + Number(c.valor || 0);
  });

  // Pagamentos achados no extrato da conta: por mês (últimos 12) e a média dos últimos 6.
  const pagamentos = pagamentosDaFatura(cartao, contas);
  const pagosPorMes = {};
  pagamentos.forEach(c => { const k = String(c.vencimento).slice(0, 7); pagosPorMes[k] = (pagosPorMes[k] || 0) + Number(c.valor || 0); });
  const mesesPagos = Object.entries(pagosPorMes).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 12)
    .map(([m, v]) => [m, Math.round(v * 100) / 100]);
  const ultimos6 = mesesPagos.slice(0, 6);
  const mediaPaga = ultimos6.length ? Math.round((ultimos6.reduce((s, [, v]) => s + v, 0) / ultimos6.length) * 100) / 100 : 0;

  return {
    pendentes,
    fatura,
    limite,
    pagamentos,
    mesesPagos,
    mediaPaga,
    ultimoPagamento: pagamentos[0] || null,
    temFaturaImportada: doCartao.length > 0,
    disponivel: Math.max(0, limite - fatura),
    pctUsado: limite ? Math.min(100, Math.round((fatura / limite) * 100)) : 0,
    categorias: Object.entries(porCategoria).sort((a, b) => b[1] - a[1]),
    anteriores: Object.entries(porMes).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6),
  };
}

// ── Aparência ──────────────────────────────────────────────────────────────
const escurecer = (hex, f = 0.55) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (s) => {
    const v = (n >> s) & 255;
    const r = f >= 0 ? v * (1 - f) : v + (255 - v) * -f; // f negativo clareia
    return Math.round(Math.min(255, Math.max(0, r))).toString(16).padStart(2, '0');
  };
  return `#${c(16)}${c(8)}${c(0)}`;
};

export function linhaDoCartao(cartao) {
  const banco = CARTOES_BANCOS.find(b => b.nome === cartao.banco);
  return banco?.linhas?.find(l => l.nome === cartao.linha) || null;
}

function aparencia(cartao) {
  const banco = CARTOES_BANCOS.find(b => b.nome === cartao.banco) || CARTOES_BANCOS[CARTOES_BANCOS.length - 1];
  const linha = linhaDoCartao(cartao);
  const escovado = 'repeating-linear-gradient(90deg, rgba(255,255,255,.05) 0 1px, transparent 1px 3px)';
  if (cartao.acabamento === 'metal') {
    // Metal com a cor da linha (ex.: Ultravioleta roxo, Aeternum madeira escura) ou metal grafite.
    const base = linha?.cor;
    return {
      banco, tinta: '#fff',
      fundo: base
        ? `${escovado}, linear-gradient(135deg, ${escurecer(base, -0.35)}, ${escurecer(base, 0.35)} 55%, ${base})`
        : `${escovado}, linear-gradient(135deg, #8d8f93, #3b3d41 55%, #6c6e72)`,
    };
  }
  if (cartao.acabamento === 'gold') return { banco, tinta: '#2c1f05', fundo: `${escovado}, linear-gradient(135deg, #e7c873, #9c7426 55%, #d8b45c)` };
  if (cartao.acabamento === 'platinum') return { banco, tinta: '#1d2126', fundo: `${escovado}, linear-gradient(135deg, #f1f3f5, #b9bec5 55%, #e4e7ea)` };
  if (cartao.acabamento === 'black') return { banco, tinta: '#f2f2f2', fundo: `radial-gradient(120% 90% at 85% 10%, #2a2a2a, #050505), repeating-linear-gradient(45deg, rgba(255,255,255,.03) 0 2px, transparent 2px 6px)` };
  const cor = linha?.cor || banco.cor;
  return {
    banco,
    tinta: !linha?.cor && banco.textoDark ? '#1f1a00' : '#fff',
    fundo: linha?.cor
      ? `radial-gradient(120% 90% at 85% 10%, ${cor}, ${escurecer(cor, 0.6)})`
      : `radial-gradient(120% 90% at 85% 10%, ${cor}, ${escurecer(cor)})`,
  };
}

const linhasFinas = (
  <svg viewBox="0 0 400 252" preserveAspectRatio="none" aria-hidden="true"
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.14, pointerEvents: 'none' }}>
    {Array.from({ length: 22 }, (_, i) => (
      <path key={`l${i}`} d={`M-10 ${40 + i * 9} C 90 ${-20 + i * 11}, 220 ${210 - i * 6}, 420 ${60 + i * 8}`} fill="none" stroke="currentColor" strokeWidth="0.6" />
    ))}
    {Array.from({ length: 12 }, (_, i) => (
      <circle key={`c${i}`} cx="330" cy="70" r={12 + i * 7} fill="none" stroke="currentColor" strokeWidth="0.5" />
    ))}
  </svg>
);

const chip = (
  <svg width="46" height="35" viewBox="0 0 46 35" aria-hidden="true">
    <defs>
      <linearGradient id="sm-chip" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#f3dc98" /><stop offset=".5" stopColor="#c9a24c" /><stop offset="1" stopColor="#e8cd80" />
      </linearGradient>
    </defs>
    <rect x=".5" y=".5" width="45" height="34" rx="6" fill="url(#sm-chip)" stroke="#8a6a24" strokeWidth=".6" />
    <path d="M0 12h15M0 23h15M31 12h15M31 23h15M15 0v35M31 0v35M15 17.5h16" stroke="#8a6a24" strokeWidth=".7" fill="none" />
    <rect x="15" y="9" width="16" height="17" rx="3" fill="none" stroke="#8a6a24" strokeWidth=".7" />
  </svg>
);

const relevo = { fontFamily: "'OCR A Std', 'Courier New', monospace", textShadow: '0 1px 0 rgba(255,255,255,.35), 0 -1px 0 rgba(0,0,0,.45)' };
const rotulo = { fontSize: 10.5, opacity: 0.8, letterSpacing: 0.6, whiteSpace: 'nowrap' };
const face = {
  position: 'absolute', inset: 0, borderRadius: 16, overflow: 'hidden',
  backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden',
  boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.18), 0 10px 24px rgba(0,0,0,.18)',
};

// ── Cartão (frente e verso, vira no clique) ────────────────────────────────
export function CartaoVisual({ cartao, titular, disponivel, selecionado, onVerDetalhes }) {
  const [virado, setVirado] = useState(false);
  const { banco, tinta, fundo } = aparencia(cartao);
  const final = cartao.final_numero || '••••';
  const nomeTitular = (titular || cartao.nome || '').toUpperCase();
  const linha = linhaDoCartao(cartao);
  const selo = (linha?.nome || (cartao.acabamento && cartao.acabamento !== 'padrao' ? cartao.acabamento : '')).toUpperCase();
  const bandeira = cartao.bandeira || linha?.bandeira || banco.bandeira;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${cartao.nome}: ${virado ? 'mostrar a frente' : 'mostrar o verso'}`}
      aria-pressed={virado}
      data-testid={`cartao-${cartao.id}`}
      onClick={() => setVirado(v => !v)}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setVirado(v => !v); } }}
      style={{ perspective: 1000, aspectRatio: '1.586', cursor: 'pointer', outline: selecionado ? '2px solid var(--sm-text)' : 'none', outlineOffset: 4, borderRadius: 18 }}
    >
      <div style={{ position: 'relative', width: '100%', height: '100%', transition: 'transform .6s', transformStyle: 'preserve-3d', transform: virado ? 'rotateY(180deg)' : 'none' }}>
        {/* Frente */}
        <div style={{ ...face, background: fundo, color: tinta }} aria-hidden={virado}>
          {linhasFinas}
          <div style={{ position: 'absolute', inset: 0, padding: '18px 20px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 20 }}>
              <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: 0.5, whiteSpace: 'nowrap', flexShrink: 0 }}>{cartao.banco}</span>
              <span title={selo} style={{ fontSize: 9.5, letterSpacing: 1.5, opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, textAlign: 'right' }}>{selo}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
              {chip}
              <Wifi size={22} style={{ transform: 'rotate(90deg)', opacity: 0.85 }} aria-hidden="true" />
            </div>
            <div style={{ ...relevo, marginTop: 'auto', fontSize: 17, letterSpacing: 3 }}>•••• •••• •••• {final}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8, gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={rotulo}>TITULAR</div>
                <div style={{ ...relevo, fontSize: 11, letterSpacing: 1.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{nomeTitular}</div>
              </div>
              {cartao.validade && (
                <div style={{ textAlign: 'center' }}>
                  <div style={rotulo}>VÁLIDO ATÉ</div>
                  <div style={{ ...relevo, fontSize: 11, letterSpacing: 1 }}>{cartao.validade}</div>
                </div>
              )}
              <span style={{ fontStyle: 'italic', fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap' }}>{bandeira}</span>
            </div>
          </div>
        </div>

        {/* Verso */}
        <div style={{ ...face, background: fundo, color: tinta, transform: 'rotateY(180deg)' }} aria-hidden={!virado}>
          {linhasFinas}
          <div style={{ height: '20%', marginTop: '7%', background: 'linear-gradient(#0c0c0c, #1d1d1d)' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '12px 16px 0' }}>
            <div style={{ flex: 1, height: 30, borderRadius: 3, background: 'repeating-linear-gradient(-45deg, #f4f1ea 0 4px, #e6e0d2 4px 8px)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 10px', color: '#333', fontSize: 12 }}>
              <span style={{ fontStyle: 'italic', fontFamily: 'Georgia, serif' }}>{(titular || '').split(' ')[0]}</span>
              <span style={{ background: '#fff', padding: '2px 6px', borderRadius: 2, fontFamily: 'monospace', fontStyle: 'italic' }}>•••</span>
            </div>
            <div style={{ width: 38, height: 26, borderRadius: 5, background: 'conic-gradient(#ff9ad5, #9ad1ff, #b2ffb0, #fff2a0, #ff9ad5)', opacity: 0.85 }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '12px 16px 6px', whiteSpace: 'nowrap' }}>
            <div><div style={rotulo}>FECHA</div><b style={{ fontSize: 12.5 }}>dia {cartao.dia_fechamento}</b></div>
            <div><div style={rotulo}>VENCE</div><b style={{ fontSize: 12.5 }}>dia {cartao.dia_vencimento}</b></div>
            <div><div style={rotulo}>DISPONÍVEL</div><b style={{ fontSize: 12.5 }}>{fmtMoney(disponivel)}</b></div>
            <div><div style={rotulo}>MELHOR DIA</div><b style={{ fontSize: 12.5 }}>dia {melhorDiaCompra(cartao.dia_fechamento)}</b></div>
          </div>
          <div style={{ fontSize: 10.5, lineHeight: 1.3, opacity: 0.75, padding: '0 16px', paddingRight: 110 }}>
            Cartão de uso pessoal e intransferível. {cartao.nome} · Família SilMarques.
          </div>
          <button
            type="button"
            tabIndex={virado ? 0 : -1}
            onClick={e => { e.stopPropagation(); onVerDetalhes?.(); }}
            style={{ position: 'absolute', right: 12, bottom: 10, fontSize: 12, background: 'rgba(255,255,255,.22)', border: 'none', color: 'inherit', borderRadius: 8, padding: '5px 10px', cursor: 'pointer', fontWeight: 600 }}
          >
            Ver detalhes
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Painel de detalhes (abre embaixo dos cartões) ──────────────────────────
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const nomeMes = (aaaamm) => {
  const [a, m] = aaaamm.split('-').map(Number);
  return `${MESES[m - 1]}/${a}`;
};
const metrica = { background: 'var(--sm-bg)', border: '1px solid var(--sm-border)', borderRadius: 12, padding: '10px 14px' };
const subtitulo = { fontSize: 13, color: 'var(--sm-text-soft)', margin: '0 0 6px', fontWeight: 600 };
const linha = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '8px 0', borderTop: '1px solid var(--sm-border)', color: 'var(--sm-text)' };

export function CartaoDetalhes({ cartao, resumo, onPagarFatura, onEditar, onExcluir, onFechar, onImportarFatura }) {
  const { banco } = aparencia(cartao);
  const r = resumo;
  const maiorCat = r.categorias[0]?.[1] || 1;

  return (
    <section aria-label={`Detalhes do cartão ${cartao.nome}`} style={{ marginTop: 18, background: 'var(--sm-surface)', color: 'var(--sm-text)', border: '1px solid var(--sm-border)', borderRadius: 16, padding: '16px 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>{cartao.nome}{cartao.final_numero ? ` •••• ${cartao.final_numero}` : ''}</div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {r.fatura > 0 && (
            <button type="button" onClick={onPagarFatura} style={{ background: 'var(--sm-red)', color: '#fff', border: 'none', borderRadius: 10, padding: '8px 14px', fontWeight: 600, cursor: 'pointer' }}>Pagar fatura</button>
          )}
          <button type="button" title="Editar cartão" aria-label="Editar cartão" onClick={onEditar} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--sm-text-soft)', padding: 6 }}><Edit2 size={16} /></button>
          <button type="button" title="Excluir cartão" aria-label="Excluir cartão" onClick={onExcluir} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--sm-text-soft)', padding: 6 }}><Trash2 size={16} /></button>
          <button type="button" onClick={onFechar} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--sm-text-soft)', fontSize: 13 }}>Fechar</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 16 }}>
        <div style={metrica}><div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Fatura atual</div><div style={{ fontSize: 20, fontWeight: 700 }}>{fmtMoney(r.fatura)}</div></div>
        <div style={metrica}><div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Limite usado</div><div style={{ fontSize: 20, fontWeight: 700, color: r.pctUsado > 75 ? 'var(--sm-red)' : 'inherit' }}>{r.pctUsado}%</div></div>
        <div style={metrica}><div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Fecha em</div><div style={{ fontSize: 20, fontWeight: 700 }}>{diasAteDia(cartao.dia_fechamento) === 0 ? 'hoje' : `${diasAteDia(cartao.dia_fechamento)} dias`}</div></div>
        <div style={metrica}><div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Vence em</div><div style={{ fontSize: 20, fontWeight: 700 }}>{diasAteDia(cartao.dia_vencimento) === 0 ? 'hoje' : `${diasAteDia(cartao.dia_vencimento)} dias`}</div></div>
        {r.mediaPaga > 0 && <div style={metrica}><div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Média paga por mês</div><div style={{ fontSize: 20, fontWeight: 700 }}>{fmtMoney(r.mediaPaga)}</div><div style={{ fontSize: 11, color: 'var(--sm-text-faint)' }}>últimos {Math.min(6, r.mesesPagos.length)} meses</div></div>}
        {r.ultimoPagamento && <div style={metrica}><div style={{ fontSize: 12, color: 'var(--sm-text-soft)' }}>Último pagamento</div><div style={{ fontSize: 20, fontWeight: 700 }}>{fmtMoney(r.ultimoPagamento.valor)}</div><div style={{ fontSize: 11, color: 'var(--sm-text-faint)' }}>{String(r.ultimoPagamento.vencimento || '').split('-').reverse().join('/')}</div></div>}
      </div>

      {!r.temFaturaImportada && (
        <div data-testid="sem-fatura" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', background: 'var(--sm-bg)', border: '1px dashed var(--sm-border)', borderRadius: 12, padding: '12px 14px', marginBottom: 16, fontSize: 13, color: 'var(--sm-text-soft)' }}>
          <span style={{ flex: '1 1 260px' }}>
            Nenhuma fatura deste cartão foi importada ainda. As compras, as categorias e a fatura em aberto aparecem aqui quando você importa a <strong style={{ color: 'var(--sm-text)' }}>fatura do cartão</strong> (CSV, OFX ou PDF).
            {r.pagamentos.length > 0 ? ' Por enquanto, mostramos os pagamentos achados no extrato da conta.' : ''}
          </span>
          {onImportarFatura && <button type="button" onClick={onImportarFatura} style={{ background: 'var(--sm-red)', color: '#fff', border: 'none', borderRadius: 10, padding: '8px 14px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}>Importar fatura deste cartão</button>}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 24 }}>
        <div>
          <p style={subtitulo}>Lançamentos da fatura</p>
          {r.pendentes.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--sm-text-soft)' }}>Nenhum lançamento em aberto.</div>
            : r.pendentes.map(c => (
              <div key={c.id} style={linha}>
                <span>{c.descricao}<span style={{ color: 'var(--sm-text-soft)', fontSize: 12 }}> · {String(c.vencimento || '').split('-').reverse().slice(0, 2).join('/')}</span></span>
                <span style={{ whiteSpace: 'nowrap', color: c.tipo_transacao === 'receita' ? 'var(--sm-green)' : 'inherit' }}>{c.tipo_transacao === 'receita' ? '− ' : ''}{fmtMoney(c.valor)}</span>
              </div>
            ))}
        </div>
        <div>
          <p style={subtitulo}>Por categoria</p>
          {r.categorias.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--sm-text-soft)' }}>Sem gastos em aberto.</div>
            : r.categorias.map(([cat, v]) => (
              <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, margin: '6px 0' }}>
                <span style={{ width: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--sm-text)' }}>{cat}</span>
                <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--sm-border)' }}>
                  <div style={{ width: `${Math.max(4, Math.round((v / maiorCat) * 100))}%`, height: '100%', borderRadius: 3, background: banco.cor }} />
                </div>
                <span style={{ whiteSpace: 'nowrap', color: 'var(--sm-text)' }}>{fmtMoney(v)}</span>
              </div>
            ))}
          <p style={{ ...subtitulo, marginTop: 16 }}>Faturas anteriores</p>
          {r.anteriores.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--sm-text-soft)' }}>{r.temFaturaImportada ? 'Nenhuma fatura paga ainda.' : 'Aparece depois de importar faturas.'}</div>
            : r.anteriores.map(([mes, v]) => (
              <div key={mes} style={linha}><span>{nomeMes(mes)}</span><span>{fmtMoney(v)}</span></div>
            ))}
          <p style={{ ...subtitulo, marginTop: 16 }}>Pagamentos pela conta</p>
          {r.mesesPagos.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--sm-text-soft)' }}>Nenhum pagamento deste cartão achado nos extratos da conta.</div>
            : <div data-testid="pagamentos-conta">{r.mesesPagos.map(([mes, v]) => (
              <div key={mes} style={linha}><span>{nomeMes(mes)}</span><span>{fmtMoney(v)}</span></div>
            ))}</div>}
        </div>
      </div>
    </section>
  );
}
