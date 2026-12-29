-- 0020: Evolução corporal completa (avaliações profissionais, fases de treinamento,
-- metas, fotos por avaliação e permissões de leitura/escrita para a equipe vinculada).

-- ---------------------------------------------------------------------------
-- 1) Avaliações corporais: amplia a tabela existente (histórico permanente)
-- ---------------------------------------------------------------------------
alter table public.body_measurements
  add column if not exists assessed_at timestamptz,
  add column if not exists professional_id uuid references public.profiles(id) on delete set null,
  add column if not exists professional_name text,
  add column if not exists source text not null default 'student',
  add column if not exists status text not null default 'final',
  add column if not exists objective text,
  add column if not exists height_cm numeric(5,1) check (height_cm is null or (height_cm > 50 and height_cm < 260)),
  add column if not exists fat_mass_kg numeric(6,2),
  add column if not exists lean_mass_kg numeric(6,2),
  add column if not exists muscle_mass_kg numeric(6,2),
  add column if not exists body_water_pct numeric(5,2),
  add column if not exists equipment_used text,
  add column if not exists technical_notes text,
  add column if not exists extra_measures jsonb not null default '{}'::jsonb,
  add column if not exists edit_history jsonb not null default '[]'::jsonb,
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'body_measurements_source_check') then
    alter table public.body_measurements add constraint body_measurements_source_check check (source in ('student', 'professional'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'body_measurements_status_check') then
    alter table public.body_measurements add constraint body_measurements_status_check check (status in ('draft', 'final'));
  end if;
end $$;

update public.body_measurements set assessed_at = coalesce(assessed_at, measured_at::timestamptz, created_at) where assessed_at is null;
alter table public.body_measurements alter column assessed_at set default now();
alter table public.body_measurements alter column assessed_at set not null;

create index if not exists measurements_student_assessed_idx on public.body_measurements(student_id, assessed_at desc);
create index if not exists measurements_student_measured_idx on public.body_measurements(student_id, measured_at desc);

-- ---------------------------------------------------------------------------
-- 2) Fases de treinamento (Bulking, Cutting, Manutenção, etc.)
-- ---------------------------------------------------------------------------
create table if not exists public.training_phases (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  phase_type text not null check (phase_type in ('bulking', 'cutting', 'maintenance', 'recomposition', 'conditioning', 'custom')),
  start_date date not null,
  expected_end_date date,
  end_date date,
  initial_weight_kg numeric(6,2),
  reference_weight_kg numeric(6,2),
  target_weight_kg numeric(6,2),
  goals text,
  notes text,
  status text not null default 'active' check (status in ('planned', 'active', 'completed', 'interrupted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists training_phases_student_idx on public.training_phases(student_id, start_date desc);
drop trigger if exists training_phases_touch on public.training_phases;
create trigger training_phases_touch before update on public.training_phases for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 3) Metas individuais + histórico de atualizações
-- ---------------------------------------------------------------------------
create table if not exists public.evolution_goals (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  metric text not null check (char_length(trim(metric)) between 1 and 60),
  label text not null check (char_length(trim(label)) between 1 and 120),
  unit text,
  initial_value numeric(10,2),
  target_value numeric(10,2) not null,
  start_date date not null default current_date,
  due_date date,
  status text not null default 'active' check (status in ('active', 'achieved', 'missed', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists evolution_goals_student_idx on public.evolution_goals(student_id, status, created_at desc);
drop trigger if exists evolution_goals_touch on public.evolution_goals;
create trigger evolution_goals_touch before update on public.evolution_goals for each row execute function private.touch_updated_at();

create table if not exists public.evolution_goal_updates (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.evolution_goals(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  value numeric(10,2) not null,
  note text,
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index if not exists evolution_goal_updates_goal_idx on public.evolution_goal_updates(goal_id, recorded_at desc);

-- ---------------------------------------------------------------------------
-- 4) Fotos de evolução vinculadas à avaliação
-- ---------------------------------------------------------------------------
alter table public.progress_photos
  add column if not exists assessment_id uuid references public.body_measurements(id) on delete set null,
  add column if not exists uploaded_by uuid references public.profiles(id) on delete set null;
create index if not exists progress_photos_assessment_idx on public.progress_photos(assessment_id);
create index if not exists progress_photos_student_idx on public.progress_photos(student_id, taken_at desc);

-- ---------------------------------------------------------------------------
-- 5) RLS: aluno (próprios dados), equipe vinculada com can_view_progress, proprietária
-- ---------------------------------------------------------------------------
alter table public.body_measurements enable row level security;
alter table public.progress_photos enable row level security;
alter table public.training_phases enable row level security;
alter table public.evolution_goals enable row level security;
alter table public.evolution_goal_updates enable row level security;

drop policy if exists measurements_select on public.body_measurements;
create policy measurements_select on public.body_measurements for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists measurements_insert on public.body_measurements;
create policy measurements_insert on public.body_measurements for insert to authenticated with check (
  (student_id = auth.uid() and private.is_active_user() and source = 'student' and professional_id is null)
  or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists measurements_update on public.body_measurements;
create policy measurements_update on public.body_measurements for update to authenticated using (
  (student_id = auth.uid() and source = 'student')
  or private.can_access_student(student_id, 'can_view_progress')
) with check (
  (student_id = auth.uid() and source = 'student' and professional_id is null)
  or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists measurements_delete on public.body_measurements;
create policy measurements_delete on public.body_measurements for delete to authenticated using (
  (student_id = auth.uid() and source = 'student') or private.is_owner()
);

drop policy if exists progress_photos_all on public.progress_photos;
drop policy if exists progress_photos_select on public.progress_photos;
create policy progress_photos_select on public.progress_photos for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists progress_photos_insert on public.progress_photos;
create policy progress_photos_insert on public.progress_photos for insert to authenticated with check (
  (student_id = auth.uid() and private.is_active_user()) or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists progress_photos_update on public.progress_photos;
create policy progress_photos_update on public.progress_photos for update to authenticated using (
  student_id = auth.uid() or private.can_access_student(student_id, 'can_view_progress')
) with check (
  student_id = auth.uid() or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists progress_photos_delete on public.progress_photos;
create policy progress_photos_delete on public.progress_photos for delete to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists training_phases_select on public.training_phases;
create policy training_phases_select on public.training_phases for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists training_phases_insert on public.training_phases;
create policy training_phases_insert on public.training_phases for insert to authenticated with check (
  private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists training_phases_update on public.training_phases;
create policy training_phases_update on public.training_phases for update to authenticated using (
  private.can_access_student(student_id, 'can_view_progress')
) with check (
  private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists training_phases_delete on public.training_phases;
create policy training_phases_delete on public.training_phases for delete to authenticated using (
  private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists evolution_goals_select on public.evolution_goals;
create policy evolution_goals_select on public.evolution_goals for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists evolution_goals_insert on public.evolution_goals;
create policy evolution_goals_insert on public.evolution_goals for insert to authenticated with check (
  private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists evolution_goals_update on public.evolution_goals;
create policy evolution_goals_update on public.evolution_goals for update to authenticated using (
  private.can_access_student(student_id, 'can_view_progress')
) with check (
  private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists evolution_goals_delete on public.evolution_goals;
create policy evolution_goals_delete on public.evolution_goals for delete to authenticated using (
  private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists evolution_goal_updates_select on public.evolution_goal_updates;
create policy evolution_goal_updates_select on public.evolution_goal_updates for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists evolution_goal_updates_insert on public.evolution_goal_updates;
create policy evolution_goal_updates_insert on public.evolution_goal_updates for insert to authenticated with check (
  private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists evolution_goal_updates_update on public.evolution_goal_updates;
create policy evolution_goal_updates_update on public.evolution_goal_updates for update to authenticated using (
  private.can_access_student(student_id, 'can_view_progress')
) with check (
  private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists evolution_goal_updates_delete on public.evolution_goal_updates;
create policy evolution_goal_updates_delete on public.evolution_goal_updates for delete to authenticated using (
  private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);

-- ---------------------------------------------------------------------------
-- 6) Storage: fotos privadas de evolução acessíveis ao aluno e à equipe vinculada
--    (bucket privado; links assinados temporários; pasta raiz = id do aluno)
-- ---------------------------------------------------------------------------
drop policy if exists vetor_progress_photos_select on storage.objects;
create policy vetor_progress_photos_select on storage.objects for select to authenticated using (
  bucket_id = 'progress-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or private.is_owner()
    or (
      (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      and private.can_access_student(((storage.foldername(name))[1])::uuid, 'can_view_progress')
    )
  )
);
drop policy if exists vetor_progress_photos_insert on storage.objects;
create policy vetor_progress_photos_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'progress-photos' and (
    ((storage.foldername(name))[1] = auth.uid()::text and private.is_active_user())
    or (
      (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      and private.can_access_student(((storage.foldername(name))[1])::uuid, 'can_view_progress')
    )
  )
);
drop policy if exists vetor_progress_photos_update on storage.objects;
create policy vetor_progress_photos_update on storage.objects for update to authenticated using (
  bucket_id = 'progress-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (
      (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      and private.can_access_student(((storage.foldername(name))[1])::uuid, 'can_view_progress')
    )
  )
) with check (
  bucket_id = 'progress-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or (
      (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      and private.can_access_student(((storage.foldername(name))[1])::uuid, 'can_view_progress')
    )
  )
);
drop policy if exists vetor_progress_photos_delete on storage.objects;
create policy vetor_progress_photos_delete on storage.objects for delete to authenticated using (
  bucket_id = 'progress-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or private.is_owner()
    or (
      (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
      and private.can_access_student(((storage.foldername(name))[1])::uuid, 'can_view_progress')
    )
  )
);
