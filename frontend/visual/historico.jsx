// Página só para os testes visuais: o histórico com lançamentos inventados que forçam
// os casos difíceis (descrição longa, valor alto, todas as naturezas e situações).
import React from 'react';
import ReactDOM from 'react-dom/client';
import '../src/theme.css';
import { HistoricoContas } from '../src/components/HistoricoContas';

const tema = new URLSearchParams(location.search).get('tema');
if (tema === 'escuro') document.documentElement.setAttribute('data-theme', 'dark');

const base = { status: 'paga', visibilidade: 'Individual', forma: 'Pix', banco: 'Itaú', responsavel: 'Arthur Marques', tipo_transacao: 'despesa', categoria_confirmada: true };
export const LANCAMENTOS = [
  { id: 'v1', descricao: 'Geladinho Madalena', categoria: '🥖 Padaria', valor: 10, vencimento: '2026-12-11', categoria_confirmada: false },
  { id: 'v2', descricao: 'COMPRA DÉBITO - VM SUPERMERCADO E DISTRIBUIDORA DE ALIMENTOS LTDA', categoria: '🛒 Supermercado', valor: 23, vencimento: '2026-12-06', forma: 'Cartão', categoria_confirmada: false },
  { id: 'v3', descricao: 'SAÍDA - APLICACAO COFRINHOS', categoria: '🐷 Guardado no Cofrinho', valor: 1326.44, vencimento: '2026-12-06', tipo_transacao: 'transferencia', forma: 'Débito automático' },
  { id: 'v4', descricao: 'PIX RECEBIDO - JOSELITO MATOS DE OLIVEIRA', categoria: '🔄 Transferência', valor: 1288, vencimento: '2026-12-06', tipo_transacao: 'receita', categoria_confirmada: false },
  { id: 'v5', descricao: 'Salario Mercado Livre', categoria: '💰 Salário', valor: 2196.51, vencimento: '2026-11-30', tipo_transacao: 'receita', forma: 'Transferência Bancária', visibilidade: 'Geral' },
  { id: 'v6', descricao: 'Conta de Luz', categoria: '🏠 Moradia / Contas de Casa', valor: 312.4, vencimento: '2026-12-01', status: 'pendente', forma: 'Boleto', visibilidade: 'Geral' },
  { id: 'v7', descricao: 'PAGAMENTO DE PIX QR CODE - ITAU UNIBANCO HOLDING S A', categoria: '🔄 Transferência', valor: 128791.91, vencimento: '2026-12-05', tipo_transacao: 'transferencia' },
  { id: 'v8', descricao: 'ENTRADA - RESGATE COFRINHOS', categoria: '🐷 Resgate do Cofrinho', valor: 1300, vencimento: '2026-12-05', tipo_transacao: 'transferencia', forma: 'Débito automático' },
  { id: 'v9', descricao: 'Internet Fibra', categoria: '🌐 Internet', valor: 120, vencimento: '2999-01-01', status: 'pendente', forma: null, banco: null, responsavel: null },
].map(l => ({ ...base, ...l }));

const nada = () => {};
ReactDOM.createRoot(document.getElementById('root')).render(
  <div style={{ background: 'var(--sm-bg)', minHeight: '100vh' }}>
    <div className="sm-content" style={{ maxWidth: 1180, margin: '0 auto', padding: '24px 24px' }}>
      <HistoricoContas contas={LANCAMENTOS} onAlterarVarios={async () => true} onSalvarRegra={nada} onExcluirRegra={nada} onToggle={nada} onEditar={nada} onExcluir={nada} />
    </div>
    <style>{'@media(max-width:880px){.sm-content{padding:16px!important;}}'}</style>
  </div>,
);
