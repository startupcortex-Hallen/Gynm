'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Copy, Edit3, Plus, RotateCcw, Search, Target, Trash2 } from 'lucide-react';
import { DIFFICULTY_LABELS, RECORD_STATUS_LABELS } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Select, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface MethodRow { id: string; slug: string; name: string; short_description: string | null; description: string | null; config: { tags?: string[] }; level_min: string; requires_supervision: boolean; status: string; sort_order: number; is_seed: boolean; }
interface FormState { name: string; slug: string; short_description: string; description: string; tagsText: string; level_min: string; requires_supervision: boolean; status: string; sort_order: number; }
const EMPTY: FormState = { name: '', slug: '', short_description: '', description: '', tagsText: '', level_min: 'beginner', requires_supervision: false, status: 'active', sort_order: 10 };
const slugify = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function MethodsPage() {
  const { can, isOwner } = useAuth(); const { toast } = useToast(); const allowed = isOwner || can('can_manage_catalog');
  const [rows, setRows] = useState<MethodRow[]>([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<MethodRow | null>(null); const [form, setForm] = useState<FormState>(EMPTY); const [error, setError] = useState<string | null>(null); const [saving, setSaving] = useState(false); const [deleting, setDeleting] = useState<MethodRow | null>(null); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { setLoading(true); const { data, error: e } = await supabase.from('training_methods').select('*').order('sort_order'); if (e) toast(formatSupabaseError(e), 'error'); setRows((data ?? []) as MethodRow[]); setLoading(false); }, [toast]);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => (statusFilter === 'all' || r.status === statusFilter) && (!t || [r.name, r.slug, r.short_description, r.description, ...(r.config?.tags ?? [])].filter(Boolean).join(' ').toLowerCase().includes(t))); }, [rows, q, statusFilter]);
  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));
  const openCreate = () => { setEditing(null); setForm({ ...EMPTY, sort_order: rows.length + 1 }); setError(null); setOpen(true); };
  const openEdit = (r: MethodRow) => { setEditing(r); setForm({ name: r.name, slug: r.slug, short_description: r.short_description ?? '', description: r.description ?? '', tagsText: (r.config?.tags ?? []).join(', '), level_min: r.level_min, requires_supervision: r.requires_supervision, status: r.status, sort_order: r.sort_order }); setError(null); setOpen(true); };
  const save = async () => {
    if (form.name.trim().length < 2) { setError('Informe o nome do método.'); return; }
    setSaving(true); setError(null);
    try {
      const payload = { name: form.name.trim(), slug: (form.slug.trim() || slugify(form.name)).toLowerCase(), short_description: form.short_description.trim() || null, description: form.description.trim() || null, config: { tags: form.tagsText.split(',').map((t) => t.trim()).filter(Boolean) }, level_min: form.level_min, requires_supervision: form.requires_supervision, status: form.status, sort_order: form.sort_order };
      const res = editing ? await supabase.from('training_methods').update(payload).eq('id', editing.id) : await supabase.from('training_methods').insert({ ...payload, is_seed: false });
      if (res.error) throw res.error; toast(editing ? 'Método atualizado.' : 'Método criado.', 'success'); setOpen(false); await load();
    } catch (e) { setError(formatSupabaseError(e)); } finally { setSaving(false); }
  };
  const duplicate = async (r: MethodRow) => {
    try {
      const suffix = crypto.randomUUID().slice(0, 5);
      const { error: e } = await supabase.from('training_methods').insert({ name: `${r.name} (cópia)`, slug: `${r.slug}-copia-${suffix}`, short_description: r.short_description, description: r.description, config: r.config ?? {}, level_min: r.level_min, requires_supervision: r.requires_supervision, status: 'active', sort_order: r.sort_order + 1, is_seed: false });
      if (e) throw e; toast('Método duplicado. Revise o nome e as instruções da cópia.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const setStatus = async (r: MethodRow, status: string) => { const { error: e } = await supabase.from('training_methods').update({ status }).eq('id', r.id); if (e) toast(formatSupabaseError(e), 'error'); else { toast(status === 'archived' ? 'Método arquivado. O histórico foi preservado.' : status === 'active' ? 'Método reativado.' : 'Status atualizado.', 'success'); await load(); } };
  const confirmDelete = async () => { if (!deleting) return; setBusy(true); const { error: e } = await supabase.from('training_methods').delete().eq('id', deleting.id); if (e) toast(formatSupabaseError(e), 'error'); else { toast('Método excluído.', 'success'); setDeleting(null); await load(); } setBusy(false); };

  const columns: Column<MethodRow>[] = [
    { key: 'name', label: 'Método', sortValue: (r) => r.name, render: (r) => <div><div className="cell-title">{r.name}{r.is_seed ? <Badge tone="neutral">Inicial editável</Badge> : null}</div><div className="cell-sub">{r.short_description || r.slug}</div></div> },
    { key: 'level', label: 'Nível mínimo', sortValue: (r) => r.level_min, render: (r) => <Badge tone={r.level_min === 'beginner' ? 'success' : r.level_min === 'intermediate' ? 'warning' : 'error'}>{DIFFICULTY_LABELS[r.level_min as keyof typeof DIFFICULTY_LABELS]}</Badge> },
    { key: 'sup', label: 'Supervisão', render: (r) => r.requires_supervision ? <Badge tone="warning">Exige supervisão</Badge> : <span className="small muted">Não exige</span> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{RECORD_STATUS_LABELS[r.status as keyof typeof RECORD_STATUS_LABELS] ?? r.status}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => allowed ? (
      <div className="table-actions" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
        <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => void duplicate(r)}><Copy size={15} /></button>
        {r.status === 'archived' ? <button className="btn btn-ghost btn-icon btn-sm" title="Reativar" onClick={() => void setStatus(r, 'active')}><RotateCcw size={15} /></button> : <button className="btn btn-ghost btn-icon btn-sm" title="Arquivar" onClick={() => void setStatus(r, 'archived')}><Archive size={15} /></button>}
        <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleting(r)}><Trash2 size={15} color="var(--color-error)" /></button>
      </div>
    ) : <span className="small muted">Somente leitura</span> },
  ];

  return (
    <div className="stack">
      <PageHeader title="Métodos de treinamento" subtitle="Biblioteca administrável de métodos. O construtor alerta quando um método não é adequado ao nível do aluno; todos os métodos iniciais são editáveis, duplicáveis e arquiváveis." actions={allowed ? <Button icon={Plus} onClick={openCreate}>Novo método</Button> : undefined} />
      {!allowed ? <Notice tone="warning">Você não tem permissão para gerenciar métodos. Solicite à proprietária a permissão “Gerenciar catálogo”.</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar método, descrição, tag…" aria-label="Buscar métodos" /></div></div>
        <div style={{ padding: '10px 16px 0' }}><Tabs value={statusFilter} onChange={setStatusFilter} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'active', label: 'Ativos', count: rows.filter((r) => r.status === 'active').length }, { id: 'inactive', label: 'Inativos', count: rows.filter((r) => r.status === 'inactive').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }]} /></div>
        <div style={{ padding: '0 16px 12px', color: 'var(--color-text-muted)', fontSize: 12.5 }}>{filtered.length} método{filtered.length === 1 ? '' : 's'} encontrado{filtered.length === 1 ? '' : 's'}</div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Target} emptyTitle="Nenhum método encontrado" emptyDescription="Ajuste a busca ou os filtros, ou cadastre um novo método de treinamento." emptyAction={allowed && !rows.length ? <Button icon={Plus} onClick={openCreate}>Cadastrar método</Button> : undefined} pageSize={12} />
      </div>
      <Modal open={open} onClose={() => { if (!saving) setOpen(false); }} title={editing ? 'Editar método' : 'Novo método'} description={editing?.is_seed ? 'Método inicial do catálogo — edite livremente.' : 'Preencha os dados do método de treinamento.'} footer={<><Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void save()}>{editing ? 'Salvar alterações' : 'Criar método'}</Button></>}>
        <div className="stack">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome" required className="span-2"><Input value={form.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex.: Drop set" /></Field>
            <Field label="Identificador (slug)" hint="Gerado automaticamente se vazio"><Input value={form.slug} onChange={(e) => patch({ slug: e.target.value })} /></Field>
            <Field label="Ordem"><Input type="number" value={form.sort_order} onChange={(e) => patch({ sort_order: Number(e.target.value) || 0 })} /></Field>
            <Field label="Nível mínimo"><Select value={form.level_min} onChange={(e) => patch({ level_min: e.target.value })}>{Object.entries(DIFFICULTY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Status"><Select value={form.status} onChange={(e) => patch({ status: e.target.value })}>{Object.entries(RECORD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Descrição curta" className="span-2"><Input value={form.short_description} onChange={(e) => patch({ short_description: e.target.value })} /></Field>
            <Field label="Como aplicar" className="span-2"><Textarea value={form.description} onChange={(e) => patch({ description: e.target.value })} rows={4} /></Field>
            <Field label="Tags" hint="Separe por vírgula" className="span-2"><Input value={form.tagsText} onChange={(e) => patch({ tagsText: e.target.value })} placeholder="intensidade, séries, avançado" /></Field>
            <label className="check-item span-2"><input type="checkbox" checked={form.requires_supervision} onChange={(e) => patch({ requires_supervision: e.target.checked })} /> Exige supervisão profissional presencial</label>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={confirmDelete} loading={busy} title="Excluir método" confirmLabel="Excluir definitivamente" message={<><strong>{deleting?.name}</strong> será excluído permanentemente. Se estiver em uso em treinos ou modelos, a exclusão será bloqueada — nesse caso, arquive o método para preservar os registros.</>} />
    </div>
  );
}
