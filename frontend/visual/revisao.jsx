// Página só para os testes visuais da conferência do extrato e do aviso de "pronto".
// ?tela=conferencia (padrão) ou ?tela=aviso · ?tema=escuro
import React from 'react';
import ReactDOM from 'react-dom/client';
import '../src/theme.css';
import { ImportacaoProvider } from '../src/context/ImportacaoContext';
import { ImportacaoGlobal } from '../src/components/RevisaoExtrato';

const q = new URLSearchParams(location.search);
if (q.get('tema') === 'escuro') document.documentElement.setAttribute('data-theme', 'dark');

const T = (i, o) => ({ hash_dedup: `h${i}`, selected: true, categoria_confirmada: true, forma: 'Pix', natureza_custo: 'variavel', ...o });
const transacoes = [
  T(1, { descricao: 'Salario Mercado Livre', valor: 2196.51, vencimento: '2026-11-30', tipo_transacao: 'receita', categoria: '💰 Salário', forma: 'Transferência Bancária' }),
  T(2, { descricao: 'COMPRA DÉBITO - VM SUPERMERCADO E DISTRIBUIDORA DE ALIMENTOS LTDA', valor: 23, vencimento: '2026-12-06', tipo_transacao: 'despesa', categoria: '🛒 Supermercado', forma: 'Cartão', categoria_confirmada: false }),
  T(3, { descricao: 'SAÍDA - APLICACAO COFRINHOS', valor: 1326.44, vencimento: '2026-12-06', tipo_transacao: 'transferencia', categoria: '🐷 Guardado no Cofrinho', forma: 'Débito automático' }),
  T(4, { descricao: 'PAGAMENTO DE PIX QR CODE - ITAU UNIBANCO HOLDING S A', valor: 128791.91, vencimento: '2026-12-05', tipo_transacao: 'transferencia', categoria: '🔄 Transferência' }),
  T(5, { descricao: 'Geladinho Madalena', valor: 10, vencimento: '2026-12-11', tipo_transacao: 'despesa', categoria: '🥖 Padaria', categoria_confirmada: false }),
  T(6, { descricao: 'Mercado já importado', valor: 80, vencimento: '2026-12-01', tipo_transacao: 'despesa', categoria: '🛒 Supermercado', duplicada: true, selected: false, justificativa: '⚠️ Já existe no sistema ou em outro arquivo' }),
  T(7, { descricao: 'Conta de Luz', valor: 312.4, vencimento: '2026-12-01', tipo_transacao: 'despesa', categoria: '🏠 Moradia / Contas de Casa', forma: 'Boleto', natureza_custo: 'fixo' }),
  T(8, { descricao: 'RENDIMENTOS - REND PAGO APLIC AUT MAIS', valor: 0.03, vencimento: '2026-11-30', tipo_transacao: 'receita', categoria: '📈 Rendimentos / Investimentos' }),
];
const jobInicial = {
  id: 1, status: 'pronta', nomes: ['Itau_extrato_.pdf'], cartoes: [], aberta: q.get('tela') !== 'aviso', avisoVisto: false,
  progresso: {},
  preview: {
    transacoes, duplicados: 1, avisos: ['A IA que sugere as categorias atingiu o limite gratuito do Gemini (pedidos por dia). O extrato foi lido normalmente: os lançamentos que ela não classificou ficaram como "Outros".'],
    arquivos: [{ nome: 'Itau_extrato_.pdf', ok: true, total: 8 }],
    formato: { banco: 'Itaú (PDF)', tipo: 'pdf', ehCartao: false, conferencia: { porSaldos: true, ok: true, saldoInicial: 499.99, saldoFinal: 13.99 } },
  },
};

ReactDOM.createRoot(document.getElementById('root')).render(
  <ImportacaoProvider jobInicial={jobInicial}>
    <div style={{ background: 'var(--sm-bg)', minHeight: '100vh', padding: 24, color: 'var(--sm-text)' }}>Página de fundo do app</div>
    <ImportacaoGlobal />
  </ImportacaoProvider>,
);
