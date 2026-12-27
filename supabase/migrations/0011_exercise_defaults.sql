-- 0011: prescrição padrão no catálogo de exercícios (séries, repetições, descanso e tipo de carga)
-- Colunas opcionais: o construtor de treinos usa esses valores como padrão ao selecionar o exercício,
-- e o instrutor continua podendo sobrescrever por aluno/dia. Nenhum dado existente é alterado.

alter table public.exercises add column if not exists default_sets integer;
alter table public.exercises add column if not exists default_reps_min integer;
alter table public.exercises add column if not exists default_reps_max integer;
alter table public.exercises add column if not exists default_rest_sec integer;
alter table public.exercises add column if not exists default_load_mode text;

alter table public.exercises drop constraint if exists exercises_default_sets_check;
alter table public.exercises add constraint exercises_default_sets_check check (default_sets is null or (default_sets between 1 and 20));
alter table public.exercises drop constraint if exists exercises_default_reps_min_check;
alter table public.exercises add constraint exercises_default_reps_min_check check (default_reps_min is null or (default_reps_min between 1 and 200));
alter table public.exercises drop constraint if exists exercises_default_reps_max_check;
alter table public.exercises add constraint exercises_default_reps_max_check check (default_reps_max is null or (default_reps_max between 1 and 200));
alter table public.exercises drop constraint if exists exercises_default_reps_range_check;
alter table public.exercises add constraint exercises_default_reps_range_check check (default_reps_min is null or default_reps_max is null or default_reps_max >= default_reps_min);
alter table public.exercises drop constraint if exists exercises_default_rest_sec_check;
alter table public.exercises add constraint exercises_default_rest_sec_check check (default_rest_sec is null or (default_rest_sec between 0 and 900));
alter table public.exercises drop constraint if exists exercises_default_load_mode_check;
alter table public.exercises add constraint exercises_default_load_mode_check check (default_load_mode is null or default_load_mode in ('kg','bodyweight','percent','time','distance'));

update public.exercises set default_sets = 3, default_reps_min = 8, default_reps_max = 12, default_rest_sec = 90, default_load_mode = 'kg'
where default_sets is null;
