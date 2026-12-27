'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Archive, Boxes, Clock, Copy, Edit3, ImagePlus, LayoutGrid, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import {
  EQUIPMENT_KIT, EQUIPMENT_KIT_CATEGORIES, RECORD_STATUS_LABELS, equipmentKitByCategory, formatDateTime, getEquipmentKitItem, resolveEquipmentKitKey,
  suggestEquipmentKitKey, type EquipmentKitCategoryId,
} from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { Equipment3D } from '@/components/equipment-3d';
import { publicMediaUrl, supabase, uploadMedia } from '@/lib/supabase';

interface EquipmentRow {
  id: string; name: string; alternative_name: string | null; category_id: string | null; description: string | null; manufacturer: string | null;
  primary_muscle_group_id: string | null; instructions: string | null; cautions: string | null; status: string; tags: string[]; illustration_key: string | null;
  is_seed: boolean; created_at: string; updated_at: string; category?: { name: string } | null; primary_muscle?: { name: string } | null;
  equipment_media?: Array<{ id: string; storage_path: string | null; external_url: string | null; kind: string; is_primary: boolean; alt_text: string | null }>;
}
interface FormState { name: string; alternative_name: string; category_id: string; description: string; manufacturer: string; primary_muscle_group_id: string; instructions: string; cautions: string; status: string; tagsText: string; illustration_key: string; }
const EMPTY: FormState = { name: '', alternative_name: '', category_id: '', description: '', manufacturer: '', primary_muscle_group_id: '', instructions: '', cautions: '', status: 'active', tagsText: '', illustration_key: 'weight-stack-machine' };

function kitCategoryOf(illustrationKey: string | null | undefined): EquipmentKitCategoryId {
  return getEquipmentKitItem(illustrationKey).category;
}

export default function EquipmentPage() {
  const { can, isOwner } = useAuth();
  const { toast } = useToast();
  const allowed = isOwner || can('can_manage_catalog');
  const [rows, setRows] = useState<EquipmentRow[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [muscles, setMuscles] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'catalog' | 'kit'>('catalog');
  const [galleryCategory, setGalleryCategory] = useState<EquipmentKitCategoryId>('peito');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'archived' | 'all'>('active');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [kitFilter, setKitFilter] = useState<'all' | EquipmentKitCategoryId>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [kitCategory, setKitCategory] = useState<EquipmentKitCategoryId>('peito');
  const [iconTouched, setIconTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<EquipmentRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [historyOf, setHistoryOf] = useState<EquipmentRow | null>(null);
  const [history, setHistory] = useState<Array<{ id: number; action: string; changed_at: string; snapshot: Record<string, unknown> }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [eq, cats, mus] = await Promise.all([
        supabase.from('equipment').select('*, category:equipment_categories!equipment_category_id_fkey(name), primary_muscle:muscle_groups!equipment_primary_muscle_group_id_fkey(name), equipment_media(id, storage_path, external_url, kind, is_primary, alt_text)').order('name'),
        supabase.from('equipment_categories').select('id, name').order('sort_order'),
        supabase.from('muscle_groups').select('id, name').order('sort_order'),
      ]);
      const err = [eq, cats, mus].find((r) => r.error)?.error; if (err) throw err;
      setRows((eq.data ?? []) as unknown as EquipmentRow[]);
      setCategories((cats.data ?? []) as Array<{ id: string; name: string }>);
      setMuscles((mus.data ?? []) as Array<{ id: string; name: string }>);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = debounced.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.category_id !== categoryFilter) return false;
      if (kitFilter !== 'all' && kitCategoryOf(r.illustration_key) !== kitFilter) return false;
      if (!term) return true;
      const kit = getEquipmentKitItem(r.illustration_key);
      return [r.name, r.alternative_name, r.description, r.manufacturer, kit.name, ...(r.tags ?? [])].filter(Boolean).join(' ').toLowerCase().includes(term);
    });
  }, [rows, debounced, statusFilter, categoryFilter, kitFilter]);

  const kitUsage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) { const key = resolveEquipmentKitKey(row.illustration_key); counts.set(key, (counts.get(key) ?? 0) + 1); }
    return counts;
  }, [rows]);

  const openCreate = (preset?: { name?: string; illustration_key?: string }) => {
    const key = resolveEquipmentKitKey(preset?.illustration_key ?? EMPTY.illustration_key);
    setEditing(null);
    setForm({ ...EMPTY, name: preset?.name ?? '', illustration_key: key });
    setKitCategory(kitCategoryOf(key));
    setIconTouched(Boolean(preset?.illustration_key));
    setError(null);
    setFormOpen(true);
  };
  const openEdit = (row: EquipmentRow) => {
    const key = resolveEquipmentKitKey(row.illustration_key);
    setEditing(row);
    setForm({ name: row.name, alternative_name: row.alternative_name ?? '', category_id: row.category_id ?? '', description: row.description ?? '', manufacturer: row.manufacturer ?? '', primary_muscle_group_id: row.primary_muscle_group_id ?? '', instructions: row.instructions ?? '', cautions: row.cautions ?? '', status: row.status, tagsText: (row.tags ?? []).join(', '), illustration_key: key });
    setKitCategory(kitCategoryOf(key));
    setIconTouched(true);
    setError(null);
    setFormOpen(true);
  };
  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));
  const chooseKitIcon = (key: string) => { setIconTouched(true); setKitCategory(kitCategoryOf(key)); patch({ illustration_key: key }); };
  const changeName = (value: string) => {
    const suggestion = suggestEquipmentKitKey(value);
    if (suggestion && !iconTouched) { setKitCategory(kitCategoryOf(suggestion)); patch({ name: value, illustration_key: suggestion }); return; }
    patch({ name: value });
  };

  const save = async () => {
    if (form.name.trim().length < 2) { setError('Informe o nome do aparelho.'); return; }
    setSaving(true); setError(null);
    try {
      const payload = { name: form.name.trim(), alternative_name: form.alternative_name.trim() || null, category_id: form.category_id || null, description: form.description.trim() || null, manufacturer: form.manufacturer.trim() || null, primary_muscle_group_id: form.primary_muscle_group_id || null, instructions: form.instructions.trim() || null, cautions: form.cautions.trim() || null, status: form.status, tags: form.tagsText.split(',').map((t) => t.trim()).filter(Boolean), illustration_key: resolveEquipmentKitKey(form.illustration_key), archived_at: form.status === 'archived' ? (editing?.status === 'archived' ? undefined : new Date().toISOString()) : null };
      let id = editing?.id;
      if (editing) { const { error: e } = await supabase.from('equipment').update(payload).eq('id', editing.id); if (e) throw e; }
      else { const { data, error: e } = await supabase.from('equipment').insert({ ...payload, is_seed: false, created_by: null }).select('id').single(); if (e) throw e; id = data.id as string; }
      toast(editing ? 'Aparelho atualizado.' : 'Aparelho cadastrado.', 'success'); setFormOpen(false); await load();
      if (!editing && id) { const created = (await supabase.from('equipment').select('*, category:equipment_categories!equipment_category_id_fkey(name), primary_muscle:muscle_groups!equipment_primary_muscle_group_id_fkey(name), equipment_media(id, storage_path, external_url, kind, is_primary, alt_text)').eq('id', id).single()).data as unknown as EquipmentRow | null; if (created) openEdit(created); }
    } catch (e) { setError(formatSupabaseError(e)); } finally { setSaving(false); }
  };

  const refreshEditing = async (id: string) => {
    const row = (await supabase.from('equipment').select('*, category:equipment_categories!equipment_category_id_fkey(name), primary_muscle:muscle_groups!equipment_primary_muscle_group_id_fkey(name), equipment_media(id, storage_path, external_url, kind, is_primary, alt_text)').eq('id', id).single()).data as unknown as EquipmentRow | null;
    if (row) { setEditing(row); setRows((prev) => prev.map((r) => r.id === row.id ? row : r)); }
  };

  const duplicate = async (row: EquipmentRow) => {
    try {
      const { id: _i, created_at: _c, updated_at: _u, category: _cat, primary_muscle: _pm, equipment_media: _m, ...copy } = row;
      const { error: e } = await supabase.from('equipment').insert({ ...copy, name: `${row.name} (cópia)`, illustration_key: resolveEquipmentKitKey(row.illustration_key), is_seed: false, status: 'active', archived_at: null });
      if (e) throw e; toast('Aparelho duplicado.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const setStatus = async (row: EquipmentRow, status: string) => {
    try { const { error: e } = await supabase.from('equipment').update({ status, archived_at: status === 'archived' ? new Date().toISOString() : null }).eq('id', row.id); if (e) throw e; toast('Status atualizado.', 'success'); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const confirmDelete = async () => {
    if (!deleting) return; setDeleteBusy(true);
    try { const { error: e } = await supabase.from('equipment').delete().eq('id', deleting.id); if (e) throw e; toast('Aparelho excluído.', 'success'); setDeleting(null); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setDeleteBusy(false); }
  };
  const upload = async (file: File | undefined) => {
    if (!file || !editing) return; setUploading(true);
    try {
      const path = await uploadMedia('equipment-media', file, `equipment/${editing.id}`);
      const kind = file.type.startsWith('video/') ? 'video' : file.type === 'image/gif' ? 'gif' : 'image';
      const { error: e } = await supabase.from('equipment_media').insert({ equipment_id: editing.id, kind, storage_path: path, alt_text: `${editing.name} — imagem`, is_primary: kind === 'image' && !(editing.equipment_media ?? []).some((m) => m.is_primary), source: 'Enviado pela equipe', license: 'Uso próprio autorizado' });
      if (e) throw e; toast('Mídia enviada.', 'success'); await refreshEditing(editing.id);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setUploading(false); }
  };
  const removeMedia = async (mediaId: string) => {
    if (!editing) return;
    try { const { error: e } = await supabase.from('equipment_media').delete().eq('id', mediaId); if (e) throw e; await refreshEditing(editing.id); toast('Mídia removida.', 'success'); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const openHistory = async (row: EquipmentRow) => {
    setHistoryOf(row); setHistory([]);
    const { data, error: e } = await supabase.from('equipment_history').select('id, action, changed_at, snapshot').eq('equipment_id', row.id).order('changed_at', { ascending: false }).limit(30);
    if (e) toast(formatSupabaseError(e), 'error'); else setHistory((data ?? []) as typeof history);
  };

  const columns: Column<EquipmentRow>[] = [
    { key: 'name', label: 'Aparelho', sortValue: (r) => r.name, render: (r) => { const m = (r.equipment_media ?? [])[0]; const url = m?.storage_path ? publicMediaUrl('equipment-media', m.storage_path) : m?.external_url; return <div className="cell-media"><span className="thumb" style={{ background: 'transparent' }}>{url && m?.kind !== 'video' ? <img src={url} alt="" /> : <Equipment3D kitKey={r.illustration_key} size={42} flat />}</span><div><div className="cell-title">{r.name}</div><div className="cell-sub">{r.alternative_name || r.manufacturer || getEquipmentKitItem(r.illustration_key).name}</div></div></div>; } },
    { key: 'category', label: 'Categoria', sortValue: (r) => r.category?.name ?? '', render: (r) => <span>{r.category?.name ?? '—'}</span> },
    { key: 'kit', label: 'Categoria do kit', sortValue: (r) => kitCategoryOf(r.illustration_key), render: (r) => { const cat = EQUIPMENT_KIT_CATEGORIES.find((c) => c.id === kitCategoryOf(r.illustration_key)); return <Badge tone="neutral">{cat?.label ?? 'Geral'}</Badge>; } },
    { key: 'muscle', label: 'Grupo relacionado', render: (r) => <span className="secondary small">{r.primary_muscle?.name ?? '—'}</span> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{RECORD_STATUS_LABELS[r.status as keyof typeof RECORD_STATUS_LABELS] ?? r.status}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => allowed ? (
      <div className="table-actions" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-ghost btn-icon btn-sm" title="Histórico" onClick={() => void openHistory(r)}><Clock size={15} /></button>
        <button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
        <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => void duplicate(r)}><Copy size={15} /></button>
        {r.status === 'archived' ? <button className="btn btn-ghost btn-icon btn-sm" title="Reativar" onClick={() => void setStatus(r, 'active')}><RotateCcw size={15} /></button> : <button className="btn btn-ghost btn-icon btn-sm" title="Arquivar" onClick={() => void setStatus(r, 'archived')}><Archive size={15} /></button>}
        <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleting(r)}><Trash2 size={15} color="var(--color-error)" /></button>
      </div>
    ) : <span className="small muted">Somente leitura</span> },
  ];

  const galleryItems = equipmentKitByCategory(galleryCategory);
  const selectedKit = getEquipmentKitItem(form.illustration_key);
  const selectedKitCategory = EQUIPMENT_KIT_CATEGORIES.find((c) => c.id === kitCategoryOf(form.illustration_key));

  return (
    <div className="stack">
      <PageHeader title="Aparelhos e equipamentos" subtitle="Kit 3D completo por categoria (peito, costas, bíceps, tríceps, pernas, cardio e mais) para representar cada máquina da academia. Levantamento e edição feitos apenas pela equipe/instrutor com permissão de catálogo." actions={allowed ? <Button icon={Plus} onClick={() => openCreate()}>Novo aparelho</Button> : undefined} />
      {!allowed ? <Notice tone="warning">Você não tem permissão para gerenciar a biblioteca de aparelhos. Solicite à proprietária a permissão “Gerenciar catálogo”.</Notice> : null}

      <Tabs value={view} onChange={setView} tabs={[
        { id: 'catalog', label: 'Catálogo de aparelhos', icon: LayoutGrid, count: rows.length },
        { id: 'kit', label: 'Kit 3D por categoria', icon: Boxes, count: EQUIPMENT_KIT.length },
      ]} />

      {view === 'kit' ? (
        <div className="stack">
          <div className="card stack" style={{ gap: 12 }}>
            <div className="row-between">
              <div><h2 className="card-title">Kit 3D de aparelhos</h2><p className="small muted">Cada ícone representa uma máquina ou acessório real de academia. Escolha uma categoria e use o ícone ao cadastrar um aparelho.</p></div>
              <Badge tone="primary">{EQUIPMENT_KIT.length} ícones 3D · {EQUIPMENT_KIT_CATEGORIES.length} categorias</Badge>
            </div>
            <div className="week-tabs" role="tablist" aria-label="Categorias do kit 3D">
              {EQUIPMENT_KIT_CATEGORIES.map((category) => (
                <button key={category.id} type="button" role="tab" aria-selected={galleryCategory === category.id} className={`week-tab ${galleryCategory === category.id ? 'active' : ''}`} onClick={() => setGalleryCategory(category.id)}>
                  {category.label} · {equipmentKitByCategory(category.id).length}
                </button>
              ))}
            </div>
          </div>
          <div className="kit-gallery">
            {galleryItems.map((item) => {
              const usage = kitUsage.get(item.key) ?? 0;
              return (
                <div key={item.key} className="kit-card">
                  <Equipment3D kitKey={item.key} size={88} />
                  <div className="kit-card-name">{item.name}</div>
                  <div className="tiny muted mono">{item.key}</div>
                  <Badge tone={usage > 0 ? 'success' : 'neutral'}>{usage > 0 ? `${usage} no catálogo` : 'Ainda sem uso'}</Badge>
                  {allowed ? <div className="kit-card-actions"><Button size="sm" variant="secondary" icon={Plus} onClick={() => openCreate({ name: item.name, illustration_key: item.key })}>Cadastrar com este ícone</Button></div> : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
      <div className="table-card">
        <div className="table-toolbar">
          <div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar aparelho, categoria do kit, fabricante, tag…" /></div>
          <Select value={kitFilter} onChange={(e) => setKitFilter(e.target.value as 'all' | EquipmentKitCategoryId)} style={{ width: 'auto' }} aria-label="Filtrar por categoria do kit 3D"><option value="all">Todas as categorias do kit</option>{EQUIPMENT_KIT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select>
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} style={{ width: 'auto' }} aria-label="Filtrar por tipo de equipamento"><option value="all">Todos os tipos</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </div>
        <div style={{ padding: '10px 16px 0' }}><Tabs value={statusFilter} onChange={setStatusFilter} tabs={[{ id: 'active', label: 'Ativos', count: rows.filter((r) => r.status === 'active').length }, { id: 'inactive', label: 'Inativos', count: rows.filter((r) => r.status === 'inactive').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }, { id: 'all', label: 'Todos', count: rows.length }]} /></div>
        <div style={{ padding: '0 16px 12px', color: 'var(--color-text-muted)', fontSize: 12.5 }}>{filtered.length} aparelho{filtered.length === 1 ? '' : 's'}</div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Activity} emptyTitle="Nenhum aparelho encontrado" emptyDescription="Ajuste os filtros ou cadastre um novo aparelho escolhendo um ícone do kit 3D." pageSize={12} />
      </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Editar aparelho' : 'Novo aparelho'} description="Cadastro completo com ícone 3D do kit, instruções, cuidados e galeria de mídias." size="lg" footer={<><Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void save()}>{editing ? 'Salvar alterações' : 'Cadastrar aparelho'}</Button></>}>
        <div className="stack">
          {error ? <Notice tone="error">{error}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome" required className="span-2"><Input value={form.name} onChange={(e) => changeName(e.target.value)} placeholder="Ex.: Cadeira extensora" /></Field>
            <Field label="Nome alternativo"><Input value={form.alternative_name} onChange={(e) => patch({ alternative_name: e.target.value })} /></Field>
            <Field label="Fabricante (opcional)"><Input value={form.manufacturer} onChange={(e) => patch({ manufacturer: e.target.value })} /></Field>
            <Field label="Tipo de equipamento"><Select value={form.category_id} onChange={(e) => patch({ category_id: e.target.value })}><option value="">Selecione…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Grupo muscular relacionado"><Select value={form.primary_muscle_group_id} onChange={(e) => patch({ primary_muscle_group_id: e.target.value })}><option value="">Nenhum</option>{muscles.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <Field label="Status"><Select value={form.status} onChange={(e) => patch({ status: e.target.value })}>{Object.entries(RECORD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Descrição" className="span-2"><Textarea value={form.description} onChange={(e) => patch({ description: e.target.value })} rows={2} /></Field>
            <Field label="Instruções de utilização" className="span-2"><Textarea value={form.instructions} onChange={(e) => patch({ instructions: e.target.value })} rows={3} /></Field>
            <Field label="Cuidados" className="span-2"><Textarea value={form.cautions} onChange={(e) => patch({ cautions: e.target.value })} rows={2} /></Field>
            <Field label="Tags" hint="Separe por vírgula" className="span-2"><Input value={form.tagsText} onChange={(e) => patch({ tagsText: e.target.value })} /></Field>
          </div>

          <Field label="Ícone 3D do aparelho" required hint="Escolha a categoria e o desenho que representa a máquina. Ao digitar o nome, sugerimos automaticamente o ícone.">
            <div className="stack" style={{ gap: 10 }}>
              <div className="kit-selected">
                <Equipment3D kitKey={form.illustration_key} size={86} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="kit-selected-name">{selectedKit.name}</div>
                  <div className="small muted">{selectedKitCategory?.label ?? 'Geral'} · {selectedKit.key}</div>
                  <div className="tiny muted" style={{ marginTop: 3 }}>{iconTouched ? 'Ícone escolhido manualmente.' : 'Ícone sugerido pelo nome — você pode trocar.'}</div>
                </div>
              </div>
              <Tabs value={kitCategory} onChange={setKitCategory} tabs={EQUIPMENT_KIT_CATEGORIES.map((c) => ({ id: c.id, label: c.label, count: equipmentKitByCategory(c.id).length }))} />
              <div className="kit-grid" role="radiogroup" aria-label="Ícones 3D disponíveis">
                {equipmentKitByCategory(kitCategory).map((item) => (
                  <button key={item.key} type="button" role="radio" aria-checked={selectedKit.key === item.key} aria-label={item.name} title={item.name} className={`kit-option ${selectedKit.key === item.key ? 'active' : ''}`} onClick={() => chooseKitIcon(item.key)}>
                    <Equipment3D kitKey={item.key} size={62} />
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </Field>

          {editing ? (
            <div className="card-subtle stack">
              <div className="row-between"><div><div className="strong">Galeria de mídias</div><div className="small muted">Imagem principal, fotos, GIFs ou vídeos do aparelho.</div></div><label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', opacity: uploading ? 0.6 : 1 }}><Upload size={14} />{uploading ? 'Enviando…' : 'Enviar mídia'}<input type="file" accept="image/*,video/mp4,video/webm" hidden disabled={uploading} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
              {(editing.equipment_media ?? []).length === 0 ? <div className="small muted">Sem fotos próprias. O ícone 3D do kit representa o aparelho até que uma mídia licenciada seja enviada.</div> : <div className="row">{(editing.equipment_media ?? []).map((m) => { const url = m.storage_path ? publicMediaUrl('equipment-media', m.storage_path) : m.external_url; return <div key={m.id} style={{ position: 'relative', width: 108 }}><div className="thumb thumb-lg" style={{ width: 108, height: 82 }}>{url && m.kind !== 'video' ? <img src={url} alt={m.alt_text ?? ''} /> : <ImagePlus size={22} />}</div><button type="button" className="btn btn-ghost btn-icon btn-sm" style={{ position: 'absolute', top: -5, right: -5, background: 'var(--color-surface-elevated)', border: '1px solid var(--color-border)' }} onClick={() => void removeMedia(m.id)} aria-label="Remover mídia"><X size={12} /></button><div className="tiny muted" style={{ marginTop: 3 }}>{m.kind}{m.is_primary ? ' · principal' : ''}</div></div>; })}</div>}
            </div>
          ) : <Notice tone="info">Cadastre o aparelho para adicionar fotos e vídeos. O ícone 3D escolhido já fica disponível no app do aluno.</Notice>}
        </div>
      </Modal>

      <Modal open={Boolean(historyOf)} onClose={() => setHistoryOf(null)} title={`Histórico — ${historyOf?.name ?? ''}`} description="Últimas 30 alterações registradas automaticamente." size="lg">
        {history.length === 0 ? <EmptyState icon={Clock} title="Sem alterações registradas" description="O histórico começa a partir da próxima edição." /> : <div className="timeline">{history.map((h) => <div key={h.id} className="timeline-item"><div className="timeline-dot"><Clock size={14} /></div><div><div className="strong">{h.action === 'insert' ? 'Cadastro' : h.action === 'update' ? 'Atualização' : h.action === 'delete' ? 'Exclusão' : 'Alteração'}</div><div className="small muted">{formatDateTime(h.changed_at)}</div></div></div>)}</div>}
      </Modal>
      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={confirmDelete} loading={deleteBusy} title="Excluir aparelho" confirmLabel="Excluir definitivamente" message={<><strong>{deleting?.name}</strong> será excluído. Se houver vínculo com exercícios ou histórico, a exclusão será bloqueada — arquive para preservar os registros.</>} />
    </div>
  );
}
