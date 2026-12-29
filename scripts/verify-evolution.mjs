import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function loadEnv(file) {
  try {
    const raw = await readFile(path.join(root, file), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (match) process.env[match[1]] ??= match[2].replace(/^"|"$/g, '');
    }
  } catch { /* arquivo opcional */ }
}
await loadEnv('.env'); await loadEnv('.env.local'); await loadEnv('.env.e2e.local');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key || !service) { console.error('Ambiente incompleto (url/chave/service role).'); process.exit(1); }

let failures = 0;
function check(label, condition, detail = '') { console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!condition) failures += 1; }

const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const student = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const email = process.env.E2E_STUDENT_EMAIL; const password = process.env.E2E_PASSWORD;
if (!email || !password) { console.error('Credenciais E2E do aluno ausentes.'); process.exit(1); }
const { data: auth, error: authError } = await student.auth.signInWithPassword({ email, password });
check('login do aluno E2E', !authError && Boolean(auth.session), authError?.message);
if (!auth.session) process.exit(1);
const studentId = auth.user.id;
const created = { measurementIds: [], phaseIds: [], goalIds: [] };

try {
  const stamp = Date.now();
  // 1) Aluno cria avaliação própria completa (source student) com medidas + composição + extras
  const mRes = await student.from('body_measurements').insert({
    student_id: studentId, client_uuid: crypto.randomUUID(), measured_at: '2026-12-29', assessed_at: new Date().toISOString(), source: 'student', status: 'final',
    weight_kg: 71.5, height_cm: 175, body_fat_pct: 18.2, body_fat_method: 'Dobras cutâneas', fat_mass_kg: 13.0, lean_mass_kg: 58.5, muscle_mass_kg: 34.2, body_water_pct: 55.1,
    chest_cm: 98, waist_cm: 80, abdomen_cm: 82, hip_cm: 96, arm_right_cm: 32, arm_left_cm: 31.5, forearm_right_cm: 27, forearm_left_cm: 26.8, thigh_right_cm: 56, thigh_left_cm: 55.5, calf_right_cm: 37, calf_left_cm: 36.8,
    objective: 'Teste automatizado de evolução', notes: 'Registro temporário de verificação', equipment_used: 'Adipômetro', technical_notes: 'Jejum', extra_measures: { punho: 17 },
  }).select('id').single();
  check('aluno insere avaliação própria completa (medidas + composição + extras)', !mRes.error && Boolean(mRes.data?.id), mRes.error?.message);
  if (mRes.data?.id) created.measurementIds.push(mRes.data.id);

  // 2) Aluno NÃO pode forjar avaliação profissional
  const forged = await student.from('body_measurements').insert({ student_id: studentId, measured_at: '2026-12-29', source: 'professional', status: 'final', professional_id: studentId, professional_name: 'Forjado', weight_kg: 60 }).select('id');
  check('RLS bloqueia aluno criando avaliação como profissional', Boolean(forged.error) || (forged.data ?? []).length === 0, forged.error?.message ?? 'inseriu');
  for (const row of forged.data ?? []) created.measurementIds.push(row.id);

  // 3) Aluno NÃO pode criar fase/metas
  const phase = await student.from('training_phases').insert({ student_id: studentId, name: `Fase teste ${stamp}`, phase_type: 'bulking', start_date: '2026-01-01' }).select('id');
  check('RLS bloqueia aluno criando fase de treinamento', Boolean(phase.error) || (phase.data ?? []).length === 0, phase.error?.message ?? 'inseriu');
  for (const row of phase.data ?? []) created.phaseIds.push(row.id);
  const goal = await student.from('evolution_goals').insert({ student_id: studentId, metric: 'weight_kg', label: `Meta teste ${stamp}`, target_value: 75 }).select('id');
  check('RLS bloqueia aluno criando meta', Boolean(goal.error) || (goal.data ?? []).length === 0, goal.error?.message ?? 'inseriu');
  for (const row of goal.data ?? []) created.goalIds.push(row.id);

  // 4) Equipe (service role como proprietária) cria fase + meta + atualização para o aluno
  const pRes = await admin.from('training_phases').insert({ student_id: studentId, name: `Bulking teste ${stamp}`, phase_type: 'bulking', status: 'active', start_date: '2026-01-01', expected_end_date: '2026-03-31', initial_weight_kg: 70, target_weight_kg: 75, goals: 'Ganho de massa controlado', notes: 'Registro temporário de verificação' }).select('id').single();
  check('profissional cria fase Bulking', !pRes.error && Boolean(pRes.data?.id), pRes.error?.message);
  if (pRes.data?.id) created.phaseIds.push(pRes.data.id);
  const gRes = await admin.from('evolution_goals').insert({ student_id: studentId, metric: 'waist_cm', label: `Cintura teste ${stamp}`, unit: 'cm', initial_value: 82, target_value: 78, start_date: '2026-01-01', due_date: '2026-03-31', status: 'active' }).select('id').single();
  check('profissional cria meta individual', !gRes.error && Boolean(gRes.data?.id), gRes.error?.message);
  if (gRes.data?.id) {
    created.goalIds.push(gRes.data.id);
    const uRes = await admin.from('evolution_goal_updates').insert({ goal_id: gRes.data.id, student_id: studentId, value: 81, note: 'Acompanhamento' }).select('id').single();
    check('profissional registra atualização da meta', !uRes.error && Boolean(uRes.data?.id), uRes.error?.message);
  }

  // 5) Aluno lê fase, meta, atualização e a própria avaliação
  const [phRead, gRead, uRead] = await Promise.all([
    student.from('training_phases').select('id, name, phase_type, status').eq('student_id', studentId),
    student.from('evolution_goals').select('id, label, status').eq('student_id', studentId),
    student.from('evolution_goal_updates').select('id, value').eq('student_id', studentId),
  ]);
  check('aluno lê fases do próprio histórico', !phRead.error && (phRead.data ?? []).some((p) => p.id === pRes.data?.id), phRead.error?.message);
  check('aluno lê metas do próprio histórico', !gRead.error && (gRead.data ?? []).some((g) => g.id === gRes.data?.id), gRead.error?.message);
  check('aluno lê histórico de atualizações da meta', !uRead.error && (uRead.data ?? []).length >= 1, uRead.error?.message);

  // 6) Aluno não enxerga dados de outro aluno
  if (process.env.E2E_STUDENT2_EMAIL && process.env.E2E_STUDENT2_EMAIL.trim().toLowerCase() !== email.trim().toLowerCase()) {
    const other = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await other.auth.signInWithPassword({ email: process.env.E2E_STUDENT2_EMAIL, password });
    if (!login.error && login.data.user && login.data.user.id !== studentId) {
      const otherRead = await other.from('body_measurements').select('id').in('id', created.measurementIds);
      check('outro aluno não enxerga avaliações deste aluno', !otherRead.error && (otherRead.data ?? []).length === 0, otherRead.error?.message);
      const otherPhase = await other.from('training_phases').select('id').in('id', created.phaseIds);
      check('outro aluno não enxerga fases deste aluno', !otherPhase.error && (otherPhase.data ?? []).length === 0, otherPhase.error?.message);
    } else check('login do segundo aluno E2E', false, login.error?.message);
  }

  // 7) Anônimo não acessa nada
  const anonRead = await anon.from('body_measurements').select('id').limit(1);
  check('anônimo sem sessão não lê avaliações', Boolean(anonRead.error) || (anonRead.data ?? []).length === 0, anonRead.error?.message ?? 'vazio');

  // 8) Fotografias privadas: aluno envia e assina; outro aluno não consegue assinar
  const photoPath = `${studentId}/verify-${stamp}.png`;
  const pngBytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 240, 31, 0, 5, 0, 1, 255, 137, 153, 61, 29, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const up = await student.storage.from('progress-photos').upload(photoPath, pngBytes, { contentType: 'image/png', upsert: false });
  check('aluno envia foto para o bucket privado', !up.error, up.error?.message);
  if (!up.error) {
    const signedOwn = await student.storage.from('progress-photos').createSignedUrl(photoPath, 60);
    check('aluno gera link assinado da própria foto', !signedOwn.error && Boolean(signedOwn.data?.signedUrl), signedOwn.error?.message);
    if (process.env.E2E_STUDENT2_EMAIL && process.env.E2E_STUDENT2_EMAIL.trim().toLowerCase() !== email.trim().toLowerCase()) {
      const other = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const login = await other.auth.signInWithPassword({ email: process.env.E2E_STUDENT2_EMAIL, password });
      if (!login.error) {
        const signedOther = await other.storage.from('progress-photos').createSignedUrl(photoPath, 60);
        check('outro aluno NÃO gera link assinado desta foto', Boolean(signedOther.error), signedOther.error?.message ?? 'assinou');
        const rowOther = await other.from('progress_photos').insert({ student_id: studentId, storage_path: photoPath, taken_at: '2026-12-29', pose: 'Frontal' }).select('id');
        check('RLS bloqueia outro aluno criando foto para este aluno', Boolean(rowOther.error) || (rowOther.data ?? []).length === 0, rowOther.error?.message ?? 'inseriu');
        for (const row of rowOther.data ?? []) await admin.from('progress_photos').delete().eq('id', row.id);
      }
    }
    await admin.storage.from('progress-photos').remove([photoPath]);
  }

  // 9) Personal vinculado: lê e registra avaliação profissional; não acessa aluno não vinculado
  if (process.env.E2E_COACH_EMAIL) {
    const coach = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const login = await coach.auth.signInWithPassword({ email: process.env.E2E_COACH_EMAIL, password });
    if (!login.error) {
      const linked = await admin.from('coach_students').select('student_id').eq('coach_id', login.data.user.id).eq('student_id', studentId).maybeSingle();
      const perms = await admin.from('coach_permissions').select('can_view_progress').eq('user_id', login.data.user.id).maybeSingle();
      if (linked.data && perms.data?.can_view_progress) {
        const coachRead = await coach.from('body_measurements').select('id').eq('student_id', studentId).limit(20);
        check('personal vinculado com can_view_progress lê avaliações', !coachRead.error, coachRead.error?.message);
        const coachIns = await coach.from('body_measurements').insert({ student_id: studentId, measured_at: '2026-12-29', assessed_at: new Date().toISOString(), source: 'professional', status: 'final', professional_id: login.data.user.id, professional_name: 'Treinador E2E', weight_kg: 70.9, notes: `Registro temporário de verificação (profissional ${stamp})` }).select('id').single();
        check('personal vinculado registra avaliação profissional', !coachIns.error && Boolean(coachIns.data?.id), coachIns.error?.message);
        if (coachIns.data?.id) created.measurementIds.push(coachIns.data.id);
        const coachPhase = await coach.from('training_phases').insert({ student_id: studentId, name: `Cutting teste ${stamp}`, phase_type: 'cutting', status: 'planned', start_date: '2026-04-01', end_date: '2026-06-30', notes: 'Registro temporário de verificação' }).select('id').single();
        check('personal vinculado cria fase de treinamento', !coachPhase.error && Boolean(coachPhase.data?.id), coachPhase.error?.message);
        if (coachPhase.data?.id) created.phaseIds.push(coachPhase.data.id);
      } else console.log('SKIP  personal E2E não está vinculado com can_view_progress ao aluno E2E');
      const otherStudent = await admin.from('user_roles').select('user_id').eq('role', 'student').neq('user_id', studentId).limit(1).maybeSingle();
      if (otherStudent.data && linked.data && otherStudent.data.user_id !== studentId) {
        const otherLink = await admin.from('coach_students').select('student_id').eq('coach_id', login.data.user.id).eq('student_id', otherStudent.data.user_id).maybeSingle();
        if (!otherLink.data) {
          const forbidden = await coach.from('body_measurements').select('id').eq('student_id', otherStudent.data.user_id).limit(1);
          check('personal não lê avaliações de aluno não vinculado', Boolean(forbidden.error) || (forbidden.data ?? []).length === 0, forbidden.error?.message ?? 'vazio');
        }
      }
      await coach.auth.signOut({ scope: 'local' });
    } else check('login do personal E2E', false, login.error?.message);
  }
} finally {
  if (created.phaseIds.length) await admin.from('training_phases').delete().in('id', created.phaseIds);
  if (created.goalIds.length) await admin.from('evolution_goals').delete().in('id', created.goalIds);
  if (created.measurementIds.length) await admin.from('body_measurements').delete().in('id', created.measurementIds);
  await student.auth.signOut({ scope: 'local' });
}

console.log(failures === 0 ? '\nTodas as verificações de evolução passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures === 0 ? 0 : 1);
