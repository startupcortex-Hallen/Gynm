create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to postgres, service_role;

do $$ begin
  create type public.app_role as enum ('owner', 'coach', 'student');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.account_status as enum ('active', 'suspended', 'archived');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.record_status as enum ('active', 'inactive', 'archived');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.difficulty_level as enum ('beginner', 'intermediate', 'advanced');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.program_version_status as enum ('draft', 'published', 'superseded');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.assignment_status as enum ('pending', 'active', 'paused', 'completed', 'revoked', 'expired', 'replaced', 'cancelled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.session_status as enum ('in_progress', 'paused', 'completed', 'abandoned');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.session_exercise_status as enum ('pending', 'active', 'completed', 'skipped');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.media_kind as enum ('image', 'gif', 'video', 'model3d');
exception when duplicate_object then null; end $$;

create or replace function private.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function private.generate_invite_code()
returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1), '')
  from generate_series(1, 8);
$$;

-- Identidade e acesso
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default 'Novo usuário',
  display_name text,
  avatar_path text,
  bio text,
  phone text,
  birth_date date,
  biological_sex text,
  height_cm numeric(5,1) check (height_cm is null or (height_cm > 50 and height_cm < 260)),
  city text,
  status public.account_status not null default 'active',
  onboarding_completed boolean not null default false,
  anamnesis jsonb not null default '{}'::jsonb,
  suspended_at timestamptz,
  suspended_by uuid references public.profiles(id),
  suspension_reason text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists profiles_status_idx on public.profiles(status);
create index if not exists profiles_email_idx on public.profiles(lower(email));
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index if not exists user_roles_role_idx on public.user_roles(role);

create table if not exists public.coach_permissions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  can_manage_students boolean not null default true,
  can_create_programs boolean not null default true,
  can_edit_programs boolean not null default true,
  can_manage_codes boolean not null default true,
  can_view_progress boolean not null default true,
  can_manage_catalog boolean not null default false,
  can_manage_community boolean not null default false,
  can_view_reports boolean not null default true,
  can_manage_content boolean not null default false,
  can_manage_challenges boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
drop trigger if exists coach_permissions_touch on public.coach_permissions;
create trigger coach_permissions_touch before update on public.coach_permissions for each row execute function private.touch_updated_at();

create table if not exists public.coach_students (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  primary key (coach_id, student_id),
  check (coach_id <> student_id)
);
create index if not exists coach_students_student_idx on public.coach_students(student_id);

create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme_id text not null default 'vetor',
  appearance_mode text not null default 'system' check (appearance_mode in ('light', 'dark', 'system')),
  high_contrast boolean not null default false,
  reduce_motion boolean not null default false,
  rest_timer_default_sec integer not null default 90 check (rest_timer_default_sec between 10 and 600),
  auto_start_rest boolean not null default true,
  notifications_enabled boolean not null default true,
  share_activity boolean not null default false,
  updated_at timestamptz not null default now()
);
drop trigger if exists user_settings_touch on public.user_settings;
create trigger user_settings_touch before update on public.user_settings for each row execute function private.touch_updated_at();

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

create table if not exists public.audit_log (
  id bigserial primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_entity_idx on public.audit_log(entity_type, entity_id);

-- Configurações gerais (sem qualquer monetização)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

-- Biblioteca
create table if not exists public.muscle_groups (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  region text not null default '',
  view_side text not null default 'both' check (view_side in ('front', 'back', 'both')),
  anatomy_keys text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.exercise_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.equipment_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  icon text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  alternative_name text,
  category_id uuid references public.equipment_categories(id) on delete set null,
  description text,
  manufacturer text,
  primary_muscle_group_id uuid references public.muscle_groups(id) on delete set null,
  instructions text,
  cautions text,
  status public.record_status not null default 'active',
  tags text[] not null default '{}',
  illustration_key text,
  is_seed boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists equipment_category_idx on public.equipment(category_id);
create index if not exists equipment_status_idx on public.equipment(status);
drop trigger if exists equipment_touch on public.equipment;
create trigger equipment_touch before update on public.equipment for each row execute function private.touch_updated_at();

create table if not exists public.equipment_media (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  kind public.media_kind not null default 'image',
  storage_path text,
  external_url text,
  thumbnail_path text,
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  source text,
  license text,
  created_at timestamptz not null default now()
);

create table if not exists public.equipment_history (
  id bigserial primary key,
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  changed_by uuid references public.profiles(id) on delete set null,
  action text not null,
  snapshot jsonb not null,
  changed_at timestamptz not null default now()
);

create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  original_name text,
  description text,
  steps jsonb not null default '[]'::jsonb,
  primary_muscle_group_id uuid references public.muscle_groups(id) on delete set null,
  category_id uuid references public.exercise_categories(id) on delete set null,
  difficulty public.difficulty_level not null default 'beginner',
  movement_pattern text,
  mechanic text,
  force_type text,
  position_initial text,
  execution text,
  common_errors jsonb not null default '[]'::jsonb,
  breathing text,
  cautions text,
  tips jsonb not null default '[]'::jsonb,
  illustration_key text,
  status public.record_status not null default 'active',
  tags text[] not null default '{}',
  source_name text,
  source_url text,
  source_license text,
  is_seed boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists exercises_primary_muscle_idx on public.exercises(primary_muscle_group_id);
create index if not exists exercises_status_idx on public.exercises(status);
create index if not exists exercises_difficulty_idx on public.exercises(difficulty);
create index if not exists exercises_name_search_idx on public.exercises using gin (to_tsvector('portuguese', coalesce(name, '') || ' ' || coalesce(original_name, '') || ' ' || coalesce(description, '')));
drop trigger if exists exercises_touch on public.exercises;
create trigger exercises_touch before update on public.exercises for each row execute function private.touch_updated_at();

create table if not exists public.exercise_media (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  kind public.media_kind not null default 'image',
  storage_path text,
  external_url text,
  thumbnail_path text,
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  source text,
  license text,
  created_at timestamptz not null default now()
);

create table if not exists public.exercise_muscles (
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  muscle_group_id uuid not null references public.muscle_groups(id) on delete cascade,
  role text not null default 'secondary' check (role in ('primary', 'secondary')),
  primary key (exercise_id, muscle_group_id)
);

create table if not exists public.exercise_equipment (
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  is_required boolean not null default true,
  primary key (exercise_id, equipment_id)
);

create table if not exists public.exercise_variations (
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  variation_exercise_id uuid not null references public.exercises(id) on delete cascade,
  label text,
  primary key (exercise_id, variation_exercise_id),
  check (exercise_id <> variation_exercise_id)
);

create table if not exists public.training_methods (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  short_description text,
  description text,
  config jsonb not null default '{}'::jsonb,
  level_min public.difficulty_level not null default 'beginner',
  requires_supervision boolean not null default false,
  status public.record_status not null default 'active',
  sort_order integer not null default 0,
  is_seed boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists training_methods_touch on public.training_methods;
create trigger training_methods_touch before update on public.training_methods for each row execute function private.touch_updated_at();

create table if not exists public.training_divisions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  structure text[] not null default '{}',
  default_frequency integer not null default 3,
  status public.record_status not null default 'active',
  is_seed boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists training_divisions_touch on public.training_divisions;
create trigger training_divisions_touch before update on public.training_divisions for each row execute function private.touch_updated_at();

create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text,
  body text,
  type text not null default 'article' check (type in ('article', 'video', 'tip')),
  media_path text,
  video_url text,
  audience text not null default 'all' check (audience in ('all', 'students', 'coaches')),
  status public.record_status not null default 'active',
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists content_items_touch on public.content_items;
create trigger content_items_touch before update on public.content_items for each row execute function private.touch_updated_at();

-- Modelos de treino
create table if not exists public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  objective text,
  description text,
  level public.difficulty_level not null default 'beginner',
  division_id uuid references public.training_divisions(id) on delete set null,
  frequency_per_week integer not null default 3 check (frequency_per_week between 1 and 7),
  estimated_duration_min integer not null default 45,
  status public.record_status not null default 'active',
  is_seed boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
drop trigger if exists workout_templates_touch on public.workout_templates;
create trigger workout_templates_touch before update on public.workout_templates for each row execute function private.touch_updated_at();

create table if not exists public.workout_template_days (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.workout_templates(id) on delete cascade,
  position integer not null default 0,
  label text not null default 'A',
  title text not null,
  focus text,
  created_at timestamptz not null default now()
);

create table if not exists public.workout_template_blocks (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.workout_template_days(id) on delete cascade,
  position integer not null default 0,
  block_type text not null default 'main' check (block_type in ('warmup', 'main', 'finisher', 'cooldown', 'cardio')),
  group_key text,
  method_id uuid references public.training_methods(id) on delete set null,
  rounds integer not null default 1 check (rounds between 1 and 20),
  rest_sec integer not null default 60 check (rest_sec between 0 and 900),
  label text
);

create table if not exists public.workout_template_exercises (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.workout_template_blocks(id) on delete cascade,
  position integer not null default 0,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  equipment_id uuid references public.equipment(id) on delete set null,
  sets integer not null default 3 check (sets between 1 and 20),
  reps_min integer not null default 8 check (reps_min between 1 and 200),
  reps_max integer not null default 12 check (reps_max >= reps_min and reps_max <= 200),
  load_mode text not null default 'kg' check (load_mode in ('kg', 'bodyweight', 'percent', 'time', 'distance')),
  load_kg numeric(7,2) check (load_kg is null or load_kg >= 0),
  intensity_pct numeric(5,2) check (intensity_pct is null or (intensity_pct > 0 and intensity_pct <= 150)),
  rpe_target numeric(3,1) check (rpe_target is null or (rpe_target >= 1 and rpe_target <= 10)),
  rest_sec integer not null default 90 check (rest_sec between 0 and 900),
  tempo text,
  duration_sec integer check (duration_sec is null or duration_sec >= 0),
  notes text,
  substitution_allowed boolean not null default true
);

-- Programas, versões, periodização e cardio
create table if not exists public.workout_programs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  objective text,
  description text,
  level public.difficulty_level not null default 'beginner',
  student_id uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  current_version_id uuid,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
drop trigger if exists workout_programs_touch on public.workout_programs;
create trigger workout_programs_touch before update on public.workout_programs for each row execute function private.touch_updated_at();

create table if not exists public.workout_program_versions (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.workout_programs(id) on delete cascade,
  version_no integer not null default 1,
  status public.program_version_status not null default 'draft',
  change_summary text,
  frequency_per_week integer not null default 3 check (frequency_per_week between 1 and 7),
  duration_weeks integer not null default 4 check (duration_weeks between 1 and 52),
  estimated_duration_min integer not null default 45,
  based_on_version_id uuid references public.workout_program_versions(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  unique (program_id, version_no)
);
alter table public.workout_programs drop constraint if exists workout_programs_current_version_fk;
alter table public.workout_programs add constraint workout_programs_current_version_fk foreign key (current_version_id) references public.workout_program_versions(id) on delete set null;

create table if not exists public.training_mesocycles (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.workout_program_versions(id) on delete cascade,
  position integer not null default 1,
  name text not null,
  focus text,
  start_week integer not null default 1,
  end_week integer not null default 4,
  notes text,
  unique (version_id, position)
);

create table if not exists public.training_microcycles (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.workout_program_versions(id) on delete cascade,
  mesocycle_id uuid references public.training_mesocycles(id) on delete set null,
  week_number integer not null check (week_number between 1 and 52),
  label text,
  is_deload boolean not null default false,
  volume_multiplier numeric(4,2) not null default 1 check (volume_multiplier > 0 and volume_multiplier <= 3),
  intensity_multiplier numeric(4,2) not null default 1 check (intensity_multiplier > 0 and intensity_multiplier <= 2),
  notes text,
  unique (version_id, week_number)
);
alter table public.training_microcycles drop constraint if exists training_microcycles_meso_fk;
alter table public.training_microcycles add constraint training_microcycles_meso_fk foreign key (mesocycle_id) references public.training_mesocycles(id) on delete set null;

create table if not exists public.workout_program_days (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references public.training_microcycles(id) on delete cascade,
  weekday integer check (weekday is null or (weekday between 0 and 6)),
  position integer not null default 0,
  label text not null default 'A',
  title text not null,
  focus text,
  estimated_duration_min integer,
  created_at timestamptz not null default now()
);

create table if not exists public.workout_program_blocks (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.workout_program_days(id) on delete cascade,
  position integer not null default 0,
  block_type text not null default 'main' check (block_type in ('warmup', 'main', 'finisher', 'cooldown', 'cardio')),
  group_key text,
  method_id uuid references public.training_methods(id) on delete set null,
  rounds integer not null default 1 check (rounds between 1 and 20),
  rest_sec integer not null default 60 check (rest_sec between 0 and 900),
  label text
);

create table if not exists public.workout_program_exercises (
  id uuid primary key default gen_random_uuid(),
  block_id uuid not null references public.workout_program_blocks(id) on delete cascade,
  position integer not null default 0,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  equipment_id uuid references public.equipment(id) on delete set null,
  sets integer not null default 3 check (sets between 1 and 20),
  reps_min integer not null default 8 check (reps_min between 1 and 200),
  reps_max integer not null default 12 check (reps_max >= reps_min and reps_max <= 200),
  load_mode text not null default 'kg' check (load_mode in ('kg', 'bodyweight', 'percent', 'time', 'distance')),
  load_kg numeric(7,2) check (load_kg is null or load_kg >= 0),
  intensity_pct numeric(5,2),
  rpe_target numeric(3,1) check (rpe_target is null or (rpe_target >= 1 and rpe_target <= 10)),
  rest_sec integer not null default 90 check (rest_sec between 0 and 900),
  tempo text,
  duration_sec integer,
  notes text,
  substitution_allowed boolean not null default true,
  progression_rule jsonb not null default '{}'::jsonb
);
create index if not exists program_exercises_exercise_idx on public.workout_program_exercises(exercise_id);

create table if not exists public.cardio_programs (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.workout_program_versions(id) on delete cascade,
  day_id uuid references public.workout_program_days(id) on delete cascade,
  position integer not null default 0,
  modality text not null,
  title text not null,
  description text,
  duration_min integer check (duration_min is null or duration_min > 0),
  distance_km numeric(6,2),
  target_zone text,
  target_hr_min integer,
  target_hr_max integer,
  intervals jsonb not null default '[]'::jsonb,
  notes text
);

-- Atribuições e códigos
create table if not exists public.training_assignments (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.workout_programs(id) on delete cascade,
  program_version_id uuid not null references public.workout_program_versions(id) on delete restrict,
  pending_version_id uuid references public.workout_program_versions(id) on delete set null,
  student_id uuid references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  status public.assignment_status not null default 'pending',
  update_policy text not null default 'immediate' check (update_policy in ('immediate', 'confirm')),
  start_date date,
  end_date date,
  notes text,
  assigned_at timestamptz not null default now(),
  activated_at timestamptz,
  paused_at timestamptz,
  revoked_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists assignments_student_idx on public.training_assignments(student_id, status);
create index if not exists assignments_program_idx on public.training_assignments(program_id);
drop trigger if exists training_assignments_touch on public.training_assignments;
create trigger training_assignments_touch before update on public.training_assignments for each row execute function private.touch_updated_at();

create table if not exists public.training_cycles (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid references public.training_assignments(id) on delete set null,
  name text not null,
  objective text,
  starts_on date not null default current_date,
  ends_on date,
  status text not null default 'active' check (status in ('draft', 'active', 'completed', 'cancelled')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists training_cycles_touch on public.training_cycles;
create trigger training_cycles_touch before update on public.training_cycles for each row execute function private.touch_updated_at();

create table if not exists private.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
insert into private.app_config(key, value) values ('code_pepper', encode(extensions.gen_random_bytes(32), 'hex')) on conflict (key) do nothing;

create table if not exists private.training_codes (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.training_assignments(id) on delete cascade,
  code_hash text not null unique,
  code_prefix text not null,
  note text,
  max_redemptions integer not null default 1 check (max_redemptions between 1 and 20),
  redemption_count integer not null default 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists training_codes_assignment_idx on private.training_codes(assignment_id);

create table if not exists private.training_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references private.training_codes(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid not null references public.training_assignments(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  unique (code_id, student_id)
);

create table if not exists private.training_code_attempts (
  id bigserial primary key,
  user_id uuid references public.profiles(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  success boolean not null default false
);
create index if not exists code_attempts_user_idx on private.training_code_attempts(user_id, attempted_at desc);

-- Execução
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique,
  student_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid not null references public.training_assignments(id) on delete restrict,
  program_version_id uuid not null references public.workout_program_versions(id) on delete restrict,
  microcycle_id uuid references public.training_microcycles(id) on delete set null,
  program_day_id uuid references public.workout_program_days(id) on delete set null,
  day_title text,
  status public.session_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  active_seconds integer not null default 0 check (active_seconds >= 0),
  notes text,
  perceived_effort integer check (perceived_effort is null or (perceived_effort between 1 and 10)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sessions_student_idx on public.workout_sessions(student_id, started_at desc);
create index if not exists sessions_assignment_idx on public.workout_sessions(assignment_id);
drop trigger if exists workout_sessions_touch on public.workout_sessions;
create trigger workout_sessions_touch before update on public.workout_sessions for each row execute function private.touch_updated_at();

create table if not exists public.workout_session_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  client_uuid uuid not null unique,
  program_exercise_id uuid references public.workout_program_exercises(id) on delete set null,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  equipment_id uuid references public.equipment(id) on delete set null,
  position integer not null default 0,
  planned jsonb not null default '{}'::jsonb,
  status public.session_exercise_status not null default 'pending',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists session_exercises_session_idx on public.workout_session_exercises(session_id, position);
drop trigger if exists session_exercises_touch on public.workout_session_exercises;
create trigger session_exercises_touch before update on public.workout_session_exercises for each row execute function private.touch_updated_at();

create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  session_exercise_id uuid not null references public.workout_session_exercises(id) on delete cascade,
  client_uuid uuid not null unique,
  set_number integer not null check (set_number >= 1),
  is_warmup boolean not null default false,
  planned_reps integer,
  reps integer check (reps is null or reps >= 0),
  load_kg numeric(7,2) check (load_kg is null or load_kg >= 0),
  duration_sec integer check (duration_sec is null or duration_sec >= 0),
  distance_m numeric(8,2) check (distance_m is null or distance_m >= 0),
  rpe numeric(3,1) check (rpe is null or (rpe >= 1 and rpe <= 10)),
  rir integer check (rir is null or (rir >= 0 and rir <= 10)),
  completed boolean not null default false,
  notes text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_exercise_id, set_number, is_warmup)
);
create index if not exists workout_sets_exercise_idx on public.workout_sets(session_exercise_id);
drop trigger if exists workout_sets_touch on public.workout_sets;
create trigger workout_sets_touch before update on public.workout_sets for each row execute function private.touch_updated_at();

create table if not exists public.exercise_substitutions (
  id uuid primary key default gen_random_uuid(),
  session_exercise_id uuid not null references public.workout_session_exercises(id) on delete cascade,
  original_exercise_id uuid not null references public.exercises(id) on delete restrict,
  replacement_exercise_id uuid not null references public.exercises(id) on delete restrict,
  reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (original_exercise_id <> replacement_exercise_id)
);

create table if not exists public.personal_records (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  session_id uuid references public.workout_sessions(id) on delete set null,
  set_id uuid references public.workout_sets(id) on delete set null,
  record_type text not null check (record_type in ('max_weight', 'estimated_1rm', 'max_volume_set')),
  value numeric(10,2) not null,
  weight_kg numeric(7,2),
  reps integer,
  achieved_at timestamptz not null default now(),
  is_current boolean not null default true
);
create index if not exists personal_records_student_idx on public.personal_records(student_id, is_current);
create unique index if not exists personal_records_current_unique on public.personal_records(student_id, exercise_id, record_type) where is_current;

create table if not exists private.sync_mutations (
  user_id uuid not null references public.profiles(id) on delete cascade,
  mutation_id uuid not null,
  session_id uuid,
  processed_at timestamptz not null default now(),
  primary key (user_id, mutation_id)
);

-- Cardio
create table if not exists public.cardio_sessions (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid not null unique,
  student_id uuid not null references public.profiles(id) on delete cascade,
  cardio_program_id uuid references public.cardio_programs(id) on delete set null,
  workout_session_id uuid references public.workout_sessions(id) on delete set null,
  modality text not null,
  duration_sec integer not null check (duration_sec > 0),
  distance_m numeric(9,2),
  avg_speed_kmh numeric(6,2),
  incline_pct numeric(5,2),
  avg_hr integer check (avg_hr is null or (avg_hr between 30 and 250)),
  max_hr integer,
  calories_est integer,
  intensity_zone text,
  notes text,
  performed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cardio_sessions_student_idx on public.cardio_sessions(student_id, performed_at desc);
drop trigger if exists cardio_sessions_touch on public.cardio_sessions;
create trigger cardio_sessions_touch before update on public.cardio_sessions for each row execute function private.touch_updated_at();

-- Evolução
create table if not exists public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  client_uuid uuid unique,
  student_id uuid not null references public.profiles(id) on delete cascade,
  measured_at date not null default current_date,
  weight_kg numeric(6,2) check (weight_kg is null or (weight_kg > 20 and weight_kg < 400)),
  body_fat_pct numeric(5,2) check (body_fat_pct is null or (body_fat_pct >= 2 and body_fat_pct <= 70)),
  body_fat_method text,
  neck_cm numeric(5,1), shoulder_cm numeric(5,1), chest_cm numeric(5,1), waist_cm numeric(5,1), abdomen_cm numeric(5,1), hip_cm numeric(5,1),
  arm_right_cm numeric(5,1), arm_left_cm numeric(5,1), forearm_right_cm numeric(5,1), forearm_left_cm numeric(5,1),
  thigh_right_cm numeric(5,1), thigh_left_cm numeric(5,1), calf_right_cm numeric(5,1), calf_left_cm numeric(5,1),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists measurements_student_idx on public.body_measurements(student_id, measured_at desc);
drop trigger if exists body_measurements_touch on public.body_measurements;
create trigger body_measurements_touch before update on public.body_measurements for each row execute function private.touch_updated_at();

create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  taken_at date not null default current_date,
  pose text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists progress_photos_student_idx on public.progress_photos(student_id, taken_at desc);

create table if not exists public.progress_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  period_type text not null check (period_type in ('weekly', 'monthly')),
  period_start date not null,
  period_end date not null,
  data jsonb not null default '{}'::jsonb,
  generated_at timestamptz not null default now(),
  unique (student_id, period_type, period_start)
);

-- Comunidade
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 3000),
  image_path text,
  achievement_id uuid,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  moderation_status text not null default 'visible' check (moderation_status in ('visible', 'hidden', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists posts_created_idx on public.posts(created_at desc);
drop trigger if exists posts_touch on public.posts;
create trigger posts_touch before update on public.posts for each row execute function private.touch_updated_at();

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 1500),
  moderation_status text not null default 'visible' check (moderation_status in ('visible', 'hidden', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists post_comments_touch on public.post_comments;
create trigger post_comments_touch before update on public.post_comments for each row execute function private.touch_updated_at();

create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'user')),
  target_id uuid not null,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.blocked_users (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  metric text not null default 'completed_sessions' check (metric in ('completed_sessions', 'cardio_minutes', 'total_volume', 'active_days')),
  target_value numeric(10,2) not null check (target_value > 0),
  unit text not null default 'treinos',
  starts_on date not null default current_date,
  ends_on date not null,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  invite_code text unique,
  created_by uuid references public.profiles(id) on delete set null,
  status text not null default 'active' check (status in ('draft', 'active', 'ended', 'cancelled')),
  rules jsonb not null default '{}'::jsonb,
  max_participants integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
drop trigger if exists challenges_touch on public.challenges;
create trigger challenges_touch before update on public.challenges for each row execute function private.touch_updated_at();

create table if not exists public.challenge_participants (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('invited', 'active', 'declined', 'completed')),
  progress_value numeric(10,2) not null default 0,
  joined_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (challenge_id, user_id)
);

create table if not exists public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null,
  icon text not null default 'trophy',
  rule jsonb not null default '{}'::jsonb,
  points integer not null default 10,
  category text not null default 'treino',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists achievements_touch on public.achievements;
create trigger achievements_touch before update on public.achievements for each row execute function private.touch_updated_at();

create table if not exists public.user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id uuid not null references public.achievements(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  progress_snapshot jsonb not null default '{}'::jsonb,
  primary key (user_id, achievement_id)
);

alter table public.posts drop constraint if exists posts_achievement_fk;
alter table public.posts add constraint posts_achievement_fk foreign key (achievement_id) references public.achievements(id) on delete set null;
