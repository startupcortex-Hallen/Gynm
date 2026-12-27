create or replace function private.owns_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and exists (select 1 from public.workout_sessions s where s.id = p_session and s.student_id = auth.uid());
$$;

create or replace function private.owns_session_exercise(p_session_exercise uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and exists (
    select 1 from public.workout_session_exercises se
    join public.workout_sessions s on s.id = se.session_id
    where se.id = p_session_exercise and s.student_id = auth.uid()
  );
$$;

create or replace function private.can_view_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_sessions s
    where s.id = p_session
      and (
        (s.student_id = auth.uid() and private.is_active_user())
        or private.can_access_student(s.student_id, 'can_view_progress')
      )
  );
$$;

create or replace function private.can_read_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (
    private.is_owner()
    or (
      private.has_role('coach')
      and (private.coach_has('can_create_programs') or private.coach_has('can_edit_programs') or private.coach_has('can_view_progress'))
      and exists (select 1 from public.workout_programs p where p.id = p_program and p.created_by = auth.uid())
    )
    or exists (
      select 1 from public.training_assignments a
      where a.program_id = p_program and a.student_id = auth.uid()
    )
  );
$$;

create or replace function private.can_view_challenge(p_challenge uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (
    private.is_owner()
    or private.can_manage_challenges()
    or exists (
      select 1 from public.challenges c
      where c.id = p_challenge
        and (
          (c.visibility = 'public' and c.status <> 'draft')
          or c.created_by = auth.uid()
          or exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = auth.uid())
        )
    )
  );
$$;

drop policy if exists assignments_select on public.training_assignments;
create policy assignments_select on public.training_assignments for select to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.can_staff_manage_assignment(id)
);

drop policy if exists cycles_select on public.training_cycles;
create policy cycles_select on public.training_cycles for select to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists sessions_update on public.workout_sessions;
create policy sessions_update on public.workout_sessions for update to authenticated using (student_id = auth.uid() and private.is_active_user()) with check (student_id = auth.uid() and private.is_active_user());

drop policy if exists personal_records_select on public.personal_records;
create policy personal_records_select on public.personal_records for select to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists cardio_sessions_select on public.cardio_sessions;
create policy cardio_sessions_select on public.cardio_sessions for select to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists cardio_sessions_update on public.cardio_sessions;
create policy cardio_sessions_update on public.cardio_sessions for update to authenticated using (student_id = auth.uid() and private.is_active_user()) with check (student_id = auth.uid() and private.is_active_user());
drop policy if exists cardio_sessions_delete on public.cardio_sessions;
create policy cardio_sessions_delete on public.cardio_sessions for delete to authenticated using (student_id = auth.uid() and private.is_active_user());

drop policy if exists measurements_select on public.body_measurements;
create policy measurements_select on public.body_measurements for select to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);
drop policy if exists measurements_update on public.body_measurements;
create policy measurements_update on public.body_measurements for update to authenticated using ((student_id = auth.uid() and private.is_active_user()) or private.is_owner()) with check ((student_id = auth.uid() and private.is_active_user()) or private.is_owner());
drop policy if exists measurements_delete on public.body_measurements;
create policy measurements_delete on public.body_measurements for delete to authenticated using ((student_id = auth.uid() and private.is_active_user()) or private.is_owner());

drop policy if exists progress_photos_all on public.progress_photos;
create policy progress_photos_all on public.progress_photos for all to authenticated using (student_id = auth.uid() and private.is_active_user()) with check (student_id = auth.uid() and private.is_active_user());

drop policy if exists progress_reports_select on public.progress_reports;
create policy progress_reports_select on public.progress_reports for select to authenticated using (
  (student_id = auth.uid() and private.is_active_user()) or private.can_access_student(student_id, 'can_view_progress')
);

drop policy if exists user_achievements_select on public.user_achievements;
create policy user_achievements_select on public.user_achievements for select to authenticated using (
  (user_id = auth.uid() and private.is_active_user()) or private.is_owner() or private.can_access_student(user_id, 'can_view_progress')
);
