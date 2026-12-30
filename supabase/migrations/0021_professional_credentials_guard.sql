-- 0021: Regras profissionais (Brasil) — prescrição de dieta somente por nutricionista
-- com registro CRN verificado e prescrição de treino somente por profissional de
-- Educação Física com registro CREF verificado. A proprietária (admin) mantém a
-- administração (contas, vínculos, atribuição de conteúdo já publicado, relatórios),
-- mas NÃO prescreve conteúdo sem possuir o registro profissional verificado.

-- ---------------------------------------------------------------------------
-- 1) Perfil profissional do personal/profissional de Educação Física (CREF)
-- ---------------------------------------------------------------------------
create table if not exists public.coach_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  professional_registration text not null default '',
  council text not null default 'CREF',
  registration_uf text not null default '',
  specialty text,
  bio text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected', 'suspended')),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists coach_profiles_touch on public.coach_profiles;
create trigger coach_profiles_touch before update on public.coach_profiles for each row execute function private.touch_updated_at();

alter table public.coach_profiles enable row level security;
drop policy if exists coach_profiles_select on public.coach_profiles;
create policy coach_profiles_select on public.coach_profiles for select to authenticated using (
  user_id = auth.uid() or private.is_owner() or (private.is_active_user() and verification_status = 'verified')
);
drop policy if exists coach_profiles_insert on public.coach_profiles;
create policy coach_profiles_insert on public.coach_profiles for insert to authenticated with check (private.is_owner());
drop policy if exists coach_profiles_update on public.coach_profiles;
create policy coach_profiles_update on public.coach_profiles for update to authenticated using (user_id = auth.uid() or private.is_owner()) with check (user_id = auth.uid() or private.is_owner());
drop policy if exists coach_profiles_delete on public.coach_profiles;
create policy coach_profiles_delete on public.coach_profiles for delete to authenticated using (private.is_owner());

create or replace function private.guard_coach_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_owner(auth.uid()) then
    new.user_id := old.user_id;
    new.verification_status := old.verification_status;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
    if old.verification_status = 'verified' then
      new.professional_registration := old.professional_registration;
      new.council := old.council;
      new.registration_uf := old.registration_uf;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists coach_profiles_guard on public.coach_profiles;
create trigger coach_profiles_guard before update on public.coach_profiles for each row execute function private.guard_coach_profile();

-- Reforça o guard da nutricionista: após verificada, somente a proprietária altera os dados do registro.
create or replace function private.guard_nutritionist_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_owner(auth.uid()) then
    new.user_id := old.user_id;
    new.verification_status := old.verification_status;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
    if old.verification_status = 'verified' then
      new.professional_registration := old.professional_registration;
      new.council := old.council;
      new.registration_uf := old.registration_uf;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2) Verificação profissional exige registro válido (CRN/CREF + número + UF)
-- ---------------------------------------------------------------------------
create or replace function private.require_professional_registration()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.council := upper(trim(coalesce(new.council, '')));
  new.registration_uf := upper(trim(coalesce(new.registration_uf, '')));
  new.professional_registration := trim(coalesce(new.professional_registration, ''));
  if new.verification_status = 'verified' then
    if new.professional_registration = '' or new.council = '' or new.registration_uf = '' then
      raise exception 'Informe conselho, número do registro profissional e UF antes de verificar o profissional.';
    end if;
    if new.registration_uf !~ '^[A-Z]{2}$' then
      raise exception 'Informe a UF do registro profissional com 2 letras.';
    end if;
    if tg_table_name = 'nutritionist_profiles' and new.council not like 'CRN%' then
      raise exception 'Nutricionista deve informar registro no conselho CRN (Conselho Regional de Nutricionistas).';
    end if;
    if tg_table_name = 'coach_profiles' and new.council not like 'CREF%' then
      raise exception 'Profissional de Educação Física deve informar registro no conselho CREF.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists nutritionist_profiles_registration on public.nutritionist_profiles;
create trigger nutritionist_profiles_registration before insert or update on public.nutritionist_profiles for each row execute function private.require_professional_registration();
drop trigger if exists coach_profiles_registration on public.coach_profiles;
create trigger coach_profiles_registration before insert or update on public.coach_profiles for each row execute function private.require_professional_registration();

-- ---------------------------------------------------------------------------
-- 3) Helpers de autorização profissional (sem atalho para a proprietária)
-- ---------------------------------------------------------------------------
create or replace function private.coach_verified(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user(p_user)
    and private.has_role('coach', p_user)
    and exists (
      select 1 from public.coach_profiles cp
      where cp.user_id = p_user and cp.verification_status = 'verified'
    );
$$;

create or replace function private.can_prescribe_training(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select private.coach_verified(p_user)
    and (private.coach_has('can_create_programs', p_user) or private.coach_has('can_edit_programs', p_user));
$$;

-- Prescrição de treino: somente o profissional verificado (CREF) que criou o programa.
create or replace function private.can_edit_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_prescribe_training()
    and exists (select 1 from public.workout_programs p where p.id = p_program and p.created_by = auth.uid());
$$;

-- Nutrição: biblioteca, modelos e planos somente por nutricionista verificada (CRN).
create or replace function private.can_manage_nutrition()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and private.nutritionist_verified();
$$;

-- Plano alimentar: somente a nutricionista verificada responsável (nutricionista_id = auth.uid()).
create or replace function private.can_manage_diet_plan(p_plan uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and private.nutritionist_verified()
    and exists (
      select 1 from public.diet_plans dp
      where dp.id = p_plan
        and coalesce(dp.nutritionist_id, dp.created_by) = auth.uid()
        and (dp.created_by = auth.uid() or private.nutritionist_linked(auth.uid(), dp.student_id))
    );
$$;

-- ---------------------------------------------------------------------------
-- 4) RLS — nutrição (prescrição bloqueada para admin/sem CRN verificado)
-- ---------------------------------------------------------------------------
drop policy if exists diet_plans_insert on public.diet_plans;
create policy diet_plans_insert on public.diet_plans for insert to authenticated with check (
  private.is_active_user() and private.nutritionist_verified() and private.nutritionist_linked(auth.uid(), student_id)
  and nutritionist_id = auth.uid() and created_by = auth.uid()
);
drop policy if exists diet_plans_update on public.diet_plans;
create policy diet_plans_update on public.diet_plans for update to authenticated
  using (private.can_manage_diet_plan(id))
  with check (
    private.is_active_user() and private.nutritionist_verified() and private.nutritionist_linked(auth.uid(), student_id)
    and nutritionist_id = auth.uid()
  );
drop policy if exists diet_versions_insert on public.diet_plan_versions;
create policy diet_versions_insert on public.diet_plan_versions for insert to authenticated with check (
  private.can_manage_diet_plan(plan_id) and created_by = auth.uid()
);

-- Modelos de refeições: leitura administrativa para a proprietária; escrita só nutricionista verificada.
drop policy if exists meal_templates_select on public.meal_templates;
create policy meal_templates_select on public.meal_templates for select to authenticated using (
  private.is_active_user() and (private.is_owner() or private.can_manage_nutrition())
);
drop policy if exists meal_template_items_all on public.meal_template_items;
create policy meal_template_items_select on public.meal_template_items for select to authenticated using (
  private.is_active_user() and exists (
    select 1 from public.meal_templates t where t.id = template_id and (private.is_owner() or private.can_manage_nutrition())
  )
);
create policy meal_template_items_write on public.meal_template_items for all to authenticated
  using (
    private.can_manage_nutrition() and exists (
      select 1 from public.meal_templates t where t.id = template_id and t.created_by = auth.uid()
    )
  )
  with check (
    private.can_manage_nutrition() and exists (
      select 1 from public.meal_templates t where t.id = template_id and t.created_by = auth.uid()
    )
  );

-- Publicação de dieta: exige nutricionista verificada responsável pelo plano.
create or replace function private.prepare_diet_version_publish()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.diet_plans;
begin
  if new.status = 'published' and old.status <> 'published' then
    if auth.uid() is not null and not private.nutritionist_verified(auth.uid()) then
      raise exception 'Somente nutricionista com registro CRN verificado pode publicar dietas.';
    end if;
    select * into v_plan from public.diet_plans where id = new.plan_id;
    if v_plan.id is null or v_plan.nutritionist_id is null or (auth.uid() is not null and v_plan.nutritionist_id <> auth.uid()) then
      raise exception 'A dieta precisa ter uma nutricionista responsável verificada (CRN).';
    end if;
    if not exists (
      select 1
      from public.diet_days d
      join public.diet_meals m on m.day_id = d.id
      join public.diet_meal_items i on i.meal_id = m.id
      where d.version_id = new.id
    ) then
      raise exception 'Adicione ao menos um alimento a uma refeição antes de publicar a dieta.';
    end if;
    new.published_at := coalesce(new.published_at, now());
    new.published_by := coalesce(new.published_by, auth.uid());
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 5) RLS — treinos (prescrição bloqueada para admin/sem CREF verificado)
-- ---------------------------------------------------------------------------
drop policy if exists templates_write on public.workout_templates;
create policy templates_write on public.workout_templates for all to authenticated using (
  private.is_active_user() and private.can_prescribe_training()
) with check (
  private.is_active_user() and private.can_prescribe_training()
);
drop policy if exists template_days_all on public.workout_template_days;
create policy template_days_all on public.workout_template_days for all to authenticated using (
  exists (select 1 from public.workout_templates t where t.id = template_id and private.can_prescribe_training())
) with check (
  exists (select 1 from public.workout_templates t where t.id = template_id and private.can_prescribe_training())
);
drop policy if exists template_blocks_all on public.workout_template_blocks;
create policy template_blocks_all on public.workout_template_blocks for all to authenticated using (
  exists (select 1 from public.workout_template_days d join public.workout_templates t on t.id = d.template_id where d.id = day_id and private.can_prescribe_training())
) with check (
  exists (select 1 from public.workout_template_days d join public.workout_templates t on t.id = d.template_id where d.id = day_id and private.can_prescribe_training())
);
drop policy if exists template_exercises_all on public.workout_template_exercises;
create policy template_exercises_all on public.workout_template_exercises for all to authenticated using (
  exists (select 1 from public.workout_template_blocks b join public.workout_template_days d on d.id = b.day_id join public.workout_templates t on t.id = d.template_id where b.id = block_id and private.can_prescribe_training())
) with check (
  exists (select 1 from public.workout_template_blocks b join public.workout_template_days d on d.id = b.day_id join public.workout_templates t on t.id = d.template_id where b.id = block_id and private.can_prescribe_training())
);

drop policy if exists programs_insert on public.workout_programs;
create policy programs_insert on public.workout_programs for insert to authenticated with check (
  private.can_prescribe_training() and created_by = auth.uid()
);
drop policy if exists programs_update on public.workout_programs;
create policy programs_update on public.workout_programs for update to authenticated
  using (private.can_edit_program(id) or private.is_owner())
  with check (private.can_edit_program(id) or private.is_owner());

create or replace function private.guard_program_admin_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if private.can_edit_program(old.id) then return new; end if;
  if private.is_owner(auth.uid()) then
    -- Administração pode apenas arquivar/restaurar; o conteúdo clínico/prescrição é do profissional com CREF.
    if (new.name is distinct from old.name)
       or (new.objective is distinct from old.objective)
       or (new.description is distinct from old.description)
       or (new.level is distinct from old.level)
       or (new.student_id is distinct from old.student_id)
       or (new.current_version_id is distinct from old.current_version_id)
       or (new.created_by is distinct from old.created_by) then
      raise exception 'Somente profissional de Educação Física com registro CREF verificado pode alterar a prescrição do treino.';
    end if;
    return new;
  end if;
  raise exception 'Somente profissional de Educação Física com registro CREF verificado pode alterar este treino.';
end $$;
drop trigger if exists workout_programs_admin_guard on public.workout_programs;
create trigger workout_programs_admin_guard before update on public.workout_programs for each row execute function private.guard_program_admin_update();

drop policy if exists cycles_write on public.training_cycles;
create policy cycles_write on public.training_cycles for all to authenticated using (
  private.can_prescribe_training() and private.coach_linked(auth.uid(), student_id)
) with check (
  private.can_prescribe_training() and private.coach_linked(auth.uid(), student_id)
);

-- ---------------------------------------------------------------------------
-- 6) RPC save_workout_program: exige profissional com CREF verificado
-- ---------------------------------------------------------------------------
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
  if not private.can_prescribe_training() then
    raise exception 'Somente profissional de Educação Física com registro CREF verificado pode prescrever treinos. Cadastre e verifique o CREF em Personais.';
  end if;
  if p_payload is null or jsonb_typeof(p_payload -> 'microcycles') is distinct from 'array' or jsonb_array_length(p_payload -> 'microcycles') = 0 then
    raise exception 'Adicione ao menos uma semana ao treino.';
  end if;
  if coalesce(trim(p_payload ->> 'name'), '') = '' then raise exception 'Informe o nome do treino.'; end if;

  if p_program_id is null then
    if not private.coach_has('can_create_programs') then
      raise exception 'Sem permissão para criar treinos.';
    end if;
    if p_student_id is not null and not private.coach_linked(v_uid, p_student_id) then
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
    if not (private.coach_has('can_edit_programs') and v_program.created_by = v_uid) then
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

-- ---------------------------------------------------------------------------
-- 7) get_my_training: inclui o profissional responsável (CREF) do treino
-- ---------------------------------------------------------------------------
create or replace function public.get_my_training()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment jsonb;
  v_version uuid;
  v_micro jsonb;
  v_ex jsonb;
  v_eq jsonb;
begin
  if v_uid is null then raise exception 'Autenticação obrigatória.'; end if;
  if not private.has_feature('training', v_uid) then
    return jsonb_build_object('locked', true);
  end if;

  select jsonb_build_object(
      'id', a.id, 'program_id', a.program_id, 'program_version_id', a.program_version_id,
      'pending_version_id', a.pending_version_id, 'update_policy', a.update_policy,
      'start_date', a.start_date, 'end_date', a.end_date, 'activated_at', a.activated_at,
      'notes', a.notes, 'created_by', a.created_by,
      'program', jsonb_build_object('name', p.name, 'objective', p.objective, 'description', p.description, 'level', p.level),
      'professional', (
        select jsonb_build_object('name', pr.full_name, 'council', cp.council, 'registration', cp.professional_registration, 'registration_uf', cp.registration_uf)
        from public.profiles pr
        join public.coach_profiles cp on cp.user_id = pr.id and cp.verification_status = 'verified'
        where pr.id = p.created_by
        limit 1
      ),
      'version', case when v.id is not null then jsonb_build_object('version_no', v.version_no, 'duration_weeks', v.duration_weeks, 'frequency_per_week', v.frequency_per_week, 'estimated_duration_min', v.estimated_duration_min) else null end,
      'pending_version_no', pv.version_no
    ) into v_assignment
    from public.training_assignments a
    join public.workout_programs p on p.id = a.program_id
    left join public.workout_program_versions v on v.id = a.program_version_id
    left join public.workout_program_versions pv on pv.id = a.pending_version_id
    where a.student_id = v_uid and a.status = 'active'
    order by a.activated_at desc nulls last, a.assigned_at desc
    limit 1;

  if v_assignment is null then
    return jsonb_build_object('locked', false, 'assignment', null);
  end if;
  v_version := (v_assignment ->> 'program_version_id')::uuid;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'week_number', m.week_number, 'label', m.label, 'is_deload', m.is_deload,
      'volume_multiplier', m.volume_multiplier, 'intensity_multiplier', m.intensity_multiplier, 'notes', m.notes,
      'days', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', d.id, 'weekday', d.weekday, 'scheduled_date', d.scheduled_date, 'position', d.position,
          'label', d.label, 'title', d.title, 'focus', d.focus, 'estimated_duration_min', d.estimated_duration_min,
          'blocks', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', b.id, 'position', b.position, 'block_type', b.block_type, 'label', b.label,
              'group_key', b.group_key, 'method_id', b.method_id, 'rounds', b.rounds, 'rest_sec', b.rest_sec,
              'exercises', coalesce((
                select jsonb_agg(jsonb_build_object(
                  'id', e.id, 'position', e.position, 'exercise_id', e.exercise_id, 'equipment_id', e.equipment_id,
                  'sets', e.sets, 'reps_min', e.reps_min, 'reps_max', e.reps_max, 'load_mode', e.load_mode,
                  'load_kg', e.load_kg, 'intensity_pct', e.intensity_pct, 'rpe_target', e.rpe_target,
                  'rest_sec', e.rest_sec, 'tempo', e.tempo, 'duration_sec', e.duration_sec,
                  'notes', e.notes, 'substitution_allowed', e.substitution_allowed
                ) order by e.position)
                from public.workout_program_exercises e where e.block_id = b.id
              ), '[]'::jsonb)
            ) order by b.position)
            from public.workout_program_blocks b where b.day_id = d.id
          ), '[]'::jsonb),
          'cardio', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', c.id, 'position', c.position, 'modality', c.modality, 'title', c.title,
              'description', c.description, 'duration_min', c.duration_min, 'distance_km', c.distance_km,
              'target_zone', c.target_zone
            ) order by c.position)
            from public.cardio_programs c where c.day_id = d.id
          ), '[]'::jsonb)
        ) order by d.position)
        from public.workout_program_days d where d.microcycle_id = m.id
      ), '[]'::jsonb)
    ) order by m.week_number), '[]'::jsonb) into v_micro
    from public.training_microcycles m
    where m.version_id = v_version;

  v_ex := (
    select coalesce(jsonb_agg(row_obj), '[]'::jsonb) from (
      select jsonb_build_object(
          'id', ex.id, 'name', ex.name, 'illustration_key', ex.illustration_key,
          'primary_muscle_group_id', ex.primary_muscle_group_id, 'primary_muscle_name', mg.name,
          'equipment_ids', coalesce((
            select jsonb_agg(ee.equipment_id order by ee.is_required desc)
            from public.exercise_equipment ee where ee.exercise_id = ex.id
          ), '[]'::jsonb)
        ) as row_obj
        from public.exercises ex
        left join public.muscle_groups mg on mg.id = ex.primary_muscle_group_id
        where ex.id in (
          select e.exercise_id
          from public.workout_program_exercises e
          join public.workout_program_blocks b on b.id = e.block_id
          join public.workout_program_days d on d.id = b.day_id
          join public.training_microcycles m on m.id = d.microcycle_id
          where m.version_id = v_version
        )
    ) s
  );

  v_eq := (
    select coalesce(jsonb_agg(jsonb_build_object('id', eq.id, 'name', eq.name, 'illustration_key', eq.illustration_key)), '[]'::jsonb)
    from public.equipment eq
  );

  return jsonb_build_object('locked', false, 'assignment', v_assignment, 'microcycles', coalesce(v_micro, '[]'::jsonb), 'exercises', v_ex, 'equipment', v_eq);
end $$;
revoke all on function public.get_my_training() from public;
grant execute on function public.get_my_training() to authenticated, service_role;
