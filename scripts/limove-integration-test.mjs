// Teste de integração real LIMOVE (nutrição + RLS + assinaturas + gating).
// Usa usuários temporários criados e removidos pelo service role; não gera pagamentos reais.
// Uso: node scripts/limove-integration-test.mjs
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

function loadEnv(file) {
  if (!existsSync(file)) return {};
  const raw = readFileSync(file, 'utf8');
  return Object.fromEntries(raw.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
}
const local = { ...loadEnv('.env'), ...loadEnv('.env.local') };
const e2e = loadEnv('.env.e2e.local');
const url = local.SUPABASE_URL || local.NEXT_PUBLIC_SUPABASE_URL;
const anon = local.SUPABASE_PUBLISHABLE_KEY || local.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = local.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anon || !service) throw new Error('Credenciais Supabase ausentes em .env.local');

const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const results = [];
function check(name, ok, detail = '') { results.push({ name, ok: Boolean(ok), detail: ok ? undefined : detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  -> ${detail}` : ''}`); }
function client() { return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }); }
async function signIn(email, password) { const c = client(); const { data, error } = await c.auth.signInWithPassword({ email, password }); if (error || !data.session) throw new Error(`Login falhou para ${email}: ${error?.message}`); return { client: c, userId: data.user.id }; }
async function createUser(email, password, full_name) { const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } }); if (error || !data.user) throw new Error(`createUser falhou: ${error?.message}`); await admin.from('profiles').update({ onboarding_completed: true, status: 'active' }).eq('id', data.user.id); return data.user.id; }

const stamp = Date.now();
const password = `Teste!${stamp}aa`;
const createdUserIds = [];
let originalEnforced = null; let hadOriginalEnforced = false;
let planId = null; let subPlanId = null; let subId = null; let orderNsu = null;

try {
  // ---------- ambiente: garante cobrança obrigatória desligada nesta fase ----------
  const { data: settingRow } = await admin.from('app_settings').select('value').eq('key', 'subscriptions_enforced').maybeSingle();
  hadOriginalEnforced = Boolean(settingRow); originalEnforced = settingRow?.value ?? false;
  await admin.from('app_settings').upsert({ key: 'subscriptions_enforced', value: false }, { onConflict: 'key' });

  // ---------- usuários temporários ----------
  const studentEmail = `limove.student.${stamp}@teste.local`; const nutriEmail = `limove.nutri.${stamp}@teste.local`; const gatedEmail = `limove.gated.${stamp}@teste.local`;
  const studentId = await createUser(studentEmail, password, 'Aluno Teste LIMOVE'); createdUserIds.push(studentId);
  const nutriId = await createUser(nutriEmail, password, 'Nutricionista Teste LIMOVE'); createdUserIds.push(nutriId);
  const gatedId = await createUser(gatedEmail, password, 'Aluno Bloqueado LIMOVE'); createdUserIds.push(gatedId);

  await admin.from('user_roles').delete().eq('user_id', nutriId).eq('role', 'student');
  await admin.from('user_roles').insert({ user_id: nutriId, role: 'nutritionist' });
  await admin.from('nutritionist_profiles').insert({ user_id: nutriId, professional_registration: 'CRN-TESTE', council: 'CRN', registration_uf: 'SP', specialty: 'Nutrição esportiva', verification_status: 'pending' });
  await admin.from('nutritionist_students').insert({ nutritionist_id: nutriId, student_id: studentId, status: 'active' });

  const student = await signIn(studentEmail, password);
  const nutri = await signIn(nutriEmail, password);
  const gated = await signIn(gatedEmail, password);
  check('login de aluno e nutricionista temporários', Boolean(student.userId && nutri.userId && gated.userId));

  // ---------- entitlements padrão (cobrança não obrigatória) ----------
  const ent0 = await student.client.rpc('get_my_entitlements');
  check('get_my_entitlements sem erro', !ent0.error, ent0.error?.message);
  check('cobrança obrigatória desligada libera recursos para aluno ativo', ent0.data?.enforced === false && ent0.data?.features?.training === true && ent0.data?.features?.nutrition === true, JSON.stringify(ent0.data));
  const train0 = await student.client.rpc('get_my_training');
  check('get_my_training responde sem erro', !train0.error && train0.data?.locked === false, train0.error?.message ?? JSON.stringify(train0.data).slice(0, 120));
  const diet0 = await student.client.rpc('get_my_diet');
  check('get_my_diet sem dieta retorna has_diet=false', !diet0.error && diet0.data?.locked === false && diet0.data?.has_diet === false, diet0.error?.message ?? JSON.stringify(diet0.data));
  const logs0 = await student.client.rpc('get_my_diet_logs', { p_limit: 10 });
  check('get_my_diet_logs retorna lista vazia', !logs0.error && Array.isArray(logs0.data), logs0.error?.message);

  // ---------- nutrição: RLS de prescrição ----------
  const planInsert = { student_id: studentId, nutritionist_id: nutriId, name: 'Plano Teste LIMOVE', objective: 'Teste', created_by: nutriId, status: 'draft' };
  const pendingPlan = await nutri.client.from('diet_plans').insert(planInsert).select('id');
  check('nutricionista pendente NÃO cria plano (RLS)', Boolean(pendingPlan.error) || (pendingPlan.data ?? []).length === 0, `data=${JSON.stringify(pendingPlan.data)} error=${pendingPlan.error?.message}`);

  // verifica profissional
  await admin.from('nutritionist_profiles').update({ verification_status: 'verified', verified_at: new Date().toISOString() }).eq('user_id', nutriId);
  const planRes = await nutri.client.from('diet_plans').insert(planInsert).select('id').single();
  check('nutricionista verificada e vinculada cria plano', !planRes.error && Boolean(planRes.data?.id), planRes.error?.message);
  planId = planRes.data?.id ?? null;
  if (!planId) throw new Error('Não foi possível criar o plano de teste.');

  // desvincula e confirma bloqueio, depois revincula
  await admin.from('nutritionist_students').delete().eq('nutritionist_id', nutriId).eq('student_id', studentId);
  const unlinkedPlan = await nutri.client.from('diet_plans').insert({ ...planInsert, name: 'Plano sem vínculo' }).select('id');
  check('nutricionista sem vínculo NÃO cria plano (RLS)', Boolean(unlinkedPlan.error) || (unlinkedPlan.data ?? []).length === 0, `data=${JSON.stringify(unlinkedPlan.data)} error=${unlinkedPlan.error?.message}`);
  await admin.from('nutritionist_students').insert({ nutritionist_id: nutriId, student_id: studentId, status: 'active', created_by: studentId });

  const versionRes = await nutri.client.from('diet_plan_versions').insert({ plan_id: planId, version_no: 1, status: 'draft', created_by: nutriId }).select('id').single();
  check('nutricionista cria versão rascunho', !versionRes.error && Boolean(versionRes.data?.id), versionRes.error?.message);
  const versionId = versionRes.data?.id;
  const dayRes = await nutri.client.from('diet_days').insert({ version_id: versionId, position: 0, label: 'Dia 1', weekday: 1 }).select('id').single();
  check('nutricionista cria dia', !dayRes.error && Boolean(dayRes.data?.id), dayRes.error?.message);
  const dayId = dayRes.data?.id;
  const mealRes = await nutri.client.from('diet_meals').insert({ day_id: dayId, position: 0, name: 'Almoço', time_label: '12:30', instructions: 'Servir morno.' }).select('id').single();
  check('nutricionista cria refeição', !mealRes.error && Boolean(mealRes.data?.id), mealRes.error?.message);
  const mealId = mealRes.data?.id;

  const publishEmpty = await nutri.client.from('diet_plan_versions').update({ status: 'published' }).eq('id', versionId);
  check('publicação sem alimentos é bloqueada pela trigger', Boolean(publishEmpty.error), 'deveria falhar sem itens');

  const { data: foodRow } = await admin.from('foods').select('id, name, reference_portion, calories_kcal, protein_g, carbs_g, fat_g').eq('name', 'Arroz branco cozido').maybeSingle();
  if (!foodRow) throw new Error('Alimento semente Arroz branco cozido não encontrado.');
  const itemRes = await nutri.client.from('diet_meal_items').insert({ meal_id: mealId, position: 0, food_id: foodRow.id, quantity: 200, unit: 'g' }).select('*').single();
  check('item calcula macros pela quantidade/porção de referência', !itemRes.error && Number(itemRes.data?.calories_kcal) === 256 && Number(itemRes.data?.protein_g) === 5 && Number(itemRes.data?.carbs_g) === 56.2 && Number(itemRes.data?.fat_g) === 0.4, itemRes.error?.message ?? JSON.stringify(itemRes.data));
  const itemId = itemRes.data?.id;

  const studentWriteDiet = await student.client.from('diet_meal_items').update({ quantity: 999 }).eq('id', itemId).select('id');
  const { data: itemAfterStudent } = await admin.from('diet_meal_items').select('quantity').eq('id', itemId).single();
  check('aluno NÃO altera prescrição (RLS)', Number(itemAfterStudent?.quantity) === 200, `quantidade=${itemAfterStudent?.quantity} retorno=${JSON.stringify(studentWriteDiet.data)}`);

  const publish = await nutri.client.from('diet_plan_versions').update({ status: 'published', change_summary: 'Publicação de teste LIMOVE' }).eq('id', versionId).select('status').single();
  check('publicação da versão pela nutricionista', !publish.error && publish.data?.status === 'published', publish.error?.message);
  const { data: planAfter } = await admin.from('diet_plans').select('status, current_version_id').eq('id', planId).single();
  check('plano vira published e aponta para a versão publicada', planAfter?.status === 'published' && planAfter?.current_version_id === versionId, JSON.stringify(planAfter));
  const { data: assignAfter } = await admin.from('diet_assignments').select('id, status, plan_version_id, student_id').eq('plan_id', planId).eq('student_id', studentId).maybeSingle();
  check('publicação cria atribuição ativa para o aluno', assignAfter?.status === 'active' && assignAfter?.plan_version_id === versionId, JSON.stringify(assignAfter));

  const dietStudent = await student.client.rpc('get_my_diet');
  const d = dietStudent.data;
  check('aluno recebe dieta atual com nutricionista, dia, refeição e item', !dietStudent.error && d?.has_diet === true && d?.plan?.name === 'Plano Teste LIMOVE' && d?.nutritionist?.full_name === 'Nutricionista Teste LIMOVE' && d?.days?.length === 1 && d?.days?.[0]?.meals?.length === 1 && d?.days?.[0]?.meals?.[0]?.items?.length === 1, dietStudent.error?.message ?? JSON.stringify(d).slice(0, 300));
  check('totais do dia calculados no RPC', Number(d?.days?.[0]?.meals?.[0]?.items?.[0]?.calories_kcal) === 256 && Number(d?.days?.[0]?.totals?.calories_kcal) === 256, JSON.stringify(d?.days?.[0]?.totals));

  const logIns = await student.client.from('diet_meal_logs').insert({ student_id: studentId, meal_id: mealId, meal_date: '2026-12-29' });
  check('aluno marca refeição como realizada', !logIns.error, logIns.error?.message);
  const logDup = await student.client.from('diet_meal_logs').upsert({ student_id: studentId, meal_id: mealId, meal_date: '2026-12-29' }, { onConflict: 'student_id,meal_id,meal_date', ignoreDuplicates: true });
  check('registro duplicado da mesma refeição é idempotente', !logDup.error, logDup.error?.message);
  const logs1 = await student.client.rpc('get_my_diet_logs', { p_limit: 10 });
  check('histórico de refeições retorna o registro com nome da refeição', !logs1.error && Array.isArray(logs1.data) && logs1.data.some((l) => l.meal_name === 'Almoço' && l.meal_date === '2026-12-29'), logs1.error?.message ?? JSON.stringify(logs1.data).slice(0, 200));

  const otherStudentLogin = e2e.E2E_STUDENT_EMAIL && e2e.E2E_PASSWORD ? await signIn(e2e.E2E_STUDENT_EMAIL, e2e.E2E_PASSWORD).catch(() => null) : null;
  if (otherStudentLogin) {
    const peek = await otherStudentLogin.client.from('diet_plans').select('id').eq('id', planId);
    check('outro aluno NÃO enxerga o plano (RLS)', !peek.error && (peek.data ?? []).length === 0, `data=${JSON.stringify(peek.data)} error=${peek.error?.message}`);
  }

  const coachLogin = e2e.E2E_COACH_EMAIL && e2e.E2E_PASSWORD ? await signIn(e2e.E2E_COACH_EMAIL, e2e.E2E_PASSWORD).catch(() => null) : null;
  if (coachLogin) {
    const coachRead = await coachLogin.client.from('diet_plans').select('id').eq('id', planId);
    check('personal trainer NÃO acessa dietas (RLS)', !coachRead.error && (coachRead.data ?? []).length === 0, `data=${JSON.stringify(coachRead.data)} error=${coachRead.error?.message}`);
    const coachInsert = await coachLogin.client.from('diet_plans').insert({ student_id: studentId, name: 'Plano indevido', created_by: coachLogin.userId }).select('id');
    check('personal trainer NÃO prescreve dieta (RLS)', Boolean(coachInsert.error) || (coachInsert.data ?? []).length === 0, `data=${JSON.stringify(coachInsert.data)}`);
  } else {
    console.log('SKIP  personal trainer (credenciais E2E_COACH_EMAIL indisponíveis)');
  }

  // ---------- assinaturas e processamento idempotente ----------
  const spRes = await admin.from('subscription_plans').insert({ name: `Plano Teste ${stamp}`, description: 'Plano temporário de integração', price_cents: 1000, periodicity: 'monthly', interval_months: 1, status: 'active', features: { training: true, nutrition: true, exercise_library: false, evolution: false, community: false, challenges: false } }).select('id').single();
  subPlanId = spRes.data?.id;
  check('plano de assinatura temporário criado via service role', Boolean(subPlanId), spRes.error?.message);

  const subRes = await admin.from('subscriptions').insert({ student_id: studentId, plan_id: subPlanId, status: 'pending', created_by: studentId }).select('id').single();
  subId = subRes.data?.id;
  orderNsu = `TEST-${stamp}`;
  const payRes = await admin.from('subscription_payments').insert({ subscription_id: subId, student_id: studentId, plan_id: subPlanId, order_nsu: orderNsu, amount_cents: 1000, status: 'pending' }).select('id').single();
  check('assinatura e pagamento pendentes criados', Boolean(subId && payRes.data?.id), subRes.error?.message ?? payRes.error?.message);

  const studentSubInsert = await student.client.from('subscriptions').insert({ student_id: studentId, plan_id: subPlanId, status: 'active' }).select('id');
  check('aluno NÃO cria assinatura própria (RLS)', Boolean(studentSubInsert.error) || (studentSubInsert.data ?? []).length === 0, `data=${JSON.stringify(studentSubInsert.data)}`);
  const studentSubUpdate = await student.client.from('subscriptions').update({ status: 'active', current_period_end: '2099-01-01T00:00:00Z' }).eq('id', subId).select('id');
  const { data: subStill } = await admin.from('subscriptions').select('status').eq('id', subId).single();
  check('aluno NÃO ativa/estende assinatura própria (RLS)', subStill?.status === 'pending' && !studentSubUpdate.error, `status=${subStill?.status} error=${studentSubUpdate.error?.message}`);

  const studentRpc = await student.client.rpc('process_subscription_payment', { p_order_nsu: orderNsu, p_paid: true, p_amount: 1000 });
  check('process_subscription_payment NÃO é executável pelo cliente autenticado', Boolean(studentRpc.error), 'rpc deveria ser negado');

  const mismatch = await admin.rpc('process_subscription_payment', { p_order_nsu: orderNsu, p_paid: true, p_amount: 999, p_paid_amount: 999, p_transaction_nsu: 'TX-MISMATCH', p_invoice_slug: 'slug-mismatch', p_event: 'paid' });
  check('valor divergente é rejeitado e registrado', !mismatch.error && mismatch.data?.ok === false && mismatch.data?.error === 'amount_mismatch', mismatch.error?.message ?? JSON.stringify(mismatch.data));
  const { data: payAfterMismatch } = await admin.from('subscription_payments').select('status').eq('order_nsu', orderNsu).single();
  check('pagamento permanece pendente após divergência de valor', payAfterMismatch?.status === 'pending', JSON.stringify(payAfterMismatch));

  const paid1 = await admin.rpc('process_subscription_payment', { p_order_nsu: orderNsu, p_paid: true, p_amount: 1000, p_paid_amount: 1000, p_transaction_nsu: 'TX-TESTE', p_invoice_slug: 'slug-teste', p_capture_method: 'pix', p_event: 'paid', p_raw: { test: true } });
  check('pagamento confirmado ativa a assinatura', !paid1.error && paid1.data?.ok === true && paid1.data?.status === 'paid' && paid1.data?.already_processed === false, paid1.error?.message ?? JSON.stringify(paid1.data));
  const { data: subPaid } = await admin.from('subscriptions').select('status, current_period_end, plan_id').eq('id', subId).single();
  check('assinatura fica ativa com período futuro', subPaid?.status === 'active' && Boolean(subPaid?.current_period_end) && new Date(subPaid.current_period_end).getTime() > Date.now() && subPaid?.plan_id === subPlanId, JSON.stringify(subPaid));
  const endBefore = subPaid?.current_period_end;
  const paid2 = await admin.rpc('process_subscription_payment', { p_order_nsu: orderNsu, p_paid: true, p_amount: 1000, p_paid_amount: 1000, p_transaction_nsu: 'TX-TESTE', p_invoice_slug: 'slug-teste', p_event: 'paid', p_raw: { test: true } });
  const { data: subPaid2 } = await admin.from('subscriptions').select('current_period_end').eq('id', subId).single();
  const { count: paidEvents } = await admin.from('subscription_events').select('id', { count: 'exact', head: true }).eq('payment_id', payRes.data.id).eq('event_type', 'payment_paid');
  check('webhook/verificação repetidos são idempotentes', paid2.data?.already_processed === true && subPaid2?.current_period_end === endBefore && paidEvents === 1, JSON.stringify({ second: paid2.data, endBefore, endAfter: subPaid2?.current_period_end, paidEvents }));

  // ---------- gating com cobrança obrigatória ----------
  await admin.from('app_settings').upsert({ key: 'subscriptions_enforced', value: true }, { onConflict: 'key' });
  const gatedEnt = await gated.client.rpc('get_my_entitlements');
  check('aluno sem assinatura fica bloqueado quando cobrança obrigatória está ativa', gatedEnt.data?.enforced === true && gatedEnt.data?.features?.training === false && gatedEnt.data?.features?.nutrition === false, JSON.stringify(gatedEnt.data));
  const gatedTrain = await gated.client.rpc('get_my_training');
  check('get_my_training bloqueia aluno sem plano de treino', !gatedTrain.error && gatedTrain.data?.locked === true, gatedTrain.error?.message ?? JSON.stringify(gatedTrain.data));
  const gatedDiet = await gated.client.rpc('get_my_diet');
  check('get_my_diet bloqueia aluno sem plano de nutrição', !gatedDiet.error && gatedDiet.data?.locked === true, gatedDiet.error?.message ?? JSON.stringify(gatedDiet.data));
  const gatedExercises = await gated.client.from('exercises').select('id').eq('status', 'active').limit(2);
  check('RLS bloqueia biblioteca de exercícios para aluno sem o recurso', !gatedExercises.error && (gatedExercises.data ?? []).length === 0, `data=${JSON.stringify(gatedExercises.data)} error=${gatedExercises.error?.message}`);

  const entPaid = await student.client.rpc('get_my_entitlements');
  check('aluno com plano ativo recebe somente os recursos contratados', entPaid.data?.enforced === true && entPaid.data?.status === 'active' && entPaid.data?.features?.training === true && entPaid.data?.features?.nutrition === true && entPaid.data?.features?.exercise_library === false && entPaid.data?.features?.community === false, JSON.stringify(entPaid.data));
  const paidTrain = await student.client.rpc('get_my_training');
  check('treinamento liberado para plano com training', !paidTrain.error && paidTrain.data?.locked === false, paidTrain.error?.message);
  const paidDiet = await student.client.rpc('get_my_diet');
  check('nutrição liberada para plano com nutrition', !paidDiet.error && paidDiet.data?.locked === false && paidDiet.data?.has_diet === true, paidDiet.error?.message ?? JSON.stringify(paidDiet.data).slice(0, 160));
  const paidExercises = await student.client.from('exercises').select('id').eq('status', 'active').limit(2);
  check('RLS bloqueia biblioteca para plano sem exercise_library', !paidExercises.error && (paidExercises.data ?? []).length === 0, `data=${JSON.stringify(paidExercises.data)} error=${paidExercises.error?.message}`);
  const paidMeasurement = await student.client.from('body_measurements').insert({ student_id: studentId, measured_at: '2026-12-29', weight_kg: 80 });
  check('RLS bloqueia novo registro de evolução sem o recurso', Boolean(paidMeasurement.error), 'insert deveria ser negado');

  // expira a assinatura e verifica manutenção de conta/histórico
  await admin.from('subscriptions').update({ status: 'expired' }).eq('id', subId);
  const entExpired = await student.client.rpc('get_my_entitlements');
  check('assinatura expirada remove recursos, mantendo a conta ativa', entExpired.data?.enforced === true && entExpired.data?.status === 'expired' && entExpired.data?.features?.training === false && entExpired.data?.active === true, JSON.stringify(entExpired.data));
  const expiredDiet = await student.client.rpc('get_my_diet');
  check('dieta bloqueada após expirar', expiredDiet.data?.locked === true, JSON.stringify(expiredDiet.data));
  const historySessions = await student.client.from('workout_sessions').select('id').eq('student_id', studentId).limit(1);
  check('histórico de sessões continua legível após expirar', !historySessions.error, historySessions.error?.message);
  const ownProfile = await student.client.from('profiles').select('id, full_name').eq('id', studentId).maybeSingle();
  check('conta/perfil essenciais continuam disponíveis após expirar', !ownProfile.error && ownProfile.data?.id === studentId, ownProfile.error?.message);
} catch (error) {
  check('execução do teste de integração sem exceção', false, error instanceof Error ? error.message : String(error));
} finally {
  // ---------- limpeza e restauração ----------
  try {
    if (planId) { await admin.from('diet_assignments').delete().eq('plan_id', planId); await admin.from('diet_plans').delete().eq('id', planId); }
    if (subId) { await admin.from('subscription_events').delete().eq('subscription_id', subId); await admin.from('subscription_payments').delete().eq('subscription_id', subId); await admin.from('subscriptions').delete().eq('id', subId); }
    if (subPlanId) await admin.from('subscription_plans').delete().eq('id', subPlanId);
    for (const uid of createdUserIds) await admin.from('notifications').delete().eq('user_id', uid);
    for (const uid of createdUserIds) await admin.auth.admin.deleteUser(uid).catch(() => undefined);
    if (hadOriginalEnforced) await admin.from('app_settings').upsert({ key: 'subscriptions_enforced', value: originalEnforced }, { onConflict: 'key' });
    else await admin.from('app_settings').delete().eq('key', 'subscriptions_enforced');
  } catch (cleanupError) { console.error('Aviso: falha na limpeza:', cleanupError instanceof Error ? cleanupError.message : cleanupError); }
  const failed = results.filter((r) => !r.ok);
  console.log(`\nResumo: ${results.length - failed.length}/${results.length} verificações passaram.`);
  if (failed.length) { console.log('Falhas:'); for (const f of failed) console.log(`- ${f.name}: ${f.detail}`); process.exitCode = 1; }
}
