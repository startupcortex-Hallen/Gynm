import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Header, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { FEATURE_KEYS, FEATURE_LABELS, PAYMENT_STATUS_LABELS, SUBSCRIPTION_STATUS_LABELS, canUseFeature, formatBRL, formatDate, formatDateTime, periodicityLabel } from '@vetor/core';
import { useEntitlements } from '@/lib/use-entitlements';
import { apiBaseUrl, loadActivePlans, loadMyPayments, openCheckoutUrl, startSubscriptionCheckout, verifySubscriptionPayment, type PaymentHistoryRow, type SubscriptionPlanRow } from '@/lib/billing';

type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info';
function statusTone(status: string): Tone {
  if (status === 'active' || status === 'trialing' || status === 'paid') return 'success';
  if (status === 'pending' || status === 'past_due') return 'warning';
  if (status === 'canceled' || status === 'expired' || status === 'failed' || status === 'refunded') return 'error';
  return 'neutral';
}

export default function SubscriptionScreen() {
  const { user, profile } = useAuth(); const { tokens: t, radius } = useTheme(); const router = useRouter();
  const params = useLocalSearchParams<{ order_nsu?: string; transaction_nsu?: string; slug?: string }>();
  const { entitlements, loading: entLoading, refresh: refreshEntitlements } = useEntitlements();
  const [plans, setPlans] = useState<SubscriptionPlanRow[]>([]); const [payments, setPayments] = useState<PaymentHistoryRow[]>([]);
  const [loading, setLoading] = useState(true); const [busyPlan, setBusyPlan] = useState<string | null>(null); const [verifying, setVerifying] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'info' | 'warning' | 'error'; text: string } | null>(null);
  const handledReturn = useRef(false);

  const load = useCallback(async (showSpinner = true) => {
    if (!user) return; if (showSpinner) setLoading(true);
    const [planRows, paymentRows] = await Promise.all([loadActivePlans(), loadMyPayments(user.id)]);
    setPlans(planRows); setPayments(paymentRows);
    await refreshEntitlements().catch(() => undefined);
    setLoading(false);
  }, [user, refreshEntitlements]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const handleVerify = useCallback(async (payload: { order_nsu: string; transaction_nsu?: string; slug?: string }, orderKey: string, silent = false) => {
    setVerifying(orderKey);
    if (!silent) setMessage(null);
    try {
      const result = await verifySubscriptionPayment(payload);
      if (result.paid) {
        setMessage({ tone: 'success', text: result.already_processed ? 'Este pagamento já estava confirmado e o plano está liberado.' : 'Pagamento confirmado no servidor! Seu plano foi ativado.' });
        await load(false);
      } else if (result.pending_confirmation) {
        setMessage({ tone: 'info', text: result.error ?? result.message ?? 'Pagamento ainda não confirmado. Aguarde alguns instantes e verifique novamente.' });
      } else {
        setMessage({ tone: 'warning', text: result.message ?? result.error ?? 'O pagamento ainda não foi aprovado pela InfinitePay.' });
      }
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não foi possível verificar o pagamento.' });
    } finally { setVerifying(null); }
  }, [load]);

  // Retorno do checkout InfinitePay: a URL de retorno traz order_nsu, transaction_nsu e slug.
  // Mesmo aqui, a confirmação é feita no servidor via /payment_check.
  useEffect(() => {
    const order = typeof params.order_nsu === 'string' ? params.order_nsu : '';
    const txn = typeof params.transaction_nsu === 'string' ? params.transaction_nsu : '';
    const slug = typeof params.slug === 'string' ? params.slug : '';
    if (!order || !txn || !slug || handledReturn.current) return;
    handledReturn.current = true;
    void handleVerify({ order_nsu: order, transaction_nsu: txn, slug }, order, true).then(() => load(false));
  }, [params.order_nsu, params.transaction_nsu, params.slug, handleVerify, load]);

  const subscribe = async (plan: SubscriptionPlanRow) => {
    if (busyPlan) return; setBusyPlan(plan.id); setMessage(null);
    try {
      const result = await startSubscriptionCheckout(plan.id);
      setMessage({ tone: 'info', text: result.reused ? 'Você já tem um checkout pendente para este plano. Abrimos o mesmo link para evitar cobrança duplicada.' : 'Checkout criado. Conclua o pagamento na InfinitePay; a liberação acontece após a confirmação no servidor.' });
      await openCheckoutUrl(result.checkout_url);
      if (user) setPayments(await loadMyPayments(user.id));
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não foi possível iniciar o checkout.' });
    } finally { setBusyPlan(null); }
  };

  const pendingPayments = payments.filter((p) => p.status === 'pending');
  const status = entitlements?.status ?? 'none';
  const hasActive = status === 'active' || status === 'trialing' || (status === 'past_due' && Boolean(entitlements?.current_period_end));
  const checkoutConfigured = Boolean(apiBaseUrl());

  return (
    <Screen>
      <Header title="Assinatura" subtitle="Seu plano, recursos liberados e pagamentos" onBack={() => router.back()} />

      {!checkoutConfigured ? <AlertBanner tone="warning">Checkout online não configurado neste ambiente. Defina EXPO_PUBLIC_API_URL com a URL pública do painel LIMOVE para habilitar o pagamento pela InfinitePay.</AlertBanner> : null}
      {message ? <AlertBanner tone={message.tone}>{message.text}</AlertBanner> : null}

      {loading || entLoading ? (
        <>
          <Skeleton height={150} radius={radius.lg} />
          <Skeleton height={190} radius={radius.lg} />
        </>
      ) : (
        <>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="card-outline" size={22} color={t.onPrimaryContainer} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Sua assinatura</Text>
                  <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }} numberOfLines={1}>{entitlements?.is_owner ? 'Acesso da proprietária' : entitlements?.plan?.name ?? 'Sem assinatura'}</Text>
                </View>
              </View>
              <Badge label={entitlements?.is_owner ? 'Proprietária' : (SUBSCRIPTION_STATUS_LABELS[status] ?? status)} tone={entitlements?.is_owner ? 'primary' : statusTone(status)} />
            </View>
            {entitlements?.plan ? (
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>
                {entitlements.plan.price_cents != null ? `${formatBRL(entitlements.plan.price_cents)} · ${periodicityLabel(entitlements.plan.periodicity)}` : ''}
                {entitlements.trial_ends_at ? ` · Teste até ${formatDate(entitlements.trial_ends_at)}` : entitlements.current_period_end ? ` · Válida até ${formatDateTime(entitlements.current_period_end)}` : ''}
              </Text>
            ) : null}
            {entitlements?.cancel_at_period_end ? <AlertBanner tone="warning">Renovação cancelada: você mantém o acesso até o fim do período atual. Depois a assinatura expira e a conta continua com seu histórico.</AlertBanner> : null}
            {status === 'past_due' ? <AlertBanner tone="warning">Pagamento em atraso. Regularize para manter o acesso após o fim do período atual.</AlertBanner> : null}
            {status === 'pending' ? <AlertBanner tone="info">Existe um pagamento aguardando confirmação. Se você já pagou, use “Verificar pagamento” abaixo.</AlertBanner> : null}
            {status === 'expired' || status === 'canceled' ? <AlertBanner tone="info">Sua assinatura não está ativa. Sua conta e seu histórico continuam disponíveis; escolha um plano para reativar os recursos.</AlertBanner> : null}
            {entitlements && !entitlements.enforced ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted, lineHeight: 17 }}>A cobrança obrigatória ainda não foi ativada pela administração. Assinaturas contratadas já ficam registradas e valem quando a exigência for ligada.</Text> : null}
          </Card>

          {entitlements && (entitlements.enforced || entitlements.has_subscription) ? (
            <Card style={{ gap: 10 }}>
              <SectionTitle title="Recursos do seu plano" />
              <View style={{ gap: 8 }}>
                {FEATURE_KEYS.map((key) => {
                  const allowed = canUseFeature(entitlements, key);
                  return (
                    <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
                      <Ionicons name={allowed ? 'checkmark-circle' : 'lock-closed-outline'} size={18} color={allowed ? t.success : t.textMuted} style={{ marginTop: 1 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13.5, color: allowed ? t.textPrimary : t.textMuted }}>{FEATURE_LABELS[key].label}</Text>
                        <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted, lineHeight: 17 }}>{FEATURE_LABELS[key].description}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </Card>
          ) : null}

          <View style={{ gap: 10 }}>
            <SectionTitle title="Planos disponíveis" />
            {plans.length === 0 ? (
              <Card><EmptyState icon="pricetags-outline" title="Nenhum plano disponível" description="A administração ainda não publicou planos ativos. Fale com a equipe LIMOVE para saber mais." /></Card>
            ) : plans.map((plan) => {
              const isCurrent = entitlements?.plan?.id === plan.id && hasActive;
              const enabled = FEATURE_KEYS.filter((k) => plan.features?.[k]);
              return (
                <Card key={plan.id} style={{ gap: 12, ...(isCurrent ? { borderColor: t.primary, borderWidth: 2 } : {}) }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 19, color: t.textPrimary }}>{plan.name}</Text>
                      {plan.description ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>{plan.description}</Text> : null}
                    </View>
                    {isCurrent ? <Badge label="Seu plano" tone="primary" /> : null}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 27, color: t.textPrimary }}>{formatBRL(plan.price_cents)}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>/ {periodicityLabel(plan.periodicity)} · acesso por {plan.interval_months} {plan.interval_months === 1 ? 'mês' : 'meses'}{plan.trial_days > 0 ? ` · ${plan.trial_days} dias de teste` : ''}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {enabled.length === 0 ? <Badge label="Sem recursos definidos" tone="neutral" /> : enabled.map((k) => <Badge key={k} label={FEATURE_LABELS[k].label} tone="info" />)}
                  </View>
                  <Button title={busyPlan === plan.id ? 'Abrindo checkout…' : isCurrent ? 'Renovar com InfinitePay' : 'Assinar com InfinitePay'} icon="open-outline" loading={busyPlan === plan.id} disabled={Boolean(busyPlan)} onPress={() => void subscribe(plan)} full />
                </Card>
              );
            })}
          </View>

          {pendingPayments.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionTitle title="Pagamentos aguardando confirmação" />
              {pendingPayments.map((payment) => (
                <Card key={payment.id} style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{formatBRL(payment.amount_cents)} · pedido {payment.order_nsu}</Text>
                      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>Criado em {formatDateTime(payment.created_at)}</Text>
                    </View>
                    <Badge label={PAYMENT_STATUS_LABELS[payment.status] ?? payment.status} tone="warning" />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {payment.checkout_url ? <Button title="Abrir checkout" variant="secondary" small style={{ flex: 1 }} onPress={() => void openCheckoutUrl(payment.checkout_url as string).catch((e: unknown) => setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não foi possível abrir o checkout.' }))} /> : null}
                    <Button title="Verificar pagamento" small icon="refresh-outline" loading={verifying === payment.order_nsu} style={{ flex: 1 }} onPress={() => void handleVerify({ order_nsu: payment.order_nsu }, payment.order_nsu)} />
                  </View>
                  <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted, lineHeight: 17 }}>A confirmação depende do servidor consultando a InfinitePay. Se você acabou de pagar, aguarde alguns segundos e verifique novamente ou abra o retorno do checkout.</Text>
                </Card>
              ))}
            </View>
          ) : null}

          {payments.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionTitle title="Histórico de pagamentos" />
              {payments.map((payment) => (
                <Card key={payment.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: payment.status === 'paid' ? t.successContainer : t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={payment.status === 'paid' ? 'checkmark' : 'receipt-outline'} size={18} color={payment.status === 'paid' ? t.onSuccessContainer : t.textSecondary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13.5, color: t.textPrimary }}>{formatBRL(payment.paid_amount_cents ?? payment.amount_cents)} · {PAYMENT_STATUS_LABELS[payment.status] ?? payment.status}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{payment.paid_at ? `Pago em ${formatDateTime(payment.paid_at)}` : `Pedido ${payment.order_nsu} · ${formatDateTime(payment.created_at)}`}{payment.method ? ` · ${payment.method === 'pix' ? 'Pix' : payment.method === 'credit_card' ? 'Cartão' : payment.method}` : ''}</Text>
                  </View>
                </Card>
              ))}
            </View>
          ) : null}

          <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 12, flexDirection: 'row', gap: 9 }}>
            <Ionicons name="information-circle-outline" size={18} color={t.primary} />
            <Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>
              O pagamento é processado pela InfinitePay e a liberação é confirmada no servidor (nunca apenas pelo retorno visual do checkout). A API do Checkout Integrado não possui cobrança recorrente automática: ao fim do período, a renovação é feita por uma nova cobrança.
              {profile?.email ? ` Recibo e comunicações usam o e-mail ${profile.email}.` : ''}
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}
