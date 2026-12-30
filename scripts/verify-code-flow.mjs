import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const coachEmail = process.env.E2E_COACH_EMAIL.trim().toLowerCase();
const coachPassword = process.env.E2E_PASSWORD;
if (!url || !key || !service || !coachEmail || !coachPassword) { console.error('Ambiente incompleto.'); process.exit(1); }
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }
const stamp = Date.now();
const name = 'Aluno Codigo Teste';
const phone = '(11) 98888-7777';
const email = `aluno.code.${stamp}@vetor.test`;
let tempUserId = null; let assignmentId = null;

try {
  const { data: { users } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const coachUser = users.find((u) => u.email === coachEmail);
  if (!coachUser) throw new Error('Coach E2E não encontrado');
  const coach = client();
  const loginCoach = await coach.auth.signInWithPassword({ email: coachEmail, password: coachPassword });
  check('Login do personal', !loginCoach.error, loginCoach.error?.message);

  // programa publicado pelo personal
  const { data: program } = await svc.from('workout_programs').select('id, name, current_version_id').eq('created_by', coachUser.id).eq('status', 'published').order('updated_at', { ascending: false }).limit(1).maybeSingle();
  if (!program?.current_version_id) throw new Error('Nenhum treino publicado do personal para o teste');
  check('Treino publicado do personal localizado', true, program.name);

  // aluno novo (conta criada no app / admin), ainda sem vínculo com o personal
  const created = await svc.auth.admin.createUser({ email, password: `Code${String(stamp).slice(-7)}#Lv`, email_confirm: true, user_metadata: { full_name: name } });
  if (created.error || !created.data.user) throw new Error(created.error?.message ?? 'createUser');
  tempUserId = created.data.user.id;
  const before = await coach.from('profiles').select('id').eq('id', tempUserId);
  check('Antes do resgate: aluno não aparece para o personal (RLS)', !before.error && (before.data ?? []).length === 0, before.error?.message ?? 'oculto');

  // personal cria atribuição pendente + código de acesso (nome + número)
  assignmentId = crypto.randomUUID();
  const insAsg = await coach.from('training_assignments').insert({ id: assignmentId, program_id: program.id, program_version_id: program.current_version_id, student_id: null, created_by: coachUser.id, status: 'pending', update_policy: 'immediate', start_date: new Date().toISOString().slice(0, 10), notes: 'Teste de código de acesso' });
  check('Personal cria atribuição pendente (aluno sem conta)', !insAsg.error, insAsg.error?.message);
  const codeRes = await coach.rpc('create_training_code', { p_assignment_id: assignmentId, p_expires_at: null, p_note: 'Teste código', p_recipient_name: name, p_recipient_phone: phone });
  const row = Array.isArray(codeRes.data) ? codeRes.data[0] : codeRes.data;
  check('Personal gera código único (XXXX-XXXX-XXXX)', !codeRes.error && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(row?.code ?? ''), codeRes.error?.message ?? row?.code);

  // aluno entra no app e resgata com nome + número + código
  const student = client();
  const loginStudent = await student.auth.signInWithPassword({ email, password: `Code${String(stamp).slice(-7)}#Lv` });
  check('Aluno novo faz login no app', !loginStudent.error, loginStudent.error?.message);
  const redeem = await student.rpc('redeem_training_code', { p_code: row.code, p_name: name, p_phone: phone });
  check('Aluno resgata o código com nome + número', !redeem.error && Boolean(redeem.data?.assignment_id), redeem.error?.message ?? JSON.stringify(redeem.data?.program_name));
  const training = await student.rpc('get_my_training');
  check('Aluno recebe o treino após resgate', training?.data?.assignment?.program?.name === program.name, training?.data?.assignment?.program?.name ?? JSON.stringify(training?.data)?.slice(0, 80));

  // vínculo automático e visibilidade para o personal
  const { data: link } = await svc.from('coach_students').select('coach_id, student_id').eq('coach_id', coachUser.id).eq('student_id', tempUserId).maybeSingle();
  check('Vínculo automático personal ↔ aluno criado no resgate', Boolean(link), JSON.stringify(link));
  const after = await coach.from('profiles').select('id, full_name, email').eq('id', tempUserId);
  check('Depois do resgate: aluno aparece na lista de alunos do personal', !after.error && (after.data ?? []).length === 1 && after.data[0].full_name === name, after.error?.message ?? JSON.stringify(after.data?.[0]));
  const asgCoach = await coach.from('training_assignments').select('id, status, student_id').eq('id', assignmentId).maybeSingle();
  check('Personal vê a atribuição ativa do aluno resgatado', asgCoach.data?.status === 'active' && asgCoach.data?.student_id === tempUserId, asgCoach.error?.message ?? JSON.stringify(asgCoach.data));
  const codeStatus = await coach.rpc('admin_list_training_codes');
  const codeRow = (Array.isArray(codeStatus.data) ? codeStatus.data : []).find((c) => c.assignment_id === assignmentId);
  check('Código aparece como resgatado para o personal', codeRow?.status === 'resgatado', codeRow ? `${codeRow.status} · ${codeRow.recipient_name ?? ''}` : 'não listado');

  await student.auth.signOut({ scope: 'local' }); await coach.auth.signOut({ scope: 'local' });
} catch (e) {
  check('Fluxo de código concluído', false, e instanceof Error ? e.message : String(e));
} finally {
  if (assignmentId) { await svc.from('training_assignments').delete().eq('id', assignmentId); }
  if (tempUserId) { await svc.from('coach_students').delete().eq('student_id', tempUserId); await svc.auth.admin.deleteUser(tempUserId).catch(() => undefined); }
  let left = null;
  if (tempUserId) { try { const r = await svc.from('profiles').select('id').eq('id', tempUserId).maybeSingle(); left = r.data ?? null; } catch { left = null; } }
  check('Limpeza dos dados temporários', !left, '');
}
console.log(failures === 0 ? '\nTodas as verificações do fluxo código → aluno → personal passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures ? 1 : 0);
