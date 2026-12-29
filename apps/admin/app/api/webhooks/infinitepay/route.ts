import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { InfinitePayError, checkPayment } from '@/lib/infinitepay';

function clean(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }

// Webhook da InfinitePay. A documentação oficial informa que o webhook NÃO tem assinatura;
// portanto nunca liberamos acesso só pelo corpo recebido: sempre confirmamos o pagamento
// em /payment_check e usamos process_subscription_payment (idempotente) para ativar.
// Respondemos 200 após processar (ou quando já processado) e 400 para payload inválido
// ou pedido desconhecido, conforme recomendação da InfinitePay.
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, error: 'Payload inválido.' }, { status: 400 });

    const orderNsu = clean(body.order_nsu);
    if (!orderNsu) return NextResponse.json({ ok: false, error: 'order_nsu ausente.' }, { status: 400 });

    const admin = getSupabaseAdmin();
    const { data: payment, error: findError } = await admin.from('subscription_payments').select('*').eq('order_nsu', orderNsu).maybeSingle();
    if (findError) throw findError;
    if (!payment) return NextResponse.json({ ok: false, error: 'Pedido desconhecido.' }, { status: 400 });

    const slug = clean(body.invoice_slug) || clean(body.slug) || clean(payment.invoice_slug);
    const transactionNsu = clean(body.transaction_nsu) || clean(payment.transaction_nsu);
    const eventHint = clean(body.event).toLowerCase();
    const rawBody = body;

    // Eventos de estorno/cancelamento (caso o webhook elaborado seja configurado com esses eventos).
    if (eventHint === 'refunded' || eventHint === 'canceled') {
      if (eventHint === 'refunded' && !slug) return NextResponse.json({ ok: false, error: 'Dados do estorno incompletos.' }, { status: 400 });
      const { data, error } = await admin.rpc('process_subscription_payment', {
        p_order_nsu: orderNsu, p_paid: false, p_amount: payment.amount_cents, p_paid_amount: null,
        p_transaction_nsu: transactionNsu || null, p_invoice_slug: slug || null, p_capture_method: null,
        p_receipt_url: null, p_event: eventHint, p_raw: rawBody,
      });
      if (error) throw error;
      return NextResponse.json({ ok: true, result: data });
    }

    if (!slug || !transactionNsu) return NextResponse.json({ ok: false, error: 'Dados da transação ausentes.' }, { status: 400 });

    // Webhook simples (webhook_url) avisa apenas pagamentos aprovados. Confirmamos no servidor.
    let check;
    try {
      check = await checkPayment({ orderNsu, transactionNsu, slug });
    } catch (error) {
      if (error instanceof InfinitePayError) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      throw error;
    }
    if (!check.success || !check.paid) {
      // Ainda não confirmado: responde 400 para a InfinitePay tentar novamente mais tarde.
      return NextResponse.json({ ok: false, error: 'Pagamento ainda não confirmado na consulta.' }, { status: 400 });
    }

    const { data: processed, error: rpcError } = await admin.rpc('process_subscription_payment', {
      p_order_nsu: orderNsu, p_paid: true, p_amount: check.amount, p_paid_amount: check.paidAmount,
      p_transaction_nsu: transactionNsu, p_invoice_slug: slug, p_capture_method: check.captureMethod,
      p_receipt_url: clean(body.receipt_url) || null, p_event: 'paid', p_raw: { webhook: rawBody, check: check.raw },
    });
    if (rpcError) throw rpcError;
    return NextResponse.json({ ok: true, result: processed });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Erro interno no webhook.' }, { status: 500 });
  }
}
