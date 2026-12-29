'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, ExternalLink, Eye, Receipt, RefreshCw, ShieldCheck } from 'lucide-react';
import { PAYMENT_STATUS_LABELS, formatBRL, formatDateTime } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Field, Modal, Notice, PageHeader, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface PaymentRow {
  id: string; subscription_id: string; student_id: string; plan_id: string; order_nsu: string; amount_cents: number; paid_amount_cents: number | null;
  status: string; method: string | null; transaction_nsu: string | null; invoice_slug: string | null; receipt_url: string | null; checkout_url: string | null;
  paid_at: string | null; created_at: string; updated_at: string; raw: Record<string, unknown> | null;
  student?: { full_name: string; email: string | null } | null;
  plan?: { name: string } | null;
}
interface EventRow { id: number; event_type: string; message: string | null; payload: Record<string, unknown> | null; created_at: string; }

export default function PaymentsPage() {
  const { isOwner } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<PaymentRow[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search); const [tab, setTab] = useState<string>('all');
  const [detail, setDetail] = useState<PaymentRow | null>(null); const [events, setEvents] = useState<EventRow[]>([]); const [detailLoading, setDetailLoading] = useState(false);
  const [verifying, setVerifying] = useState<string | null>(null); const [verifyMessage, setVerifyMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const { data, error: e } = await supabase.from('subscription_payments')
        .select('*, student:profiles!subscription_payments_student_id_fkey(full_name, email), plan:subscription_plans!subscription_payments_plan_id_fkey(name)')
        .order('created_at', { ascending: false }).limit(300);
      if (e) throw e; setRows((data ?? []) as unknown as PaymentRow[]);
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => { if (tab !== 'all' && r.status !== tab) return false; return !t || `${r.order_nsu} ${r.student?.full_name ?? ''} ${r.student?.email ?? ''} ${r.plan?.name ?? ''} ${r.transaction_nsu ?? ''}`.toLowerCase().includes(t); }); }, [rows, q, tab]);
  const paidTotal = useMemo(() => rows.filter((r) => r.status === 'paid').reduce((sum, r) => sum + (r.paid_amount_cents ?? r.amount_cents), 0), [rows]);

  const openDetail = async (row: PaymentRow) => {
    setDetail(row); setEvents([]); setDetailLoading(true);
    try { const { data } = await supabase.from('subscription_events').select('id, event_type, message, payload, created_at').eq('payment_id', row.id).order('created_at', { ascending: false }); setEvents((data ?? []) as EventRow[]); }
    finally { setDetailLoading(false); }
  };

  const verify = async (row: PaymentRow) => {
    setVerifying(row.id); setVerifyMessage(null);
    try {
      const { data } = await supabase.auth.getSession(); const token = data.session?.access_token;
      if (!token) throw new Error('Sessão expirada.');
      const response = await fetch('/api/subscriptions/verify', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ order_nsu: row.order_nsu, transaction_nsu: row.transaction_nsu ?? undefined, slug: row.invoice_slug ?? undefined }) });
      const json = await response.json().catch(() => ({})) as { paid?: boolean; error?: string; message?: string; already_processed?: boolean };
      if (json.paid) { toast(json.already_processed ? 'Pagamento já estava confirmado.' : 'Pagamento confirmado na InfinitePay e assinatura ativada.', 'success'); await load(); if (detail?.id === row.id) await openDetail(({ ...row, status: 'paid' })); }
      else { const message = json.error ?? json.message ?? 'Pagamento ainda não confirmado.'; if (response.status === 202 || response.status === 200) { toast(message, 'info'); setVerifyMessage(message); } else { toast(message, 'error'); setVerifyMessage(message); } }
    } catch (e) { toast(e instanceof Error ? e.message : 'Falha ao verificar pagamento.', 'error'); } finally { setVerifying(null); }
  };

  const columns: Column<PaymentRow>[] = [
    { key: 'order', label: 'Pedido', sortValue: (r) => r.created_at, render: (r) => <div><div className="small mono strong">{r.order_nsu}</div><div className="tiny muted">{formatDateTime(r.created_at)}</div></div> },
    { key: 'student', label: 'Aluno', sortValue: (r) => r.student?.full_name ?? '', render: (r) => <div><div className="small strong">{r.student?.full_name ?? 'Aluno'}</div><div className="tiny muted">{r.student?.email ?? ''}</div></div> },
    { key: 'plan', label: 'Plano', render: (r) => <span className="small secondary">{r.plan?.name ?? '—'}</span> },
    { key: 'amount', label: 'Valor', sortValue: (r) => r.amount_cents, render: (r) => <div><div className="small strong">{formatBRL(r.amount_cents)}</div>{r.paid_amount_cents != null && r.paid_amount_cents !== r.amount_cents ? <div className="tiny muted">pago {formatBRL(r.paid_amount_cents)}</div> : null}</div> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{PAYMENT_STATUS_LABELS[r.status] ?? r.status}</Badge> },
    { key: 'method', label: 'Método', render: (r) => <span className="small secondary">{r.method === 'pix' ? 'Pix' : r.method === 'credit_card' ? 'Cartão' : r.method ?? '—'}</span> },
    { key: 'paid', label: 'Pago em', sortValue: (r) => r.paid_at ?? '', render: (r) => <span className="small secondary">{r.paid_at ? formatDateTime(r.paid_at) : '—'}</span> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        {r.status === 'pending' ? <Button variant="secondary" size="sm" icon={ShieldCheck} loading={verifying === r.id} onClick={() => void verify(r)}>Verificar</Button> : null}
        <button className="btn btn-ghost btn-icon btn-sm" title="Detalhes do pagamento e eventos" onClick={() => void openDetail(r)}><Eye size={15} /></button>
        {r.checkout_url ? <a className="btn btn-ghost btn-icon btn-sm" href={r.checkout_url} target="_blank" rel="noreferrer" title="Abrir link do checkout"><ExternalLink size={15} /></a> : null}
        {r.receipt_url ? <a className="btn btn-ghost btn-icon btn-sm" href={r.receipt_url} target="_blank" rel="noreferrer" title="Abrir comprovante"><Receipt size={15} /></a> : null}
      </div>
    ) },
  ];

  if (!isOwner) return <div className="stack"><PageHeader title="Pagamentos" /><Notice tone="warning">Somente a proprietária visualiza pagamentos e histórico financeiro.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Pagamentos" subtitle="Histórico de cobranças InfinitePay criadas pelo aplicativo. A liberação do plano só ocorre após confirmação em /payment_check e processamento idempotente no servidor." actions={<Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>} />
      <Notice tone="info">A InfinitePay não possui sandbox: estes registros vêm do checkout real. Pagamentos não são criados em testes automáticos. Webhook: <span className="mono">/api/webhooks/infinitepay</span> — o webhook não tem assinatura, por isso cada aviso é reconfirmado em /payment_check e o valor é validado contra o plano.</Notice>
      {verifyMessage ? <Notice tone="info">{verifyMessage}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid grid-3">
        <div className="stat-card"><div className="stat-top"><span>Recebido (confirmado)</span><span className="stat-icon"><CreditCard size={17} /></span></div><div className="stat-value" style={{ fontSize: 24 }}>{formatBRL(paidTotal)}</div><div className="stat-hint">{rows.filter((r) => r.status === 'paid').length} pagamento(s) confirmado(s)</div></div>
        <div className="stat-card"><div className="stat-top"><span>Aguardando confirmação</span><span className="stat-icon"><RefreshCw size={17} /></span></div><div className="stat-value">{rows.filter((r) => r.status === 'pending').length}</div><div className="stat-hint">Links criados e ainda não confirmados</div></div>
        <div className="stat-card"><div className="stat-top"><span>Falhas / cancelados</span><span className="stat-icon"><ShieldCheck size={17} /></span></div><div className="stat-value">{rows.filter((r) => ['failed', 'canceled', 'refunded', 'expired'].includes(r.status)).length}</div><div className="stat-hint">Estornos e cancelamentos entram por evento administrativo</div></div>
      </div>
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar pedido, aluno, plano ou transação…" aria-label="Buscar pagamentos" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, ...['pending', 'paid', 'failed', 'canceled', 'refunded', 'expired'].map((s) => ({ id: s, label: PAYMENT_STATUS_LABELS[s] ?? s, count: rows.filter((r) => r.status === s).length }))]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Receipt} emptyTitle="Nenhum pagamento registrado" emptyDescription="Quando um aluno iniciar o checkout InfinitePay pelo aplicativo, o pedido aparece aqui. A confirmação chega pelo webhook e/ou pelo retorno verificado no servidor." pageSize={12} />
      </div>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title="Detalhes do pagamento" description={detail?.order_nsu} size="lg" footer={<Button variant="secondary" onClick={() => setDetail(null)}>Fechar</Button>}>
        {detail ? (
          <div className="stack">
            <div className="form-grid">
              <Field label="Aluno"><div className="small strong">{detail.student?.full_name ?? '—'}</div><div className="tiny muted">{detail.student?.email ?? ''}</div></Field>
              <Field label="Plano / valor"><div className="small strong">{detail.plan?.name ?? '—'} · {formatBRL(detail.amount_cents)}</div><div className="tiny muted">Pago: {detail.paid_amount_cents != null ? formatBRL(detail.paid_amount_cents) : '—'}</div></Field>
              <Field label="Status"><Badge tone={statusTone(detail.status)}>{PAYMENT_STATUS_LABELS[detail.status] ?? detail.status}</Badge></Field>
              <Field label="Método"><span className="small">{detail.method === 'pix' ? 'Pix' : detail.method === 'credit_card' ? 'Cartão de crédito' : detail.method ?? '—'}</span></Field>
              <Field label="Transação (transaction_nsu)"><span className="small mono">{detail.transaction_nsu ?? '—'}</span></Field>
              <Field label="Fatura (invoice_slug)"><span className="small mono">{detail.invoice_slug ?? '—'}</span></Field>
              <Field label="Criado em"><span className="small">{formatDateTime(detail.created_at)}</span></Field>
              <Field label="Pago em"><span className="small">{detail.paid_at ? formatDateTime(detail.paid_at) : '—'}</span></Field>
            </div>
            <div className="row">
              {detail.checkout_url ? <a className="btn btn-secondary btn-sm" href={detail.checkout_url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir checkout</a> : null}
              {detail.receipt_url ? <a className="btn btn-secondary btn-sm" href={detail.receipt_url} target="_blank" rel="noreferrer"><Receipt size={14} /> Abrir comprovante</a> : null}
              {detail.status === 'pending' ? <Button size="sm" icon={ShieldCheck} loading={verifying === detail.id} onClick={() => void verify(detail)}>Verificar na InfinitePay</Button> : null}
            </div>
            <div>
              <div className="small strong" style={{ marginBottom: 6 }}>Eventos do pagamento</div>
              {detailLoading ? <div className="small muted">Carregando eventos…</div> : events.length === 0 ? <div className="small muted">Nenhum evento registrado ainda.</div> : (
                <div className="timeline">
                  {events.map((ev) => (
                    <div key={ev.id} className="timeline-item">
                      <div className="row-between"><Badge tone={ev.event_type.includes('paid') ? 'success' : ev.event_type.includes('mismatch') || ev.event_type.includes('error') ? 'error' : 'neutral'}>{ev.event_type}</Badge><span className="tiny muted">{formatDateTime(ev.created_at)}</span></div>
                      {ev.message ? <div className="small secondary">{ev.message}</div> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
            {detail.raw && Object.keys(detail.raw).length ? <details><summary className="small strong" style={{ cursor: 'pointer' }}>Resposta bruta registrada</summary><pre className="code-display" style={{ whiteSpace: 'pre-wrap', fontSize: 11, maxHeight: 240, overflow: 'auto', marginTop: 8 }}>{JSON.stringify(detail.raw, null, 2)}</pre></details> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
