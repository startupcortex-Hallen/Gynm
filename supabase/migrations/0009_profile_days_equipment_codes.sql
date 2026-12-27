-- 0009: data por dia de treino, destinatário (nome + número) nos códigos e kit 3D nos aparelhos

-- 1) Data agendada de cada dia de treino (definida pelo treinador)
alter table public.workout_program_days add column if not exists scheduled_date date;

create or replace function public.save_workout_program(
  p_program_id uuid, p_payload jsonb, p_publish boolean default false, p_student_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_program public.workout_programs;
  v_version public.workout_program_versions;
  v_version_id uuid;
  v_version_no integer;
  v_status text;
  v_week jsonb;
  v_day jsonb;
  v_block jsonb;
  v_ex jsonb;
  v_cardio jsonb;
  v_meso_map jsonb := '{}'::jsonb;
  v_meso_id uuid;
  v_micro_id uuid;
  v_day_id uuid;
  v_block_id uuid;
  v_week_idx integer := 0;
  v_day_idx integer := 0;
  v_block_idx integer := 0;
  v_ex_idx integer := 0;
  v_cardio_idx integer := 0;
  v_meso_pos integer;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  if p_payload is null or jsonb_typeof(p_payload -> 'microcycles') is distinct from 'array' or jsonb_array_length(p_payload -> 'microcycles') = 0 then
    raise exception 'Adicione ao menos uma semana ao treino.';
  end if;
  if coalesce(trim(p_payload ->> 'name'), '') = '' then raise exception 'Informe o nome do treino.'; end if;

  if p_program_id is null then
    if not (private.is_owner() or private.coach_has('can_create_programs')) then
      raise exception 'Sem permissão para criar treinos.';
    end if;
    if p_student_id is not null and not private.is_owner() and not private.coach_linked(v_uid, p_student_id) then
      raise exception 'Treinador só pode criar treinos para alunos vinculados.';
    end if;
    insert into public.workout_programs(name, objective, description, level, student_id, status, created_by)
    values (
      trim(p_payload ->> 'name'), nullif(p_payload ->> 'objective', ''), nullif(p_payload ->> 'description', ''),
      coalesce(nullif(p_payload ->> 'level', '')::public.difficulty_level, 'beginner'), p_student_id, 'draft', v_uid
    ) returning * into v_program;
    select coalesce(max(version_no), 0) + 1 into v_version_no from public.workout_program_versions where program_id = v_program.id;
    insert into public.workout_program_versions(program_id, version_no, status, change_summary, frequency_per_week, duration_weeks, estimated_duration_min, created_by)
    values (
      v_program.id, v_version_no, 'draft', nullif(p_payload ->> 'change_summary', ''),
      coalesce(nullif(p_payload ->> 'frequency_per_week', '')::int, 3),
      greatest(1, least(52, coalesce(nullif(p_payload ->> 'duration_weeks', '')::int, jsonb_array_length(p_payload -> 'microcycles')))),
      coalesce(nullif(p_payload ->> 'estimated_duration_min', '')::int, 45), v_uid
    ) returning * into v_version;
    v_version_id := v_version.id;
  else
    select * into v_program from public.workout_programs where id = p_program_id for update;
    if not found then raise exception 'Treino não encontrado.'; end if;
    if not (private.is_owner() or (private.coach_has('can_edit_programs') and v_program.created_by = v_uid)) then
      raise exception 'Sem permissão para editar este treino.';
    end if;
    if v_program.archived_at is not null then raise exception 'Este treino está arquivado.'; end if;
    update public.workout_programs
    set name = trim(p_payload ->> 'name'),
        objective = nullif(p_payload ->> 'objective', ''),
        description = nullif(p_payload ->> 'description', ''),
        level = coalesce(nullif(p_payload ->> 'level', '')::public.difficulty_level, level),
        updated_at = now()
    where id = v_program.id returning * into v_program;

    select * into v_version from public.workout_program_versions
    where program_id = v_program.id and status = 'draft' order by version_no desc limit 1 for update;
    if found then
      v_version_id := v_version.id;
      update public.workout_program_versions
      set change_summary = nullif(p_payload ->> 'change_summary', ''), frequency_per_week = coalesce(nullif(p_payload ->> 'frequency_per_week', '')::int, 3),
          duration_weeks = greatest(1, least(52, coalesce(nullif(p_payload ->> 'duration_weeks', '')::int, jsonb_array_length(p_payload -> 'microcycles')))),
          estimated_duration_min = coalesce(nullif(p_payload ->> 'estimated_duration_min', '')::int, 45)
      where id = v_version_id;
      delete from public.cardio_programs where version_id = v_version_id;
      delete from public.training_mesocycles where version_id = v_version_id;
      delete from public.training_microcycles where version_id = v_version_id;
    else
      select coalesce(max(version_no), 0) + 1 into v_version_no from public.workout_program_versions where program_id = v_program.id;
      insert into public.workout_program_versions(program_id, version_no, status, change_summary, frequency_per_week, duration_weeks, estimated_duration_min, based_on_version_id, created_by)
      values (
        v_program.id, v_version_no, 'draft', nullif(p_payload ->> 'change_summary', ''),
        coalesce(nullif(p_payload ->> 'frequency_per_week', '')::int, 3),
        greatest(1, least(52, coalesce(nullif(p_payload ->> 'duration_weeks', '')::int, jsonb_array_length(p_payload -> 'microcycles')))),
        coalesce(nullif(p_payload ->> 'estimated_duration_min', '')::int, 45), v_program.current_version_id, v_uid
      ) returning * into v_version;
      v_version_id := v_version.id;
    end if;
  end if;

  for v_week in select value from jsonb_array_elements(p_payload -> 'microcycles') loop
    v_week_idx := v_week_idx + 1;
    v_meso_pos := coalesce(nullif(v_week ->> 'mesocycle_position', '')::int, 1);
    if v_meso_map ? (v_meso_pos::text) then
      v_meso_id := (v_meso_map ->> (v_meso_pos::text))::uuid;
      update public.training_mesocycles
      set end_week = greatest(end_week, coalesce(nullif(v_week ->> 'mesocycle_end_week', '')::int, v_week_idx))
      where id = v_meso_id;
    else
      insert into public.training_mesocycles(version_id, position, name, focus, start_week, end_week, notes)
      values (
        v_version_id, v_meso_pos,
        coalesce(nullif(trim(v_week ->> 'mesocycle_name'), ''), 'Mesociclo ' || v_meso_pos),
        nullif(v_week ->> 'mesocycle_focus', ''),
        coalesce(nullif(v_week ->> 'mesocycle_start_week', '')::int, v_week_idx),
        coalesce(nullif(v_week ->> 'mesocycle_end_week', '')::int, v_week_idx), null
      ) returning id into v_meso_id;
      v_meso_map := v_meso_map || jsonb_build_object(v_meso_pos::text, v_meso_id::text);
    end if;

    insert into public.training_microcycles(version_id, mesocycle_id, week_number, label, is_deload, volume_multiplier, intensity_multiplier, notes)
    values (
      v_version_id, v_meso_id, v_week_idx,
      coalesce(nullif(trim(v_week ->> 'label'), ''), 'Semana ' || v_week_idx),
      coalesce((v_week ->> 'is_deload')::boolean, false),
      coalesce(nullif(v_week ->> 'volume_multiplier', '')::numeric, 1),
      coalesce(nullif(v_week ->> 'intensity_multiplier', '')::numeric, 1),
      nullif(v_week ->> 'notes', '')
    ) returning id into v_micro_id;

    v_day_idx := 0;
    for v_day in select value from jsonb_array_elements(coalesce(v_week -> 'days', '[]'::jsonb)) loop
      v_day_idx := v_day_idx + 1;
      insert into public.workout_program_days(microcycle_id, weekday, scheduled_date, position, label, title, focus, estimated_duration_min)
      values (
        v_micro_id, nullif(v_day ->> 'weekday', '')::int, nullif(v_day ->> 'scheduled_date', '')::date, v_day_idx - 1,
        coalesce(nullif(trim(v_day ->> 'label'), ''), chr(64 + least(v_day_idx, 26))),
        coalesce(nullif(trim(v_day ->> 'title'), ''), 'Treino ' || v_day_idx),
        nullif(v_day ->> 'focus', ''), nullif(v_day ->> 'estimated_duration_min', '')::int
      ) returning id into v_day_id;

      v_block_idx := 0;
      for v_block in select value from jsonb_array_elements(coalesce(v_day -> 'blocks', '[]'::jsonb)) loop
        v_block_idx := v_block_idx + 1;
        insert into public.workout_program_blocks(day_id, position, block_type, group_key, method_id, rounds, rest_sec, label)
        values (
          v_day_id, v_block_idx - 1, coalesce(nullif(v_block ->> 'block_type', ''), 'main'),
          nullif(v_block ->> 'group_key', ''), nullif(v_block ->> 'method_id', '')::uuid,
          greatest(1, least(20, coalesce(nullif(v_block ->> 'rounds', '')::int, 1))),
          greatest(0, least(900, coalesce(nullif(v_block ->> 'rest_sec', '')::int, 60))),
          nullif(v_block ->> 'label', '')
        ) returning id into v_block_id;

        v_ex_idx := 0;
        for v_ex in select value from jsonb_array_elements(coalesce(v_block -> 'exercises', '[]'::jsonb)) loop
          v_ex_idx := v_ex_idx + 1;
          insert into public.workout_program_exercises(
            block_id, position, exercise_id, equipment_id, sets, reps_min, reps_max, load_mode, load_kg,
            intensity_pct, rpe_target, rest_sec, tempo, duration_sec, notes, substitution_allowed, progression_rule
          ) values (
            v_block_id, v_ex_idx - 1, (v_ex ->> 'exercise_id')::uuid, nullif(v_ex ->> 'equipment_id', '')::uuid,
            greatest(1, least(20, coalesce(nullif(v_ex ->> 'sets', '')::int, 3))),
            greatest(1, coalesce(nullif(v_ex ->> 'reps_min', '')::int, 8)),
            greatest(1, coalesce(nullif(v_ex ->> 'reps_max', '')::int, 12)),
            coalesce(nullif(v_ex ->> 'load_mode', ''), 'kg'),
            nullif(v_ex ->> 'load_kg', '')::numeric, nullif(v_ex ->> 'intensity_pct', '')::numeric,
            nullif(v_ex ->> 'rpe_target', '')::numeric,
            greatest(0, least(900, coalesce(nullif(v_ex ->> 'rest_sec', '')::int, 90))),
            nullif(v_ex ->> 'tempo', ''), nullif(v_ex ->> 'duration_sec', '')::int, nullif(v_ex ->> 'notes', ''),
            coalesce((v_ex ->> 'substitution_allowed')::boolean, true), coalesce(v_ex -> 'progression_rule', '{}'::jsonb)
          );
        end loop;
      end loop;

      v_cardio_idx := 0;
      for v_cardio in select value from jsonb_array_elements(coalesce(v_day -> 'cardio_programs', '[]'::jsonb)) loop
        v_cardio_idx := v_cardio_idx + 1;
        insert into public.cardio_programs(version_id, day_id, position, modality, title, description, duration_min, distance_km, target_zone, target_hr_min, target_hr_max, intervals, notes)
        values (
          v_version_id, v_day_id, v_cardio_idx - 1, v_cardio ->> 'modality',
          coalesce(nullif(trim(v_cardio ->> 'title'), ''), 'Cardio'), nullif(v_cardio ->> 'description', ''),
          nullif(v_cardio ->> 'duration_min', '')::int, nullif(v_cardio ->> 'distance_km', '')::numeric,
          nullif(v_cardio ->> 'target_zone', ''), nullif(v_cardio ->> 'target_hr_min', '')::int, nullif(v_cardio ->> 'target_hr_max', '')::int,
          coalesce(v_cardio -> 'intervals', '[]'::jsonb), nullif(v_cardio ->> 'notes', '')
        );
      end loop;
    end loop;
  end loop;

  if p_publish then
    perform private.publish_program_version_internal(v_program.id, v_version_id, p_payload ->> 'change_summary', v_uid);
  end if;
  select status into v_status from public.workout_program_versions where id = v_version_id;

  return jsonb_build_object('program_id', v_program.id, 'version_id', v_version_id, 'published', p_publish, 'version_status', v_status);
end $$;

revoke all on function public.save_workout_program(uuid, jsonb, boolean, uuid) from public;
grant execute on function public.save_workout_program(uuid, jsonb, boolean, uuid) to authenticated, service_role;

-- 2) Códigos com destinatário: nome e número informados pelo instrutor
alter table private.training_codes add column if not exists recipient_name text;
alter table private.training_codes add column if not exists recipient_phone text;

create or replace function private.normalize_person_name(p_value text)
returns text language sql immutable as $$
  select trim(regexp_replace(
    lower(translate(coalesce(p_value, ''),
      'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
      'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')),
    '\s+', ' ', 'g'));
$$;

create or replace function private.normalize_phone_digits(p_value text)
returns text language sql immutable as $$
  select regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g');
$$;

create or replace function private.names_match(p_provided text, p_stored text)
returns boolean language sql immutable as $$
  with a as (select private.normalize_person_name(p_provided) as v), b as (select private.normalize_person_name(p_stored) as v)
  select case
    when a.v = '' or b.v = '' then false
    when a.v = b.v then true
    when char_length(a.v) <= char_length(b.v) then char_length(a.v) >= 3 and position(a.v in b.v) > 0
    else char_length(b.v) >= 3 and position(b.v in a.v) > 0
  end from a, b;
$$;

create or replace function private.phones_match(p_provided text, p_stored text)
returns boolean language sql immutable as $$
  with a as (select private.normalize_phone_digits(p_provided) as v), b as (select private.normalize_phone_digits(p_stored) as v)
  select case
    when a.v = '' or b.v = '' then false
    when a.v = b.v then true
    when char_length(a.v) >= 9 and char_length(b.v) >= 9 and right(a.v, 9) = right(b.v, 9) then true
    when char_length(a.v) >= 8 and char_length(b.v) >= 8 and right(a.v, 8) = right(b.v, 8) then true
    else false
  end from a, b;
$$;

drop function if exists public.create_training_code(uuid, timestamptz, text);
create function public.create_training_code(
  p_assignment_id uuid,
  p_expires_at timestamptz default null,
  p_note text default null,
  p_recipient_name text default null,
  p_recipient_phone text default null
) returns table(code_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment public.training_assignments;
  v_code text;
  v_id uuid;
  v_attempt integer := 0;
  v_phone text := nullif(private.normalize_phone_digits(p_recipient_phone), '');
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
  if v_phone is not null and char_length(v_phone) < 8 then
    raise exception 'Informe um número de telefone válido com DDD.';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := private.random_training_code();
    begin
      insert into private.training_codes(assignment_id, code_hash, code_prefix, note, expires_at, created_by, recipient_name, recipient_phone)
      values (
        p_assignment_id, private.hash_training_code(v_code), right(v_code, 4), nullif(trim(p_note), ''), p_expires_at, v_uid,
        nullif(trim(coalesce(p_recipient_name, '')), ''), v_phone
      )
      returning id into v_id;
      exit;
    exception when unique_violation then
      if v_attempt >= 8 then raise exception 'Não foi possível gerar um código único.'; end if;
    end;
  end loop;

  insert into public.audit_log(actor_id, action, entity_type, entity_id, after)
  values (v_uid, 'create_training_code', 'training_code', v_id::text, jsonb_build_object('assignment_id', p_assignment_id, 'expires_at', p_expires_at, 'recipient_name', nullif(trim(coalesce(p_recipient_name, '')), '')));

  return query select v_id, v_code, p_expires_at;
end $$;

revoke all on function public.create_training_code(uuid, timestamptz, text, text, text) from public;
grant execute on function public.create_training_code(uuid, timestamptz, text, text, text) to authenticated, service_role;

drop function if exists public.redeem_training_code(text);
create function public.redeem_training_code(
  p_code text,
  p_name text default null,
  p_phone text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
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

  if v_code.recipient_name is not null or v_code.recipient_phone is not null then
    if coalesce(trim(coalesce(p_name, '')), '') = '' or coalesce(private.normalize_phone_digits(p_phone), '') = '' then
      raise exception 'Informe seu nome e número de telefone para resgatar este código.';
    end if;
    if (v_code.recipient_name is not null and not private.names_match(p_name, v_code.recipient_name))
       or (v_code.recipient_phone is not null and not private.phones_match(p_phone, v_code.recipient_phone)) then
      raise exception 'Nome ou número não conferem com este código.';
    end if;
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

  update public.profiles
  set phone = coalesce(nullif(trim(phone), ''), nullif(trim(coalesce(p_phone, '')), ''))
  where id = v_uid and (phone is null or trim(phone) = '');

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

revoke all on function public.redeem_training_code(text, text, text) from public;
grant execute on function public.redeem_training_code(text, text, text) to authenticated, service_role;

drop function if exists public.admin_list_training_codes();
create function public.admin_list_training_codes()
returns table (
  id uuid, assignment_id uuid, program_id uuid, program_name text, student_id uuid, student_name text,
  code_prefix text, note text, status text, max_redemptions integer, redemption_count integer,
  expires_at timestamptz, revoked_at timestamptz, created_at timestamptz, created_by uuid,
  recipient_name text, recipient_phone text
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
         c.max_redemptions, c.redemption_count, c.expires_at, c.revoked_at, c.created_at, c.created_by,
         c.recipient_name, c.recipient_phone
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

-- 3) Kit 3D: cada aparelho do catálogo inicial recebe um ícone que representa a máquina
update public.equipment e
set illustration_key = m.kit_key
from (values
  ('Supino máquina', 'chest-press'),
  ('Chest press', 'chest-press'),
  ('Peck deck', 'pec-deck'),
  ('Puxada alta', 'lat-pulldown'),
  ('Remada articulada', 'row-machine'),
  ('Remada baixa', 'cable-row'),
  ('Pullover', 'pullover-machine'),
  ('Desenvolvimento de ombros', 'shoulder-press'),
  ('Elevação lateral máquina', 'lateral-raise'),
  ('Cadeira extensora', 'leg-extension'),
  ('Mesa flexora', 'leg-curl'),
  ('Cadeira flexora', 'leg-curl'),
  ('Leg press 45°', 'leg-press'),
  ('Leg press horizontal', 'leg-press'),
  ('Hack squat', 'hack-squat'),
  ('Smith machine', 'smith-machine'),
  ('Panturrilha máquina', 'calf-raise'),
  ('Abdutora', 'hip-abductor'),
  ('Adutora', 'hip-adductor'),
  ('Glúteo máquina', 'glute-machine'),
  ('Máquina de abdominal', 'ab-machine'),
  ('Máquina guiada (genérica)', 'weight-stack-machine'),
  ('Halteres', 'dumbbells'),
  ('Dumbbells ajustáveis', 'dumbbells'),
  ('Barras retas', 'barbell'),
  ('Barras W', 'barbell'),
  ('Anilhas', 'weight-plate'),
  ('Kettlebells', 'kettlebell'),
  ('Rack de agachamento', 'squat-rack'),
  ('Banco', 'bench'),
  ('Cross over', 'cable-crossover'),
  ('Polia alta', 'cable-tower'),
  ('Polia baixa', 'cable-tower'),
  ('Polia ajustável', 'cable-tower'),
  ('Puxadores', 'cable-tower'),
  ('Corda', 'cable-tower'),
  ('Barra V', 'cable-tower'),
  ('Barra reta (cabo)', 'cable-tower'),
  ('Pegadores individuais', 'cable-tower'),
  ('TRX', 'suspension'),
  ('Elásticos', 'resistance-band'),
  ('Mini bands', 'resistance-band'),
  ('Bosu', 'bosu'),
  ('Medicine ball', 'medicine-ball'),
  ('Caixa pliométrica', 'plyo-box'),
  ('Corda naval', 'battle-rope'),
  ('Roda abdominal', 'ab-wheel'),
  ('Bola suíça', 'swiss-ball'),
  ('Rolo miofascial', 'foam-roller'),
  ('Trenó', 'sled'),
  ('Cinto de carga', 'dip-belt'),
  ('Disco deslizante', 'slider'),
  ('Rolo de punho', 'wrist-roller'),
  ('Esteira', 'treadmill'),
  ('Bicicleta ergométrica', 'bike'),
  ('Bicicleta horizontal', 'bike'),
  ('Elíptico', 'elliptical'),
  ('Escada ergométrica', 'stair-climber'),
  ('Remo ergométrico', 'rower'),
  ('Air bike', 'air-bike'),
  ('Barra fixa', 'pullup-bar'),
  ('Paralelas', 'dip-station'),
  ('Barras de apoio', 'pushup-bars'),
  ('Colchonete', 'mat'),
  ('Peso corporal', 'bodyweight'),
  ('Cadeira', 'chair'),
  ('Parede', 'wall')
) as m(equip_name, kit_key)
where e.name = m.equip_name;

update public.equipment
set illustration_key = case illustration_key
  when 'equipment-machine' then 'weight-stack-machine'
  when 'equipment-dumbbell' then 'dumbbells'
  when 'equipment-barbell' then 'barbell'
  when 'equipment-cable' then 'cable-tower'
  when 'equipment-cardio' then 'treadmill'
  when 'equipment-bike' then 'bike'
  when 'equipment-functional' then 'resistance-band'
  when 'equipment-bodyweight' then 'bodyweight'
  when 'equipment-accessory' then 'mat'
  when 'equipment-roller' then 'foam-roller'
  when 'equipment-band' then 'resistance-band'
  when 'equipment-rower' then 'rower'
  when 'equipment-airbike' then 'air-bike'
  when 'equipment-stairs' then 'stair-climber'
  when 'equipment-treadmill' then 'treadmill'
  when 'equipment-elliptical' then 'elliptical'
  when 'equipment-chair' then 'chair'
  when 'equipment-wall' then 'wall'
  when 'equipment-mat' then 'mat'
  when 'equipment-pullup' then 'pullup-bar'
  when 'equipment-dip' then 'dip-station'
  when 'equipment-pushup' then 'pushup-bars'
  when 'equipment-slider' then 'slider'
  when 'equipment-suspension' then 'suspension'
  when 'equipment-weight-plate' then 'weight-plate'
  when 'equipment-bosu' then 'bosu'
  when 'equipment-rack' then 'squat-rack'
  when 'equipment-bench' then 'bench'
  when 'equipment-kettlebell' then 'kettlebell'
  when 'equipment-medicine-ball' then 'medicine-ball'
  when 'equipment-ball' then 'swiss-ball'
  when 'equipment-sled' then 'sled'
  when 'equipment-belt' then 'dip-belt'
  when 'equipment-box' then 'plyo-box'
  when 'equipment-rope' then 'battle-rope'
  when 'equipment-wheel' then 'ab-wheel'
  else 'weight-stack-machine'
end
where illustration_key like 'equipment-%';

update public.equipment
set illustration_key = 'weight-stack-machine'
where illustration_key is null or trim(illustration_key) = '';
