-- 0016: LIMOVE — nutrição profissional, biblioteca de alimentos, dietas, assinaturas e controle de acesso
-- Aditivo: preserva todas as estruturas existentes (treinos, perfis, RLS, RPCs) e adiciona:
--   1. papel 'nutritionist' + perfis profissionais verificáveis + vínculos com alunos
--   2. biblioteca de alimentos (com valores reais da TACO 4ª ed. como ponto de partida)
--   3. modelos de refeições, planos alimentares versionados, dias, refeições, itens e histórico
--   4. dietas atribuídas ao aluno, registro de refeições realizadas e histórico
--   5. planos de assinatura personalizáveis, assinaturas, pagamentos InfinitePay e eventos
--   6. RPCs: get_my_entitlements, get_my_diet, get_my_diet_logs, get_my_training,
--      process_subscription_payment (service_role) e publicação transacional de dietas
--   7. RLS completa; recursos dos planos aplicados no banco (políticas restritivas)

-- ---------------------------------------------------------------------------
-- 0. Papel, enums e helpers
-- ---------------------------------------------------------------------------
alter type public.app_role add value if not exists 'nutritionist';

do $$ begin
  create type public.subscription_status as enum ('trialing', 'pending', 'active', 'past_due', 'canceled', 'expired');
exception when duplicate_object then null; end $$;

create or replace function private.is_nutritionist(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_user and ur.role::text = 'nutritionist'
  );
$$;

-- ---------------------------------------------------------------------------
-- 1. Perfis nutricionais e vínculos profissionais
-- ---------------------------------------------------------------------------
create table if not exists public.nutritionist_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  professional_registration text not null default '',
  council text not null default '',
  registration_uf text not null default '',
  specialty text,
  bio text,
  verification_status text not null default 'pending' check (verification_status in ('pending', 'verified', 'rejected', 'suspended')),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists nutritionist_profiles_touch on public.nutritionist_profiles;
create trigger nutritionist_profiles_touch before update on public.nutritionist_profiles for each row execute function private.touch_updated_at();

create table if not exists public.nutritionist_students (
  nutritionist_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (nutritionist_id, student_id),
  check (nutritionist_id <> student_id)
);
create index if not exists nutritionist_students_student_idx on public.nutritionist_students(student_id);

create or replace function private.nutritionist_verified(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user(p_user)
    and private.is_nutritionist(p_user)
    and exists (
      select 1 from public.nutritionist_profiles np
      where np.user_id = p_user and np.verification_status = 'verified'
    );
$$;

create or replace function private.can_manage_nutrition()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.nutritionist_verified());
$$;

create or replace function private.nutritionist_linked(p_nutritionist uuid, p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.nutritionist_students ns
    where ns.nutritionist_id = p_nutritionist and ns.student_id = p_student and ns.status = 'active'
  );
$$;

create or replace function private.nutritionist_can_view_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user()
    and (private.is_owner() or (private.nutritionist_verified() and private.nutritionist_linked(auth.uid(), p_student)));
$$;

-- ---------------------------------------------------------------------------
-- 2. Biblioteca de alimentos
-- ---------------------------------------------------------------------------
create table if not exists public.food_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category_id uuid references public.food_categories(id) on delete set null,
  photo_path text,
  reference_portion numeric(10,2) not null default 100 check (reference_portion > 0),
  reference_unit text not null default 'g' check (reference_unit in ('g', 'ml', 'unidade', 'colher', 'fatia', 'porcao')),
  calories_kcal numeric(10,2) not null default 0 check (calories_kcal >= 0),
  protein_g numeric(10,2) not null default 0 check (protein_g >= 0),
  carbs_g numeric(10,2) not null default 0 check (carbs_g >= 0),
  fat_g numeric(10,2) not null default 0 check (fat_g >= 0),
  fiber_g numeric(10,2) check (fiber_g is null or fiber_g >= 0),
  source_name text,
  source_url text,
  status public.record_status not null default 'active',
  is_seed boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists foods_name_idx on public.foods (lower(name));
create index if not exists foods_category_idx on public.foods (category_id);
create index if not exists foods_status_idx on public.foods (status);
drop trigger if exists foods_touch on public.foods;
create trigger foods_touch before update on public.foods for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Modelos de refeições
-- ---------------------------------------------------------------------------
create table if not exists public.meal_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  time_label text,
  photo_path text,
  notes text,
  status public.record_status not null default 'active',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
drop trigger if exists meal_templates_touch on public.meal_templates;
create trigger meal_templates_touch before update on public.meal_templates for each row execute function private.touch_updated_at();

create table if not exists public.meal_template_items (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.meal_templates(id) on delete cascade,
  position integer not null default 0,
  food_id uuid not null references public.foods(id) on delete restrict,
  quantity numeric(10,2) not null check (quantity > 0),
  unit text not null default 'g',
  photo_path text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists meal_template_items_template_idx on public.meal_template_items(template_id);
create index if not exists meal_template_items_food_idx on public.meal_template_items(food_id);

-- ---------------------------------------------------------------------------
-- 4. Planos alimentares, versões, dias, refeições e itens
-- ---------------------------------------------------------------------------
create table if not exists public.diet_plans (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  nutritionist_id uuid references public.profiles(id) on delete set null,
  name text not null,
  objective text,
  description text,
  start_date date,
  end_date date,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  current_version_id uuid,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists diet_plans_student_idx on public.diet_plans(student_id);
create index if not exists diet_plans_nutritionist_idx on public.diet_plans(nutritionist_id);
drop trigger if exists diet_plans_touch on public.diet_plans;
create trigger diet_plans_touch before update on public.diet_plans for each row execute function private.touch_updated_at();

create table if not exists public.diet_plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.diet_plans(id) on delete cascade,
  version_no integer not null default 1,
  status public.program_version_status not null default 'draft',
  notes text,
  change_summary text,
  based_on_version_id uuid references public.diet_plan_versions(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  unique (plan_id, version_no)
);
alter table public.diet_plans drop constraint if exists diet_plans_current_version_fk;
alter table public.diet_plans add constraint diet_plans_current_version_fk foreign key (current_version_id) references public.diet_plan_versions(id) on delete set null;

create table if not exists public.diet_days (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.diet_plan_versions(id) on delete cascade,
  position integer not null default 0,
  label text not null,
  weekday integer check (weekday is null or weekday between 0 and 6),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists diet_days_version_idx on public.diet_days(version_id);

create table if not exists public.diet_meals (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.diet_days(id) on delete cascade,
  position integer not null default 0,
  name text not null,
  time_label text,
  instructions text,
  photo_path text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists diet_meals_day_idx on public.diet_meals(day_id);

create table if not exists public.diet_meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.diet_meals(id) on delete cascade,
  position integer not null default 0,
  food_id uuid references public.foods(id) on delete set null,
  food_name text not null default '',
  quantity numeric(10,2) not null check (quantity > 0),
  unit text not null default 'g',
  reference_portion numeric(10,2) not null default 100,
  calories_kcal numeric(10,2) not null default 0,
  protein_g numeric(10,2) not null default 0,
  carbs_g numeric(10,2) not null default 0,
  fat_g numeric(10,2) not null default 0,
  fiber_g numeric(10,2),
  photo_path text,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists diet_meal_items_meal_idx on public.diet_meal_items(meal_id);
create index if not exists diet_meal_items_food_idx on public.diet_meal_items(food_id);

-- Calcula e congela os valores nutricionais do item a partir do alimento e da quantidade.
create or replace function private.compute_diet_meal_item()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_food public.foods;
begin
  if new.food_id is not null then
    select * into v_food from public.foods where id = new.food_id;
    if found then
      new.food_name := v_food.name;
      new.reference_portion := v_food.reference_portion;
      if new.unit is null or new.unit = '' then new.unit := v_food.reference_unit; end if;
      if new.photo_path is null then new.photo_path := v_food.photo_path; end if;
      new.calories_kcal := round(v_food.calories_kcal * new.quantity / v_food.reference_portion, 2);
      new.protein_g := round(v_food.protein_g * new.quantity / v_food.reference_portion, 2);
      new.carbs_g := round(v_food.carbs_g * new.quantity / v_food.reference_portion, 2);
      new.fat_g := round(v_food.fat_g * new.quantity / v_food.reference_portion, 2);
      new.fiber_g := case when v_food.fiber_g is null then null else round(v_food.fiber_g * new.quantity / v_food.reference_portion, 2) end;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists diet_meal_items_compute on public.diet_meal_items;
create trigger diet_meal_items_compute before insert or update of food_id, quantity on public.diet_meal_items
  for each row execute function private.compute_diet_meal_item();

-- ---------------------------------------------------------------------------
-- 5. Atribuições de dieta e registro de refeições (histórico do aluno)
-- ---------------------------------------------------------------------------
create table if not exists public.diet_assignments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.diet_plans(id) on delete cascade,
  plan_version_id uuid not null references public.diet_plan_versions(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete cascade,
  nutritionist_id uuid references public.profiles(id) on delete set null,
  status public.assignment_status not null default 'active',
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
create index if not exists diet_assignments_student_idx on public.diet_assignments(student_id, status);
create index if not exists diet_assignments_plan_idx on public.diet_assignments(plan_id);
drop trigger if exists diet_assignments_touch on public.diet_assignments;
create trigger diet_assignments_touch before update on public.diet_assignments for each row execute function private.touch_updated_at();

create table if not exists public.diet_meal_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  assignment_id uuid references public.diet_assignments(id) on delete set null,
  meal_id uuid not null references public.diet_meals(id) on delete cascade,
  meal_date date not null default current_date,
  completed_at timestamptz not null default now(),
  notes text,
  unique (student_id, meal_id, meal_date)
);
create index if not exists diet_meal_logs_student_idx on public.diet_meal_logs(student_id, meal_date desc);

create or replace function private.fill_diet_meal_log_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignment_id is null then
    select a.id into new.assignment_id
    from public.diet_meals m
    join public.diet_days d on d.id = m.day_id
    join public.diet_plan_versions v on v.id = d.version_id
    join public.diet_assignments a on a.plan_version_id = v.id
    where m.id = new.meal_id and a.student_id = new.student_id and a.status in ('active', 'paused')
    order by a.assigned_at desc
    limit 1;
  end if;
  return new;
end $$;
drop trigger if exists diet_meal_logs_fill on public.diet_meal_logs;
create trigger diet_meal_logs_fill before insert on public.diet_meal_logs for each row execute function private.fill_diet_meal_log_assignment();

-- Publicação transacional: valida conteúdo, versiona, substitui atribuição ativa do aluno e notifica.
create or replace function private.prepare_diet_version_publish()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and old.status <> 'published' then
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
drop trigger if exists diet_versions_prepare_publish on public.diet_plan_versions;
create trigger diet_versions_prepare_publish before update on public.diet_plan_versions
  for each row execute function private.prepare_diet_version_publish();

create or replace function private.on_diet_version_published()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.diet_plans;
  v_assignment_id uuid;
begin
  select * into v_plan from public.diet_plans where id = new.plan_id for update;
  if not found then return new; end if;

  update public.diet_plan_versions
    set status = 'superseded'
    where plan_id = new.plan_id and id <> new.id and status = 'published';

  update public.diet_plans
    set status = 'published', current_version_id = new.id, archived_at = null, updated_at = now()
    where id = new.plan_id;

  update public.diet_assignments
    set status = 'replaced', updated_at = now()
    where student_id = v_plan.student_id and plan_id <> v_plan.id and status in ('active', 'paused', 'pending');

  select id into v_assignment_id
    from public.diet_assignments
    where plan_id = v_plan.id and student_id = v_plan.student_id and status in ('active', 'paused')
    order by assigned_at desc limit 1;

  if v_assignment_id is not null then
    update public.diet_assignments
      set plan_version_id = new.id,
          status = 'active',
          start_date = coalesce(v_plan.start_date, start_date),
          end_date = coalesce(v_plan.end_date, end_date),
          notes = coalesce(new.change_summary, notes),
          updated_at = now()
      where id = v_assignment_id;
  else
    insert into public.diet_assignments (plan_id, plan_version_id, student_id, nutritionist_id, status, start_date, end_date, notes, activated_at, created_by)
    values (v_plan.id, new.id, v_plan.student_id, v_plan.nutritionist_id, 'active', coalesce(v_plan.start_date, current_date), v_plan.end_date, new.change_summary, now(), coalesce(auth.uid(), v_plan.created_by));
  end if;

  insert into public.notifications (user_id, type, title, body)
  values (v_plan.student_id, 'diet', 'Nova dieta publicada', coalesce(new.change_summary, 'Sua dieta foi atualizada pela nutricionista.'));
  return new;
end $$;
drop trigger if exists diet_versions_publish on public.diet_plan_versions;
create trigger diet_versions_publish after update on public.diet_plan_versions
  for each row when (new.status = 'published' and old.status <> 'published')
  execute function private.on_diet_version_published();

-- ---------------------------------------------------------------------------
-- 6. Assinaturas e pagamentos (InfinitePay Checkout Integrado — cobrança avulsa)
-- ---------------------------------------------------------------------------
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price_cents integer not null check (price_cents >= 100),
  periodicity text not null default 'monthly' check (periodicity in ('monthly', 'quarterly', 'semiannual', 'yearly')),
  interval_months integer not null default 1 check (interval_months between 1 and 36),
  trial_days integer not null default 0 check (trial_days between 0 and 365),
  status public.record_status not null default 'active',
  features jsonb not null default '{}'::jsonb,
  limits jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
drop trigger if exists subscription_plans_touch on public.subscription_plans;
create trigger subscription_plans_touch before update on public.subscription_plans for each row execute function private.touch_updated_at();

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  status public.subscription_status not null default 'pending',
  started_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  trial_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  ended_at timestamptz,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists subscriptions_one_current_per_student on public.subscriptions(student_id) where status in ('trialing', 'pending', 'active', 'past_due');
create index if not exists subscriptions_student_idx on public.subscriptions(student_id, created_at desc);
drop trigger if exists subscriptions_touch on public.subscriptions;
create trigger subscriptions_touch before update on public.subscriptions for each row execute function private.touch_updated_at();

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  order_nsu text not null unique,
  amount_cents integer not null check (amount_cents >= 100),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'canceled', 'refunded', 'expired')),
  method text,
  transaction_nsu text,
  invoice_slug text,
  receipt_url text,
  checkout_url text,
  paid_amount_cents integer,
  paid_at timestamptz,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscription_payments_subscription_idx on public.subscription_payments(subscription_id, created_at desc);
create index if not exists subscription_payments_student_idx on public.subscription_payments(student_id, created_at desc);
create index if not exists subscription_payments_status_idx on public.subscription_payments(status);
drop trigger if exists subscription_payments_touch on public.subscription_payments;
create trigger subscription_payments_touch before update on public.subscription_payments for each row execute function private.touch_updated_at();

create table if not exists public.subscription_events (
  id bigserial primary key,
  subscription_id uuid references public.subscriptions(id) on delete cascade,
  payment_id uuid references public.subscription_payments(id) on delete cascade,
  event_type text not null,
  message text,
  payload jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists subscription_events_subscription_idx on public.subscription_events(subscription_id, created_at desc);
create unique index if not exists subscription_events_unique on public.subscription_events(payment_id, event_type) where payment_id is not null;

-- ---------------------------------------------------------------------------
-- 7. Controle de acesso centralizado (recursos dos planos)
-- ---------------------------------------------------------------------------
create or replace function private.subscriptions_enforced()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'subscriptions_enforced'), false);
$$;

create or replace function private.has_feature(p_feature text, p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_user is null then false
    when not private.is_active_user(p_user) then false
    when private.is_owner(p_user) then true
    when not private.subscriptions_enforced() then true
    when p_feature = 'nutrition' and private.nutritionist_verified(p_user) then true
    else exists (
      select 1
      from public.subscriptions s
      join public.subscription_plans sp on sp.id = s.plan_id
      where s.student_id = p_user
        and sp.status <> 'archived'
        and coalesce((sp.features ->> p_feature)::boolean, false)
        and (
          (s.status in ('active', 'past_due') and (s.current_period_end is null or s.current_period_end > now()))
          or (s.status = 'trialing' and (s.trial_ends_at is null or s.trial_ends_at > now()))
        )
    )
  end;
$$;

create or replace function private.expire_subscriptions()
returns void language sql security definer set search_path = '' as $$
  update public.subscriptions set status = 'expired'
  where status in ('active', 'past_due') and current_period_end is not null and current_period_end < now();
  update public.subscriptions set status = 'expired'
  where status = 'trialing' and trial_ends_at is not null and trial_ends_at < now();
$$;

create or replace function public.get_my_entitlements()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_enforced boolean;
  v_sub public.subscriptions;
  v_plan public.subscription_plans;
  v_features jsonb;
  v_status text := 'none';
  v_owner boolean := false;
  v_nutri boolean := false;
  v_active boolean := false;
  v_all_true jsonb := jsonb_build_object('training', true, 'nutrition', true, 'exercise_library', true, 'evolution', true, 'community', true, 'challenges', true, 'anatomy_3d', true);
  v_all_false jsonb := jsonb_build_object('training', false, 'nutrition', false, 'exercise_library', false, 'evolution', false, 'community', false, 'challenges', false, 'anatomy_3d', false);
begin
  if v_uid is null then
    return jsonb_build_object('enforced', false, 'active', false, 'status', 'none', 'features', v_all_false);
  end if;
  perform private.expire_subscriptions();
  v_enforced := private.subscriptions_enforced();
  v_owner := private.is_owner(v_uid);
  v_nutri := private.nutritionist_verified(v_uid);
  v_active := private.is_active_user(v_uid);

  select * into v_sub from public.subscriptions s
   where s.student_id = v_uid
   order by
     case s.status::text when 'active' then 0 when 'trialing' then 1 when 'past_due' then 2 when 'pending' then 3 else 4 end,
     s.created_at desc
   limit 1;
  if v_sub.id is not null then
    select * into v_plan from public.subscription_plans where id = v_sub.plan_id;
    v_status := v_sub.status::text;
  end if;

  if not v_active then
    v_features := v_all_false;
  elsif v_owner then
    v_features := v_all_true;
  elsif not v_enforced then
    v_features := v_all_true;
  elsif v_sub.id is not null and v_plan.id is not null and (
      (v_sub.status in ('active', 'past_due') and (v_sub.current_period_end is null or v_sub.current_period_end > now()))
      or (v_sub.status = 'trialing' and (v_sub.trial_ends_at is null or v_sub.trial_ends_at > now()))
    ) then
    v_features := jsonb_build_object(
      'training', coalesce((v_plan.features ->> 'training')::boolean, false),
      'nutrition', coalesce((v_plan.features ->> 'nutrition')::boolean, false) or v_nutri,
      'exercise_library', coalesce((v_plan.features ->> 'exercise_library')::boolean, false),
      'evolution', coalesce((v_plan.features ->> 'evolution')::boolean, false),
      'community', coalesce((v_plan.features ->> 'community')::boolean, false),
      'challenges', coalesce((v_plan.features ->> 'challenges')::boolean, false),
      'anatomy_3d', coalesce((v_plan.features ->> 'anatomy_3d')::boolean, false)
    );
  else
    v_features := v_all_false;
    if v_nutri then v_features := jsonb_set(v_features, '{nutrition}', 'true'::jsonb); end if;
  end if;

  return jsonb_build_object(
    'enforced', v_enforced,
    'active', v_active,
    'is_owner', v_owner,
    'is_nutritionist', v_nutri,
    'has_subscription', v_sub.id is not null,
    'status', coalesce(v_status, 'none'),
    'features', v_features,
    'plan', case when v_plan.id is not null then jsonb_build_object('id', v_plan.id, 'name', v_plan.name, 'description', v_plan.description, 'price_cents', v_plan.price_cents, 'periodicity', v_plan.periodicity, 'interval_months', v_plan.interval_months, 'trial_days', v_plan.trial_days, 'limits', v_plan.limits) else null end,
    'current_period_start', v_sub.current_period_start,
    'current_period_end', v_sub.current_period_end,
    'trial_ends_at', v_sub.trial_ends_at,
    'cancel_at_period_end', coalesce(v_sub.cancel_at_period_end, false)
  );
end $$;
revoke all on function public.get_my_entitlements() from public;
grant execute on function public.get_my_entitlements() to authenticated, service_role;

-- Confirmação idempotente de pagamento. Executada somente pelo servidor (service_role)
-- depois de consultar /payment_check da InfinitePay. Valida valor, registra evento e
-- ativa/estende a assinatura. Nunca confia em retorno visual do checkout.
create or replace function public.process_subscription_payment(
  p_order_nsu text,
  p_paid boolean,
  p_amount integer,
  p_paid_amount integer default null,
  p_transaction_nsu text default null,
  p_invoice_slug text default null,
  p_capture_method text default null,
  p_receipt_url text default null,
  p_event text default 'paid',
  p_raw jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_payment public.subscription_payments;
  v_sub public.subscriptions;
  v_plan public.subscription_plans;
  v_now timestamptz := now();
  v_end timestamptz;
  v_event text := coalesce(nullif(p_event, ''), 'paid');
begin
  select * into v_payment from public.subscription_payments where order_nsu = p_order_nsu for update;
  if not found then raise exception 'Pedido de pagamento não encontrado.'; end if;

  if p_amount is distinct from v_payment.amount_cents then
    insert into public.subscription_events (subscription_id, payment_id, event_type, message, payload)
    values (v_payment.subscription_id, v_payment.id, 'amount_mismatch', format('Esperado %s centavos; recebido %s.', v_payment.amount_cents, p_amount), coalesce(p_raw, '{}'::jsonb))
    on conflict do nothing;
    return jsonb_build_object('ok', false, 'error', 'amount_mismatch', 'expected', v_payment.amount_cents, 'received', p_amount);
  end if;

  if v_event in ('refunded', 'canceled') then
    update public.subscription_payments
      set status = case when v_event = 'refunded' then 'refunded' else 'canceled' end,
          transaction_nsu = coalesce(p_transaction_nsu, transaction_nsu),
          invoice_slug = coalesce(p_invoice_slug, invoice_slug),
          receipt_url = coalesce(p_receipt_url, receipt_url),
          raw = raw || coalesce(p_raw, '{}'::jsonb), updated_at = now()
      where id = v_payment.id;
    if v_event = 'refunded' then
      update public.subscriptions
        set status = 'canceled', canceled_at = coalesce(canceled_at, now()), ended_at = coalesce(ended_at, now()), updated_at = now()
        where id = v_payment.subscription_id and status in ('active', 'trialing', 'past_due');
      insert into public.subscription_events (subscription_id, payment_id, event_type, payload)
      values (v_payment.subscription_id, v_payment.id, 'payment_refunded', coalesce(p_raw, '{}'::jsonb)) on conflict do nothing;
    else
      insert into public.subscription_events (subscription_id, payment_id, event_type, payload)
      values (v_payment.subscription_id, v_payment.id, 'payment_canceled_checkout', coalesce(p_raw, '{}'::jsonb)) on conflict do nothing;
    end if;
    return jsonb_build_object('ok', true, 'status', v_event);
  end if;

  if v_event = 'payment_failed' or p_paid is not true then
    update public.subscription_payments set status = case when status = 'pending' then 'failed' else status end, updated_at = now() where id = v_payment.id;
    insert into public.subscription_events (subscription_id, payment_id, event_type, payload)
    values (v_payment.subscription_id, v_payment.id, 'payment_failed', coalesce(p_raw, '{}'::jsonb)) on conflict do nothing;
    return jsonb_build_object('ok', true, 'status', 'failed');
  end if;

  select * into v_sub from public.subscriptions where id = v_payment.subscription_id for update;
  select * into v_plan from public.subscription_plans where id = v_payment.plan_id;

  if v_payment.status = 'paid' then
    update public.subscription_payments
      set transaction_nsu = coalesce(transaction_nsu, p_transaction_nsu),
          invoice_slug = coalesce(invoice_slug, p_invoice_slug),
          receipt_url = coalesce(receipt_url, p_receipt_url),
          raw = raw || coalesce(p_raw, '{}'::jsonb), updated_at = now()
      where id = v_payment.id;
    return jsonb_build_object('ok', true, 'already_processed', true, 'status', 'paid');
  end if;

  if v_sub.status in ('active', 'past_due') and v_sub.current_period_end is not null and v_sub.current_period_end > v_now then
    v_end := v_sub.current_period_end + make_interval(months => v_plan.interval_months);
  else
    v_end := v_now + make_interval(months => v_plan.interval_months);
  end if;

  update public.subscription_payments
    set status = 'paid', paid_amount_cents = p_paid_amount, method = p_capture_method,
        transaction_nsu = p_transaction_nsu, invoice_slug = p_invoice_slug, receipt_url = p_receipt_url,
        paid_at = now(), raw = raw || coalesce(p_raw, '{}'::jsonb), updated_at = now()
    where id = v_payment.id;

  update public.subscriptions
    set plan_id = v_payment.plan_id, status = 'active', started_at = coalesce(started_at, v_now),
        current_period_start = v_now, current_period_end = v_end, cancel_at_period_end = false,
        canceled_at = null, ended_at = null, updated_at = now()
    where id = v_sub.id;

  insert into public.subscription_events (subscription_id, payment_id, event_type, payload)
  values (v_sub.id, v_payment.id, 'payment_paid', coalesce(p_raw, '{}'::jsonb)) on conflict do nothing;

  insert into public.notifications (user_id, type, title, body)
  values (v_sub.student_id, 'subscription', 'Assinatura ativada', format('Seu plano %s está ativo até %s.', v_plan.name, to_char(v_end, 'DD/MM/YYYY')));

  return jsonb_build_object('ok', true, 'status', 'paid', 'already_processed', false, 'period_end', v_end);
end $$;
revoke all on function public.process_subscription_payment(text, boolean, integer, integer, text, text, text, text, text, jsonb) from public;
revoke all on function public.process_subscription_payment(text, boolean, integer, integer, text, text, text, text, text, jsonb) from anon, authenticated;
grant execute on function public.process_subscription_payment(text, boolean, integer, integer, text, text, text, text, text, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 8. RPCs do aluno: dieta atual, histórico de refeições e treino ativo
-- ---------------------------------------------------------------------------
create or replace function public.get_my_diet()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_assignment public.diet_assignments;
  v_plan public.diet_plans;
  v_version public.diet_plan_versions;
  v_nutritionist jsonb;
  v_days jsonb;
begin
  if v_uid is null then raise exception 'Autenticação obrigatória.'; end if;
  if not private.has_feature('nutrition', v_uid) then
    return jsonb_build_object('locked', true, 'enforced', private.subscriptions_enforced());
  end if;

  select * into v_assignment from public.diet_assignments
   where student_id = v_uid and status in ('active', 'paused', 'completed')
   order by case status when 'active' then 0 when 'paused' then 1 else 2 end, assigned_at desc
   limit 1;
  if v_assignment.id is null then
    return jsonb_build_object('locked', false, 'has_diet', false);
  end if;

  select * into v_plan from public.diet_plans where id = v_assignment.plan_id;
  select * into v_version from public.diet_plan_versions where id = v_assignment.plan_version_id;

  select jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'avatar_path', p.avatar_path, 'phone', p.phone, 'email', p.email,
      'professional_registration', np.professional_registration, 'council', np.council,
      'registration_uf', np.registration_uf, 'specialty', np.specialty)
    into v_nutritionist
    from public.profiles p
    left join public.nutritionist_profiles np on np.user_id = p.id
    where p.id = coalesce(v_plan.nutritionist_id, v_assignment.nutritionist_id);
  if v_nutritionist is null then v_nutritionist := 'null'::jsonb; end if;

  select coalesce(jsonb_agg(day_json order by pos), '[]'::jsonb) into v_days from (
    select d.position as pos,
      jsonb_build_object(
        'id', d.id, 'label', d.label, 'weekday', d.weekday, 'position', d.position, 'notes', d.notes,
        'meals', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', m.id, 'name', m.name, 'time_label', m.time_label, 'instructions', m.instructions,
            'photo_path', m.photo_path, 'notes', m.notes, 'position', m.position,
            'items', coalesce((
              select jsonb_agg(jsonb_build_object(
                'id', i.id, 'position', i.position, 'food_id', i.food_id, 'food_name', i.food_name,
                'quantity', i.quantity, 'unit', i.unit, 'reference_portion', i.reference_portion,
                'calories_kcal', i.calories_kcal, 'protein_g', i.protein_g, 'carbs_g', i.carbs_g,
                'fat_g', i.fat_g, 'fiber_g', i.fiber_g, 'photo_path', i.photo_path, 'notes', i.notes
              ) order by i.position)
              from public.diet_meal_items i where i.meal_id = m.id
            ), '[]'::jsonb)
          ) order by m.position)
          from public.diet_meals m where m.day_id = d.id
        ), '[]'::jsonb),
        'totals', coalesce((
          select jsonb_build_object(
            'calories_kcal', coalesce(sum(i.calories_kcal), 0), 'protein_g', coalesce(sum(i.protein_g), 0),
            'carbs_g', coalesce(sum(i.carbs_g), 0), 'fat_g', coalesce(sum(i.fat_g), 0), 'fiber_g', coalesce(sum(i.fiber_g), 0))
          from public.diet_meals m join public.diet_meal_items i on i.meal_id = m.id
          where m.day_id = d.id
        ), jsonb_build_object('calories_kcal', 0, 'protein_g', 0, 'carbs_g', 0, 'fat_g', 0, 'fiber_g', 0))
      ) as day_json
    from public.diet_days d
    where d.version_id = v_version.id
  ) sub;

  return jsonb_build_object(
    'locked', false,
    'has_diet', true,
    'assignment', jsonb_build_object('id', v_assignment.id, 'status', v_assignment.status, 'start_date', v_assignment.start_date, 'end_date', v_assignment.end_date, 'notes', v_assignment.notes, 'assigned_at', v_assignment.assigned_at),
    'plan', jsonb_build_object('id', v_plan.id, 'name', v_plan.name, 'objective', v_plan.objective, 'description', v_plan.description, 'start_date', v_plan.start_date, 'end_date', v_plan.end_date, 'status', v_plan.status),
    'version', jsonb_build_object('id', v_version.id, 'version_no', v_version.version_no, 'published_at', v_version.published_at),
    'nutritionist', v_nutritionist,
    'days', v_days
  );
end $$;
revoke all on function public.get_my_diet() from public;
grant execute on function public.get_my_diet() to authenticated, service_role;

create or replace function public.get_my_diet_logs(p_limit integer default 60)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(row_json order by completed_at desc), '[]'::jsonb) from (
    select l.completed_at,
      jsonb_build_object(
        'id', l.id, 'meal_id', l.meal_id, 'meal_date', l.meal_date, 'completed_at', l.completed_at,
        'meal_name', m.name, 'day_label', d.label, 'assignment_id', l.assignment_id
      ) as row_json
    from public.diet_meal_logs l
    join public.diet_meals m on m.id = l.meal_id
    join public.diet_days d on d.id = m.day_id
    where l.student_id = auth.uid()
    order by l.completed_at desc
    limit greatest(1, least(coalesce(p_limit, 60), 200))
  ) sub;
$$;
revoke all on function public.get_my_diet_logs(integer) from public;
grant execute on function public.get_my_diet_logs(integer) to authenticated, service_role;

-- Treino ativo do aluno em uma única chamada (security definer) para que o acesso ao
-- treinamento não dependa da leitura direta das tabelas do catálogo de exercícios.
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

-- ---------------------------------------------------------------------------
-- 9. Helpers de leitura/edição de dietas
-- ---------------------------------------------------------------------------
create or replace function private.can_manage_diet_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user()
    and (private.is_owner() or (p_student is not null and private.nutritionist_verified() and private.nutritionist_linked(auth.uid(), p_student)));
$$;

create or replace function private.can_read_diet_plan(p_plan uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (
    private.is_owner()
    or exists (
      select 1 from public.diet_plans dp
      where dp.id = p_plan
        and (
          dp.student_id = auth.uid()
          or (private.nutritionist_verified() and (dp.created_by = auth.uid() or private.nutritionist_linked(auth.uid(), dp.student_id)))
        )
    )
  );
$$;

create or replace function private.can_manage_diet_plan(p_plan uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (
    private.is_owner()
    or exists (
      select 1 from public.diet_plans dp
      where dp.id = p_plan and private.nutritionist_verified() and private.nutritionist_linked(auth.uid(), dp.student_id)
    )
  );
$$;

create or replace function private.can_read_diet_version(p_version uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and exists (
    select 1 from public.diet_plan_versions v
    join public.diet_plans dp on dp.id = v.plan_id
    where v.id = p_version
      and (
        private.is_owner()
        or (private.nutritionist_verified() and (dp.created_by = auth.uid() or private.nutritionist_linked(auth.uid(), dp.student_id)))
        or (
          dp.student_id = auth.uid()
          and v.status = 'published'
          and private.has_feature('nutrition')
          and exists (
            select 1 from public.diet_assignments a
            where a.plan_version_id = v.id and a.student_id = auth.uid()
              and a.status in ('active', 'paused', 'completed')
          )
        )
      )
  );
$$;

create or replace function private.guard_nutritionist_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_owner(auth.uid()) then
    new.user_id := old.user_id;
    new.verification_status := old.verification_status;
    new.verified_at := old.verified_at;
    new.verified_by := old.verified_by;
  end if;
  return new;
end $$;
drop trigger if exists nutritionist_profiles_guard on public.nutritionist_profiles;
create trigger nutritionist_profiles_guard before update on public.nutritionist_profiles for each row execute function private.guard_nutritionist_profile();

-- ---------------------------------------------------------------------------
-- 10. RLS das novas tabelas
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'nutritionist_profiles', 'nutritionist_students', 'food_categories', 'foods', 'meal_templates', 'meal_template_items',
    'diet_plans', 'diet_plan_versions', 'diet_days', 'diet_meals', 'diet_meal_items', 'diet_assignments', 'diet_meal_logs',
    'subscription_plans', 'subscriptions', 'subscription_payments', 'subscription_events'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Perfis nutricionais: dados profissionais verificados visíveis a usuários ativos; edição própria sem poder alterar verificação.
drop policy if exists nutritionist_profiles_select on public.nutritionist_profiles;
create policy nutritionist_profiles_select on public.nutritionist_profiles for select to authenticated using (
  user_id = auth.uid() or private.is_owner() or (private.is_active_user() and verification_status = 'verified')
);
drop policy if exists nutritionist_profiles_insert on public.nutritionist_profiles;
create policy nutritionist_profiles_insert on public.nutritionist_profiles for insert to authenticated with check (private.is_owner());
drop policy if exists nutritionist_profiles_update on public.nutritionist_profiles;
create policy nutritionist_profiles_update on public.nutritionist_profiles for update to authenticated using (user_id = auth.uid() or private.is_owner()) with check (user_id = auth.uid() or private.is_owner());
drop policy if exists nutritionist_profiles_delete on public.nutritionist_profiles;
create policy nutritionist_profiles_delete on public.nutritionist_profiles for delete to authenticated using (private.is_owner());

-- Vínculos nutricionista ↔ aluno: proprietária administra; profissional e aluno apenas consultam os próprios vínculos.
drop policy if exists nutritionist_students_select on public.nutritionist_students;
create policy nutritionist_students_select on public.nutritionist_students for select to authenticated using (
  nutritionist_id = auth.uid() or student_id = auth.uid() or private.is_owner()
);
drop policy if exists nutritionist_students_insert on public.nutritionist_students;
create policy nutritionist_students_insert on public.nutritionist_students for insert to authenticated with check (private.is_owner());
drop policy if exists nutritionist_students_update on public.nutritionist_students;
create policy nutritionist_students_update on public.nutritionist_students for update to authenticated using (private.is_owner()) with check (private.is_owner());
drop policy if exists nutritionist_students_delete on public.nutritionist_students;
create policy nutritionist_students_delete on public.nutritionist_students for delete to authenticated using (private.is_owner());

-- Biblioteca de alimentos
drop policy if exists food_categories_select on public.food_categories;
create policy food_categories_select on public.food_categories for select to authenticated using (private.is_active_user());
drop policy if exists food_categories_write on public.food_categories;
create policy food_categories_write on public.food_categories for all to authenticated using (private.can_manage_nutrition()) with check (private.can_manage_nutrition());

drop policy if exists foods_select on public.foods;
create policy foods_select on public.foods for select to authenticated using (
  private.is_active_user() and (status = 'active' or private.can_manage_nutrition())
);
drop policy if exists foods_write on public.foods;
create policy foods_write on public.foods for all to authenticated using (private.can_manage_nutrition()) with check (private.can_manage_nutrition());

-- Modelos de refeições (biblioteca da equipe de nutrição)
drop policy if exists meal_templates_select on public.meal_templates;
create policy meal_templates_select on public.meal_templates for select to authenticated using (private.can_manage_nutrition());
drop policy if exists meal_templates_insert on public.meal_templates;
create policy meal_templates_insert on public.meal_templates for insert to authenticated with check (private.can_manage_nutrition() and (private.is_owner() or created_by = auth.uid()));
drop policy if exists meal_templates_update on public.meal_templates;
create policy meal_templates_update on public.meal_templates for update to authenticated using (private.can_manage_nutrition() and (private.is_owner() or created_by = auth.uid())) with check (private.can_manage_nutrition() and (private.is_owner() or created_by = auth.uid()));
drop policy if exists meal_templates_delete on public.meal_templates;
create policy meal_templates_delete on public.meal_templates for delete to authenticated using (private.is_owner() or (private.can_manage_nutrition() and created_by = auth.uid()));

drop policy if exists meal_template_items_all on public.meal_template_items;
create policy meal_template_items_all on public.meal_template_items for all to authenticated
  using (private.can_manage_nutrition() and exists (select 1 from public.meal_templates t where t.id = template_id and (private.is_owner() or t.created_by = auth.uid())))
  with check (private.can_manage_nutrition() and exists (select 1 from public.meal_templates t where t.id = template_id and (private.is_owner() or t.created_by = auth.uid())));

-- Planos alimentares e versões
drop policy if exists diet_plans_select on public.diet_plans;
create policy diet_plans_select on public.diet_plans for select to authenticated using (private.can_read_diet_plan(id));
drop policy if exists diet_plans_insert on public.diet_plans;
create policy diet_plans_insert on public.diet_plans for insert to authenticated with check (
  private.can_manage_diet_student(student_id)
  and (private.is_owner() or (nutritionist_id = auth.uid() and created_by = auth.uid()))
);
drop policy if exists diet_plans_update on public.diet_plans;
create policy diet_plans_update on public.diet_plans for update to authenticated
  using (private.can_manage_diet_plan(id))
  with check (private.can_manage_diet_student(student_id) and (private.is_owner() or nutritionist_id = auth.uid() or nutritionist_id is null));
drop policy if exists diet_plans_delete on public.diet_plans;
create policy diet_plans_delete on public.diet_plans for delete to authenticated using (private.is_owner());

drop policy if exists diet_versions_select on public.diet_plan_versions;
create policy diet_versions_select on public.diet_plan_versions for select to authenticated using (private.can_read_diet_version(id));
drop policy if exists diet_versions_insert on public.diet_plan_versions;
create policy diet_versions_insert on public.diet_plan_versions for insert to authenticated with check (private.can_manage_diet_plan(plan_id) and (private.is_owner() or created_by = auth.uid()));
drop policy if exists diet_versions_update on public.diet_plan_versions;
create policy diet_versions_update on public.diet_plan_versions for update to authenticated using (private.can_manage_diet_plan(plan_id)) with check (private.can_manage_diet_plan(plan_id));
drop policy if exists diet_versions_delete on public.diet_plan_versions;
create policy diet_versions_delete on public.diet_plan_versions for delete to authenticated using (private.is_owner() and status = 'draft');

-- Dias, refeições e itens
drop policy if exists diet_days_select on public.diet_days;
create policy diet_days_select on public.diet_days for select to authenticated using (
  exists (select 1 from public.diet_plan_versions v where v.id = version_id and private.can_read_diet_version(v.id))
);
drop policy if exists diet_days_write on public.diet_days;
create policy diet_days_write on public.diet_days for all to authenticated using (
  exists (select 1 from public.diet_plan_versions v where v.id = version_id and private.can_manage_diet_plan(v.plan_id))
) with check (
  exists (select 1 from public.diet_plan_versions v where v.id = version_id and private.can_manage_diet_plan(v.plan_id))
);

drop policy if exists diet_meals_select on public.diet_meals;
create policy diet_meals_select on public.diet_meals for select to authenticated using (
  exists (select 1 from public.diet_days d join public.diet_plan_versions v on v.id = d.version_id where d.id = day_id and private.can_read_diet_version(v.id))
);
drop policy if exists diet_meals_write on public.diet_meals;
create policy diet_meals_write on public.diet_meals for all to authenticated using (
  exists (select 1 from public.diet_days d join public.diet_plan_versions v on v.id = d.version_id where d.id = day_id and private.can_manage_diet_plan(v.plan_id))
) with check (
  exists (select 1 from public.diet_days d join public.diet_plan_versions v on v.id = d.version_id where d.id = day_id and private.can_manage_diet_plan(v.plan_id))
);

drop policy if exists diet_meal_items_select on public.diet_meal_items;
create policy diet_meal_items_select on public.diet_meal_items for select to authenticated using (
  exists (select 1 from public.diet_meals m join public.diet_days d on d.id = m.day_id join public.diet_plan_versions v on v.id = d.version_id where m.id = meal_id and private.can_read_diet_version(v.id))
);
drop policy if exists diet_meal_items_write on public.diet_meal_items;
create policy diet_meal_items_write on public.diet_meal_items for all to authenticated using (
  exists (select 1 from public.diet_meals m join public.diet_days d on d.id = m.day_id join public.diet_plan_versions v on v.id = d.version_id where m.id = meal_id and private.can_manage_diet_plan(v.plan_id))
) with check (
  exists (select 1 from public.diet_meals m join public.diet_days d on d.id = m.day_id join public.diet_plan_versions v on v.id = d.version_id where m.id = meal_id and private.can_manage_diet_plan(v.plan_id))
);

-- Atribuições de dieta
drop policy if exists diet_assignments_select on public.diet_assignments;
create policy diet_assignments_select on public.diet_assignments for select to authenticated using (
  student_id = auth.uid() or private.can_manage_diet_student(student_id)
);
drop policy if exists diet_assignments_insert on public.diet_assignments;
create policy diet_assignments_insert on public.diet_assignments for insert to authenticated with check (private.can_manage_diet_student(student_id));
drop policy if exists diet_assignments_update on public.diet_assignments;
create policy diet_assignments_update on public.diet_assignments for update to authenticated using (private.can_manage_diet_student(student_id)) with check (private.can_manage_diet_student(student_id));
drop policy if exists diet_assignments_delete on public.diet_assignments;
create policy diet_assignments_delete on public.diet_assignments for delete to authenticated using (private.is_owner());

-- Registro de refeições: aluno grava somente o próprio histórico em refeição de dieta atribuída a ele.
drop policy if exists diet_meal_logs_select on public.diet_meal_logs;
create policy diet_meal_logs_select on public.diet_meal_logs for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.nutritionist_can_view_student(student_id)
);
drop policy if exists diet_meal_logs_insert on public.diet_meal_logs;
create policy diet_meal_logs_insert on public.diet_meal_logs for insert to authenticated with check (
  student_id = auth.uid() and private.is_active_user() and private.has_feature('nutrition')
  and exists (
    select 1 from public.diet_meals m
    join public.diet_days d on d.id = m.day_id
    join public.diet_plan_versions v on v.id = d.version_id
    join public.diet_assignments a on a.plan_version_id = v.id
    where m.id = meal_id and a.student_id = auth.uid() and a.status in ('active', 'paused')
  )
);
drop policy if exists diet_meal_logs_update on public.diet_meal_logs;
create policy diet_meal_logs_update on public.diet_meal_logs for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
drop policy if exists diet_meal_logs_delete on public.diet_meal_logs;
create policy diet_meal_logs_delete on public.diet_meal_logs for delete to authenticated using (student_id = auth.uid());

-- Assinaturas: aluno lê apenas as próprias; proprietária administra. Escritas de pagamento só no servidor (service_role).
drop policy if exists subscription_plans_select on public.subscription_plans;
create policy subscription_plans_select on public.subscription_plans for select to authenticated using (
  private.is_active_user() and (status = 'active' or private.is_owner())
);
drop policy if exists subscription_plans_write on public.subscription_plans;
create policy subscription_plans_write on public.subscription_plans for all to authenticated using (private.is_owner()) with check (private.is_owner());

drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions for select to authenticated using (student_id = auth.uid() or private.is_owner());
drop policy if exists subscriptions_insert on public.subscriptions;
create policy subscriptions_insert on public.subscriptions for insert to authenticated with check (private.is_owner());
drop policy if exists subscriptions_update on public.subscriptions;
create policy subscriptions_update on public.subscriptions for update to authenticated using (private.is_owner()) with check (private.is_owner());
drop policy if exists subscriptions_delete on public.subscriptions;
create policy subscriptions_delete on public.subscriptions for delete to authenticated using (private.is_owner());

drop policy if exists subscription_payments_select on public.subscription_payments;
create policy subscription_payments_select on public.subscription_payments for select to authenticated using (student_id = auth.uid() or private.is_owner());
drop policy if exists subscription_payments_write on public.subscription_payments;
create policy subscription_payments_write on public.subscription_payments for all to authenticated using (private.is_owner()) with check (private.is_owner());

drop policy if exists subscription_events_select on public.subscription_events;
create policy subscription_events_select on public.subscription_events for select to authenticated using (
  private.is_owner() or exists (select 1 from public.subscriptions s where s.id = subscription_id and s.student_id = auth.uid())
);
drop policy if exists subscription_events_insert on public.subscription_events;
create policy subscription_events_insert on public.subscription_events for insert to authenticated with check (private.is_owner());

-- Perfis visíveis para vínculos profissionais de nutrição
drop policy if exists profiles_select_nutritionist on public.profiles;
create policy profiles_select_nutritionist on public.profiles for select to authenticated using (
  private.is_active_user() and private.nutritionist_verified() and private.nutritionist_linked(auth.uid(), id)
);
drop policy if exists profiles_select_my_nutritionist on public.profiles;
create policy profiles_select_my_nutritionist on public.profiles for select to authenticated using (
  private.is_active_user() and exists (select 1 from public.nutritionist_students ns where ns.nutritionist_id = profiles.id and ns.student_id = auth.uid())
);

-- ---------------------------------------------------------------------------
-- 11. Recursos dos planos aplicados no banco (políticas restritivas)
--     - Sem assinatura obrigatória (subscriptions_enforced=false) nada muda para os usuários atuais.
--     - Com assinatura obrigatória (subscriptions_enforced=true), o aluno só acessa recursos liberados no plano.
--     - Equipe (owner, coach, nutritionist) não é aluna e não é afetada por estas travas.
--     - Histórico já registrado (sessões, evolução) continua legível; novas gravações exigem o recurso.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'training_assignments', 'workout_programs', 'workout_program_versions', 'training_microcycles',
    'workout_program_days', 'workout_program_blocks', 'workout_program_exercises', 'cardio_programs'
  ] loop
    execute format('drop policy if exists feature_training_guard on public.%I', t);
    execute format($f$create policy feature_training_guard on public.%I as restrictive for select to authenticated using (private.has_feature('training') or not private.has_role('student'))$f$, t);
  end loop;

  foreach t in array array[
    'workout_sessions', 'workout_session_exercises', 'workout_sets', 'exercise_substitutions'
  ] loop
    execute format('drop policy if exists feature_training_insert on public.%I', t);
    execute format($f$create policy feature_training_insert on public.%I as restrictive for insert to authenticated with check (private.has_feature('training') or not private.has_role('student'))$f$, t);
    execute format('drop policy if exists feature_training_update on public.%I', t);
    execute format($f$create policy feature_training_update on public.%I as restrictive for update to authenticated using (private.has_feature('training') or not private.has_role('student')) with check (private.has_feature('training') or not private.has_role('student'))$f$, t);
    execute format('drop policy if exists feature_training_delete on public.%I', t);
    execute format($f$create policy feature_training_delete on public.%I as restrictive for delete to authenticated using (private.has_feature('training') or not private.has_role('student'))$f$, t);
  end loop;

  foreach t in array array[
    'exercises', 'exercise_media', 'exercise_muscles', 'exercise_equipment', 'exercise_variations',
    'equipment', 'equipment_media', 'equipment_categories', 'exercise_categories', 'training_methods', 'training_divisions'
  ] loop
    execute format('drop policy if exists feature_library_guard on public.%I', t);
    execute format($f$create policy feature_library_guard on public.%I as restrictive for select to authenticated using (private.has_feature('exercise_library') or not private.has_role('student'))$f$, t);
  end loop;

  execute 'drop policy if exists feature_library_guard on public.muscle_groups';
  execute $f$create policy feature_library_guard on public.muscle_groups as restrictive for select to authenticated using (private.has_feature('exercise_library') or private.has_feature('anatomy_3d') or not private.has_role('student'))$f$;

  foreach t in array array['body_measurements', 'cardio_sessions', 'progress_photos', 'diet_meal_logs'] loop
    execute format('drop policy if exists feature_write_insert on public.%I', t);
    execute format($f$create policy feature_write_insert on public.%I as restrictive for insert to authenticated with check (private.has_feature(case when %L = 'diet_meal_logs' then 'nutrition' else 'evolution' end) or not private.has_role('student'))$f$, t, t);
    execute format('drop policy if exists feature_write_update on public.%I', t);
    execute format($f$create policy feature_write_update on public.%I as restrictive for update to authenticated using (private.has_feature(case when %L = 'diet_meal_logs' then 'nutrition' else 'evolution' end) or not private.has_role('student')) with check (private.has_feature(case when %L = 'diet_meal_logs' then 'nutrition' else 'evolution' end) or not private.has_role('student'))$f$, t, t, t, t);
    execute format('drop policy if exists feature_write_delete on public.%I', t);
    execute format($f$create policy feature_write_delete on public.%I as restrictive for delete to authenticated using (private.has_feature(case when %L = 'diet_meal_logs' then 'nutrition' else 'evolution' end) or not private.has_role('student'))$f$, t, t);
  end loop;

  foreach t in array array['posts', 'post_comments', 'post_likes', 'reports'] loop
    execute format('drop policy if exists feature_community_guard on public.%I', t);
    execute format($f$create policy feature_community_guard on public.%I as restrictive for all to authenticated using (private.has_feature('community') or not private.has_role('student')) with check (private.has_feature('community') or not private.has_role('student'))$f$, t);
  end loop;

  foreach t in array array['challenges', 'challenge_participants'] loop
    execute format('drop policy if exists feature_challenges_guard on public.%I', t);
    execute format($f$create policy feature_challenges_guard on public.%I as restrictive for all to authenticated using (private.has_feature('challenges') or not private.has_role('student')) with check (private.has_feature('challenges') or not private.has_role('student'))$f$, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 12. Storage das fotos de alimentos/pratos (bucket público de leitura; escrita só da equipe de nutrição)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('nutrition-media', 'nutrition-media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "limove_nutrition_media_read" on storage.objects;
create policy "limove_nutrition_media_read" on storage.objects for select to anon, authenticated using (bucket_id = 'nutrition-media');
drop policy if exists "limove_nutrition_media_insert" on storage.objects;
create policy "limove_nutrition_media_insert" on storage.objects for insert to authenticated with check (bucket_id = 'nutrition-media' and private.can_manage_nutrition());
drop policy if exists "limove_nutrition_media_update" on storage.objects;
create policy "limove_nutrition_media_update" on storage.objects for update to authenticated using (bucket_id = 'nutrition-media' and private.can_manage_nutrition()) with check (bucket_id = 'nutrition-media' and private.can_manage_nutrition());
drop policy if exists "limove_nutrition_media_delete" on storage.objects;
create policy "limove_nutrition_media_delete" on storage.objects for delete to authenticated using (bucket_id = 'nutrition-media' and private.can_manage_nutrition());

-- ---------------------------------------------------------------------------
-- 13. Auditoria das novas entidades principais
-- ---------------------------------------------------------------------------
drop trigger if exists audit_foods on public.foods;
create trigger audit_foods after insert or update or delete on public.foods for each row execute function private.audit_row_change();
drop trigger if exists audit_diet_plans on public.diet_plans;
create trigger audit_diet_plans after insert or update or delete on public.diet_plans for each row execute function private.audit_row_change();
drop trigger if exists audit_subscription_plans on public.subscription_plans;
create trigger audit_subscription_plans after insert or update or delete on public.subscription_plans for each row execute function private.audit_row_change();
drop trigger if exists audit_subscriptions on public.subscriptions;
create trigger audit_subscriptions after insert or update or delete on public.subscriptions for each row execute function private.audit_row_change();




