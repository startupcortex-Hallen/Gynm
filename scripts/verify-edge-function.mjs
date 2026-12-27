import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { root } from './lib.mjs';

const env = Object.fromEntries((await readFile(path.join(root, '.env.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const e2e = Object.fromEntries((await readFile(path.join(root, '.env.e2e.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const url = env.SUPABASE_URL; const anon = env.SUPABASE_PUBLISHABLE_KEY; const service = env.SUPABASE_SERVICE_ROLE_KEY;
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` â€” ${detail}` : ''}`); };
const signIn = async (email, password) => { const c = createClient(url, anon, { auth: { persistSession: false } }); const { data, error } = await c.auth.signInWithPassword({ email, password }); if (error) throw error; return { c, token: data.session.access_token, user: data.user }; };
const owner = await signIn(e2e.E2E_OWNER_EMAIL, e2e.E2E_PASSWORD); const student = await signIn(e2e.E2E_STUDENT_EMAIL, e2e.E2E_PASSWORD);
const fnUrl = `${url}/functions/v1/admin-create-user`;
const stamp = Date.now(); const email = `edge.function.${stamp}@vetor.test`; const testPassword = `Edge-${randomBytes(9).toString('base64url')}!7`;
const okRes = await fetch(fnUrl, { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${owner.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: testPassword, full_name: 'Aluno Edge Function', role: 'student' }) });
const okJson = await okRes.json().catch(() => ({}));
check('Edge Function publicada cria aluno autenticada como proprietÃ¡ria', okRes.status === 200 && Boolean(okJson.user_id), `status=${okRes.status} role=${okJson.role}`);
if (okJson.user_id) {
  const roleRes = await fetch(`${url}/rest/v1/user_roles?select=role&user_id=eq.${okJson.user_id}`, { headers: { apikey: service, Authorization: `Bearer ${service}` } }).then((r) => r.json());
  check('Conta criada pela Edge Function recebe papel student', roleRes.some((r) => r.role === 'student'));
  await fetch(`${url}/auth/v1/admin/users/${okJson.user_id}`, { method: 'DELETE', headers: { apikey: service, Authorization: `Bearer ${service}` } });
}
const denyRes = await fetch(fnUrl, { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${student.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `edge.deny.${stamp}@vetor.test`, password: testPassword, full_name: 'Sem permissÃ£o', role: 'coach' }) });
const denyJson = await denyRes.json().catch(() => ({}));
check('Edge Function bloqueia aluno tentando criar treinador', denyRes.status === 403, `status=${denyRes.status} erro=${String(denyJson.error ?? '').slice(0, 70)}`);
const anonRes = await fetch(fnUrl, { method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' }, body: '{}' });
check('Edge Function rejeita chamada sem autenticaÃ§Ã£o', [401, 403].includes(anonRes.status), `status=${anonRes.status}`);
console.log(`\nRESULTADO: ${results.filter(Boolean).length}/${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
