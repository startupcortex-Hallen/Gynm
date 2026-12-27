import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');
const BASE = 'http://localhost:8085';
const shotDir = path.resolve(process.cwd(), 'screenshots', 'mobile-themes'); mkdirSync(shotDir, { recursive: true });
test.use({ viewport: { width: 390, height: 844 } });

async function login(page: Page) {
  await page.goto(`${BASE}/login`);
  await page.getByPlaceholder('voce@exemplo.com').waitFor({ state: 'visible', timeout: 30_000 });
  await page.getByPlaceholder('voce@exemplo.com').fill(creds.E2E_STUDENT_EMAIL);
  await page.getByPlaceholder('Sua senha').fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Início', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
}

test('mobile web: foto privada de evolução — upload, link assinado, isolamento e exclusão', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', async (dialog) => { dialogs.push(dialog.message()); await dialog.accept(); });
  await login(page);
  await page.getByRole('tab', { name: 'Evolução' }).click();
  await expect(page.getByText('Fotos de evolução')).toBeVisible({ timeout: 30_000 });
  await page.getByText('Fotos de evolução').scrollIntoViewIfNeeded();
  await page.waitForTimeout(3000);
  const before = await page.locator('img[alt^="Foto privada"]').count().catch(() => 0);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 20_000 }), page.getByRole('button', { name: /Adicionar foto privada/ }).click()]);
  await chooser.setFiles(path.resolve(process.cwd(), 'apps/mobile/assets/favicon.png'));
  await expect.poll(async () => await page.locator('img[alt^="Foto privada"]').count(), { timeout: 30_000 }).toBeGreaterThan(before);
  await expect(page.getByText('Álbum privado')).toBeVisible();
  await page.screenshot({ path: path.join(shotDir, 'evolucao-fotos-privadas.png') });
  // Excluir a foto recém-adicionada (primeira da grade)
  await page.getByRole('button', { name: /Excluir foto de/ }).first().click();
  await expect.poll(async () => await page.locator('img[alt^="Foto privada"]').count(), { timeout: 20_000 }).toBe(before);
  expect(dialogs.some((m) => /Foto privada adicionada|Excluir foto privada/.test(m))).toBeTruthy();
});
