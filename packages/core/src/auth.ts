export interface AuthErrorLike {
  message?: string | null;
  code?: string | null;
  status?: number | null;
  name?: string | null;
}

export type AuthContextKind = 'login' | 'signup' | 'reset';

const NETWORK_RE = /(network|fetch|timeout|timed out|failed to fetch|load failed|econn|enotfound|offline)/i;

/**
 * Traduz erros do Supabase Auth (GoTrue) em mensagens claras em pt-BR para
 * login, cadastro e recuperação de senha — para todos os tipos de conta
 * (aluno, personal, nutricionista e proprietária).
 */
export function authErrorMessage(error: unknown, context: AuthContextKind = 'login'): string {
  const fallback = context === 'signup' ? 'Não foi possível criar sua conta agora. Tente novamente.'
    : context === 'reset' ? 'Não foi possível enviar o e-mail agora. Tente novamente em instantes.'
      : 'Não foi possível entrar agora. Tente novamente.';
  if (!error) return fallback;
  const err = error as AuthErrorLike;
  const message = String(err.message ?? (typeof error === 'string' ? error : '')).toLowerCase();
  const code = String(err.code ?? '').toLowerCase();
  const status = typeof err.status === 'number' ? err.status : null;
  const has = (needle: string) => code === needle || code.includes(needle) || message.includes(needle);

  if (err.name === 'TypeError' || NETWORK_RE.test(message) || status === 0) {
    return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
  }
  if (has('invalid_credentials') || has('invalid login') || has('invalid grant') || has('invalid_grant')) {
    return 'E-mail ou senha inválidos. Confira os dados e tente novamente.';
  }
  if (has('email_not_confirmed') || has('email not confirmed')) {
    return context === 'signup'
      ? 'Conta criada! Confirme seu e-mail para entrar.'
      : 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada e tente novamente.';
  }
  if (has('user_already_exists') || has('email_exists') || has('already registered') || has('already been registered') || has('user already exists')) {
    return 'Já existe uma conta com este e-mail. Faça login ou recupere a senha.';
  }
  if (has('weak_password') || has('password is too weak') || has('password should be at least') || has('password should contain')) {
    return 'A senha é muito fraca. Use pelo menos 8 caracteres, combinando letras e números.';
  }
  if (has('over_request_rate_limit') || has('rate limit') || has('too many requests') || status === 429) {
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';
  }
  if (has('over_email_send_rate_limit')) {
    return 'Aguarde alguns minutos antes de solicitar outro e-mail.';
  }
  if (has('signup_disabled') || has('signups not allowed')) {
    return 'O cadastro de novas contas está desativado no momento.';
  }
  if (has('user_banned') || has('banned')) {
    return 'Esta conta está bloqueada. Fale com a administração.';
  }
  if (has('email_address_invalid') || has('invalid email') || has('unable to validate email')) {
    return 'Informe um e-mail válido.';
  }
  if (has('validation_failed')) {
    return context === 'signup' ? 'Revise os dados informados e tente novamente.' : 'Dados inválidos. Confira o e-mail e a senha.';
  }
  if (status != null && status >= 500) {
    return 'O serviço de autenticação está instável. Tente novamente em instantes.';
  }
  return fallback;
}

/** Detecta e-mail já cadastrado quando o GoTrue devolve um usuário "fantasma" sem identidades. */
export function isDuplicateSignup(user: { identities?: unknown[] | null } | null | undefined): boolean {
  return Array.isArray(user?.identities) && user.identities.length === 0;
}
