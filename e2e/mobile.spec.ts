import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnv(file: string): Record<string, string> {
  const raw = readFileSync(path.resolve(process.cwd(), file), 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
}
const local = loadEnv('.env.local'); const creds = loadEnv('.env.e2e.local');
const BASE = 'http://localhost:8085';
const shotDir = path.resolve(process.cwd(), 'screenshots', 'mobile-themes'); mkdirSync(shotDir, { recursive: true });
const themes = [
  { id: 'vetor', name: 'LIMOVE Original' }, { id: 'ocean', name: 'Ocean Blue' }, { id: 'royal', name: 'Royal Purple' },
  { id: 'sunset', name: 'Sunset Orange' }, { id: 'ruby', name: 'Ruby Red' },
];

async function mobileLogin(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/login`);
  await page.getByPlaceholder('voce@exemplo.com').waitFor({ state: 'visible', timeout: 30_000 });
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Sua senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Início', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
}

test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 390, height: 844 } });

test('mobile web: login do aluno, Meu Treino e execução ao vivo com persistência', async ({ page }) => {
  await mobileLogin(page, creds.E2E_STUDENT_EMAIL, creds.E2E_PASSWORD);
  await expect(page.getByText(/Bom dia|Boa tarde|Boa noite/).first()).toBeVisible();
  await page.getByText('Meu Treino', { exact: true }).last().click();
  await expect(page.getByText(/ABC Hipertrofia|Meu Treino/).first()).toBeVisible({ timeout: 20_000 });
  // Se o dia programado já foi concluído em execuções anteriores, o app oferece "Treinar novamente".
  await page.getByRole('button', { name: /Iniciar treino|Treinar novamente/ }).first().click();
  await expect(page.getByText(/Treino em andamento|Treino pausado/).first()).toBeVisible({ timeout: 30_000 });
  // A sessão deve ser retomável após recarregar a página (persistência local)
  await page.reload();
  await expect(page.getByText(/Treino em andamento|Treino pausado/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Concluir série 1/ })).toBeVisible();
  await page.getByRole('button', { name: /Concluir série 1/ }).click();
  await expect(page.getByRole('button', { name: /Concluir série 2/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Descanso entre séries')).toBeVisible();
  await page.screenshot({ path: path.join(shotDir, 'sessao-ao-vivo.png') });
  await page.getByRole('button', { name: 'Finalizar treino' }).click();
  await expect(page.getByText('Finalizar sessão', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Concluir e salvar treino' }).click();
  await expect(page.getByText('Treino concluído!')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: path.join(shotDir, 'treino-concluido.png') });
  await page.getByRole('button', { name: 'Voltar ao Meu Treino' }).click();
  await expect(page.getByText('Histórico de treinos')).toBeVisible({ timeout: 30_000 });
});

test('mobile web: seletor de aparência com prévia e capturas dos cinco temas', async ({ page }) => {
  await page.goto(`${BASE}/aparencia`);
  await page.getByText('Aparência', { exact: true }).first().waitFor({ state: 'visible', timeout: 30_000 });
  for (const theme of themes) {
    for (const mode of ['Claro', 'Escuro'] as const) {
      await page.getByRole('radio', { name: new RegExp(theme.name, 'i') }).click();
      await page.getByText(mode, { exact: true }).click();
      await page.getByRole('button', { name: 'Aplicar tema', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Tema aplicado', exact: true })).toBeVisible({ timeout: 15_000 });
      await page.goto(`${BASE}/login`);
      await page.getByPlaceholder('voce@exemplo.com').waitFor({ state: 'visible', timeout: 20_000 });
      await page.screenshot({ path: path.join(shotDir, `${theme.id}-${mode === 'Claro' ? 'light' : 'dark'}.png`) });
      await page.goto(`${BASE}/aparencia`);
      await page.getByText('Aparência', { exact: true }).first().waitFor({ state: 'visible', timeout: 20_000 });
    }
  }
  await page.getByRole('button', { name: 'Restaurar padrão', exact: true }).click();
  await expect(page.getByText(/Aparência padrão restaurada/)).toBeVisible({ timeout: 15_000 });
});

test('mobile web: resgate de código seguro e liberação do treino', async ({ page }) => {
  const service = loadEnv('.env.local').SUPABASE_SERVICE_ROLE_KEY;
  const owner = createClient(local.SUPABASE_URL, local.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const login = await owner.auth.signInWithPassword({ email: creds.E2E_OWNER_EMAIL, password: creds.E2E_PASSWORD });
  expect(login.error).toBeNull();
  const programs = await fetch(`${local.SUPABASE_URL}/rest/v1/workout_programs?select=id,current_version_id&status=eq.published&limit=1`, { headers: { apikey: service, Authorization: `Bearer ${service}` } }).then((r) => r.json());
  const program = programs[0];
  const created = await fetch(`${local.SUPABASE_URL}/rest/v1/training_assignments`, { method: 'POST', headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify({ program_id: program.id, program_version_id: program.current_version_id, created_by: login.data.user!.id, status: 'pending', update_policy: 'confirm', start_date: new Date().toISOString().slice(0, 10), notes: 'Código para teste mobile E2E' }) }).then((r) => r.json());
  const assignment = Array.isArray(created) ? created[0] : created;
  const gen = await owner.rpc('create_training_code', { p_assignment_id: assignment.id, p_expires_at: null, p_note: 'E2E mobile' });
  if (gen.error) throw new Error(gen.error.message);
  const codeRow = Array.isArray(gen.data) ? gen.data[0] : gen.data;
  await mobileLogin(page, creds.E2E_STUDENT2_EMAIL, creds.E2E_PASSWORD);
  await page.goto(`${BASE}/resgatar`);
  await page.getByPlaceholder('Nome e sobrenome').fill('Aluno E2E Resgate');
  await page.getByPlaceholder('(11) 99999-9999').fill('(11) 97777-6666');
  await page.getByPlaceholder('XXXX-XXXX-XXXX').fill(codeRow.code);
  await page.getByRole('button', { name: 'Resgatar e baixar treino' }).click();
  await expect(page.getByText('Meu Treino', { exact: true }).last()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Iniciar treino').first()).toBeVisible({ timeout: 30_000 });
  // Reutilização do mesmo código deve ser rejeitada
  await page.goto(`${BASE}/resgatar`);
  await page.getByPlaceholder('Nome e sobrenome').fill('Aluno E2E Resgate');
  await page.getByPlaceholder('(11) 99999-9999').fill('(11) 97777-6666');
  await page.getByPlaceholder('XXXX-XXXX-XXXX').fill(codeRow.code);
  await page.getByRole('button', { name: 'Resgatar e baixar treino' }).click();
  await expect(page.getByText(/Código inválido ou indisponível/)).toBeVisible({ timeout: 20_000 });
});
