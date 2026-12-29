import { NextResponse } from 'next/server';
import { authenticateRequest, getSupabaseAdmin } from '@/lib/supabase-admin';
import { InfinitePayError, checkPayment } from '@/lib/infinitepay';

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Confirmação server-side de um pagamento. Pode ser chamada pelo aluno (dono do pedido)
// ou pela proprietária. Sempre consulta /payment_check antes de liberar a assinatura.
export async function POST(request: Request) {
  try {
    const auth = await authenticateRequest(request);
    if (!auth.data) return NextResponse.json({ error: auth.error }, { status: auth.status ?? 401 });
    const { user, roles } = auth.data;
    const isOwner = roles.includes('owner');

    const body = await request.json().catch(() => null) as { order_nsu?: string; transaction_nsu?: string; slug?: string } | null;
    const orderNsu = clean(body?.order_nsu);
    if (!orderNsu) return NextResponse.json({ error: 'Informe o número do pedido (order_nsu).' }, { status: 400 });

    const admin = getSupabaseAdmin();
    const { data: payment, error: findError } = await admin.from('subscription_payments').select('*').eq('order_nsu', orderNsu).maybeSingle();
    if (findError) throw findError;
    if (!payment) return NextResponse.json({ error: 'Pedido de pagamento não encontrado.' }, { status: 404 });
    if (payment.student_id !== user.id && !isOwner) return NextResponse.json({ error: 'Você não tem acesso a este pedido.' }, { status: 403 });
    if (payment.status === 'paid') return NextResponse.json({ paid: true, already_processed: true, order_nsu: orderNsu, payment_id: payment.id });

    const transactionNsu = clean(body?.transaction_nsu) || clean(payment.transaction_nsu);
    const slug = clean(body?.slug) || clean(payment.invoice_slug);
    if (!transactionNsu || !slug) {
      return NextResponse.json({ paid: false, pending_confirmation: true, error: 'O pagamento ainda não foi confirmado no servidor. Se você acabou de pagar, aguarde alguns segundos ou abra novamente o retorno do checkout. A liberação depende da confirmação da InfinitePay (webhook ou verificação).' }, { status: 202 });
    }

    const result = await checkPayment({ orderNsu, transactionNsu, slug });
    if (!result.success) return NextResponse.json({ paid: false, success: false, message: 'A InfinitePay ainda não reconhece este pagamento como concluído.' }, { status: 200 });
    if (!result.paid) return NextResponse.json({ paid: false, success: true, message: 'Pagamento ainda não aprovado.' }, { status: 200 });

    const { data: processed, error: rpcError } = await admin.rpc('process_subscription_payment', {
      p_order_nsu: orderNsu, p_paid: true, p_amount: result.amount, p_paid_amount: result.paidAmount,
      p_transaction_nsu: transactionNsu, p_invoice_slug: slug, p_capture_method: result.captureMethod,
      p_receipt_url: null, p_event: 'paid', p_raw: result.raw,
    });
    if (rpcError) throw rpcError;
    const outcome = processed as { ok?: boolean; error?: string; status?: string } | null;
    if (outcome && outcome.ok === false) {
      return NextResponse.json({ paid: false, error: outcome.error === 'amount_mismatch' ? 'O valor pago não corresponde ao valor do plano. Fale com a administração.' : 'Não foi possível confirmar o pagamento.', detail: outcome }, { status: 409 });
    }
    return NextResponse.json({ paid: true, result: outcome });
  } catch (error) {
    if (error instanceof InfinitePayError) return NextResponse.json({ paid: false, error: error.message, code: error.code }, { status: error.status });
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Erro interno ao verificar o pagamento.' }, { status: 500 });
  }
}
