import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { root } from './lib.mjs';

const env = Object.fromEntries((await readFile(path.join(root, '.env.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const e2e = Object.fromEntries((await readFile(path.join(root, '.env.e2e.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const url = env.SUPABASE_URL; const anon = env.SUPABASE_PUBLISHABLE_KEY; const service = env.SUPABASE_SERVICE_ROLE_KEY;
const results = [];
function check(name, condition, detail = '') { results.push({ name, ok: Boolean(condition), detail }); console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); if (!condition) process.exitCode = 1; }
async function client(email, password) {
  const c = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Login ${email}: ${error.message}`);
  return { c, user: data.user };
}
const owner = await client(e2e.E2E_OWNER_EMAIL, e2e.E2E_PASSWORD);
const coach = await client(e2e.E2E_COACH_EMAIL, e2e.E2E_PASSWORD);
const student = await client(e2e.E2E_STUDENT_EMAIL, e2e.E2E_PASSWORD);
const student2 = await client(e2e.E2E_STUDENT2_EMAIL, e2e.E2E_PASSWORD);
const admin = createClient(url, service, { auth: { persistSession: false } });
const sid = student.user.id, s2id = student2.user.id, cid = coach.user.id;

// 1. RLS básica
let r = await student2.c.from('profiles').select('id').eq('id', sid);
check('RLS: aluno2 não lê perfil do aluno1', (r.data ?? []).length === 0, `linhas=${r.data?.length}`);
r = await student2.c.from('workout_sessions').select('id').eq('student_id', sid);
check('RLS: aluno2 não lê sessões do aluno1', (r.data ?? []).length === 0);
r = await student2.c.from('training_assignments').select('id').eq('student_id', sid);
check('RLS: aluno2 não lê atribuições do aluno1', (r.data ?? []).length === 0);
r = await student2.c.from('user_roles').insert({ user_id: s2id, role: 'owner' });
check('RLS: aluno não se promove a proprietário', Boolean(r.error), r.error?.message?.slice(0, 60));
r = await student.c.rpc('admin_list_training_codes');
check('Segurança: aluno não lista códigos', Boolean(r.error), r.error?.message?.slice(0, 60));
r = await coach.c.from('profiles').select('id').eq('id', s2id);
check('RLS: treinador não lê aluno não vinculado', (r.data ?? []).length === 0);
r = await coach.c.from('profiles').select('id').eq('id', sid);
check('RLS: treinador lê aluno vinculado', (r.data ?? []).length === 1);

// 2. Código de acesso
const pendingRes = await admin.from('training_assignments').select('id, program_id').is('student_id', null).eq('status', 'pending').order('assigned_at', { ascending: false }).limit(1);
let pending = pendingRes.data?.[0];
if (!pending) {
  const pub = await admin.from('workout_programs').select('id, current_version_id').eq('status', 'published').limit(1).maybeSingle();
  const createdPending = await admin.from('training_assignments').insert({ program_id: pub.data.id, program_version_id: pub.data.current_version_id, created_by: owner.user.id, status: 'pending', update_policy: 'confirm', start_date: new Date().toISOString().slice(0, 10), notes: 'Atribuição criada pelo teste de integração' }).select('id, program_id').single();
  pending = createdPending.data;
}
check('Atribuição pendente para resgate por código disponível', Boolean(pending));
let gen = await owner.c.rpc('create_training_code', { p_assignment_id: pending.id, p_expires_at: null, p_note: 'Teste de integração' });
const codeRow = Array.isArray(gen.data) ? gen.data[0] : gen.data;
check('Proprietária gera código seguro', Boolean(codeRow?.code) && !gen.error, gen.error?.message ?? `prefixo ${codeRow?.code?.slice(-4)}`);
const code = codeRow?.code;
const bad = await student2.c.rpc('redeem_training_code', { p_code: 'AAAA-BBBB-CCCC' });
check('Código inválido é rejeitado', Boolean(bad.error));
const redeemed = await student2.c.rpc('redeem_training_code', { p_code: code });
check('Aluno resgata o código e ativa o treino', Boolean(redeemed.data?.assignment_id), redeemed.error?.message ?? redeemed.data?.program_name);
const again = await student2.c.rpc('redeem_training_code', { p_code: code });
check('Código de uso único não pode ser resgatado novamente', Boolean(again.error));
const myAssign = await student2.c.from('training_assignments').select('id, status, program_version_id').eq('student_id', s2id).eq('status', 'active').maybeSingle();
check('Treino resgatado aparece como ativo para o aluno2', Boolean(myAssign.data?.id));
r = await owner.c.from('workout_sessions').select('id').eq('id', '00000000-0000-0000-0000-000000000000');
check('Proprietária consulta sessões (RLS admin)', !r.error);

// 2b. Código com destinatário: nome + número + código
const pendingRecRes = await admin.from('training_assignments').insert({ program_id: pending.program_id, program_version_id: (await admin.from('workout_programs').select('current_version_id').eq('id', pending.program_id).single()).data.current_version_id, created_by: owner.user.id, status: 'pending', update_policy: 'confirm', start_date: new Date().toISOString().slice(0, 10), notes: 'Código com destinatário (teste)' }).select('id').single();
const genRec = await owner.c.rpc('create_training_code', { p_assignment_id: pendingRecRes.data?.id, p_expires_at: null, p_note: 'Destinatário teste', p_recipient_name: 'Maria Silva', p_recipient_phone: '(11) 98888-7777' });
const recCode = (Array.isArray(genRec.data) ? genRec.data[0] : genRec.data)?.code;
check('Código gerado com nome e número do destinatário', Boolean(recCode), genRec.error?.message?.slice(0, 80));
const wrongName = await student2.c.rpc('redeem_training_code', { p_code: recCode, p_name: 'Outra Pessoa', p_phone: '(11) 98888-7777' });
check('Resgate rejeita nome que não confere com o código', Boolean(wrongName.error), wrongName.error?.message?.slice(0, 50));
const wrongPhone = await student2.c.rpc('redeem_training_code', { p_code: recCode, p_name: 'Maria Silva', p_phone: '(11) 90000-0000' });
check('Resgate rejeita número que não confere com o código', Boolean(wrongPhone.error), wrongPhone.error?.message?.slice(0, 50));
const missingRecipient = await student2.c.rpc('redeem_training_code', { p_code: recCode });
check('Resgate exige nome e número quando o código tem destinatário', Boolean(missingRecipient.error));
const okRec = await student2.c.rpc('redeem_training_code', { p_code: recCode, p_name: 'maria silva', p_phone: '11 98888-7777' });
check('Resgate aceita nome e número do destinatário', Boolean(okRec.data?.assignment_id), okRec.error?.message?.slice(0, 80));

// 3. Execução de treino + sync + recordes
const assignRes = await student.c.from('training_assignments').select('id, program_id, program_version_id').eq('student_id', sid).eq('status', 'active').maybeSingle();
const assign = assignRes.data;
const microRes = await student.c.from('training_microcycles').select('id, week_number').eq('version_id', assign.program_version_id).order('week_number').limit(1).maybeSingle();
const dayRes = await student.c.from('workout_program_days').select('id, title').eq('microcycle_id', microRes.data.id).order('position').limit(1).maybeSingle();
const sessionUuid = crypto.randomUUID();
const started = await student.c.rpc('start_workout_session', { p_assignment_id: assign.id, p_microcycle_id: microRes.data.id, p_day_id: dayRes.data.id, p_client_uuid: sessionUuid });
check('Aluno inicia sessão de treino', Boolean(started.data?.session?.id), started.error?.message ?? started.data?.session?.day_title);
const session = started.data?.session; const exercises = started.data?.exercises ?? [];
check('Sessão recebe snapshot dos exercícios', exercises.length > 0, `exercícios=${exercises.length}`);
const mutations = [];
for (const [ei, ex] of exercises.slice(0, 2).entries()) {
  for (let s = 1; s <= 3; s += 1) {
    const setUuid = crypto.randomUUID(); const loadKg = ei === 0 ? 40 + s * 5 : 20; const reps = ei === 0 ? 12 - (s - 1) : 12;
    mutations.push({ mutation_id: crypto.randomUUID(), entity: 'set', data: { id: setUuid, client_uuid: setUuid, session_exercise_id: ex.id, set_number: s, is_warmup: false, planned_reps: 12, reps, load_kg: loadKg, completed: true, completed_at: new Date().toISOString(), rpe: 8, rir: 2 } });
  }
}
mutations.push({ mutation_id: crypto.randomUUID(), entity: 'session', data: { id: session.id, status: 'completed', ended_at: new Date().toISOString(), active_seconds: 1800, notes: 'Sessão de teste integrado', perceived_effort: 8 } });
const sync = await student.c.rpc('sync_workout_batch', { p_session_id: session.id, p_mutations: mutations });
check('Sincronização offline idempotente conclui a sessão', sync.data?.status === 'completed', sync.error?.message ?? `processadas=${sync.data?.processed}`);
const syncAgain = await student.c.rpc('sync_workout_batch', { p_session_id: session.id, p_mutations: mutations });
check('Reenvio do mesmo lote não duplica registros', syncAgain.data?.processed === 0, `processadas=${syncAgain.data?.processed}`);
const sessionCheck = await student.c.from('workout_sessions').select('status, active_seconds').eq('id', session.id).maybeSingle();
check('Sessão persistida como concluída', sessionCheck.data?.status === 'completed');
const setsCount = await admin.from('workout_sets').select('id', { count: 'exact', head: true }).in('session_exercise_id', exercises.slice(0, 2).map((e) => e.id));
check('Séries registradas no servidor', (setsCount.count ?? 0) === Math.min(2, exercises.length) * 3, `séries=${setsCount.count}`);
const prs = await student.c.from('personal_records').select('record_type, value, exercise_id').eq('student_id', sid).eq('is_current', true);
check('Recordes pessoais calculados no servidor', (prs.data ?? []).length >= 3, `PRs atuais=${prs.data?.length}`);
const achievements = await student.c.from('user_achievements').select('achievement_id').eq('user_id', sid);
check('Conquistas avaliadas no servidor', (achievements.data ?? []).length >= 1, `conquistas=${achievements.data?.length}`);
const session2Read = await student2.c.from('workout_sessions').select('id').eq('id', session.id);
check('RLS: aluno2 não lê a sessão recém-concluída do aluno1', (session2Read.data ?? []).length === 0);

// 4. Versionamento e atualização de treino atribuído
const versionsRes = await owner.c.from('workout_program_versions').select('*').eq('program_id', assign.program_id);
const currentVersion = versionsRes.data.find((v) => v.id === assign.program_version_id);
const firstMicro = await owner.c.from('training_microcycles').select('id').eq('version_id', currentVersion.id).order('week_number').limit(1).maybeSingle();
const peRes = await owner.c.from('workout_program_exercises').select('exercise_id, equipment_id, sets, reps_min, reps_max, load_mode, load_kg, intensity_pct, rpe_target, rest_sec, tempo, duration_sec, notes, substitution_allowed, block:workout_program_blocks!workout_program_exercises_block_id_fkey(id, block_type, label, group_key, method_id, rounds, rest_sec, day:workout_program_days!workout_program_blocks_day_id_fkey(microcycle_id))').limit(200);
const targetExercise = peRes.data.find((e) => e.block?.day?.microcycle_id === firstMicro.data.id);
if (!targetExercise) { check('Versão atual possui exercícios para testar atualização', false); }
else {
  const payload = { name: 'ABC Hipertrofia — Teste de Versão', objective: 'Hipertrofia', description: 'Treino criado pelo teste de integração.', level: 'intermediate', frequency_per_week: 3, duration_weeks: 1, estimated_duration_min: 50, change_summary: 'Versão de teste', microcycles: [{ week_number: 1, label: 'Semana 1', mesocycle_position: 1, mesocycle_name: 'Base', mesocycle_focus: 'Adaptação', mesocycle_start_week: 1, mesocycle_end_week: 1, is_deload: false, volume_multiplier: 1, intensity_multiplier: 1, notes: '', days: [{ weekday: 0, scheduled_date: '2026-12-30', label: 'A', title: 'Treino de teste', focus: 'Corpo inteiro', estimated_duration_min: 45, blocks: [{ block_type: 'main', label: 'Principal', rounds: 1, rest_sec: 60, exercises: [{ exercise_id: targetExercise.exercise_id, sets: 3, reps_min: 8, reps_max: 12, load_mode: 'kg', rest_sec: 90, rpe_target: 8, substitution_allowed: true }] }], cardio_programs: [] }] }] };
  const saved = await owner.c.rpc('save_workout_program', { p_program_id: null, p_payload: payload, p_publish: true, p_student_id: null });
  check('Proprietária cria e publica novo treino via construtor (RPC)', Boolean(saved.data?.program_id) && saved.data?.published === true, saved.error?.message);
  const savedMicros = await owner.c.from('training_microcycles').select('id').eq('version_id', saved.data.version_id);
  const savedDays = await owner.c.from('workout_program_days').select('scheduled_date').in('microcycle_id', (savedMicros.data ?? []).map((m) => m.id));
  check('Data do treino por dia é salva no Supabase', (savedDays.data ?? []).some((d) => d.scheduled_date === '2026-12-30'), savedDays.error?.message?.slice(0, 80));
  const newProgram = saved.data.program_id; const v1 = saved.data.version_id;
  const assignNew = await owner.c.from('training_assignments').insert({ program_id: newProgram, program_version_id: v1, student_id: sid, created_by: owner.user.id, status: 'active', update_policy: 'immediate', start_date: new Date().toISOString().slice(0, 10) }).select('id').single();
  check('Proprietária atribui novo treino ao aluno', Boolean(assignNew.data?.id), assignNew.error?.message);
  const oldVersionForStudent = await student.c.from('workout_sessions').select('program_version_id').eq('id', session.id).maybeSingle();
  payload.name = 'ABC Hipertrofia — Teste de Versão Atualizada'; payload.change_summary = 'Ajuste de volume'; payload.microcycles[0].days[0].blocks[0].exercises[0].sets = 4;
  const saved2 = await owner.c.rpc('save_workout_program', { p_program_id: newProgram, p_payload: payload, p_publish: true, p_student_id: null });
  check('Proprietária edita treino já atribuído publicando nova versão', Boolean(saved2.data?.version_id) && saved2.data.version_id !== v1, saved2.error?.message);
  const assignmentNow = await student.c.from('training_assignments').select('program_version_id').eq('id', assignNew.data.id).maybeSingle();
  check('Atualização imediata aponta aluno para a nova versão', assignmentNow.data?.program_version_id === saved2.data.version_id);
  const oldVersion = await owner.c.from('workout_program_versions').select('status, version_no').eq('id', v1).maybeSingle();
  check('Versão anterior preservada como superseded', oldVersion.data?.status === 'superseded');
  const oldSession = await student.c.from('workout_sessions').select('program_version_id').eq('id', session.id).maybeSingle();
  check('Sessão concluída preserva a versão antiga', Boolean(oldSession.data?.program_version_id) && oldSession.data?.program_version_id === oldVersionForStudent.data?.program_version_id && oldSession.data?.program_version_id !== saved2.data.version_id);
  const newProgramCurrent = await student.c.from('workout_programs').select('current_version_id, name').eq('id', newProgram).maybeSingle();
  check('Aluno lê o programa atualizado via RLS', newProgramCurrent.data?.current_version_id === saved2.data.version_id, newProgramCurrent.data?.name);
}

// 5. Revogação e suspensão
const pendingOwner = await owner.c.from('training_assignments').select('id').eq('status', 'pending').is('student_id', null).limit(1);
let pendingId = pendingOwner.data?.[0]?.id;
if (!pendingId) { const cr = await owner.c.from('training_assignments').insert({ program_id: assign.program_id, program_version_id: assign.program_version_id, created_by: owner.user.id, status: 'pending', update_policy: 'confirm' }).select('id').single(); pendingId = cr.data?.id; }
const gen2 = await owner.c.rpc('create_training_code', { p_assignment_id: pendingId, p_expires_at: null, p_note: 'Para revogar' }); const code2 = (Array.isArray(gen2.data) ? gen2.data[0] : gen2.data);
check('Novo código gerado para teste de revogação', Boolean(code2?.code));
const rev = await owner.c.rpc('revoke_training_code', { p_code_id: code2.code_id });
check('Proprietária revoga código', !rev.error);
const redeemRevoked = await student2.c.rpc('redeem_training_code', { p_code: code2.code });
check('Código revogado não libera acesso', Boolean(redeemRevoked.error));
const cancel = await owner.c.rpc('revoke_training_assignment', { p_assignment_id: pendingId, p_reason: 'Teste' });
check('Atribuição pendente pode ser cancelada', !cancel.error);

const suspended = await owner.c.rpc('set_account_status', { p_user_id: s2id, p_status: 'suspended', p_reason: 'Teste de suspensão' });
check('Proprietária suspende conta de aluno', !suspended.error, suspended.error?.message);
const afterSuspend = await student2.c.from('training_assignments').select('id').eq('student_id', s2id);
check('Aluno suspenso perde acesso aos dados via RLS', (afterSuspend.data ?? []).length === 0);
const reactivated = await owner.c.rpc('set_account_status', { p_user_id: s2id, p_status: 'active', p_reason: null });
check('Proprietária reativa conta de aluno', !reactivated.error);
const afterActive = await student2.c.from('training_assignments').select('id').eq('student_id', s2id);
check('Aluno reativado volta a acessar os dados', (afterActive.data ?? []).length > 0);

console.log(`\nRESULTADO: ${results.filter((x) => x.ok).length}/${results.length} verificações passaram.`);
process.exit(process.exitCode ?? 0);
