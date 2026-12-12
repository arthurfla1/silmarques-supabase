-- ============================================================
-- Migração 017: importação de extratos sem lançamentos em dobro
-- ============================================================
-- Cada lançamento importado tem um hash (data + descrição + valor + ocorrência no dia).
-- Este índice garante que o mesmo lançamento não entra duas vezes na mesma residência,
-- mesmo importando vários arquivos que se sobrepõem, repetindo a importação depois de
-- uma falha no meio, ou com duas pessoas importando ao mesmo tempo.
-- O app grava com "ON CONFLICT DO NOTHING": o repetido é simplesmente ignorado.
-- Contas lançadas à mão não têm hash (NULL) e não são afetadas.
-- Pode ser reaplicada sem erro.
-- ============================================================

create unique index if not exists contas_household_hash_dedup_unico
  on contas (household_id, hash_dedup);
