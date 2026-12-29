import { NextResponse } from 'next/server';
import { getInfinitePayConfig } from '@/lib/infinitepay';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  let reachable = false;
  try {
    if (url) { const response = await fetch(`${url}/auth/v1/health`, { headers: publicKey ? { apikey: publicKey } : undefined, cache: 'no-store' }); reachable = response.ok; } else { reachable = false; }
  } catch { reachable = false; }
  const ok = Boolean(url && publicKey && serviceKey && reachable);
  const pay = getInfinitePayConfig();
  return NextResponse.json({
    ok, service: 'limove-admin',
    checks: { supabaseUrl: Boolean(url), publishableKey: Boolean(publicKey), serverServiceKey: Boolean(serviceKey), authReachable: reachable },
    integrations: {
      infinitepay: { configured: pay.configured, handleConfigured: Boolean(pay.handle), apiKeyConfigured: Boolean(pay.apiKey), webhookUrlConfigured: Boolean(pay.webhookUrl), appUrlConfigured: Boolean(pay.appUrl), recurrenceOfficial: false },
      webhookPath: '/api/webhooks/infinitepay',
      note: 'A API do Checkout Integrado da InfinitePay não possui cobrança recorrente; renovações são novas cobranças avulsas.',
    },
  }, { status: ok ? 200 : 503 });
}
