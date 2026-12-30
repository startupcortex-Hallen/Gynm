import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.ADMIN_URL ?? 'http://localhost:3001';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.env.E2E_OWNER_EMAIL;
const coachEmail = process.env.E2E_COACH_EMAIL;
const studentEmail = process.env.E2E_STUDENT_EMAIL;
const password = process.env.E2E_PASSWORD;
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }

const browser = await chromium.launch();
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'pt-BR' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  return { ctx, page };
}
async function login(page, email, pass) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', email.trim().toLowerCase());
  await page.fill('#login-password', pass);
  await page.locator('button[type="submit"]').click();
}

// ---- 1) Proprietária: login, persistência ao recarregar, logout e senha errada
{
  const { ctx, page } = await newPage();
  await login(page, ownerEmail, password);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  check('Painel: login da proprietária', true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  check('Painel: sessão persiste ao recarregar (reabrir)', !page.url().includes('/login'), page.url());
  // logout
  const logoutBtn = page.getByRole('button', { name: /Sair/i }).first();
  await logoutBtn.click();
  await page.waitForURL(/\/login/, { timeout: 30000 });
  check('Painel: logout volta para o login', true);
  // senha errada
  await page.fill('#login-email', ownerEmail.trim().toLowerCase());
  await page.fill('#login-password', 'SenhaErrada#999');
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(2500);
  const body = await page.locator('body').innerText();
  check('Painel: senha errada mostra credenciais inválidas (não erro de conexão)', body.includes('E-mail ou senha inválidos') && !body.toLowerCase().includes('verifique sua conexão'), body.match(/[^\n]*inválidos[^\n]*/)?.[0] ?? '');
  await ctx.close();
}

// ---- 2) Personal trainer: login e destino
{
  const { ctx, page } = await newPage();
  await login(page, coachEmail, password);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  await page.waitForTimeout(1200);
  const body = await page.locator('body').innerText();
  check('Painel: login do personal trainer', !page.url().includes('/login') && !body.includes('Acesso restrito'), page.url());
  await ctx.close();
}

// ---- 3) Nutricionista: conta criada pelo painel (email_confirm) e login
{
  const stamp = Date.now();
  const email = `nutri.ui.${stamp}@vetor.test`;
  const pass = `Nutri${String(stamp).slice(-7)}#Lv`;
  const created = await svc.auth.admin.createUser({ email, password: pass, email_confirm: true, user_metadata: { full_name: 'Nutri Painel Teste' } });
  if (created.error || !created.data.user) check('Criação de nutricionista para teste', false, created.error?.message);
  else {
    const uid = created.data.user.id;
    await svc.from('user_roles').delete().eq('user_id', uid).eq('role', 'student');
    await svc.from('user_roles').upsert({ user_id: uid, role: 'nutritionist' }, { onConflict: 'user_id,role' });
    await svc.from('nutritionist_profiles').upsert({ user_id: uid, professional_registration: 'CRN-0000', council: 'CRN', registration_uf: 'SP', verification_status: 'verified', verified_at: new Date().toISOString() }, { onConflict: 'user_id' });
    const { ctx, page } = await newPage();
    await login(page, email, pass);
    await page.waitForURL(/\/nutricao/, { timeout: 30000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    const body = await page.locator('body').innerText();
    check('Painel: login da nutricionista', page.url().includes('/nutricao') && !body.includes('Acesso restrito'), page.url());
    await ctx.close();
    await svc.auth.admin.deleteUser(uid);
  }
}

// ---- 4) Aluno tentando entrar no painel: bloqueio claro (não erro de conexão)
{
  const { ctx, page } = await newPage();
  await login(page, studentEmail, password);
  await page.waitForTimeout(3500);
  const body = await page.locator('body').innerText();
  check('Painel: conta de aluno é reconhecida e bloqueada com orientação', body.includes('Esta conta é de aluno') || body.includes('Esta conta'), body.includes('Esta conta é de aluno') ? 'tela de orientação exibida' : page.url());
  await ctx.close();
}

await browser.close();
console.log(failures === 0 ? '\nTodas as verificações de login do painel passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures ? 1 : 0);
