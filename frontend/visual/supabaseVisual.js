// Supabase falso para o app rodar no navegador nos testes visuais (mesmo mock dos testes),
// com dados extras que forçam os casos difíceis: nomes longos, valores altos, cofrinho, cartões.
import { createSupabaseMock } from '../src/test/supabaseMock';
import { buildFixtures, HH, USER_ID, dia } from '../src/test/fixtures';

const base = buildFixtures({ logged: !new URLSearchParams(location.search).has('deslogado') });
const t = base.tables;
const c = (i, o) => ({ id: `vis-${i}`, household_id: HH, status: 'paga', visibilidade: 'Geral', responsavel: 'Arthur Teste', forma: 'Pix', tipo_transacao: 'despesa', natureza_custo: 'variavel', user_id: USER_ID, banco: 'Itaú', ...o });
t.contas.push(
  c(1, { descricao: 'COMPRA DÉBITO - VM SUPERMERCADO E DISTRIBUIDORA DE ALIMENTOS LTDA', categoria: '🛒 Supermercado', valor: 23, vencimento: dia(-1), categoria_confirmada: false }),
  c(2, { descricao: 'SAÍDA - APLICACAO COFRINHOS', categoria: '🐷 Guardado no Cofrinho', valor: 1326.44, vencimento: dia(-3), tipo_transacao: 'transferencia', natureza_custo: null, forma: 'Débito automático' }),
  c(3, { descricao: 'ENTRADA - RESGATE COFRINHOS', categoria: '🐷 Resgate do Cofrinho', valor: 300, vencimento: dia(-2), tipo_transacao: 'transferencia', natureza_custo: null, forma: 'Débito automático' }),
  c(4, { descricao: 'PAGAMENTO DE PIX QR CODE - ITAU UNIBANCO HOLDING S A', categoria: '🔄 Transferência', valor: 128791.91, vencimento: dia(-4), tipo_transacao: 'transferencia', natureza_custo: null }),
  c(5, { descricao: 'RENDIMENTOS - REND PAGO APLIC AUT MAIS', categoria: '📈 Rendimentos / Investimentos', valor: 0.03, vencimento: dia(-1), tipo_transacao: 'receita', natureza_custo: null }),
  c(6, { descricao: 'Freelance de fotografia — ensaio corporativo', categoria: '🚀 Renda Extra / Freelance', valor: 1850, vencimento: dia(6), status: 'pendente', tipo_transacao: 'receita', natureza_custo: null }),
);
t.cartoes.push(
  { id: 'cartao-2', household_id: HH, nome: 'Itaú Click Platinum', banco: 'Itaú', limite: 12500, dia_vencimento: 10, dia_fechamento: 3, visibilidade: 'Geral', user_id: USER_ID, final_numero: '1157', bandeira: 'Mastercard' },
  { id: 'cartao-3', household_id: HH, nome: 'C6 Carbon', banco: 'C6 Bank', limite: 30000, dia_vencimento: 15, dia_fechamento: 8, visibilidade: 'Geral', user_id: USER_ID },
);
t.investimentos.push({ id: 'inv-3', household_id: HH, nome: 'Cofrinho Itaú', tipo: 'Outros', moeda: 'BRL', corretora: 'Itaú', valor_investido: 10742.08, valor_atual: 11478.76, is_caixinha: true, banco_extrato: 'Itaú', visibilidade: 'Geral', user_id: USER_ID });

const mock = createSupabaseMock(base);
globalThis.__sb = mock;

export const supabase = mock.client;
export const uploadFile = async (folder, file) => ({ path: `${folder}/${file.name}`, url: `https://teste.supabase.co/${folder}/${file.name}` });
export const getClienteCadastro = () => ({ auth: { signUp: (args) => mock.client.auth.signUpSemSessao(args) } });
export const deleteFile = async () => {};
