-- ============================================================
-- Migração 018: critérios financeiros, banco de origem e caixinhas dos extratos
-- ============================================================
-- 1) contas.banco: de qual banco veio o lançamento importado (Itaú, Nubank...).
--    Serve para somar cofrinho/caixinha e rendimentos por banco e ligar a uma caixinha.
-- 2) regras_classificacao.tipo_transacao: a regra automática passa a poder dizer
--    também a natureza (despesa, receita ou transferência), não só a categoria.
--    NULL = a regra só muda a categoria (como antes).
-- 3) investimentos.banco_extrato: caixinha ligada aos movimentos de cofrinho de um banco
--    nos extratos (para atualizar o saldo pelo extrato).
-- Pode ser reaplicada sem erro.
-- ============================================================

alter table contas add column if not exists banco text;

alter table regras_classificacao add column if not exists tipo_transacao text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'regras_classificacao_tipo_transacao_check') then
    alter table regras_classificacao add constraint regras_classificacao_tipo_transacao_check
      check (tipo_transacao is null or tipo_transacao in ('despesa', 'receita', 'transferencia'));
  end if;
end $$;

alter table investimentos add column if not exists banco_extrato text;

-- Lançamentos já importados: descobre o banco pelo leitor (Nubank) ou pelo nome do arquivo.
update contas set banco = 'Nubank'
  where banco is null and origem_importacao like 'nubank%';

update contas c set banco = case
    when lower(i.nome_arquivo) like '%itau%' or lower(i.nome_arquivo) like '%itaú%' then 'Itaú'
    when lower(i.nome_arquivo) like '%nubank%' or lower(i.nome_arquivo) like 'nu\_%' then 'Nubank'
    when lower(i.nome_arquivo) like '%inter%' then 'Inter'
    when lower(i.nome_arquivo) like '%c6%' then 'C6 Bank'
    when lower(i.nome_arquivo) like '%bradesco%' then 'Bradesco'
    when lower(i.nome_arquivo) like '%santander%' then 'Santander'
    when lower(i.nome_arquivo) like '%caixa%' then 'Caixa'
    when lower(i.nome_arquivo) like '%mercado%pago%' then 'Mercado Pago'
    when lower(i.nome_arquivo) like '%picpay%' then 'PicPay'
  end
  from importacoes i
  where c.importacao_id = i.id and c.banco is null;
