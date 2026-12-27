import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { management, projectUrl, root } from './lib.mjs';

const keys = await management('/api-keys');
const publishable = keys.find((k) => k.type === 'publishable')?.api_key;
const legacyAnon = keys.find((k) => k.type === 'legacy' && k.name === 'anon')?.api_key;
const service = keys.find((k) => k.type === 'legacy' && k.name === 'service_role')?.api_key;
const secret = keys.find((k) => k.type === 'secret')?.api_key;
if (!publishable || !service) throw new Error('Chaves publishable/service_role não encontradas.');
const url = projectUrl();

async function put(rel, lines) {
  const file = path.join(root, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${lines.join('\n')}\n`, 'utf8');
}

await put('.env.local', [
  `SUPABASE_URL=${url}`, `SUPABASE_PUBLISHABLE_KEY=${publishable}`, `NEXT_PUBLIC_SUPABASE_URL=${url}`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publishable}`,
  `SUPABASE_SERVICE_ROLE_KEY=${service}`, `SUPABASE_SECRET_KEY=${secret ?? ''}`,
  `VETOR_API_URL=${process.env.VETOR_API_URL ?? ''}`,
]);
await put('apps/admin/.env.local', [
  `NEXT_PUBLIC_SUPABASE_URL=${url}`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publishable}`, `NEXT_PUBLIC_SUPABASE_ANON_KEY=${legacyAnon ?? publishable}`,
  `SUPABASE_SERVICE_ROLE_KEY=${service}`, `SUPABASE_SECRET_KEY=${secret ?? ''}`,
]);
await put('apps/mobile/.env', [
  `EXPO_PUBLIC_SUPABASE_URL=${url}`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${publishable}`,
  `EXPO_PUBLIC_ANATOMY_URL=${process.env.EXPO_PUBLIC_ANATOMY_URL ?? ''}`,
]);
await put('apps/anatomy-viewer/.env', [`VITE_SUPABASE_URL=${url}`]);
console.log(JSON.stringify({ ok: true, url, publishable: `${publishable.slice(0, 12)}…`, serviceRole: 'redacted', files: ['root .env.local', 'admin .env.local', 'mobile .env', 'anatomy-viewer .env'] }));
