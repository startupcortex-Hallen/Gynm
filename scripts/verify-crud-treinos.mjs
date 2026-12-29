import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.ADMIN_URL ?? 'http://localhost:3001';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_PASSWORD;
if (!url || !publishable || !service || !ownerEmail || !ownerPassword) { console.error('Ambiente/credenciais ausentes.'); process.exit(1); }

const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const short = new Date(stamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
const studentEmail = `aluno.crud.${stamp}@vetor.test`;
const studentName = `Aluno CRUD ${short}`;
const studentPassword = `Crud${String(stamp).slice(-7)}#Lv`;
const programName = `CRUD 100% · 29/12 a 05/01 · ${short}`;
const copyName = `${programName} (cópia)`;

const results = [];
function pass(label, detail = '') { results.push({ label, ok: true }); console.log(`PASS  ${label}${detail ? ` — ${detail}` : ''}`); }
function fail(label, detail = '') { results.push({ label, ok: false }); console.log(`FAIL  ${label}${detail ? ` — ${detail}` : ''}`); }

// Exercícios reais do catálogo (ids consultados do Supabase)
const EX = {
  supinoReto: '0b1e3a20-843d-45f8-a4d0-2aca9b6f023b', supinoInclinado: 'c3abb9fa-e36f-415d-afbd-2f51193d7adf', tricepsPulley: 'fddba2f0-f70b-4267-af4a-edc6e5923bc3', tricepsTesta: 'c4967699-d45c-4d8b-a365-f290109ec8c5', crucifixo: '7f968be6-667e-4845-a8e3-ac0c1089c7f6',
  puxada: '1bb65d31-5e3c-4a41-ab5b-cbd80d178697', remadaBaixa: '298d5be7-8011-481a-a87b-23dc48b3cca5', remadaCurvada: '48f3e21d-67a7-4c00-a780-2889f19a68a0', roscaDireta: '6f11eea2-d0cf-4f38-a387-29a88f5daec0',
  agachamentoLivre: '7df34c25-8b33-46d2-a6ef-8d4adfa48bf5', legPress: 'd43dc2a7-b383-438c-aa6c-e8f8df6c44b9', cadeiraExtensora: '58f3c593-cfa4-4db1-aeff-966777b23d32', mesaFlexora: 'bb90a91f-c73a-438a-a56f-b2fa5c482cc1',
  elevacaoLateral: '0d548a07-b189-4a0c-ac0a-967c5d6f577d', elevacaoFrontal: '925c0ac2-81a6-4850-a73e-be4bec23cc4f', pranchaAlta: 'd9f99bca-5ae7-41a2-a01d-aa2171170c49', abdominalBicicleta: '08dccf7f-d1a2-49b4-a42e-324568e855f2',
  terra: '9caad205-eaa6-4ec6-a354-fbc1a23bb39e', stiff: 'e62fa33a-01a6-433d-a8a1-ad86a72fe178', cadeiraAbdutora: '390ec08c-b468-4ae9-a4fe-46e0a2458097',
};
const WEEK_1 = [
  { date: '2026-12-29', weekday: '1', label: 'A', title: 'Peito e Tríceps', focus: 'Peitoral, tríceps e ombros', duration: '55', ex: [EX.supinoReto, EX.supinoInclinado, EX.tricepsPulley], sets: [4, 3, 3] },
  { date: '2026-12-30', weekday: '2', label: 'B', title: 'Costas e Bíceps', focus: 'Dorsais, trapézio e bíceps', duration: '55', ex: [EX.puxada, EX.remadaBaixa, EX.roscaDireta], sets: [4, 3, 3] },
  { date: '2026-12-31', weekday: '3', label: 'C', title: 'Pernas Completo', focus: 'Quadríceps, glúteos e panturrilhas', duration: '60', ex: [EX.agachamentoLivre, EX.legPress, EX.cadeiraExtensora], sets: [4, 4, 3] },
  { date: '2027-01-01', weekday: '4', label: 'D', title: 'Ombros e Core', focus: 'Ombros, abdômen e estabilidade', duration: '45', ex: [EX.elevacaoLateral, EX.elevacaoFrontal, EX.pranchaAlta], sets: [4, 3, 3] },
];
const WEEK_2 = [
  { date: '2027-01-02', weekday: '5', label: 'E', title: 'Glúteos e Posterior', focus: 'Posterior de coxa, glúteos e lombar', duration: '55', ex: [EX.terra, EX.stiff, EX.mesaFlexora], sets: [4, 3, 3] },
  { date: '2027-01-03', weekday: '6', label: 'F', title: 'Condicionamento e Core', focus: 'Cardio Z2 + core', duration: '40', ex: [EX.abdominalBicicleta, EX.pranchaAlta], sets: [3, 3], cardio: true },
  { date: '2027-01-04', weekday: '0', label: 'G', title: 'Full Body A', focus: 'Corpo inteiro — força', duration: '55', ex: [EX.supinoReto, EX.puxada, EX.agachamentoLivre], sets: [4, 4, 4] },
  { date: '2027-01-05', weekday: '1', label: 'H', title: 'Full Body B', focus: 'Corpo inteiro — volume e abdutores', duration: '50', ex: [EX.supinoInclinado, EX.remadaCurvada, EX.cadeiraAbdutora, EX.abdominalBicicleta], sets: [3, 3, 3, 3] },
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = (s) => new RegExp('^' + escapeRe(s) + '(?: \\*)?$');
function field(scope, label) {
  return scope.locator('.field-label').filter({ hasText: exact(label) }).first().locator('xpath=..').locator('input, select, textarea').first();
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 }, locale: 'pt-BR' });
page.setDefaultTimeout(25000);
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));

async function shot(name) { await mkdir('docs/evidence', { recursive: true }); await page.screenshot({ path: `docs/evidence/${name}`, fullPage: false }); }

try {
  // ---------------------------------------------------------------- LOGIN
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', ownerEmail.trim().toLowerCase());
  await page.fill('#login-password', ownerPassword);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
  pass('Login da proprietária no painel');

  // ---------------------------------------------------------------- ALUNO: CREATE / READ / UPDATE
  await page.goto(`${BASE}/alunos`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Novo aluno' }).click();
  const createModal = page.locator('.modal').filter({ hasText: 'Novo aluno' });
  await createModal.locator('input[placeholder="Nome do aluno"]').fill(studentName);
  await createModal.locator('input[placeholder="aluno@exemplo.com"]').fill(studentEmail);
  await field(createModal, 'Senha temporária').fill(studentPassword);
  await createModal.getByRole('button', { name: 'Cadastrar aluno' }).click();
  await page.getByText('Aluno cadastrado').first().waitFor({ timeout: 40000 });
  const shownPassword = (await page.locator('.modal .code-display').innerText()).trim();
  pass('Admin: criação de conta de aluno recém-criada', studentEmail);
  if (shownPassword !== studentPassword) fail('Senha exibida difere da informada', shownPassword);
  await page.locator('.modal').getByRole('button', { name: 'Concluir' }).click();

  const { data: { users } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const student = users.find((u) => u.email === studentEmail);
  if (!student) throw new Error('Aluno recém-criado não encontrado no Auth.');
  const studentId = student.id;
  pass('Aluno localizado no Auth após criação', studentId);

  // READ + UPDATE do aluno
  const search = page.locator('input[placeholder="Buscar por nome, e-mail, telefone ou cidade…"]');
  await search.fill(studentEmail);
  const studentRow = page.locator('table tbody tr').filter({ hasText: studentEmail }).first();
  await studentRow.waitFor();
  await studentRow.locator('button[title="Editar dados"]').click();
  const editModal = page.locator('.modal').filter({ hasText: 'Editar dados do aluno' });
  await field(editModal, 'Cidade').fill('São Paulo - SP');
  await editModal.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByText('Dados do aluno atualizados').first().waitFor();
  const { data: updatedProfile } = await svc.from('profiles').select('city, full_name, status').eq('id', studentId).single();
  if (updatedProfile?.city === 'São Paulo - SP' && updatedProfile?.status === 'active') pass('Aluno: edição de dados (U) e leitura (R) confirmadas'); else fail('Aluno: edição de dados', JSON.stringify(updatedProfile));

  // ---------------------------------------------------------------- TREINO: CREATE
  await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Novo treino' }).click();
  await page.waitForURL(/\/treinos\/[0-9a-f-]{36}/, { timeout: 60000 });
  const programId = page.url().split('/').pop();
  await page.getByRole('heading', { name: 'Construtor de treinos' }).waitFor({ timeout: 40000 });
  await page.getByText('Dados do programa').waitFor();

  const side = page.locator('.builder-sticky');
  await page.getByText('Dados do programa').waitFor();
  await field(side, 'Nome do treino').fill(programName);
  await field(side, 'Objetivo').fill('Hipertrofia e condicionamento — teste CRUD 100%');
  await field(side, 'Nível').selectOption('intermediate');
  await field(side, 'Frequência semanal').fill('4');
  await field(side, 'Duração (semanas)').fill('2');
  await field(side, 'Duração estimada (min)').fill('50');
  await field(side, 'Descrição').fill('Programa de verificação CRUD com 8 treinos diferentes de 29/12/2026 até 05/01/2027 (2 semanas).');
  await field(side, 'Resumo da alteração (versão)').fill('Criação inicial — 8 treinos distintos');
  await page.waitForTimeout(300);

  const weekCard = page.locator('.card').filter({ has: page.locator('.week-config') }).first();
  const fillWeekConfig = async (weekLabel, mesoName, mesoFocus) => {
    await field(weekCard, 'Rótulo da semana').fill(weekLabel);
    await field(weekCard, 'Nome do mesociclo').fill(mesoName);
    await field(weekCard, 'Foco do mesociclo').fill(mesoFocus);
  };
  const fillDays = async (days) => {
    const firstBtn = page.getByRole('button', { name: 'Adicionar primeiro dia' });
    const addBtn = page.getByRole('button', { name: 'Adicionar dia de treino' });
    for (let i = 0; i < days.length; i += 1) {
      if (i === 0 && await firstBtn.count()) await firstBtn.click(); else await addBtn.click();
      await page.waitForTimeout(200);
    }
    for (let i = 0; i < days.length; i += 1) {
      const d = days[i];
      const card = page.locator('article.day-card').nth(i);
      await field(card, 'Rótulo').fill(d.label);
      await field(card, 'Título do treino').fill(d.title);
      await field(card, 'Dia da semana').selectOption(d.weekday);
      await card.locator('input[type="date"]').fill(d.date);
      await field(card, 'Foco / grupos musculares').fill(d.focus);
      await field(card, 'Duração estimada (min)').fill(d.duration);
      for (let k = 0; k < d.ex.length; k += 1) {
        await card.getByRole('button', { name: 'Adicionar exercício' }).click();
        const row = card.locator('.exercise-row').nth(k);
        await row.locator('select[aria-label="Exercício"]').selectOption(d.ex[k]);
        if (d.sets?.[k]) await field(row, 'Séries').fill(String(d.sets[k]));
      }
      if (d.cardio) {
        await card.getByRole('button', { name: 'Adicionar cardio' }).click();
        await field(card, 'Título').fill('Cardio leve Z2');
        await field(card, 'Duração (min)').fill('20');
      }
    }
  };

  await fillWeekConfig('Semana 1 — 29/12 a 01/01', 'Bloco 1 — Adaptação', 'Técnica e volume moderado');
  await fillDays(WEEK_1);
  pass('Semana 1 preenchida (29/12, 30/12, 31/12 e 01/01) com treinos diferentes');

  await page.getByRole('tab', { name: 'Semana 2' }).click();
  await page.waitForTimeout(400);
  await fillWeekConfig('Semana 2 — 02/01 a 05/01', 'Bloco 2 — Intensificação', 'Mais volume e full body');
  await fillDays(WEEK_2);
  pass('Semana 2 preenchida (02/01, 03/01, 04/01 e 05/01) com treinos diferentes');
  await page.waitForTimeout(300);
  await shot('crud-01-construtor-treino.png');

  // SAVE DRAFT
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await page.getByText('Rascunho salvo com sucesso').first().waitFor({ timeout: 40000 });
  await page.getByText('Tudo salvo').first().waitFor({ timeout: 20000 });
  pass('Treino: salvar rascunho (C)');

  // PUBLISH v1
  await page.getByRole('button', { name: 'Publicar nova versão' }).click();
  const publishDlg = page.locator('.modal').filter({ hasText: 'será publicado como versão' });
  await publishDlg.getByRole('button', { name: 'Publicar agora' }).click();
  await page.getByText('Nova versão publicada').first().waitFor({ timeout: 40000 });
  await page.waitForTimeout(800);
  pass('Treino: publicar versão 1');

  // DB CHECK program structure
  const { data: prog } = await svc.from('workout_programs').select('id, name, status, current_version_id, current_version:workout_program_versions!workout_programs_current_version_fk(version_no, status, duration_weeks, frequency_per_week)').eq('id', programId).single();
  const vId = prog?.current_version_id;
  if (prog?.status === 'published' && prog?.current_version?.status === 'published' && prog?.current_version?.version_no === 1) pass('Treino publicado v1 no banco', `v${prog.current_version.version_no} · ${prog.current_version.duration_weeks} semanas · ${prog.current_version.frequency_per_week}x/semana`); else fail('Publicação v1 no banco', JSON.stringify(prog));

  const { data: micros } = await svc.from('training_microcycles').select('id, week_number').eq('version_id', vId).order('week_number');
  const { data: days } = await svc.from('workout_program_days').select('id, microcycle_id, label, title, focus, scheduled_date, weekday, position').in('microcycle_id', (micros ?? []).map((m) => m.id)).order('position');
  const dayIds = (days ?? []).map((d) => d.id);
  const { data: blocks } = await svc.from('workout_program_blocks').select('id, day_id').in('day_id', dayIds);
  const { data: exRows } = await svc.from('workout_program_exercises').select('id, block_id, exercise_id, sets').in('block_id', (blocks ?? []).map((b) => b.id));
  const { data: cardioRows } = await svc.from('cardio_programs').select('id, day_id, title, duration_min').in('day_id', dayIds);
  const dates = (days ?? []).map((d) => d.scheduled_date).sort();
  const titles = new Set((days ?? []).map((d) => d.title));
  const expectedDates = WEEK_1.concat(WEEK_2).map((d) => d.date).sort();
  if (micros?.length === 2) pass('Banco: 2 semanas no treino'); else fail('Banco: semanas', String(micros?.length));
  if (dates.length === 8 && JSON.stringify(dates) === JSON.stringify(expectedDates)) pass('Banco: 8 dias com datas de 29/12/2026 a 05/01/2027', dates.join(', ')); else fail('Banco: datas dos dias', JSON.stringify(dates));
  if (titles.size === 8) pass('Banco: 8 treinos com títulos diferentes', [...titles].join(' | ')); else fail('Banco: títulos distintos', JSON.stringify([...titles]));
  if ((exRows ?? []).length >= 19) pass('Banco: exercícios gravados nos 8 dias', `${exRows.length} exercícios`); else fail('Banco: exercícios', String((exRows ?? []).length));
  if ((cardioRows ?? []).length === 1) pass('Banco: cardio salvo no dia de condicionamento', cardioRows[0].title); else fail('Banco: cardio', String((cardioRows ?? []).length));

  // ---------------------------------------------------------------- ASSIGN
  await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  const row = page.locator('table tbody tr').filter({ hasText: programName }).first();
  await row.waitFor();
  await row.locator('button[title="Atribuir a alunos"]').click();
  const assignModal = page.locator('.modal').filter({ hasText: 'Atribuir treino a alunos' });
  await assignModal.getByText('Prévia do treino').first().waitFor({ timeout: 30000 });
  await assignModal.locator('input[type="date"]').first().fill('2026-12-29');
  await field(assignModal, 'Observações do treinador (visíveis ao aluno)').fill('Planejamento de teste CRUD: 8 treinos diferentes de 29/12/2026 a 05/01/2027.');
  await assignModal.locator('label.check-item').filter({ hasText: studentEmail }).locator('input[type="checkbox"]').check();
  await assignModal.getByRole('button', { name: 'Atribuir a 1 aluno' }).click();
  await page.getByText('Treino atribuído a 1 aluno').first().waitFor({ timeout: 40000 });
  pass('Treino: atribuído ao aluno recém-criado');

  const { data: assignment } = await svc.from('training_assignments').select('id, status, student_id, program_version_id, start_date, update_policy, notes').eq('student_id', studentId).eq('program_id', programId).maybeSingle();
  if (assignment?.status === 'active' && assignment?.program_version_id === vId && assignment?.start_date === '2026-12-29') pass('Banco: atribuição ativa criada para 29/12/2026'); else fail('Banco: atribuição', JSON.stringify(assignment));

  // ---------------------------------------------------------------- READ: calendar in admin
  await page.goto(`${BASE}/alunos/${studentId}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: /Programação e calendário/ }).click();
  await page.getByText('Calendário do treino atual').waitFor({ timeout: 30000 });
  const calText = await page.locator('body').innerText();
  const allTitles = WEEK_1.concat(WEEK_2).map((d) => d.title);
  const missingTitles = allTitles.filter((t) => !calText.includes(t));
  if (calText.includes('8 dia(s) programado(s)') && missingTitles.length === 0) pass('Admin: calendário do aluno mostra os 8 treinos programados'); else fail('Admin: calendário', `8 dias? ${calText.includes('8 dia(s) programado(s)')} · faltando: ${missingTitles.join(', ')}`);
  await page.waitForTimeout(500);
  await shot('crud-02-admin-calendario-8-treinos.png');
  await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  await page.locator('table tbody tr').filter({ hasText: programName }).first().waitFor();
  await shot('crud-03-admin-lista-treinos.png');
  pass('Admin: treino listado em Treinos personalizados (R)');

  // ---------------------------------------------------------------- UPDATE + PUBLISH v2
  await page.goto(`${BASE}/treinos/${programId}`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Dados do programa').waitFor({ timeout: 40000 });
  const side2 = page.locator('.builder-sticky');
  await field(side2, 'Descrição').fill('Descrição revisada na versão 2 — 8 treinos distintos de 29/12/2026 a 05/01/2027.');
  await field(side2, 'Resumo da alteração (versão)').fill('v2 — descrição revisada e séries do supino ajustadas');
  const dayOne = page.locator('article.day-card').nth(0);
  await field(dayOne.locator('.exercise-row').first(), 'Séries').fill('5');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await page.getByText('Rascunho salvo com sucesso').first().waitFor({ timeout: 40000 });
  await page.getByRole('button', { name: 'Publicar nova versão' }).click();
  const publishDlg2 = page.locator('.modal').filter({ hasText: 'será publicado como versão' });
  await publishDlg2.getByRole('button', { name: 'Publicar agora' }).click();
  await page.getByText('Nova versão publicada').first().waitFor({ timeout: 40000 });
  await page.waitForTimeout(800);
  const { data: prog2 } = await svc.from('workout_programs').select('current_version_id, current_version:workout_program_versions!workout_programs_current_version_fk(version_no, status)').eq('id', programId).single();
  const { data: versionsAll } = await svc.from('workout_program_versions').select('version_no, status').eq('program_id', programId).order('version_no');
  const { data: assignment2 } = await svc.from('training_assignments').select('program_version_id').eq('student_id', studentId).eq('program_id', programId).maybeSingle();
  const v2 = (versionsAll ?? []).find((v) => v.version_no === 2);
  if (prog2?.current_version?.version_no === 2 && v2?.status === 'published' && (versionsAll ?? []).some((v) => v.version_no === 1 && v.status === 'superseded') && assignment2?.program_version_id === prog2.current_version_id) pass('Treino: atualização publicada como versão 2 (U) e atribuição atualizada (política imediata)'); else fail('Atualização v2', JSON.stringify({ prog2, versionsAll, assignment2 }));

  // ---------------------------------------------------------------- STUDENT SIDE: get_my_training
  const studentClient = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
  const loginStudent = await studentClient.auth.signInWithPassword({ email: studentEmail, password: studentPassword });
  if (loginStudent.error) fail('Login do aluno recém-criado', loginStudent.error.message);
  else {
    const { data: training, error: trainingError } = await studentClient.rpc('get_my_training');
    if (trainingError) fail('RPC get_my_training do aluno', trainingError.message);
    else {
      const weeks = training?.microcycles ?? [];
      const trDays = weeks.flatMap((w) => w.days ?? []);
      const trTitles = new Set(trDays.map((d) => d.title));
      const trDates = trDays.map((d) => d.scheduled_date).filter(Boolean).sort();
      const trExercises = trDays.flatMap((d) => (d.blocks ?? []).flatMap((b) => b.exercises ?? []));
      const cardioDay = trDays.find((d) => (d.cardio ?? []).length > 0);
      const ok = training?.assignment?.program?.name === programName && training?.assignment?.version?.version_no === 2 && weeks.length === 2 && trDays.length === 8 && trTitles.size === 8 && JSON.stringify(trDates) === JSON.stringify(expectedDates) && trExercises.length >= 19 && Boolean(cardioDay);
      if (ok) pass('Aluno: recebe o treino no app via get_my_training (v2, 2 semanas, 8 treinos distintos, 29/12→05/01, cardio)', `${trDays.length} dias · ${trExercises.length} exercícios`); else fail('Aluno: get_my_training', JSON.stringify({ name: training?.assignment?.program?.name, v: training?.assignment?.version?.version_no, weeks: weeks.length, days: trDays.length, titles: [...trTitles], dates: trDates, ex: trExercises.length, cardio: Boolean(cardioDay) }));
      // Salvar resumo como evidência
      await mkdir('docs/evidence', { recursive: true });
      await writeFile('docs/evidence/crud-04-aluno-treino-recebido.json', JSON.stringify({ program: training?.assignment?.program?.name, version: training?.assignment?.version, weeks: weeks.map((w) => ({ week: w.week_number, days: (w.days ?? []).map((d) => ({ date: d.scheduled_date, title: d.title, focus: d.focus, exercises: (d.blocks ?? []).flatMap((b) => (b.exercises ?? []).map((e) => e.exercise_id)).length, cardio: (d.cardio ?? []).map((c) => c.title) })) })) }, null, 2), 'utf8');
    }
    await studentClient.auth.signOut({ scope: 'local' });
  }

  // ---------------------------------------------------------------- DUPLICATE + DELETE
  await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  const row2 = page.locator('table tbody tr').filter({ hasText: programName }).first();
  await row2.locator('button[title="Duplicar"]').click();
  const cloneModal = page.locator('.modal').filter({ hasText: 'Duplicar treino' });
  await field(cloneModal, 'Nome da cópia').fill(copyName);
  await cloneModal.getByRole('button', { name: 'Criar cópia' }).click();
  await page.getByText('Treino duplicado como novo rascunho').first().waitFor({ timeout: 40000 });
  await page.waitForURL(/\/treinos\/[0-9a-f-]{36}/, { timeout: 40000 });
  const copyId = page.url().split('/').pop();
  if (copyId && copyId !== programId) pass('Treino: duplicação criou rascunho independente', copyId); else fail('Duplicação', copyId ?? 'sem id');

  const { data: copyRow } = await svc.from('workout_programs').select('id, name, status').eq('id', copyId).single();
  if (copyRow?.status === 'draft' && copyRow?.name === copyName) pass('Banco: cópia existe como rascunho'); else fail('Banco: cópia', JSON.stringify(copyRow));

  await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  const searchProgram = page.locator('input[placeholder="Buscar por nome ou objetivo…"]');
  await searchProgram.fill(copyName);
  await page.waitForTimeout(500);
  const copyRowLocator = page.locator('table tbody tr').filter({ hasText: copyName }).first();
  await copyRowLocator.waitFor();
  await copyRowLocator.locator('button[title="Excluir definitivamente"]').click();
  const deleteDlg = page.locator('.modal').filter({ hasText: 'Excluir treino definitivamente' });
  await deleteDlg.getByRole('button', { name: 'Excluir definitivamente' }).click();
  await page.getByText('Treino excluído definitivamente').first().waitFor({ timeout: 40000 });
  await page.waitForTimeout(600);
  const { data: gone } = await svc.from('workout_programs').select('id').eq('id', copyId).maybeSingle();
  if (!gone) pass('Treino: exclusão definitiva da cópia (D)'); else fail('Exclusão da cópia', 'ainda existe');

  // Confirma que o treino principal e a atribuição permanecem
  const { data: keep } = await svc.from('workout_programs').select('id, status').eq('id', programId).maybeSingle();
  if (keep?.status === 'published') pass('Treino principal preservado após exclusão da cópia'); else fail('Treino principal', JSON.stringify(keep));

  await searchProgram.fill(programName);
  await page.waitForTimeout(500);
  await shot('crud-05-admin-lista-final.png');

  if (consoleErrors.length) fail('Erros de página no painel', consoleErrors.slice(0, 3).join(' | ')); else pass('Sem erros de JavaScript no painel durante o fluxo');
  console.log('\n===== DADOS CRIADOS =====');
  console.log(JSON.stringify({ studentName, studentEmail, studentPassword, studentId, programName, programId, dates: expectedDates.join(', '), version: 2 }, null, 2));
} catch (e) {
  console.error('ERRO NO FLUXO:', e instanceof Error ? e.message : e);
  await page.screenshot({ path: 'C:/Users/Linhu/AppData/Local/Temp/opencode/crud-erro.png' }).catch(() => undefined);
  fail('Fluxo interrompido', e instanceof Error ? e.message.split('\n')[0] : String(e));
} finally {
  await browser.close();
}
const failures = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failures}/${results.length} verificações passaram.`);
process.exit(failures ? 1 : 0);
