-- 0022: ao ativar uma atribuição criada por um personal (inclusive quando o aluno
-- resgata um código de acesso), vincula automaticamente o aluno ao personal criador.
-- Assim o aluno aparece na lista de alunos do personal (RLS de profiles/coach_students)
-- e o profissional passa a acompanhar treino, evolução e histórico desse aluno.

create or replace function private.link_coach_on_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.student_id is not null and new.created_by is not null and new.student_id <> new.created_by then
    if exists (
      select 1 from public.user_roles ur
      where ur.user_id = new.created_by and ur.role = 'coach'
    ) then
      insert into public.coach_students(coach_id, student_id, created_by)
      values (new.created_by, new.student_id, new.created_by)
      on conflict (coach_id, student_id) do nothing;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists training_assignments_link_coach on public.training_assignments;
create trigger training_assignments_link_coach
  after insert or update of student_id, status, created_by on public.training_assignments
  for each row execute function private.link_coach_on_assignment();

-- Garante vínculo também para atribuições ativas já existentes criadas por personais.
insert into public.coach_students(coach_id, student_id, created_by)
select distinct a.created_by, a.student_id, a.created_by
from public.training_assignments a
join public.user_roles ur on ur.user_id = a.created_by and ur.role = 'coach'
where a.student_id is not null and a.student_id <> a.created_by
on conflict (coach_id, student_id) do nothing;
