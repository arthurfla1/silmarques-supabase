// Extrato da conta Nubank "fictício", no mesmo layout do PDF real (posições x/y das colunas),
// para testar a leitura sem usar extrato de verdade. Nomes, CPFs e valores são inventados.
const W = 595.275;
const it = (y, x, s) => ({ x, y, s });
const cabecalho = (dy = 0) => [
  it(67 + dy, 387, 'Fulano de Tal Teste'),
  it(80 + dy, 361, 'CPF'), it(80 + dy, 385, '•••.111.222-••'), it(80 + dy, 442, 'Agência'), it(80 + dy, 484, '0001'), it(80 + dy, 509, 'Conta'),
  it(92 + dy, 491, '99999999-9'),
  it(142 + dy, 469, 'VALORES EM R$'),
  it(143 + dy, 57, '01 DE MARÇO DE 2026'), it(143 + dy, 176, 'a'), it(143 + dy, 183, '31 DE MARÇO DE 2026'),
];
const rodape = (pag, total) => [
  it(716, 57, 'Tem alguma dúvida? Mande uma mensagem para nosso time de atendimento pelo chat do app ou ligue 4020 0185 (capitais e regiões'),
  it(726, 57, 'metropolitanas) ou 0800 591 2117 (demais localidades). Atendimento 24h.'),
  it(780, 72, 'Extrato gerado dia 11 de dezembro de 2026 às 23:25'), it(780, 520, `${pag} de ${total}`),
];

export function paginasNubankExemplo({ saidasResumo = '-1.120,40' } = {}) {
  const pag1 = [
    ...cabecalho(),
    it(172, 339, 'Saldo inicial'), it(172, 504, '1.000,00'),
    it(192, 339, 'Rendimento líquido'), it(192, 510, '+0,00'),
    it(197, 57, 'Saldo final do período'),
    it(212, 339, 'Total de entradas'), it(212, 501, '+2.550,00'),
    it(218, 57, 'R$ 2.429,60'),
    it(231, 339, 'Total de saídas'), it(231, 506, saidasResumo),
    it(252, 339, 'Saldo final do período'), it(252, 512, '2.429,60'),
    it(281, 57, 'Movimentações'),
    // 02 MAR: entrada com CPF mascarado e banco na linha de baixo
    it(303, 58, '02 MAR 2026'), it(303, 120, 'Total de entradas'), it(303, 503, '+ 2.500,00'),
    it(324, 120, 'Transferência recebida pelo Pix'), it(324, 262, 'EMPRESA EXEMPLO LTDA - 12.345.678/0001-'), it(324, 505, '2.500,00'),
    it(344, 262, '90 - BANCO EXEMPLO S.A. (0999) Agência: 1 Conta:'),
    it(364, 262, '1234567-8'),
    it(398, 120, 'Total de saídas'), it(398, 504, '- 1.000,00'),
    it(419, 120, 'Pagamento de fatura'), it(419, 505, '1.000,00'),
    // 03 MAR: compra no débito e Pix com CPF sem máscara no fim do nome
    it(504, 58, '03 MAR 2026'), it(504, 120, 'Total de saídas'), it(504, 510, '- 70,40'),
    it(525, 120, 'Compra no débito'), it(525, 261, 'Padaria Exemplo'), it(525, 516, '20,40'),
    it(546, 120, 'Transferência enviada pelo Pix'), it(546, 262, 'CICLANO DE TESTE 12345678901'), it(546, 513, '50,00'),
    // 05 MAR: o dia começa aqui e continua na próxima página
    it(678, 58, '05 MAR 2026'), it(678, 120, 'Total de saídas'), it(678, 509, '- 50,00'),
    ...rodape(1, 2),
  ];
  const pag2 = [
    ...cabecalho(-6),
    it(168, 120, 'Aplicação RDB'), it(168, 515, '30,00'),
    it(189, 120, 'Compra no débito'), it(189, 261, 'Mercado Exemplo'), it(189, 515, '20,00'),
    // 10 MAR: estorno com o tipo quebrado em duas linhas
    it(234, 58, '10 MAR 2026'), it(234, 120, 'Total de entradas'), it(234, 506, '+ 50,00'),
    it(255, 120, 'Estorno - Transferência enviada pelo'), it(255, 262, 'CICLANO DE TESTE - •••.222.333-•• -'), it(255, 512, '50,00'),
    it(275, 120, 'Pix'), it(275, 262, 'BANCO EXEMPLO (0999) Agência: 1 Conta: 7654321-0'),
    ...rodape(2, 2),
  ];
  return [{ largura: W, itens: pag1 }, { largura: W, itens: pag2 }];
}
