-- 0014: índices para consultas frequentes do app e do painel (sem alterar dados)

create index if not exists exercises_status_name_idx on public.exercises (status, name);
create index if not exists exercises_muscle_status_idx on public.exercises (primary_muscle_group_id, status);
create index if not exists exercise_muscles_muscle_idx on public.exercise_muscles (muscle_group_id);
create index if not exists exercise_equipment_equipment_idx on public.exercise_equipment (equipment_id);
create index if not exists training_microcycles_version_idx on public.training_microcycles (version_id, week_number);
create index if not exists program_days_microcycle_idx on public.workout_program_days (microcycle_id, position);
create index if not exists program_days_scheduled_idx on public.workout_program_days (scheduled_date) where scheduled_date is not null;
create index if not exists program_blocks_day_idx on public.workout_program_blocks (day_id, position);
create index if not exists program_exercises_block_idx on public.workout_program_exercises (block_id, position);
create index if not exists assignments_version_idx on public.training_assignments (program_version_id);
create index if not exists assignments_created_by_idx on public.training_assignments (created_by);
