-- 0019: coluna created_by em diet_assignments (usada pela trigger de publicação de dieta ao criar a atribuição ativa).
alter table public.diet_assignments add column if not exists created_by uuid references public.profiles(id) on delete set null;
