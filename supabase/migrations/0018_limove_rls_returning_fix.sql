-- 0018: correção de RLS para INSERT ... RETURNING em diet_plans e diet_plan_versions.
-- A política de SELECT original chamava um helper que consultava a própria linha nova;
-- durante o RETURNING essa linha ainda não é visível para a subconsulta do helper,
-- fazendo o insert da nutricionista verificar falhar mesmo com permissão válida.
-- As ramificações diretas abaixo usam apenas colunas da própria linha e vínculos já existentes.

drop policy if exists diet_plans_select on public.diet_plans;
create policy diet_plans_select on public.diet_plans for select to authenticated using (
  private.can_read_diet_plan(id)
  or (private.is_active_user() and student_id = auth.uid())
  or (
    private.nutritionist_verified()
    and (created_by = auth.uid() or nutritionist_id = auth.uid())
    and private.nutritionist_linked(auth.uid(), student_id)
  )
);

drop policy if exists diet_versions_select on public.diet_plan_versions;
create policy diet_versions_select on public.diet_plan_versions for select to authenticated using (
  private.can_read_diet_version(id)
  or private.can_manage_diet_plan(plan_id)
  or private.is_owner()
);
