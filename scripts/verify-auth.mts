import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { authErrorMessage } from '@vetor/core';

for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const token = process.env.SUPABASE_ACCESS_TOKEN ?? '';
const ref = process.env.SUPABASE_PROJECT_REF ?? '';
const ownerEmail = process.env.E2E_OWNER_EMAIL ?? '';
const coachEmail = process.env.E2E_COACH_EMAIL ?? '';
const studentEmail = process.env.E2E_STUDENT_EMAIL ?? '';
const password = process.env.E2E_PASSWORD ?? '';
if (!url || !publishable || !service || !ownerEmail || !coachEmail || !studentEmail || !password) { console.error('Ambiente incompleto.'); process.exit(1); }

const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });
let failures = 0;
function check(label: string, ok: boolean, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; }
const client = () => createClient(url, publishable, { auth: { persistSession: false, autoRefreshToken: false } });

// 1) Configuração do projeto: cadastro com login imediato (sem confirmação por e-mail)
if (token && ref) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, { headers: { Authorization: `Bearer ${token}` } });
  const cfg = await res.json() as { mailer_autoconfirm?: boolean; external_email_enabled?: boolean; disable_signup?: boolean };
  check('Supabase Auth: confirmação de e-mail desativada (login automático no cadastro)', cfg.mailer_autoconfirm === true, `mailer_autoconfirm=${cfg.mailer_autoconfirm}`);
  check('Supabase Auth: cadastro por e-mail habilitado', cfg.external_email_enabled !== false && cfg.disable_signup !== true);
}
const { data: { users: before } } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
check('Contas existentes sem e-mail pendente de confirmação', before.filter((u) => !u.email_confirmed_at).length === 0, `${before.length} contas · ${before.filter((u) => !u.email_confirmed_at).length} pendentes`);
const halen = before.find((u) => u.email === 'halen.dejesus@icloud.com');
if (halen) check('Conta de aluno testada pelo usuário preservada e confirmada', Boolean(halen.email_confirmed_at), halen.email);

// 2) Cadastro de aluno: deve autenticar automaticamente (sessão imediata)
const stamp = Date.now();
const newEmail = `aluno.auth.${stamp}@vetor.test`;
const newPassword = `Auth${String(stamp).slice(-7)}#Lv`;
const su = client();
const signUp = await su.auth.signUp({ email: newEmail, password: newPassword, options: { data: { full_name: 'Aluno Auth Teste' } } });
check('Cadastro: Supabase devolve sessão imediata (login automático)', !signUp.error && Boolean(signUp.data.session?.access_token), signUp.error?.message ?? `user=${signUp.data.user?.id}`);
check('Cadastro: e-mail já confirmado automaticamente', Boolean(signUp.data.user?.email_confirmed_at));
const newUserId = signUp.data.user?.id ?? '';
let newUserCreated = false;
try {
  if (!newUserId) throw new Error('Sem user id');
  newUserCreated = true;
  const { data: createdProfile } = await admin.from('profiles').select('full_name, status, onboarding_completed, email').eq('id', newUserId).maybeSingle();
  const { data: createdRoles } = await admin.from('user_roles').select('role').eq('user_id', newUserId);
  check('Cadastro: profile criado pelo trigger (aluno ativo, anamnese pendente)', createdProfile?.status === 'active' && createdProfile?.onboarding_completed === false && createdProfile?.email === newEmail, JSON.stringify(createdProfile));
  check('Cadastro: papel student atribuído', (createdRoles ?? []).some((r) => r.role === 'student'));

  // 3) Tentativa de cadastro duplicado: sem segundo usuário e mensagem clara
  const dup = await client().auth.signUp({ email: newEmail, password: newPassword, options: { data: { full_name: 'Duplicado' } } });
  const dupMapped = authErrorMessage(dup.error ?? null, 'signup');
  const { data: { users: afterDup } } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const count = afterDup.filter((u) => u.email === newEmail).length;
  check('Cadastro duplicado bloqueado sem criar usuário extra', count === 1, `usuários com o e-mail=${count} · erro="${dup.error?.code ?? dup.error?.message ?? 'nenhum'}"`);
  check('Cadastro duplicado: mensagem amigável', dupMapped.includes('Já existe uma conta'), dupMapped);

  // 4) Persistência: sair e entrar novamente com clientes novos
  await su.auth.signOut({ scope: 'local' });
  const second = client();
  const signIn = await second.auth.signInWithPassword({ email: newEmail, password: newPassword });
  check('Login: entra com a senha cadastrada após sair', !signIn.error && signIn.data.user?.id === newUserId, signIn.error?.message);
  const sessionCheck = await second.auth.getSession();
  check('Sessão: access_token e refresh_token persistidos no cliente', Boolean(sessionCheck.data.session?.access_token && sessionCheck.data.session?.refresh_token));
  const refreshed = await second.auth.refreshSession();
  check('Sessão: refresh token renova a sessão (reabrir o app)', !refreshed.error && Boolean(refreshed.data.session?.access_token), refreshed.error?.message);
  await second.auth.signOut({ scope: 'local' });

  // 5) Senha errada: erro de credenciais, não de conexão
  const wrong = await client().auth.signInWithPassword({ email: newEmail, password: 'SenhaErrada#123' });
  const wrongMapped = authErrorMessage(wrong.error, 'login');
  check('Login com senha errada: mensagem de credenciais inválidas', Boolean(wrong.error) && wrongMapped.startsWith('E-mail ou senha inválidos'), wrongMapped);

  // 6) Outros tipos de login: proprietária, personal e aluno
  for (const [label, email] of [['proprietária', ownerEmail], ['personal trainer', coachEmail], ['aluno', studentEmail]] as const) {
    const c = client();
    const res = await c.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (res.error || !res.data.user) { check(`Login ${label}`, false, authErrorMessage(res.error, 'login')); continue; }
    const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', res.data.user.id);
    const roleList = (roles ?? []).map((r) => r.role);
    const expected = label === 'proprietária' ? 'owner' : label === 'personal trainer' ? 'coach' : 'student';
    check(`Login ${label} (painel/app conforme papel)`, roleList.includes(expected), `papéis=${roleList.join(',')}`);
    await c.auth.signOut({ scope: 'local' });
  }

  // 7) Nutricionista: conta criada pelo painel (email_confirm) e login
  const nutriEmail = `nutri.auth.${stamp}@vetor.test`;
  const created = await admin.auth.admin.createUser({ email: nutriEmail, password: newPassword, email_confirm: true, user_metadata: { full_name: 'Nutri Auth Teste' } });
  if (created.error || !created.data.user) check('Criação de nutricionista (admin)', false, created.error?.message);
  else {
    const uid = created.data.user.id;
    await admin.from('user_roles').delete().eq('user_id', uid).eq('role', 'student');
    await admin.from('user_roles').upsert({ user_id: uid, role: 'nutritionist' }, { onConflict: 'user_id,role' });
    await admin.from('nutritionist_profiles').upsert({ user_id: uid, professional_registration: 'CRN-0000', council: 'CRN', registration_uf: 'SP', verification_status: 'verified', verified_at: new Date().toISOString() }, { onConflict: 'user_id' });
    const c = client();
    const res = await c.auth.signInWithPassword({ email: nutriEmail, password: newPassword });
    const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', uid);
    check('Login nutricionista (conta criada pelo painel)', !res.error && (roles ?? []).some((r) => r.role === 'nutritionist'), res.error ? authErrorMessage(res.error, 'login') : 'papel=nutritionist');
    await c.auth.signOut({ scope: 'local' });
    await admin.auth.admin.deleteUser(uid);
  }
} finally {
  if (newUserCreated && newUserId) {
    await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
    const { data: leftover } = await admin.from('profiles').select('id').eq('id', newUserId).maybeSingle();
    check('Limpeza dos usuários temporários de teste', !leftover);
  }
}

console.log(failures === 0 ? '\nTodas as verificações de autenticação passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures ? 1 : 0);
