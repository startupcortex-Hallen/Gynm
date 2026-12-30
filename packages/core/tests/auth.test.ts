import { describe, expect, it } from 'vitest';
import { authErrorMessage, isDuplicateSignup } from '../src';

describe('Autenticação — mensagens de erro e cadastro', () => {
  it('traduz credenciais inválidas', () => {
    expect(authErrorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 }, 'login')).toMatch(/E-mail ou senha inválidos/);
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toMatch(/E-mail ou senha inválidos/);
  });

  it('traduz e-mail não confirmado de forma diferente no login e no cadastro', () => {
    expect(authErrorMessage({ code: 'email_not_confirmed', message: 'Email not confirmed' }, 'login')).toMatch(/não foi confirmado/);
    expect(authErrorMessage({ code: 'email_not_confirmed', message: 'Email not confirmed' }, 'signup')).toMatch(/Conta criada/);
  });

  it('traduz e-mail já cadastrado, senha fraca, limite de tentativas e bloqueio', () => {
    expect(authErrorMessage({ code: 'user_already_exists', message: 'User already registered' }, 'signup')).toMatch(/Já existe uma conta/);
    expect(authErrorMessage({ message: 'User already registered' }, 'signup')).toMatch(/Já existe uma conta/);
    expect(authErrorMessage({ code: 'weak_password', message: 'Password should be at least 6 characters' }, 'signup')).toMatch(/senha é muito fraca/);
    expect(authErrorMessage({ code: 'over_request_rate_limit', status: 429 }, 'login')).toMatch(/Muitas tentativas/);
    expect(authErrorMessage({ code: 'user_banned', message: 'User is banned' }, 'login')).toMatch(/bloqueada/);
  });

  it('traduz falhas de rede e erros desconhecidos sem confundir com credenciais', () => {
    const network = authErrorMessage(new TypeError('Network request failed'), 'login');
    expect(network).toMatch(/Sem conexão/);
    expect(network).not.toMatch(/inválidos/);
    expect(authErrorMessage({ message: 'Failed to fetch' }, 'login')).toMatch(/Sem conexão/);
    expect(authErrorMessage({ status: 503 }, 'signup')).toMatch(/instável/);
    expect(authErrorMessage({ message: 'algo inesperado' }, 'signup')).toMatch(/Não foi possível criar sua conta/);
    expect(authErrorMessage(null, 'reset')).toMatch(/Não foi possível enviar o e-mail/);
  });

  it('detecta usuário fantasma de cadastro duplicado', () => {
    expect(isDuplicateSignup({ identities: [] })).toBe(true);
    expect(isDuplicateSignup({ identities: [{ id: '1' }] })).toBe(false);
    expect(isDuplicateSignup(null)).toBe(false);
    expect(isDuplicateSignup({})).toBe(false);
  });
});
