import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const DEFAULT_COACH_PERMISSIONS = {
  can_manage_students: true, can_create_programs: true, can_edit_programs: true, can_manage_codes: true,
  can_view_progress: true, can_manage_catalog: false, can_manage_community: false, can_view_reports: true,
  can_manage_content: false, can_manage_challenges: false,
};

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
    const callerId = userData.user.id;
    const { data: callerProfile } = await userClient.from('profiles').select('status').eq('id', callerId).maybeSingle();
    if (!callerProfile || callerProfile.status !== 'active') return NextResponse.json({ error: 'Conta inativa.' }, { status: 403 });
    const { data: roleRows } = await userClient.from('user_roles').select('role').eq('user_id', callerId);
    const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
    const isOwner = roles.includes('owner'); const isCoach = roles.includes('coach');

    const body = await request.json().catch(() => null) as {
      email?: string; password?: string; full_name?: string; phone?: string | null; role?: string;
      professional_registration?: string; council?: string; registration_uf?: string; specialty?: string; verification_status?: string;
    } | null;
    const email = (body?.email ?? '').trim().toLowerCase(); const password = body?.password ?? ''; const fullName = (body?.full_name ?? '').trim();
    const role = body?.role === 'coach' ? 'coach' : body?.role === 'nutritionist' ? 'nutritionist' : 'student';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'E-mail inválido.' }, { status: 400 });
    if (password.length < 8) return NextResponse.json({ error: 'A senha temporária deve ter pelo menos 8 caracteres.' }, { status: 400 });
    if (fullName.length < 3) return NextResponse.json({ error: 'Informe o nome completo.' }, { status: 400 });
    const registration = (body?.professional_registration ?? '').trim();
    const registrationUf = (body?.registration_uf ?? '').trim().toUpperCase();
    const councilDefault = role === 'nutritionist' ? 'CRN' : 'CREF';
    const council = ((body?.council ?? '').trim().toUpperCase() || councilDefault);
    if (role === 'coach' || role === 'nutritionist') {
      if (!isOwner) return NextResponse.json({ error: role === 'nutritionist' ? 'Somente a proprietária pode cadastrar nutricionistas.' : 'Somente a proprietária pode cadastrar personais.' }, { status: 403 });
      if (registration.length < 3) return NextResponse.json({ error: `Informe o número do registro profissional (${councilDefault}).` }, { status: 400 });
      if (!/^[A-Z]{2}$/.test(registrationUf)) return NextResponse.json({ error: 'Informe a UF do registro profissional com 2 letras.' }, { status: 400 });
      if (role === 'nutritionist' && !council.startsWith('CRN')) return NextResponse.json({ error: 'Nutricionista deve informar registro no conselho CRN.' }, { status: 400 });
      if (role === 'coach' && !council.startsWith('CREF')) return NextResponse.json({ error: 'Profissional de Educação Física deve informar registro no conselho CREF.' }, { status: 400 });
    } else if (!isOwner) {
      if (!isCoach) return NextResponse.json({ error: 'Sem permissão para cadastrar alunos.' }, { status: 403 });
      const { data: perm } = await userClient.from('coach_permissions').select('can_manage_students').eq('user_id', callerId).maybeSingle();
      if (!perm?.can_manage_students) return NextResponse.json({ error: 'Seu perfil não tem permissão para cadastrar alunos.' }, { status: 403 });
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName, created_by: callerId } });
    if (createError || !created.user) {
      const duplicate = createError?.message?.toLowerCase().includes('already') || createError?.status === 422;
      return NextResponse.json({ error: duplicate ? 'Já existe uma conta com este e-mail.' : (createError?.message ?? 'Não foi possível criar a conta.') }, { status: 400 });
    }
    const newUserId = created.user.id;
    await admin.from('profiles').upsert({ id: newUserId, email, full_name: fullName, display_name: fullName, phone: body?.phone ?? null, status: 'active' }, { onConflict: 'id' });
    if (role === 'coach') {
      const verification = body?.verification_status === 'verified' ? 'verified' : 'pending';
      await admin.from('user_roles').delete().eq('user_id', newUserId).eq('role', 'student');
      await admin.from('user_roles').upsert({ user_id: newUserId, role: 'coach', created_by: callerId }, { onConflict: 'user_id,role' });
      await admin.from('coach_permissions').upsert({ user_id: newUserId, ...DEFAULT_COACH_PERMISSIONS, updated_by: callerId }, { onConflict: 'user_id' });
      await admin.from('coach_profiles').upsert({
        user_id: newUserId,
        professional_registration: registration,
        council,
        registration_uf: registrationUf,
        specialty: (body?.specialty ?? '').trim() || null,
        verification_status: verification,
        verified_at: verification === 'verified' ? new Date().toISOString() : null,
        verified_by: verification === 'verified' ? callerId : null,
      }, { onConflict: 'user_id' });
    } else if (role === 'nutritionist') {
      const verification = body?.verification_status === 'verified' ? 'verified' : 'pending';
      await admin.from('user_roles').delete().eq('user_id', newUserId).eq('role', 'student');
      await admin.from('user_roles').upsert({ user_id: newUserId, role: 'nutritionist', created_by: callerId }, { onConflict: 'user_id,role' });
      await admin.from('nutritionist_profiles').upsert({
        user_id: newUserId,
        professional_registration: registration,
        council,
        registration_uf: registrationUf,
        specialty: (body?.specialty ?? '').trim() || null,
        verification_status: verification,
        verified_at: verification === 'verified' ? new Date().toISOString() : null,
        verified_by: verification === 'verified' ? callerId : null,
      }, { onConflict: 'user_id' });
    } else {
      await admin.from('user_roles').upsert({ user_id: newUserId, role: 'student', created_by: callerId }, { onConflict: 'user_id,role' });
    }
    await admin.from('audit_log').insert({ actor_id: callerId, action: 'create_user', entity_type: 'profile', entity_id: newUserId, after: { role, email, full_name: fullName } });
    return NextResponse.json({ user_id: newUserId, email, role });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Erro interno ao criar usuário.' }, { status: 500 });
  }
}
