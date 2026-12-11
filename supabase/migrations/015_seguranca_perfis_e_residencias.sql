-- ============================================================
-- Migração 015: Segurança de perfis, residências e arquivos
-- ============================================================
-- Corrige:
--  * qualquer usuário conseguia se promover a Administrador, se auto-aprovar
--    ou trocar a própria residência (e ver os dados de outra família);
--  * membro pendente já via os dados da casa antes de ser aprovado;
--  * Administrador não conseguia aprovar/recusar/editar membros;
--  * usuário sem residência e visitantes listavam todas as residências;
--  * qualquer usuário apagava arquivos de outra residência.
--
-- Campos sensíveis do perfil (household_id, permissao, status, modulos) agora só
-- mudam por estas funções seguras, chamadas pelo app:
--   criar_residencia(nome)        -> cadastro sem convite
--   entrar_por_convite(id)        -> cadastro com link de convite (fica pendente)
--   vincular_membro(user, ...)    -> Administrador cadastrando membro na tela Família
--   nome_residencia_convite(id)   -> nome da casa na tela de convite (sem login)
-- ou por um Administrador aprovado, para membros da própria casa.
-- ============================================================

-- ── Funções auxiliares ──────────────────────────────────────
-- Residência do usuário logado, SOMENTE se ele já foi aprovado.
create or replace function public.get_my_household_id()
returns uuid language sql security definer stable set search_path = public as $$
  select household_id from profiles
  where id = auth.uid() and status = 'aprovado'
$$;

-- Residência gravada no perfil, mesmo se ainda pendente (só para ler o nome da casa).
create or replace function public.get_my_profile_household_id()
returns uuid language sql security definer stable set search_path = public as $$
  select household_id from profiles where id = auth.uid()
$$;

create or replace function public.is_household_admin()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and status = 'aprovado' and permissao = 'Administrador' and household_id is not null
  )
$$;

-- ── Trava dos campos sensíveis do perfil ────────────────────
create or replace function public.proteger_campos_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Chamadas internas das funções seguras abaixo, ou sem usuário da API
  -- (painel do Supabase, service_role, migrations): liberado.
  if current_setting('silmarques.funcao_segura', true) = 'on' or auth.uid() is null then
    return new;
  end if;

  if new.household_id is distinct from old.household_id then
    raise exception 'Não é permitido trocar a residência do perfil diretamente.' using errcode = '42501';
  end if;

  if (new.permissao is distinct from old.permissao
      or new.status is distinct from old.status
      or new.modulos is distinct from old.modulos)
     and not (public.is_household_admin() and old.household_id = public.get_my_household_id()) then
    raise exception 'Só um Administrador da residência pode mudar permissão, aprovação ou módulos.' using errcode = '42501';
  end if;

  return new;
end $$;

drop trigger if exists trg_proteger_campos_perfil on profiles;
create trigger trg_proteger_campos_perfil
  before update on profiles
  for each row execute function public.proteger_campos_perfil();

-- ── Políticas de PROFILES ───────────────────────────────────
drop policy if exists "usuarios atualizam proprio perfil" on profiles;
drop policy if exists "usuarios deletam proprio perfil" on profiles;
drop policy if exists "perfil proprio ou admin da casa atualiza" on profiles;
drop policy if exists "perfil proprio ou admin da casa apaga" on profiles;

create policy "perfil proprio ou admin da casa atualiza" on profiles
  for update using (
    id = auth.uid()
    or (household_id = public.get_my_household_id() and public.is_household_admin())
  );

create policy "perfil proprio ou admin da casa apaga" on profiles
  for delete using (
    id = auth.uid()
    or (household_id = public.get_my_household_id() and public.is_household_admin())
  );

-- ── Políticas de HOUSEHOLDS ─────────────────────────────────
drop policy if exists "usuarios veem propria household" on households;
drop policy if exists "usuarios atualizam propria household" on households;
drop policy if exists "usuarios deletam propria household" on households;
drop policy if exists "usuarios veem a propria residencia" on households;
drop policy if exists "admin atualiza a residencia" on households;
drop policy if exists "admin apaga a residencia" on households;

create policy "usuarios veem a propria residencia" on households
  for select using (id = public.get_my_profile_household_id());

create policy "admin atualiza a residencia" on households
  for update using (id = public.get_my_household_id() and public.is_household_admin());

create policy "admin apaga a residencia" on households
  for delete using (id = public.get_my_household_id() and public.is_household_admin());

-- ── Funções seguras chamadas pelo app ───────────────────────
create or replace function public.criar_residencia(p_nome text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'É preciso estar logado.' using errcode = '42501'; end if;
  if exists (select 1 from profiles where id = auth.uid() and household_id is not null) then
    raise exception 'Este usuário já pertence a uma residência.' using errcode = '42501';
  end if;
  insert into households (nome) values (coalesce(nullif(trim(p_nome), ''), 'Minha Residência')) returning id into v_id;
  perform set_config('silmarques.funcao_segura', 'on', true);
  update profiles set household_id = v_id, permissao = 'Administrador', status = 'aprovado' where id = auth.uid();
  perform set_config('silmarques.funcao_segura', 'off', true);
  return v_id;
end $$;

create or replace function public.entrar_por_convite(p_household uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'É preciso estar logado.' using errcode = '42501'; end if;
  if not exists (select 1 from households where id = p_household) then
    raise exception 'Convite inválido.' using errcode = '22023';
  end if;
  if exists (select 1 from profiles where id = auth.uid() and household_id is not null) then
    raise exception 'Este usuário já pertence a uma residência.' using errcode = '42501';
  end if;
  perform set_config('silmarques.funcao_segura', 'on', true);
  update profiles set household_id = p_household, permissao = 'Morador', status = 'pendente' where id = auth.uid();
  perform set_config('silmarques.funcao_segura', 'off', true);
end $$;

create or replace function public.vincular_membro(p_user uuid, p_permissao text default 'Morador', p_modulos text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_casa uuid := public.get_my_household_id();
begin
  if not public.is_household_admin() then
    raise exception 'Só um Administrador pode cadastrar membros.' using errcode = '42501';
  end if;
  if not exists (select 1 from profiles where id = p_user and household_id is null) then
    raise exception 'Usuário não encontrado ou já pertence a uma residência.' using errcode = '42501';
  end if;
  perform set_config('silmarques.funcao_segura', 'on', true);
  update profiles
     set household_id = v_casa, permissao = coalesce(p_permissao, 'Morador'), status = 'aprovado', modulos = nullif(p_modulos, '')
   where id = p_user;
  perform set_config('silmarques.funcao_segura', 'off', true);
end $$;

create or replace function public.nome_residencia_convite(p_household uuid)
returns text language sql security definer stable set search_path = public as $$
  select nome from households where id = p_household
$$;

revoke all on function public.criar_residencia(text) from public, anon;
revoke all on function public.entrar_por_convite(uuid) from public, anon;
revoke all on function public.vincular_membro(uuid, text, text) from public, anon;
grant execute on function public.criar_residencia(text) to authenticated;
grant execute on function public.entrar_por_convite(uuid) to authenticated;
grant execute on function public.vincular_membro(uuid, text, text) to authenticated;
grant execute on function public.nome_residencia_convite(uuid) to anon, authenticated;

-- ── Arquivos: só apaga quem é da mesma residência de quem enviou ──
drop policy if exists "Usuarios autenticados deletam arquivos" on storage.objects;
drop policy if exists "Membros da casa deletam arquivos da casa" on storage.objects;
create policy "Membros da casa deletam arquivos da casa" on storage.objects
  for delete to authenticated using (
    bucket_id = 'arquivos'
    and exists (
      select 1 from public.profiles p
      where p.id::text = coalesce(storage.objects.owner_id, storage.objects.owner::text)
        and p.household_id = public.get_my_household_id()
    )
  );
