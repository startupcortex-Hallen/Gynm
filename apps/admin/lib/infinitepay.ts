// Integração server-side com o Checkout Integrado da InfinitePay.
// Documentação oficial: https://www.infinitepay.io/checkout-documentacao
// - POST /links cria um link de pagamento avulso (sem recorrência oficial).
// - POST /payment_check confirma o status real de um pagamento.
// - O webhook não tem assinatura: sempre confirmamos com /payment_check.
// - A API Key nunca sai do servidor. Sem API Key, o checkout funciona com a handle
//   e o link apenas não recebe "options" (single_payment/valid_until).
// - Não existe cobrança recorrente na API: renovações são novas cobranças avulsas.

const DEFAULT_BASE_URL = 'https://api.checkout.infinitepay.io';

export interface InfinitePayConfig {
  handle: string;
  apiKey: string | null;
  baseUrl: string;
  webhookUrl: string | null;
  appUrl: string | null;
  configured: boolean;
}

export function getInfinitePayConfig(): InfinitePayConfig {
  const handle = (process.env.INFINITEPAY_HANDLE ?? '').trim().replace(/^\$/, '');
  const apiKey = (process.env.INFINITEPAY_API_KEY ?? '').trim() || null;
  const baseUrl = (process.env.INFINITEPAY_API_URL ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, '') || DEFAULT_BASE_URL;
  const webhookUrl = (process.env.INFINITEPAY_WEBHOOK_URL ?? '').trim() || null;
  const appUrl = (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? '').trim().replace(/\/+$/, '') || null;
  return { handle, apiKey, baseUrl, webhookUrl, appUrl, configured: Boolean(handle) };
}

export class InfinitePayError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 502) { super(message); this.name = 'InfinitePayError'; this.code = code; this.status = status; }
}

export interface CreateLinkInput {
  orderNsu: string;
  amountCents: number;
  description: string;
  redirectUrl?: string | null;
  webhookUrl?: string | null;
  customer?: { name?: string | null; email?: string | null; phone_number?: string | null } | null;
  expiresInDays?: number;
}

export interface CreateLinkResult { url: string; raw: Record<string, unknown>; }

function extractLinkUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const candidates = [obj.url, obj.link, obj.checkout_url, obj.payment_url, obj.checkout_link];
  const nested = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  if (nested) candidates.push(nested.url, nested.link, nested.checkout_url);
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) return candidate;
  }
  return null;
}

function cleanPhone(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 10) return undefined;
  return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
}

export async function createCheckoutLink(input: CreateLinkInput): Promise<CreateLinkResult> {
  const cfg = getInfinitePayConfig();
  if (!cfg.handle) throw new InfinitePayError('infinitepay_not_configured', 'Integração InfinitePay não configurada no servidor. Defina INFINITEPAY_HANDLE.', 503);
  if (!Number.isInteger(input.amountCents) || input.amountCents < 100) throw new InfinitePayError('invalid_amount', 'Valor mínimo da cobrança é R$ 1,00 (100 centavos).', 400);

  const payload: Record<string, unknown> = {
    handle: cfg.handle,
    items: [{ quantity: 1, price: input.amountCents, description: input.description.slice(0, 180) }],
    order_nsu: input.orderNsu,
  };
  if (input.redirectUrl) payload.redirect_url = input.redirectUrl;
  if (input.webhookUrl) payload.webhook_url = input.webhookUrl;
  if (input.customer) {
    const customer: Record<string, string> = {};
    if (input.customer.name) customer.name = input.customer.name;
    if (input.customer.email) customer.email = input.customer.email;
    const phone = cleanPhone(input.customer.phone_number);
    if (phone) customer.phone_number = phone;
    if (Object.keys(customer).length) payload.customer = customer;
  }
  if (cfg.apiKey) {
    const days = input.expiresInDays ?? 7;
    payload.options = {
      single_payment: true,
      valid_until: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
      payment_methods_enabled: ['credit_card', 'pix'],
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers['X-Api-Key'] = cfg.apiKey;

  let response: Response;
  try {
    response = await fetch(`${cfg.baseUrl}/links`, { method: 'POST', headers, body: JSON.stringify(payload), cache: 'no-store' });
  } catch {
    throw new InfinitePayError('infinitepay_unreachable', 'Não foi possível falar com a InfinitePay agora. Tente novamente em instantes.', 502);
  }
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try { json = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { json = {}; }
  if (!response.ok) {
    const detail = typeof json.message === 'string' ? json.message : typeof json.error === 'string' ? json.error : `HTTP ${response.status}`;
    throw new InfinitePayError('infinitepay_error', `A InfinitePay recusou a criação do link: ${detail}`, 502);
  }
  const url = extractLinkUrl(json);
  if (!url) throw new InfinitePayError('infinitepay_invalid_response', 'A InfinitePay respondeu sem a URL do checkout.', 502);
  return { url, raw: json };
}

export interface PaymentCheckInput { orderNsu: string; transactionNsu: string; slug: string; }
export interface PaymentCheckResult {
  success: boolean; paid: boolean; amount: number | null; paidAmount: number | null; installments: number | null;
  captureMethod: string | null; raw: Record<string, unknown>;
}

function toInt(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export async function checkPayment(input: PaymentCheckInput): Promise<PaymentCheckResult> {
  const cfg = getInfinitePayConfig();
  if (!cfg.handle) throw new InfinitePayError('infinitepay_not_configured', 'Integração InfinitePay não configurada no servidor.', 503);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers['X-Api-Key'] = cfg.apiKey;
  const body = { handle: cfg.handle, order_nsu: input.orderNsu, transaction_nsu: input.transactionNsu, slug: input.slug };
  let response: Response;
  try {
    response = await fetch(`${cfg.baseUrl}/payment_check`, { method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store' });
  } catch {
    throw new InfinitePayError('infinitepay_unreachable', 'Não foi possível consultar o pagamento na InfinitePay agora.', 502);
  }
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try { json = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { json = {}; }
  if (!response.ok) {
    const detail = typeof json.message === 'string' ? json.message : `HTTP ${response.status}`;
    throw new InfinitePayError('infinitepay_check_error', `InfinitePay recusou a consulta de pagamento: ${detail}`, 502);
  }
  return {
    success: json.success === true,
    paid: json.paid === true,
    amount: toInt(json.amount),
    paidAmount: toInt(json.paid_amount),
    installments: toInt(json.installments),
    captureMethod: typeof json.capture_method === 'string' ? json.capture_method : null,
    raw: json,
  };
}
