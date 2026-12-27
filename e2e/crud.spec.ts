import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('#login-email').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#login-email').fill(creds.E2E_OWNER_EMAIL);
  await page.locator('#login-password').fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}

test.describe.configure({ mode: 'serial' });

test('CRUD padronizado de método: criar, duplicar e excluir', async ({ page }) => {
  await login(page);
  await page.goto('/metodos');
  const name = `Método E2E UI ${Date.now()}`;
  await page.getByRole('button', { name: 'Novo método' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Ex.: Drop set').fill(name);
  await dialog.getByRole('button', { name: 'Criar método' }).click();
  await expect(page.getByText('Método criado.')).toBeVisible({ timeout: 15_000 });
  const search = page.getByPlaceholder('Buscar método, descrição, tag…');
  await search.fill(name);
  await expect(page.locator('tbody tr', { hasText: name })).toBeVisible();
  await page.locator('tbody tr', { hasText: name }).first().getByTitle('Duplicar').click();
  await expect(page.getByText('Método duplicado.')).toBeVisible({ timeout: 15_000 });
  await search.fill(`${name} (cópia)`);
  await expect(page.locator('tbody tr', { hasText: `${name} (cópia)` })).toBeVisible();
  for (const term of [`${name} (cópia)`, name]) {
    await search.fill(term);
    await page.locator('tbody tr', { hasText: term }).first().getByTitle('Excluir').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
    await expect(page.getByText('Método excluído.')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
  }
});

test('CRUD padronizado de conteúdo: criar, duplicar e excluir', async ({ page }) => {
  await login(page);
  await page.goto('/conteudos');
  const title = `Conteúdo E2E UI ${Date.now()}`;
  await page.getByRole('button', { name: 'Novo conteúdo' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').first().fill(title);
  await dialog.locator('textarea').first().fill('Texto de teste do conteúdo criado pelo E2E para validar o CRUD completo.');
  await dialog.getByRole('button', { name: 'Publicar conteúdo' }).click();
  await expect(page.getByText('Conteúdo publicado.')).toBeVisible({ timeout: 15_000 });
  const search = page.getByPlaceholder('Buscar por título, subtítulo ou texto…');
  await search.fill(title);
  await expect(page.locator('tbody tr', { hasText: title })).toBeVisible();
  await page.locator('tbody tr', { hasText: title }).first().getByTitle('Duplicar').click();
  await expect(page.getByText('Conteúdo duplicado como inativo.')).toBeVisible({ timeout: 15_000 });
  await search.fill(`${title} (cópia)`);
  await expect(page.locator('tbody tr', { hasText: `${title} (cópia)` })).toBeVisible();
  for (const term of [`${title} (cópia)`, title]) {
    await search.fill(term);
    await page.locator('tbody tr', { hasText: term }).first().getByTitle('Excluir').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
    await expect(page.getByText('Conteúdo excluído.')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
  }
});

test('CRUD padronizado de macrociclo: criar, editar e excluir', async ({ page }) => {
  await login(page);
  await page.goto('/periodizacao');
  const name = `Macro E2E UI ${Date.now()}`;
  await page.getByRole('button', { name: 'Novo macrociclo' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect.poll(async () => dialog.locator('select').first().locator('option').count(), { timeout: 20_000 }).toBeGreaterThan(1);
  await dialog.locator('select').first().selectOption({ index: 1 });
  await dialog.getByPlaceholder('Ex.: Ciclo de 12 semanas — Hipertrofia').fill(name);
  await dialog.getByRole('button', { name: 'Criar macrociclo' }).click();
  await expect(page.getByText('Macrociclo registrado para o aluno.')).toBeVisible({ timeout: 15_000 });
  await page.locator('tbody tr', { hasText: name }).first().getByTitle('Editar').click();
  const edit = page.getByRole('dialog');
  await edit.getByPlaceholder('Ex.: Ciclo de 12 semanas — Hipertrofia').fill(`${name} editado`);
  await edit.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Macrociclo atualizado.')).toBeVisible({ timeout: 15_000 });
  const edited = page.locator('tbody tr', { hasText: `${name} editado` }).first();
  await expect(edited).toBeVisible();
  await edited.getByTitle('Excluir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Macrociclo excluído.')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('tbody tr', { hasText: `${name} editado` })).toHaveCount(0);
});

test('CRUD padronizado de aparelho: criar com ícone 3D, editar, duplicar, arquivar e excluir', async ({ page }) => {
  await login(page);
  await page.goto('/aparelhos');
  const name = `Aparelho E2E UI ${Date.now()}`;
  await page.getByRole('button', { name: 'Novo aparelho' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Ex.: Cadeira extensora').fill(name);
  await dialog.getByRole('tab', { name: /Pernas/ }).click();
  await dialog.getByRole('radio', { name: 'Cadeira extensora' }).click();
  await dialog.getByRole('button', { name: 'Cadastrar aparelho' }).click();
  await expect(page.getByText('Aparelho cadastrado.')).toBeVisible({ timeout: 15_000 });
  // Após cadastrar, o painel abre o aparelho em edição para mídias
  dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Editar aparelho')).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  const search = page.getByPlaceholder('Buscar aparelho, categoria do kit, fabricante, tag…');
  await search.fill(name);
  const row = page.locator('tbody tr', { hasText: name }).first();
  await expect(row).toBeVisible();
  // Editar
  await row.getByTitle('Editar').click();
  dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Ex.: Cadeira extensora').fill(`${name} atualizado`);
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Aparelho atualizado.')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('tbody tr', { hasText: `${name} atualizado` }).first()).toBeVisible();
  // Duplicar
  await page.locator('tbody tr', { hasText: `${name} atualizado` }).first().getByTitle('Duplicar').click();
  await expect(page.getByText('Aparelho duplicado.')).toBeVisible({ timeout: 15_000 });
  const copyName = `${name} atualizado (cópia)`;
  await search.fill(copyName);
  await expect(page.locator('tbody tr', { hasText: copyName }).first()).toBeVisible();
  // Arquivar os dois e excluir na aba Arquivados
  for (const term of [`${name} atualizado`, copyName]) {
    await search.fill(term);
    await page.locator('tbody tr', { hasText: term }).first().getByTitle('Arquivar').click();
    await expect(page.getByText('Status atualizado.')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
  }
  await page.getByRole('tab', { name: /Arquivados/ }).click();
  for (const term of [copyName, `${name} atualizado`]) {
    await search.fill(term);
    await page.locator('tbody tr', { hasText: term }).first().getByTitle('Excluir').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
    await expect(page.getByText('Aparelho excluído.')).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(700);
  }
});

test('telas padronizadas: treinos, modelos, treinadores, alunos e aparelhos', async ({ page }) => {
  await login(page);
  await page.goto('/treinos');
  await expect(page.getByRole('heading', { name: 'Treinos personalizados' })).toBeVisible();
  await page.goto('/modelos');
  await page.waitForTimeout(900);
  await page.locator('tbody tr').first().getByTitle('Duplicar').click();
  await expect(page.getByRole('dialog').getByText('Duplicar modelo')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await page.goto('/treinadores');
  await page.waitForTimeout(1000);
  await page.locator('tbody tr').first().getByTitle('Editar dados').click();
  await expect(page.getByRole('dialog').getByText('Editar dados do treinador')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await page.goto('/alunos');
  await expect(page.getByRole('heading', { name: 'Alunos', exact: true })).toBeVisible();
  await page.goto('/aparelhos');
  await expect(page.getByRole('heading', { name: 'Aparelhos e equipamentos' })).toBeVisible();
});
