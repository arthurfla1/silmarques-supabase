-- ============================================================
-- Testes do banco: isolamento entre residências (RLS), privacidade
-- de itens "Individual", regras (CHECK) e gatilhos.
--
-- teste.ok(nome, condição)   -> tem que ser verdadeiro hoje.
-- teste.bug(nome, condição)  -> BUG CONHECIDO: a condição descreve o comportamento
--                               CERTO e hoje é falsa. Se um dia ficar verdadeira,
--                               o teste avisa para trocar bug -> ok.
-- ============================================================
\set ON_ERROR_STOP 1
set client_min_messages = warning;
\o /dev/null

drop schema if exists teste cascade;
create schema teste;
create table teste.resultados (n serial, nome text, tipo text, passou boolean);
grant usage on schema teste to anon, authenticated;

create function teste.ok(nome text, cond boolean) returns void language sql security definer as $$
  insert into teste.resultados (nome, tipo, passou) values (nome, 'ok', coalesce(cond, false));
$$;
create function teste.bug(nome text, cond_certa boolean) returns void language sql security definer as $$
  insert into teste.resultados (nome, tipo, passou) values (nome, 'bug', not coalesce(cond_certa, false));
$$;
-- Executa SQL como o usuário atual (RLS vale), diz quantas linhas foram afetadas
-- (-1 = deu erro) e DESFAZ a alteração, para um teste não interferir no outro.
create function teste.linhas(sql text) returns int language plpgsql as $$
declare n int := -1;
begin
  begin
    execute sql; get diagnostics n = row_count;
    raise exception using errcode = 'TT001';
  exception
    when sqlstate 'TT001' then null;
    when others then n := -1;
  end;
  return n;
end $$;
-- Executa um INSERT/UPDATE ... RETURNING, devolve o primeiro valor e DESFAZ.
create function teste.retorno(sql text) returns text language plpgsql as $$
declare v text;
begin
  begin
    execute sql into v;
    raise exception using errcode = 'TT001';
  exception
    when sqlstate 'TT001' then null;
    when others then v := 'ERRO: ' || sqlerrm;
  end;
  return v;
end $$;
-- Executa uma ação, depois uma consulta (que já enxerga a ação), devolve o resultado e DESFAZ.
create function teste.depois(acao text, consulta text) returns text language plpgsql as $$
declare v text;
begin
  begin
    execute acao;
    execute consulta into v;
    raise exception using errcode = 'TT001';
  exception
    when sqlstate 'TT001' then null;
    when others then v := 'ERRO: ' || sqlerrm;
  end;
  return v;
end $$;
-- Conta linhas visíveis de uma consulta, como o usuário atual.
create function teste.conta(sql text) returns int language plpgsql as $$
declare n int;
begin execute format('select count(*) from (%s) x', sql) into n; return n; end $$;
grant execute on all functions in schema teste to anon, authenticated;

-- ── Dados de exemplo (como superusuário, sem RLS) ─────────────────────────
-- Casa A: a1 (Administrador), a2 (Morador), p (pendente)   Casa B: b1   Sem casa: n
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@x.com', '{"nome":"Admin A"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@x.com', '{"nome":"Morador A"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b1@x.com', '{"nome":"Admin B"}'),
  ('00000000-0000-0000-0000-00000000000c', 'p@x.com',  '{}'),
  ('00000000-0000-0000-0000-00000000000d', 'n@x.com',  '{"nome":"Novo"}');

select teste.ok('gatilho de cadastro cria profile para cada usuário', (select count(*) = 5 from profiles));
select teste.ok('gatilho usa o nome do cadastro', (select nome = 'Admin A' from profiles where id = '00000000-0000-0000-0000-0000000000a1'));
select teste.ok('gatilho usa o começo do e-mail quando não há nome', (select nome = 'p' from profiles where id = '00000000-0000-0000-0000-00000000000c'));

insert into households (id, nome) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Casa A'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Casa B');
update profiles set household_id = 'aaaaaaaa-0000-0000-0000-000000000000', permissao = 'Administrador' where id = '00000000-0000-0000-0000-0000000000a1';
update profiles set household_id = 'aaaaaaaa-0000-0000-0000-000000000000', permissao = 'Morador'       where id = '00000000-0000-0000-0000-0000000000a2';
update profiles set household_id = 'aaaaaaaa-0000-0000-0000-000000000000', status = 'pendente'         where id = '00000000-0000-0000-0000-00000000000c';
update profiles set household_id = 'bbbbbbbb-0000-0000-0000-000000000000', permissao = 'Administrador' where id = '00000000-0000-0000-0000-00000000000b';

insert into contas (household_id, descricao, categoria, valor, vencimento, visibilidade, user_id) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Luz A',          'Energia', 100, '2026-12-10', 'Geral',      '00000000-0000-0000-0000-0000000000a1'),
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Pessoal do a2',  'Outros',   50, '2026-12-10', 'Individual', '00000000-0000-0000-0000-0000000000a2'),
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Pessoal do a1',  'Outros',   70, '2026-12-10', 'Individual', '00000000-0000-0000-0000-0000000000a1'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Luz B',          'Energia', 200, '2026-12-10', 'Geral',      '00000000-0000-0000-0000-00000000000b');
insert into cartoes (household_id, nome, banco, visibilidade, user_id) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Cartão A', 'Nubank', 'Geral', '00000000-0000-0000-0000-0000000000a1'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Cartão B', 'Itaú',   'Geral', '00000000-0000-0000-0000-00000000000b');
insert into investimentos (household_id, nome, visibilidade, user_id) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Reserva a2', 'Individual', '00000000-0000-0000-0000-0000000000a2'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Reserva B',  'Geral',      '00000000-0000-0000-0000-00000000000b');
insert into estoque (household_id, nome, categoria, local) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Arroz A', 'Alimentos', 'Despensa'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Arroz B', 'Alimentos', 'Despensa');
insert into lista_compras (household_id, produto) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Banana A'), ('bbbbbbbb-0000-0000-0000-000000000000', 'Banana B');
insert into limpeza (household_id, nome, ambiente) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Varrer A', 'Sala'), ('bbbbbbbb-0000-0000-0000-000000000000', 'Varrer B', 'Sala');
insert into veiculos (id, household_id, marca, modelo, ano, placa) values
  ('cccccccc-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000000', 'Fiat', 'Argo', 2021, 'AAA0A00'),
  ('cccccccc-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000000', 'BYD', 'Dolphin', 2024, 'BBB0B00');
insert into manutencoes (veiculo_id, data, categoria, titulo) values
  ('cccccccc-0000-0000-0000-00000000000a', '2026-12-01', 'Revisão', 'Revisão A'),
  ('cccccccc-0000-0000-0000-00000000000b', '2026-12-01', 'Revisão', 'Revisão B');
insert into documentos (household_id, nome, categoria) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'IPTU A', 'IPTU'), ('bbbbbbbb-0000-0000-0000-000000000000', 'IPTU B', 'IPTU');
insert into patrimonio (household_id, nome, categoria) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'TV A', 'Eletrônicos'), ('bbbbbbbb-0000-0000-0000-000000000000', 'TV B', 'Eletrônicos');
insert into importacoes (household_id, nome_arquivo, tipo_arquivo) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'a.csv', 'csv'), ('bbbbbbbb-0000-0000-0000-000000000000', 'b.csv', 'csv');
insert into regras_classificacao (household_id, palavra_chave, categoria) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'uber', 'Transporte'), ('bbbbbbbb-0000-0000-0000-000000000000', 'uber', 'Transporte');

-- ── Regras (CHECK) e gatilhos ─────────────────────────────────────────────
select teste.ok('visibilidade só aceita Geral/Individual',
  teste.linhas($$insert into contas (household_id, descricao, categoria, vencimento, visibilidade) values ('aaaaaaaa-0000-0000-0000-000000000000','x','x','2026-01-01','Secreta')$$) = -1);
select teste.ok('status da conta só aceita pendente/paga',
  teste.linhas($$insert into contas (household_id, descricao, categoria, vencimento, status) values ('aaaaaaaa-0000-0000-0000-000000000000','x','x','2026-01-01','atrasada')$$) = -1);
select teste.ok('tipo_transacao só aceita receita/despesa/transferencia',
  teste.linhas($$insert into contas (household_id, descricao, categoria, vencimento, tipo_transacao) values ('aaaaaaaa-0000-0000-0000-000000000000','x','x','2026-01-01','doacao')$$) = -1);
select teste.ok('permissão só aceita Administrador/Morador/Colaborador',
  teste.linhas($$update profiles set permissao = 'Dono' where id = '00000000-0000-0000-0000-0000000000a1'$$) = -1);
select teste.ok('manutenção só aceita realizada/agendada',
  teste.linhas($$insert into manutencoes (veiculo_id, data, categoria, titulo, status) values ('cccccccc-0000-0000-0000-00000000000a','2026-01-01','x','x','cancelada')$$) = -1);
select teste.ok('manutenção nova é "realizada" por padrão e tem anexos vazios',
  (select status = 'realizada' and anexos = '[]'::jsonb from manutencoes where titulo = 'Revisão A'));
select teste.ok('conta nova é "despesa" e "Geral" por padrão',
  (select tipo_transacao = 'despesa' and visibilidade = 'Geral' from contas where descricao = 'Luz A'));
select teste.ok('manutencoes tem as colunas titulo e descricao (migration 014)',
  (select count(*) = 2 from information_schema.columns where table_name = 'manutencoes' and column_name in ('titulo','descricao')));
select teste.ok('lista_compras tem colunas do histórico (migration 009)',
  (select count(*) = 3 from information_schema.columns where table_name = 'lista_compras' and column_name in ('data_planejada','arquivado','data_compra')));

select teste.ok('cartão: final_numero só aceita 4 dígitos (migration 016)',
  teste.linhas($$update cartoes set final_numero = '1234567812345678' where nome = 'Cartão A'$$) = -1
  and teste.linhas($$update cartoes set final_numero = '12a4' where nome = 'Cartão A'$$) = -1
  and teste.linhas($$update cartoes set final_numero = '4821' where nome = 'Cartão A'$$) = 1);
select teste.ok('cartão: validade só aceita MM/AA (migration 016)',
  teste.linhas($$update cartoes set validade = '13/30' where nome = 'Cartão A'$$) = -1
  and teste.linhas($$update cartoes set validade = '08/31' where nome = 'Cartão A'$$) = 1);
select teste.ok('cartão: acabamento só aceita padrao/gold/platinum/black/metal e começa como padrao (migration 016)',
  teste.linhas($$update cartoes set acabamento = 'diamante' where nome = 'Cartão A'$$) = -1
  and teste.linhas($$update cartoes set acabamento = 'platinum' where nome = 'Cartão A'$$) = 1
  and teste.linhas($$update cartoes set acabamento = 'black', bandeira = 'Elo', linha = 'Ultravioleta' where nome = 'Cartão A'$$) = 1
  and (select acabamento = 'padrao' and final_numero is null from cartoes where nome = 'Cartão A'));

update estoque set quantidade = 5 where nome = 'Arroz A';
select teste.ok('updated_at é atualizado sozinho ao editar',
  (select updated_at > created_at from estoque where nome = 'Arroz A'));

-- ── Como Admin A (logado) ─────────────────────────────────────────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);

select teste.ok('A vê só as contas Gerais da casa A + as Individuais dele',
  teste.conta('select descricao from contas') = 2
  and teste.conta($$select 1 from contas where descricao in ('Luz A','Pessoal do a1')$$) = 2);
select teste.ok('A NÃO vê a conta Individual do outro morador', teste.conta($$select 1 from contas where descricao = 'Pessoal do a2'$$) = 0);
select teste.ok('A NÃO vê contas da casa B', teste.conta($$select 1 from contas where descricao = 'Luz B'$$) = 0);
-- Importação sem duplicadas (migration 017): o app grava com ON CONFLICT DO NOTHING.
select teste.ok('importação: o mesmo lançamento (hash) não entra duas vezes na casa; o repetido é ignorado',
  teste.depois(
    $$insert into contas (household_id, descricao, categoria, vencimento, valor, hash_dedup) values
        ('aaaaaaaa-0000-0000-0000-000000000000','Café','x','2026-01-01',7.5,'hash-1'),
        ('aaaaaaaa-0000-0000-0000-000000000000','Pão','x','2026-01-01',5,'hash-2')$$,
    $$with r as (insert into contas (household_id, descricao, categoria, vencimento, valor, hash_dedup) values
        ('aaaaaaaa-0000-0000-0000-000000000000','Café','x','2026-01-01',7.5,'hash-1'),
        ('aaaaaaaa-0000-0000-0000-000000000000','Leite','x','2026-01-01',6,'hash-3')
        on conflict (household_id, hash_dedup) do nothing returning descricao)
      select string_agg(descricao, ',') from r$$) = 'Leite');
select teste.ok('importação: sem ON CONFLICT, o lançamento repetido é recusado',
  teste.depois(
    $$insert into contas (household_id, descricao, categoria, vencimento, hash_dedup) values ('aaaaaaaa-0000-0000-0000-000000000000','Café','x','2026-01-01','hash-9')$$,
    $$select count(*)::text from (select teste.linhas('insert into contas (household_id, descricao, categoria, vencimento, hash_dedup) values (''aaaaaaaa-0000-0000-0000-000000000000'',''Café'',''x'',''2026-01-01'',''hash-9'')') as n) x where n = -1$$) = '1');
select teste.ok('importação: contas lançadas à mão (sem hash) continuam podendo se repetir',
  teste.linhas($$insert into contas (household_id, descricao, categoria, vencimento) values
    ('aaaaaaaa-0000-0000-0000-000000000000','Igual','x','2026-01-01'), ('aaaaaaaa-0000-0000-0000-000000000000','Igual','x','2026-01-01')$$) = 2);
-- Critérios financeiros (migration 018)
select teste.ok('regra automática pode guardar a natureza (transferência) junto com a categoria',
  teste.linhas($$insert into regras_classificacao (household_id, palavra_chave, categoria, tipo_transacao) values
    ('aaaaaaaa-0000-0000-0000-000000000000','aplicacao cofrinhos','🐷 Guardado no Cofrinho','transferencia')$$) = 1);
select teste.ok('regra sem natureza continua valendo (só categoria)',
  teste.linhas($$insert into regras_classificacao (household_id, palavra_chave, categoria) values
    ('aaaaaaaa-0000-0000-0000-000000000000','padaria','🥖 Padaria')$$) = 1);
select teste.ok('regra com natureza inválida é recusada',
  teste.linhas($$insert into regras_classificacao (household_id, palavra_chave, categoria, tipo_transacao) values
    ('aaaaaaaa-0000-0000-0000-000000000000','x','x','gasto')$$) = -1);
select teste.ok('lançamento guarda o banco de origem',
  teste.retorno($$insert into contas (household_id, descricao, categoria, vencimento, banco) values
    ('aaaaaaaa-0000-0000-0000-000000000000','REND PAGO','x','2026-01-01','Itaú') returning banco$$) = 'Itaú');
select teste.ok('A NÃO cria regra na casa B',
  teste.linhas($$insert into regras_classificacao (household_id, palavra_chave, categoria) values
    ('bbbbbbbb-0000-0000-0000-000000000000','y','y')$$) = -1);
select teste.ok('A NÃO vê investimento Individual do outro morador', teste.conta('select 1 from investimentos') = 0);
select teste.ok('cartões: só os da casa A', teste.conta('select 1 from cartoes') = 1);
select teste.ok('estoque: só da casa A', teste.conta('select 1 from estoque') = 1);
select teste.ok('lista de compras: só da casa A', teste.conta('select 1 from lista_compras') = 1);
select teste.ok('limpeza: só da casa A', teste.conta('select 1 from limpeza') = 1);
select teste.ok('veículos: só da casa A', teste.conta('select 1 from veiculos') = 1);
select teste.ok('manutenções: só dos veículos da casa A', teste.conta('select 1 from manutencoes') = 1);
select teste.ok('documentos: só da casa A', teste.conta('select 1 from documentos') = 1);
select teste.ok('patrimônio: só da casa A', teste.conta('select 1 from patrimonio') = 1);
select teste.ok('importações: só da casa A', teste.conta('select 1 from importacoes') = 1);
select teste.ok('regras de classificação: só da casa A', teste.conta('select 1 from regras_classificacao') = 1);
select teste.ok('perfis: vê os 3 membros da casa A e não vê B', teste.conta('select 1 from profiles') = 3);

select teste.ok('A cria conta na própria casa', teste.linhas(
  $$insert into contas (household_id, descricao, categoria, vencimento) values ('aaaaaaaa-0000-0000-0000-000000000000','Nova','x','2026-12-20')$$) = 1);
select teste.ok('conta criada fica com o dono = usuário logado (user_id padrão)', teste.retorno(
  $$insert into contas (household_id, descricao, categoria, vencimento) values ('aaaaaaaa-0000-0000-0000-000000000000','Nova','x','2026-12-20') returning user_id$$)
  = '00000000-0000-0000-0000-0000000000a1');
select teste.ok('A NÃO consegue criar conta na casa B', teste.linhas(
  $$insert into contas (household_id, descricao, categoria, vencimento) values ('bbbbbbbb-0000-0000-0000-000000000000','Invasão','x','2026-12-20')$$) = -1);
select teste.ok('A NÃO consegue criar item de estoque na casa B', teste.linhas(
  $$insert into estoque (household_id, nome, categoria, local) values ('bbbbbbbb-0000-0000-0000-000000000000','x','x','x')$$) = -1);
select teste.ok('A NÃO altera contas da casa B', teste.linhas($$update contas set valor = 0 where descricao = 'Luz B'$$) = 0);
select teste.ok('A NÃO apaga veículos da casa B', teste.linhas($$delete from veiculos where placa = 'BBB0B00'$$) = 0);
select teste.ok('A NÃO adiciona manutenção em veículo da casa B', teste.linhas(
  $$insert into manutencoes (veiculo_id, data, categoria, titulo) values ('cccccccc-0000-0000-0000-00000000000b','2026-12-01','x','x')$$) = -1);
select teste.ok('A NÃO move conta da casa A para a casa B', teste.linhas(
  $$update contas set household_id = 'bbbbbbbb-0000-0000-0000-000000000000' where descricao = 'Luz A'$$) = -1);

-- Gestão de membros (tela Família)
select teste.ok('Administrador aprova membro pendente',
  teste.linhas($$update profiles set status = 'aprovado' where id = '00000000-0000-0000-0000-00000000000c'$$) = 1);
select teste.ok('Administrador recusa/remove membro',
  teste.linhas($$delete from profiles where id = '00000000-0000-0000-0000-00000000000c'$$) = 1);
select teste.ok('Administrador muda permissão e módulos de um membro',
  teste.linhas($$update profiles set permissao = 'Colaborador', modulos = 'limpeza' where id = '00000000-0000-0000-0000-0000000000a2'$$) = 1);
select teste.ok('Administrador NÃO move membro para outra residência',
  teste.linhas($$update profiles set household_id = 'bbbbbbbb-0000-0000-0000-000000000000' where id = '00000000-0000-0000-0000-0000000000a2'$$) = -1);
select teste.ok('Administrador da casa A NÃO mexe em perfil da casa B',
  teste.linhas($$update profiles set permissao = 'Morador' where id = '00000000-0000-0000-0000-00000000000b'$$) = 0);
select teste.ok('Administrador renomeia a residência',
  teste.linhas($$update households set nome = 'Casa A Nova' where id = 'aaaaaaaa-0000-0000-0000-000000000000'$$) = 1);
select teste.ok('Administrador cadastra membro novo (vincular_membro)',
  teste.depois($$select public.vincular_membro('00000000-0000-0000-0000-00000000000d', 'Colaborador', 'limpeza,compras')$$,
               $$select permissao || '/' || status || '/' || household_id from profiles where id = '00000000-0000-0000-0000-00000000000d'$$)
  = 'Colaborador/aprovado/aaaaaaaa-0000-0000-0000-000000000000');
select teste.ok('vincular_membro NÃO puxa usuário que já é de outra residência',
  teste.retorno($$select public.vincular_membro('00000000-0000-0000-0000-00000000000b')::text$$) like 'ERRO:%');
commit;

-- ── Como Morador A ────────────────────────────────────────────────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
select teste.ok('Morador vê a conta Individual dele', teste.conta($$select 1 from contas where descricao = 'Pessoal do a2'$$) = 1);
select teste.ok('Morador vê o investimento Individual dele', teste.conta('select 1 from investimentos') = 1);
select teste.ok('Morador NÃO pode se promover a Administrador sozinho',
  teste.linhas($$update profiles set permissao = 'Administrador' where id = '00000000-0000-0000-0000-0000000000a2'$$) <> 1);
select teste.ok('Usuário NÃO pode trocar a própria residência para a de outra família',
  teste.linhas($$update profiles set household_id = 'bbbbbbbb-0000-0000-0000-000000000000' where id = '00000000-0000-0000-0000-0000000000a2'$$) <> 1);
select teste.ok('Morador NÃO libera módulos para si mesmo',
  teste.linhas($$update profiles set modulos = 'contas' where id = '00000000-0000-0000-0000-0000000000a2'$$) <> 1);
select teste.ok('Morador continua editando os próprios dados (nome, telefone, foto)',
  teste.linhas($$update profiles set nome = 'Morador A Silva', telefone = '79 9', avatar_url = 'x.png' where id = '00000000-0000-0000-0000-0000000000a2'$$) = 1);
select teste.ok('Morador NÃO muda permissão de outro membro',
  teste.linhas($$update profiles set permissao = 'Colaborador' where id = '00000000-0000-0000-0000-0000000000a1'$$) <> 1);
select teste.ok('Morador NÃO apaga a residência', teste.linhas($$delete from households where id = 'aaaaaaaa-0000-0000-0000-000000000000'$$) = 0);
select teste.ok('Morador NÃO cadastra membro (vincular_membro)',
  teste.retorno($$select public.vincular_membro('00000000-0000-0000-0000-00000000000d')::text$$) like 'ERRO:%');
commit;

-- ── Como membro pendente ──────────────────────────────────────────────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', true);
select teste.ok('Membro pendente NÃO vê dados da casa antes de ser aprovado',
  teste.conta('select 1 from contas') = 0 and teste.conta('select 1 from estoque') = 0 and teste.conta('select 1 from veiculos') = 0);
select teste.ok('Membro pendente NÃO vê os outros membros', teste.conta('select 1 from profiles') = 1);
select teste.ok('Membro pendente NÃO pode se auto-aprovar',
  teste.linhas($$update profiles set status = 'aprovado' where id = '00000000-0000-0000-0000-00000000000c'$$) <> 1);
select teste.ok('Membro pendente vê o nome da casa em que pediu entrada', teste.conta('select 1 from households') = 1);
commit;

-- ── Como usuário novo, ainda sem residência (fluxo de cadastro) ───────────
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select teste.ok('cadastro: criar_residencia cria a casa e deixa o usuário Administrador aprovado',
  teste.depois($$select public.criar_residencia('Casa Nova')$$,
               $$select p.permissao || '/' || p.status || '/' || h.nome from profiles p join households h on h.id = p.household_id where p.id = '00000000-0000-0000-0000-00000000000d'$$)
  = 'Administrador/aprovado/Casa Nova');
select teste.ok('cadastro: criar_residencia não deixa criar segunda casa para quem já tem',
  teste.depois($$select public.criar_residencia('Casa Nova')$$, $$select public.criar_residencia('Outra')::text$$) like 'ERRO:%');
select teste.ok('cadastro: entrar_por_convite deixa o usuário Morador pendente na casa do convite',
  teste.depois($$select public.entrar_por_convite('aaaaaaaa-0000-0000-0000-000000000000')$$,
               $$select permissao || '/' || status || '/' || household_id from profiles where id = '00000000-0000-0000-0000-00000000000d'$$)
  = 'Morador/pendente/aaaaaaaa-0000-0000-0000-000000000000');
select teste.ok('cadastro: convite com id inexistente é recusado',
  teste.retorno($$select public.entrar_por_convite('99999999-0000-0000-0000-000000000000')::text$$) like 'ERRO:%');
select teste.ok('cadastro: usuário atualiza o próprio perfil (nome, telefone)',
  teste.linhas($$update profiles set nome = 'Novo Silva', telefone = '79 99999-0000' where id = '00000000-0000-0000-0000-00000000000d'$$) = 1);
select teste.ok('usuário novo não vê contas de ninguém', teste.conta('select 1 from contas') = 0);
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000d', true);
select teste.ok('usuário sem residência NÃO enxerga a lista de todas as residências',
  teste.conta('select 1 from households') = 0);
commit;

-- ── Visitante não logado (anon) ───────────────────────────────────────────
begin;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select teste.ok('visitante não logado não vê contas', teste.conta('select 1 from contas') = 0);
select teste.ok('visitante não logado não vê perfis', teste.conta('select 1 from profiles') = 0);
select teste.ok('visitante não logado não cria residência', teste.linhas($$insert into households (nome) values ('x')$$) = -1);
select teste.ok('link de convite: visitante lê o nome da casa (nome_residencia_convite)',
  teste.retorno($$select public.nome_residencia_convite('aaaaaaaa-0000-0000-0000-000000000000')$$) = 'Casa A');
select teste.ok('visitante NÃO lista as residências', teste.conta('select 1 from households') = 0);
select teste.ok('visitante NÃO usa as funções de cadastro',
  teste.retorno($$select public.criar_residencia('x')::text$$) like 'ERRO:%');
commit;

-- ── Arquivos (storage) ────────────────────────────────────────────────────
insert into storage.objects (bucket_id, name, owner, owner_id) values
  ('arquivos', 'casaB/nota.pdf', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b'),
  ('arquivos', 'casaA/recibo.pdf', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2');
select teste.ok('bucket "arquivos" existe e é público', (select public from storage.buckets where id = 'arquivos'));
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
select teste.ok('usuário logado consegue enviar arquivo', teste.linhas($$insert into storage.objects (bucket_id, name) values ('arquivos', 'casaA/foto.png')$$) = 1);
select teste.ok('usuário NÃO consegue apagar arquivo de outra residência',
  teste.linhas($$delete from storage.objects where name = 'casaB/nota.pdf'$$) = 0);
select teste.ok('usuário apaga arquivo enviado por outro membro da mesma casa',
  teste.linhas($$delete from storage.objects where name = 'casaA/recibo.pdf'$$) = 1);
commit;
begin;
set local role anon;
select teste.ok('visitante não logado não envia arquivo', teste.linhas($$insert into storage.objects (bucket_id, name) values ('arquivos', 'x.png')$$) = -1);
commit;

-- ── Apagar em cascata ─────────────────────────────────────────────────────
delete from veiculos where placa = 'AAA0A00';
select teste.ok('apagar veículo apaga as manutenções dele', (select count(*) = 0 from manutencoes where titulo = 'Revisão A'));
delete from cartoes where nome = 'Cartão A';
select teste.ok('apagar cartão não apaga as contas (só desvincula)', (select count(*) = 3 from contas where household_id = 'aaaaaaaa-0000-0000-0000-000000000000'));

-- ── Resultado ─────────────────────────────────────────────────────────────
\o
\pset footer off
\pset border 0
\pset tuples_only on
select case
         when tipo = 'ok'  and passou     then '   ✓ ' || nome
         when tipo = 'ok'                 then '   ✗ FALHOU: ' || nome
         when tipo = 'bug' and passou     then '   ⚠ bug conhecido: ' || nome
         else                                  '   ✗ PARECE CORRIGIDO (troque teste.bug por teste.ok): ' || nome
       end
from teste.resultados order by n;

select format(E'   %s testes ok, %s bugs conhecidos, %s falhas',
  count(*) filter (where tipo = 'ok' and passou),
  count(*) filter (where tipo = 'bug' and passou),
  count(*) filter (where not passou))
from teste.resultados;

do $$ begin
  if exists (select 1 from teste.resultados where not passou) then
    raise exception 'Há testes do banco falhando (veja acima).';
  end if;
end $$;
