'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, CreditCard, Edit3, Plus, RefreshCw, RotateCcw, Users } from 'lucide-react';
import { SUBSCRIPTION_STATUS_LABELS, formatBRL, formatDate, intervalMonthsForPeriodicity, periodicityLabel, type SubscriptionStatus } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Field, Input, Modal, Notice, PageHeader, Select, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface SubRow {
  id: string; student_id: string; plan_id: string; status: SubscriptionStatus; started_at: string | null; current_period_start: string | null; current_period_end: string | null;
  trial_ends_at: string | null; cancel_at_period_end: boolean; canceled_at: string | null; ended_at: string | null; notes: string | null; created_at: string; updated_at: string;
  student?: { full_name: string; email: string | null; phone: string | null } | null;
  plan?: { name: string; price_cents: number; periodicity: string; interval_months: number; trial_days: number } | null;
}
interface Option { id: string; label: string; }
const STATUS_OPTIONS: SubscriptionStatus[] = ['trialing', 'pending', 'active', 'past_due', 'canceled', 'expired'];

function isoDate(date: Date) { return date.toISOString().slice(0, 10); }
function addMonths(date: Date, months: number) { const next = new Date(date); next.setMonth(next.getMonth() + months); return next; }
function addDays(date: Date, days: number) { const next = new Date(date); next.setDate(next.getDate() + days); return next; }
function maxDate(a: Date, b: Date) { return a.getTime() > b.getTime() ? a : b; }
function fmtDateTime(value: string | null | undefined) { if (!value) return '—'; try { return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return value; } }

export default function SubscribersPage() {
  const { isOwner, user } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<SubRow[]>([]); const [students, setStudents] = useState<Option[]>([]); const [plans, setPlans] = useState<Array<Option & { months: number; trial_days: number; price_cents: number }>>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [tab, setTab] = useState<'all' | 'current' | 'pending' | 'past_due' | 'expired' | 'canceled'>('all');
  const [modalOpen, setModalOpen] = useState(false); const [editing, setEditing] = useState<SubRow | null>(null); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({ student_id: '', plan_id: '', status: 'active' as SubscriptionStatus, period_end: '', notes: '' });

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [subsRes, plansRes, rolesRes, profilesRes] = await Promise.all([
        supabase.from('subscriptions').select('*, student:profiles!subscriptions_student_id_fkey(full_name, email, phone), plan:subscription_plans!subscriptions_plan_id_fkey(name, price_cents, periodicity, interval_months, trial_days)').order('created_at', { ascending: false }),
        supabase.from('subscription_plans').select('id, name, interval_months, trial_days, price_cents, status').order('sort_order'),
        supabase.from('user_roles').select('user_id, role'),
        supabase.from('profiles').select('id, full_name, email, status'),
      ]);
      if (subsRes.error) throw subsRes.error; if (plansRes.error) throw plansRes.error; if (rolesRes.error) throw rolesRes.error; if (profilesRes.error) throw profilesRes.error;
      setRows((subsRes.data ?? []) as unknown as SubRow[]);
      setPlans(((plansRes.data ?? []) as Array<Record<string, unknown>>).map((p) => ({ id: String(p.id), label: `${String(p.name)} — ${formatBRL(Number(p.price_cents))} / ${periodicityLabel(String(p.periodicity))}${p.status !== 'active' ? ' (inativo)' : ''}`, months: Number(p.interval_months ?? 1), trial_days: Number(p.trial_days ?? 0), price_cents: Number(p.price_cents ?? 0) })));
      const studentIds = new Set(((rolesRes.data ?? []) as Array<{ user_id: string; role: string }>).filter((r) => r.role === 'student').map((r) => r.user_id));
      setStudents(((profilesRes.data ?? []) as Array<{ id: string; full_name: string; email: string | null }>).filter((p) => studentIds.has(p.id)).map((p) => ({ id: p.id, label: `${p.full_name}${p.email ? ` — ${p.email}` : ''}` })));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === 'current' && !['active', 'trialing'].includes(r.status)) return false;
      if (tab !== 'all' && tab !== 'current' && r.status !== tab) return false;
      return !t || `${r.student?.full_name ?? ''} ${r.student?.email ?? ''} ${r.plan?.name ?? ''}`.toLowerCase().includes(t);
    });
  }, [rows, q, tab]);

  const stats = useMemo(() => ({
    active: rows.filter((r) => r.status === 'active').length, trialing: rows.filter((r) => r.status === 'trialing').length,
    pending: rows.filter((r) => r.status === 'pending').length, pastDue: rows.filter((r) => r.status === 'past_due').length,
    expired: rows.filter((r) => r.status === 'expired').length, canceled: rows.filter((r) => r.status === 'canceled').length,
  }), [rows]);

  const logEvent = async (subscriptionId: string, eventType: string, message: string, payload: Record<string, unknown>) => {
    await supabase.from('subscription_events').insert({ subscription_id: subscriptionId, event_type: eventType, message, payload, created_by: user?.id ?? null }).then(() => undefined, () => undefined);
  };

  const openCreate = () => { setEditing(null); setForm({ student_id: '', plan_id: '', status: 'active', period_end: '', notes: '' }); setFormError(null); setModalOpen(true); };
  const openEdit = (row: SubRow) => {
    setEditing(row);
    setForm({ student_id: row.student_id, plan_id: row.plan_id, status: row.status, period_end: row.current_period_end ? isoDate(new Date(row.current_period_end)) : row.trial_ends_at ? isoDate(new Date(row.trial_ends_at)) : '', notes: row.notes ?? '' });
    setFormError(null); setModalOpen(true);
  };

  const save = async () => {
    setFormError(null);
    if (!form.student_id || !form.plan_id) { setFormError('Selecione o aluno e o plano.'); return; }
    const plan = plans.find((p) => p.id === form.plan_id); if (!plan) { setFormError('Plano inválido.'); return; }
    setBusy(true);
    try {
      const now = new Date();
      const endInput = form.period_end ? new Date(`${form.period_end}T23:59:59`) : null;
      let periodEnd: string | null = form.status === 'pending' ? null : (endInput ?? addMonths(now, plan.months)).toISOString();
      let trialEnds: string | null = form.status === 'trialing' ? (endInput ?? addDays(now, plan.trial_days || 7)).toISOString() : null;
      if (form.status === 'trialing' && periodEnd) periodEnd = trialEnds;
      const base = {
        plan_id: form.plan_id, status: form.status, notes: form.notes.trim() || null,
        current_period_start: ['active', 'past_due', 'trialing'].includes(form.status) ? now.toISOString() : null,
        current_period_end: periodEnd,
        trial_ends_at: trialEnds,
        started_at: form.status === 'pending' ? null : now.toISOString(),
        cancel_at_period_end: false,
        canceled_at: form.status === 'canceled' ? now.toISOString() : null,
        ended_at: form.status === 'canceled' || form.status === 'expired' ? now.toISOString() : null,
      };
      let targetId: string;
      let targetStudent = form.student_id;
      if (editing) {
        const { error } = await supabase.from('subscriptions').update({ ...base, student_id: form.student_id }).eq('id', editing.id); if (error) throw error;
        targetId = editing.id;
      } else {
        const { data: current } = await supabase.from('subscriptions').select('id, status').eq('student_id', form.student_id).in('status', ['trialing', 'pending', 'active', 'past_due']).maybeSingle();
        if (current) {
          const { error } = await supabase.from('subscriptions').update(base).eq('id', current.id); if (error) throw error; targetId = current.id;
        } else {
          const { data, error } = await supabase.from('subscriptions').insert({ ...base, student_id: form.student_id, created_by: user?.id ?? null }).select('id').single(); if (error) throw error; targetId = data.id as string;
        }
      }
      void targetStudent;
      await logEvent(targetId, 'admin_subscription_updated', `Assinatura definida manualmente como ${SUBSCRIPTION_STATUS_LABELS[form.status]}.`, { status: form.status, plan_id: form.plan_id, current_period_end: periodEnd, trial_ends_at: trialEnds });
      toast('Assinatura atualizada manualmente.', 'success'); setModalOpen(false); await load();
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const updateSub = async (row: SubRow, patch: Record<string, unknown>, message: string, eventType = 'admin_subscription_updated') => {
    try {
      const { error } = await supabase.from('subscriptions').update(patch).eq('id', row.id); if (error) throw error;
      await logEvent(row.id, eventType, message, patch); toast(message, 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const renew = async (row: SubRow) => {
    const months = row.plan?.interval_months ?? 1; const now = new Date();
    const baseDate = row.current_period_end && new Date(row.current_period_end) > now ? new Date(row.current_period_end) : now;
    const nextEnd = addMonths(baseDate, months);
    if (!window.confirm(`Renovar manualmente o plano ${row.plan?.name ?? ''} por +${months} ${months === 1 ? 'mês' : 'meses'}? Novo fim: ${formatDate(nextEnd)}. Esta ação não registra pagamento; use o checkout InfinitePay quando houver cobrança.`)) return;
    await updateSub(row, { status: 'active', current_period_start: now.toISOString(), current_period_end: nextEnd.toISOString(), trial_ends_at: null, cancel_at_period_end: false, canceled_at: null, ended_at: null }, 'Período renovado manualmente.', 'renewed_manually');
  };
  const cancelAtPeriodEnd = async (row: SubRow) => {
    if (!window.confirm('Cancelar a renovação? O aluno mantém o acesso até o fim do período pago; depois disso a assinatura expira.')) return;
    await updateSub(row, { cancel_at_period_end: true }, 'Cancelamento agendado para o fim do período.', 'cancel_scheduled');
  };
  const undoCancel = async (row: SubRow) => updateSub(row, { cancel_at_period_end: false, canceled_at: null }, 'Cancelamento agendado desfeito.');
  const cancelNow = async (row: SubRow) => {
    if (!window.confirm('Cancelar a assinatura agora? O aluno perde o acesso aos recursos do plano imediatamente, mas a conta e o histórico são mantidos.')) return;
    const now = new Date().toISOString();
    await updateSub(row, { status: 'canceled', cancel_at_period_end: false, canceled_at: now, ended_at: now }, 'Assinatura cancelada agora.', 'canceled_by_admin');
  };
  const markPastDue = async (row: SubRow) => updateSub(row, { status: 'past_due', cancel_at_period_end: false }, 'Assinatura marcada como pagamento em atraso.', 'marked_past_due');
  const expire = async (row: SubRow) => {
    if (!window.confirm('Expirar a assinatura agora? O aluno perde o acesso aos recursos do plano; conta e histórico continuam.')) return;
    const now = new Date().toISOString();
    await updateSub(row, { status: 'expired', ended_at: now, cancel_at_period_end: false }, 'Assinatura expirada manualmente.', 'expired_by_admin');
  };

  const columns: Column<SubRow>[] = [
    { key: 'student', label: 'Aluno', sortValue: (r) => r.student?.full_name ?? '', render: (r) => <div><div className="cell-title">{r.student?.full_name ?? 'Aluno'}</div><div className="cell-sub">{r.student?.email ?? '—'}{r.student?.phone ? ` · ${r.student.phone}` : ''}</div></div> },
    { key: 'plan', label: 'Plano', sortValue: (r) => r.plan?.name ?? '', render: (r) => <div><div className="small strong">{r.plan?.name ?? '—'}</div><div className="tiny muted">{r.plan ? `${formatBRL(r.plan.price_cents)} · ${periodicityLabel(r.plan.periodicity)}` : ''}</div></div> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <div className="row" style={{ gap: 4 }}><Badge tone={statusTone(r.status)}>{SUBSCRIPTION_STATUS_LABELS[r.status] ?? r.status}</Badge>{r.cancel_at_period_end ? <Badge tone="warning">Cancela ao fim</Badge> : null}</div> },
    { key: 'period', label: 'Período atual', sortValue: (r) => r.current_period_end ?? '', render: (r) => <div><div className="small">{r.current_period_start ? formatDate(r.current_period_start) : '—'} → {r.current_period_end ? formatDate(r.current_period_end) : r.status === 'pending' ? 'aguardando pagamento' : '—'}</div><div className="tiny muted">{r.trial_ends_at ? `Teste até ${fmtDateTime(r.trial_ends_at)}` : r.canceled_at ? `Cancelada em ${fmtDateTime(r.canceled_at)}` : ''}</div></div> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        <button className="btn btn-ghost btn-icon btn-sm" title="Editar assinatura manualmente" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
        {['active', 'past_due', 'expired', 'canceled', 'trialing'].includes(r.status) ? <button className="btn btn-ghost btn-icon btn-sm" title="Renovar +1 período (manual)" onClick={() => void renew(r)}><RefreshCw size={15} /></button> : null}
        {r.status === 'active' && !r.cancel_at_period_end ? <button className="btn btn-ghost btn-icon btn-sm" title="Cancelar ao fim do período" onClick={() => void cancelAtPeriodEnd(r)}><Ban size={15} /></button> : null}
        {r.cancel_at_period_end ? <button className="btn btn-ghost btn-icon btn-sm" title="Desfazer cancelamento agendado" onClick={() => void undoCancel(r)}><RotateCcw size={15} /></button> : null}
        {['active', 'trialing'].includes(r.status) ? <button className="btn btn-ghost btn-icon btn-sm" title="Marcar como pagamento em atraso" onClick={() => void markPastDue(r)}><AlertTriangle size={15} /></button> : null}
        {r.status === 'active' && <button className="btn btn-ghost btn-icon btn-sm" title="Cancelar agora" onClick={() => void cancelNow(r)}><Ban size={15} color="var(--color-error)" /></button>}
        {r.status === 'past_due' ? <><button className="btn btn-ghost btn-icon btn-sm" title="Reativar (renovar período)" onClick={() => void renew(r)}><CheckCircle2 size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" title="Expirar agora" onClick={() => void expire(r)}><Ban size={15} color="var(--color-error)" /></button></> : null}
      </div>
    ) },
  ];

  if (!isOwner) return <div className="stack"><PageHeader title="Assinantes" /><Notice tone="warning">Somente a proprietária gerencia assinantes e assinaturas.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Assinantes" subtitle="Acompanhe assinaturas, renove períodos, agende cancelamentos e trate inadimplência. Alterações manuais ficam registradas em subscription_events; pagamentos entram pelo checkout InfinitePay confirmado no servidor." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button><Button icon={Plus} onClick={openCreate}>Nova assinatura manual</Button></>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid grid-4">
        <div className="stat-card"><div className="stat-top"><span>Ativas</span><span className="stat-icon"><CheckCircle2 size={17} /></span></div><div className="stat-value">{stats.active}</div><div className="stat-hint">+ {stats.trialing} em teste</div></div>
        <div className="stat-card"><div className="stat-top"><span>Pagamento pendente</span><span className="stat-icon"><CreditCard size={17} /></span></div><div className="stat-value">{stats.pending}</div><div className="stat-hint">Checkout iniciado sem confirmação</div></div>
        <div className="stat-card"><div className="stat-top"><span>Em atraso</span><span className="stat-icon"><AlertTriangle size={17} /></span></div><div className="stat-value">{stats.pastDue}</div><div className="stat-hint">Acesso até o fim do período</div></div>
        <div className="stat-card"><div className="stat-top"><span>Canceladas / expiradas</span><span className="stat-icon"><Users size={17} /></span></div><div className="stat-value">{stats.canceled + stats.expired}</div><div className="stat-hint">Histórico preservado</div></div>
      </div>
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar aluno ou plano…" aria-label="Buscar assinantes" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'current', label: 'Ativos/teste', count: stats.active + stats.trialing }, { id: 'pending', label: 'Pendentes', count: stats.pending }, { id: 'past_due', label: 'Inadimplentes', count: stats.pastDue }, { id: 'expired', label: 'Expirados', count: stats.expired }, { id: 'canceled', label: 'Cancelados', count: stats.canceled }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Users} emptyTitle="Nenhuma assinatura" emptyDescription="Crie uma assinatura manual para testes/atendimento ou aguarde os alunos assinarem pelo aplicativo via InfinitePay." emptyAction={<Button icon={Plus} onClick={openCreate}>Nova assinatura manual</Button>} pageSize={10} />
      </div>

      <Modal open={modalOpen} onClose={() => { if (!busy) setModalOpen(false); }} title={editing ? 'Editar assinatura' : 'Nova assinatura manual'} description="Uso administrativo: concede, altera ou corrige uma assinatura sem cobrança. A ação fica registrada no histórico de eventos." size="lg" footer={<><Button variant="secondary" onClick={() => setModalOpen(false)} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={() => void save()}>{editing ? 'Salvar assinatura' : 'Salvar assinatura'}</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div className="form-grid">
            <Field label="Aluno" required className="span-2"><Select value={form.student_id} onChange={(e) => setForm((p) => ({ ...p, student_id: e.target.value }))} disabled={Boolean(editing && false)}><option value="">Selecione…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
            <Field label="Plano" required className="span-2"><Select value={form.plan_id} onChange={(e) => setForm((p) => ({ ...p, plan_id: e.target.value }))}><option value="">Selecione…</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
            <Field label="Status" required><Select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as SubscriptionStatus }))}>{STATUS_OPTIONS.map((s) => <option key={s} value={s}>{SUBSCRIPTION_STATUS_LABELS[s]}</option>)}</Select></Field>
            <Field label="Fim do período / teste (opcional)" hint="Em branco: calculado pela periodicidade do plano (ou dias de teste)."><Input type="date" value={form.period_end} onChange={(e) => setForm((p) => ({ ...p, period_end: e.target.value }))} /></Field>
            <Field label="Observações internas" className="span-2"><Input value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
          </div>
          <Notice tone="info">“Pagamento em atraso” mantém o acesso até a data de fim do período e depois expira. “Pendente” não libera o plano. A liberação só acontece com a assinatura ativa, em teste ou em atraso dentro do período.</Notice>
        </div>
      </Modal>
    </div>
  );
}
