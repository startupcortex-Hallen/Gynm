import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const email = process.env.E2E_OWNER_EMAIL; const password = process.env.E2E_PASSWORD;
if (!email || !password) { console.error('Credenciais owner ausentes.'); process.exit(1); }
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: { users } } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
const studentId = users.find((u) => u.email === process.env.E2E_STUDENT_EMAIL.trim().toLowerCase())?.id;
if (!studentId) { console.error('Aluno E2E não encontrado.'); process.exit(1); }
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'pt-BR' });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
try {
  await page.goto('http://localhost:3001/login', { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', email.trim().toLowerCase());
  await page.fill('#login-password', password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30000 });
  await page.goto(`http://localhost:3001/alunos/${studentId}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /Aluno/i }).first().waitFor({ timeout: 30000 });
  await page.getByRole('tab', { name: /Evolu/i }).click();
  await page.getByText('Avaliação e Evolução').waitFor({ timeout: 30000 });
  const checks = ['Nova avaliação', 'Gráficos de evolução', 'Histórico de avaliações', 'Fases de treinamento', 'Metas individuais', 'Fotografias de evolução'];
  let failures = 0;
  for (const text of checks) { const visible = await page.getByText(text, { exact: false }).first().isVisible().catch(() => false); console.log(`${visible ? 'PASS' : 'FAIL'}  admin: ${text}`); if (!visible) failures += 1; }
  await page.screenshot({ path: 'docs/evidence/evolution-09-admin-evolucao.png', fullPage: false });
  if (errors.length) { console.log('Erros de página:', errors.slice(0, 3)); failures += 1; }
  await browser.close();
  process.exit(failures ? 1 : 0);
} catch (e) {
  console.error('ERRO no fluxo admin:', e instanceof Error ? e.message : e);
  if (errors.length) console.error('Erros de página:', errors.slice(0, 3));
  await page.screenshot({ path: 'C:/Users/Linhu/AppData/Local/Temp/opencode/admin-evo-error.png' }).catch(() => undefined);
  await browser.close();
  process.exit(1);
}
