/**
 * Família de exemplo usada nos testes. As datas são relativas a "hoje"
 * para os testes não ficarem velhos com o tempo.
 */
export const HH = 'hh-1';
export const USER_ID = 'user-1';

export const dia = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export function buildFixtures({ permissao = 'Administrador', status = 'aprovado', modulos = null, logged = true } = {}) {
  return {
    user: logged ? { id: USER_ID, email: 'arthur@teste.com' } : null,
    tables: {
      households: [{ id: HH, nome: 'Casa Teste' }],
      profiles: [
        { id: USER_ID, household_id: HH, nome: 'Arthur Teste', email: 'arthur@teste.com', permissao, status, modulos, households: { nome: 'Casa Teste' } },
        { id: 'user-2', household_id: HH, nome: 'Nalanda Teste', permissao: 'Morador', status: 'aprovado', modulos: null },
        { id: 'user-3', household_id: HH, nome: 'Visitante Pendente', permissao: 'Morador', status: 'pendente', modulos: null },
      ],
      cartoes: [
        { id: 'cartao-1', household_id: HH, nome: 'Nubank Roxinho', banco: 'Nubank', limite: 5000, dia_vencimento: 10, dia_fechamento: 3, visibilidade: 'Geral', user_id: USER_ID },
      ],
      contas: [
        { id: 'conta-1', household_id: HH, descricao: 'Conta de Luz', categoria: '⚡ Energia', valor: 250.5, vencimento: dia(-2), status: 'pendente', responsavel: 'Arthur Teste', forma: 'Pix', visibilidade: 'Geral', tipo_transacao: 'despesa', natureza_custo: 'fixo', user_id: USER_ID },
        { id: 'conta-2', household_id: HH, descricao: 'Internet Fibra', categoria: '🌐 Internet', valor: 120, vencimento: dia(3), status: 'pendente', responsavel: 'Arthur Teste', forma: 'Boleto', visibilidade: 'Geral', tipo_transacao: 'despesa', natureza_custo: 'fixo', user_id: USER_ID },
        { id: 'conta-3', household_id: HH, descricao: 'Supermercado do Mês', categoria: '🛒 Supermercado', valor: 800, vencimento: dia(-5), status: 'paga', responsavel: 'Nalanda Teste', forma: 'Cartão', cartao_id: 'cartao-1', visibilidade: 'Geral', tipo_transacao: 'despesa', natureza_custo: 'variavel', user_id: USER_ID },
        { id: 'conta-4', household_id: HH, descricao: 'Salário Arthur', categoria: '💰 Salário', valor: 3000, vencimento: dia(0), status: 'paga', responsavel: 'Arthur Teste', forma: 'Pix', visibilidade: 'Geral', tipo_transacao: 'receita', natureza_custo: null, user_id: USER_ID },
      ],
      investimentos: [
        { id: 'inv-1', household_id: HH, nome: 'Tesouro Selic', tipo: 'CDB / Renda Fixa', moeda: 'BRL', corretora: 'NuInvest', valor_investido: 1000, valor_atual: 1100, is_caixinha: false, visibilidade: 'Geral', user_id: USER_ID },
        { id: 'inv-2', household_id: HH, nome: 'Reserva Viagem', tipo: 'Outros', moeda: 'BRL', valor_investido: 500, valor_atual: 500, is_caixinha: true, meta_alvo: 2000, data_limite: dia(120), cor: '#1565C0', visibilidade: 'Geral', user_id: USER_ID },
      ],
      estoque: [
        { id: 'est-1', household_id: HH, nome: 'Arroz', marca: 'Tio João', categoria: 'Alimentos', quantidade: 1, unidade: 'Kg', minimo: 2, local: 'Despensa', validade: dia(60), valor: 6 },
        { id: 'est-2', household_id: HH, nome: 'Leite', marca: 'Itambé', categoria: 'Bebidas', quantidade: 6, unidade: 'L', minimo: 2, local: 'Geladeira', validade: dia(2), valor: 5 },
        { id: 'est-3', household_id: HH, nome: 'Iogurte', categoria: 'Alimentos', quantidade: 3, unidade: 'Unidade', minimo: 1, local: 'Geladeira', validade: dia(-1), valor: 3 },
      ],
      lista_compras: [
        { id: 'lc-1', household_id: HH, produto: 'Banana', categoria: 'Frutas', quantidade: 1, unidade: 'Kg', tipo: 'feira', comprado: false, arquivado: false, observacoes: '' },
        { id: 'lc-2', household_id: HH, produto: 'Detergente', categoria: 'Limpeza', quantidade: 2, unidade: 'Unidade', tipo: 'mercado', comprado: true, arquivado: false, observacoes: '' },
      ],
      limpeza: [
        { id: 'lim-1', household_id: HH, nome: 'Limpar banheiro', ambiente: 'Banheiros', tempo_estimado: 30, frequencia: 'Semanal', prioridade: 'Alta', responsavel: 'Arthur Teste', status: 'pendente' },
        { id: 'lim-2', household_id: HH, nome: 'Varrer sala', ambiente: 'Sala', tempo_estimado: 15, frequencia: 'Diária', prioridade: 'Baixa', responsavel: 'Nalanda Teste', status: 'concluida', tempo_gasto: 12, data_conclusao: dia(0) },
      ],
      veiculos: [
        {
          id: 'vei-1', household_id: HH, marca: 'Fiat', modelo: 'Argo', ano: 2021, placa: 'ABC1D23', cor: 'Prata', km: 45000,
          proxima_troca_km: 45500, seguro_vencimento: dia(20), licenciamento_vencimento: dia(200), seguradora: 'Porto',
          manutencoes: [
            { id: 'man-1', veiculo_id: 'vei-1', data: dia(-30), categoria: 'Troca de Óleo', titulo: 'Troca de óleo 5W30', descricao: 'Óleo e filtro', local: 'Oficina Centro', valor: 280, km: 40000, status: 'realizada', anexos: [] },
            { id: 'man-2', veiculo_id: 'vei-1', data: dia(10), categoria: 'Revisão', titulo: 'Revisão 50 mil', local: 'Concessionária', valor: 900, km: 50000, status: 'agendada', anexos: [] },
          ],
        },
      ],
      manutencoes: [],
      documentos: [
        { id: 'doc-1', household_id: HH, nome: 'IPTU 2026', categoria: 'IPTU', descricao: 'Carnê anual', vencimento: dia(15), responsavel: 'Arthur Teste', tags: ['casa'] },
      ],
      patrimonio: [
        { id: 'pat-1', household_id: HH, nome: 'Geladeira Frost Free', marca: 'Brastemp', categoria: 'Eletrodomésticos', valor: 4000, data_compra: dia(-300), garantia_fim: dia(25), loja: 'Magalu' },
      ],
      importacoes: [],
      regras_classificacao: [
        { id: 'regra-1', household_id: HH, palavra_chave: 'uber', categoria: '🚗 Transporte/Combustível' },
      ],
    },
  };
}
