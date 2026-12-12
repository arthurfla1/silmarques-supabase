export const fmtDate = (d) => {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString('pt-BR');
};
export const fmtMoney = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Datas no fuso LOCAL (toISOString() usa UTC e, depois das 21h no Brasil, já seria "amanhã").
export const localDateStr = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
export const todayStr = () => localDateStr();
export const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return localDateStr(d);
};
export const daysUntil = (dateStr) => {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  const t = new Date(todayStr() + 'T00:00:00');
  return Math.round((d - t) / 86400000);
};
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const CONTA_CATEGORIAS = ['💧 Água', '⚡ Energia', '🌐 Internet', '📱 Telefone', '🏢 Condomínio', '🔥 Gás', '📺 Streaming', '📚 Escola', '💳 Cartões', '🏦 Financiamentos','🏠 Aluguel', '🛡️ Seguro Residencial', '🧾 Impostos', '🍿 Cinema', '🍽️ Restaurantes', '🥖 Padaria', '🛍️ Compras em Shopping', '📦 Compras Online', '🛒 Supermercado', '💊 Farmácia', '🚗 Transporte/Combustível', '🐶 Pet', '✨ Outros'];
export const RECEITA_CATEGORIAS = ['💰 Salário', '🚀 Renda Extra / Freelance', '📈 Rendimentos / Investimentos', '🎁 Presente / Doação', '🤝 Empréstimo Recebido', '📦 Venda de Itens', '🔄 Transferência', '✨ Outras Receitas'];
export const ESTOQUE_CATEGORIAS = ['Alimentos','Bebidas','Produtos de Limpeza','Higiene Pessoal','Medicamentos','Ração Pet','Utilidades Domésticas','Outros'];
export const ESTOQUE_LOCAIS = ['Geladeira','Freezer','Despensa','Armário','Lavanderia','Banheiro','Garagem'];
export const LIMPEZA_AMBIENTES = ['Sala','Cozinha','Quartos','Banheiros','Área de Serviço','Quintal','Garagem'];
export const LIMPEZA_FREQ = ['Diária','Semanal','Quinzenal','Mensal','Eventual'];
export const LIMPEZA_PRIORIDADES = ['Baixa','Média','Alta','Urgente'];
export const VEICULO_CATEGORIAS = ['Manutenção Preventiva','Manutenção Corretiva','Troca de Óleo','Pneus','Freios','Suspensão','Elétrica','Funilaria','Pintura','Batida/Colisão','Revisão','Seguro','Documentação','Acessórios','Outros'];
export const DOC_CATEGORIAS = ['Escritura','IPTU','Contratos','Seguro Residencial','Notas Fiscais','Comprovantes','Manuais','Garantias','Certificados','Documentos dos Veículos','Documentos Pessoais','Outros'];
export const BEM_CATEGORIAS = ['Eletrodomésticos','Eletrônicos','Móveis','Ferramentas','Equipamentos de Cozinha','Ar-condicionado','Informática','Veículos','Outros'];
export const COMPRA_UNIDADES = ['Kg','g','Unidade','Caixa','Maço','L','ml','Pacote'];
export const MERCADO_CATEGORIAS = ['Hortifruti','Açougue','Frios','Padaria','Limpeza','Higiene Pessoal','Bebidas','Congelados','Mercearia','Pet','Utilidades Domésticas'];
export const PERMISSOES = ['Administrador','Morador','Colaborador'];
export const FEIRA_ITENS = {
  'Frutas': ['Banana','Maçã','Pera','Uva','Manga','Mamão','Melão','Melancia','Laranja','Limão','Abacaxi'],
  'Verduras': ['Alface','Couve','Rúcula','Agrião','Espinafre'],
  'Legumes': ['Batata','Cenoura','Tomate','Pepino','Chuchu','Beterraba','Abobrinha','Cebola','Alho'],
};
export const CAR_BRANDS = {
  'Toyota': ['Corolla','Hilux','Yaris','SW4','RAV4'],
  'Honda': ['Civic','CG 160','HR-V','Fit','City'],
  'Volkswagen': ['Gol','Polo','T-Cross','Saveiro','Virtus'],
  'Chevrolet': ['Onix','Tracker','S10','Spin','Cruze'],
  'Fiat': ['Argo','Strada','Toro','Mobi','Pulse','Cronos','Fastback'],
  'Hyundai': ['HB20','Creta','HB20S'],
  'BYD': ['Dolphin','Dolphin Mini','Song Plus','Song Pro','Seal','Yuan Plus','King','Tan','Shark'],
  'GWM': ['Haval H6','Ora 03','Ora 05','Haval H9','Poer P30'],
  'Caoa Chery': ['Tiggo 5X','Tiggo 7','Tiggo 8','Arrizo 6'],
  'Yamaha': ['Fazer 250','MT-03','XTZ 250'],
  'JEEP': ['Renegade','Compass','Commander'],
  'Renault': ['Kwid','Duster','Oroch'],
  'Kia': ['Sportage','Sonet'],
  'Land Rover': ['Defender','Discovery','Range Rover'],
  'BMW': ['ix5', 'iX2','iX1','i7','i4','X1','X2','X3','X5','X6','X7','M2','M3','M4','Série 1','Série 2','Série 3','Série 4','Série 5'],
  'Mercedes-Benz': ['C-Class','E-Class','S-Class','GLA','GLB','GLC','GLE','GLS'],
  'Audi': ['A4','A6','A8','Q3','Q5','Q7','Q8'],
  'Volvo': ['XC40','XC60','XC90'],
  'Mini': ['Mini Cooper','Mini Countryman'],
  'Outra': ['Outro modelo'],
};
// Cores aproximadas da marca de cada emissor (só a cor; nada de logo ou arte do cartão).
// "bandeira" é a padrão do banco; cada cartão pode escolher outra (coluna cartoes.bandeira).
// "linhas" vão do cartão mais simples ao mais caro do banco (pesquisado em dez/2026; os bancos mudam isso).
// Cada linha sugere a bandeira e, quando faz sentido, um acabamento ou uma cor própria.
// "Outro" precisa continuar por último: é o padrão quando o banco não está na lista.
export const CARTOES_BANCOS = [
  // Brasil
  { nome: 'Nubank', cor: '#8A05BE', bandeira: 'Mastercard', pais: 'Brasil',
    linhas: [
    { nome: 'Gold', bandeira: 'Mastercard Gold' },
    { nome: 'Platinum', bandeira: 'Mastercard Platinum' },
    { nome: 'Croma', bandeira: 'Mastercard' },
    { nome: 'Ultravioleta', bandeira: 'Mastercard Black', cor: '#2E0A45', acabamento: 'metal' },
  ] },
  { nome: 'Itaú', cor: '#EC7000', bandeira: 'Mastercard', pais: 'Brasil',
    linhas: [
    { nome: 'Click', bandeira: 'Mastercard' },
    { nome: 'Platinum', bandeira: 'Mastercard Platinum' },
    { nome: 'Uniclass Black', bandeira: 'Mastercard Black', cor: '#1B2A4A' },
    { nome: 'Uniclass Infinite', bandeira: 'Visa Infinite', cor: '#1B2A4A' },
    { nome: 'Personnalité Black', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'The One', bandeira: 'Mastercard Black', acabamento: 'metal' },
    { nome: 'World Legend', bandeira: 'Mastercard World Legend', acabamento: 'black' },
  ] },
  { nome: 'Bradesco', cor: '#CC092F', bandeira: 'Visa', pais: 'Brasil',
    linhas: [
    { nome: 'Neo', bandeira: 'Visa' },
    { nome: 'Amazon Prime', bandeira: 'Mastercard Platinum' },
    { nome: 'Visa Infinite', bandeira: 'Visa Infinite', acabamento: 'black' },
    { nome: 'Mastercard Black', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'Elo Nanquim', bandeira: 'Elo Nanquim', acabamento: 'black' },
    { nome: 'Elo Diners Club', bandeira: 'Elo Diners Club', acabamento: 'black' },
    { nome: 'Principal', bandeira: 'Visa Infinite', acabamento: 'black' },
    { nome: 'Aeternum', bandeira: 'Visa Infinite', cor: '#2B211A', acabamento: 'metal' },
  ] },
  { nome: 'Banco do Brasil', cor: '#FCE700', bandeira: 'Ourocard', textoDark: true, pais: 'Brasil',
    linhas: [
    { nome: 'Ourocard Elo Mais', bandeira: 'Elo Mais' },
    { nome: 'Ourocard Elo Grafite', bandeira: 'Elo Grafite', cor: '#3A3D42' },
    { nome: 'Ourocard Platinum', bandeira: 'Visa Platinum', acabamento: 'platinum' },
    { nome: 'Ourocard Elo Nanquim', bandeira: 'Elo Nanquim', acabamento: 'black' },
    { nome: 'Ourocard Black', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'Ourocard Infinite', bandeira: 'Visa Infinite', acabamento: 'black' },
    { nome: 'Ourocard Elo Diners Club', bandeira: 'Elo Diners Club', acabamento: 'black' },
    { nome: 'Altus', bandeira: 'Visa Infinite', acabamento: 'metal' },
  ] },
  { nome: 'Caixa', cor: '#005CA9', bandeira: 'Visa', pais: 'Brasil',
    linhas: [
    { nome: 'Caixa Sim', bandeira: 'Visa' },
    { nome: 'Elo Mais', bandeira: 'Elo Mais' },
    { nome: 'Gold', bandeira: 'Visa Gold', acabamento: 'gold' },
    { nome: 'Elo Grafite', bandeira: 'Elo Grafite', cor: '#3A3D42' },
    { nome: 'Platinum', bandeira: 'Visa Platinum', acabamento: 'platinum' },
    { nome: 'Elo Nanquim', bandeira: 'Elo Nanquim', acabamento: 'black' },
    { nome: 'Visa Infinite', bandeira: 'Visa Infinite', acabamento: 'black' },
    { nome: 'Elo Diners Club', bandeira: 'Elo Diners Club', acabamento: 'black' },
    { nome: 'Ícone', bandeira: 'Visa Infinite', acabamento: 'metal' },
  ] },
  { nome: 'Santander', cor: '#EC0000', bandeira: 'Mastercard', pais: 'Brasil',
    linhas: [
    { nome: 'Free', bandeira: 'Mastercard' },
    { nome: 'SX', bandeira: 'Visa' },
    { nome: 'Elite', bandeira: 'Visa Signature' },
    { nome: 'Unique', bandeira: 'Visa Infinite', cor: '#5C0A0A' },
    { nome: 'Unlimited', bandeira: 'Mastercard Black', acabamento: 'black' },
  ] },
  { nome: 'Inter', cor: '#FF7A00', bandeira: 'Mastercard', pais: 'Brasil',
    linhas: [
    { nome: 'Gold', bandeira: 'Mastercard Gold' },
    { nome: 'Platinum', bandeira: 'Mastercard Platinum', acabamento: 'platinum' },
    { nome: 'Prime', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'Black Win', bandeira: 'Mastercard Black', acabamento: 'metal' },
  ] },
  { nome: 'C6 Bank', cor: '#242424', bandeira: 'Mastercard', pais: 'Brasil',
    linhas: [
    { nome: 'C6', bandeira: 'Mastercard' },
    { nome: 'C6 Platinum', bandeira: 'Mastercard Platinum', acabamento: 'platinum' },
    { nome: 'C6 Black', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'C6 Carbon', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'C6 Graphene', bandeira: 'Mastercard World Legend', acabamento: 'metal' },
  ] },
  { nome: 'XP', cor: '#000000', bandeira: 'Visa Infinite', pais: 'Brasil',
    linhas: [
    { nome: 'One', bandeira: 'Visa Infinite' },
    { nome: 'Infinite', bandeira: 'Visa Infinite', acabamento: 'black' },
    { nome: 'Legacy', bandeira: 'Visa Infinite', acabamento: 'metal' },
    { nome: 'Privilege', bandeira: 'Visa Infinite', acabamento: 'black' },
  ] },
  { nome: 'BTG Pactual', cor: '#002B49', bandeira: 'Mastercard Black', pais: 'Brasil',
    linhas: [
    { nome: 'Gold', bandeira: 'Mastercard Gold', acabamento: 'gold' },
    { nome: 'Platinum', bandeira: 'Mastercard Platinum', acabamento: 'platinum' },
    { nome: 'Black', bandeira: 'Mastercard Black', acabamento: 'black' },
    { nome: 'Ultrablue', bandeira: 'Mastercard Black', cor: '#0B2A6B' },
    { nome: 'Ultrablue World Legend', bandeira: 'Mastercard World Legend', cor: '#0B2A6B', acabamento: 'metal' },
  ] },
  { nome: 'PicPay', cor: '#11C76F', bandeira: 'Mastercard', pais: 'Brasil' },
  { nome: 'Mercado Pago', cor: '#009EE3', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'PagBank', cor: '#00A868', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'Neon', cor: '#00C2E8', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'Next', cor: '#00E35B', bandeira: 'Visa', textoDark: true, pais: 'Brasil' },
  { nome: 'Banco Pan', cor: '#00AEEF', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'Banco Original', cor: '#00A651', bandeira: 'Mastercard', pais: 'Brasil' },
  { nome: 'Will Bank', cor: '#FFD500', bandeira: 'Mastercard', textoDark: true, pais: 'Brasil' },
  { nome: 'Porto Bank', cor: '#0046C0', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'Sicoob', cor: '#003641', bandeira: 'Mastercard', pais: 'Brasil' },
  { nome: 'Sicredi', cor: '#3FA110', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'Banrisul', cor: '#003B7A', bandeira: 'Visa', pais: 'Brasil' },
  { nome: 'Nomad', cor: '#FFC400', bandeira: 'Visa', textoDark: true, pais: 'Brasil' },
  // Exterior
  { nome: 'American Express', cor: '#2E77BC', bandeira: 'American Express', pais: 'Exterior',
    linhas: [
    { nome: 'Green', bandeira: 'American Express', cor: '#2F6B4F' },
    { nome: 'Gold Card', bandeira: 'American Express', acabamento: 'gold' },
    { nome: 'The Platinum Card', bandeira: 'American Express', acabamento: 'platinum' },
    { nome: 'Centurion', bandeira: 'American Express', acabamento: 'black' },
  ] },
  { nome: 'Chase', cor: '#117ACA', bandeira: 'Visa', pais: 'Exterior' },
  { nome: 'Citi', cor: '#003B70', bandeira: 'Mastercard', pais: 'Exterior' },
  { nome: 'Capital One', cor: '#004977', bandeira: 'Mastercard', pais: 'Exterior' },
  { nome: 'HSBC', cor: '#DB0011', bandeira: 'Mastercard', pais: 'Exterior' },
  { nome: 'Revolut', cor: '#0666EB', bandeira: 'Visa', pais: 'Exterior' },
  { nome: 'Wise', cor: '#9FE870', bandeira: 'Visa', textoDark: true, pais: 'Exterior' },
  { nome: 'Outro', cor: '#6B7280', bandeira: 'Outra', pais: 'Outro' },
];

// Bandeiras que o cartão pode escolher (o texto aparece escrito no cartão).
export const CARTOES_BANDEIRAS = ['Visa', 'Mastercard', 'Elo', 'American Express', 'Hipercard', 'Diners Club', 'Discover', 'JCB', 'UnionPay'];

// Acabamentos aceitos pela coluna cartoes.acabamento (CHECK da migration 016).
export const CARTOES_ACABAMENTOS = [
  { valor: 'padrao', nome: 'Padrão (cor do banco)' },
  { valor: 'gold', nome: 'Gold' },
  { valor: 'platinum', nome: 'Platinum' },
  { valor: 'black', nome: 'Black' },
  { valor: 'metal', nome: 'Metal' },
];

export const VISIBILIDADE_OPCOES = ['Geral', 'Individual'];

export function downloadCSV(data, filename) {
  if (!data.length) return;
  const headers = Object.keys(data[0]);
  const rows = data.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

// ── Fatura do cartão ────────────────────────────────────────
// Quanto um lançamento pesa na fatura em aberto do cartão: compra soma, estorno/crédito
// desconta, transferência (pagamento da fatura) e o que já foi pago não entram.
export function valorNaFatura(c) {
  if (!c || !c.cartao_id || c.status === 'paga') return 0;
  if (c.tipo_transacao === 'transferencia') return 0;
  return c.tipo_transacao === 'receita' ? -Number(c.valor || 0) : Number(c.valor || 0);
}
export const faturaDoCartao = (cartaoId, contas) =>
  Math.max(0, Math.round(contas.filter(c => c.cartao_id === cartaoId).reduce((s, c) => s + valorNaFatura(c), 0) * 100) / 100);

// Cofrinho / caixinha / reserva: dinheiro que sai da conta para guardar e volta no resgate.
// São transferências (não são gasto nem renda); a categoria guarda a direção.
export const CATEGORIA_COFRINHO_GUARDADO = '🐷 Guardado no Cofrinho';
export const CATEGORIA_COFRINHO_RESGATE = '🐷 Resgate do Cofrinho';

/** Guardado, resgatado e o líquido (guardado − resgatado) dos lançamentos informados. */
export function resumoCofrinho(contas) {
  let guardado = 0, resgatado = 0, qtd = 0;
  for (const c of contas) {
    if (c.status === 'pendente') continue; // programado ainda não conta
    if (c.categoria === CATEGORIA_COFRINHO_GUARDADO) { guardado += Number(c.valor || 0); qtd++; }
    else if (c.categoria === CATEGORIA_COFRINHO_RESGATE) { resgatado += Number(c.valor || 0); qtd++; }
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return { guardado: r2(guardado), resgatado: r2(resgatado), liquido: r2(guardado - resgatado), qtd };
}

// Transferência = dinheiro que só muda de lugar (não é gasto nem renda).
export const TRANSFERENCIA_CATEGORIAS = ['🔄 Transferência', CATEGORIA_COFRINHO_GUARDADO, CATEGORIA_COFRINHO_RESGATE];

/**
 * Natureza financeira do lançamento:
 *  - 'despesa'      → eu pago (conta, compra)
 *  - 'receita'      → eu recebo (salário, rendimento, estorno)
 *  - 'reserva'      → guardar ou resgatar do cofrinho/caixinha
 *  - 'movimentacao' → entre minhas contas, pagamento da fatura do cartão
 * Reserva e movimentação não entram em receitas, despesas nem no saldo.
 */
export function naturezaDe(c) {
  if (c?.categoria === CATEGORIA_COFRINHO_GUARDADO || c?.categoria === CATEGORIA_COFRINHO_RESGATE) return 'reserva';
  if (c?.tipo_transacao === 'transferencia') return 'movimentacao';
  if (c?.tipo_transacao === 'receita') return 'receita';
  return 'despesa';
}

/**
 * Situação para mostrar na tela, com a palavra certa para cada natureza.
 * O banco continua guardando só status 'paga' (já aconteceu) ou 'pendente' (ainda vai acontecer).
 * chave: 'feito' | 'aberto' | 'proximo' | 'atrasado'
 */
export function situacaoDe(c, dias = daysUntil(c?.vencimento)) {
  const natureza = naturezaDe(c);
  const feito = c?.status === 'paga';
  const atrasado = !feito && dias !== null && dias < 0;
  const proximo = !feito && !atrasado && dias !== null && dias <= 3;
  const chave = feito ? 'feito' : atrasado ? 'atrasado' : proximo ? 'proximo' : 'aberto';
  const ROTULOS = {
    despesa:      { feito: ['Paga', 'green'],       aberto: ['A pagar', 'neutral'],    proximo: ['Vence em breve', 'amber'], atrasado: ['Vencida', 'red'] },
    receita:      { feito: ['Recebida', 'green'],   aberto: ['A receber', 'blue'],     proximo: ['A receber', 'blue'],      atrasado: ['Atrasada', 'amber'] },
    movimentacao: { feito: ['Realizada', 'neutral'], aberto: ['Agendada', 'neutral'],  proximo: ['Agendada', 'neutral'],    atrasado: ['Agendada', 'neutral'] },
    reserva: c?.categoria === CATEGORIA_COFRINHO_RESGATE
      ?           { feito: ['Resgatado', 'blue'],   aberto: ['Resgate programado', 'neutral'], proximo: ['Resgate programado', 'neutral'], atrasado: ['Resgate programado', 'neutral'] }
      :           { feito: ['Guardado', 'blue'],    aberto: ['Programado', 'neutral'], proximo: ['Programado', 'neutral'],   atrasado: ['Programado', 'neutral'] },
  };
  const [rotulo, tom] = ROTULOS[natureza][chave];
  // Só conta vencida é problema; receita atrasada é aviso; transferência agendada não "vence".
  const alerta = natureza === 'despesa' ? chave === 'atrasado' : natureza === 'receita' ? chave === 'atrasado' : false;
  return { natureza, chave, rotulo, tom, feito, alerta };
}

/** Texto do botão de marcar, conforme a natureza. */
export function acaoDeMarcar(c) {
  const n = naturezaDe(c), feito = c?.status === 'paga';
  if (n === 'receita') return feito ? 'Desmarcar recebimento' : 'Marcar como recebida';
  if (n === 'despesa') return feito ? 'Desmarcar pagamento' : 'Marcar como paga';
  if (n === 'reserva') return feito ? 'Marcar como programado' : (c.categoria === CATEGORIA_COFRINHO_RESGATE ? 'Marcar como resgatado' : 'Marcar como guardado');
  return feito ? 'Marcar como agendada' : 'Marcar como realizada';
}

/** Totais do período separados por natureza (reserva e movimentação não entram no saldo). */
export function totaisPorNatureza(contas) {
  const t = { recebido: 0, aReceber: 0, pago: 0, aPagar: 0, vencido: 0, guardado: 0, resgatado: 0, movimentado: 0 };
  for (const c of contas) {
    const v = Number(c.valor || 0);
    const s = situacaoDe(c);
    if (s.natureza === 'receita') s.feito ? (t.recebido += v) : (t.aReceber += v);
    else if (s.natureza === 'despesa') { s.feito ? (t.pago += v) : (t.aPagar += v); if (s.chave === 'atrasado') t.vencido += v; }
    // Cofrinho e transferência: só o que já aconteceu (programado ainda não mexeu no dinheiro).
    else if (!s.feito) continue;
    else if (s.natureza === 'reserva') c.categoria === CATEGORIA_COFRINHO_RESGATE ? (t.resgatado += v) : (t.guardado += v);
    else t.movimentado += v;
  }
  for (const k in t) t[k] = Math.round(t[k] * 100) / 100;
  t.receitas = Math.round((t.recebido + t.aReceber) * 100) / 100;
  t.despesas = Math.round((t.pago + t.aPagar) * 100) / 100;
  t.saldo = Math.round((t.receitas - t.despesas) * 100) / 100;
  return t;
}
