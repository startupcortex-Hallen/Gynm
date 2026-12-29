import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

function envConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  return { url, publicKey, serviceKey };
}

export function getSupabaseAdmin(): SupabaseClient {
  const { url, serviceKey } = envConfig();
  if (!url || !serviceKey) throw new Error('Supabase não configurado no servidor (URL e chave de serviço são obrigatórias).');
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface AuthedRequest { user: User; client: SupabaseClient; token: string; roles: string[]; }

export async function authenticateRequest(request: Request): Promise<{ data?: AuthedRequest; error?: string; status?: number }> {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return { error: 'Autenticação obrigatória.', status: 401 };
  const { url, publicKey } = envConfig();
  if (!url || !publicKey) return { error: 'Supabase não configurado no servidor.', status: 500 };
  const client = createClient(url, publicKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return { error: 'Sessão inválida ou expirada.', status: 401 };
  const { data: roleRows } = await client.from('user_roles').select('role').eq('user_id', data.user.id);
  const roles = ((roleRows ?? []) as Array<{ role: string }>).map((r) => r.role);
  return { data: { user: data.user, client, token, roles } };
}

export function safeReturnUrl(value: unknown, fallback: string | null): string | null {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  try {
    const parsed = new URL(value);
    const scheme = parsed.protocol.replace(':', '').toLowerCase();
    const allowedSchemes = ['http', 'https', 'limove', 'vetor', 'exp', 'exps'];
    if (!allowedSchemes.includes(scheme)) return fallback;
    if (scheme === 'http' && process.env.NODE_ENV === 'production' && !/^(localhost|127\.0\.0\.1|10\.0\.2\.2)$/i.test(parsed.hostname)) return fallback;
    return parsed.toString();
  } catch {
    return fallback;
  }
}
