create or replace function private.can_manage_catalog()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.coach_has('can_manage_catalog'));
$$;

create or replace function private.can_manage_content()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.coach_has('can_manage_content'));
$$;

create or replace function private.can_manage_community()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.coach_has('can_manage_community'));
$$;

create or replace function private.can_manage_challenges()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_active_user() and (private.is_owner() or private.coach_has('can_manage_challenges'));
$$;

create or replace function private.can_read_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or (
      private.has_role('coach') and private.is_active_user()
      and (private.coach_has('can_create_programs') or private.coach_has('can_edit_programs') or private.coach_has('can_view_progress'))
      and exists (select 1 from public.workout_programs p where p.id = p_program and p.created_by = auth.uid())
    )
    or exists (
      select 1 from public.training_assignments a
      where a.program_id = p_program and a.student_id = auth.uid()
    );
$$;

create or replace function private.can_edit_program(p_program uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or (
      private.has_role('coach') and private.is_active_user()
      and (private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'))
      and exists (select 1 from public.workout_programs p where p.id = p_program and p.created_by = auth.uid())
    );
$$;

create or replace function private.can_read_version(p_version uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workout_program_versions v where v.id = p_version and private.can_read_program(v.program_id));
$$;

create or replace function private.can_edit_version(p_version uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.workout_program_versions v where v.id = p_version and private.can_edit_program(v.program_id));
$$;

create or replace function private.can_view_student_progress(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_access_student(p_student, 'can_view_progress');
$$;

create or replace function private.can_view_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_sessions s
    where s.id = p_session
      and (s.student_id = auth.uid() or private.can_access_student(s.student_id, 'can_view_progress'))
  );
$$;

create or replace function private.can_view_session_exercise(p_session_exercise uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_session_exercises se
    where se.id = p_session_exercise and private.can_view_session(se.session_id)
  );
$$;

create or replace function private.can_staff_manage_assignment(p_assignment uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or (
      private.has_role('coach') and private.is_active_user()
      and (private.coach_has('can_manage_codes') or private.coach_has('can_view_progress') or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'))
      and exists (
        select 1 from public.training_assignments a
        where a.id = p_assignment
          and (a.created_by = auth.uid() or (a.student_id is not null and private.coach_linked(auth.uid(), a.student_id)))
      )
    );
$$;

create or replace function private.can_view_challenge(p_challenge uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_owner()
    or private.can_manage_challenges()
    or exists (
      select 1 from public.challenges c
      where c.id = p_challenge
        and (
          (c.visibility = 'public' and c.status <> 'draft')
          or c.created_by = auth.uid()
          or exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = auth.uid())
        )
    );
$$;

create or replace function private.community_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.app_settings where key = 'community_enabled'), false);
$$;

-- Ativar RLS em todas as tabelas públicas
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Identidade
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or private.is_owner() or private.can_read_student_basic(id)
);
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid() or private.is_owner()) with check (id = auth.uid() or private.is_owner());

create policy user_roles_select on public.user_roles for select to authenticated using (user_id = auth.uid() or private.is_owner());
create policy user_roles_insert on public.user_roles for insert to authenticated with check (private.is_owner());
create policy user_roles_update on public.user_roles for update to authenticated using (private.is_owner()) with check (private.is_owner());
create policy user_roles_delete on public.user_roles for delete to authenticated using (private.is_owner());

create policy coach_permissions_select on public.coach_permissions for select to authenticated using (user_id = auth.uid() or private.is_owner());
create policy coach_permissions_insert on public.coach_permissions for insert to authenticated with check (private.is_owner());
create policy coach_permissions_update on public.coach_permissions for update to authenticated using (private.is_owner()) with check (private.is_owner());
create policy coach_permissions_delete on public.coach_permissions for delete to authenticated using (private.is_owner());

create policy coach_students_select on public.coach_students for select to authenticated using (
  coach_id = auth.uid() or student_id = auth.uid() or private.is_owner()
);
create policy coach_students_insert on public.coach_students for insert to authenticated with check (
  private.is_owner() or (
    coach_id = auth.uid() and private.coach_has('can_manage_students')
    and exists (select 1 from public.profiles p where p.id = student_id and p.status = 'active')
    and exists (select 1 from public.user_roles ur where ur.user_id = student_id and ur.role = 'student')
  )
);
create policy coach_students_delete on public.coach_students for delete to authenticated using (coach_id = auth.uid() or private.is_owner());

create policy user_settings_select on public.user_settings for select to authenticated using (user_id = auth.uid());
create policy user_settings_insert on public.user_settings for insert to authenticated with check (user_id = auth.uid());
create policy user_settings_update on public.user_settings for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy audit_log_select on public.audit_log for select to authenticated using (private.is_owner());

create policy app_settings_select on public.app_settings for select to authenticated using (true);
create policy app_settings_insert on public.app_settings for insert to authenticated with check (private.is_owner());
create policy app_settings_update on public.app_settings for update to authenticated using (private.is_owner()) with check (private.is_owner());
create policy app_settings_delete on public.app_settings for delete to authenticated using (private.is_owner());

-- Biblioteca
create policy muscle_groups_select on public.muscle_groups for select to authenticated using (private.is_active_user());
create policy muscle_groups_write on public.muscle_groups for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy exercise_categories_select on public.exercise_categories for select to authenticated using (private.is_active_user());
create policy exercise_categories_write on public.exercise_categories for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy equipment_categories_select on public.equipment_categories for select to authenticated using (private.is_active_user());
create policy equipment_categories_write on public.equipment_categories for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy equipment_select on public.equipment for select to authenticated using (
  private.is_active_user() and (status = 'active' or private.can_manage_catalog())
);
create policy equipment_write on public.equipment for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy equipment_media_select on public.equipment_media for select to authenticated using (private.is_active_user());
create policy equipment_media_write on public.equipment_media for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy equipment_history_select on public.equipment_history for select to authenticated using (private.can_manage_catalog());

create policy exercises_select on public.exercises for select to authenticated using (
  private.is_active_user() and (status = 'active' or private.can_manage_catalog())
);
create policy exercises_write on public.exercises for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy exercise_media_select on public.exercise_media for select to authenticated using (private.is_active_user());
create policy exercise_media_write on public.exercise_media for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy exercise_muscles_select on public.exercise_muscles for select to authenticated using (private.is_active_user());
create policy exercise_muscles_write on public.exercise_muscles for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy exercise_equipment_select on public.exercise_equipment for select to authenticated using (private.is_active_user());
create policy exercise_equipment_write on public.exercise_equipment for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy exercise_variations_select on public.exercise_variations for select to authenticated using (private.is_active_user());
create policy exercise_variations_write on public.exercise_variations for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy training_methods_select on public.training_methods for select to authenticated using (private.is_active_user() and (status = 'active' or private.can_manage_catalog()));
create policy training_methods_write on public.training_methods for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy training_divisions_select on public.training_divisions for select to authenticated using (private.is_active_user() and (status = 'active' or private.can_manage_catalog()));
create policy training_divisions_write on public.training_divisions for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy content_items_select on public.content_items for select to authenticated using (private.is_active_user() and ((status = 'active' and (audience = 'all' or (audience = 'students' and private.has_role('student')) or (audience = 'coaches' and private.has_role('coach')))) or private.can_manage_content()));
create policy content_items_write on public.content_items for all to authenticated using (private.can_manage_content()) with check (private.can_manage_content());

-- Modelos
create policy templates_select on public.workout_templates for select to authenticated using (
  private.is_active_user() and (status = 'active' or private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'))
);
create policy templates_write on public.workout_templates for all to authenticated using (
  private.is_active_user() and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'))
) with check (
  private.is_active_user() and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'))
);
create policy template_days_all on public.workout_template_days for all to authenticated using (
  exists (select 1 from public.workout_templates t where t.id = template_id and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')))
) with check (
  exists (select 1 from public.workout_templates t where t.id = template_id and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')))
);
create policy template_blocks_all on public.workout_template_blocks for all to authenticated using (
  exists (select 1 from public.workout_template_days d join public.workout_templates t on t.id = d.template_id where d.id = day_id and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')))
) with check (
  exists (select 1 from public.workout_template_days d join public.workout_templates t on t.id = d.template_id where d.id = day_id and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')))
);
create policy template_exercises_all on public.workout_template_exercises for all to authenticated using (
  exists (select 1 from public.workout_template_blocks b join public.workout_template_days d on d.id = b.day_id join public.workout_templates t on t.id = d.template_id where b.id = block_id and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')))
) with check (
  exists (select 1 from public.workout_template_blocks b join public.workout_template_days d on d.id = b.day_id join public.workout_templates t on t.id = d.template_id where b.id = block_id and (private.is_owner() or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')))
);

-- Programas
create policy programs_select on public.workout_programs for select to authenticated using (private.can_read_program(id));
create policy programs_insert on public.workout_programs for insert to authenticated with check (
  private.is_active_user() and (private.is_owner() or private.coach_has('can_create_programs'))
);
create policy programs_update on public.workout_programs for update to authenticated using (private.can_edit_program(id)) with check (private.can_edit_program(id));
create policy programs_delete on public.workout_programs for delete to authenticated using (private.is_owner());

create policy versions_select on public.workout_program_versions for select to authenticated using (private.can_read_program(program_id));
create policy versions_insert on public.workout_program_versions for insert to authenticated with check (private.can_edit_program(program_id));
create policy versions_update on public.workout_program_versions for update to authenticated using (private.can_edit_program(program_id)) with check (private.can_edit_program(program_id));
create policy versions_delete on public.workout_program_versions for delete to authenticated using (private.is_owner() and status = 'draft');

create policy mesocycles_select on public.training_mesocycles for select to authenticated using (private.can_read_version(version_id));
create policy mesocycles_insert on public.training_mesocycles for insert to authenticated with check (private.can_edit_version(version_id));
create policy mesocycles_update on public.training_mesocycles for update to authenticated using (private.can_edit_version(version_id)) with check (private.can_edit_version(version_id));
create policy mesocycles_delete on public.training_mesocycles for delete to authenticated using (private.can_edit_version(version_id));
create policy microcycles_select on public.training_microcycles for select to authenticated using (private.can_read_version(version_id));
create policy microcycles_insert on public.training_microcycles for insert to authenticated with check (private.can_edit_version(version_id));
create policy microcycles_update on public.training_microcycles for update to authenticated using (private.can_edit_version(version_id)) with check (private.can_edit_version(version_id));
create policy microcycles_delete on public.training_microcycles for delete to authenticated using (private.can_edit_version(version_id));
create policy program_days_select on public.workout_program_days for select to authenticated using (
  exists (select 1 from public.training_microcycles m where m.id = microcycle_id and private.can_read_version(m.version_id))
);
create policy program_days_write on public.workout_program_days for all to authenticated using (
  exists (select 1 from public.training_microcycles m where m.id = microcycle_id and private.can_edit_version(m.version_id))
) with check (
  exists (select 1 from public.training_microcycles m where m.id = microcycle_id and private.can_edit_version(m.version_id))
);
create policy program_blocks_select on public.workout_program_blocks for select to authenticated using (
  exists (select 1 from public.workout_program_days d join public.training_microcycles m on m.id = d.microcycle_id where d.id = day_id and private.can_read_version(m.version_id))
);
create policy program_blocks_write on public.workout_program_blocks for all to authenticated using (
  exists (select 1 from public.workout_program_days d join public.training_microcycles m on m.id = d.microcycle_id where d.id = day_id and private.can_edit_version(m.version_id))
) with check (
  exists (select 1 from public.workout_program_days d join public.training_microcycles m on m.id = d.microcycle_id where d.id = day_id and private.can_edit_version(m.version_id))
);
create policy program_exercises_select on public.workout_program_exercises for select to authenticated using (
  exists (select 1 from public.workout_program_blocks b join public.workout_program_days d on d.id = b.day_id join public.training_microcycles m on m.id = d.microcycle_id where b.id = block_id and private.can_read_version(m.version_id))
);
create policy program_exercises_write on public.workout_program_exercises for all to authenticated using (
  exists (select 1 from public.workout_program_blocks b join public.workout_program_days d on d.id = b.day_id join public.training_microcycles m on m.id = d.microcycle_id where b.id = block_id and private.can_edit_version(m.version_id))
) with check (
  exists (select 1 from public.workout_program_blocks b join public.workout_program_days d on d.id = b.day_id join public.training_microcycles m on m.id = d.microcycle_id where b.id = block_id and private.can_edit_version(m.version_id))
);
create policy cardio_programs_select on public.cardio_programs for select to authenticated using (private.can_read_version(version_id));
create policy cardio_programs_write on public.cardio_programs for all to authenticated using (private.can_edit_version(version_id)) with check (private.can_edit_version(version_id));

-- Atribuições e ciclos
create policy assignments_select on public.training_assignments for select to authenticated using (
  student_id = auth.uid() or private.can_staff_manage_assignment(id)
);
create policy assignments_insert on public.training_assignments for insert to authenticated with check (
  private.is_owner() or (
    private.is_active_user() and (private.coach_has('can_manage_codes') or private.coach_has('can_create_programs') or private.coach_has('can_edit_programs'))
    and (student_id is null or private.coach_linked(auth.uid(), student_id))
  )
);
create policy assignments_update on public.training_assignments for update to authenticated using (private.can_staff_manage_assignment(id)) with check (private.can_staff_manage_assignment(id));
create policy assignments_delete on public.training_assignments for delete to authenticated using (private.is_owner() and status in ('pending', 'cancelled', 'revoked'));

create policy cycles_select on public.training_cycles for select to authenticated using (
  student_id = auth.uid() or private.can_access_student(student_id, 'can_view_progress')
);
create policy cycles_write on public.training_cycles for all to authenticated using (
  private.is_owner() or (private.is_active_user() and (private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')) and private.coach_linked(auth.uid(), student_id))
) with check (
  private.is_owner() or (private.is_active_user() and (private.coach_has('can_create_programs') or private.coach_has('can_edit_programs')) and private.coach_linked(auth.uid(), student_id))
);

-- Sessões
create policy sessions_select on public.workout_sessions for select to authenticated using (private.can_view_session(id));
create policy sessions_insert on public.workout_sessions for insert to authenticated with check (student_id = auth.uid() and private.is_active_user());
create policy sessions_update on public.workout_sessions for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy sessions_delete on public.workout_sessions for delete to authenticated using (private.is_owner());

create policy session_exercises_select on public.workout_session_exercises for select to authenticated using (private.can_view_session(session_id));
create policy session_exercises_insert on public.workout_session_exercises for insert to authenticated with check (private.owns_session(session_id));
create policy session_exercises_update on public.workout_session_exercises for update to authenticated using (private.owns_session(session_id)) with check (private.owns_session(session_id));
create policy session_exercises_delete on public.workout_session_exercises for delete to authenticated using (private.owns_session(session_id));

create policy sets_select on public.workout_sets for select to authenticated using (private.can_view_session_exercise(session_exercise_id));
create policy sets_insert on public.workout_sets for insert to authenticated with check (private.owns_session_exercise(session_exercise_id));
create policy sets_update on public.workout_sets for update to authenticated using (private.owns_session_exercise(session_exercise_id)) with check (private.owns_session_exercise(session_exercise_id));
create policy sets_delete on public.workout_sets for delete to authenticated using (private.owns_session_exercise(session_exercise_id));

create policy substitutions_select on public.exercise_substitutions for select to authenticated using (private.can_view_session_exercise(session_exercise_id));
create policy substitutions_insert on public.exercise_substitutions for insert to authenticated with check (private.owns_session_exercise(session_exercise_id));
create policy substitutions_delete on public.exercise_substitutions for delete to authenticated using (private.owns_session_exercise(session_exercise_id));

create policy personal_records_select on public.personal_records for select to authenticated using (
  student_id = auth.uid() or private.can_access_student(student_id, 'can_view_progress')
);

-- Cardio, medidas e fotos
create policy cardio_sessions_select on public.cardio_sessions for select to authenticated using (
  student_id = auth.uid() or private.can_access_student(student_id, 'can_view_progress')
);
create policy cardio_sessions_insert on public.cardio_sessions for insert to authenticated with check (student_id = auth.uid() and private.is_active_user());
create policy cardio_sessions_update on public.cardio_sessions for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy cardio_sessions_delete on public.cardio_sessions for delete to authenticated using (student_id = auth.uid());

create policy measurements_select on public.body_measurements for select to authenticated using (
  student_id = auth.uid() or private.is_owner() or private.can_access_student(student_id, 'can_view_progress')
);
create policy measurements_insert on public.body_measurements for insert to authenticated with check ((student_id = auth.uid() and private.is_active_user()) or private.is_owner());
create policy measurements_update on public.body_measurements for update to authenticated using (student_id = auth.uid() or private.is_owner()) with check (student_id = auth.uid() or private.is_owner());
create policy measurements_delete on public.body_measurements for delete to authenticated using (student_id = auth.uid() or private.is_owner());

create policy progress_photos_all on public.progress_photos for all to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid() and private.is_active_user());
create policy progress_reports_select on public.progress_reports for select to authenticated using (
  student_id = auth.uid() or private.can_access_student(student_id, 'can_view_progress')
);

-- Comunidade
create policy posts_select on public.posts for select to authenticated using (
  private.is_active_user() and (
    private.can_manage_community()
    or (
      (moderation_status = 'visible' or author_id = auth.uid())
      and (visibility = 'public' or author_id = auth.uid())
      and not exists (select 1 from public.blocked_users b where b.blocker_id = auth.uid() and b.blocked_id = posts.author_id)
    )
  )
);
create policy posts_insert on public.posts for insert to authenticated with check (
  author_id = auth.uid() and private.is_active_user() and private.community_enabled()
);
create policy posts_update on public.posts for update to authenticated using (
  author_id = auth.uid() or private.can_manage_community()
) with check (
  author_id = auth.uid() or private.can_manage_community()
);
create policy posts_delete on public.posts for delete to authenticated using (author_id = auth.uid() or private.can_manage_community());

create policy comments_select on public.post_comments for select to authenticated using (
  private.can_manage_community()
  or ((moderation_status = 'visible' or author_id = auth.uid()) and exists (select 1 from public.posts p where p.id = post_id))
);
create policy comments_insert on public.post_comments for insert to authenticated with check (
  author_id = auth.uid() and private.is_active_user() and private.community_enabled()
  and exists (select 1 from public.posts p where p.id = post_id and p.moderation_status = 'visible' and (p.visibility = 'public' or p.author_id = auth.uid()))
);
create policy comments_update on public.post_comments for update to authenticated using (author_id = auth.uid() or private.can_manage_community()) with check (author_id = auth.uid() or private.can_manage_community());
create policy comments_delete on public.post_comments for delete to authenticated using (author_id = auth.uid() or private.can_manage_community());

create policy likes_select on public.post_likes for select to authenticated using (private.is_active_user());
create policy likes_insert on public.post_likes for insert to authenticated with check (
  user_id = auth.uid() and private.is_active_user() and private.community_enabled()
  and exists (select 1 from public.posts p where p.id = post_id and p.moderation_status = 'visible' and (p.visibility = 'public' or p.author_id = auth.uid()))
);
create policy likes_delete on public.post_likes for delete to authenticated using (user_id = auth.uid());

create policy reports_select on public.reports for select to authenticated using (reporter_id = auth.uid() or private.can_manage_community());
create policy reports_insert on public.reports for insert to authenticated with check (reporter_id = auth.uid() and private.is_active_user());
create policy reports_update on public.reports for update to authenticated using (private.can_manage_community()) with check (private.can_manage_community());

create policy blocked_users_all on public.blocked_users for all to authenticated using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy challenges_select on public.challenges for select to authenticated using (private.can_view_challenge(id));
create policy challenges_insert on public.challenges for insert to authenticated with check (
  private.is_owner() or (
    created_by = auth.uid() and visibility = 'private' and private.is_active_user() and private.community_enabled()
  )
);
create policy challenges_update on public.challenges for update to authenticated using (
  private.is_owner() or private.can_manage_challenges() or (created_by = auth.uid() and visibility = 'private')
) with check (
  private.is_owner() or private.can_manage_challenges() or (created_by = auth.uid() and visibility = 'private')
);
create policy challenges_delete on public.challenges for delete to authenticated using (
  private.is_owner() or private.can_manage_challenges() or (created_by = auth.uid() and visibility = 'private')
);

create policy challenge_participants_select on public.challenge_participants for select to authenticated using (private.can_view_challenge(challenge_id));
create policy challenge_participants_insert on public.challenge_participants for insert to authenticated with check (
  private.is_owner() or private.can_manage_challenges()
  or exists (select 1 from public.challenges c where c.id = challenge_id and c.created_by = auth.uid())
  or (
    user_id = auth.uid() and private.is_active_user()
    and exists (select 1 from public.challenges c where c.id = challenge_id and c.visibility = 'public' and c.status = 'active' and current_date <= c.ends_on)
  )
);
create policy challenge_participants_update on public.challenge_participants for update to authenticated using (
  private.is_owner() or private.can_manage_challenges()
  or exists (select 1 from public.challenges c where c.id = challenge_id and c.created_by = auth.uid())
) with check (
  private.is_owner() or private.can_manage_challenges()
  or exists (select 1 from public.challenges c where c.id = challenge_id and c.created_by = auth.uid())
);
create policy challenge_participants_delete on public.challenge_participants for delete to authenticated using (
  user_id = auth.uid() or private.is_owner() or private.can_manage_challenges()
  or exists (select 1 from public.challenges c where c.id = challenge_id and c.created_by = auth.uid())
);

create policy achievements_select on public.achievements for select to authenticated using (private.is_active_user() and (is_active or private.is_owner()));
create policy achievements_write on public.achievements for all to authenticated using (private.is_owner()) with check (private.is_owner());
create policy user_achievements_select on public.user_achievements for select to authenticated using (
  user_id = auth.uid() or private.is_owner() or private.can_access_student(user_id, 'can_view_progress')
);
