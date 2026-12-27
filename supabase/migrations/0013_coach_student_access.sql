-- 0013: treinador vinculado lê a estrutura dos treinos dos seus alunos e edita dados básicos do aluno

-- 1) Leitura de programas/versões/dias/blocos/exercícios:
--    além do proprietário e do criador do programa, o treinador com can_view_progress
--    pode ler programas atribuídos a alunos vinculados a ele.
create or replace function private.can_read_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or (
      private.has_role('coach') and private.is_active_user()
      and (private.coach_has('can_create_programs') or private.coach_has('can_edit_programs') or private.coach_has('can_view_progress') or private.coach_has('can_manage_codes'))
      and exists (select 1 from public.workout_programs p where p.id = p_program and p.created_by = auth.uid())
    )
    or exists (
      select 1 from public.training_assignments a
      where a.program_id = p_program and a.student_id = auth.uid()
    )
    or (
      private.has_role('coach') and private.is_active_user()
      and private.coach_has('can_view_progress')
      and exists (
        select 1 from public.training_assignments a
        where a.program_id = p_program
          and a.student_id is not null
          and a.status in ('active', 'paused', 'completed', 'expired', 'replaced')
          and private.coach_linked(auth.uid(), a.student_id)
      )
    );
$$;

-- 2) Treinador com can_manage_students pode editar dados cadastrais básicos de alunos vinculados.
--    O trigger profiles_guard continua protegendo status, e-mail, id, anamnese, onboarding e avatar.
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (
    id = auth.uid()
    or private.is_owner()
    or (
      private.has_role('coach') and private.is_active_user()
      and private.coach_has('can_manage_students')
      and private.coach_linked(auth.uid(), id)
    )
  )
  with check (
    id = auth.uid()
    or private.is_owner()
    or (
      private.has_role('coach') and private.is_active_user()
      and private.coach_has('can_manage_students')
      and private.coach_linked(auth.uid(), id)
    )
  );

create or replace function private.guard_profile_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.is_owner(auth.uid()) then
    new.status := old.status;
    new.suspended_at := old.suspended_at;
    new.suspended_by := old.suspended_by;
    new.suspension_reason := old.suspension_reason;
    new.archived_at := old.archived_at;
    new.email := old.email;
    new.id := old.id;
    new.created_at := old.created_at;
    if auth.uid() <> old.id then
      new.anamnesis := old.anamnesis;
      new.onboarding_completed := old.onboarding_completed;
      new.avatar_path := old.avatar_path;
      new.bio := old.bio;
    end if;
  end if;
  return new;
end $$;
