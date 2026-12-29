import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { root } from './lib.mjs';

const env = Object.fromEntries((await readFile(path.join(root, '.env.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const url = env.SUPABASE_URL; const service = env.SUPABASE_SERVICE_ROLE_KEY;
const headers = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' };
async function auth(pathname, options = {}) { const r = await fetch(`${url}/auth/v1/${pathname}`, { ...options, headers: { ...headers, ...(options.headers ?? {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`Auth ${r.status}: ${t.slice(0, 500)}`); return t ? JSON.parse(t) : null; }
async function rest(pathname, options = {}) { const r = await fetch(`${url}/rest/v1/${pathname}`, { ...options, headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation', ...(options.headers ?? {}) } }); const t = await r.text(); if (!r.ok) throw new Error(`REST ${r.status} ${pathname}: ${t.slice(0, 500)}`); return t ? JSON.parse(t) : null; }

// Nunca versionar senha real: use E2E_PASSWORD do ambiente ou gere uma aleatória por execução.
const PASSWORD = process.env.E2E_PASSWORD ?? `Vetor-${randomBytes(12).toString('base64url')}!7`;
const users = [
  { email: 'proprietaria@vetor.test', full_name: 'Proprietária LIMOVE', role: 'owner' },
  { email: 'treinador@vetor.test', full_name: 'Treinador LIMOVE', role: 'coach' },
  { email: 'aluno@vetor.test', full_name: 'Aluno Teste', role: 'student' },
  { email: 'aluno2@vetor.test', full_name: 'Segundo Aluno', role: 'student' },
];
const created = {};
const existing = await auth('admin/users?page=1&per_page=1000');
const list = existing?.users ?? [];
for (const u of users) {
  let user = list.find((x) => (x.email ?? '').toLowerCase() === u.email);
  if (!user) user = await auth('admin/users', { method: 'POST', body: JSON.stringify({ email: u.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: u.full_name } }) });
  else await auth(`admin/users/${user.id}`, { method: 'PUT', body: JSON.stringify({ password: PASSWORD }) });
  created[u.email] = user.id;
  await rest('profiles?on_conflict=id', { method: 'POST', body: JSON.stringify({ id: user.id, email: u.email, full_name: u.full_name, display_name: u.full_name.split(' ')[0], status: 'active', onboarding_completed: true, anamnesis: u.role === 'student' ? { goal: 'hipertrofia', experience: 'intermediate', days_per_week: 3, session_minutes: 60, equipment_access: 'Academia completa', preferences: 'Treinos à noite', restrictions: '', injury_history: '', avoid_exercises: '', notes: '' } : {}, birth_date: '1995-05-10', biological_sex: 'masculino', height_cm: 175 }) });
  await rest('user_settings?on_conflict=user_id', { method: 'POST', body: JSON.stringify({ user_id: user.id }) });
  await rest(`user_roles?user_id=eq.${user.id}`, { method: 'DELETE' });
  await rest('user_roles?on_conflict=user_id,role', { method: 'POST', body: JSON.stringify({ user_id: user.id, role: u.role }) });
  if (u.role === 'student') await rest('user_roles?on_conflict=user_id,role', { method: 'POST', body: JSON.stringify({ user_id: user.id, role: 'student' }) });
}
await rest('coach_permissions?on_conflict=user_id', { method: 'POST', body: JSON.stringify({ user_id: created['treinador@vetor.test'], can_manage_students: true, can_create_programs: true, can_edit_programs: true, can_manage_codes: true, can_view_progress: true, can_manage_catalog: false, can_manage_community: true, can_view_reports: true, can_manage_content: true, can_manage_challenges: true }) });
await rest('coach_students?on_conflict=coach_id,student_id', { method: 'POST', body: JSON.stringify({ coach_id: created['treinador@vetor.test'], student_id: created['aluno@vetor.test'], created_by: created['proprietaria@vetor.test'] }) });

const programs = await rest('workout_programs?select=id,name,current_version_id&status=eq.published&order=name.asc');
const abc = programs.find((p) => p.name.startsWith('ABC')) ?? programs[0];
const studentId = created['aluno@vetor.test'];
const existingAssignments = await rest(`training_assignments?select=id&student_id=eq.${studentId}&status=eq.active`);
if (!existingAssignments?.length) {
  await rest('training_assignments', { method: 'POST', body: JSON.stringify({ program_id: abc.id, program_version_id: abc.current_version_id, student_id: studentId, created_by: created['proprietaria@vetor.test'], status: 'active', update_policy: 'confirm', start_date: new Date().toISOString().slice(0, 10), notes: 'Mantenha a constância e registre suas cargas.' }) });
}
const existingPending = await rest(`training_assignments?select=id&student_id=eq.${created['aluno2@vetor.test']}&status=eq.pending`);
if (!existingPending?.length) {
  await rest('training_assignments', { method: 'POST', body: JSON.stringify({ program_id: abc.id, program_version_id: abc.current_version_id, created_by: created['proprietaria@vetor.test'], status: 'pending', update_policy: 'confirm', start_date: new Date().toISOString().slice(0, 10), notes: 'Planejamento inicial liberado por código.' }) });
}
await writeFile(path.join(root, '.env.e2e.local'), [`E2E_OWNER_EMAIL=proprietaria@vetor.test`, `E2E_COACH_EMAIL=treinador@vetor.test`, `E2E_STUDENT_EMAIL=aluno@vetor.test`, `E2E_STUDENT2_EMAIL=aluno2@vetor.test`, `E2E_PASSWORD=${PASSWORD}`, ''].join('\n'), 'utf8');
console.log(JSON.stringify({ ok: true, users: created, program: abc.name, password: 'arquivo .env.e2e.local' }));
