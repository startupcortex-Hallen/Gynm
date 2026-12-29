import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { authenticateRequest, getSupabaseAdmin, safeReturnUrl } from '@/lib/supabase-admin';
import { InfinitePayError, createCheckoutLink, getInfinitePayConfig } from '@/lib/infinitepay';

function newOrderNsu(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(4).toString('hex').toUpperCase();
  return `LMP-${stamp}-${rand}`;
}

export async function POST(request: Request) {
  try {
    const auth = await authenticateRequest(request);
    if (!auth.data) return NextResponse.json({ error: auth.error }, { status: auth.status ?? 401 });
    const { user, client } = auth.data;

    const body = await request.json().catch(() => null) as { plan_id?: string; return_url?: string } | null;
    const planId = (body?.plan_id ?? '').trim();
    if (!planId) return NextResponse.json({ error: 'Informe o plano escolhido.' }, { status: 400 });

    const { data: profile } = await client.from('profiles').select('full_name, email, phone, status').eq('id', user.id).maybeSingle();
    if (!profile || profile.status !== 'active') return NextResponse.json({ error: 'Sua conta precisa estar ativa para assinar.' }, { status: 403 });

    const admin = getSupabaseAdmin();
    const { data: plan, error: planError } = await admin.from('subscription_plans').select('*').eq('id', planId).maybeSingle();
    if (planError) throw planError;
    if (!plan || plan.status !== 'active') return NextResponse.json({ error: 'Plano indisponível para contratação.' }, { status: 404 });
    if (!Number.isInteger(plan.price_cents) || plan.price_cents < 100) return NextResponse.json({ error: 'Plano com valor inválido. Fale com a administração.' }, { status: 400 });

    // Assinatura vigente (no máximo uma por aluno por índice único parcial).
    const { data: current } = await admin.from('subscriptions').select('*').eq('student_id', user.id).in('status', ['trialing', 'pending', 'active', 'past_due']).order('created_at', { ascending: false }).limit(1).maybeSingle();

    // Reaproveita um link pendente recente do mesmo plano para evitar cobranças duplicadas.
    if (current && current.plan_id === plan.id) {
      const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: reusable } = await admin.from('subscription_payments').select('id, order_nsu, checkout_url, created_at').eq('subscription_id', current.id).eq('plan_id', plan.id).eq('status', 'pending').not('checkout_url', 'is', null).gte('created_at', cutoff).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (reusable?.checkout_url) {
        return NextResponse.json({ checkout_url: reusable.checkout_url, order_nsu: reusable.order_nsu, payment_id: reusable.id, subscription_id: current.id, reused: true });
      }
    }

    let subscriptionId: string;
    if (current) {
      subscriptionId = current.id as string;
      if (current.status === 'pending' && current.plan_id !== plan.id) {
        await admin.from('subscriptions').update({ plan_id: plan.id, updated_at: new Date().toISOString() }).eq('id', subscriptionId);
      }
    } else {
      const { data: created, error: subError } = await admin.from('subscriptions').insert({ student_id: user.id, plan_id: plan.id, status: 'pending', notes: 'Checkout InfinitePay iniciado pelo aplicativo.', created_by: user.id }).select('id').single();
      if (subError) throw subError;
      subscriptionId = created.id as string;
    }

    const orderNsu = newOrderNsu();
    const { data: payment, error: payError } = await admin.from('subscription_payments').insert({ subscription_id: subscriptionId, student_id: user.id, plan_id: plan.id, order_nsu: orderNsu, amount_cents: plan.price_cents, status: 'pending' }).select('id').single();
    if (payError) throw payError;

    const cfg = getInfinitePayConfig();
    const requestOrigin = new URL(request.url).origin;
    const publicBase = cfg.appUrl ?? requestOrigin;
    const webhookUrl = cfg.webhookUrl ?? `${publicBase}/api/webhooks/infinitepay`;
    const redirectUrl = safeReturnUrl(body?.return_url, cfg.appUrl ? `${cfg.appUrl}/assinatura` : null);

    try {
      const result = await createCheckoutLink({
        orderNsu, amountCents: plan.price_cents, description: `LIMOVE - Plano ${plan.name}`,
        redirectUrl, webhookUrl,
        customer: { name: profile.full_name, email: profile.email, phone_number: profile.phone },
        expiresInDays: 7,
      });
      await admin.from('subscription_payments').update({ checkout_url: result.url, raw: result.raw, updated_at: new Date().toISOString() }).eq('id', payment.id);
      await admin.from('subscription_events').insert({ subscription_id: subscriptionId, payment_id: payment.id, event_type: 'checkout_created', payload: { plan_id: plan.id, amount_cents: plan.price_cents, order_nsu: orderNsu, checkout_url: result.url }, created_by: user.id });
      return NextResponse.json({ checkout_url: result.url, order_nsu: orderNsu, payment_id: payment.id, subscription_id: subscriptionId });
    } catch (error) {
      const message = error instanceof InfinitePayError ? error.message : 'Não foi possível criar o link de pagamento.';
      const code = error instanceof InfinitePayError ? error.code : 'checkout_error';
      const status = error instanceof InfinitePayError ? error.status : 502;
      await admin.from('subscription_payments').update({ status: 'failed', raw: { error: code, message }, updated_at: new Date().toISOString() }).eq('id', payment.id);
      await admin.from('subscription_events').insert({ subscription_id: subscriptionId, payment_id: payment.id, event_type: 'checkout_error', message: message.slice(0, 500), payload: { code }, created_by: user.id }).then(() => undefined, () => undefined);
      return NextResponse.json({ error: message, code }, { status });
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Erro interno ao iniciar o checkout.' }, { status: 500 });
  }
}
