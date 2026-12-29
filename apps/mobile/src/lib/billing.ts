import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { parseEntitlements, type Entitlements } from '@vetor/core';
import { supabase } from './supabase';

const entitlementCacheKey = (userId: string) => `limove.entitlements.${userId}`;

export function apiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_URL ?? process.env.EXPO_PUBLIC_ADMIN_URL ?? '').trim().replace(/\/+$/, '');
}

export async function getMyEntitlements(userId?: string | null): Promise<Entitlements> {
  const { data, error } = await supabase.rpc('get_my_entitlements');
  if (!error) {
    const parsed = parseEntitlements(data);
    if (userId) await AsyncStorage.setItem(entitlementCacheKey(userId), JSON.stringify(parsed)).catch(() => {});
    return parsed;
  }
  const missing = error.code === 'PGRST202' || error.code === '42883' || /get_my_entitlements|does not exist|schema cache/i.test(error.message ?? '');
  if (missing) return parseEntitlements({ enforced: false, active: true, features: {} });
  if (userId) {
    const cached = await AsyncStorage.getItem(entitlementCacheKey(userId)).catch(() => null);
    if (cached) { try { return parseEntitlements(JSON.parse(cached)); } catch { /* cache inválido */ } }
  }
  return parseEntitlements({ enforced: false, active: true, features: {} });
}

export interface SubscriptionPlanRow {
  id: string; name: string; description: string | null; price_cents: number; periodicity: string; interval_months: number; trial_days: number;
  status: string; features: Record<string, boolean>; limits: Record<string, unknown> | null; sort_order: number;
}

export async function loadActivePlans(): Promise<SubscriptionPlanRow[]> {
  const { data, error } = await supabase.from('subscription_plans').select('id, name, description, price_cents, periodicity, interval_months, trial_days, status, features, limits, sort_order').eq('status', 'active').order('sort_order');
  if (error) return [];
  return (data ?? []) as SubscriptionPlanRow[];
}

export interface PaymentHistoryRow {
  id: string; order_nsu: string; amount_cents: number; paid_amount_cents: number | null; status: string; method: string | null;
  created_at: string; paid_at: string | null; checkout_url: string | null; subscription_id: string;
}

export async function loadMyPayments(userId: string): Promise<PaymentHistoryRow[]> {
  const { data, error } = await supabase.from('subscription_payments')
    .select('id, order_nsu, amount_cents, paid_amount_cents, status, method, created_at, paid_at, checkout_url, subscription_id')
    .eq('student_id', userId).order('created_at', { ascending: false }).limit(12);
  if (error) return [];
  return (data ?? []) as PaymentHistoryRow[];
}

export interface CheckoutResult { checkout_url: string; order_nsu: string; payment_id?: string; subscription_id?: string; reused?: boolean; }

function returnUrlForCheckout(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/assinatura`;
  try { return Linking.createURL('assinatura'); } catch { return 'limove://assinatura'; }
}

export async function startSubscriptionCheckout(planId: string): Promise<CheckoutResult> {
  const base = apiBaseUrl();
  if (!base) throw new Error('Checkout online indisponível neste ambiente: configure EXPO_PUBLIC_API_URL com a URL pública do painel LIMOVE (rotas /api/subscriptions).');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente para assinar.');
  let response: Response;
  try {
    response = await fetch(`${base}/api/subscriptions/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ plan_id: planId, return_url: returnUrlForCheckout() }) });
  } catch {
    throw new Error('Não foi possível falar com o servidor de assinaturas. Verifique sua conexão.');
  }
  const json = await response.json().catch(() => ({})) as CheckoutResult & { error?: string };
  if (!response.ok || !json.checkout_url) throw new Error(json.error ?? 'Não foi possível iniciar o checkout.');
  return json;
}

export async function openCheckoutUrl(url: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') { window.location.assign(url); return; }
  const result = await Linking.openURL(url).catch(() => null);
  if (!result) throw new Error('Não foi possível abrir o checkout no navegador.');
}

export interface VerifyPaymentResult { paid: boolean; error?: string; message?: string; already_processed?: boolean; pending_confirmation?: boolean; }

export async function verifySubscriptionPayment(payload: { order_nsu: string; transaction_nsu?: string; slug?: string }): Promise<VerifyPaymentResult> {
  const base = apiBaseUrl();
  if (!base) throw new Error('Confirmação online indisponível: configure EXPO_PUBLIC_API_URL.');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sessão expirada. Entre novamente.');
  let response: Response;
  try {
    response = await fetch(`${base}/api/subscriptions/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  } catch {
    throw new Error('Não foi possível falar com o servidor de assinaturas. Verifique sua conexão.');
  }
  const json = await response.json().catch(() => ({})) as VerifyPaymentResult;
  if (response.status === 202) return { ...json, paid: false, pending_confirmation: true };
  if (!response.ok) throw new Error(json.error ?? 'Não foi possível verificar o pagamento.');
  return json;
}
