create or replace function private.refresh_personal_records(p_student uuid, p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_exercise uuid;
  v_set record;
  v_record public.personal_records;
begin
  for v_exercise in
    select distinct se.exercise_id
    from public.workout_sets s
    join public.workout_session_exercises se on se.id = s.session_exercise_id
    where se.session_id = p_session and s.completed and not s.is_warmup
  loop
    select s.id, s.load_kg as value, s.reps, coalesce(s.completed_at, s.created_at) as achieved
    into v_set
    from public.workout_sets s
    join public.workout_session_exercises se on se.id = s.session_exercise_id
    where se.session_id = p_session and se.exercise_id = v_exercise and s.completed and not s.is_warmup
      and s.load_kg > 0 and coalesce(s.reps, 0) > 0
    order by s.load_kg desc, s.reps desc, s.completed_at desc nulls last
    limit 1;
    if found then
      select * into v_record from public.personal_records
      where student_id = p_student and exercise_id = v_exercise and record_type = 'max_weight' and is_current;
      if v_record.id is null or v_set.value > v_record.value then
        update public.personal_records set is_current = false
        where student_id = p_student and exercise_id = v_exercise and record_type = 'max_weight' and is_current;
        insert into public.personal_records(student_id, exercise_id, session_id, set_id, record_type, value, weight_kg, reps, achieved_at, is_current)
        values (p_student, v_exercise, p_session, v_set.id, 'max_weight', v_set.value, v_set.value, v_set.reps, v_set.achieved, true);
      end if;
    end if;

    select s.id, round(s.load_kg * (1 + s.reps / 30.0), 2) as value, s.load_kg, s.reps, coalesce(s.completed_at, s.created_at) as achieved
    into v_set
    from public.workout_sets s
    join public.workout_session_exercises se on se.id = s.session_exercise_id
    where se.session_id = p_session and se.exercise_id = v_exercise and s.completed and not s.is_warmup
      and s.load_kg > 0 and s.reps between 1 and 15
    order by round(s.load_kg * (1 + s.reps / 30.0), 2) desc, s.reps asc
    limit 1;
    if found then
      select * into v_record from public.personal_records
      where student_id = p_student and exercise_id = v_exercise and record_type = 'estimated_1rm' and is_current;
      if v_record.id is null or v_set.value > v_record.value then
        update public.personal_records set is_current = false
        where student_id = p_student and exercise_id = v_exercise and record_type = 'estimated_1rm' and is_current;
        insert into public.personal_records(student_id, exercise_id, session_id, set_id, record_type, value, weight_kg, reps, achieved_at, is_current)
        values (p_student, v_exercise, p_session, v_set.id, 'estimated_1rm', v_set.value, v_set.load_kg, v_set.reps, v_set.achieved, true);
      end if;
    end if;

    select s.id, round(s.load_kg * s.reps, 2) as value, s.load_kg, s.reps, coalesce(s.completed_at, s.created_at) as achieved
    into v_set
    from public.workout_sets s
    join public.workout_session_exercises se on se.id = s.session_exercise_id
    where se.session_id = p_session and se.exercise_id = v_exercise and s.completed and not s.is_warmup
      and s.load_kg > 0 and s.reps > 0
    order by round(s.load_kg * s.reps, 2) desc
    limit 1;
    if found then
      select * into v_record from public.personal_records
      where student_id = p_student and exercise_id = v_exercise and record_type = 'max_volume_set' and is_current;
      if v_record.id is null or v_set.value > v_record.value then
        update public.personal_records set is_current = false
        where student_id = p_student and exercise_id = v_exercise and record_type = 'max_volume_set' and is_current;
        insert into public.personal_records(student_id, exercise_id, session_id, set_id, record_type, value, weight_kg, reps, achieved_at, is_current)
        values (p_student, v_exercise, p_session, v_set.id, 'max_volume_set', v_set.value, v_set.load_kg, v_set.reps, v_set.achieved, true);
      end if;
    end if;
  end loop;
end $$;

create or replace function private.user_longest_streak(p_user uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date;
  v_prev date;
  v_current integer := 0;
  v_best integer := 0;
begin
  for v_day in
    select distinct d from (
      select (started_at at time zone 'America/Sao_Paulo')::date as d from public.workout_sessions where student_id = p_user and status = 'completed'
      union
      select (performed_at at time zone 'America/Sao_Paulo')::date from public.cardio_sessions where student_id = p_user
    ) days order by d
  loop
    if v_prev is not null and v_day = v_prev + 1 then v_current := v_current + 1; else v_current := 1; end if;
    if v_current > v_best then v_best := v_current; end if;
    v_prev := v_day;
  end loop;
  return v_best;
end $$;

create or replace function private.user_metric(p_user uuid, p_metric text)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  v_value numeric := 0;
begin
  case p_metric
    when 'completed_sessions' then
      select count(*) into v_value from public.workout_sessions where student_id = p_user and status = 'completed';
    when 'active_days' then
      select count(distinct d) into v_value from (
        select (started_at at time zone 'America/Sao_Paulo')::date as d from public.workout_sessions where student_id = p_user and status = 'completed'
        union all
        select (performed_at at time zone 'America/Sao_Paulo')::date from public.cardio_sessions where student_id = p_user
      ) days;
    when 'total_volume' then
      select coalesce(sum(s.load_kg * s.reps), 0) into v_value
      from public.workout_sets s
      join public.workout_session_exercises se on se.id = s.session_exercise_id
      join public.workout_sessions ws on ws.id = se.session_id
      where ws.student_id = p_user and ws.status = 'completed' and s.completed and not s.is_warmup;
    when 'cardio_minutes' then
      select coalesce(sum(duration_sec), 0) / 60.0 into v_value from public.cardio_sessions where student_id = p_user;
    when 'personal_records' then
      select count(*) into v_value from public.personal_records where student_id = p_user and is_current;
    when 'longest_streak' then
      v_value := private.user_longest_streak(p_user);
    when 'completed_challenges' then
      select count(*) into v_value
      from public.challenge_participants cp join public.challenges c on c.id = cp.challenge_id
      where cp.user_id = p_user and (cp.status = 'completed' or cp.progress_value >= c.target_value);
    when 'measurements' then
      select count(*) into v_value from public.body_measurements where student_id = p_user;
    else
      v_value := 0;
  end case;
  return coalesce(v_value, 0);
end $$;

create or replace function private.evaluate_achievements(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_achievement public.achievements;
  v_metric text;
  v_threshold numeric;
  v_value numeric;
begin
  if p_user is null then return; end if;
  for v_achievement in
    select * from public.achievements a
    where a.is_active and not exists (select 1 from public.user_achievements ua where ua.user_id = p_user and ua.achievement_id = a.id)
  loop
    v_metric := v_achievement.rule ->> 'metric';
    if v_metric is null then continue; end if;
    v_threshold := coalesce(nullif(v_achievement.rule ->> 'threshold', '')::numeric, 1);
    v_value := private.user_metric(p_user, v_metric);
    if v_value >= v_threshold then
      insert into public.user_achievements(user_id, achievement_id, progress_snapshot)
      values (p_user, v_achievement.id, jsonb_build_object('metric', v_metric, 'value', v_value, 'threshold', v_threshold))
      on conflict do nothing;
      insert into public.notifications(user_id, type, title, body, data)
      values (p_user, 'achievement', 'Conquista desbloqueada: ' || v_achievement.title, v_achievement.description,
        jsonb_build_object('achievement_id', v_achievement.id, 'code', v_achievement.code));
    end if;
  end loop;
end $$;

create or replace function private.challenge_metric_value(p_user uuid, p_metric text, p_start date, p_end date)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  v_value numeric := 0;
begin
  case p_metric
    when 'completed_sessions' then
      select count(*) into v_value from public.workout_sessions
      where student_id = p_user and status = 'completed' and (started_at at time zone 'America/Sao_Paulo')::date between p_start and p_end;
    when 'cardio_minutes' then
      select coalesce(sum(duration_sec), 0) / 60.0 into v_value from public.cardio_sessions
      where student_id = p_user and (performed_at at time zone 'America/Sao_Paulo')::date between p_start and p_end;
    when 'total_volume' then
      select coalesce(sum(s.load_kg * s.reps), 0) into v_value
      from public.workout_sets s
      join public.workout_session_exercises se on se.id = s.session_exercise_id
      join public.workout_sessions ws on ws.id = se.session_id
      where ws.student_id = p_user and ws.status = 'completed' and (ws.started_at at time zone 'America/Sao_Paulo')::date between p_start and p_end
        and s.completed and not s.is_warmup;
    when 'active_days' then
      select count(distinct d) into v_value from (
        select (started_at at time zone 'America/Sao_Paulo')::date as d from public.workout_sessions
        where student_id = p_user and status = 'completed' and (started_at at time zone 'America/Sao_Paulo')::date between p_start and p_end
        union all
        select (performed_at at time zone 'America/Sao_Paulo')::date from public.cardio_sessions
        where student_id = p_user and (performed_at at time zone 'America/Sao_Paulo')::date between p_start and p_end
      ) days;
    else
      v_value := 0;
  end case;
  return coalesce(v_value, 0);
end $$;

create or replace function private.refresh_challenges_for_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_value numeric;
begin
  if p_user is null then return; end if;
  for v_row in
    select c.id, c.metric, c.target_value, c.starts_on, c.ends_on, cp.status, cp.progress_value
    from public.challenge_participants cp join public.challenges c on c.id = cp.challenge_id
    where cp.user_id = p_user and cp.status in ('active', 'completed') and c.status = 'active'
    for update of cp
  loop
    v_value := private.challenge_metric_value(p_user, v_row.metric, v_row.starts_on, v_row.ends_on);
    if v_value >= v_row.target_value and v_row.status <> 'completed' then
      update public.challenge_participants
      set progress_value = v_value, status = 'completed', completed_at = coalesce(completed_at, now())
      where challenge_id = v_row.id and user_id = p_user;
      insert into public.notifications(user_id, type, title, body, data)
      values (p_user, 'challenge', 'Desafio concluído!', 'Você atingiu a meta do desafio.',
        jsonb_build_object('challenge_id', v_row.id));
    else
      update public.challenge_participants set progress_value = v_value where challenge_id = v_row.id and user_id = p_user;
    end if;
  end loop;
end $$;

create or replace function private.on_session_completed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    perform private.refresh_personal_records(new.student_id, new.id);
    perform private.refresh_challenges_for_user(new.student_id);
    perform private.evaluate_achievements(new.student_id);
  end if;
  return new;
end $$;

drop trigger if exists workout_session_completed on public.workout_sessions;
create trigger workout_session_completed after update of status on public.workout_sessions for each row execute function private.on_session_completed();

create or replace function private.on_cardio_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_challenges_for_user(new.student_id);
  perform private.evaluate_achievements(new.student_id);
  return new;
end $$;

drop trigger if exists cardio_after_change on public.cardio_sessions;
create trigger cardio_after_change after insert or update on public.cardio_sessions for each row execute function private.on_cardio_change();

create or replace function public.sync_workout_batch(p_session_id uuid, p_mutations jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_m jsonb;
  v_mid uuid;
  v_entity text;
  v_data jsonb;
  v_processed integer := 0;
  v_session public.workout_sessions;
  v_assignment public.training_assignments;
  v_existing public.workout_session_exercises;
  v_set public.workout_sets;
  v_row_id uuid;
  v_client uuid;
  v_status public.session_status;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  if p_mutations is null or jsonb_typeof(p_mutations) <> 'array' then raise exception 'Lote de sincronização inválido.'; end if;

  for v_m in select value from jsonb_array_elements(p_mutations) loop
    v_mid := (v_m ->> 'mutation_id')::uuid;
    if exists (select 1 from private.sync_mutations sm where sm.user_id = v_uid and sm.mutation_id = v_mid) then
      continue;
    end if;
    v_entity := v_m ->> 'entity';
    v_data := v_m -> 'data';

    if v_entity = 'session' then
      if (v_data ->> 'id')::uuid <> p_session_id then raise exception 'Sessão divergente no lote.'; end if;
      select * into v_session from public.workout_sessions where id = p_session_id for update;
      if found then
        if v_session.student_id <> v_uid then raise exception 'Sessão não pertence ao usuário.'; end if;
        update public.workout_sessions
        set status = coalesce(nullif(v_data ->> 'status', '')::public.session_status, status),
            ended_at = coalesce(nullif(v_data ->> 'ended_at', '')::timestamptz, ended_at),
            active_seconds = greatest(active_seconds, coalesce(nullif(v_data ->> 'active_seconds', '')::int, 0)),
            notes = coalesce(v_data ->> 'notes', notes),
            perceived_effort = coalesce(nullif(v_data ->> 'perceived_effort', '')::int, perceived_effort),
            day_title = coalesce(v_data ->> 'day_title', day_title)
        where id = p_session_id;
      else
        select * into v_assignment from public.training_assignments
        where id = nullif(v_data ->> 'assignment_id', '')::uuid and student_id = v_uid and status in ('active', 'paused');
        if not found then raise exception 'Nenhuma atribuição ativa para iniciar a sessão.'; end if;
        if v_assignment.program_version_id <> nullif(v_data ->> 'program_version_id', '')::uuid then
          raise exception 'A versão da sessão não corresponde ao treino ativo.';
        end if;
        if v_assignment.end_date is not null and v_assignment.end_date < current_date then raise exception 'Treino expirado.'; end if;
        v_client := coalesce(nullif(v_data ->> 'client_uuid', '')::uuid, p_session_id);
        if exists (select 1 from public.workout_sessions where client_uuid = v_client) then raise exception 'Identificador de sessão já utilizado.'; end if;
        begin
          insert into public.workout_sessions(
            id, client_uuid, student_id, assignment_id, program_version_id, microcycle_id, program_day_id, day_title,
            status, started_at, ended_at, active_seconds, notes, perceived_effort
          ) values (
            p_session_id, v_client, v_uid, v_assignment.id, v_assignment.program_version_id,
            nullif(v_data ->> 'microcycle_id', '')::uuid, nullif(v_data ->> 'program_day_id', '')::uuid,
            v_data ->> 'day_title', coalesce(nullif(v_data ->> 'status', '')::public.session_status, 'in_progress'),
            coalesce(nullif(v_data ->> 'started_at', '')::timestamptz, now()),
            nullif(v_data ->> 'ended_at', '')::timestamptz, coalesce(nullif(v_data ->> 'active_seconds', '')::int, 0),
            v_data ->> 'notes', nullif(v_data ->> 'perceived_effort', '')::int
          );
        exception when unique_violation then
          raise exception 'Conflito de identificador na sessão offline.';
        end;
      end if;

    elsif v_entity = 'session_exercise' then
      if not private.owns_session(p_session_id) then raise exception 'Sessão não pertence ao usuário.'; end if;
      if coalesce(v_data ->> 'session_id', p_session_id::text)::uuid <> p_session_id then raise exception 'Exercício de outra sessão.'; end if;
      v_row_id := (v_data ->> 'id')::uuid;
      v_client := coalesce(nullif(v_data ->> 'client_uuid', '')::uuid, v_row_id);
      select * into v_existing from public.workout_session_exercises
      where id = v_row_id or client_uuid = v_client order by (id = v_row_id) desc limit 1 for update;
      if found then
        if v_existing.session_id <> p_session_id then raise exception 'Exercício não pertence à sessão.'; end if;
        update public.workout_session_exercises
        set program_exercise_id = coalesce(nullif(v_data ->> 'program_exercise_id', '')::uuid, program_exercise_id),
            exercise_id = coalesce(nullif(v_data ->> 'exercise_id', '')::uuid, exercise_id),
            equipment_id = case when v_data ? 'equipment_id' then nullif(v_data ->> 'equipment_id', '')::uuid else equipment_id end,
            position = coalesce(nullif(v_data ->> 'position', '')::int, position),
            planned = coalesce(v_data -> 'planned', planned),
            status = coalesce(nullif(v_data ->> 'status', '')::public.session_exercise_status, status),
            notes = coalesce(v_data ->> 'notes', notes)
        where id = v_existing.id;
      else
        insert into public.workout_session_exercises(
          id, client_uuid, session_id, program_exercise_id, exercise_id, equipment_id, position, planned, status, notes
        ) values (
          v_row_id, v_client, p_session_id, nullif(v_data ->> 'program_exercise_id', '')::uuid,
          (v_data ->> 'exercise_id')::uuid, nullif(v_data ->> 'equipment_id', '')::uuid,
          coalesce(nullif(v_data ->> 'position', '')::int, 0), coalesce(v_data -> 'planned', '{}'::jsonb),
          coalesce(nullif(v_data ->> 'status', '')::public.session_exercise_status, 'pending'), v_data ->> 'notes'
        );
      end if;

    elsif v_entity = 'set' then
      if not private.owns_session_exercise((v_data ->> 'session_exercise_id')::uuid) then raise exception 'Exercício não pertence ao usuário.'; end if;
      if not exists (
        select 1 from public.workout_session_exercises se
        where se.id = (v_data ->> 'session_exercise_id')::uuid and se.session_id = p_session_id
      ) then raise exception 'Série de outra sessão.'; end if;
      v_row_id := (v_data ->> 'id')::uuid;
      v_client := coalesce(nullif(v_data ->> 'client_uuid', '')::uuid, v_row_id);
      select * into v_set from public.workout_sets where id = v_row_id or client_uuid = v_client order by (id = v_row_id) desc limit 1 for update;
      if found then
        update public.workout_sets
        set set_number = coalesce(nullif(v_data ->> 'set_number', '')::int, set_number),
            planned_reps = coalesce(nullif(v_data ->> 'planned_reps', '')::int, planned_reps),
            reps = coalesce(nullif(v_data ->> 'reps', '')::int, reps),
            load_kg = coalesce(nullif(v_data ->> 'load_kg', '')::numeric, load_kg),
            duration_sec = coalesce(nullif(v_data ->> 'duration_sec', '')::int, duration_sec),
            distance_m = coalesce(nullif(v_data ->> 'distance_m', '')::numeric, distance_m),
            rpe = coalesce(nullif(v_data ->> 'rpe', '')::numeric, rpe),
            rir = coalesce(nullif(v_data ->> 'rir', '')::int, rir),
            completed = coalesce((v_data ->> 'completed')::boolean, completed),
            notes = coalesce(v_data ->> 'notes', notes),
            completed_at = case when coalesce((v_data ->> 'completed')::boolean, completed) then coalesce(nullif(v_data ->> 'completed_at', '')::timestamptz, completed_at, now()) else null end
        where id = v_set.id;
      else
        begin
          insert into public.workout_sets(
            id, client_uuid, session_exercise_id, set_number, is_warmup, planned_reps, reps, load_kg, duration_sec,
            distance_m, rpe, rir, completed, notes, completed_at
          ) values (
            v_row_id, v_client, (v_data ->> 'session_exercise_id')::uuid, (v_data ->> 'set_number')::int,
            coalesce((v_data ->> 'is_warmup')::boolean, false), nullif(v_data ->> 'planned_reps', '')::int,
            nullif(v_data ->> 'reps', '')::int, nullif(v_data ->> 'load_kg', '')::numeric, nullif(v_data ->> 'duration_sec', '')::int,
            nullif(v_data ->> 'distance_m', '')::numeric, nullif(v_data ->> 'rpe', '')::numeric, nullif(v_data ->> 'rir', '')::int,
            coalesce((v_data ->> 'completed')::boolean, false), v_data ->> 'notes',
            case when coalesce((v_data ->> 'completed')::boolean, false) then coalesce(nullif(v_data ->> 'completed_at', '')::timestamptz, now()) else null end
          );
        exception when unique_violation then
          raise exception 'Conflito ao sincronizar série (número ou identificador duplicado).';
        end;
      end if;
    else
      raise exception 'Entidade de sincronização desconhecida: %', v_entity;
    end if;

    insert into private.sync_mutations(user_id, mutation_id, session_id) values (v_uid, v_mid, p_session_id) on conflict do nothing;
    v_processed := v_processed + 1;
  end loop;

  select * into v_session from public.workout_sessions where id = p_session_id and student_id = v_uid;
  if not found then raise exception 'Sessão não encontrada.'; end if;
  if v_session.status = 'completed' then
    perform private.refresh_personal_records(v_uid, p_session_id);
    perform private.refresh_challenges_for_user(v_uid);
    perform private.evaluate_achievements(v_uid);
  end if;
  return jsonb_build_object(
    'session_id', v_session.id, 'processed', v_processed, 'status', v_session.status,
    'server_updated_at', v_session.updated_at, 'server_time', now()
  );
end $$;

revoke all on function public.sync_workout_batch(uuid, jsonb) from public;
grant execute on function public.sync_workout_batch(uuid, jsonb) to authenticated, service_role;

create or replace function public.generate_progress_report(p_period_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_start date;
  v_end date;
  v_data jsonb;
  v_id uuid;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  if p_period_type not in ('weekly', 'monthly') then raise exception 'Período inválido.'; end if;
  if p_period_type = 'weekly' then
    v_start := date_trunc('week', current_date)::date;
    v_end := v_start + 6;
  else
    v_start := date_trunc('month', current_date)::date;
    v_end := (v_start + interval '1 month - 1 day')::date;
  end if;

  select jsonb_build_object(
    'sessions', (select count(*) from public.workout_sessions where student_id = v_uid and status = 'completed' and (started_at at time zone 'America/Sao_Paulo')::date between v_start and v_end),
    'volume_kg', (select coalesce(sum(s.load_kg * s.reps), 0) from public.workout_sets s join public.workout_session_exercises se on se.id = s.session_exercise_id join public.workout_sessions ws on ws.id = se.session_id where ws.student_id = v_uid and ws.status = 'completed' and s.completed and not s.is_warmup and (ws.started_at at time zone 'America/Sao_Paulo')::date between v_start and v_end),
    'cardio_minutes', (select round(coalesce(sum(duration_sec), 0) / 60.0, 1) from public.cardio_sessions where student_id = v_uid and (performed_at at time zone 'America/Sao_Paulo')::date between v_start and v_end),
    'cardio_sessions', (select count(*) from public.cardio_sessions where student_id = v_uid and (performed_at at time zone 'America/Sao_Paulo')::date between v_start and v_end),
    'personal_records', (select count(*) from public.personal_records where student_id = v_uid and is_current and (achieved_at at time zone 'America/Sao_Paulo')::date between v_start and v_end),
    'latest_weight_kg', (select weight_kg from public.body_measurements where student_id = v_uid and measured_at between v_start and v_end order by measured_at desc limit 1),
    'sessions_detail', coalesce((select jsonb_agg(jsonb_build_object('id', ws.id, 'day_title', ws.day_title, 'started_at', ws.started_at, 'active_seconds', ws.active_seconds, 'perceived_effort', ws.perceived_effort) order by ws.started_at) from public.workout_sessions ws where ws.student_id = v_uid and ws.status = 'completed' and (ws.started_at at time zone 'America/Sao_Paulo')::date between v_start and v_end), '[]'::jsonb)
  ) into v_data;

  insert into public.progress_reports(student_id, period_type, period_start, period_end, data, generated_at)
  values (v_uid, p_period_type, v_start, v_end, v_data, now())
  on conflict (student_id, period_type, period_start) do update set data = excluded.data, period_end = excluded.period_end, generated_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'period_type', p_period_type, 'period_start', v_start, 'period_end', v_end, 'data', v_data);
end $$;

revoke all on function public.generate_progress_report(text) from public;
grant execute on function public.generate_progress_report(text) to authenticated, service_role;

create or replace function public.join_challenge(p_challenge_id uuid default null, p_invite_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_challenge public.challenges;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  if p_challenge_id is not null then
    select * into v_challenge from public.challenges where id = p_challenge_id for update;
  elsif coalesce(trim(p_invite_code), '') <> '' then
    select * into v_challenge from public.challenges where upper(invite_code) = upper(trim(p_invite_code)) for update;
  else
    raise exception 'Informe o desafio ou o código do convite.';
  end if;
  if not found then raise exception 'Desafio não encontrado.'; end if;
  if v_challenge.status <> 'active' or current_date > v_challenge.ends_on then raise exception 'Este desafio não está mais ativo.'; end if;
  if v_challenge.visibility = 'private' and (p_invite_code is null or upper(v_challenge.invite_code) <> upper(trim(p_invite_code))) then
    if v_challenge.created_by <> v_uid then raise exception 'Código de convite inválido.'; end if;
  end if;
  if v_challenge.max_participants is not null and (select count(*) from public.challenge_participants where challenge_id = v_challenge.id) >= v_challenge.max_participants then
    raise exception 'O desafio atingiu o número máximo de participantes.';
  end if;
  insert into public.challenge_participants(challenge_id, user_id, status) values (v_challenge.id, v_uid, 'active') on conflict do nothing;
  perform private.refresh_challenges_for_user(v_uid);
  return jsonb_build_object('challenge_id', v_challenge.id, 'title', v_challenge.title);
end $$;

revoke all on function public.join_challenge(uuid, text) from public;
grant execute on function public.join_challenge(uuid, text) to authenticated, service_role;

create or replace function public.create_friend_challenge(p_title text, p_description text, p_metric text, p_target numeric, p_starts_on date, p_ends_on date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_code text;
begin
  if v_uid is null or not private.is_active_user() then raise exception 'Autenticação obrigatória.'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Informe um título para o desafio.'; end if;
  if p_target <= 0 then raise exception 'A meta deve ser maior que zero.'; end if;
  if p_ends_on < p_starts_on then raise exception 'A data final deve ser posterior ao início.'; end if;
  if not exists (select 1 from public.app_settings where key = 'community_enabled' and (value)::text = 'true') then
    raise exception 'A comunidade está desativada no momento.';
  end if;
  v_code := private.generate_invite_code();
  insert into public.challenges(title, description, metric, target_value, starts_on, ends_on, visibility, invite_code, created_by, status)
  values (trim(p_title), nullif(trim(p_description), ''), p_metric, p_target, p_starts_on, p_ends_on, 'private', v_code, v_uid, 'active')
  returning id into v_id;
  insert into public.challenge_participants(challenge_id, user_id, status) values (v_id, v_uid, 'active');
  return jsonb_build_object('challenge_id', v_id, 'invite_code', v_code);
end $$;

revoke all on function public.create_friend_challenge(text, text, text, numeric, date, date) from public;
grant execute on function public.create_friend_challenge(text, text, text, numeric, date, date) to authenticated, service_role;
