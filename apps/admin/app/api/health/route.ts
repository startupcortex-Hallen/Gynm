import { NextResponse } from 'next/server';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  let reachable = false;
  try {
    if (url) { const response = await fetch(`${url}/auth/v1/health`, { headers: publicKey ? { apikey: publicKey } : undefined, cache: 'no-store' }); reachable = response.ok; } else { reachable = false; }
  } catch { reachable = false; }
  const ok = Boolean(url && publicKey && serviceKey && reachable);
  return NextResponse.json({ ok, service: 'vetor-admin', checks: { supabaseUrl: Boolean(url), publishableKey: Boolean(publicKey), serverServiceKey: Boolean(serviceKey), authReachable: reachable } }, { status: ok ? 200 : 503 });
}
