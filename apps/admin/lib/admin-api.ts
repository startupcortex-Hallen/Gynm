import { supabase } from './supabase';

export interface CreateUserResult { user_id?: string; email?: string; role?: string; error?: string; }

export interface CreateUserPayload {
  email: string; password: string; full_name: string; phone?: string | null; role: 'student' | 'coach' | 'nutritionist';
  professional_registration?: string; council?: string; registration_uf?: string; specialty?: string; verification_status?: 'pending' | 'verified';
}

export async function adminCreateUser(payload: CreateUserPayload): Promise<CreateUserResult> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  const response = await fetch('/api/admin/create-user', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  const json = await response.json().catch(() => ({})) as CreateUserResult;
  if (!response.ok) throw new Error(json.error ?? 'Não foi possível criar a conta.');
  return json;
}

export async function setAccountStatus(userId: string, status: 'active' | 'suspended' | 'archived', reason?: string | null): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  const response = await fetch('/api/admin/set-account-status', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ user_id: userId, status, reason: reason ?? null }) });
  const json = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(json.error ?? 'Não foi possível alterar o status da conta.');
}
