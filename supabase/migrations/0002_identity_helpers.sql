grant usage on schema private to anon, authenticated, service_role;

create or replace function private.is_owner(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role = 'owner');
$$;

create or replace function private.has_role(p_role public.app_role, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role = p_role);
$$;

create or replace function private.is_active_user(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.status = 'active' and p.archived_at is null
  );
$$;

create or replace function private.coach_has(p_permission text, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.coach_permissions cp
    where cp.user_id = p_user
      and exists (select 1 from public.user_roles ur where ur.user_id = p_user and ur.role = 'coach')
      and coalesce((to_jsonb(cp) ->> p_permission)::boolean, false)
  );
$$;

create or replace function private.coach_linked(p_coach uuid, p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.coach_students cs where cs.coach_id = p_coach and cs.student_id = p_student);
$$;

create or replace function private.can_access_student(p_student uuid, p_permission text default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or (
      p_student is not null
      and private.has_role('coach')
      and private.is_active_user()
      and private.coach_linked(auth.uid(), p_student)
      and (p_permission is null or private.coach_has(p_permission))
    );
$$;

create or replace function private.can_read_student_basic(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or (
      p_student is not null
      and private.has_role('coach')
      and private.is_active_user()
      and private.coach_linked(auth.uid(), p_student)
    );
$$;

create or replace function private.can_manage_programs()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'));
$$;

create or replace function private.staff_can_manage_codes()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.coach_has('can_manage_codes'));
$$;

create or replace function private.owns_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workout_sessions s where s.id = p_session and s.student_id = auth.uid());
$$;

create or replace function private.owns_session_exercise(p_session_exercise uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_session_exercises se
    join public.workout_sessions s on s.id = se.session_id
    where se.id = p_session_exercise and s.student_id = auth.uid()
  );
$$;

create or replace function private.guard_profile_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_owner(auth.uid()) then
    new.status := old.status;
    new.suspended_at := old.suspended_at;
    new.suspended_by := old.suspended_by;
    new.suspension_reason := old.suspension_reason;
    new.archived_at := old.archived_at;
    new.email := old.email;
    new.id := old.id;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles for each row execute function private.guard_profile_fields();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'aluno'), '@', 1)
  );
  insert into public.profiles(id, email, full_name, display_name)
  values (new.id, new.email, v_name, v_name)
  on conflict (id) do nothing;
  insert into public.user_settings(user_id) values (new.id) on conflict (user_id) do nothing;
  insert into public.user_roles(user_id, role) values (new.id, 'student') on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

create or replace function public.set_account_status(p_user_id uuid, p_status text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
  v_owner_count integer;
begin
  if v_uid is null or not private.is_owner(v_uid) then
    raise exception 'Apenas a proprietária pode alterar o status de contas.';
  end if;
  if p_status not in ('active', 'suspended', 'archived') then
    raise exception 'Status de conta inválido.';
  end if;
  if p_user_id = v_uid and p_status <> 'active' then
    raise exception 'A proprietária não pode suspender ou arquivar a própria conta.';
  end if;
  select * into v_target from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  if exists (select 1 from public.user_roles where user_id = p_user_id and role = 'owner') and p_status <> 'active' then
    select count(*) into v_owner_count
    from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.role = 'owner' and p.status = 'active' and p.archived_at is null;
    if v_owner_count <= 1 then
      raise exception 'É necessário manter ao menos uma proprietária ativa.';
    end if;
  end if;
  update public.profiles
  set status = p_status::public.account_status,
      suspended_at = case when p_status = 'suspended' then now() else null end,
      suspended_by = case when p_status = 'suspended' then v_uid else null end,
      suspension_reason = case when p_status = 'suspended' then p_reason else null end,
      archived_at = case when p_status = 'archived' then now() else null end
  where id = p_user_id;
  insert into public.notifications(user_id, type, title, body)
  values (p_user_id, 'account',
    case p_status when 'active' then 'Conta reativada' when 'suspended' then 'Conta suspensa' else 'Conta arquivada' end,
    coalesce(p_reason, 'Sua conta foi atualizada pela administração.'));
  insert into public.audit_log(actor_id, action, entity_type, entity_id, after)
  values (v_uid, 'set_account_status', 'profile', p_user_id::text, jsonb_build_object('status', p_status, 'reason', p_reason));
  return jsonb_build_object('user_id', p_user_id, 'status', p_status);
end $$;

revoke all on function public.set_account_status(uuid, text, text) from public;
grant execute on function public.set_account_status(uuid, text, text) to authenticated, service_role;

create or replace function private.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_entity_id text;
begin
  if tg_op = 'DELETE' then
    v_entity_id := old.id::text;
    insert into public.audit_log(actor_id, action, entity_type, entity_id, before)
    values (v_actor, 'delete', tg_table_name, v_entity_id, to_jsonb(old));
    return old;
  elsif tg_op = 'UPDATE' then
    v_entity_id := new.id::text;
    insert into public.audit_log(actor_id, action, entity_type, entity_id, before, after)
    values (v_actor, 'update', tg_table_name, v_entity_id, to_jsonb(old), to_jsonb(new));
    return new;
  else
    v_entity_id := new.id::text;
    insert into public.audit_log(actor_id, action, entity_type, entity_id, after)
    values (v_actor, 'insert', tg_table_name, v_entity_id, to_jsonb(new));
    return new;
  end if;
end $$;

drop trigger if exists audit_exercises on public.exercises;
create trigger audit_exercises after insert or update or delete on public.exercises for each row execute function private.audit_row_change();
drop trigger if exists audit_equipment on public.equipment;
create trigger audit_equipment after insert or update or delete on public.equipment for each row execute function private.audit_row_change();
drop trigger if exists audit_templates on public.workout_templates;
create trigger audit_templates after insert or update or delete on public.workout_templates for each row execute function private.audit_row_change();
drop trigger if exists audit_programs on public.workout_programs;
create trigger audit_programs after insert or update or delete on public.workout_programs for each row execute function private.audit_row_change();
drop trigger if exists audit_assignments on public.training_assignments;
create trigger audit_assignments after insert or update or delete on public.training_assignments for each row execute function private.audit_row_change();

create or replace function private.log_equipment_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.equipment_history(equipment_id, changed_by, action, snapshot) values (old.id, auth.uid(), 'delete', to_jsonb(old));
    return old;
  end if;
  insert into public.equipment_history(equipment_id, changed_by, action, snapshot)
  values (new.id, auth.uid(), lower(tg_op), to_jsonb(new));
  return new;
end $$;
drop trigger if exists equipment_history_log on public.equipment;
create trigger equipment_history_log after insert or update or delete on public.equipment for each row execute function private.log_equipment_history();

create or replace function private.ensure_user_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_settings(user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists profiles_ensure_settings on public.profiles;
create trigger profiles_ensure_settings after insert on public.profiles for each row execute function private.ensure_user_settings();

create or replace function private.random_training_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(12);
  v_raw text := '';
  i integer;
begin
  for i in 0..11 loop
    v_raw := v_raw || substr(v_chars, 1 + (get_byte(v_bytes, i) % 32), 1);
  end loop;
  return substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' || substr(v_raw, 9, 4);
end $$;

create or replace function private.hash_training_code(p_code text)
returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), (select value from private.app_config where key = 'code_pepper'), 'sha256'), 'hex');
$$;
