import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');
const local = loadEnv('.env.local');
const serviceKey = local.SUPABASE_SERVICE_ROLE_KEY ?? '';
const supabaseUrl = local.SUPABASE_URL ?? local.NEXT_PUBLIC_SUPABASE_URL ?? '';
const stamp = Date.now();
const nutriEmail = `nutricionista.limove.${stamp}@vetor.test`;
const planName = `Plano E2E LIMOVE ${stamp}`;

async function rest(pathname: string, init: RequestInit = {}) {
  return fetch(`${supabaseUrl}/rest/v1/${pathname}`, {
    ...init,
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

async function loginOwner(page: Page) {
  await page.goto('/login');
  await page.locator('#login-email').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#login-email').fill(creds.E2E_OWNER_EMAIL);
  await page.locator('#login-password').fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Bom dia|Boa tarde|Boa noite/, { timeout: 30_000 });
}

test.describe.configure({ mode: 'serial' });

test('LIMOVE admin: identidade, navegação por grupos, alimentos e cadastro/verificação de nutricionista', async ({ page }) => {
  await loginOwner(page);
  await expect(page.locator('.brand-name').first()).toHaveText('LIMOVE');
  const groups = await page.locator('aside .nav-group-label').allTextContents();
  for (const expected of ['Gestão', 'Treinamento', 'Nutrição', 'Assinaturas', 'Sistema']) expect(groups).toContain(expected);
  await expect(page.locator('aside .nav-item', { hasText: 'Nutricionistas' })).toBeVisible();
  await expect(page.locator('aside .nav-item', { hasText: 'Planos alimentares' })).toBeVisible();
  await expect(page.locator('aside .nav-item', { hasText: 'Modelos de refeições' })).toBeVisible();
  await expect(page.locator('aside .nav-item', { hasText: 'Inadimplência' })).toBeVisible();

  await page.goto('/nutricao/alimentos');
  await expect(page.getByRole('heading', { level: 1, name: 'Biblioteca de alimentos' })).toBeVisible({ timeout: 20_000 });
  await page.getByPlaceholder('Buscar alimento por nome, categoria ou fonte…').fill('Arroz branco cozido');
  await expect(page.locator('tbody tr', { hasText: 'Arroz branco cozido' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('tbody tr', { hasText: 'TACO' }).first()).toBeVisible();

  await page.goto('/nutricionistas');
  await expect(page.getByRole('heading', { level: 1, name: 'Nutricionistas' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Nova nutricionista' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Nome completo').fill('Nutricionista E2E LIMOVE');
  await dialog.getByPlaceholder('nutricionista@exemplo.com').fill(nutriEmail);
  await dialog.getByPlaceholder('Ex.: 12345').fill('998877');
  await dialog.locator('input[placeholder="SP"]').fill('SP');
  await dialog.getByRole('button', { name: 'Cadastrar nutricionista' }).click();
  await expect(page.getByText('Nutricionista cadastrada', { exact: true })).toBeVisible({ timeout: 40_000 });
  await page.getByRole('button', { name: 'Concluir' }).click();
  const row = page.locator('tbody tr', { hasText: nutriEmail });
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(row.getByText('Aguardando verificação')).toBeVisible();
  await row.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByText('Registro verificado. A nutricionista pode prescrever e publicar dietas.')).toBeVisible({ timeout: 20_000 });
  await expect(row.getByText('Verificado').first()).toBeVisible({ timeout: 20_000 });

  await page.goto('/administracao');
  await expect(page.getByRole('heading', { level: 1, name: 'Administração' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('InfinitePay — Checkout Integrado')).toBeVisible();
  await expect(page.getByText('Cobrança obrigatória').first()).toBeVisible();
});

test('LIMOVE admin: criar plano de assinatura com recursos independentes', async ({ page }) => {
  await loginOwner(page);
  await page.goto('/assinaturas/planos');
  await expect(page.getByRole('heading', { level: 1, name: 'Planos de assinatura' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Novo plano' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Ex.: Plano Treino, Plano Nutrição, Plano Completo').fill(planName);
  await dialog.getByPlaceholder('49,90').fill('59,90');
  const nutritionFeature = dialog.locator('label.equip-check').filter({ hasText: 'Dieta atual' }).locator('input[type="checkbox"]');
  if (!(await nutritionFeature.isChecked())) await nutritionFeature.check();
  await dialog.getByRole('button', { name: 'Criar plano' }).click();
  await expect(page.getByText(/Plano criado\. Preços e recursos são lidos do banco/)).toBeVisible({ timeout: 20_000 });
  const row = page.locator('tbody tr', { hasText: planName });
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(row).toContainText('R$ 59,90');
  await expect(row.getByText('Nutrição', { exact: true })).toBeVisible();
  await expect(row.getByText('Treinamento', { exact: true })).toBeVisible();

  for (const [route, heading] of [['/assinaturas/assinantes', 'Assinantes'], ['/assinaturas/pagamentos', 'Pagamentos'], ['/assinaturas/inadimplencia', 'Inadimplência'], ['/nutricao/refeicoes', 'Modelos de refeições'], ['/nutricao/acompanhamento', 'Acompanhamento nutricional'], ['/nutricao/planos', 'Planos alimentares']] as const) {
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({ timeout: 20_000 });
  }
});

test.afterAll(async () => {
  try {
    if (planName) await rest(`subscription_plans?name=eq.${encodeURIComponent(planName)}`, { method: 'DELETE' });
    if (nutriEmail) {
      const res = await rest(`profiles?select=id&email=eq.${encodeURIComponent(nutriEmail)}`);
      const rows = await res.json() as Array<{ id: string }>;
      for (const row of rows) {
        const del = await fetch(`${supabaseUrl}/auth/v1/admin/users/${row.id}`, { method: 'DELETE', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } });
        if (!del.ok) console.warn('Limpeza: falha ao excluir usuário de teste', del.status);
      }
    }
  } catch (error) {
    console.warn('Limpeza E2E LIMOVE:', error instanceof Error ? error.message : error);
  }
});
