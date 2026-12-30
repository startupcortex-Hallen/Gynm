import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.ADMIN_URL ?? 'http://localhost:3001';
const STATE = 'C:/Users/Linhu/AppData/Local/Temp/opencode/real-state.json';
const phase = process.argv[2] ?? 'setup';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_PASSWORD;
const coachEmail = process.env.E2E_COACH_EMAIL.trim().toLowerCase();
const coachPassword = process.env.E2E_PASSWORD;
const studentEmail = (await readFile('C:/Users/Linhu/AppData/Local/Temp/opencode/real-email.txt', 'utf8')).trim();
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = (s) => new RegExp('^' + escapeRe(s) + '(?: \\*)?$');
function field(scope, label) { return scope.locator('.field-label').filter({ hasText: exact(label) }).first().locator('xpath=..').locator('input, select, textarea').first(); }
let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }
const shot = async (page, name) => { await mkdir('docs/evidence', { recursive: true }); await page.screenshot({ path: `docs/evidence/${name}` }); };

const EX = {
  supinoReto: '0b1e3a20-843d-45f8-a4d0-2aca9b6f023b', tricepsPulley: 'fddba2f0-f70b-4267-af4a-edc6e5923bc3',
  puxada: '1bb65d31-5e3c-4a41-ab5b-cbd80d178697', roscaDireta: '6f11eea2-d0cf-4f38-a387-29a88f5daec0',
  agachamentoLivre: '7df34c25-8b33-46d2-a6ef-8d4adfa48bf5', legPress: 'd43dc2a7-b383-438c-aa6c-e8f8df6c44b9',
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1050 }, locale: 'pt-BR' });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));

async function login(email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
}
async function logout() {
  await page.getByRole('button', { name: /^Sair$/ }).first().click();
  await page.waitForURL(/\/login/, { timeout: 30000 });
}

try {
  if (phase === 'setup') {
    // ------------------------------------------------------------ Owner: verifica CREF do personal e vincula o aluno
    const { data: { users } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const student = users.find((u) => u.email === studentEmail);
    check('Aluno novo existe no Auth', Boolean(student), studentEmail);
    await login(ownerEmail, ownerPassword);
    await page.goto(`${BASE}/treinadores`, { waitUntil: 'domcontentloaded' });
    const coachRow = page.locator('table tbody tr').filter({ hasText: coachEmail }).first();
    await coachRow.waitFor();
    await coachRow.locator('button[title="Editar dados e CREF"]').click();
    const editModal = page.locator('.modal').filter({ hasText: 'Editar dados e registro do treinador' });
    await field(editModal, 'Número do CREF').fill('123456-G/SP');
    await field(editModal, 'UF do registro').fill('SP');
    await editModal.getByRole('button', { name: 'Salvar alterações' }).click();
    await page.getByText('Dados e registro profissional do treinador atualizados').first().waitFor();
    check('Admin: CREF do personal cadastrado (123456-G/SP + UF SP)', true);
    await page.waitForTimeout(1000);
    const coachRow2 = page.locator('table tbody tr').filter({ hasText: coachEmail }).first();
    await coachRow2.getByRole('button', { name: 'Verificar CREF' }).waitFor({ timeout: 15000 });
    await coachRow2.getByRole('button', { name: 'Verificar CREF' }).click();
    await page.getByText('CREF verificado. O profissional pode prescrever').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1000);
    const coachRow3 = page.locator('table tbody tr').filter({ hasText: coachEmail }).first();
    check('Admin: CREF do personal verificado', /Verificado/.test(await coachRow3.innerText()), (await coachRow3.innerText()).replace(/\n/g, ' | ').slice(0, 120));
    await shot(page, 'real-01-admin-cref-verificado.png');
    // vincular aluno ao personal
    await coachRow.getByRole('button', { name: 'Alunos' }).click();
    const linkModal = page.locator('.modal').filter({ hasText: 'Alunos de' });
    await linkModal.locator('label.check-item').filter({ hasText: studentEmail }).locator('input[type="checkbox"]').check();
    await linkModal.getByRole('button', { name: 'Salvar vínculos' }).click();
    await page.getByText('Vínculos de alunos atualizados').first().waitFor();
    check('Admin: aluno novo vinculado ao personal', true, studentEmail);
    await logout();

    // ------------------------------------------------------------ Personal: cria treino, publica e atribui ao aluno
    await login(coachEmail, coachPassword);
    await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Novo treino' }).click();
    await page.waitForURL(/\/treinos\/[0-9a-f-]{36}/, { timeout: 40000 });
    const programId = page.url().split('/').pop();
    const programName = `Treino Vida Real ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    await page.getByText('Dados do programa').waitFor();
    const side = page.locator('.builder-sticky');
    await field(side, 'Nome do treino').fill(programName);
    await field(side, 'Objetivo').fill('Hipertrofia — teste real de ponta a ponta');
    await field(side, 'Nível').selectOption('intermediate');
    await field(side, 'Frequência semanal').fill('3');
    await field(side, 'Duração estimada (min)').fill('50');
    await field(side, 'Descrição').fill('Planejamento criado pelo personal para o aluno novo (v1).');
    await field(side, 'Resumo da alteração (versão)').fill('Versão inicial criada pelo personal');
    await page.getByRole('button', { name: 'Adicionar primeiro dia' }).click();
    await page.waitForTimeout(200);
    for (let i = 1; i < 3; i += 1) { await page.getByRole('button', { name: 'Adicionar dia de treino' }).click(); await page.waitForTimeout(200); }
    const days = [
      { label: 'A', title: 'Peito e Tríceps', weekday: '2', date: '2026-12-30', focus: 'Peitoral e tríceps', dur: '50', ex: [EX.supinoReto, EX.tricepsPulley] },
      { label: 'B', title: 'Costas e Bíceps', weekday: '5', date: '2027-01-02', focus: 'Dorsais e bíceps', dur: '50', ex: [EX.puxada, EX.roscaDireta] },
      { label: 'C', title: 'Pernas', weekday: '1', date: '2027-01-05', focus: 'Membros inferiores', dur: '55', ex: [EX.agachamentoLivre, EX.legPress] },
    ];
    for (let i = 0; i < days.length; i += 1) {
      const d = days[i]; const card = page.locator('article.day-card').nth(i);
      await field(card, 'Rótulo').fill(d.label);
      await field(card, 'Título do treino').fill(d.title);
      await field(card, 'Dia da semana').selectOption(d.weekday);
      await card.locator('input[type="date"]').fill(d.date);
      await field(card, 'Foco / grupos musculares').fill(d.focus);
      await field(card, 'Duração estimada (min)').fill(d.dur);
      for (let k = 0; k < d.ex.length; k += 1) {
        await card.getByRole('button', { name: 'Adicionar exercício' }).click();
        await card.locator('.exercise-row').nth(k).locator('select[aria-label="Exercício"]').selectOption(d.ex[k]);
      }
    }
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await page.getByText('Rascunho salvo com sucesso').first().waitFor({ timeout: 40000 });
    await page.getByRole('button', { name: 'Publicar nova versão' }).click();
    await page.locator('.modal').filter({ hasText: 'será publicado como versão' }).getByRole('button', { name: 'Publicar agora' }).click();
    await page.getByText('Nova versão publicada').first().waitFor({ timeout: 40000 });
    check('Personal: criou e publicou o treino (v1) com 3 dias em datas diferentes', true, programName);
    await shot(page, 'real-02-personal-treino-publicado.png');
    // atribuir ao aluno novo
    await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
    const row = page.locator('table tbody tr').filter({ hasText: programName }).first();
    await row.waitFor();
    await row.locator('button[title="Atribuir a alunos"]').click();
    const assignModal = page.locator('.modal').filter({ hasText: 'Atribuir treino a alunos' });
    await assignModal.getByText('Prévia do treino').first().waitFor();
    await assignModal.locator('label.check-item').filter({ hasText: studentEmail }).locator('input[type="checkbox"]').check();
    await assignModal.getByRole('button', { name: 'Atribuir a 1 aluno' }).click();
    await page.getByText('Treino atribuído a 1 aluno').first().waitFor({ timeout: 40000 });
    check('Personal: atribuiu o treino ao aluno novo', true, studentEmail);
    // conferência no banco
    const { data: asg } = await svc.from('training_assignments').select('id, status, program_version_id, update_policy').eq('student_id', student.id).eq('program_id', programId).maybeSingle();
    check('Banco: atribuição ativa (política imediata) para o aluno', asg?.status === 'active' && asg?.update_policy === 'immediate', JSON.stringify(asg));
    await writeFile(STATE, JSON.stringify({ programId, programName, studentEmail, studentId: student.id }, null, 2), 'utf8');
  } else {
    // ------------------------------------------------------------ Personal: edita datas e publica v2
    const state = JSON.parse(await readFile(STATE, 'utf8'));
    await login(coachEmail, coachPassword);
    await page.goto(`${BASE}/treinos/${state.programId}`, { waitUntil: 'domcontentloaded' });
    await page.getByText('Dados do programa').waitFor({ timeout: 40000 });
    const day2 = page.locator('article.day-card').nth(1);
    await day2.locator('input[type="date"]').fill('2027-01-04');
    await field(day2, 'Título do treino').fill('Costas e Bíceps (ajustado)');
    const day3 = page.locator('article.day-card').nth(2);
    await day3.locator('input[type="date"]').fill('2027-01-07');
    await field(day3, 'Título do treino').fill('Pernas (revisado)');
    const side = page.locator('.builder-sticky');
    await field(side, 'Resumo da alteração (versão)').fill('v2 — datas de sábado/terça remarcadas e títulos ajustados');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await page.getByText('Rascunho salvo com sucesso').first().waitFor({ timeout: 40000 });
    await page.getByRole('button', { name: 'Publicar nova versão' }).click();
    await page.locator('.modal').filter({ hasText: 'será publicado como versão' }).getByRole('button', { name: 'Publicar agora' }).click();
    await page.getByText('Nova versão publicada').first().waitFor({ timeout: 40000 });
    await page.waitForTimeout(800);
    check('Personal: editou o treino e publicou a versão 2 (datas remarcadas)', true);
    await shot(page, 'real-03-personal-treino-v2.png');
    const { data: prog } = await svc.from('workout_programs').select('current_version_id, versions:workout_program_versions!workout_program_versions_program_id_fkey(version_no, status)').eq('id', state.programId).single();
    const latest = [...(prog?.versions ?? [])].sort((a, b) => b.version_no - a.version_no)[0];
    const { data: asg } = await svc.from('training_assignments').select('program_version_id, status').eq('student_id', state.studentId).eq('program_id', state.programId).maybeSingle();
    check('Banco: nova versão publicada e atribuição já aponta para ela (imediata)', latest?.status === 'published' && latest?.version_no >= 2 && asg?.program_version_id === prog?.current_version_id, `v${latest?.version_no}=${latest?.status} · asg==current: ${asg?.program_version_id === prog?.current_version_id}`);
    const { data: micro } = await svc.from('training_microcycles').select('id').eq('version_id', prog.current_version_id);
    const { data: daysDb } = await svc.from('workout_program_days').select('label, title, scheduled_date, weekday').in('microcycle_id', (micro ?? []).map((m) => m.id)).order('position');
    check('Banco: datas atualizadas (30/12, 04/01, 07/01), títulos revisados e dia da semana sincronizado com a data', JSON.stringify((daysDb ?? []).map((d) => d.scheduled_date).sort()) === JSON.stringify(['2026-12-30', '2027-01-04', '2027-01-07']) && (daysDb ?? []).some((d) => d.title === 'Costas e Bíceps (ajustado)') && (daysDb ?? []).some((d) => d.title === 'Pernas (revisado)') && (daysDb ?? []).every((d) => { const [y, m, dd] = d.scheduled_date.split('-').map(Number); return Number(d.weekday) === (new Date(y, m - 1, dd).getDay() + 6) % 7; }), JSON.stringify(daysDb));
    const { data: notif } = await svc.from('notifications').select('id, title').eq('user_id', state.studentId).eq('type', 'program_update').order('created_at', { ascending: false }).limit(1);
    check('Notificação "Seu treino foi atualizado" criada para o aluno', (notif ?? []).length === 1, notif?.[0]?.title);
  }
  if (consoleErrors.length) check('Sem erros de JavaScript no painel', false, consoleErrors.slice(0, 2).join(' | ')); else check('Sem erros de JavaScript no painel', true);
} catch (e) {
  console.error('ERRO:', e instanceof Error ? e.message.split('\n').slice(0, 4).join(' | ') : String(e));
  await page.screenshot({ path: 'C:/Users/Linhu/AppData/Local/Temp/opencode/real-erro.png' }).catch(() => undefined);
  check(`Fase ${phase} concluída`, false);
} finally { await browser.close(); }
console.log(failures === 0 ? `\nFase ${phase}: todas as verificações passaram.` : `\nFase ${phase}: ${failures} falha(s).`);
process.exit(failures ? 1 : 0);
