import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadEnv(file) {
  const content = await readFile(file, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !match[2].startsWith('sbp_')) process.env[match[1]] ??= match[2].replace(/^"|"$/g, '');
  }
}

if (existsSync(path.join(root, '.env'))) {
  const raw = await readFile(path.join(root, '.env'), 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) process.env[match[1]] ??= match[2].replace(/^"|"$/g, '');
  }
}

export { root, loadEnv };

export async function management(pathname, options = {}) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const ref = process.env.SUPABASE_PROJECT_REF;
  if (!token || !ref) throw new Error('SUPABASE_ACCESS_TOKEN e SUPABASE_PROJECT_REF são obrigatórios.');
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}${pathname}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Management API ${response.status}: ${text.slice(0, 800)}`);
  return text ? JSON.parse(text) : null;
}

export async function runSql(sql) {
  return management('/database/query', { method: 'POST', body: JSON.stringify({ query: sql }) });
}

export function projectUrl() {
  return `https://${process.env.SUPABASE_PROJECT_REF}.supabase.co`;
}
