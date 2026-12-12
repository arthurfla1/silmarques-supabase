-- ============================================================
-- Migração 016: Detalhes visuais do cartão
-- ============================================================
-- Campos opcionais usados só para desenhar o cartão na aba "Meus Cartões":
--  * final_numero  -> só os 4 últimos dígitos (nunca o número completo)
--  * validade      -> mês/ano no formato MM/AA
--  * acabamento    -> padrao | gold | platinum | black | metal
--  * bandeira      -> bandeira escolhida (vazio = a padrão da linha/banco no app)
--  * linha         -> linha do cartão no banco (ex.: Ultravioleta, The One); lista fica no app
-- Pode ser reaplicada sem erro.
-- ============================================================

alter table cartoes add column if not exists final_numero text;
alter table cartoes add column if not exists validade text;
alter table cartoes add column if not exists acabamento text not null default 'padrao';
alter table cartoes add column if not exists bandeira text;
alter table cartoes add column if not exists linha text;

alter table cartoes drop constraint if exists cartoes_final_numero_check;
alter table cartoes add constraint cartoes_final_numero_check
  check (final_numero is null or final_numero ~ '^[0-9]{4}$');

alter table cartoes drop constraint if exists cartoes_validade_check;
alter table cartoes add constraint cartoes_validade_check
  check (validade is null or validade ~ '^(0[1-9]|1[0-2])/[0-9]{2}$');

alter table cartoes drop constraint if exists cartoes_acabamento_check;
alter table cartoes add constraint cartoes_acabamento_check
  check (acabamento in ('padrao', 'gold', 'platinum', 'black', 'metal'));
