import { describe, it, expect } from 'vitest';
import { lerExtrato, lerTextoDoArquivo, parseValor, parseData, detectarSeparador, tipoDoLancamento, formaDoLancamento, categoriaDoBanco, movimentoCofrinho } from './extratos';

// Arquivos de exemplo no layout que cada banco exporta (dados inventados).
// Se um banco mudar o layout, cole aqui um exemplo novo (com dados trocados) e ajuste.
const EX = {
  nubankCartao: `date,title,amount
2026-11-01,Uber *Trip,23.45
2026-11-02,Padaria Pão Quente,15
2026-11-03,Pagamento recebido,-500
2026-11-04,Estorno Loja X,-40
`,
  nubankConta: `Data,Valor,Identificador,Descrição
01/11/2026,3000.00,abc,Transferência recebida - Salário
02/11/2026,-120.50,def,Pagamento de boleto efetuado - Internet
`,
  interConta: `Extrato Conta Corrente
Conta ;12345678
Período ;01/11/2026 a 30/11/2026
Saldo ;1.234,56

Data Lançamento;Histórico;Descrição;Valor;Saldo
05/11/2026;Pix recebido;"Cp :12345678-FULANO DE TAL";1.500,00;2.734,56
06/11/2026;Pix enviado ;"Cp :87654321-MERCADO BOM PRECO";-245,90;2.488,66
07/11/2026;Pagamento efetuado;"Pagamento fatura cartao Inter";-1.000,00;1.488,66
08/11/2026;Compra no debito;"No estabelecimento PADARIA SAO JOSE";-18,50;1.470,16
`,
  interCartao: `"Data","Lançamento","Categoria","Tipo","Valor"
"01/11/2026","IFOOD *RESTAURANTE","RESTAURANTES","Compra à vista","R$ 54,90"
"03/11/2026","MAGAZINE LUIZA","COMPRAS","Parcela 2 de 10","R$ 199,90"
"10/11/2026","PAGAMENTO ON LINE","OUTROS","Pagamento","-R$ 1.000,00"
`,
  itau: `data;lançamento;ag./origem;valor (R$);saldos (R$)
30/10/2026;SALDO ANTERIOR;;;1.000,00
03/11/2026;PIX TRANSF JOAO S03/11;;-150,00;
04/11/2026;REND PAGO APLIC AUT MAIS;;2,35;
05/11/2026;SISPAG SALARIO;;3.200,00;
05/11/2026;SALDO TOTAL DISPONÍVEL DIA;;;4.052,35
`,
  itauSemCabecalho: `03/11/2026;PIX TRANSF JOAO S03/11;-150,00
05/11/2026;SISPAG SALARIO;3.200,00
`,
  bb: `"Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento"
"31/10/2026","Saldo Anterior","","","1.000,00","Entrada"
"03/11/2026","Pix - Enviado","03/11 14:22 Maria Souza","123","-80,00","Saída"
"04/11/2026","Pagamento de Boleto","ENERGISA SE","456","-210,45","Saída"
"05/11/2026","Pix - Recebido","05/11 09:10 Joao","789","500,00","Entrada"
"05/11/2026","S A L D O","","","1.209,55","Entrada"
`,
  bradesco: `Extrato de: Agência: 1234 | Conta: 56789-0
Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)
31/10/2026;SALDO ANTERIOR;;;;2.000,00
03/11/2026;TRANSFERENCIA PIX;1234567;;-300,00;1.700,00
;DES: MARIA DA SILVA 03/11;;;;
04/11/2026;PAGTO ELETRON COBRANCA;7654321;;-99,90;1.600,10
;CONDOMINIO EDIFICIO SOL;;;;
05/11/2026;PIX RECEBIDO;111;1.000,00;;2.600,10
Total;;;1.000,00;-399,90;2.600,10
`,
  santander: `Conta Corrente: 01234567-8
Data;Descrição;Docto;Situação;Crédito (R$);Débito (R$);Saldo (R$)
03/11/2026;PIX ENVIADO FULANO;000001;;;-50,00;950,00
04/11/2026;PAGAMENTO CARTAO DE CREDITO;000002;;;-800,00;150,00
05/11/2026;TED RECEBIDA EMPRESA X;000003;;2.500,00;;2.650,00
`,
  caixa: `"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"
"0000123";"20261103";"000001";"PAG BOLETO";"150.00";"D"
"0000123";"20261104";"000002";"CRED PIX";"300.00";"C"
"0000123";"20261105";"000000";"SALDO DIA";"450.00";"C"
`,
  c6Conta: `EXTRATO DE CONTA CORRENTE C6 BANK
Agência: 1 / Conta: 1234567-8
Período: 01/11/2026 a 30/11/2026

Data Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)
03/11/2026,03/11/2026,Pix enviado para MARIA,PIX,0,"45,00","955,00"
04/11/2026,04/11/2026,Pix recebido de JOAO,PIX,"200,00",0,"1.155,00"
`,
  c6Fatura: `Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)
01/11/2026;ARTHUR S MARQUES;5510;Supermercados;ATACADAO SA;Única;0;0;312.40
02/11/2026;ARTHUR S MARQUES;5510;Departamento;AMAZON MARKETPLACE;2/5;0;0;89.90
05/11/2026;ARTHUR S MARQUES;5510;Serviços;NETFLIX.COM;Única;15.99;5.70;91.14
10/11/2026;ARTHUR S MARQUES;5510;-;Inclusao de Pagamento;Única;0;0;-1500.00
`,
  mercadoPago: `INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
100,00;500,00;-120,00;480,00

RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
03-11-2026;Transferência Pix recebida JOAO;123;500,00;600,00
04-11-2026;Pagamento Mercado Livre;124;-120,00;480,00
`,
  xpCartao: `Data;Estabelecimento;Portador;Valor;Parcela
01/11/2026;POSTO SHELL;ARTHUR;R$ 250,00;-
03/11/2026;LOJA RENNER;ARTHUR;R$ 150,00;1 de 3
08/11/2026;Pagamentos Validos Normais;ARTHUR;-R$ 2.000,00;-
`,
  ofxConta: `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<SIGNONMSGSRSV1><SONRS><FI><ORG>Banco Inter</ORG></FI></SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261103120000[-3:BRT]
<TRNAMT>-45.90
<FITID>1
<MEMO>PIX ENVIADO PADARIA
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261105
<TRNAMT>3200.00
<FITID>2
<NAME>EMPRESA LTDA
<MEMO>SALARIO
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
`,
  ofxCartao: `<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102<TRNAMT>-120,00<FITID>a<MEMO>LOJA AMERICANAS</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>500,00<FITID>b<MEMO>PAGAMENTO RECEBIDO</STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>
`,
};

const resumo = (r) => r.lancamentos.map(l => [l.data, l.descricao, l.valor, l.direcao]);
const tipos = (r) => r.lancamentos.map(l => tipoDoLancamento(l, r.ehCartao));
const formas = (r) => r.lancamentos.map(l => formaDoLancamento(l, r.ehCartao));

describe('extratos por banco', () => {
  it('Nubank — fatura do cartão: gasto positivo, pagamento e estorno negativos', () => {
    const r = lerExtrato(EX.nubankCartao);
    expect(r.banco.id).toBe('nubank');
    expect(r.ehCartao).toBe(true);
    expect(resumo(r)).toEqual([
      ['2026-11-01', 'Uber *Trip', 23.45, 'saida'],
      ['2026-11-02', 'Padaria Pão Quente', 15, 'saida'],
      ['2026-11-03', 'Pagamento recebido', 500, 'entrada'],
      ['2026-11-04', 'Estorno Loja X', 40, 'entrada'],
    ]);
    expect(tipos(r)).toEqual(['despesa', 'despesa', 'transferencia', 'receita']);
    expect(formas(r).every(f => f === 'Cartão')).toBe(true);
  });

  it('Nubank — conta: positivo entra, negativo sai', () => {
    const r = lerExtrato(EX.nubankConta);
    expect(r.ehCartao).toBe(false);
    expect(resumo(r)).toEqual([
      ['2026-11-01', 'Transferência recebida - Salário', 3000, 'entrada'],
      ['2026-11-02', 'Pagamento de boleto efetuado - Internet', 120.5, 'saida'],
    ]);
    expect(formas(r)).toEqual(['Transferência Bancária', 'Boleto']);
  });

  it('Inter — conta: pula o cabeçalho do banco e junta Histórico + Descrição', () => {
    const r = lerExtrato(EX.interConta);
    expect(r.banco.nome).toBe('Inter (conta)');
    expect(resumo(r)).toEqual([
      ['2026-11-05', 'Pix recebido - Cp :12345678-FULANO DE TAL', 1500, 'entrada'],
      ['2026-11-06', 'Pix enviado - Cp :87654321-MERCADO BOM PRECO', 245.9, 'saida'],
      ['2026-11-07', 'Pagamento efetuado - Pagamento fatura cartao Inter', 1000, 'saida'],
      ['2026-11-08', 'Compra no debito - No estabelecimento PADARIA SAO JOSE', 18.5, 'saida'],
    ]);
    expect(tipos(r)).toEqual(['receita', 'despesa', 'transferencia', 'despesa']);
    expect(formas(r)).toEqual(['Pix', 'Pix', 'Débito automático', 'Cartão']);
  });

  it('Inter — fatura: "R$ 54,90", parcela no Tipo e categoria do banco', () => {
    const r = lerExtrato(EX.interCartao);
    expect(r.ehCartao).toBe(true);
    expect(resumo(r)).toEqual([
      ['2026-11-01', 'IFOOD *RESTAURANTE', 54.9, 'saida'],
      ['2026-11-03', 'MAGAZINE LUIZA (2/10)', 199.9, 'saida'],
      ['2026-11-10', 'PAGAMENTO ON LINE', 1000, 'entrada'],
    ]);
    expect(tipos(r)).toEqual(['despesa', 'despesa', 'transferencia']);
    expect(r.lancamentos.map(l => categoriaDoBanco(l.categoriaBanco))).toEqual(['🍽️ Restaurantes', '📦 Compras Online', null]);
  });

  it('Itaú — ignora saldo anterior e saldo do dia', () => {
    const r = lerExtrato(EX.itau);
    expect(r.banco.id).toBe('itau');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'PIX TRANSF JOAO S03/11', 150, 'saida'],
      ['2026-11-04', 'REND PAGO APLIC AUT MAIS', 2.35, 'entrada'],
      ['2026-11-05', 'SISPAG SALARIO', 3200, 'entrada'],
    ]);
  });

  it('arquivo sem cabeçalho (data;descrição;valor) também é lido', () => {
    const r = lerExtrato(EX.itauSemCabecalho);
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'PIX TRANSF JOAO S03/11', 150, 'saida'],
      ['2026-11-05', 'SISPAG SALARIO', 3200, 'entrada'],
    ]);
  });

  it('Banco do Brasil — Lançamento + Detalhes, coluna Entrada/Saída, ignora "S A L D O"', () => {
    const r = lerExtrato(EX.bb);
    expect(r.banco.id).toBe('bb');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'Pix - Enviado - 03/11 14:22 Maria Souza', 80, 'saida'],
      ['2026-11-04', 'Pagamento de Boleto - ENERGISA SE', 210.45, 'saida'],
      ['2026-11-05', 'Pix - Recebido - 05/11 09:10 Joao', 500, 'entrada'],
    ]);
    expect(formas(r)).toEqual(['Pix', 'Boleto', 'Pix']);
  });

  it('Bradesco — Crédito/Débito separados e descrição que continua na linha de baixo', () => {
    const r = lerExtrato(EX.bradesco);
    expect(r.banco.id).toBe('bradesco');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'TRANSFERENCIA PIX - DES: MARIA DA SILVA 03/11', 300, 'saida'],
      ['2026-11-04', 'PAGTO ELETRON COBRANCA - CONDOMINIO EDIFICIO SOL', 99.9, 'saida'],
      ['2026-11-05', 'PIX RECEBIDO', 1000, 'entrada'],
    ]);
    expect(formas(r)).toEqual(['Pix', 'Boleto', 'Pix']);
  });

  it('Santander — Crédito/Débito e pagamento do cartão como transferência', () => {
    const r = lerExtrato(EX.santander);
    expect(r.banco.id).toBe('santander');
    expect(resumo(r).map(x => x.slice(2))).toEqual([[50, 'saida'], [800, 'saida'], [2500, 'entrada']]);
    expect(tipos(r)).toEqual(['despesa', 'transferencia', 'receita']);
    expect(formas(r)).toEqual(['Pix', 'Débito automático', 'Transferência Bancária']);
  });

  it('Caixa — data 20261103, ponto decimal e coluna C/D', () => {
    const r = lerExtrato(EX.caixa);
    expect(r.banco.id).toBe('caixa');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'PAG BOLETO', 150, 'saida'],
      ['2026-11-04', 'CRED PIX', 300, 'entrada'],
    ]);
  });

  it('C6 — conta com Entrada(R$)/Saída(R$) e linhas antes da tabela', () => {
    const r = lerExtrato(EX.c6Conta);
    expect(r.banco.nome).toBe('C6 Bank (conta)');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'Pix enviado para MARIA - PIX', 45, 'saida'],
      ['2026-11-04', 'Pix recebido de JOAO - PIX', 200, 'entrada'],
    ]);
  });

  it('C6 — fatura: usa o valor em R$ (não o em US$), parcela e pagamento', () => {
    const r = lerExtrato(EX.c6Fatura);
    expect(r.banco.nome).toBe('C6 Bank (fatura do cartão)');
    expect(resumo(r)).toEqual([
      ['2026-11-01', 'ATACADAO SA', 312.4, 'saida'],
      ['2026-11-02', 'AMAZON MARKETPLACE (2/5)', 89.9, 'saida'],
      ['2026-11-05', 'NETFLIX.COM', 91.14, 'saida'],
      ['2026-11-10', 'Inclusao de Pagamento', 1500, 'entrada'],
    ]);
    expect(tipos(r)).toEqual(['despesa', 'despesa', 'despesa', 'transferencia']);
    expect(categoriaDoBanco(r.lancamentos[0].categoriaBanco)).toBe('🛒 Supermercado');
  });

  it('Mercado Pago — data 03-11-2026 e resumo de saldo no topo', () => {
    const r = lerExtrato(EX.mercadoPago);
    expect(r.banco.id).toBe('mercadopago');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'Transferência Pix recebida JOAO', 500, 'entrada'],
      ['2026-11-04', 'Pagamento Mercado Livre', 120, 'saida'],
    ]);
  });

  it('XP — fatura com "1 de 3" e pagamento negativo', () => {
    const r = lerExtrato(EX.xpCartao);
    expect(r.ehCartao).toBe(true);
    expect(resumo(r)).toEqual([
      ['2026-11-01', 'POSTO SHELL', 250, 'saida'],
      ['2026-11-03', 'LOJA RENNER (1/3)', 150, 'saida'],
      ['2026-11-08', 'Pagamentos Validos Normais', 2000, 'entrada'],
    ]);
    expect(tipos(r)).toEqual(['despesa', 'despesa', 'transferencia']);
  });

  it('OFX de conta: negativo sai, positivo entra, junta NAME + MEMO', () => {
    const r = lerExtrato(EX.ofxConta);
    expect(r.formato).toBe('ofx');
    expect(r.ehCartao).toBe(false);
    expect(r.banco.nome).toBe('Banco Inter (OFX)');
    expect(resumo(r)).toEqual([
      ['2026-11-03', 'PIX ENVIADO PADARIA', 45.9, 'saida'],
      ['2026-11-05', 'EMPRESA LTDA - SALARIO', 3200, 'entrada'],
    ]);
  });

  it('OFX de cartão (tudo numa linha, vírgula decimal): compra é despesa, pagamento é transferência', () => {
    const r = lerExtrato(EX.ofxCartao);
    expect(r.ehCartao).toBe(true);
    expect(resumo(r)).toEqual([
      ['2026-11-02', 'LOJA AMERICANAS', 120, 'saida'],
      ['2026-11-10', 'PAGAMENTO RECEBIDO', 500, 'entrada'],
    ]);
    expect(tipos(r)).toEqual(['despesa', 'transferencia']);
  });
});

describe('formatos desconhecidos', () => {
  it('banco desconhecido com quase tudo positivo é tratado como fatura de cartão', () => {
    const txt = 'Data;Descrição;Valor\n' + ['10,00', '20,00', '30,00', '40,00', '50,00', '60,00'].map((v, i) => `0${i + 1}/11/2026;Compra ${i};${v}`).join('\n');
    const r = lerExtrato(txt);
    expect(r.ehCartao).toBe(true);
    expect(r.lancamentos.every(l => l.direcao === 'saida')).toBe(true);
  });

  it('banco desconhecido com saídas negativas é tratado como conta', () => {
    const txt = 'Data;Descrição;Valor\n' + ['-10,00', '20,00', '-30,00', '-40,00', '-50,00'].map((v, i) => `0${i + 1}/11/2026;Mov ${i};${v}`).join('\n');
    const r = lerExtrato(txt);
    expect(r.ehCartao).toBe(false);
    expect(r.lancamentos.map(l => l.direcao)).toEqual(['saida', 'entrada', 'saida', 'saida', 'saida']);
  });

  it('cartão escolhido na tela decide quando o formato é desconhecido, mas não muda um banco reconhecido', () => {
    const txt = 'Data;Descrição;Valor\n01/11/2026;Loja;50,00\n';
    expect(lerExtrato(txt).ehCartao).toBe(false);
    expect(lerExtrato(txt, { cartao: true }).ehCartao).toBe(true);
    expect(lerExtrato(EX.nubankConta, { cartao: true }).ehCartao).toBe(false);
  });

  it('compras iguais no mesmo dia continuam sendo duas linhas', () => {
    const r = lerExtrato('date,title,amount\n2026-11-01,Café,7.5\n2026-11-01,Café,7.5\n');
    expect(r.lancamentos).toHaveLength(2);
  });

  it('descrição começando com "Total" ou "Limite" não é confundida com linha de saldo', () => {
    const r = lerExtrato('Data;Descrição;Valor\n01/11/2026;TOTALPASS ACADEMIA;-99,90\n02/11/2026;Total Express Frete;-20,00\n03/11/2026;Total;-119,90\n');
    expect(r.lancamentos.map(l => l.descricao)).toEqual(['TOTALPASS ACADEMIA', 'Total Express Frete']);
  });

  it('arquivo que não é extrato não gera lançamentos', () => {
    expect(lerExtrato('nome;idade\nAna;30\n').lancamentos).toEqual([]);
    expect(lerExtrato('').lancamentos).toEqual([]);
  });
});

describe('detalhes da leitura', () => {
  it('detecta o separador', () => {
    expect(detectarSeparador('a;b;c\n1;2;3\n')).toBe(';');
    expect(detectarSeparador('a,b,c\n1,2,3\n')).toBe(',');
    expect(detectarSeparador('a\tb\tc\n1\t2\t3\n')).toBe('\t');
    expect(detectarSeparador('"Data","Valor","Desc"\n"01/11/2026","1.000,50","X"\n')).toBe(',');
  });

  it('arquivo em Windows-1252 (BB, Caixa) mantém os acentos', async () => {
    const texto = 'Data;Lançamento;Valor\n03/11/2026;Pix - Enviado João;-80,00\n';
    const bytes = Uint8Array.from([...texto].map(c => c.charCodeAt(0))); // Latin-1
    const lido = await lerTextoDoArquivo(new File([bytes], 'bb.csv'));
    expect(lido).toContain('Lançamento');
    expect(lerExtrato(lido).lancamentos[0].descricao).toBe('Pix - Enviado João');
  });

  it('arquivo UTF-8 com BOM do Excel', async () => {
    const lido = await lerTextoDoArquivo(new File(['﻿Data;Descrição;Valor\n01/11/2026;Ação;-5,00\n'], 'x.csv'));
    expect(lido.startsWith('Data')).toBe(true);
    expect(lerExtrato(lido).lancamentos[0].descricao).toBe('Ação');
  });

  it.each([
    ['1.234,56', 1234.56], ['-1.234,56', -1234.56], ['1,234.56', 1234.56], ['R$ -50,00', -50], ['-R$ 50,00', -50],
    ['(50,00)', -50], ['50,00 D', -50], ['50,00 C', 50], ['50,00-', -50], ['+30', 30], ['1.000', 1000],
    ['1.234.567,89', 1234567.89], ['10,5', 10.5], ['23.45', 23.45], ['−12,00', -12], ['0', 0],
  ])('valor "%s" -> %s', (e, v) => expect(parseValor(e)).toBe(v));

  it.each(['', 'abc', '1.2.3', 'PIX D', '12,34,5'])('valor "%s" é inválido', (e) => expect(parseValor(e)).toBeNaN());

  it.each([
    ['01-11-2026', '2026-11-01'], ['01.11.2026', '2026-11-01'], ['20261101', '2026-11-01'],
    ['20261101120000[-3:BRT]', '2026-11-01'], ['2026/11/01', '2026-11-01'], ['01/11/2026 14:30', '2026-11-01'],
    ['01 dez 2026', '2026-12-01'], ['1 de março de 2026', '2026-03-01'], ['05/FEV/26', '2026-02-05'],
    ['31/02/2026', null], ['00/01/2026', null], ['2026-13-01', null],
  ])('data "%s" -> %s', (e, d) => expect(parseData(e)).toBe(d));
});

describe('cofrinho / caixinha: o que é guardar e o que é resgatar', () => {
  it.each([
    ['SAÍDA - APLICACAO COFRINHOS', 'saida', 'guardado'],
    ['ENTRADA - RESGATE COFRINHOS', 'entrada', 'resgate'],
    ['RESGATE - COF RESGATE CDB', 'entrada', 'resgate'],
    ['Aplicação RDB', 'saida', 'guardado'],
    ['Resgate RDB', 'entrada', 'resgate'],
    ['Dinheiro guardado com resgate planejado', 'saida', 'guardado'],
    ['Dinheiro resgatado', 'entrada', 'resgate'],
    ['Caixinha Viagem', 'saida', 'guardado'],
    ['APLIC AUT POUPANCA', 'saida', 'guardado'],
    // sem direção (ex.: lançamento antigo no banco): as palavras decidem
    ['saída - aplicacao cofrinhos', undefined, 'guardado'],
    ['resgate - cofrinhos', undefined, 'resgate'],
  ])('"%s" (%s) -> %s', (descricao, direcao, esperado) => {
    expect(movimentoCofrinho({ descricao, direcao })).toBe(esperado);
  });

  it.each([
    ['REND PAGO APLIC AUT MAIS', 'entrada'],   // rendimento é receita
    ['Resgate de limite adicional', 'entrada'], // limite do cartão Nubank
    ['Compra de BDR', 'saida'],
    ['APLICATIVO DE TRANSPORTE', 'saida'],
    ['PIX ENVIADO MARIA', 'saida'],
  ])('"%s" não é cofrinho', (descricao, direcao) => {
    expect(movimentoCofrinho({ descricao, direcao })).toBeNull();
  });

  it('continua sendo transferência (não conta como gasto nem renda)', () => {
    expect(tipoDoLancamento({ descricao: 'SAÍDA - APLICACAO COFRINHOS', direcao: 'saida' }, false)).toBe('transferencia');
    expect(tipoDoLancamento({ descricao: 'ENTRADA - RESGATE COFRINHOS', direcao: 'entrada' }, false)).toBe('transferencia');
  });
});
