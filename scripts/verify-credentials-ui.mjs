import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.ADMIN_URL ?? 'http://localhost:3001';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_PASSWORD;
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }
const shot = async (page, name) => { await mkdir('docs/evidence', { recursive: true }); await page.screenshot({ path: `docs/evidence/${name}` }); };
const browser = await chromium.launch();
const created = { users: [], programIds: [] };

async function newCtx() { const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'pt-BR' }); const page = await ctx.newPage(); page.setDefaultTimeout(25000); return { ctx, page }; }
async function login(page, email, pass) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', email.trim().toLowerCase());
  await page.fill('#login-password', pass);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
}

try {
  // ---------------------------------------------------------- Proprietária
  const { ctx: ownerCtx, page: owner } = await newCtx();
  await login(owner, ownerEmail, ownerPassword);

  // Treinadores: cadastrar com CREF e verificar
  await owner.goto(`${BASE}/treinadores`, { waitUntil: 'domcontentloaded' });
  await owner.getByRole('button', { name: 'Novo treinador' }).click();
  const modal = owner.locator('.modal');
  await modal.locator('input[placeholder="Nome do profissional"]').fill('Coach CREF UI');
  const coachEmail = `coach.ui.${stamp}@vetor.test`;
  await modal.locator('input[placeholder="profissional@exemplo.com"]').fill(coachEmail);
  await modal.locator('input[placeholder="123456-G/SP"]').fill('123456-G/SP');
  await modal.locator('input[placeholder="SP"]').fill('SP');
  const passInput = modal.locator('input[style*="mono"]').first();
  const coachPass = await passInput.inputValue();
  await modal.getByRole('button', { name: 'Cadastrar treinador' }).click();
  await owner.getByText('Treinador cadastrado').first().waitFor({ timeout: 30000 });
  const { data: { users } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const coachUser = users.find((u) => u.email === coachEmail);
  if (coachUser) created.users.push(coachUser.id);
  check('UI Treinadores: cadastro exige e grava CREF (pendente)', Boolean(coachUser), coachEmail);
  await owner.locator('.modal').getByRole('button', { name: 'Concluir' }).click();
  const coachRow = owner.locator('table tbody tr').filter({ hasText: coachEmail }).first();
  await coachRow.waitFor();
  const rowText = await coachRow.innerText();
  check('UI Treinadores: linha mostra CREF 123456-G/SP e status pendente', rowText.includes('123456-G/SP') && /Aguardando verifica/.test(rowText), rowText.replace(/\n/g, ' | ').slice(0, 140));
  await coachRow.getByRole('button', { name: 'Verificar CREF' }).click();
  await owner.getByText('CREF verificado').first().waitFor({ timeout: 30000 });
  await owner.waitForTimeout(800);
  const rowAfter = await owner.locator('table tbody tr').filter({ hasText: coachEmail }).first().innerText();
  check('UI Treinadores: verificação do CREF libera o profissional', rowAfter.includes('Verificado'), '');
  await shot(owner, 'credentials-01-treinadores-cref.png');

  // Treinos: proprietária em modo leitura/administração
  await owner.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  await owner.waitForTimeout(1200);
  const treinosBody = await owner.locator('body').innerText();
  const newBtnCount = await owner.getByRole('button', { name: 'Novo treino' }).count();
  const editLinks = await owner.locator('table tbody tr a.btn-secondary').allInnerTexts();
  check('UI Treinos (admin): sem botão Novo treino', newBtnCount === 0);
  check('UI Treinos (admin): aviso de CREF exibido', /CREF/.test(treinosBody) && /exclusiva de profissional/.test(treinosBody));
  check('UI Treinos (admin): linhas em modo Visualizar', editLinks.length > 0 && editLinks.every((t) => /Visualizar/.test(t)), editLinks.slice(0, 3).join(' / '));
  await shot(owner, 'credentials-02-admin-treinos-somente-leitura.png');
  const { data: anyProgram } = await svc.from('workout_programs').select('id').limit(1).maybeSingle();
  if (anyProgram?.id) {
    await owner.goto(`${BASE}/treinos/${anyProgram.id}`, { waitUntil: 'domcontentloaded' });
    await owner.getByText('Dados do programa').waitFor({ timeout: 30000 });
    const builderText = await owner.locator('body').innerText();
    const saveBtns = await owner.getByRole('button', { name: /Salvar rascunho|Publicar nova versão/ }).count();
    check('UI Construtor (admin): somente visualização, sem salvar/publicar e com aviso CREF', saveBtns === 0 && /Modo visualização/.test(builderText) && /CREF/.test(builderText));
  }

  // Nutrição: proprietária sem prescrição
  await owner.goto(`${BASE}/nutricao/planos`, { waitUntil: 'domcontentloaded' });
  await owner.waitForTimeout(1200);
  const planosBody = await owner.locator('body').innerText();
  const newPlanCount = await owner.getByRole('button', { name: 'Novo plano' }).count();
  check('UI Nutrição (admin): sem botão Novo plano', newPlanCount === 0);
  check('UI Nutrição (admin): aviso de CRN/CFN exibido', /CRN/.test(planosBody) && /exclusiva de nutricionista/.test(planosBody));
  await shot(owner, 'credentials-03-admin-nutricao-somente-leitura.png');

  await owner.goto(`${BASE}/modelos`, { waitUntil: 'domcontentloaded' });
  await owner.waitForTimeout(1000);
  const modelosBody = await owner.locator('body').innerText();
  check('UI Modelos (admin): sem Novo modelo e com aviso CREF', (await owner.getByRole('button', { name: 'Novo modelo' }).count()) === 0 && /CREF/.test(modelosBody));
  await owner.goto(`${BASE}/periodizacao`, { waitUntil: 'domcontentloaded' });
  await owner.waitForTimeout(1000);
  const periodBody = await owner.locator('body').innerText();
  check('UI Periodização (admin): sem Novo macrociclo e com aviso CREF', (await owner.getByRole('button', { name: 'Novo macrociclo' }).count()) === 0 && /CREF/.test(periodBody));
  await ownerCtx.close();

  // ---------------------------------------------------------- Coach verificado prescreve
  {
    const { ctx, page } = await newCtx();
    await login(page, coachEmail, coachPass);
    await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    const body = await page.locator('body').innerText();
    const hasNew = (await page.getByRole('button', { name: 'Novo treino' }).count()) > 0;
    check('UI Personal verificado (CREF): vê Novo treino e não vê aviso de bloqueio', hasNew && !/exclusiva de profissional/.test(body));
    await page.getByRole('button', { name: 'Novo treino' }).click();
    await page.waitForURL(/\/treinos\/[0-9a-f-]{36}/, { timeout: 40000 });
    const pid = page.url().split('/').pop(); if (pid) created.programIds.push(pid);
    await page.getByText('Dados do programa').waitFor({ timeout: 30000 });
    const canPublish = (await page.getByRole('button', { name: 'Publicar nova versão' }).count()) > 0;
    check('UI Personal verificado: construtor editável (Salvar/Publicar disponíveis)', canPublish);
    await shot(page, 'credentials-04-personal-construtor.png');
    await ctx.close();
  }

  // ---------------------------------------------------------- Nutricionista verificada prescreve
  {
    const nutriEmail = `nutri.ui.${stamp}@vetor.test`;
    const nutriPass = `Nutri${String(stamp).slice(-7)}#Lv`;
    const createdUser = await svc.auth.admin.createUser({ email: nutriEmail, password: nutriPass, email_confirm: true, user_metadata: { full_name: 'Nutri CRN UI' } });
    if (createdUser.data.user) {
      created.users.push(createdUser.data.user.id);
      await svc.from('user_roles').delete().eq('user_id', createdUser.data.user.id).eq('role', 'student');
      await svc.from('user_roles').upsert({ user_id: createdUser.data.user.id, role: 'nutritionist' }, { onConflict: 'user_id,role' });
      await svc.from('nutritionist_profiles').upsert({ user_id: createdUser.data.user.id, professional_registration: 'CRN-54321', council: 'CRN', registration_uf: 'SP', verification_status: 'verified', verified_at: new Date().toISOString() }, { onConflict: 'user_id' });
      const { ctx, page } = await newCtx();
      await login(page, nutriEmail, nutriPass);
      await page.waitForURL(/\/nutricao/, { timeout: 30000 }).catch(() => undefined);
      await page.goto(`${BASE}/nutricao/planos`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1500);
      const body = await page.locator('body').innerText();
      const hasNew = (await page.getByRole('button', { name: 'Novo plano' }).count()) > 0;
      check('UI Nutricionista verificada (CRN): vê Novo plano e não vê aviso de bloqueio', hasNew && !/exclusiva de nutricionista/.test(body));
      await shot(page, 'credentials-05-nutricionista-planos.png');
      await ctx.close();
    } else check('Criação de nutricionista UI', false, createdUser.error?.message);
  }
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error('ERRO:', msg.split('\n').slice(0, 6).join(' | '));
  check('Fluxo UI concluído', false, msg.split('\n')[0]);
} finally {
  await browser.close();
  for (const id of created.programIds) { try { await svc.from('workout_programs').delete().eq('id', id); } catch { /* limpeza */ } }
  for (const id of created.users) { try { await svc.auth.admin.deleteUser(id); } catch { /* limpeza */ } }
}
console.log(failures === 0 ? '\nTodas as verificações de UI (credenciais profissionais) passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures ? 1 : 0);
