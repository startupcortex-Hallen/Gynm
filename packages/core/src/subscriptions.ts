export type SubscriptionStatus = 'trialing' | 'pending' | 'active' | 'past_due' | 'canceled' | 'expired';

export const FEATURE_KEYS = ['training', 'nutrition', 'exercise_library', 'evolution', 'community', 'challenges'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const FEATURE_LABELS: Record<FeatureKey, { label: string; description: string }> = {
  training: { label: 'Treinamento', description: 'Treinos personalizados, calendário, sessões e histórico de execução.' },
  nutrition: { label: 'Nutrição', description: 'Dieta atual, refeições, fotos, orientações e registro de refeições.' },
  exercise_library: { label: 'Biblioteca de exercícios', description: 'Catálogo de exercícios, aparelhos, métodos e mapa muscular.' },
  evolution: { label: 'Evolução', description: 'Medidas corporais, cardio, recordes e fotos privadas.' },
  community: { label: 'Comunidade', description: 'Publicações, curtidas, comentários e moderação.' },
  challenges: { label: 'Desafios', description: 'Desafios individuais e entre amigos.' },
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus | 'none', string> = {
  none: 'Sem assinatura',
  trialing: 'Teste em andamento',
  pending: 'Pagamento pendente',
  active: 'Ativa',
  past_due: 'Pagamento em atraso',
  canceled: 'Cancelada',
  expired: 'Expirada',
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  paid: 'Pago',
  failed: 'Falhou',
  canceled: 'Cancelado',
  refunded: 'Estornado',
  expired: 'Expirado',
};

export const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  pending: 'Aguardando verificação',
  verified: 'Verificado',
  rejected: 'Rejeitado',
  suspended: 'Suspenso',
};

export const BILLING_PERIODS = [
  { value: 'monthly', label: 'Mensal', months: 1 },
  { value: 'quarterly', label: 'Trimestral', months: 3 },
  { value: 'semiannual', label: 'Semestral', months: 6 },
  { value: 'yearly', label: 'Anual', months: 12 },
] as const;

export type BillingPeriodicity = (typeof BILLING_PERIODS)[number]['value'];

export function periodicityLabel(value: string | null | undefined): string {
  return BILLING_PERIODS.find((item) => item.value === value)?.label ?? value ?? 'Mensal';
}

export function intervalMonthsForPeriodicity(value: string | null | undefined): number {
  return BILLING_PERIODS.find((item) => item.value === value)?.months ?? 1;
}

export function formatBRL(cents: number | null | undefined): string {
  const value = typeof cents === 'number' && Number.isFinite(cents) ? cents / 100 : 0;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function parsePriceToCents(input: string): number | null {
  const clean = input.replace(/[^\d,.-]/g, '').trim();
  if (!clean) return null;
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 1) return null;
  return Math.round(value * 100);
}

export interface EntitlementPlan {
  id: string;
  name: string;
  description?: string | null;
  price_cents?: number;
  periodicity?: string;
  interval_months?: number;
  trial_days?: number;
  limits?: Record<string, unknown> | null;
}

export interface Entitlements {
  enforced: boolean;
  active: boolean;
  is_owner: boolean;
  is_nutritionist: boolean;
  has_subscription: boolean;
  status: SubscriptionStatus | 'none';
  features: Record<FeatureKey, boolean>;
  plan: EntitlementPlan | null;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
  cancel_at_period_end: boolean;
}

function allFeatures(value: boolean): Record<FeatureKey, boolean> {
  return FEATURE_KEYS.reduce((acc, key) => { acc[key] = value; return acc; }, {} as Record<FeatureKey, boolean>);
}

export const EMPTY_ENTITLEMENTS: Entitlements = {
  enforced: false, active: false, is_owner: false, is_nutritionist: false, has_subscription: false, status: 'none',
  features: allFeatures(false), plan: null, current_period_start: null, current_period_end: null, trial_ends_at: null, cancel_at_period_end: false,
};

const STATUSES: Array<SubscriptionStatus | 'none'> = ['none', 'trialing', 'pending', 'active', 'past_due', 'canceled', 'expired'];

/** Normaliza o JSON devolvido por get_my_entitlements, tolerando ambientes sem a migration. */
export function parseEntitlements(raw: unknown): Entitlements {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_ENTITLEMENTS, features: allFeatures(false) };
  const obj = raw as Record<string, unknown>;
  const rawFeatures = (obj.features && typeof obj.features === 'object' ? obj.features : {}) as Record<string, unknown>;
  const features = FEATURE_KEYS.reduce((acc, key) => {
    acc[key] = obj.enforced === false ? true : rawFeatures[key] === true;
    return acc;
  }, {} as Record<FeatureKey, boolean>);
  const status = typeof obj.status === 'string' && (STATUSES as string[]).includes(obj.status) ? (obj.status as SubscriptionStatus | 'none') : 'none';
  const planRaw = obj.plan && typeof obj.plan === 'object' ? (obj.plan as Record<string, unknown>) : null;
  return {
    enforced: obj.enforced === true,
    active: obj.active !== false,
    is_owner: obj.is_owner === true,
    is_nutritionist: obj.is_nutritionist === true,
    has_subscription: obj.has_subscription === true,
    status,
    features,
    plan: planRaw && typeof planRaw.id === 'string' ? {
      id: planRaw.id, name: String(planRaw.name ?? 'Plano'), description: (planRaw.description as string | null) ?? null,
      price_cents: typeof planRaw.price_cents === 'number' ? planRaw.price_cents : undefined,
      periodicity: typeof planRaw.periodicity === 'string' ? planRaw.periodicity : undefined,
      interval_months: typeof planRaw.interval_months === 'number' ? planRaw.interval_months : undefined,
      trial_days: typeof planRaw.trial_days === 'number' ? planRaw.trial_days : undefined,
      limits: (planRaw.limits as Record<string, unknown> | null) ?? null,
    } : null,
    current_period_start: typeof obj.current_period_start === 'string' ? obj.current_period_start : null,
    current_period_end: typeof obj.current_period_end === 'string' ? obj.current_period_end : null,
    trial_ends_at: typeof obj.trial_ends_at === 'string' ? obj.trial_ends_at : null,
    cancel_at_period_end: obj.cancel_at_period_end === true,
  };
}

export function canUseFeature(entitlements: Entitlements | null | undefined, feature: FeatureKey): boolean {
  if (!entitlements) return false;
  if (entitlements.is_owner) return true;
  return entitlements.features[feature] === true;
}

export function isSubscriptionCurrent(status: string | null | undefined, periodEnd: string | null | undefined, now: Date = new Date()): boolean {
  if (status === 'trialing') return true;
  if (status !== 'active' && status !== 'past_due') return false;
  if (!periodEnd) return true;
  const end = new Date(periodEnd).getTime();
  return Number.isFinite(end) && end > now.getTime();
}
