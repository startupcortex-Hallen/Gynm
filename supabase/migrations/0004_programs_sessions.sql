create or replace function private.publish_program_version_internal(
  p_program_id uuid, p_version_id uuid, p_summary text, p_actor uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_version public.workout_program_versions;
  v_program public.workout_programs;
  v_assignment public.training_assignments;
  v_has_content boolean;
begin
  select * into v_version from public.workout_program_versions where id = p_version_id for update;
  if not found then raise exception 'Versão não encontrada.'; end if;
  select * into v_program from public.workout_programs where id = p_program_id for update;
  if not found then raise exception 'Treino não encontrado.'; end if;
  if v_version.program_id <> v_program.id then raise exception 'Versão não pertence ao treino.'; end if;
  if v_version.status <> 'draft' then raise exception 'Somente versões em rascunho podem ser publicadas.'; end if;

  select exists (
    select 1 from public.workout_program_exercises pe
    join public.workout_program_blocks pb on pb.id = pe.block_id
    join public.workout_program_days pd on pd.id = pb.day_id
    join public.training_microcycles tm on tm.id = pd.microcycle_id
    where tm.version_id = p_version_id
    union all
    select 1 from public.cardio_programs cp where cp.version_id = p_version_id
  ) into v_has_content;
  if not v_has_content then
    raise exception 'Adicione ao menos um exercício ou sessão de cardio antes de publicar.';
  end if;

  update public.workout_program_versions
  set status = 'superseded'
  where program_id = p_program_id and status = 'published' and id <> p_version_id;

  update public.workout_program_versions
  set status = 'published', published_at = now(), published_by = p_actor,
      change_summary = coalesce(nullif(trim(p_summary), ''), change_summary, 'Nova versão publicada')
  where id = p_version_id;

  update public.workout_programs
  set current_version_id = p_version_id, status = 'published', updated_at = now()
  where id = p_program_id;

  for v_assignment in
    select * from public.training_assignments
    where program_id = p_program_id and status in ('pending', 'active', 'paused')
    for update
  loop
    if v_assignment.status = 'pending' then
      update public.training_assignments set program_version_id = p_version_id, pending_version_id = null, updated_at = now() where id = v_assignment.id;
    elsif v_assignment.update_policy = 'immediate' then
      update public.training_assignments set program_version_id = p_version_id, pending_version_id = null, updated_at = now() where id = v_assignment.id;
      if v_assignment.student_id is not null then
        insert into public.notifications(user_id, type, title, body, data)
        values (v_assignment.student_id, 'program_update', 'Seu treino foi atualizado', 'A nova versão do planejamento já está disponível em Meu Treino.',
          jsonb_build_object('assignment_id', v_assignment.id, 'program_id', p_program_id, 'version_id', p_version_id));
      end if;
    else
      update public.training_assignments set pending_version_id = p_version_id, updated_at = now() where id = v_assignment.id;
      if v_assignment.student_id is not null then
        insert into public.notifications(user_id, type, title, body, data)
        values (v_assignment.student_id, 'program_update', 'Atualização de treino disponível', 'Seu treinador publicou uma nova versão. Confirme em Meu Treino para aplicá-la.',
          jsonb_build_object('assignment_id', v_assignment.id, 'program_id', p_program_id, 'version_id', p_version_id, 'requires_confirmation', true));
      end if;
    end if;
  end loop;

  insert into public.audit_log(actor_id, action, entity_type, entity_id, after)
  values (p_actor, 'publish_program_version', 'workout_program_version', p_version_id::text,
    jsonb_build_object('program_id', p_program_id, 'summary', p_summary));
end $$;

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
      insert into public.workout_program_days(microcycle_id, weekday, position, label, title, focus, estimated_duration_min)
      values (
        v_micro_id, nullif(v_day ->> 'weekday', '')::int, v_day_idx - 1,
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

create or replace function public.publish_program_version(p_version_id uuid, p_change_summary text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_version public.workout_program_versions;
  v_program public.workout_programs;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  select * into v_version from public.workout_program_versions where id = p_version_id;
  if not found then raise exception 'Versão não encontrada.'; end if;
  select * into v_program from public.workout_programs where id = v_version.program_id;
  if not (private.is_owner() or (private.coach_has('can_edit_programs') and v_program.created_by = v_uid)) then
    raise exception 'Sem permissão para publicar este treino.';
  end if;
  perform private.publish_program_version_internal(v_program.id, p_version_id, p_change_summary, v_uid);
  return jsonb_build_object('program_id', v_program.id, 'version_id', p_version_id, 'status', 'published');
end $$;

revoke all on function public.publish_program_version(uuid, text) from public;
grant execute on function public.publish_program_version(uuid, text) to authenticated, service_role;

create or replace function public.respond_program_update(p_assignment_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment public.training_assignments;
  v_version_id uuid;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  select * into v_assignment from public.training_assignments where id = p_assignment_id and student_id = v_uid for update;
  if not found then raise exception 'Atribuição não encontrada.'; end if;
  if v_assignment.pending_version_id is null then raise exception 'Não há atualização pendente.'; end if;
  v_version_id := v_assignment.pending_version_id;
  if p_accept then
    update public.training_assignments
    set program_version_id = v_version_id, pending_version_id = null, updated_at = now()
    where id = p_assignment_id;
  else
    update public.training_assignments set pending_version_id = null, updated_at = now() where id = p_assignment_id;
  end if;
  if v_assignment.created_by is not null then
    insert into public.notifications(user_id, type, title, body, data)
    values (
      v_assignment.created_by, 'program_update_response',
      case when p_accept then 'Atualização aceita pelo aluno' else 'Atualização recusada pelo aluno' end,
      case when p_accept then 'O aluno confirmou a nova versão do treino.' else 'O aluno optou por continuar na versão atual.' end,
      jsonb_build_object('assignment_id', p_assignment_id, 'accepted', p_accept)
    );
  end if;
  return jsonb_build_object('assignment_id', p_assignment_id, 'accepted', p_accept, 'program_version_id', case when p_accept then v_version_id else v_assignment.program_version_id end);
end $$;

revoke all on function public.respond_program_update(uuid, boolean) from public;
grant execute on function public.respond_program_update(uuid, boolean) to authenticated, service_role;

create or replace function public.start_workout_session(
  p_assignment_id uuid, p_microcycle_id uuid, p_day_id uuid, p_client_uuid uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment public.training_assignments;
  v_session public.workout_sessions;
  v_day public.workout_program_days;
  v_result jsonb;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;

  select * into v_session from public.workout_sessions where client_uuid = p_client_uuid and student_id = v_uid;
  if found then
    select jsonb_build_object('session', to_jsonb(v_session), 'exercises', coalesce(jsonb_agg(to_jsonb(se) order by se.position), '[]'::jsonb))
    into v_result
    from public.workout_session_exercises se where se.session_id = v_session.id;
    return v_result;
  end if;
  if exists (select 1 from public.workout_sessions where client_uuid = p_client_uuid) then
    raise exception 'Identificador de sessão já utilizado.';
  end if;

  select * into v_assignment from public.training_assignments
  where id = p_assignment_id and student_id = v_uid and status = 'active' for share;
  if not found then raise exception 'Nenhum treino ativo encontrado para esta atribuição.'; end if;
  if v_assignment.start_date is not null and v_assignment.start_date > current_date then
    raise exception 'Este treino ainda não está dentro do período de início.';
  end if;
  if v_assignment.end_date is not null and v_assignment.end_date < current_date then
    raise exception 'Este treino expirou.';
  end if;

  select * into v_day from public.workout_program_days where id = p_day_id;
  if not found then raise exception 'Dia de treino não encontrado.'; end if;
  if not exists (
    select 1 from public.training_microcycles tm
    where tm.id = v_day.microcycle_id and tm.id = p_microcycle_id and tm.version_id = v_assignment.program_version_id
  ) then
    raise exception 'Dia de treino não pertence à versão ativa.';
  end if;

  insert into public.workout_sessions(client_uuid, student_id, assignment_id, program_version_id, microcycle_id, program_day_id, day_title)
  values (p_client_uuid, v_uid, v_assignment.id, v_assignment.program_version_id, p_microcycle_id, p_day_id, v_day.title)
  returning * into v_session;

  insert into public.workout_session_exercises(client_uuid, session_id, program_exercise_id, exercise_id, equipment_id, position, planned, status)
  select
    md5(v_session.id::text || ':' || pe.id::text)::uuid,
    v_session.id, pe.id, pe.exercise_id, pe.equipment_id,
    (row_number() over (order by pb.position, pe.position))::int,
    jsonb_build_object(
      'sets', pe.sets, 'reps_min', pe.reps_min, 'reps_max', pe.reps_max, 'load_mode', pe.load_mode,
      'load_kg', pe.load_kg, 'intensity_pct', pe.intensity_pct, 'rpe_target', pe.rpe_target, 'rest_sec', pe.rest_sec,
      'tempo', pe.tempo, 'duration_sec', pe.duration_sec, 'notes', pe.notes, 'substitution_allowed', pe.substitution_allowed,
      'block_type', pb.block_type, 'block_label', pb.label, 'block_position', pb.position, 'group_key', pb.group_key,
      'rounds', pb.rounds, 'block_rest_sec', pb.rest_sec, 'method_id', pb.method_id
    ),
    'pending'
  from public.workout_program_exercises pe
  join public.workout_program_blocks pb on pb.id = pe.block_id
  where pb.day_id = p_day_id
  order by pb.position, pe.position;

  select jsonb_build_object('session', to_jsonb(v_session), 'exercises', coalesce(jsonb_agg(to_jsonb(se) order by se.position), '[]'::jsonb))
  into v_result
  from public.workout_session_exercises se where se.session_id = v_session.id;
  return v_result;
end $$;

revoke all on function public.start_workout_session(uuid, uuid, uuid, uuid) from public;
grant execute on function public.start_workout_session(uuid, uuid, uuid, uuid) to authenticated, service_role;

create or replace function public.finish_workout_session(p_session_id uuid, p_notes text default null, p_perceived_effort integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_session public.workout_sessions;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  if p_perceived_effort is not null and (p_perceived_effort < 1 or p_perceived_effort > 10) then raise exception 'Esforço percebido deve estar entre 1 e 10.'; end if;
  update public.workout_sessions
  set status = 'completed', ended_at = coalesce(ended_at, now()), notes = coalesce(p_notes, notes),
      perceived_effort = coalesce(p_perceived_effort, perceived_effort)
  where id = p_session_id and student_id = v_uid and status in ('in_progress', 'paused')
  returning * into v_session;
  if not found then raise exception 'Sessão não encontrada ou já finalizada.'; end if;
  return jsonb_build_object('session_id', v_session.id, 'status', v_session.status, 'ended_at', v_session.ended_at);
end $$;

revoke all on function public.finish_workout_session(uuid, text, integer) from public;
grant execute on function public.finish_workout_session(uuid, text, integer) to authenticated, service_role;
