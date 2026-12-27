import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publicKey || !serviceKey) return NextResponse.json({ error: 'Servidor sem configuração do Supabase.' }, { status: 500 });
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return NextResponse.json({ error: 'Autenticação obrigatória.' }, { status: 401 });
    const userClient = createClient(url, publicKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return NextResponse.json({ error: 'Sessão inválida.' }, { status: 401 });
    const { data: callerProfile } = await userClient.from('profiles').select('status').eq('id', userData.user.id).maybeSingle();
    if (!callerProfile || callerProfile.status !== 'active') return NextResponse.json({ error: 'Conta inativa.' }, { status: 403 });
    const { data: ownerRole } = await userClient.from('user_roles').select('role').eq('user_id', userData.user.id).eq('role', 'owner').maybeSingle();
    if (!ownerRole) return NextResponse.json({ error: 'Somente a proprietária pode alterar o status de contas.' }, { status: 403 });

    const body = await request.json().catch(() => null) as { user_id?: string; status?: string; reason?: string | null } | null;
    if (!body?.user_id || !body?.status || !['active', 'suspended', 'archived'].includes(body.status)) return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
    const { error: rpcError } = await userClient.rpc('set_account_status', { p_user_id: body.user_id, p_status: body.status, p_reason: body.reason ?? null });
    if (rpcError) return NextResponse.json({ error: rpcError.message }, { status: 400 });

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const banned = body.status !== 'active';
    const { error: banError } = await admin.auth.admin.updateUserById(body.user_id, { ban_duration: banned ? '876000h' : 'none' });
    if (banError) return NextResponse.json({ error: 'Status salvo, mas não foi possível bloquear o acesso de autenticação agora.' }, { status: 500 });
    return NextResponse.json({ ok: true, user_id: body.user_id, status: body.status, auth_blocked: banned });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Erro interno.' }, { status: 500 });
  }
}
