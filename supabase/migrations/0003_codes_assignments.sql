create or replace function private.validate_assignment_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_version public.workout_program_versions;
  v_actor uuid := auth.uid();
  v_internal boolean := coalesce(current_setting('app.bypass_assignment_guard', true), '') = 'true';
begin
  select * into v_version from public.workout_program_versions where id = new.program_version_id;
  if not found then raise exception 'Versão de treino inexistente.'; end if;
  if v_version.program_id <> new.program_id then raise exception 'A versão não pertence ao treino informado.'; end if;
  if new.status in ('pending', 'active', 'paused') and v_version.status <> 'published' then
    raise exception 'Somente versões publicadas podem ser atribuídas.';
  end if;
  if new.status in ('active', 'paused') and new.student_id is null then
    raise exception 'Uma atribuição ativa exige um aluno.';
  end if;
  if v_actor is not null and not private.is_owner() and not v_internal then
    if not (private.coach_has('can_manage_codes') or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')) then
      raise exception 'Sem permissão para atribuir treinos.';
    end if;
    if new.student_id is not null and not private.coach_linked(v_actor, new.student_id) then
      raise exception 'Treinador só pode atribuir treinos a alunos vinculados.';
    end if;
    if tg_op = 'INSERT' then new.created_by := v_actor; else new.created_by := old.created_by; end if;
  end if;
  if new.status = 'active' and new.activated_at is null then new.activated_at := now(); end if;
  if new.status = 'revoked' and (tg_op = 'INSERT' or old.status <> 'revoked') then new.revoked_at := now(); end if;
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status <> 'completed') then new.completed_at := now(); end if;
  if new.status = 'paused' and (tg_op = 'INSERT' or old.status <> 'paused') then new.paused_at := now(); end if;
  if new.status = 'pending' then new.student_id := coalesce(new.student_id, null); end if;
  return new;
end $$;

drop trigger if exists assignment_validate on public.training_assignments;
create trigger assignment_validate before insert or update on public.training_assignments for each row execute function private.validate_assignment_row();

create or replace function private.assignment_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' and new.student_id is not null then
    update public.training_assignments
    set status = 'replaced', updated_at = now()
    where student_id = new.student_id and id <> new.id and status in ('active', 'paused');
    if tg_op = 'UPDATE' and old.status = 'pending' then
      insert into public.notifications(user_id, type, title, body, data)
      values (new.student_id, 'assignment', 'Novo treino liberado', 'Seu planejamento está disponível na aba Meu Treino.',
        jsonb_build_object('assignment_id', new.id));
    end if;
  end if;
  return new;
end $$;

drop trigger if exists assignment_after on public.training_assignments;
create trigger assignment_after after insert or update of status on public.training_assignments for each row execute function private.assignment_after_change();

create or replace function public.create_training_code(p_assignment_id uuid, p_expires_at timestamptz default null, p_note text default null)
returns table(code_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment public.training_assignments;
  v_code text;
  v_id uuid;
  v_attempt integer := 0;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  select * into v_assignment from public.training_assignments where id = p_assignment_id for update;
  if not found then raise exception 'Atribuição não encontrada.'; end if;
  if not (
    private.is_owner()
    or (
      private.coach_has('can_manage_codes')
      and (
        v_assignment.created_by = v_uid
        or (v_assignment.student_id is not null and private.coach_linked(v_uid, v_assignment.student_id))
      )
    )
  ) then
    raise exception 'Sem permissão para gerar códigos desta atribuição.';
  end if;
  if v_assignment.status <> 'pending' then
    raise exception 'Códigos só podem ser gerados para atribuições aguardando resgate.';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'A validade deve estar no futuro.';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := private.random_training_code();
    begin
      insert into private.training_codes(assignment_id, code_hash, code_prefix, note, expires_at, created_by)
      values (p_assignment_id, private.hash_training_code(v_code), right(v_code, 4), nullif(trim(p_note), ''), p_expires_at, v_uid)
      returning id into v_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 8 then raise exception 'Não foi possível gerar um código único.'; end if;
    end;
  end loop;

  insert into public.audit_log(actor_id, action, entity_type, entity_id, after)
  values (v_uid, 'create_training_code', 'training_code', v_id::text, jsonb_build_object('assignment_id', p_assignment_id, 'expires_at', p_expires_at));

  return query select v_id, v_code, p_expires_at;
end $$;

revoke all on function public.create_training_code(uuid, timestamptz, text) from public;
grant execute on function public.create_training_code(uuid, timestamptz, text) to authenticated, service_role;

create or replace function public.redeem_training_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_attempts integer;
  v_code private.training_codes;
  v_assignment public.training_assignments;
  v_program public.workout_programs;
  v_normalized text := regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g');
begin
  if v_uid is null then raise exception 'Entre na sua conta para resgatar o código.'; end if;
  if not private.is_active_user(v_uid) then raise exception 'Sua conta não está ativa.'; end if;
  if char_length(v_normalized) <> 12 then
    raise exception 'Código inválido ou indisponível.';
  end if;

  select count(*) into v_attempts
  from private.training_code_attempts
  where user_id = v_uid and not success and attempted_at > now() - interval '15 minutes';
  if v_attempts >= 8 then
    raise exception 'Muitas tentativas de resgate. Aguarde 15 minutos e tente novamente.';
  end if;

  insert into private.training_code_attempts(user_id, success) values (v_uid, false);

  select * into v_code from private.training_codes where code_hash = private.hash_training_code(p_code) for update;
  if not found then
    raise exception 'Código inválido ou indisponível.';
  end if;

  select * into v_assignment from public.training_assignments where id = v_code.assignment_id for update;
  if v_code.revoked_at is not null
     or (v_code.expires_at is not null and v_code.expires_at <= now())
     or v_code.redemption_count >= v_code.max_redemptions
     or v_assignment.status <> 'pending'
     or (v_assignment.student_id is not null and v_assignment.student_id <> v_uid)
     or (v_assignment.end_date is not null and v_assignment.end_date < current_date) then
    raise exception 'Código inválido ou indisponível.';
  end if;

  if exists (select 1 from private.training_code_redemptions r where r.code_id = v_code.id and r.student_id = v_uid) then
    raise exception 'Código inválido ou indisponível.';
  end if;

  perform set_config('app.bypass_assignment_guard', 'true', true);
  update public.training_assignments
  set student_id = v_uid, status = 'active', activated_at = now(), updated_at = now()
  where id = v_assignment.id
  returning * into v_assignment;
  perform set_config('app.bypass_assignment_guard', 'false', true);

  update private.training_codes set redemption_count = redemption_count + 1 where id = v_code.id;
  insert into private.training_code_redemptions(code_id, student_id, assignment_id) values (v_code.id, v_uid, v_assignment.id);
  insert into private.training_code_attempts(user_id, success) values (v_uid, true);

  select * into v_program from public.workout_programs where id = v_assignment.program_id;
  insert into public.audit_log(actor_id, action, entity_type, entity_id, after)
  values (v_uid, 'redeem_training_code', 'training_assignment', v_assignment.id::text, jsonb_build_object('code_id', v_code.id));

  return jsonb_build_object(
    'assignment_id', v_assignment.id,
    'program_id', v_assignment.program_id,
    'program_version_id', v_assignment.program_version_id,
    'program_name', v_program.name
  );
end $$;

revoke all on function public.redeem_training_code(text) from public;
grant execute on function public.redeem_training_code(text) to authenticated, service_role;

create or replace function public.revoke_training_code(p_code_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_code private.training_codes;
  v_assignment public.training_assignments;
begin
  if v_uid is null or not private.staff_can_manage_codes() then raise exception 'Sem permissão.'; end if;
  select * into v_code from private.training_codes where id = p_code_id for update;
  if not found then raise exception 'Código não encontrado.'; end if;
  select * into v_assignment from public.training_assignments where id = v_code.assignment_id;
  if not (
    private.is_owner()
    or v_code.created_by = v_uid
    or (v_assignment.student_id is not null and private.coach_linked(v_uid, v_assignment.student_id))
  ) then
    raise exception 'Sem permissão para revogar este código.';
  end if;
  update private.training_codes set revoked_at = coalesce(revoked_at, now()), revoked_by = v_uid where id = p_code_id;
  insert into public.audit_log(actor_id, action, entity_type, entity_id) values (v_uid, 'revoke_training_code', 'training_code', p_code_id::text);
end $$;

revoke all on function public.revoke_training_code(uuid) from public;
grant execute on function public.revoke_training_code(uuid) to authenticated, service_role;

create or replace function public.revoke_training_assignment(p_assignment_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment public.training_assignments;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  select * into v_assignment from public.training_assignments where id = p_assignment_id for update;
  if not found then raise exception 'Atribuição não encontrada.'; end if;
  if not (
    private.is_owner()
    or (
      private.coach_has('can_manage_codes')
      and (v_assignment.created_by = v_uid or (v_assignment.student_id is not null and private.coach_linked(v_uid, v_assignment.student_id)))
    )
  ) then
    raise exception 'Sem permissão para revogar esta atribuição.';
  end if;
  if v_assignment.status in ('completed', 'replaced', 'cancelled') then
    raise exception 'Esta atribuição não pode mais ser revogada.';
  end if;
  update public.training_assignments set status = 'revoked', revoked_at = now(), updated_at = now() where id = p_assignment_id;
  update private.training_codes set revoked_at = coalesce(revoked_at, now()), revoked_by = v_uid where assignment_id = p_assignment_id and revoked_at is null;
  if v_assignment.student_id is not null then
    insert into public.notifications(user_id, type, title, body, data)
    values (v_assignment.student_id, 'assignment', 'Acesso ao treino revogado', coalesce(p_reason, 'Fale com seu treinador para mais informações.'), jsonb_build_object('assignment_id', p_assignment_id));
  end if;
  insert into public.audit_log(actor_id, action, entity_type, entity_id, after) values (v_uid, 'revoke_training_assignment', 'training_assignment', p_assignment_id::text, jsonb_build_object('reason', p_reason));
end $$;

revoke all on function public.revoke_training_assignment(uuid, text) from public;
grant execute on function public.revoke_training_assignment(uuid, text) to authenticated, service_role;

create or replace function public.admin_list_training_codes()
returns table (
  id uuid, assignment_id uuid, program_id uuid, program_name text, student_id uuid, student_name text,
  code_prefix text, note text, status text, max_redemptions integer, redemption_count integer,
  expires_at timestamptz, revoked_at timestamptz, created_at timestamptz, created_by uuid
) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can_manage_codes() then raise exception 'Sem permissão.'; end if;
  return query
  select c.id, c.assignment_id, a.program_id, p.name, a.student_id, pr.full_name,
         c.code_prefix, c.note,
         case
           when c.revoked_at is not null then 'revogado'
           when a.status = 'cancelled' then 'cancelado'
           when c.expires_at is not null and c.expires_at <= now() then 'expirado'
           when c.redemption_count >= c.max_redemptions then 'resgatado'
           else 'ativo'
         end,
         c.max_redemptions, c.redemption_count, c.expires_at, c.revoked_at, c.created_at, c.created_by
  from private.training_codes c
  join public.training_assignments a on a.id = c.assignment_id
  join public.workout_programs p on p.id = a.program_id
  left join public.profiles pr on pr.id = a.student_id
  where private.is_owner()
     or c.created_by = auth.uid()
     or (a.student_id is not null and private.coach_linked(auth.uid(), a.student_id))
  order by c.created_at desc;
end $$;

revoke all on function public.admin_list_training_codes() from public;
grant execute on function public.admin_list_training_codes() to authenticated, service_role;

create or replace function private.expire_training_assignments()
returns void language sql security definer set search_path = '' as $$
  update public.training_assignments
  set status = 'expired', updated_at = now()
  where status in ('active', 'paused', 'pending') and end_date is not null and end_date < current_date;
$$;
revoke all on function private.expire_training_assignments() from public;
