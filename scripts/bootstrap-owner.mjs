import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { root, runSql } from './lib.mjs';

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!email) {
  console.error('Uso: npm run bootstrap:owner -- email@exemplo.com');
  process.exit(1);
}
const envRaw = await readFile(path.join(root, '.env.local'), 'utf8');
const env = Object.fromEntries(envRaw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const url = env.SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Chaves do Supabase ausentes em .env.local. Execute npm run setup:env.'); process.exit(1); }

async function rest(pathname, options = {}) {
  const res = await fetch(`${url}/rest/v1/${pathname}`, { ...options, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(options.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}

try {
  const users = await rest(`profiles?email=eq.${encodeURIComponent(email)}&select=id,email,full_name,status`);
  if (!users?.length) { console.error(`Nenhuma conta encontrada para ${email}. Cadastre-se primeiro no painel ou app e execute novamente.`); process.exit(1); }
  const user = users[0];
  await rest('user_roles?on_conflict=user_id,role', { method: 'POST', body: JSON.stringify({ user_id: user.id, role: 'owner' }) });
  await rest(`profiles?id=eq.${user.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'active', archived_at: null, onboarding_completed: true }) });
  console.log(`Proprietária configurada: ${user.full_name} <${user.email}> (${user.id}).`);
} catch (error) {
  console.error('Falha no bootstrap via PostgREST:', error.message);
  console.error('Alternativa via SQL (requer SUPABASE_ACCESS_TOKEN válido):');
  console.error(`  insert into public.user_roles(user_id, role) select id, 'owner' from public.profiles where lower(email) = '${email}' on conflict do nothing;`);
  process.exit(1);
}
