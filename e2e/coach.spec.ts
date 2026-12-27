import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.locator('#login-email').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}

test.describe.configure({ mode: 'serial' });

test('painel do treinador: indicadores, alunos com treino/atividade e programação do aluno vinculado', async ({ page }) => {
  await login(page, creds.E2E_COACH_EMAIL);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Bom dia|Boa tarde|Boa noite/);
  await expect(page.getByText('Alunos vinculados')).toBeVisible();
  await expect(page.getByText('Treinos em andamento')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Próximos treinos programados' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Atividades recentes' })).toBeVisible();

  await page.goto('/alunos');
  await expect(page.getByRole('columnheader', { name: 'Treino atual' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Última atividade' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Sem treino/ })).toBeVisible();

  const search = page.getByPlaceholder('Buscar por nome, e-mail, telefone ou cidade…');
  await search.fill('aluno@vetor.test');
  const row = page.locator('tbody tr', { hasText: 'aluno@vetor.test' }).first();
  await expect(row).toBeVisible();
  await row.getByRole('link', { name: 'Abrir' }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]+$/);
  await expect(page.getByRole('tab', { name: /Programação e calendário/ })).toBeVisible();
  await page.getByRole('tab', { name: /Programação e calendário/ }).click();
  await expect(page.getByRole('heading', { name: 'Calendário do treino atual' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/versão \d+ · \d+ dia\(s\) programado\(s\)/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Exercícios atribuídos' })).toBeVisible();
  await expect(page.getByText(/séries ×/).first()).toBeVisible();
});

test('painel do treinador: prévia do treino antes de atribuir a alunos vinculados', async ({ page }) => {
  await login(page, creds.E2E_COACH_EMAIL);
  await page.goto('/treinos');
  await expect(page.getByRole('heading', { name: 'Treinos personalizados' })).toBeVisible();
  const assignButton = page.locator('button[title="Atribuir a alunos"]').first();
  await expect(assignButton).toBeVisible({ timeout: 20_000 });
  await assignButton.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Prévia do treino/)).toBeVisible({ timeout: 20_000 });
  await expect(dialog.getByText(/v\d+ · \d+ semana\(s\)/)).toBeVisible();
  const confirm = dialog.getByRole('button', { name: /Atribuir a 0 aluno/ });
  await expect(confirm).toBeDisabled();
  const firstStudent = dialog.locator('.check-item input[type="checkbox"]').first();
  await expect(firstStudent).toBeVisible({ timeout: 20_000 });
  await firstStudent.check();
  await expect(dialog.getByRole('button', { name: /Atribuir a 1 aluno/ })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
});
