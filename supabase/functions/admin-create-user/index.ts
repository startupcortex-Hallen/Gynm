import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.121.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

const DEFAULT_COACH_PERMISSIONS = {
  can_manage_students: true, can_create_programs: true, can_edit_programs: true, can_manage_codes: true,
  can_view_progress: true, can_manage_catalog: false, can_manage_community: false, can_view_reports: true,
  can_manage_content: false, can_manage_challenges: false,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const publicKey = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY')!;
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Autenticação obrigatória.' }, 401);

    const userClient = createClient(supabaseUrl, publicKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: 'Sessão inválida.' }, 401);
    const callerId = userData.user.id;

    const { data: callerProfile } = await userClient.from('profiles').select('status').eq('id', callerId).maybeSingle();
    if (!callerProfile || callerProfile.status !== 'active') return json({ error: 'Conta inativa.' }, 403);
    const { data: roleRows } = await userClient.from('user_roles').select('role').eq('user_id', callerId);
    const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
    const isOwner = roles.includes('owner');
    const isCoach = roles.includes('coach');

    const body = await req.json().catch(() => null) as { email?: string; password?: string; full_name?: string; phone?: string | null; role?: string } | null;
    const email = (body?.email ?? '').trim().toLowerCase();
    const password = body?.password ?? '';
    const fullName = (body?.full_name ?? '').trim();
    const role = body?.role === 'coach' ? 'coach' : 'student';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'E-mail inválido.' }, 400);
    if (password.length < 8) return json({ error: 'A senha temporária deve ter pelo menos 8 caracteres.' }, 400);
    if (fullName.length < 3) return json({ error: 'Informe o nome completo.' }, 400);

    if (role === 'coach') {
      if (!isOwner) return json({ error: 'Somente a proprietária pode cadastrar treinadores.' }, 403);
    } else if (!isOwner) {
      if (!isCoach) return json({ error: 'Sem permissão para cadastrar alunos.' }, 403);
      const { data: perm } = await userClient.from('coach_permissions').select('can_manage_students').eq('user_id', callerId).maybeSingle();
      if (!perm?.can_manage_students) return json({ error: 'Seu perfil não tem permissão para cadastrar alunos.' }, 403);
    }

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name: fullName, created_by: callerId },
    });
    if (createError || !created.user) {
      const message = createError?.message?.toLowerCase().includes('already') ? 'Já existe uma conta com este e-mail.' : (createError?.message ?? 'Não foi possível criar a conta.');
      return json({ error: message }, 400);
    }
    const newUserId = created.user.id;

    await admin.from('profiles').upsert({ id: newUserId, email, full_name: fullName, display_name: fullName, phone: body?.phone ?? null, status: 'active' }, { onConflict: 'id' });
    if (role === 'coach') {
      await admin.from('user_roles').delete().eq('user_id', newUserId).eq('role', 'student');
      await admin.from('user_roles').upsert({ user_id: newUserId, role: 'coach', created_by: callerId }, { onConflict: 'user_id,role' });
      await admin.from('coach_permissions').upsert({ user_id: newUserId, ...DEFAULT_COACH_PERMISSIONS, updated_by: callerId }, { onConflict: 'user_id' });
    } else {
      await admin.from('user_roles').upsert({ user_id: newUserId, role: 'student', created_by: callerId }, { onConflict: 'user_id,role' });
    }
    await admin.from('audit_log').insert({ actor_id: callerId, action: 'create_user', entity_type: 'profile', entity_id: newUserId, after: { role, email, full_name: fullName } });

    return json({ user_id: newUserId, email, role });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Erro interno ao criar usuário.' }, 500);
  }
});
