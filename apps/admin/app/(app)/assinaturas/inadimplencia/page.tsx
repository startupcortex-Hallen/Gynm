'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { SUBSCRIPTION_STATUS_LABELS, formatBRL, formatDate, intervalMonthsForPeriodicity, periodicityLabel, type SubscriptionStatus } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Notice, PageHeader, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface Row {
  id: string; student_id: string; status: SubscriptionStatus; current_period_end: string | null; created_at: string; updated_at: string;
  student?: { full_name: string; email: string | null; phone: string | null } | null;
  plan?: { name: string; price_cents: number; periodicity: string; interval_months: number } | null;
}

function addMonths(date: Date, months: number) { const next = new Date(date); next.setMonth(next.getMonth() + months); return next; }

export default function DelinquencyPage() {
  const { isOwner, user } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [renewing, setRenewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const { data, error: e } = await supabase.from('subscriptions')
        .select('id, student_id, status, current_period_end, created_at, updated_at, student:profiles!subscriptions_student_id_fkey(full_name, email, phone), plan:subscription_plans!subscriptions_plan_id_fkey(name, price_cents, periodicity, interval_months)')
        .in('status', ['past_due', 'expired', 'pending']).order('updated_at', { ascending: false });
      if (e) throw e; setRows((data ?? []) as unknown as Row[]);
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const overdueSummary = useMemo(() => {
    const now = Date.now();
    return rows.map((row) => {
      const ref = row.current_period_end ? new Date(row.current_period_end).getTime() : new Date(row.created_at).getTime();
      const days = Math.max(0, Math.floor((now - ref) / 86400000));
      return { ...row, days };
    }).sort((a, b) => b.days - a.days);
  }, [rows]);

  const renew = async (row: Row) => {
    const months = row.plan?.interval_months ?? 1; const now = new Date();
    const base = row.current_period_end && new Date(row.current_period_end) > now ? new Date(row.current_period_end) : now;
    const end = addMonths(base, months);
    if (!window.confirm(`Renovar manualmente ${row.student?.full_name ?? 'o aluno'} por +${months} ${months === 1 ? 'mês' : 'meses'} (até ${formatDate(end)})? Nenhum pagamento é registrado por esta ação.`)) return;
    setRenewing(row.id);
    try {
      const { error } = await supabase.from('subscriptions').update({ status: 'active', current_period_start: now.toISOString(), current_period_end: end.toISOString(), trial_ends_at: null, cancel_at_period_end: false, canceled_at: null, ended_at: null }).eq('id', row.id);
      if (error) throw error;
      await supabase.from('subscription_events').insert({ subscription_id: row.id, event_type: 'renewed_manually', message: 'Período renovado manualmente na tela de inadimplência.', payload: { current_period_end: end.toISOString() }, created_by: user?.id ?? null });
      toast('Assinatura reativada por renovação manual.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setRenewing(null); }
  };

  const columns: Column<(typeof overdueSummary)[number]>[] = [
    { key: 'student', label: 'Aluno', sortValue: (r) => r.student?.full_name ?? '', render: (r) => <div><div className="cell-title">{r.student?.full_name ?? 'Aluno'}</div><div className="cell-sub">{r.student?.email ?? '—'}{r.student?.phone ? ` · ${r.student.phone}` : ''}</div></div> },
    { key: 'plan', label: 'Plano', render: (r) => <div><div className="small strong">{r.plan?.name ?? '—'}</div><div className="tiny muted">{r.plan ? `${formatBRL(r.plan.price_cents)} · ${periodicityLabel(r.plan.periodicity)}` : ''}</div></div> },
    { key: 'status', label: 'Situação', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{SUBSCRIPTION_STATUS_LABELS[r.status] ?? r.status}</Badge> },
    { key: 'end', label: 'Vencimento / criação', render: (r) => <span className="small secondary">{r.current_period_end ? formatDate(r.current_period_end) : `Pedido criado em ${formatDate(r.created_at)}`}</span> },
    { key: 'days', label: 'Tempo', sortValue: (r) => r.days, render: (r) => <Badge tone={r.days > 7 ? 'error' : r.days > 0 ? 'warning' : 'neutral'}>{r.days === 0 ? 'Hoje' : `${r.days} dia${r.days === 1 ? '' : 's'}`}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        <Button variant="secondary" size="sm" icon={RefreshCw} loading={renewing === r.id} onClick={() => void renew(r)}>Renovar manual</Button>
        <Link href="/assinaturas/assinantes" className="btn btn-ghost btn-sm">Gerenciar <ArrowRight size={13} /></Link>
      </div>
    ) },
  ];

  if (!isOwner) return <div className="stack"><PageHeader title="Inadimplência" /><Notice tone="warning">Somente a proprietária acompanha inadimplência.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Inadimplência" subtitle="Assinaturas com pagamento em atraso, expiradas ou com checkout pendente. A assinatura em atraso continua com acesso até o fim do período e expira automaticamente depois." actions={<Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>} />
      <Notice tone="info">A renovações abaixo são <strong>manuais</strong> e não registram pagamento. Para cobrar o aluno, gere um novo checkout InfinitePay no aplicativo (ou a partir do perfil do aluno) — a API do Checkout Integrado não faz cobrança recorrente automática. Estornos e cancelamentos de pagamento são feitos no app/Conta Web da InfinitePay e registrados por evento administrativo.</Notice>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="table-card">
        <DataTable rows={overdueSummary} columns={columns} loading={loading} emptyIcon={AlertTriangle} emptyTitle="Nenhuma pendência financeira" emptyDescription="Nenhuma assinatura em atraso, expirada ou com pagamento pendente no momento." pageSize={12} />
      </div>
    </div>
  );
}
