'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Link2, RefreshCw, Salad, Trash2, UserPlus, Users } from 'lucide-react';
import { VERIFICATION_STATUS_LABELS, formatDate, initials } from '@vetor/core';
import type { Profile } from '@vetor/core';
import { useAuth, useToast, type NutritionistProfile } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Modal, Notice, PageHeader, Select, formatSupabaseError } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { publicMediaUrl, supabase } from '@/lib/supabase';

interface LinkRow {
  nutritionist_id: string; student_id: string; status: string; created_at: string; notes: string | null;
  nutritionist?: { full_name: string; avatar_path: string | null } | null;
  student?: { full_name: string; email: string | null; avatar_path: string | null } | null;
}

export default function NutritionStudentsPage() {
  const { user, isOwner, isNutritionist, nutritionistProfile, canManageNutrition } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<LinkRow[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [nutritionists, setNutritionists] = useState<Array<{ id: string; full_name: string; verification_status: string }>>([]);
  const [students, setStudents] = useState<Array<{ id: string; full_name: string; email: string | null }>>([]);
  const [addOpen, setAddOpen] = useState(false); const [addNutritionist, setAddNutritionist] = useState(''); const [addStudent, setAddStudent] = useState(''); const [addBusy, setAddBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<LinkRow | null>(null); const [removeBusy, setRemoveBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return; setLoading(true); setError(null);
    try {
      let linkQuery = supabase.from('nutritionist_students').select('nutritionist_id, student_id, status, created_at, notes').order('created_at', { ascending: false });
      if (!isOwner && isNutritionist) linkQuery = linkQuery.eq('nutritionist_id', user.id);
      const [linksRes, nutrisRes, rolesRes, profilesRes] = await Promise.all([
        linkQuery,
        supabase.from('nutritionist_profiles').select('user_id, verification_status'),
        isOwner ? supabase.from('user_roles').select('user_id, role') : Promise.resolve({ data: [], error: null }),
        isOwner ? supabase.from('profiles').select('id, full_name, email, avatar_path') : Promise.resolve({ data: [], error: null }),
      ]);
      if (linksRes.error) throw linksRes.error;
      const links = (linksRes.data ?? []) as Array<{ nutritionist_id: string; student_id: string; status: string; created_at: string; notes: string | null }>;
      const nutrisMap = new Map(((nutrisRes.data ?? []) as Array<{ user_id: string; verification_status: string }>).map((n) => [n.user_id, n.verification_status]));
      const profiles = (profilesRes.data ?? []) as Array<Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_path'>>;
      const profileMap = new Map(profiles.map((p) => [p.id, p]));
      let nutrisList: Array<{ id: string; full_name: string; verification_status: string }> = [];
      if (isOwner) {
        const roles = (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>;
        nutrisList = roles.filter((r) => r.role === 'nutritionist').map((r) => ({ id: r.user_id, full_name: profileMap.get(r.user_id)?.full_name ?? 'Nutricionista', verification_status: nutrisMap.get(r.user_id) ?? 'pending' }));
        setNutritionists(nutrisList);
        const studentIds = new Set(roles.filter((r) => r.role === 'student').map((r) => r.user_id));
        setStudents(profiles.filter((p) => studentIds.has(p.id)).map((p) => ({ id: p.id, full_name: p.full_name, email: p.email })));
      } else {
        const ids = Array.from(new Set(links.map((l) => l.student_id)));
        if (ids.length) {
          const { data: linkedProfiles } = await supabase.from('profiles').select('id, full_name, email, avatar_path').in('id', ids);
          ((linkedProfiles ?? []) as Array<Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_path'>>).forEach((p) => profileMap.set(p.id, p));
        }
        // estudantes visíveis pela política RLS de vínculo
        const { data: allStudents } = await supabase.from('profiles').select('id, full_name, email, avatar_path');
        for (const p of (allStudents ?? []) as Array<Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_path'>>) if (!profileMap.has(p.id)) profileMap.set(p.id, p);
      }
      const nutrisMapById = new Map(nutrisList.map((n) => [n.id, n]));
      setRows(links.map((l) => ({
        ...l,
        nutritionist: isOwner ? { full_name: nutrisMapById.get(l.nutritionist_id)?.full_name ?? (profileMap.get(l.nutritionist_id)?.full_name ?? 'Nutricionista'), avatar_path: profileMap.get(l.nutritionist_id)?.avatar_path ?? null } : { full_name: profileMap.get(l.nutritionist_id)?.full_name ?? 'Você', avatar_path: null },
        student: profileMap.get(l.student_id) ? { full_name: profileMap.get(l.student_id)!.full_name, email: profileMap.get(l.student_id)!.email, avatar_path: profileMap.get(l.student_id)!.avatar_path } : null,
      })));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [user, isOwner, isNutritionist]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => !t || `${r.student?.full_name ?? ''} ${r.student?.email ?? ''} ${r.nutritionist?.full_name ?? ''}`.toLowerCase().includes(t)); }, [rows, q]);

  const addLink = async () => {
    const nutritionistId = isOwner ? addNutritionist : user?.id;
    if (!nutritionistId || !addStudent) { toast('Selecione a nutricionista e o aluno.', 'error'); return; }
    setAddBusy(true);
    try {
      const { error } = await supabase.from('nutritionist_students').upsert({ nutritionist_id: nutritionistId, student_id: addStudent, status: 'active', created_by: user?.id ?? null }, { onConflict: 'nutritionist_id,student_id' });
      if (error) throw error;
      toast('Aluno vinculado à nutricionista.', 'success'); setAddOpen(false); setAddStudent(''); setAddNutritionist(''); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setAddBusy(false); }
  };

  const removeLink = async () => {
    if (!removeTarget) return; setRemoveBusy(true);
    try {
      const { error } = await supabase.from('nutritionist_students').delete().eq('nutritionist_id', removeTarget.nutritionist_id).eq('student_id', removeTarget.student_id);
      if (error) throw error;
      toast('Vínculo removido. O histórico de dietas e registros permanece preservado.', 'success'); setRemoveTarget(null); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setRemoveBusy(false); }
  };

  const columns: Column<LinkRow>[] = [
    ...(isOwner ? [{ key: 'nutritionist', label: 'Nutricionista', sortValue: (r: LinkRow) => r.nutritionist?.full_name ?? '', render: (r: LinkRow) => <div className="cell-media"><span className="avatar">{publicMediaUrl('avatars', r.nutritionist?.avatar_path) ? <img src={publicMediaUrl('avatars', r.nutritionist?.avatar_path) as string} alt="" /> : initials(r.nutritionist?.full_name)}</span><div className="cell-title">{r.nutritionist?.full_name ?? 'Nutricionista'}</div></div> }] as Column<LinkRow>[] : []),
    { key: 'student', label: 'Aluno', sortValue: (r) => r.student?.full_name ?? '', render: (r) => <div className="cell-media"><span className="avatar">{publicMediaUrl('avatars', r.student?.avatar_path) ? <img src={publicMediaUrl('avatars', r.student?.avatar_path) as string} alt="" /> : initials(r.student?.full_name)}</span><div><div className="cell-title">{r.student?.full_name ?? 'Aluno'}</div><div className="cell-sub">{r.student?.email ?? '—'}</div></div></div> },
    { key: 'status', label: 'Vínculo', render: (r) => <Badge tone={r.status === 'active' ? 'success' : r.status === 'paused' ? 'warning' : 'neutral'}>{r.status === 'active' ? 'Ativo' : r.status === 'paused' ? 'Pausado' : 'Encerrado'}</Badge> },
    { key: 'since', label: 'Desde', sortValue: (r) => r.created_at, render: (r) => <span className="small secondary">{formatDate(r.created_at)}</span> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        {canManageNutrition ? <Link href={`/nutricao/planos?student=${r.student_id}&new=1`} className="btn btn-primary btn-sm"><Salad size={14} /> Criar plano</Link> : null}
        {isOwner ? <button className="btn btn-ghost btn-icon btn-sm" title="Remover vínculo" onClick={() => setRemoveTarget(r)}><Trash2 size={15} /></button> : null}
      </div>
    ) },
  ];

  return (
    <div className="stack">
      <PageHeader title={isOwner ? 'Alunos vinculados à nutrição' : 'Meus alunos'} subtitle={isOwner ? 'Controle quais alunos cada nutricionista pode atender. O personal trainer não recebe acesso às dietas.' : 'Alunos vinculados a você pela proprietária. Você acessa somente estes alunos.'} actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{isOwner ? <Button icon={UserPlus} onClick={() => { setAddOpen(true); setAddNutritionist(''); setAddStudent(''); }}>Novo vínculo</Button> : null}</>} />
      {isNutritionist && !isOwner && nutritionistProfile?.verification_status !== 'verified' ? <Notice tone="warning">Sua verificação profissional está como “{VERIFICATION_STATUS_LABELS[nutritionistProfile?.verification_status ?? 'pending']}”. Você pode consultar seus alunos, mas a prescrição e publicação de dietas só são liberadas após a proprietária verificar seu registro.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!isOwner && !isNutritionist ? <Notice tone="warning">Apenas a proprietária e nutricionistas têm acesso a esta área.</Notice> : (
        <div className="table-card">
          <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar aluno ou nutricionista…" aria-label="Buscar vínculos" /></div></div>
          <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Users} emptyTitle="Nenhum aluno vinculado" emptyDescription={isOwner ? 'Vincule um aluno a uma nutricionista verificada para que ela possa montar e publicar a dieta.' : 'A proprietária ainda não vinculou alunos a você.'} emptyAction={isOwner ? <Button icon={Link2} onClick={() => setAddOpen(true)}>Vincular aluno</Button> : undefined} pageSize={10} />
        </div>
      )}

      <Modal open={addOpen} onClose={() => { if (!addBusy) setAddOpen(false); }} title="Novo vínculo nutricionista ↔ aluno" description="Somente a proprietária administra vínculos. O aluno passa a ser visível apenas para a nutricionista escolhida." footer={<><Button variant="secondary" onClick={() => setAddOpen(false)} disabled={addBusy}>Cancelar</Button><Button icon={UserPlus} loading={addBusy} onClick={() => void addLink()}>Vincular</Button></>}>
        <div className="stack">
          {isOwner ? (
            <Field label="Nutricionista" required hint="Prefira profissionais já verificadas; pendentes podem ser vinculadas, mas não conseguem prescrever até a verificação.">
              <Select value={addNutritionist} onChange={(e) => setAddNutritionist(e.target.value)}>
                <option value="">Selecione…</option>
                {nutritionists.map((n) => <option key={n.id} value={n.id}>{n.full_name} — {VERIFICATION_STATUS_LABELS[n.verification_status] ?? n.verification_status}</option>)}
              </Select>
            </Field>
          ) : null}
          <Field label="Aluno" required>
            <Select value={addStudent} onChange={(e) => setAddStudent(e.target.value)}>
              <option value="">Selecione…</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.email ? ` — ${s.email}` : ''}</option>)}
            </Select>
          </Field>
          {isOwner && !nutritionists.length ? <EmptyState icon={Users} title="Nenhuma nutricionista cadastrada" description="Cadastre uma nutricionista em Gestão → Nutricionistas." /> : null}
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(removeTarget)} onClose={() => setRemoveTarget(null)} onConfirm={() => void removeLink()} loading={removeBusy} title="Remover vínculo" confirmLabel="Remover vínculo" message={<span>Remover o vínculo de <strong>{removeTarget?.student?.full_name}</strong>? A nutricionista deixa de acessar o aluno, mas dietas publicadas, atribuições e histórico de refeições continuam preservados.</span>} />
    </div>
  );
}
