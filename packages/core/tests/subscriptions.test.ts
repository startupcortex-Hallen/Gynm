import { describe, expect, it } from 'vitest';
import { EMPTY_ENTITLEMENTS, FEATURE_KEYS, FEATURE_LABELS, SUBSCRIPTION_STATUS_LABELS, canUseFeature, formatBRL, intervalMonthsForPeriodicity, isSubscriptionCurrent, parseEntitlements, parsePriceToCents, periodicityLabel } from '../src';

describe('Assinaturas e recursos', () => {
  it('lista os seis recursos independentes com rótulos', () => {
    expect(FEATURE_KEYS).toEqual(['training', 'nutrition', 'exercise_library', 'evolution', 'community', 'challenges']);
    for (const key of FEATURE_KEYS) expect(FEATURE_LABELS[key].label.length).toBeGreaterThan(2);
  });

  it('formata valores em reais e converte preço digitado', () => {
    expect(formatBRL(12990)).toMatch(/129,90/);
    expect(parsePriceToCents('129,90')).toBe(12990);
    expect(parsePriceToCents('R$ 1.234,56')).toBe(123456);
    expect(parsePriceToCents('0,50')).toBeNull();
    expect(parsePriceToCents('abc')).toBeNull();
  });

  it('associa periodicidade e meses', () => {
    expect(periodicityLabel('quarterly')).toBe('Trimestral');
    expect(intervalMonthsForPeriodicity('yearly')).toBe(12);
    expect(intervalMonthsForPeriodicity('desconhecida')).toBe(1);
  });

  it('normaliza entitlements sem dados e libera tudo quando não há cobrança obrigatória', () => {
    const off = parseEntitlements({ enforced: false, active: true, features: {} });
    expect(off.enforced).toBe(false);
    expect(FEATURE_KEYS.every((key) => off.features[key])).toBe(true);
    expect(canUseFeature(off, 'nutrition')).toBe(true);

    const missing = parseEntitlements(null);
    expect(missing.status).toBe('none');
    expect(FEATURE_KEYS.every((key) => missing.features[key] === false)).toBe(true);
    expect(canUseFeature(EMPTY_ENTITLEMENTS, 'training')).toBe(false);
  });

  it('respeita somente os recursos liberados pelo plano quando a cobrança está ativa', () => {
    const ent = parseEntitlements({
      enforced: true, active: true, has_subscription: true, status: 'active',
      features: { training: true, nutrition: false, exercise_library: true, evolution: true, community: false, challenges: false },
      plan: { id: 'p1', name: 'Treino', price_cents: 4990, periodicity: 'monthly', interval_months: 1 },
      current_period_end: '2999-01-01T00:00:00Z',
    });
    expect(ent.plan?.name).toBe('Treino');
    expect(canUseFeature(ent, 'training')).toBe(true);
    expect(canUseFeature(ent, 'nutrition')).toBe(false);
    expect(canUseFeature(ent, 'community')).toBe(false);
    expect(ent.status).toBe('active');
    expect(SUBSCRIPTION_STATUS_LABELS[ent.status]).toBe('Ativa');
  });

  it('reconhece assinatura vigente, teste e expiração', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    expect(isSubscriptionCurrent('active', '2026-06-02T00:00:00Z', now)).toBe(true);
    expect(isSubscriptionCurrent('active', '2026-05-31T00:00:00Z', now)).toBe(false);
    expect(isSubscriptionCurrent('trialing', null, now)).toBe(true);
    expect(isSubscriptionCurrent('past_due', '2026-06-10T00:00:00Z', now)).toBe(true);
    expect(isSubscriptionCurrent('pending', null, now)).toBe(false);
    expect(isSubscriptionCurrent('expired', '2999-01-01T00:00:00Z', now)).toBe(false);
  });
});
