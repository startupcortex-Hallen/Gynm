import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.MOBILE_URL ?? 'http://localhost:8085';
for (const f of ['.env', '.env.local', '.env.e2e.local']) {
  try { for (const l of (await readFile(f, 'utf8')).split(/\r?\n/)) { const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, ''); } } catch { /* opcional */ }
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_PASSWORD;
const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
const stamp = Date.now();
const email = `aluno.signup.${stamp}@vetor.test`;
const fullName = `Aluno Signup ${String(stamp).slice(-5)}`;
const password = `Signup${String(stamp).slice(-7)}#Lv`;

let failures = 0;
function check(label, ok, detail = '') { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`); if (!ok) failures += 1; const shot = label; }
let newUserId = null;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));
const shot = async (name) => { await mkdir('docs/evidence', { recursive: true }); await page.screenshot({ path: `docs/evidence/${name}` }); };

try {
  // 1) Cadastro pela tela do app
  await page.goto(`${BASE}/cadastro`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('Como você quer ser chamado').fill(fullName);
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Crie uma senha').fill(password);
  await page.getByPlaceholder('Repita a senha').fill(password);
  await page.getByRole('button', { name: 'Criar minha conta' }).click();

  // 2) Login automático: deve cair direto na configuração inicial (sem tela de login)
  await page.getByText('CONFIGURAÇÃO INICIAL').waitFor({ timeout: 30000 });
  check('App: cadastro autentica automaticamente e abre a configuração inicial', page.url().includes('/onboarding') || (await page.getByText('CONFIGURAÇÃO INICIAL').count()) > 0, page.url());
  const { data: { users } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const created = users.find((u) => u.email === email);
  newUserId = created?.id ?? null;
  check('Banco: conta criada e já confirmada (sem pendência de e-mail)', Boolean(newUserId && created?.email_confirmed_at), newUserId ?? '');
  await shot('auth-01-cadastro-auto-login.png');

  // 3) Persistência: recarregar mantém a sessão (equivalente a reabrir)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('CONFIGURAÇÃO INICIAL').waitFor({ timeout: 30000 });
  check('App: sessão persiste após recarregar/reabrir (continua logado)', !page.url().includes('/login'));

  // 4) Completa a anamnese inicial e chega na tela principal
  await page.getByText('Ganho de massa muscular').first().click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText(/Iniciante/).first().click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText('Academia completa').first().click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Concluir e começar' }).click();
  await page.getByText('Acesso rápido').first().waitFor({ timeout: 30000 });
  check('App: após concluir a anamnese vai para a tela principal (Início)', page.url().includes('/inicio'), page.url());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Acesso rápido').first().waitFor({ timeout: 30000 });
  check('App: reabrir na tela principal mantém o login', !page.url().includes('/login'));
  await shot('auth-02-login-persistente-inicio.png');

  // 5) Logout
  await page.goto(`${BASE}/perfil`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.getByText('APLICATIVO DO ALUNO').waitFor({ timeout: 30000 });
  check('App: logout retorna para o login', page.url().includes('/login'));

  // 6) Senha errada → erro de credenciais (não "verifique sua conexão")
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Sua senha').fill('SenhaErrada#999');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText(/E-mail ou senha inválidos/).waitFor({ timeout: 30000 });
  const wrongText = await page.locator('body').innerText();
  check('App: senha errada mostra "E-mail ou senha inválidos"', wrongText.includes('E-mail ou senha inválidos') && !wrongText.includes('Verifique sua conexão'));
  await shot('auth-03-senha-errada.png');

  // 7) Login com senha correta → tela principal
  await page.getByPlaceholder('Sua senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText('Acesso rápido').first().waitFor({ timeout: 30000 });
  check('App: login com senha correta entra na tela principal', page.url().includes('/inicio'), page.url());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Acesso rápido').first().waitFor({ timeout: 30000 });
  check('App: login persiste após fechar/reabrir', !page.url().includes('/login'));

  // 8) Cadastro duplicado: não cria conta nova e orienta login
  await page.goto(`${BASE}/perfil`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await page.getByText('APLICATIVO DO ALUNO').waitFor({ timeout: 30000 });
  await page.goto(`${BASE}/cadastro`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('Como você quer ser chamado').fill(`${fullName} B`);
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  await page.getByPlaceholder('Crie uma senha').fill(password);
  await page.getByPlaceholder('Repita a senha').fill(password);
  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await page.getByText(/Já existe uma conta com este e-mail/).waitFor({ timeout: 30000 });
  const { data: { users: afterDup } } = await svc.auth.admin.listUsers({ page: 1, perPage: 1000 });
  check('App: cadastro duplicado bloqueado com mensagem clara (sem duplicar conta)', afterDup.filter((u) => u.email === email).length === 1 && page.url().includes('/cadastro'));

  // 9) Outros tipos de login no app: proprietária cai na tela "Use o painel de gestão"
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('voce@exemplo.com').fill(ownerEmail.trim().toLowerCase());
  await page.getByPlaceholder('Sua senha').fill(ownerPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.getByText(/Use o painel de gestão/).first().waitFor({ timeout: 30000 });
  check('App: login da proprietária reconhecido e direcionado ao painel (bloqueio correto no app)', true);
  await shot('auth-04-proprietaria-no-app.png');

  if (consoleErrors.length) check('Sem erros de JavaScript no fluxo do app', false, consoleErrors.slice(0, 2).join(' | ')); else check('Sem erros de JavaScript no fluxo do app', true);
  console.log('\nConta de teste criada (será removida ao final):', email);
} catch (e) {
  check('Fluxo do app concluído', false, e instanceof Error ? e.message.split('\n')[0] : String(e));
  await page.screenshot({ path: 'C:/Users/Linhu/AppData/Local/Temp/opencode/mobile-auth-erro.png' }).catch(() => undefined);
} finally {
  await browser.close();
  if (newUserId) await svc.auth.admin.deleteUser(newUserId).catch(() => undefined);
}
console.log(failures === 0 ? '\nTodas as verificações de autenticação do app passaram.' : `\n${failures} verificação(ões) falharam.`);
process.exit(failures ? 1 : 0);
