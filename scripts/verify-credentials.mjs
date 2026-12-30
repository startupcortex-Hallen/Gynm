import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_PASSWORD;
const studentEmail = process.env.E2E_STUDENT_EMAIL;
if (!url || !key || !service || !ownerEmail || !ownerPassword || !studentEmail) { console.error('Ambiente incompleto.'); process.exit(1); }
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }
const stamp = Date.now();
const created = { users: [], programId: null, planId: null, versionId: null };

const { data: { users } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
const student = users.find((u) => u.email === studentEmail.trim().toLowerCase());
const { data: exercise } = await svc.from('exercises').select('id').eq('status', 'active').limit(1).maybeSingle();
const payload = (name) => ({
  name, objective: 'Teste regra profissional', description: 'Verificação temporária', level: 'beginner', frequency_per_week: 1, duration_weeks: 1, estimated_duration_min: 30, change_summary: 'Teste CREF',
  microcycles: [{ week_number: 1, label: 'Semana 1', mesocycle_position: 1, mesocycle_name: 'Meso 1', mesocycle_focus: '', mesocycle_start_week: 1, mesocycle_end_week: 1, is_deload: false, volume_multiplier: 1, intensity_multiplier: 1, notes: '',
    days: [{ weekday: 1, scheduled_date: '2026-12-31', label: 'A', title: 'Treino teste CREF', focus: 'Teste', estimated_duration_min: 30,
      blocks: [{ block_type: 'main', group_key: null, method_id: null, rounds: 1, rest_sec: 60, label: 'Bloco principal', exercises: [{ exercise_id: exercise?.id, equipment_id: null, sets: 3, reps_min: 8, reps_max: 12, load_mode: 'kg', load_kg: null, intensity_pct: null, rpe_target: 8, rest_sec: 90, tempo: null, duration_sec: null, notes: null, substitution_allowed: true, progression_rule: {} }] }],
      cardio_programs: [] }] }],
});

try {
  const owner = client();
  const ownerLogin = await owner.auth.signInWithPassword({ email: ownerEmail.trim().toLowerCase(), password: ownerPassword });
  check('Login da proprietária', !ownerLogin.error, ownerLogin.error?.message);

  // ------------------------------------------------------------------ Contas temporárias
  const coachEmail = `coach.cref.${stamp}@vetor.test`;
  const nutriEmail = `nutri.crn.${stamp}@vetor.test`;
  const tempPass = `Cred${String(stamp).slice(-7)}#Lv`;
  const tempStudentEmail = `student.cred.${stamp}@vetor.test`;
  const mkUser = async (email, name) => { const r = await svc.auth.admin.createUser({ email, password: tempPass, email_confirm: true, user_metadata: { full_name: name } }); if (r.error || !r.data.user) throw new Error(r.error?.message ?? 'createUser falhou'); created.users.push(r.data.user.id); return r.data.user.id; };
  const coachId = await mkUser(coachEmail, 'Coach CREF Teste');
  const nutriId = await mkUser(nutriEmail, 'Nutri CRN Teste');
  const tempStudentId = await mkUser(tempStudentEmail, 'Aluno Cred Teste');
  await svc.from('user_roles').delete().eq('user_id', coachId).eq('role', 'student');
  await svc.from('user_roles').upsert({ user_id: coachId, role: 'coach' }, { onConflict: 'user_id,role' });
  await svc.from('coach_permissions').upsert({ user_id: coachId, can_manage_students: true, can_create_programs: true, can_edit_programs: true, can_manage_codes: true, can_view_progress: true, can_view_reports: true }, { onConflict: 'user_id' });
  await svc.from('user_roles').delete().eq('user_id', nutriId).eq('role', 'student');
  await svc.from('user_roles').upsert({ user_id: nutriId, role: 'nutritionist' }, { onConflict: 'user_id,role' });
  await svc.from('nutritionist_students').upsert({ nutritionist_id: nutriId, student_id: tempStudentId, status: 'active' });
  await svc.from('coach_students').upsert({ coach_id: coachId, student_id: tempStudentId }, { onConflict: 'coach_id,student_id' });

  // ------------------------------------------------------------------ Registro obrigatório para verificar
  const badNutri = await svc.from('nutritionist_profiles').insert({ user_id: nutriId, verification_status: 'verified', council: 'CRN', professional_registration: '', registration_uf: 'SP' });
  check('CRN: verificação bloqueada sem número de registro', Boolean(badNutri.error), badNutri.error?.message?.slice(0, 90));
  const badCouncil = await svc.from('nutritionist_profiles').upsert({ user_id: nutriId, verification_status: 'verified', council: 'Outro', professional_registration: '12345', registration_uf: 'SP' }, { onConflict: 'user_id' });
  check('CRN: verificação bloqueada com conselho diferente de CRN', Boolean(badCouncil.error), badCouncil.error?.message?.slice(0, 90));
  const okNutri = await svc.from('nutritionist_profiles').upsert({ user_id: nutriId, verification_status: 'verified', council: 'CRN-3', professional_registration: 'CRN-12345', registration_uf: 'SP', verified_at: new Date().toISOString() }, { onConflict: 'user_id' });
  check('CRN: nutricionista verificada com conselho CRN + registro + UF', !okNutri.error, okNutri.error?.message);

  const badCoach = await svc.from('coach_profiles').insert({ user_id: coachId, verification_status: 'verified', council: 'CREF', professional_registration: '', registration_uf: 'SP' });
  check('CREF: verificação bloqueada sem número de registro', Boolean(badCoach.error), badCoach.error?.message?.slice(0, 90));
  const badCoachCouncil = await svc.from('coach_profiles').upsert({ user_id: coachId, verification_status: 'verified', council: 'CRN', professional_registration: '123456', registration_uf: 'SP' }, { onConflict: 'user_id' });
  check('CREF: verificação bloqueada com conselho diferente de CREF', Boolean(badCoachCouncil.error), badCoachCouncil.error?.message?.slice(0, 90));
  const pendingCoach = await svc.from('coach_profiles').upsert({ user_id: coachId, verification_status: 'pending', council: 'CREF', professional_registration: '123456-G/SP', registration_uf: 'SP' }, { onConflict: 'user_id' });
  check('CREF: perfil pendente cadastrado com registro', !pendingCoach.error, pendingCoach.error?.message);

  // ------------------------------------------------------------------ Proprietária (admin) NÃO prescreve
  const ownerProgram = await owner.from('workout_programs').insert({ name: `Admin indevido ${stamp}`, created_by: ownerLogin.data.user.id }).select('id');
  check('Admin: RLS bloqueia criar treino diretamente', Boolean(ownerProgram.error) || (ownerProgram.data ?? []).length === 0, ownerProgram.error?.message?.slice(0, 90) ?? 'inseriu');
  for (const row of ownerProgram.data ?? []) { created.programId = row.id; }
  const ownerRpc = await owner.rpc('save_workout_program', { p_program_id: null, p_payload: payload(`Admin RPC indevido ${stamp}`), p_publish: false, p_student_id: null });
  check('Admin: RPC de treino bloqueia prescrição sem CREF', Boolean(ownerRpc.error) && /CREF/i.test(ownerRpc.error.message), ownerRpc.error?.message?.slice(0, 120) ?? 'permitiu');
  const ownerDiet = await owner.from('diet_plans').insert({ student_id: student.id, name: `Dieta admin indevida ${stamp}`, created_by: ownerLogin.data.user.id, status: 'draft' }).select('id');
  check('Admin: RLS bloqueia criar plano alimentar sem CRN', Boolean(ownerDiet.error) || (ownerDiet.data ?? []).length === 0, ownerDiet.error?.message?.slice(0, 90) ?? 'inseriu');
  for (const row of ownerDiet.data ?? []) { created.planId = row.id; }

  // ------------------------------------------------------------------ Coach pendente NÃO prescreve
  const coach = client();
  await coach.auth.signInWithPassword({ email: coachEmail, password: tempPass });
  const coachRpcPending = await coach.rpc('save_workout_program', { p_program_id: null, p_payload: payload(`Coach pendente ${stamp}`), p_publish: false, p_student_id: null });
  check('Personal pendente: RPC bloqueia prescrição', Boolean(coachRpcPending.error) && /CREF/i.test(coachRpcPending.error.message), coachRpcPending.error?.message?.slice(0, 120) ?? 'permitiu');
  const coachDiet = await coach.from('diet_plans').insert({ student_id: tempStudentId, nutritionist_id: coachId, name: 'Dieta por personal', created_by: coachId, status: 'draft' }).select('id');
  check('Personal: RLS bloqueia criar dieta', Boolean(coachDiet.error) || (coachDiet.data ?? []).length === 0, coachDiet.error?.message?.slice(0, 90) ?? 'inseriu');
  for (const row of coachDiet.data ?? []) created.planId = row.id;

  // ------------------------------------------------------------------ Coach verificado (CREF) prescreve treino
  await svc.from('coach_profiles').update({ verification_status: 'verified', verified_at: new Date().toISOString(), verified_by: ownerLogin.data.user.id }).eq('user_id', coachId);
  const coachUnlinked = await coach.rpc('save_workout_program', { p_program_id: null, p_payload: payload(`Coach sem vínculo ${stamp}`), p_publish: false, p_student_id: student.id });
  check('Personal verificado: bloqueado para aluno não vinculado', Boolean(coachUnlinked.error), coachUnlinked.error?.message?.slice(0, 110) ?? 'permitiu');
  const coachCreate = await coach.rpc('save_workout_program', { p_program_id: null, p_payload: payload(`Treino CREF ${stamp}`), p_publish: true, p_student_id: null });
  check('Personal com CREF verificado: cria e publica treino', !coachCreate.error && Boolean(coachCreate.data?.program_id), coachCreate.error?.message ?? `v=${JSON.stringify(coachCreate.data?.version_status)}`);
  const programId = coachCreate.data?.program_id ?? null; created.programId = programId;
  const versionId = coachCreate.data?.version_id ?? null; created.versionId = versionId;

  // Admin pode arquivar/restaurar (administração), mas não editar conteúdo
  if (programId) {
    const ownerEdit = await owner.from('workout_programs').update({ name: 'Nome alterado pela admin' }).eq('id', programId).select('id');
    check('Admin: não altera conteúdo do treino (bloqueado por trigger)', Boolean(ownerEdit.error) || (ownerEdit.data ?? []).length === 0, ownerEdit.error?.message?.slice(0, 110) ?? 'alterou');
    const ownerArchive = await owner.from('workout_programs').update({ status: 'archived', archived_at: new Date().toISOString() }).eq('id', programId).select('id');
    check('Admin: pode arquivar treino publicado (administração)', !ownerArchive.error && (ownerArchive.data ?? []).length === 1, ownerArchive.error?.message);
    await owner.from('workout_programs').update({ status: 'published', archived_at: null }).eq('id', programId);
    // o coach criador continua editando o próprio treino (arquivado impede; restaurado acima)
  }

  // ------------------------------------------------------------------ Aluno recebe o CREF do profissional no treino
  if (programId && versionId) {
    await svc.from('training_assignments').insert({ id: crypto.randomUUID(), program_id: programId, program_version_id: versionId, student_id: tempStudentId, status: 'active', update_policy: 'immediate', start_date: '2026-12-31', created_by: coachId });
    const tempStudent = client();
    await tempStudent.auth.signInWithPassword({ email: tempStudentEmail, password: tempPass });
    const { data: training } = await tempStudent.rpc('get_my_training');
    const prof = training?.assignment?.professional;
    check('Aluno: get_my_training traz o profissional responsável com CREF', prof?.name === 'Coach CREF Teste' && String(prof?.council).startsWith('CREF') && prof?.registration === '123456-G/SP' && prof?.registration_uf === 'SP', JSON.stringify(prof));
    await tempStudent.auth.signOut({ scope: 'local' });
  }

  // ------------------------------------------------------------------ Nutricionista verificada prescreve dieta; admin só lê
  const nutri = client();
  await nutri.auth.signInWithPassword({ email: nutriEmail, password: tempPass });
  const nutriPlan = await nutri.from('diet_plans').insert({ student_id: tempStudentId, nutritionist_id: nutriId, name: `Plano CRN ${stamp}`, objective: 'Teste', created_by: nutriId, status: 'draft' }).select('id').single();
  check('Nutricionista com CRN verificado: cria plano alimentar para aluno vinculado', !nutriPlan.error && Boolean(nutriPlan.data?.id), nutriPlan.error?.message);
  if (nutriPlan.data?.id) {
    created.planId = nutriPlan.data.id;
    const nutriVersion = await nutri.from('diet_plan_versions').insert({ plan_id: nutriPlan.data.id, version_no: 1, status: 'draft', created_by: nutriId }).select('id');
    check('Nutricionista: cria versão/rascunho do plano', !nutriVersion.error && (nutriVersion.data ?? []).length === 1, nutriVersion.error?.message);
    const ownerRead = await owner.from('diet_plans').select('id, name').eq('id', nutriPlan.data.id);
    check('Admin: pode consultar o plano (leitura administrativa)', !ownerRead.error && (ownerRead.data ?? []).length === 1, ownerRead.error?.message);
    const ownerEditPlan = await owner.from('diet_plans').update({ name: 'Alterado pela admin' }).eq('id', nutriPlan.data.id).select('id');
    check('Admin: não edita plano alimentar (RLS bloqueia)', Boolean(ownerEditPlan.error) || (ownerEditPlan.data ?? []).length === 0, ownerEditPlan.error?.message?.slice(0, 90) ?? 'editou');
    const ownerPublish = await owner.from('diet_plan_versions').update({ status: 'published' }).eq('plan_id', nutriPlan.data.id).select('id');
    check('Admin: não publica dieta (RLS bloqueia)', Boolean(ownerPublish.error) || (ownerPublish.data ?? []).length === 0, ownerPublish.error?.message?.slice(0, 90) ?? 'publicou');
  }
  // Nutricionista não prescreve treino
  const nutriRpc = await nutri.rpc('save_workout_program', { p_program_id: null, p_payload: payload(`Nutri treino ${stamp}`), p_publish: false, p_student_id: null });
  check('Nutricionista: bloqueada para prescrever treino', Boolean(nutriRpc.error) && /CREF/i.test(nutriRpc.error.message), nutriRpc.error?.message?.slice(0, 110) ?? 'permitiu');

  for (const c of [owner, coach, nutri]) await c.auth.signOut({ scope: 'local' }).catch(() => undefined);
} catch (e) {
  check('Fluxo de verificação concluído', false, e instanceof Error ? e.message : String(e));
} finally {
  if (created.programId) { await svc.from('training_assignments').delete().eq('program_id', created.programId); await svc.from('workout_programs').delete().eq('id', created.programId); }
  if (created.planId) await svc.from('diet_plans').delete().eq('id', created.planId);
  for (const id of created.users) await svc.auth.admin.deleteUser(id).catch(() => undefined);
  console.log('Limpeza: contas e conteúdos temporários removidos.');
}
console.log(failures === 0 ? '\nTodas as verificações de credenciais profissionais passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures ? 1 : 0);
