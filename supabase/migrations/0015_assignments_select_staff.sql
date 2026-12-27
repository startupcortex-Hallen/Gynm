-- 0015: política de SELECT por colunas da própria linha para treinadores em training_assignments.
-- A política anterior dependia de uma subconsulta (can_staff_manage_assignment) que não enxerga
-- a linha recém-inserida durante o RETURNING de um INSERT. Esta política é equivalente em
-- permissão (treinador ativo, com permissão de treino, criador da atribuição ou vinculado ao aluno)
-- e faz com que insert(...).select() funcione também para treinadores.

drop policy if exists assignments_select_staff on public.training_assignments;
create policy assignments_select_staff on public.training_assignments
  for select to authenticated
  using (
    private.is_active_user()
    and private.has_role('coach')
    and (
      private.coach_has('can_manage_codes')
      or private.coach_has('can_view_progress')
      or private.coach_has('can_create_programs')
      or private.coach_has('can_edit_programs')
    )
    and (
      created_by = auth.uid()
      or (student_id is not null and private.coach_linked(auth.uid(), student_id))
    )
  );
