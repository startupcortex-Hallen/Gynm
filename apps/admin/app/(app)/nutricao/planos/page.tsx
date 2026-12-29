'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, CalendarRange, Copy, Edit3, Plus, RefreshCw, RotateCcw, Salad } from 'lucide-react';
import { formatDate } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface PlanRow {
  id: string; name: string; objective: string | null; start_date: string | null; end_date: string | null; status: string; updated_at: string; created_at: string;
  student_id: string; nutritionist_id: string | null;
  student?: { full_name: string; email: string | null } | null;
  nutritionist?: { full_name: string } | null;
  current_version?: { version_no: number; status: string; published_at: string | null } | null;
}
interface Option { id: string; full_name: string; email?: string | null; }

export default function DietPlansPage() {
  const { user, isOwner, isNutritionist, canManageNutrition, nutritionistProfile } = useAuth(); const { toast } = useToast(); const router = useRouter();
  const [rows, setRows] = useState<PlanRow[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search); const [tab, setTab] = useState<'all' | 'draft' | 'published' | 'archived'>('all');
  const [students, setStudents] = useState<Option[]>([]); const [nutritionists, setNutritionists] = useState<Option[]>([]);
  const [createOpen, setCreateOpen] = useState(false); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null); const [duplicating, setDuplicating] = useState<string | null>(null);
  const [form, setForm] = useState({ student_id: '', nutritionist_id: '', name: '', objective: '', description: '', start_date: '', end_date: '' });

  const load = useCallback(async () => {
    if (!user) return; setLoading(true); setError(null);
    try {
      const [plansRes, linksRes, rolesRes, nutrisRes] = await Promise.all([
        supabase.from('diet_plans').select('*, student:profiles!diet_plans_student_id_fkey(full_name, email), nutritionist:profiles!diet_plans_nutritionist_id_fkey(full_name), current_version:diet_plan_versions!diet_plans_current_version_id_fkey(version_no, status, published_at)').order('updated_at', { ascending: false }),
        supabase.from('nutritionist_students').select('nutritionist_id, student_id, status'),
        isOwner ? supabase.from('user_roles').select('user_id, role') : Promise.resolve({ data: [], error: null }),
        supabase.from('nutritionist_profiles').select('user_id, verification_status'),
      ]);
      if (plansRes.error) throw plansRes.error; if (linksRes.error) throw linksRes.error;
      setRows((plansRes.data ?? []) as unknown as PlanRow[]);
      const links = ((linksRes.data ?? []) as Array<{ nutritionist_id: string; student_id: string; status: string }>).filter((l) => l.status === 'active');
      const nutrisMap = new Map(((nutrisRes.data ?? []) as Array<{ user_id: string; verification_status: string }>).map((n) => [n.user_id, n.verification_status]));
      if (isOwner) {
        const roles = (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>;
        const studentIds = roles.filter((r) => r.role === 'student').map((r) => r.user_id);
        const nutrisIds = roles.filter((r) => r.role === 'nutritionist').map((r) => r.user_id);
        const { data: profiles } = await supabase.from('profiles').select('id, full_name, email, status').in('id', Array.from(new Set([...studentIds, ...nutrisIds].concat(links.flatMap((l) => [l.student_id])))));
        const list = (profiles ?? []) as Array<{ id: string; full_name: string; email: string | null; status: string }>;
        setStudents(list.filter((p) => studentIds.includes(p.id) && p.status === 'active').map((p) => ({ id: p.id, full_name: p.full_name, email: p.email })));
        setNutritionists(list.filter((p) => nutrisIds.includes(p.id)).map((p) => ({ id: p.id, full_name: `${p.full_name} — ${nutrisMap.get(p.id) === 'verified' ? 'verificada' : 'pendente'}` })));
      } else {
        const linkedIds = links.filter((l) => l.nutritionist_id === user.id).map((l) => l.student_id);
        if (linkedIds.length) {
          const { data: profiles } = await supabase.from('profiles').select('id, full_name, email').in('id', linkedIds);
          setStudents(((profiles ?? []) as Array<{ id: string; full_name: string; email: string | null }>).map((p) => ({ id: p.id, full_name: p.full_name, email: p.email })));
        } else setStudents([]);
      }
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [user, isOwner]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const student = params.get('student');
    if (student) { setForm((p) => ({ ...p, student_id: student })); if (params.get('new') === '1') setCreateOpen(true); }
  }, []);

  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => { if (tab !== 'all' && r.status !== tab) return false; return !t || `${r.name} ${r.student?.full_name ?? ''} ${r.objective ?? ''}`.toLowerCase().includes(t); }); }, [rows, q, tab]);

  const openCreate = () => { setForm({ student_id: '', nutritionist_id: '', name: '', objective: '', description: '', start_date: '', end_date: '' }); setFormError(null); setCreateOpen(true); };

  const create = async () => {
    setFormError(null);
    if (!form.student_id) { setFormError('Selecione o aluno.'); return; }
    if (form.name.trim().length < 2) { setFormError('Informe o nome do plano alimentar.'); return; }
    if (form.start_date && form.end_date && form.end_date < form.start_date) { setFormError('A data final deve ser posterior à data inicial.'); return; }
    if (!canManageNutrition) { setFormError(isOwner ? 'Sem permissão.' : 'Sua verificação profissional ainda não foi aprovada. Você pode consultar, mas não prescrever.'); return; }
    setBusy(true);
    try {
      const payload = {
        student_id: form.student_id, nutritionist_id: isOwner ? (form.nutritionist_id || null) : user?.id ?? null,
        name: form.name.trim(), objective: form.objective.trim() || null, description: form.description.trim() || null,
        start_date: form.start_date || null, end_date: form.end_date || null, status: 'draft', created_by: user?.id ?? null,
      };
      const { data, error } = await supabase.from('diet_plans').insert(payload).select('id').single();
      if (error) throw error;
      toast('Plano criado. Monte os dias, refeições e alimentos.', 'success'); setCreateOpen(false);
      router.push(`/nutricao/planos/${data.id as string}`);
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const toggleArchive = async (plan: PlanRow) => {
    try {
      const archived = plan.status !== 'archived';
      const nextStatus = archived ? 'archived' : plan.current_version ? 'published' : 'draft';
      const { error } = await supabase.from('diet_plans').update({ status: nextStatus, archived_at: archived ? new Date().toISOString() : null }).eq('id', plan.id);
      if (error) throw error; toast(archived ? 'Plano arquivado. O histórico e as versões permanecem salvos.' : 'Plano reativado.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const duplicate = async (plan: PlanRow) => {
    setDuplicating(plan.id);
    try {
      const { data: src, error: se } = await supabase.from('diet_plans').select('*').eq('id', plan.id).single(); if (se) throw se;
      const { data: versions, error: ve } = await supabase.from('diet_plan_versions').select('*').eq('plan_id', plan.id).order('version_no', { ascending: false }).limit(1); if (ve) throw ve;
      const latest = (versions ?? [])[0] as Record<string, unknown> | undefined;
      const { data: newPlan, error: pe } = await supabase.from('diet_plans').insert({
        student_id: (src as Record<string, unknown>).student_id, nutritionist_id: isOwner ? (src as Record<string, unknown>).nutritionist_id : user?.id ?? null,
        name: `${String((src as Record<string, unknown>).name)} (cópia)`, objective: (src as Record<string, unknown>).objective, description: (src as Record<string, unknown>).description,
        status: 'draft', created_by: user?.id ?? null,
      }).select('id').single(); if (pe) throw pe;
      const newPlanId = newPlan.id as string;
      if (latest) {
        const { data: newVersion, error: nve } = await supabase.from('diet_plan_versions').insert({ plan_id: newPlanId, version_no: 1, status: 'draft', change_summary: 'Cópia de plano alimentar', based_on_version_id: latest.id, created_by: user?.id ?? null }).select('id').single();
        if (nve) throw nve;
        const newVersionId = newVersion.id as string;
        const { data: days } = await supabase.from('diet_days').select('*').eq('version_id', latest.id).order('position');
        for (const day of (days ?? []) as Array<Record<string, unknown>>) {
          const { data: newDay, error: nde } = await supabase.from('diet_days').insert({ version_id: newVersionId, position: day.position, label: day.label, weekday: day.weekday, notes: day.notes }).select('id').single(); if (nde) throw nde;
          const { data: meals } = await supabase.from('diet_meals').select('*').eq('day_id', day.id).order('position');
          for (const meal of (meals ?? []) as Array<Record<string, unknown>>) {
            const { data: newMeal, error: nme } = await supabase.from('diet_meals').insert({ day_id: newDay.id, position: meal.position, name: meal.name, time_label: meal.time_label, instructions: meal.instructions, photo_path: meal.photo_path, notes: meal.notes }).select('id').single(); if (nme) throw nme;
            const { data: items } = await supabase.from('diet_meal_items').select('*').eq('meal_id', meal.id).order('position');
            if (items?.length) {
              const { error: iie } = await supabase.from('diet_meal_items').insert((items as Array<Record<string, unknown>>).map((item) => ({ meal_id: newMeal.id, position: item.position, food_id: item.food_id, food_name: item.food_name, quantity: item.quantity, unit: item.unit, reference_portion: item.reference_portion, calories_kcal: item.calories_kcal, protein_g: item.protein_g, carbs_g: item.carbs_g, fat_g: item.fat_g, fiber_g: item.fiber_g, photo_path: item.photo_path, notes: item.notes })));
              if (iie) throw iie;
            }
          }
        }
      }
      toast('Plano duplicado como novo rascunho.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setDuplicating(null); }
  };

  const columns: Column<PlanRow>[] = [
    { key: 'name', label: 'Plano alimentar', sortValue: (r) => r.name, render: (r) => <div><div className="cell-title">{r.name}</div><div className="cell-sub">{r.objective || 'Sem objetivo informado'} · v{r.current_version?.version_no ?? '—'}</div></div> },
    { key: 'student', label: 'Aluno', sortValue: (r) => r.student?.full_name ?? '', render: (r) => <div><div className="small strong">{r.student?.full_name ?? 'Aluno'}</div><div className="tiny muted">{r.student?.email ?? ''}</div></div> },
    ...(isOwner ? [{ key: 'nutritionist', label: 'Nutricionista', render: (r: PlanRow) => <span className="small secondary">{r.nutritionist?.full_name ?? 'Equipe LIMOVE'}</span> }] as Column<PlanRow>[] : []),
    { key: 'period', label: 'Período', render: (r) => <span className="small secondary">{r.start_date ? formatDate(r.start_date) : 'Início livre'}{r.end_date ? ` → ${formatDate(r.end_date)}` : ''}</span> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)} icon={CalendarRange}>{r.status === 'published' ? 'Publicado' : r.status === 'archived' ? 'Arquivado' : 'Rascunho'}</Badge> },
    { key: 'updated', label: 'Atualizado', sortValue: (r) => r.updated_at, render: (r) => <span className="small secondary">{formatDate(r.updated_at)}</span> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        <Link href={`/nutricao/planos/${r.id}`} className="btn btn-primary btn-sm"><Edit3 size={14} /> Abrir construtor</Link>
        {canManageNutrition ? <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar plano (dias, refeições e itens)" disabled={duplicating === r.id} onClick={() => void duplicate(r)}><Copy size={15} /></button> : null}
        {canManageNutrition ? <button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'archived' ? 'Reativar' : 'Arquivar'} onClick={() => void toggleArchive(r)}>{r.status === 'archived' ? <RotateCcw size={15} /> : <Archive size={15} />}</button> : null}
      </div>
    ) },
  ];

  return (
    <div className="stack">
      <PageHeader title="Planos alimentares" subtitle="Crie dietas versionadas por aluno, publique para o aplicativo e mantenha o histórico de versões. Duplique dias, refeições e planos inteiros para não reconstruir tudo." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{canManageNutrition ? <Button icon={Plus} onClick={openCreate}>Novo plano</Button> : null}</>} />
      {isNutritionist && !isOwner && nutritionistProfile?.verification_status !== 'verified' ? <Notice tone="warning">Sua verificação profissional ainda não foi aprovada. Você pode consultar os planos dos seus alunos, mas a criação, edição e publicação ficam bloqueadas no servidor até a verificação.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar plano, aluno ou objetivo…" aria-label="Buscar planos alimentares" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'draft', label: 'Rascunhos', count: rows.filter((r) => r.status === 'draft').length }, { id: 'published', label: 'Publicados', count: rows.filter((r) => r.status === 'published').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Salad} emptyTitle="Nenhum plano alimentar" emptyDescription={canManageNutrition ? 'Crie o primeiro plano para um aluno vinculado: organize dias, refeições e alimentos, salve o rascunho e publique.' : 'Nenhum plano disponível para o seu perfil.'} emptyAction={canManageNutrition ? <Button icon={Plus} onClick={openCreate}>Criar plano alimentar</Button> : undefined} pageSize={10} />
      </div>

      <Modal open={createOpen} onClose={() => { if (!busy) setCreateOpen(false); }} title="Novo plano alimentar" description="O plano nasce como rascunho. Depois de montar dias, refeições e alimentos, publique para o aluno." size="lg" footer={<><Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={busy}>Cancelar</Button><Button icon={Plus} loading={busy} onClick={() => void create()} disabled={!canManageNutrition}>Criar e abrir construtor</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div className="form-grid">
            <Field label="Aluno" required hint={isNutritionist ? 'Você só pode prescrever para alunos vinculados pela proprietária.' : 'A proprietária pode prescrever para qualquer aluno.'}>
              <Select value={form.student_id} onChange={(e) => setForm((p) => ({ ...p, student_id: e.target.value }))}><option value="">Selecione…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.email ? ` — ${s.email}` : ''}</option>)}</Select>
            </Field>
            {isOwner ? <Field label="Nutricionista responsável" hint="Aparece para o aluno. Opcional — sem escolha, exibe “Equipe LIMOVE”."><Select value={form.nutritionist_id} onChange={(e) => setForm((p) => ({ ...p, nutritionist_id: e.target.value }))}><option value="">Equipe LIMOVE</option>{nutritionists.map((n) => <option key={n.id} value={n.id}>{n.full_name}</option>)}</Select></Field> : <Field label="Nutricionista responsável"><Input value={user ? 'Você' : ''} readOnly /></Field>}
            <Field label="Nome do plano" required className="span-2"><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Plano de emagrecimento — fase 1" /></Field>
            <Field label="Objetivo alimentar" className="span-2"><Input value={form.objective} onChange={(e) => setForm((p) => ({ ...p, objective: e.target.value }))} placeholder="Ex.: Déficit calórico moderado com alta proteína" /></Field>
            <Field label="Início"><Input type="date" value={form.start_date} onChange={(e) => setForm((p) => ({ ...p, start_date: e.target.value }))} /></Field>
            <Field label="Fim"><Input type="date" value={form.end_date} onChange={(e) => setForm((p) => ({ ...p, end_date: e.target.value }))} /></Field>
            <Field label="Descrição / orientações gerais" className="span-2"><textarea className="textarea" rows={3} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Orientações gerais que aparecem no topo da dieta do aluno" /></Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
