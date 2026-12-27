import { test, expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const creds = loadEnv('.env.e2e.local');
const local = loadEnv('.env.local');

function field(scope: Locator, label: string): Locator {
  return scope.locator('.field').filter({ hasText: label }).first();
}
async function optionsOf(select: Locator): Promise<Array<{ value: string; text: string }>> {
  return select.locator('option').evaluateAll((opts) => (opts as HTMLOptionElement[]).map((o) => ({ value: o.value, text: (o.textContent ?? '').trim() })).filter((o) => o.value));
}
async function serviceRest(pathname: string): Promise<any> {
  const key = local.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(`${local.SUPABASE_URL}/rest/v1/${pathname}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.locator('#login-email').waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(creds.E2E_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
}
async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
}

test.describe.configure({ mode: 'serial' });

test('CRUD completo de treino pelo painel: criar, configurar, rascunhar, publicar, duplicar, arquivar/restaurar e excluir', async ({ page }) => {
  const base = `Treino CRUD UI ${Date.now()}`;
  await login(page, creds.E2E_OWNER_EMAIL);
  await page.goto('/treinos');
  await page.getByRole('button', { name: 'Novo treino' }).click();
  await expect(page).toHaveURL(/\/treinos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Construtor de treinos' })).toBeVisible();
  // No dev server o React StrictMode executa o efeito de carga duas vezes; aguarda assentar
  // para a segunda resposta não sobrescrever o nome/dias digitados em seguida.
  await page.waitForTimeout(900);

  await field(page.locator('.builder-sticky'), 'Nome do treino').locator('input').fill(base);
  await page.getByRole('button', { name: 'Adicionar primeiro dia' }).click();
  await expect(page.locator('.day-card')).toHaveCount(1);
  await page.getByLabel('Data do treino').fill(new Date().toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Adicionar exercício' }).click();

  const exRow = page.locator('.exercise-row').first();
  await expect(exRow).toBeVisible();
  const exSelect = page.getByLabel('Exercício', { exact: true }).first();
  const options = await optionsOf(exSelect);
  expect(options.length).toBeGreaterThan(10);
  const preferred = options.find((o) => o.text.toLowerCase().includes('supino reto')) ?? options[0];
  await exSelect.selectOption(preferred.value);
  await field(exRow, 'Séries').locator('input').fill('4');
  await field(exRow, 'Reps mín.').locator('input').fill('6');
  await field(exRow, 'Reps máx.').locator('input').fill('8');
  await field(exRow, 'Descanso (s)').locator('input').fill('120');
  await field(exRow, 'Observações').locator('input').fill('Nota E2E CRUD');

  // Duplicar e remover exercício dentro do bloco
  const before = await page.locator('.exercise-row').count();
  await page.getByRole('button', { name: 'Duplicar exercício' }).first().click();
  await expect(page.locator('.exercise-row')).toHaveCount(before + 1);
  await page.getByRole('button', { name: 'Remover exercício' }).last().click();
  await expect(page.locator('.exercise-row')).toHaveCount(before);

  // Rascunho
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Rascunho salvo com sucesso.')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/versão \d+ \(rascunho\)/)).toBeVisible();

  // Publicar
  await page.getByRole('button', { name: 'Publicar nova versão' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar agora' }).click();
  await expect(page.getByText(/Nova versão publicada/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/versão \d+ \(publicada\)/)).toBeVisible();

  // Lista: publicado
  await page.goto('/treinos');
  const search = page.getByPlaceholder('Buscar por nome ou objetivo…');
  await search.fill(base);
  const original = page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first();
  await expect(original).toBeVisible({ timeout: 20_000 });
  await expect(original).toContainText('Publicado');

  // Duplicar
  await original.getByTitle('Duplicar').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').fill(`${base} cópia`);
  await dialog.getByRole('button', { name: 'Criar cópia' }).click();
  await expect(page.getByText('Treino duplicado como novo rascunho.')).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/treinos\/[0-9a-f-]{36}$/);

  // Cópia é rascunho; arquivar
  await page.goto('/treinos');
  await search.fill(base);
  const copy = page.locator('tbody tr', { hasText: `${base} cópia` }).first();
  await expect(copy).toBeVisible({ timeout: 20_000 });
  await expect(copy).toContainText('Rascunho');
  await copy.getByTitle('Arquivar').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Arquivar', exact: true }).click();
  await expect(page.getByText('Treino arquivado. Atribuições e histórico foram preservados.')).toBeVisible({ timeout: 20_000 });

  // Restaurar a partir de Arquivados
  await page.getByRole('tab', { name: /Arquivados/ }).click();
  await search.fill(`${base} cópia`);
  const archivedCopy = page.locator('tbody tr', { hasText: `${base} cópia` }).first();
  await expect(archivedCopy).toBeVisible({ timeout: 20_000 });
  await archivedCopy.getByTitle('Restaurar').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(page.getByText('Treino restaurado como rascunho/versão atual.')).toBeVisible({ timeout: 20_000 });

  // Excluir cópia
  await page.getByRole('tab', { name: /Todos/ }).click();
  await search.fill(`${base} cópia`);
  await page.locator('tbody tr', { hasText: `${base} cópia` }).first().getByTitle('Excluir definitivamente').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Treino excluído definitivamente.')).toBeVisible({ timeout: 20_000 });
  await search.fill(`${base} cópia`);
  await expect(page.locator('tbody tr', { hasText: `${base} cópia` })).toHaveCount(0, { timeout: 15_000 });

  // Excluir original
  await search.fill(base);
  const originalAgain = page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first();
  await expect(originalAgain).toBeVisible({ timeout: 20_000 });
  await originalAgain.getByTitle('Excluir definitivamente').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Treino excluído definitivamente.')).toBeVisible({ timeout: 20_000 });
  await search.fill(base);
  await expect(page.locator('tbody tr', { hasText: base })).toHaveCount(0, { timeout: 15_000 });
});

test('CRUD completo de modelo de treino: criar, montar, salvar, duplicar, arquivar e excluir', async ({ page }) => {
  const base = `Modelo CRUD UI ${Date.now()}`;
  await login(page, creds.E2E_OWNER_EMAIL);
  await page.goto('/modelos');
  await page.getByRole('button', { name: 'Novo modelo' }).click();
  await expect(page).toHaveURL(/\/modelos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'Editar modelo de treino' })).toBeVisible();
  await page.waitForTimeout(800);

  await field(page, 'Nome do modelo').locator('input').fill(base);
  await page.getByRole('button', { name: 'Adicionar primeiro dia' }).click();
  await page.getByRole('button', { name: 'Adicionar exercício' }).click();
  const exSelect = page.locator('.exercise-row select').first();
  await expect(exSelect).toBeVisible();
  const options = await optionsOf(exSelect);
  await exSelect.selectOption((options.find((o) => o.text.toLowerCase().includes('supino reto')) ?? options[0]).value);
  await page.getByRole('button', { name: 'Salvar modelo' }).click();
  await expect(page.getByText(/Modelo salvo com sucesso/)).toBeVisible({ timeout: 20_000 });

  await page.goto('/modelos');
  const search = page.getByPlaceholder('Buscar modelo…');
  await search.fill(base);
  const row = page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.getByTitle('Duplicar').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Criar cópia' }).click();
  await expect(page.getByText('Modelo duplicado como um novo registro independente.')).toBeVisible({ timeout: 20_000 });

  await search.fill(`${base} (cópia)`);
  const copy = page.locator('tbody tr', { hasText: `${base} (cópia)` }).first();
  await expect(copy).toBeVisible({ timeout: 20_000 });
  await copy.getByTitle('Arquivar').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Arquivar', exact: true }).click();
  await expect(page.getByText('Status do modelo atualizado.')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('tab', { name: /Arquivados/ }).click();
  await search.fill(`${base} (cópia)`);
  await page.locator('tbody tr', { hasText: `${base} (cópia)` }).first().getByTitle('Excluir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Modelo excluído definitivamente.')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('tab', { name: /Ativos/ }).click();
  await search.fill(base);
  const original = page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first();
  await expect(original).toBeVisible({ timeout: 20_000 });
  await original.getByTitle('Excluir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Modelo excluído definitivamente.')).toBeVisible({ timeout: 15_000 });
  await search.fill(base);
  await expect(page.locator('tbody tr', { hasText: base })).toHaveCount(0, { timeout: 15_000 });
});

test('CRUD completo de aluno: cadastrar, editar, suspender, reativar e arquivar', async ({ page }) => {
  const ts = Date.now(); const name = `Aluno CRUD UI ${ts}`; const email = `aluno.crud.${ts}@vetor.test`;
  await login(page, creds.E2E_OWNER_EMAIL);
  await page.goto('/alunos');
  await page.getByRole('button', { name: 'Novo aluno' }).click();
  let dialog = page.getByRole('dialog');
  await field(dialog, 'Nome completo').locator('input').fill(name);
  await field(dialog, 'E-mail').locator('input').fill(email);
  await field(dialog, 'Telefone (opcional)').locator('input').fill('(11) 95555-1234');
  await dialog.getByRole('button', { name: 'Cadastrar aluno' }).click();
  await expect(dialog.getByRole('button', { name: 'Concluir' })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  const search = page.getByPlaceholder('Buscar por nome, e-mail, telefone ou cidade…');
  await search.fill(email);
  let row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });

  await row.getByTitle('Editar dados').click();
  dialog = page.getByRole('dialog');
  await field(dialog, 'Cidade').locator('input').fill('Cidade CRUD');
  await field(dialog, 'Telefone').locator('input').fill('(11) 96666-4321');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Dados do aluno atualizados.')).toBeVisible({ timeout: 20_000 });

  await row.getByTitle('Suspender').click();
  dialog = page.getByRole('dialog');
  await field(dialog, 'Motivo (opcional, visível ao aluno)').locator('input').fill('Suspensão de teste E2E');
  await dialog.getByRole('button', { name: 'Suspender acesso' }).click();
  await expect(page.getByText('Aluno suspenso. O acesso foi bloqueado no servidor.')).toBeVisible({ timeout: 20_000 });

  await page.getByRole('tab', { name: /Suspensos/ }).click();
  await search.fill(email);
  row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.getByTitle('Reativar').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Reativar conta' }).click();
  await expect(page.getByText('Aluno reativado.')).toBeVisible({ timeout: 20_000 });

  await page.getByRole('tab', { name: /Ativos/ }).click();
  await search.fill(email);
  row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.getByTitle('Arquivar (exclusão lógica)').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Arquivar conta' }).click();
  await expect(page.getByText('Aluno arquivado (exclusão lógica).')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: /Arquivados/ }).click();
  await search.fill(email);
  await expect(page.locator('tbody tr', { hasText: email }).first()).toBeVisible({ timeout: 20_000 });
});

test('CRUD completo de treinador: cadastrar, editar, permissões, vínculos, suspender, reativar e arquivar', async ({ page }) => {
  const ts = Date.now(); const name = `Treinador CRUD UI ${ts}`; const email = `treinador.crud.${ts}@vetor.test`;
  await login(page, creds.E2E_OWNER_EMAIL);
  await page.goto('/treinadores');
  await page.getByRole('button', { name: 'Novo treinador' }).click();
  let dialog = page.getByRole('dialog');
  await field(dialog, 'Nome completo').locator('input').fill(name);
  await field(dialog, 'E-mail').locator('input').fill(email);
  await dialog.getByRole('button', { name: 'Cadastrar treinador' }).click();
  await expect(dialog.getByRole('button', { name: 'Concluir' })).toBeVisible({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  let row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });

  await row.getByTitle('Editar dados').click();
  dialog = page.getByRole('dialog');
  await field(dialog, 'Nome completo').locator('input').fill(`${name} Editado`);
  await field(dialog, 'Telefone / WhatsApp').locator('input').fill('(11) 97777-1234');
  await dialog.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Dados do treinador atualizados.')).toBeVisible({ timeout: 20_000 });
  row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toContainText(`${name} Editado`);

  // Permissões
  await row.getByRole('button', { name: 'Permissões' }).click();
  dialog = page.getByRole('dialog');
  const catalog = dialog.getByRole('checkbox', { name: 'Gerenciar catálogo' });
  await expect(catalog).not.toBeChecked();
  await catalog.check();
  await dialog.getByRole('button', { name: 'Salvar permissões' }).click();
  await expect(page.getByText(/Permissões atualizadas/)).toBeVisible({ timeout: 20_000 });
  row = page.locator('tbody tr', { hasText: email }).first();
  await row.getByRole('button', { name: 'Permissões' }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { name: 'Gerenciar catálogo' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  // Vínculos de alunos
  row = page.locator('tbody tr', { hasText: email }).first();
  await row.getByRole('button', { name: 'Alunos' }).click();
  dialog = page.getByRole('dialog');
  const firstStudent = dialog.locator('.check-item input[type="checkbox"]').first();
  await expect(firstStudent).toBeVisible({ timeout: 20_000 });
  await firstStudent.check();
  const checked = await dialog.locator('.check-item input[type="checkbox"]:checked').count();
  expect(checked).toBeGreaterThan(0);
  await dialog.getByRole('button', { name: 'Salvar vínculos' }).click();
  await expect(page.getByText('Vínculos de alunos atualizados. O treinador acessa somente os alunos marcados.')).toBeVisible({ timeout: 20_000 });
  row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toContainText(`${checked} aluno`);

  // Suspender > Reativar > Arquivar
  await row.getByTitle('Suspender').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Suspender', exact: true }).click();
  await expect(page.getByText('Status do treinador atualizado e acesso de autenticação sincronizado.').first()).toBeVisible({ timeout: 20_000 });
  row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toContainText('Suspensa');
  await row.getByTitle('Reativar').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Reativar', exact: true }).click();
  await expect(page.getByText('Status do treinador atualizado e acesso de autenticação sincronizado.').first()).toBeVisible({ timeout: 20_000 });
  row = page.locator('tbody tr', { hasText: email }).first();
  await expect(row).toContainText('Ativa');
  await row.getByTitle('Arquivar').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Arquivar', exact: true }).click();
  await expect(page.getByText('Status do treinador atualizado e acesso de autenticação sincronizado.').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('tbody tr', { hasText: email }).first()).toContainText('Arquivada');
});

test('CRUD completo de desafios e conquistas pelo painel', async ({ page }) => {
  const ts = Date.now(); const chTitle = `Desafio CRUD UI ${ts}`; const achTitle = `Conquista CRUD UI ${ts}`;
  await login(page, creds.E2E_OWNER_EMAIL);
  await page.goto('/desafios');

  // Desafio
  await page.getByRole('button', { name: 'Novo desafio' }).click();
  let dialog = page.getByRole('dialog');
  await field(dialog, 'Título').locator('input').fill(chTitle);
  await field(dialog, 'Descrição').locator('textarea').fill('Desafio criado pelo teste E2E de CRUD completo.');
  await dialog.getByRole('button', { name: 'Criar desafio' }).click();
  await expect(page.getByText('Desafio criado.')).toBeVisible({ timeout: 20_000 });
  const card = page.locator('article', { hasText: chTitle }).first();
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.getByTitle('Editar').click();
  dialog = page.getByRole('dialog');
  await field(dialog, 'Título').locator('input').fill(`${chTitle} Editado`);
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Desafio atualizado.')).toBeVisible({ timeout: 20_000 });
  const card2 = page.locator('article', { hasText: `${chTitle} Editado` }).first();
  await expect(card2).toBeVisible({ timeout: 20_000 });
  await card2.getByTitle('Excluir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(page.getByText('Desafio excluído.')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('article', { hasText: chTitle })).toHaveCount(0, { timeout: 15_000 });

  // Conquista
  await page.getByRole('tab', { name: /Conquistas/ }).click();
  await page.getByRole('button', { name: 'Nova conquista' }).click();
  dialog = page.getByRole('dialog');
  await field(dialog, 'Título').locator('input').fill(achTitle);
  await field(dialog, 'Descrição').locator('textarea').fill('Conquista criada pelo teste E2E de CRUD completo.');
  await dialog.getByRole('button', { name: 'Criar conquista' }).click();
  await expect(page.getByText('Conquista criada. As regras são avaliadas no servidor.')).toBeVisible({ timeout: 20_000 });
  let achRow = page.locator('tbody tr', { hasText: achTitle }).first();
  await expect(achRow).toBeVisible({ timeout: 20_000 });
  await achRow.getByTitle('Editar').click();
  dialog = page.getByRole('dialog');
  await field(dialog, 'Título').locator('input').fill(`${achTitle} Editado`);
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Conquista atualizada.')).toBeVisible({ timeout: 20_000 });
  achRow = page.locator('tbody tr', { hasText: `${achTitle} Editado` }).first();
  await expect(achRow).toBeVisible({ timeout: 20_000 });
  await achRow.getByTitle('Excluir').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(page.getByText('Conquista excluída.')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('tbody tr', { hasText: achTitle })).toHaveCount(0, { timeout: 15_000 });
});

test('Personal trainer: guardas de papel, CRUD do próprio treino, atribuição real ao aluno vinculado e limpeza pela proprietária', async ({ page }) => {
  const base = `Treino Coach CRUD ${Date.now()}`;
  await login(page, creds.E2E_COACH_EMAIL);

  // Guardas de papel no painel
  await expect(page.locator('aside')).not.toContainText('Meu Treino');
  await expect(page.locator('aside .nav-item', { hasText: 'Treinadores' })).toHaveCount(0);
  await page.goto('/treinadores');
  await expect(page.getByText('Somente a proprietária pode gerenciar treinadores, permissões e vínculos de alunos.')).toBeVisible();
  await page.goto('/exercicios');
  await expect(page.getByText(/Você não tem permissão para gerenciar o catálogo/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo exercício' })).toHaveCount(0);

  // Criar treino
  await page.goto('/treinos');
  await page.getByRole('button', { name: 'Novo treino' }).click();
  await expect(page).toHaveURL(/\/treinos\/[0-9a-f-]{36}$/);
  const builderUrl = page.url();
  await field(page.locator('.builder-sticky'), 'Nome do treino').locator('input').fill(base);
  await page.getByRole('button', { name: 'Adicionar primeiro dia' }).click();
  await page.getByLabel('Data do treino').fill(new Date().toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Adicionar exercício' }).click();
  const firstSelect = page.getByLabel('Exercício', { exact: true }).first();
  const firstOptions = await optionsOf(firstSelect);
  await firstSelect.selectOption(firstOptions[0].value);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByText('Rascunho salvo com sucesso.')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Publicar nova versão' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar agora' }).click();
  await expect(page.getByText(/Nova versão publicada/)).toBeVisible({ timeout: 20_000 });

  // Atribuir ao aluno vinculado Aluno Fresh 5 pelo modal
  await page.goto('/treinos');
  const search = page.getByPlaceholder('Buscar por nome ou objetivo…');
  await search.fill(base);
  let row = page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.getByTitle('Atribuir a alunos').click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/Prévia do treino/)).toBeVisible({ timeout: 20_000 });
  const studentItem = dialog.locator('.check-item', { hasText: 'fresh.186381.5@vetor.test' });
  await expect(studentItem).toBeVisible({ timeout: 20_000 });
  await studentItem.locator('input[type="checkbox"]').check();
  await dialog.getByRole('button', { name: 'Atribuir a 1 aluno' }).click();
  await expect(page.getByText(/Treino atribuído a 1 aluno/)).toBeVisible({ timeout: 20_000 });

  const fresh5 = await serviceRest('profiles?select=id&email=eq.fresh.186381.5@vetor.test');
  const fresh5Id = fresh5[0].id as string;
  let active = await serviceRest(`training_assignments?select=id,status,program:workout_programs(name)&student_id=eq.${fresh5Id}&status=eq.active`);
  expect(active[0]?.program?.name).toBe(base);

  // Editar: adicionar segundo exercício e publicar versão 2
  await page.goto(builderUrl);
  await expect(page.getByRole('heading', { name: 'Construtor de treinos' })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: 'Adicionar exercício' }).first().click();
  const exerciseSelects = page.getByLabel('Exercício', { exact: true });
  await expect(exerciseSelects).toHaveCount(2);
  const secondOptions = await optionsOf(exerciseSelects.nth(1));
  await exerciseSelects.nth(1).selectOption(secondOptions[0].value);
  await page.getByRole('button', { name: 'Publicar nova versão' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publicar agora' }).click();
  await expect(page.getByText(/Nova versão publicada/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/versão 2 \(publicada\)/)).toBeVisible({ timeout: 20_000 });

  // Duplicar e arquivar cópia
  await page.goto('/treinos');
  await search.fill(base);
  await page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first().getByTitle('Duplicar').click();
  dialog = page.getByRole('dialog');
  await dialog.locator('input').fill(`${base} cópia`);
  await dialog.getByRole('button', { name: 'Criar cópia' }).click();
  await expect(page.getByText('Treino duplicado como novo rascunho.')).toBeVisible({ timeout: 20_000 });

  await page.goto('/treinos');
  await search.fill(`${base} cópia`);
  const copyRow = page.locator('tbody tr', { hasText: `${base} cópia` }).first();
  await expect(copyRow).toBeVisible({ timeout: 20_000 });
  await copyRow.getByTitle('Arquivar').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Arquivar', exact: true }).click();
  await expect(page.getByText('Treino arquivado. Atribuições e histórico foram preservados.')).toBeVisible({ timeout: 20_000 });

  // Treinador não pode excluir definitivamente
  await page.getByRole('tab', { name: /Arquivados/ }).click();
  await search.fill(`${base} cópia`);
  const archivedCopy = page.locator('tbody tr', { hasText: `${base} cópia` }).first();
  await expect(archivedCopy).toBeVisible({ timeout: 20_000 });
  await expect(archivedCopy.getByTitle('Excluir definitivamente')).toHaveCount(0);

  // Proprietária restaura o treino do aluno e exclui os treinos de teste
  await signOut(page);
  await login(page, creds.E2E_OWNER_EMAIL);
  await page.goto('/alunos');
  await page.getByPlaceholder('Buscar por nome, e-mail, telefone ou cidade…').fill('fresh.186381.5@vetor.test');
  const studentRow = page.locator('tbody tr', { hasText: 'fresh.186381.5@vetor.test' }).first();
  await expect(studentRow).toBeVisible({ timeout: 20_000 });
  await studentRow.getByRole('link', { name: 'Abrir' }).click();
  await expect(page).toHaveURL(/\/alunos\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Atribuir treino' }).first().click();
  dialog = page.getByRole('dialog');
  const programSelect = field(dialog, 'Treino publicado').locator('select');
  const programOptions = await optionsOf(programSelect);
  const freshProgram = programOptions.find((o) => o.text.includes('Treino Fresh — 5 alunos'));
  expect(freshProgram).toBeTruthy();
  await programSelect.selectOption(freshProgram!.value);
  await expect(dialog.getByText(/Prévia do treino/)).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole('button', { name: 'Atribuir agora' }).click();
  await expect(page.getByText('Treino atribuído ao aluno. O planejamento anterior ativo foi substituído, mas o histórico foi preservado.')).toBeVisible({ timeout: 20_000 });
  const restored = await serviceRest(`training_assignments?select=id,status,program:workout_programs(name)&student_id=eq.${fresh5Id}&status=eq.active`);
  expect(restored[0]?.program?.name).toContain('Treino Fresh — 5 alunos');

  await page.goto('/treinos');
  const listSearch = page.getByPlaceholder('Buscar por nome ou objetivo…');
  await listSearch.fill(`${base} cópia`);
  const deleteCopy = page.locator('tbody tr', { hasText: `${base} cópia` }).first();
  await expect(deleteCopy).toBeVisible({ timeout: 20_000 });
  await deleteCopy.getByTitle('Excluir definitivamente').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Treino excluído definitivamente.')).toBeVisible({ timeout: 20_000 });

  await listSearch.fill(base);
  const deleteOriginal = page.locator('tbody tr', { hasText: base }).filter({ hasNotText: 'cópia' }).first();
  await expect(deleteOriginal).toBeVisible({ timeout: 20_000 });
  await deleteOriginal.getByTitle('Excluir definitivamente').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByText('Treino excluído definitivamente.')).toBeVisible({ timeout: 20_000 });
  await listSearch.fill(base);
  await expect(page.locator('tbody tr', { hasText: base })).toHaveCount(0, { timeout: 15_000 });
});
