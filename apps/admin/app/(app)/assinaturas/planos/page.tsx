'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Check, Copy, CreditCard, Edit3, Plus, RefreshCw, RotateCcw } from 'lucide-react';
import { BILLING_PERIODS, FEATURE_KEYS, FEATURE_LABELS, formatBRL, intervalMonthsForPeriodicity, parsePriceToCents, periodicityLabel } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Field, Input, Modal, Notice, PageHeader, Select, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface PlanRow {
  id: string; name: string; description: string | null; price_cents: number; periodicity: string; interval_months: number; trial_days: number;
  status: string; features: Record<string, boolean>; limits: Record<string, unknown> | null; sort_order: number; created_at: string; archived_at: string | null;
}
const EMPTY = { name: '', description: '', price: '', periodicity: 'monthly', trial_days: '0', status: 'active', features: {} as Record<string, boolean>, limits: '{}', sort_order: '0' };

export default function SubscriptionPlansPage() {
  const { isOwner } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<PlanRow[]>([]); const [counts, setCounts] = useState<Record<string, number>>({}); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search); const [tab, setTab] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [modalOpen, setModalOpen] = useState(false); const [editing, setEditing] = useState<PlanRow | null>(null); const [form, setForm] = useState(EMPTY); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [plansRes, subsRes] = await Promise.all([
        supabase.from('subscription_plans').select('*').order('sort_order').order('created_at', { ascending: false }),
        supabase.from('subscriptions').select('plan_id, status'),
      ]);
      if (plansRes.error) throw plansRes.error;
      setRows((plansRes.data ?? []) as PlanRow[]);
      const map: Record<string, number> = {};
      for (const s of (subsRes.data ?? []) as Array<{ plan_id: string; status: string }>) if (['active', 'trialing', 'past_due'].includes(s.status)) map[s.plan_id] = (map[s.plan_id] ?? 0) + 1;
      setCounts(map);
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => { if (tab !== 'all' && r.status !== tab) return false; return !t || `${r.name} ${r.description ?? ''}`.toLowerCase().includes(t); }); }, [rows, q, tab]);

  const openCreate = () => { setEditing(null); setForm({ ...EMPTY, features: { training: true, nutrition: false, exercise_library: true, evolution: true, community: false, challenges: false } }); setFormError(null); setModalOpen(true); };
  const openEdit = (plan: PlanRow) => {
    setEditing(plan);
    setForm({ name: plan.name, description: plan.description ?? '', price: (plan.price_cents / 100).toFixed(2).replace('.', ','), periodicity: plan.periodicity, trial_days: String(plan.trial_days ?? 0), status: plan.status, features: { ...plan.features }, limits: JSON.stringify(plan.limits ?? {}, null, 2), sort_order: String(plan.sort_order ?? 0) });
    setFormError(null); setModalOpen(true);
  };

  const save = async () => {
    setFormError(null);
    if (form.name.trim().length < 2) { setFormError('Informe o nome do plano.'); return; }
    const cents = parsePriceToCents(form.price);
    if (cents == null) { setFormError('Informe um preço válido em reais (mínimo R$ 1,00).'); return; }
    const trial = Number(form.trial_days || 0);
    if (!Number.isInteger(trial) || trial < 0 || trial > 365) { setFormError('Os dias de teste devem estar entre 0 e 365.'); return; }
    let limits: Record<string, unknown> = {};
    try { const parsed = JSON.parse(form.limits || '{}'); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('objeto'); limits = parsed as Record<string, unknown>; }
    catch { setFormError('Limites devem ser um objeto JSON válido, ex.: {"max_planos": 3}.'); return; }
    const features: Record<string, boolean> = {}; for (const key of FEATURE_KEYS) features[key] = Boolean(form.features[key]);
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(), description: form.description.trim() || null, price_cents: cents, periodicity: form.periodicity, interval_months: intervalMonthsForPeriodicity(form.periodicity),
        trial_days: trial, status: form.status, features, limits, sort_order: Number(form.sort_order || 0), archived_at: form.status === 'archived' ? new Date().toISOString() : null,
      };
      if (editing) { const { error } = await supabase.from('subscription_plans').update(payload).eq('id', editing.id); if (error) throw error; toast('Plano atualizado.', 'success'); }
      else { const { error } = await supabase.from('subscription_plans').insert(payload); if (error) throw error; toast('Plano criado. Preços e recursos são lidos do banco no checkout.', 'success'); }
      setModalOpen(false); await load();
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const toggleArchive = async (plan: PlanRow) => {
    try {
      const archived = plan.status !== 'archived';
      const { error } = await supabase.from('subscription_plans').update({ status: archived ? 'archived' : 'active', archived_at: archived ? new Date().toISOString() : null }).eq('id', plan.id);
      if (error) throw error; toast(archived ? 'Plano arquivado. Assinaturas existentes não são alteradas.' : 'Plano reativado.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const duplicate = async (plan: PlanRow) => {
    try {
      const { error } = await supabase.from('subscription_plans').insert({ ...plan, id: undefined, name: `${plan.name} (cópia)`, status: 'inactive', archived_at: null, created_at: undefined, updated_at: undefined });
      if (error) throw error; toast('Plano duplicado como inativo.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const columns: Column<PlanRow>[] = [
    { key: 'name', label: 'Plano', sortValue: (r) => r.name, render: (r) => <div><div className="cell-title">{r.name}</div><div className="cell-sub" style={{ maxWidth: 320 }}>{r.description || 'Sem descrição'}</div></div> },
    { key: 'price', label: 'Preço', sortValue: (r) => r.price_cents, render: (r) => <div><div className="strong">{formatBRL(r.price_cents)}</div><div className="tiny muted">{periodicityLabel(r.periodicity)} · {r.interval_months} {r.interval_months === 1 ? 'mês' : 'meses'}{r.trial_days ? ` · teste ${r.trial_days}d` : ''}</div></div> },
    { key: 'features', label: 'Recursos liberados', render: (r) => <div className="row" style={{ gap: 4 }}>{FEATURE_KEYS.filter((k) => r.features?.[k]).map((k) => <Badge key={k} tone="primary">{FEATURE_LABELS[k].label}</Badge>)}{FEATURE_KEYS.every((k) => !r.features?.[k]) ? <span className="small muted">Nenhum recurso</span> : null}</div> },
    { key: 'subs', label: 'Assinantes ativos', sortValue: (r) => counts[r.id] ?? 0, render: (r) => <Badge tone={counts[r.id] ? 'info' : 'neutral'}>{counts[r.id] ?? 0}</Badge> },
    { key: 'status', label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status === 'active' ? 'Ativo' : r.status === 'inactive' ? 'Inativo' : 'Arquivado'}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        <button className="btn btn-ghost btn-icon btn-sm" title="Editar plano" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
        <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar plano" onClick={() => void duplicate(r)}><Copy size={15} /></button>
        <button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'archived' ? 'Reativar' : 'Arquivar'} onClick={() => void toggleArchive(r)}>{r.status === 'archived' ? <RotateCcw size={15} /> : <Archive size={15} />}</button>
      </div>
    ) },
  ];

  if (!isOwner) return <div className="stack"><PageHeader title="Planos de assinatura" /><Notice tone="warning">Somente a proprietária configura planos, preços, recursos e limites.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Planos de assinatura" subtitle="Crie planos personalizados com preço, periodicidade e recursos liberados. Nenhum preço fica fixo no código: o checkout sempre lê o valor atual do banco." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button><Button icon={Plus} onClick={openCreate}>Novo plano</Button></>} />
      <Notice tone="info">A cobrança é feita pela LIMOVE diretamente pela InfinitePay (Checkout Integrado). A API oficial não possui recorrência automática: cada renovação gera uma nova cobrança avulsa. O pagamento só libera o plano após confirmação no servidor.</Notice>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar plano…" aria-label="Buscar planos" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'active', label: 'Ativos', count: rows.filter((r) => r.status === 'active').length }, { id: 'inactive', label: 'Inativos', count: rows.filter((r) => r.status === 'inactive').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={CreditCard} emptyTitle="Nenhum plano cadastrado" emptyDescription="Crie o primeiro plano (ex.: Treino, Nutrição ou Completo) com os recursos que cada assinante pode acessar." emptyAction={<Button icon={Plus} onClick={openCreate}>Criar plano</Button>} pageSize={10} />
      </div>

      <Modal open={modalOpen} onClose={() => { if (!busy) setModalOpen(false); }} title={editing ? 'Editar plano' : 'Novo plano'} description="Os recursos marcados são aplicados no backend (RLS + get_my_entitlements) quando a cobrança obrigatória estiver ativa." size="xl" footer={<><Button variant="secondary" onClick={() => setModalOpen(false)} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={() => void save()}>{editing ? 'Salvar plano' : 'Criar plano'}</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome do plano" required className="span-2"><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Plano Treino, Plano Nutrição, Plano Completo" /></Field>
            <Field label="Descrição" className="span-2"><textarea className="textarea" rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Aparece no aplicativo do aluno antes de assinar" /></Field>
            <Field label="Preço (R$)" required hint={`Valor mínimo R$ 1,00. Cobrança em centavos: ${parsePriceToCents(form.price) ?? '—'}`}><Input inputMode="decimal" value={form.price} onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))} placeholder="49,90" /></Field>
            <Field label="Periodicidade" required hint={`Período de acesso: ${intervalMonthsForPeriodicity(form.periodicity)} ${intervalMonthsForPeriodicity(form.periodicity) === 1 ? 'mês' : 'meses'}`}><Select value={form.periodicity} onChange={(e) => setForm((p) => ({ ...p, periodicity: e.target.value }))}>{BILLING_PERIODS.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</Select></Field>
            <Field label="Dias de teste (trial)" hint="0 = sem teste. Ao iniciar manualmente como teste, o aluno acessa até o fim do período."><Input inputMode="numeric" value={form.trial_days} onChange={(e) => setForm((p) => ({ ...p, trial_days: e.target.value }))} /></Field>
            <Field label="Status"><Select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}><option value="active">Ativo (aparece no app)</option><option value="inactive">Inativo (oculto)</option><option value="archived">Arquivado</option></Select></Field>
            <Field label="Ordem de exibição"><Input inputMode="numeric" value={form.sort_order} onChange={(e) => setForm((p) => ({ ...p, sort_order: e.target.value }))} /></Field>
          </div>
          <div className="card-subtle stack">
            <div><div className="strong">Recursos liberados por este plano</div><div className="small muted">Recursos independentes: marque exatamente o que o assinante pode usar.</div></div>
            <div className="grid grid-2">
              {FEATURE_KEYS.map((key) => {
                const checked = Boolean(form.features[key]);
                return (
                  <label key={key} className={`equip-check ${checked ? 'checked' : ''}`} style={{ cursor: 'pointer' }}>
                    <input type="checkbox" checked={checked} onChange={(e) => setForm((p) => ({ ...p, features: { ...p.features, [key]: e.target.checked } }))} />
                    <span><strong>{FEATURE_LABELS[key].label}</strong><span className="small muted" style={{ display: 'block' }}>{FEATURE_LABELS[key].description}</span></span>
                    {checked ? <Check size={16} /> : null}
                  </label>
                );
              })}
            </div>
          </div>
          <Field label="Limites (JSON, opcional)" hint='Ex.: {"max_planos_alimentares": 3, "max_alunos": 50}. Use {} quando não houver limites.'><textarea className="textarea mono" rows={3} value={form.limits} onChange={(e) => setForm((p) => ({ ...p, limits: e.target.value }))} /></Field>
        </div>
      </Modal>
    </div>
  );
}
