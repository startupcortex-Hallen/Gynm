'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, BookOpen, Copy, Edit3, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { RECORD_STATUS_LABELS } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Select, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase, uploadMedia } from '@/lib/supabase';

interface ContentRow { id: string; title: string; subtitle: string | null; body: string | null; type: string; media_path: string | null; video_url: string | null; audience: string; status: string; is_featured: boolean; sort_order: number; created_at: string; }
interface FormState { title: string; subtitle: string; body: string; type: string; audience: string; status: string; is_featured: boolean; sort_order: number; video_url: string; media_path: string; }
const EMPTY: FormState = { title: '', subtitle: '', body: '', type: 'article', audience: 'all', status: 'active', is_featured: false, sort_order: 10, video_url: '', media_path: '' };
const TYPE_LABELS: Record<string, string> = { article: 'Artigo', tip: 'Dica', video: 'Vídeo' };
const AUDIENCE_LABELS: Record<string, string> = { all: 'Todos', students: 'Alunos', coaches: 'Treinadores' };

export default function ContentPage() {
  const { isOwner, can } = useAuth(); const { toast } = useToast(); const allowed = isOwner || can('can_manage_content');
  const [rows, setRows] = useState<ContentRow[]>([]); const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'article' | 'tip' | 'video'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<ContentRow | null>(null); const [form, setForm] = useState<FormState>(EMPTY); const [error, setError] = useState<string | null>(null); const [saving, setSaving] = useState(false); const [uploading, setUploading] = useState(false); const [deleting, setDeleting] = useState<ContentRow | null>(null); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { setLoading(true); const { data, error: e } = await supabase.from('content_items').select('*').order('sort_order'); if (e) toast(formatSupabaseError(e), 'error'); setRows((data ?? []) as ContentRow[]); setLoading(false); }, [toast]);
  useEffect(() => { void load(); }, [load]);
  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));
  const openCreate = () => { setEditing(null); setForm({ ...EMPTY, sort_order: rows.length + 1 }); setError(null); setOpen(true); };
  const openEdit = (r: ContentRow) => { setEditing(r); setForm({ title: r.title, subtitle: r.subtitle ?? '', body: r.body ?? '', type: r.type, audience: r.audience, status: r.status, is_featured: r.is_featured, sort_order: r.sort_order, video_url: r.video_url ?? '', media_path: r.media_path ?? '' }); setError(null); setOpen(true); };
  const save = async () => {
    if (form.title.trim().length < 3) { setError('Informe um título com pelo menos 3 caracteres.'); return; }
    if (form.type !== 'video' && form.body.trim().length < 10) { setError('Escreva o conteúdo do artigo ou dica.'); return; }
    setSaving(true); setError(null);
    try {
      const payload = { title: form.title.trim(), subtitle: form.subtitle.trim() || null, body: form.body.trim() || null, type: form.type, audience: form.audience, status: form.status, is_featured: form.is_featured, sort_order: form.sort_order, video_url: form.video_url.trim() || null, media_path: form.media_path || null };
      const res = editing ? await supabase.from('content_items').update(payload).eq('id', editing.id) : await supabase.from('content_items').insert({ ...payload, created_by: null });
      if (res.error) throw res.error; toast(editing ? 'Conteúdo atualizado.' : 'Conteúdo publicado.', 'success'); setOpen(false); await load();
    } catch (e) { setError(formatSupabaseError(e)); } finally { setSaving(false); }
  };
  const duplicate = async (r: ContentRow) => {
    try {
      const { id: _id, created_at: _c, ...copy } = r;
      const { error: e } = await supabase.from('content_items').insert({ ...copy, title: `${r.title} (cópia)`, status: 'inactive', is_featured: false, sort_order: r.sort_order + 1, created_by: null });
      if (e) throw e; toast('Conteúdo duplicado como inativo. Revise antes de publicar.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const setStatus = async (r: ContentRow, status: string) => {
    const { error: e } = await supabase.from('content_items').update({ status }).eq('id', r.id);
    if (e) toast(formatSupabaseError(e), 'error'); else { toast(status === 'archived' ? 'Conteúdo arquivado. Ele deixa de aparecer no app.' : status === 'active' ? 'Conteúdo publicado/reativado.' : 'Conteúdo desativado.', 'success'); await load(); }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return; setUploading(true);
    try { const path = await uploadMedia('exercise-media', file, 'content'); patch({ media_path: path }); toast('Arquivo enviado. Salve o conteúdo para confirmar.', 'success'); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setUploading(false); }
  };
  const confirmDelete = async () => { if (!deleting) return; setBusy(true); const { error: e } = await supabase.from('content_items').delete().eq('id', deleting.id); if (e) toast(formatSupabaseError(e), 'error'); else { toast('Conteúdo excluído.', 'success'); setDeleting(null); await load(); } setBusy(false); };

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => (tab === 'all' || r.type === tab) && (statusFilter === 'all' || r.status === statusFilter) && (!term || `${r.title} ${r.subtitle ?? ''} ${r.body ?? ''}`.toLowerCase().includes(term)));
  }, [rows, tab, statusFilter, q]);

  const columns: Column<ContentRow>[] = [
    { key: 'title', label: 'Conteúdo', sortValue: (r) => r.title, render: (r) => <div><div className="cell-title">{r.title}{r.is_featured ? <Badge tone="primary">Destaque</Badge> : null}</div><div className="cell-sub">{r.subtitle || r.body?.slice(0, 70) || '—'}</div></div> },
    { key: 'type', label: 'Tipo', sortValue: (r) => r.type, render: (r) => <Badge tone={r.type === 'video' ? 'info' : 'neutral'}>{TYPE_LABELS[r.type] ?? r.type}</Badge> },
    { key: 'audience', label: 'Público', render: (r) => <span className="small secondary">{AUDIENCE_LABELS[r.audience] ?? r.audience}</span> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{RECORD_STATUS_LABELS[r.status as keyof typeof RECORD_STATUS_LABELS] ?? r.status}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => allowed ? (
      <div className="table-actions" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
        <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => void duplicate(r)}><Copy size={15} /></button>
        {r.status === 'archived' ? <button className="btn btn-ghost btn-icon btn-sm" title="Reativar" onClick={() => void setStatus(r, 'active')}><RotateCcw size={15} /></button> : r.status === 'active' ? <button className="btn btn-ghost btn-icon btn-sm" title="Arquivar" onClick={() => void setStatus(r, 'archived')}><Archive size={15} /></button> : <button className="btn btn-ghost btn-icon btn-sm" title="Publicar" onClick={() => void setStatus(r, 'active')}><RotateCcw size={15} /></button>}
        <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleting(r)}><Trash2 size={15} color="var(--color-error)" /></button>
      </div>
    ) : <span className="small muted">Somente leitura</span> },
  ];

  return (
    <div className="stack">
      <PageHeader title="Conteúdos e vídeos" subtitle="Artigos, dicas e vídeos exibidos na página inicial do aluno. Os quatro conteúdos iniciais são originais e editáveis, duplicáveis e arquiváveis." actions={allowed ? <Button icon={Plus} onClick={openCreate}>Novo conteúdo</Button> : undefined} />
      {!allowed ? <Notice tone="warning">Você não tem permissão para gerenciar conteúdos.</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar">
          <div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por título, subtítulo ou texto…" aria-label="Buscar conteúdos" /></div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} style={{ width: 'auto' }} aria-label="Filtrar por status"><option value="all">Todos os status</option><option value="active">Ativos</option><option value="inactive">Inativos</option><option value="archived">Arquivados</option></Select>
        </div>
        <div style={{ padding: '10px 16px 0' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'article', label: 'Artigos', count: rows.filter((r) => r.type === 'article').length }, { id: 'tip', label: 'Dicas', count: rows.filter((r) => r.type === 'tip').length }, { id: 'video', label: 'Vídeos', count: rows.filter((r) => r.type === 'video').length }]} /></div>
        <div style={{ padding: '0 16px 12px', color: 'var(--color-text-muted)', fontSize: 12.5 }}>{filtered.length} conteúdo{filtered.length === 1 ? '' : 's'} encontrado{filtered.length === 1 ? '' : 's'}</div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={BookOpen} emptyTitle="Nenhum conteúdo encontrado" emptyDescription="Ajuste a busca/filtros ou publique artigos, dicas e vídeos para orientar os alunos." emptyAction={allowed && !rows.length ? <Button icon={Plus} onClick={openCreate}>Publicar conteúdo</Button> : undefined} pageSize={10} />
      </div>
      <Modal open={open} onClose={() => { if (!saving) setOpen(false); }} title={editing ? 'Editar conteúdo' : 'Novo conteúdo'} description="Artigos, dicas e vídeos aparecem na aba Início do app do aluno." size="lg" footer={<><Button variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void save()}>{editing ? 'Salvar alterações' : 'Publicar conteúdo'}</Button></>}>
        <div className="stack">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="form-grid">
            <Field label="Título" required className="span-2"><Input value={form.title} onChange={(e) => patch({ title: e.target.value })} /></Field>
            <Field label="Subtítulo" className="span-2"><Input value={form.subtitle} onChange={(e) => patch({ subtitle: e.target.value })} /></Field>
            <Field label="Tipo"><Select value={form.type} onChange={(e) => patch({ type: e.target.value })}>{Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Público"><Select value={form.audience} onChange={(e) => patch({ audience: e.target.value })}>{Object.entries(AUDIENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Status"><Select value={form.status} onChange={(e) => patch({ status: e.target.value })}>{Object.entries(RECORD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Ordem"><Input type="number" value={form.sort_order} onChange={(e) => patch({ sort_order: Number(e.target.value) || 0 })} /></Field>
            <Field label="Texto / corpo do conteúdo" className="span-2"><Textarea rows={7} value={form.body} onChange={(e) => patch({ body: e.target.value })} /></Field>
            <Field label="URL de vídeo externo (opcional)" hint="Use apenas vídeos próprios ou com licença adequada" className="span-2"><Input value={form.video_url} onChange={(e) => patch({ video_url: e.target.value })} placeholder="https://…" /></Field>
            <div className="span-2 card-subtle stack">
              <div className="row-between"><div><strong>Arquivo de vídeo ou capa (opcional)</strong><div className="small muted">MP4, WebM, JPG, PNG, WebP ou GIF enviado ao Storage.</div></div><label className={`btn btn-secondary btn-sm ${uploading ? 'disabled' : ''}`} style={{ cursor: 'pointer', opacity: uploading ? 0.6 : 1 }}><Upload size={14} />{uploading ? 'Enviando…' : 'Enviar arquivo'}<input type="file" accept="video/mp4,video/webm,image/*" hidden disabled={uploading} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
              {form.media_path ? <div className="row"><Badge tone="success">Arquivo enviado</Badge><span className="small secondary truncate">{form.media_path}</span><button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => patch({ media_path: '' })} aria-label="Remover arquivo"><X size={14} /></button></div> : <div className="small muted">Nenhum arquivo enviado.</div>}
            </div>
            <label className="check-item span-2"><input type="checkbox" checked={form.is_featured} onChange={(e) => patch({ is_featured: e.target.checked })} /> Destacar na página inicial</label>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={confirmDelete} loading={busy} title="Excluir conteúdo" confirmLabel="Excluir definitivamente" message={<>Excluir <strong>{deleting?.title}</strong>? Esta ação não pode ser desfeita. Se quiser apenas retirá-lo do app, arquive-o.</>} />
    </div>
  );
}
