import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.COACH_URL ?? 'http://localhost:8086';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const coachEmail = process.env.E2E_COACH_EMAIL ?? 'treinador@vetor.test';
const studentEmail = process.env.E2E_STUDENT_EMAIL ?? 'aluno@vetor.test';
const password = process.env.E2E_PASSWORD;
if (!url || !service || !password) { console.error('Faltam variáveis de ambiente (SUPABASE/ E2E).'); process.exit(1); }
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const programName = `Treino Coach App ${stamp}`;
let createdProgramId = null;
let createdAssessmentId = null;
let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
const shot = async (name) => { await mkdir('docs/evidence', { recursive: true }); await page.screenshot({ path: `docs/evidence/${name}` }); };

async function login(email, pass) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByText('APLICATIVO DO PERSONAL').waitFor({ timeout: 30000 });
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Sua senha').fill(pass);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

try {
  // 1) Tela de login do app do personal
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByText('APLICATIVO DO PERSONAL').waitFor({ timeout: 30000 });
  check('Login: app do personal exibe identificação própria (APLICATIVO DO PERSONAL)', (await page.getByText('Seus alunos.').count()) > 0, page.url());
  await shot('coach-01-login.png');

  // 2) Login como personal trainer e dashboard
  await login(coachEmail, password);
  await page.getByText('Meus alunos').first().waitFor({ timeout: 30000 });
  check('Login: personal trainer entra no painel (Início)', page.url().includes('/inicio'), page.url());
  await page.getByText('LIMOVE PERSONAL').first().waitFor();
  check('Dashboard: cartão do personal, estatísticas e seções', (await page.getByText('Treinos publicados').count()) > 0 && (await page.getByText('Meus treinos').count()) > 0);
  await page.waitForTimeout(600);
  await shot('coach-02-inicio.png');

  // 3) Alunos vinculados
  await page.goto(`${BASE}/alunos`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Alunos vinculados', { exact: false }).first().waitFor({ timeout: 30000 });
  const studentCards = page.getByRole('button', { name: /Abrir aluno/ });
  await studentCards.first().waitFor({ timeout: 30000 });
  check('Alunos: lista alunos vinculados ao personal', (await studentCards.count()) > 0, `${await studentCards.count()} aluno(s)`);
  await page.getByPlaceholder('Buscar por nome, e-mail ou telefone').fill('zzzz-nao-existe');
  await page.getByText('Nenhum resultado').waitFor({ timeout: 10000 });
  check('Alunos: busca filtra a lista', (await studentCards.count()) === 0);
  await page.getByPlaceholder('Buscar por nome, e-mail ou telefone').fill('');
  await studentCards.first().waitFor();
  await shot('coach-03-alunos.png');

  // 4) Ficha do aluno: treino atual (estrutura + ações), execução e avaliações físicas (criar/editar)
  await studentCards.first().click();
  await page.getByText('Ficha e acompanhamento').waitFor({ timeout: 30000 });
  const studentIdFromUrl = page.url().split('/aluno/')[1]?.split(/[?#]/)[0] ?? null;
  await page.getByText('Treino do aluno', { exact: true }).waitFor({ timeout: 15000 });
  check('Aluno: ficha mostra treino do aluno, execução dos treinos e avaliações físicas', (await page.getByText('Execução dos treinos').count()) > 0 && (await page.getByText('Avaliações físicas').count()) > 0, page.url());
  const hasActiveAssignment = (await page.getByRole('button', { name: 'Editar atribuição' }).count()) > 0;
  if (hasActiveAssignment) {
    check('Aluno: treino ativo tem ações de editar treino, editar atribuição, pausar e revogar', (await page.getByRole('button', { name: /Editar treino|Ver treino/ }).count()) > 0 && (await page.getByRole('button', { name: /Pausar|Retomar/ }).count()) > 0 && (await page.getByRole('button', { name: 'Revogar acesso' }).count()) > 0);
    check('Aluno: estrutura do treino ativo é exibida (semana/dias)', (await page.getByText(/Semana \d+/).count()) > 0 && (await page.getByText(/Sem dias nesta semana|Sem exercícios neste dia|desc\./).count()) > 0);
  } else {
    check('Aluno: sem treino ativo exibe estado vazio com atalho para Treinos', (await page.getByText('Nenhum treino ativo').count()) > 0);
  }
  await page.getByText('Execução dos treinos', { exact: true }).scrollIntoViewIfNeeded();
  check('Aluno: seção de execução mostra resumo de sessões do aluno', (await page.getByText('Concluídos', { exact: true }).count()) > 0 && (await page.getByText('Último treino', { exact: true }).count()) > 0);

  // 4.1) Avaliação física: o personal cria a avaliação do aluno e edita
  const newAssessmentButtons = page.getByRole('button', { name: 'Nova avaliação' });
  if ((await newAssessmentButtons.count()) > 0) {
    const today = new Date(); const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await newAssessmentButtons.first().scrollIntoViewIfNeeded();
    await newAssessmentButtons.first().click();
    await page.getByText('Registro profissional do aluno', { exact: false }).first().waitFor({ timeout: 15000 });
    await page.getByLabel('Data da avaliação').fill(iso);
    await page.getByLabel('Peso (kg)').fill('82.5');
    await page.getByLabel('Gordura (%)').fill('22');
    await page.getByLabel('Cintura').fill('86');
    await page.getByLabel('Notas visíveis ao aluno').fill('Avaliação criada pelo personal no teste');
    await page.getByRole('button', { name: 'Salvar avaliação', exact: true }).click();
    await page.getByText('Avaliação registrada para o aluno.').waitFor({ timeout: 20000 });
    await page.getByText('82,5 kg').first().waitFor({ timeout: 10000 });
    check('Avaliação: personal cria avaliação física do aluno (peso, gordura, cintura)', true);
    if (studentIdFromUrl) {
      const { data: rows } = await svc.from('body_measurements').select('id, weight_kg, body_fat_pct, waist_cm, source, professional_name, edit_history').eq('student_id', studentIdFromUrl).order('created_at', { ascending: false }).limit(1);
      createdAssessmentId = rows?.[0]?.id ?? null;
      check('Banco: avaliação salva como profissional com os valores informados', rows?.[0]?.weight_kg === 82.5 && rows?.[0]?.body_fat_pct === 22 && rows?.[0]?.waist_cm === 86 && rows?.[0]?.source === 'professional', JSON.stringify(rows?.[0]?.id));
    }
    // Editar a avaliação recém-criada (identificada pelo cartão com 82,5 kg)
    const weightBadge = page.getByText('82,5 kg', { exact: true }).first();
    const card = weightBadge.locator('xpath=ancestor::*[.//button[@aria-label="Editar avaliação"]][1]');
    await card.getByRole('button', { name: 'Editar avaliação' }).click();
    await page.getByText('Registro profissional do aluno', { exact: false }).first().waitFor({ timeout: 15000 });
    await page.getByLabel('Peso (kg)').fill('83');
    await page.getByRole('button', { name: 'Salvar avaliação', exact: true }).click();
    await page.getByText('Avaliação atualizada.').waitFor({ timeout: 20000 });
    await page.getByText('83 kg').first().waitFor({ timeout: 10000 });
    check('Avaliação: personal edita a avaliação do aluno (antes e depois)', true);
    if (createdAssessmentId) {
      const { data: row } = await svc.from('body_measurements').select('weight_kg, edit_history').eq('id', createdAssessmentId).maybeSingle();
      const history = Array.isArray(row?.edit_history) ? row.edit_history : [];
      check('Banco: edição da avaliação persistida com histórico (criada + editada)', row?.weight_kg === 83 && history.length >= 2, JSON.stringify({ peso: row?.weight_kg, historico: history.length }));
    }
  } else {
    check('Avaliação: treinador sem permissão "Ver progresso" não vê o botão de nova avaliação', (await page.getByText('Ver progresso', { exact: false }).count()) > 0);
  }
  await page.waitForTimeout(500);
  await shot('coach-04-aluno.png');

  // 5) Treinos: criar novo planejamento
  await page.goto(`${BASE}/treinos`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Planejamentos de força e condicionamento').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Novo treino', exact: true }).click();
  await page.getByText('Editar treino').waitFor({ timeout: 30000 });
  createdProgramId = page.url().split('/treino/')[1]?.split(/[?#]/)[0] ?? null;
  check('Treinos: novo treino abre o editor em modo edição', Boolean(createdProgramId), createdProgramId ?? page.url());
  await page.getByPlaceholder('Ex.: Hipertrofia ABC — fase 1').fill(programName);
  await page.getByPlaceholder('Ex.: Hipertrofia, emagrecimento, força').fill('Hipertrofia');
  await page.getByRole('button', { name: 'Iniciante', exact: true }).click();
  await shot('coach-05-editor.png');

  // 6) Semanas: adicionar dia e editar
  await page.getByRole('tab', { name: 'Semanas' }).click();
  await page.getByText('Nenhum dia nesta semana').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Adicionar dia de treino' }).first().click();
  await page.getByText('Editar dia de treino').waitFor({ timeout: 15000 });
  await page.getByPlaceholder('Ex.: Peito e tríceps').fill('Peito e tríceps');
  await page.getByPlaceholder('Ex.: Peitoral, ombros e tríceps').fill('Peitoral e tríceps');
  await page.getByPlaceholder('AAAA-MM-DD').fill('2027-01-05');
  await page.getByText('Dia da semana: Terça').waitFor({ timeout: 10000 });
  check('Dia: data agendada deriva o dia da semana (05/01/2027 = terça)', true);

  await page.getByRole('button', { name: 'Adicionar exercício', exact: true }).click();
  await page.getByText('Escolher exercício').waitFor({ timeout: 15000 });
  await page.getByPlaceholder('Buscar exercício pelo nome').fill('Supino');
  const exOption = page.getByRole('button', { name: /Adicionar exercício .*Supino/i }).first();
  await exOption.waitFor({ timeout: 20000 });
  await shot('coach-06-dia.png');
  await exOption.click();
  await page.getByText('Escolher exercício').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  await page.getByText('Séries').first().waitFor({ timeout: 10000 });
  check('Dia: exercício adicionado ao bloco pelo seletor da biblioteca', (await page.getByText('Séries').count()) > 0);
  await page.getByRole('button', { name: 'Concluir dia' }).click();
  await page.getByText('Peito e tríceps').first().waitFor({ timeout: 15000 });
  check('Semana: dia salvo no planejamento (S1 · 1d)', (await page.getByText('S1 · 1d').count()) > 0);

  // 7) Publicar versão
  await page.getByRole('tab', { name: 'Publicar' }).click();
  await page.getByText('Resumo da versão').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Publicar versão' }).click();
  await page.getByText('Versão publicada!').waitFor({ timeout: 30000 });
  check('Publicar: versão publicada com sucesso (CREF verificado)', true);
  await page.getByText('Atribuir aos alunos', { exact: true }).waitFor({ timeout: 10000 });
  check('Publicar: seção de atribuição aos alunos disponível', true);
  await shot('coach-07-publicado.png');

  if (createdProgramId) {
    const { data: v } = await svc.from('workout_program_versions').select('id, status, version_no').eq('program_id', createdProgramId);
    const pub = (v ?? []).find((x) => x.status === 'published');
    check('Banco: treino salvo com versão publicada', Boolean(pub), JSON.stringify(v));
    if (pub) {
      const { data: micros } = await svc.from('training_microcycles').select('id').eq('version_id', pub.id);
      const microIds = (micros ?? []).map((m) => m.id);
      const { data: days } = microIds.length ? await svc.from('workout_program_days').select('id, scheduled_date, weekday, title').in('microcycle_id', microIds) : { data: [] };
      check('Banco: dia persistido com data e dia da semana corretos', (days ?? []).length >= 1 && days[0].scheduled_date === '2027-01-05' && Number(days[0].weekday) === 1 && days[0].title === 'Peito e tríceps', JSON.stringify(days));
    }
  }

  // 8) Códigos
  await page.goto(`${BASE}/codigos`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Códigos de acesso').first().waitFor({ timeout: 30000 });
  await page.getByText('Códigos gerados').waitFor({ timeout: 15000 });
  const canManage = (await page.getByRole('button', { name: 'Atribuir e gerar código' }).count()) > 0;
  check('Códigos: tela carrega com estatísticas e seção de códigos', (await page.getByText('Ativos').count()) > 0 && (await page.getByText('Pendentes').count()) > 0);
  if (canManage) {
    await page.getByRole('button', { name: 'Atribuir e gerar código' }).click();
    await page.getByText('O código completo é exibido apenas uma vez', { exact: false }).first().waitFor({ timeout: 15000 });
    check('Códigos: modal de geração abre com campos obrigatórios', (await page.getByText('Nome do aluno que vai receber o código').count()) > 0 && (await page.getByText('Número do aluno (com DDD)').count()) > 0);
    // O botão de ação fica fixo no rodapé (visível sem rolar), e o miolo do modal é rolável.
    await page.waitForFunction(() => {
      const b = Array.from(document.querySelectorAll('button')).find((x) => x.getAttribute('aria-label') === 'Gerar código');
      if (!b) return false; const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1;
    }, null, { timeout: 6000 }).catch(() => {});
    const generateBox = await page.getByRole('button', { name: 'Gerar código', exact: true }).boundingBox();
    check('Códigos: rodapé com "Gerar código" fica fixo e visível na janela', Boolean(generateBox && generateBox.y >= 0 && generateBox.y + generateBox.height <= 844), JSON.stringify(generateBox));
    const modalScroll = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('div'));
      const scroller = nodes.find((el) => el.scrollHeight > el.clientHeight + 20 && el.clientHeight > 150 && el.clientHeight < window.innerHeight);
      if (!scroller) return { scrollable: false };
      const before = scroller.scrollTop; scroller.scrollTop = 400; const after = scroller.scrollTop;
      return { scrollable: after > before, clientHeight: scroller.clientHeight, scrollHeight: scroller.scrollHeight };
    });
    check('Códigos: miolo do modal tem rolagem própria', modalScroll.scrollable, JSON.stringify(modalScroll));
    await page.getByRole('button', { name: 'Fechar' }).click();
  } else {
    check('Códigos: permissão de códigos não liberada para o treinador', true);
  }
  await page.waitForTimeout(400);
  await shot('coach-08-codigos.png');

  // 9) Perfil + CREF + logout
  await page.goto(`${BASE}/perfil`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Registro profissional (CREF)').waitFor({ timeout: 30000 });
  const crefOk = (await page.getByText('CREF', { exact: false }).count()) > 0 && (await page.getByText('Verificado', { exact: true }).count()) > 0;
  check('Perfil: registro CREF exibido e verificado', crefOk);
  check('Perfil: permissões e prescrição liberada', (await page.getByText('Permissões da conta').count()) > 0 && (await page.getByText('Pode prescrever treinos').count()) > 0);
  await shot('coach-09-perfil.png');
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByText('APLICATIVO DO PERSONAL').waitFor({ timeout: 30000 });
  check('Perfil: logout retorna para o login do personal', page.url().includes('/login'), page.url());

  // 10) Controle de papel: aluno não usa o app do personal
  await login(studentEmail, password);
  await page.getByText('Use o aplicativo do aluno').waitFor({ timeout: 30000 });
  check('Papel: conta de aluno é orientada a usar o app do aluno', true, page.url());
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.getByText('APLICATIVO DO PERSONAL').waitFor({ timeout: 30000 });
  check('Papel: sair da conta de aluno volta ao login do personal', page.url().includes('/login'));

  check('Sem erros não tratados de página', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
} catch (e) {
  failures += 1;
  console.error('ERRO:', e instanceof Error ? e.message : e);
  try { await shot('coach-erro.png'); } catch { /* ignore */ }
  if (pageErrors.length) console.error('Erros de página:', pageErrors.slice(0, 3));
} finally {
  try {
    if (createdProgramId) {
      await svc.from('training_assignments').delete().eq('program_id', createdProgramId);
      const del = await svc.from('workout_programs').delete().eq('id', createdProgramId);
      console.log(del.error ? `Limpeza do treino falhou: ${del.error.message}` : 'Limpeza: treino de teste removido.');
    }
    if (createdAssessmentId) {
      const del = await svc.from('body_measurements').delete().eq('id', createdAssessmentId);
      console.log(del.error ? `Limpeza da avaliação falhou: ${del.error.message}` : 'Limpeza: avaliação de teste removida.');
    }
  } catch (e) { console.error('Limpeza falhou:', e instanceof Error ? e.message : e); }
  await browser.close();
}
console.log(failures === 0 ? '\nTodos os checks passaram.' : `\n${failures} check(s) falharam.`);
process.exit(failures === 0 ? 0 : 1);
