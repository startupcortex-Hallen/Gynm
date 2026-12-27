import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { root } from './lib.mjs';

const fileEnv = Object.fromEntries((await readFile(path.join(root, '.env.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const env = { ...fileEnv, ...process.env };
const checks = [];
const add = (name, ok, detail = '') => { checks.push({ name, ok, detail }); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${detail ? ` — ${detail}` : ''}`); };

add('NEXT_PUBLIC_SUPABASE_URL definido', Boolean(env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL), (env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '').slice(0, 40));
add('Chave publishable definida', Boolean(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY));
add('SUPABASE_SERVICE_ROLE_KEY definida no servidor', Boolean(env.SUPABASE_SERVICE_ROLE_KEY), env.SUPABASE_SERVICE_ROLE_KEY ? `comprimento ${env.SUPABASE_SERVICE_ROLE_KEY.length}` : 'ausente');
add('Chave de serviço NÃO exposta com prefixo público', !env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY && !env.EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY);
add('Chave de serviço não é a chave publishable', Boolean(env.SUPABASE_SERVICE_ROLE_KEY) && env.SUPABASE_SERVICE_ROLE_KEY !== (env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY));

async function walk(dir, out = []) { try { for (const entry of await readdir(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) await walk(full, out); else if (/\.(js|css|html|json)$/.test(entry.name)) out.push(full); } } catch { /* pasta ainda não gerada */ } return out; }
const clientFiles = [...await walk(path.join(root, 'apps/admin/.next/static')), ...await walk(path.join(root, 'apps/admin/out'))];
let leaked = false;
if (env.SUPABASE_SERVICE_ROLE_KEY && clientFiles.length) {
  for (const file of clientFiles) {
    const content = await readFile(file, 'utf8').catch(() => '');
    if (content.includes(env.SUPABASE_SERVICE_ROLE_KEY)) { leaked = true; break; }
  }
}
add('Build do cliente sem vazamento da chave de serviço', !leaked, clientFiles.length ? `${clientFiles.length} arquivos verificados` : 'build do admin não encontrado (execute npm run build -w @vetor/admin)');

const required = ['apps/admin/app/api/admin/create-user/route.ts', 'apps/admin/app/api/admin/set-account-status/route.ts', 'apps/admin/app/api/health/route.ts'];
const existing = await Promise.all(required.map(async (f) => Boolean(await stat(path.join(root, f)).catch(() => null))));
add('Rotas server-side de produção presentes', existing.every(Boolean), required.filter((_, i) => !existing[i]).join(', ') || 'create-user, set-account-status, health');

const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} verificações de ambiente de produção passaram.`);
process.exit(failed.length ? 1 : 0);
