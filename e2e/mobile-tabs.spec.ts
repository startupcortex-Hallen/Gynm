import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');
const BASE = 'http://localhost:8085';
const TABS = ['Início', 'Meu Treino', 'Exercícios', 'Evolução', 'Perfil'];

async function mobileLogin(page: Page) {
  await page.goto(`${BASE}/login`);
  await page.getByPlaceholder('voce@exemplo.com').waitFor({ state: 'visible', timeout: 30_000 });
  await page.getByPlaceholder('voce@exemplo.com').fill(creds.E2E_STUDENT_EMAIL);
  await page.getByPlaceholder('Sua senha').fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Início', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
}

test.use({ viewport: { width: 390, height: 844 } });

test('menu inferior: exatamente uma aba ativa, sincronizada com a rota e com alternância rápida', async ({ page }) => {
  await mobileLogin(page);
  const tab = (label: string) => page.getByRole('tab', { name: label, exact: true });
  await expect(tab('Início')).toHaveAttribute('aria-selected', 'true');
  for (const label of TABS) {
    await tab(label).click();
    await expect(page).toHaveURL(new RegExp(`/${label === 'Início' ? 'inicio' : label === 'Meu Treino' ? 'treino' : label === 'Exercícios' ? 'exercicios' : label === 'Evolução' ? 'evolucao' : 'perfil'}$`), { timeout: 15_000 });
    await expect(tab(label)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
    for (const other of TABS.filter((t) => t !== label)) await expect(tab(other)).toHaveAttribute('aria-selected', 'false');
  }
  await tab('Início').click();
  await tab('Evolução').click();
  await tab('Exercícios').click();
  await tab('Início').click();
  await expect(page).toHaveURL(/\/inicio$/);
  await expect(tab('Início')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
  // Voltar do navegador mantém a aba destacada sincronizada com a rota exibida.
  await page.goBack();
  await expect(page).toHaveURL(/\/exercicios$/);
  await expect(tab('Exercícios')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
});
