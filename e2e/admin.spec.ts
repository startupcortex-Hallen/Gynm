import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');
const themes = [
  { id: 'vetor', name: 'LIMOVE Original' },
  { id: 'ocean', name: 'Ocean Blue' },
  { id: 'royal', name: 'Royal Purple' },
  { id: 'sunset', name: 'Sunset Orange' },
  { id: 'ruby', name: 'Ruby Red' },
];
const artifacts = path.resolve(process.cwd(), 'screenshots', 'themes');
mkdirSync(artifacts, { recursive: true });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('#login-email').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Bom dia|Boa tarde|Boa noite/, { timeout: 30_000 });
}

test.describe.configure({ mode: 'serial' });

test('login da proprietária e visão geral com dados reais', async ({ page }) => {
  await login(page, creds.E2E_OWNER_EMAIL, creds.E2E_PASSWORD);
  await expect(page.getByText('Visão geral').first()).toBeVisible();
  await expect(page.getByText('Ritmo de treinos concluídos')).toBeVisible();
  await expect(page.locator('.stat-value').first()).not.toHaveText('0');
});

test('seletor de temas: cinco paletas, claro/escuro, prévia, aplicação e persistência', async ({ page }) => {
  await login(page, creds.E2E_OWNER_EMAIL, creds.E2E_PASSWORD);
  await page.goto('/aparencia');
  for (const theme of themes) {
    for (const mode of ['light', 'dark'] as const) {
      await page.getByRole('radio', { name: new RegExp(theme.name, 'i') }).click();
      await page.getByRole('button', { name: mode === 'light' ? 'Claro' : 'Escuro', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id);
      await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
      await expect(page.getByText('Pré-visualizando — ainda não aplicado')).toBeVisible();
      await page.getByRole('button', { name: 'Aplicar tema', exact: true }).click();
      await expect(page.getByText('Tema aplicado e sincronizado com sua conta.')).toBeVisible({ timeout: 15_000 });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id);
      await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBeTruthy();
      await page.screenshot({ path: path.join(artifacts, `${theme.id}-${mode}.png`), fullPage: false });
      await page.goto('/aparencia');
    }
  }
  // Persistência após novo carregamento completo
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'ruby');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  // Modo automático e restauração do padrão
  await page.getByRole('button', { name: 'Automático', exact: true }).click();
  await page.getByRole('button', { name: 'Restaurar padrão', exact: true }).click();
  await expect(page.getByText(/Aparência padrão restaurada/)).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'vetor');
});

test('CRUD administrativo de exercício com arquivamento e exclusão segura', async ({ page }) => {
  await login(page, creds.E2E_OWNER_EMAIL, creds.E2E_PASSWORD);
  await page.goto('/exercicios');
  const unique = `Exercício E2E ${Date.now()}`;
  await page.getByRole('button', { name: 'Novo exercício' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').first().fill(unique);
  await dialog.locator('select').nth(1).selectOption({ label: 'Peitoral' });
  await dialog.locator('textarea').first().fill('Exercício criado pelo teste E2E para validar o CRUD administrativo.');
  await dialog.getByRole('button', { name: 'Criar exercício' }).click();
  await expect(page.getByText('Exercício criado com sucesso.')).toBeVisible({ timeout: 15_000 });
  const editDialog = page.getByRole('dialog'); if (await editDialog.isVisible().catch(() => false)) await editDialog.getByRole('button', { name: 'Fechar' }).click();
  await page.getByPlaceholder(/Buscar por nome/).fill(unique);
  await expect(page.getByRole('cell', { name: new RegExp(unique) })).toBeVisible();
  // Editar
  const row = page.locator('tbody tr', { hasText: unique });
  await row.getByTitle('Editar').click();
  await page.getByRole('dialog').locator('input').first().fill(`${unique} atualizado`);
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Exercício atualizado.')).toBeVisible({ timeout: 15_000 });
  if (await page.getByRole('dialog').isVisible().catch(() => false)) await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await page.getByPlaceholder(/Buscar por nome/).fill(`${unique} atualizado`);
  const updatedRow = page.locator('tbody tr', { hasText: `${unique} atualizado` });
  await expect(updatedRow).toBeVisible();
  // Arquivar
  await updatedRow.getByTitle('Arquivar').click();
  await expect(page.getByText('Exercício arquivado. O histórico foi preservado.')).toBeVisible();
  await page.getByRole('tab', { name: /Arquivados/ }).click();
  await expect(page.locator('tbody tr', { hasText: `${unique} atualizado` })).toBeVisible();
  // Excluir definitivamente (sem vínculos)
  const archivedRow = page.locator('tbody tr', { hasText: `${unique} atualizado` });
  await archivedRow.getByTitle('Excluir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Exercício excluído.')).toBeVisible();
  await expect(page.locator('tbody tr', { hasText: `${unique} atualizado` })).toHaveCount(0);
});

test('geração de código de acesso pelo painel administrativo', async ({ page }) => {
  await login(page, creds.E2E_OWNER_EMAIL, creds.E2E_PASSWORD);
  await page.goto('/codigos');
  await page.getByRole('button', { name: 'Atribuir e gerar código' }).first().click();
  const dialog = page.getByRole('dialog');
  const programSelect = dialog.locator('select').nth(0);
  await expect.poll(async () => programSelect.locator('option').count(), { timeout: 20_000 }).toBeGreaterThan(1);
  const options = await programSelect.locator('option').allTextContents();
  const published = options.find((o) => o.includes('ABC') || o.includes('Upper'));
  expect(published).toBeTruthy();
  await programSelect.selectOption({ label: published });
  await dialog.locator('select').nth(1).selectOption({ index: 1 });
  await dialog.getByPlaceholder('Nome e sobrenome').fill('Aluna Teste E2E');
  await dialog.getByPlaceholder('(11) 99999-9999').fill('(11) 98888-7777');
  await dialog.getByRole('button', { name: 'Gerar código seguro' }).click();
  await expect(page.getByText('Código gerado com sucesso')).toBeVisible({ timeout: 15_000 });
  const code = await dialog.locator('.code-display').innerText();
  expect(code.trim()).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await dialog.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.locator('.table-card')).toContainText(code.trim().slice(-4));
});

test('cadastro de aluno e treinador pelo painel com validação no servidor', async ({ page }) => {
  await login(page, creds.E2E_OWNER_EMAIL, creds.E2E_PASSWORD);
  const stamp = Date.now();
  const studentName = `Aluno E2E ${stamp}`; const studentEmail = `aluno.e2e.${stamp}@vetor.test`;
  await page.goto('/alunos');
  await page.getByRole('button', { name: 'Novo aluno' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Nome do aluno').fill(studentName);
  await dialog.getByPlaceholder('aluno@exemplo.com').fill(studentEmail);
  await dialog.locator('input').nth(3).fill(creds.E2E_PASSWORD);
  await dialog.getByRole('button', { name: 'Cadastrar aluno' }).click();
  await expect(page.getByText('Aluno cadastrado', { exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(dialog.locator('.code-display')).toContainText(creds.E2E_PASSWORD);
  await dialog.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('textbox', { name: /Buscar por/ }).fill(studentName);
  await expect(page.locator('tbody tr', { hasText: studentName })).toBeVisible();

  const coachName = `Treinador E2E ${stamp}`; const coachEmail = `coach.e2e.${stamp}@vetor.test`;
  await page.goto('/treinadores');
  await page.getByRole('button', { name: 'Novo treinador' }).click();
  dialog = page.getByRole('dialog');
  await dialog.locator('input').nth(0).fill(coachName);
  await dialog.locator('input').nth(1).fill(coachEmail);
  await dialog.locator('input').nth(2).fill(creds.E2E_PASSWORD);
  await dialog.getByRole('button', { name: 'Cadastrar treinador' }).click();
  await expect(page.getByText('Treinador cadastrado', { exact: true })).toBeVisible({ timeout: 25_000 });
  await dialog.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.locator('tbody tr', { hasText: coachName })).toBeVisible();

  // Aluno recém-criado consegue entrar no app com as credenciais temporárias
  const studentContext = await page.context().browser()!.newContext({ locale: 'pt-BR' });
  const studentPage = await studentContext.newPage();
  await studentPage.goto('http://localhost:8085/login');
  await studentPage.getByPlaceholder('voce@exemplo.com').fill(studentEmail);
  await studentPage.getByPlaceholder('Sua senha').fill(creds.E2E_PASSWORD);
  await studentPage.getByRole('button', { name: 'Entrar' }).click();
  await expect(studentPage.getByText('CONFIGURAÇÃO INICIAL').or(studentPage.getByText(/Bom dia|Boa tarde|Boa noite/)).first()).toBeVisible({ timeout: 30_000 });
  await studentContext.close();
});

test('painel responsivo em viewport de celular', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' });
  const page = await context.newPage();
  await login(page, creds.E2E_OWNER_EMAIL, creds.E2E_PASSWORD);
  await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  const sidebar = page.getByRole('complementary', { name: 'Navegação do painel' });
  await expect(sidebar.getByRole('link', { name: 'Alunos', exact: true })).toBeVisible();
  await sidebar.getByRole('link', { name: 'Alunos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible();
  await page.screenshot({ path: path.resolve(process.cwd(), 'screenshots', 'admin-mobile-alunos.png'), fullPage: false });
  await context.close();
});
