'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Copy, Dumbbell, Edit3, ImagePlus, Plus, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { BLOCK_TYPE_LABELS, DIFFICULTY_LABELS, LOAD_MODE_LABELS, RECORD_STATUS_LABELS, formatDate, getEquipmentKitItem } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { ExerciseIllustration } from '@/components/illustration';
import { Equipment3D } from '@/components/equipment-3d';
import { publicMediaUrl, supabase, uploadMedia } from '@/lib/supabase';

interface ExerciseRow {
  id: string; slug: string; name: string; original_name: string | null; description: string | null; steps: string[];
  primary_muscle_group_id: string | null; category_id: string | null; difficulty: string; movement_pattern: string | null;
  mechanic: string | null; force_type: string | null; position_initial: string | null; execution: string | null;
  common_errors: string[]; breathing: string | null; cautions: string | null; tips: string[]; illustration_key: string | null;
  status: string; tags: string[]; source_name: string | null; source_url: string | null; source_license: string | null;
  default_sets?: number | null; default_reps_min?: number | null; default_reps_max?: number | null; default_rest_sec?: number | null; default_load_mode?: string | null;
  is_seed: boolean; created_at: string; primary_muscle?: { name: string } | null;
  exercise_muscles?: Array<{ muscle_group_id: string; role: string }>;
  exercise_equipment?: Array<{ equipment_id: string }>;
  exercise_media?: Array<{ id: string; storage_path: string | null; external_url: string | null; kind: string; is_primary: boolean; alt_text: string | null }>;
}

interface FormState {
  name: string; original_name: string; description: string; primary_muscle_group_id: string; category_id: string; difficulty: string;
  movement_pattern: string; mechanic: string; force_type: string; position_initial: string; execution: string; stepsText: string;
  errorsText: string; breathing: string; cautions: string; tipsText: string; illustration_key: string; status: string;
  tagsText: string; source_name: string; source_url: string; source_license: string; secondaryIds: string[]; equipmentIds: string[];
  defaultSets: string; defaultRepsMin: string; defaultRepsMax: string; defaultRestSec: string; defaultLoadMode: string;
}
const EMPTY_FORM: FormState = {
  name: '', original_name: '', description: '', primary_muscle_group_id: '', category_id: '', difficulty: 'beginner', movement_pattern: 'Push', mechanic: 'compound', force_type: 'push', position_initial: '', execution: '', stepsText: '', errorsText: '', breathing: '', cautions: '', tipsText: '', illustration_key: 'pattern-push', status: 'active', tagsText: '', source_name: '', source_url: '', source_license: '', secondaryIds: [], equipmentIds: [],
  defaultSets: '3', defaultRepsMin: '8', defaultRepsMax: '12', defaultRestSec: '90', defaultLoadMode: 'kg',
};
const PATTERN_KEYS = ['Push', 'Pull', 'Squat', 'Hinge', 'Lunge', 'Core', 'Isolation', 'Carry', 'Plyometric', 'Cardio', 'Mobility', 'Stretch', 'Rotation', 'Hip Abduction'];

function slugify(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'exercicio';
}

export default function ExercisesPage() {
  const { can, isOwner } = useAuth();
  const { toast } = useToast();
  const allowed = isOwner || can('can_manage_catalog');
  const [rows, setRows] = useState<ExerciseRow[]>([]);
  const [muscles, setMuscles] = useState<Array<{ id: string; name: string }>>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [equipment, setEquipment] = useState<Array<{ id: string; name: string; illustration_key: string | null }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('active');
  const [muscleFilter, setMuscleFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExerciseRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ExerciseRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, muscleRes, catRes, eqRes] = await Promise.all([
        supabase.from('exercises').select('*, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name), exercise_muscles(muscle_group_id, role), exercise_equipment(equipment_id), exercise_media(id, storage_path, external_url, kind, is_primary, alt_text)').order('name'),
        supabase.from('muscle_groups').select('id, name').order('sort_order'),
        supabase.from('exercise_categories').select('id, name').order('sort_order'),
        supabase.from('equipment').select('id, name, illustration_key').order('name'),
      ]);
      const error = [exRes, muscleRes, catRes, eqRes].find((r) => r.error)?.error;
      if (error) throw error;
      setRows((exRes.data ?? []) as unknown as ExerciseRow[]);
      setMuscles((muscleRes.data ?? []) as Array<{ id: string; name: string }>);
      setCategories((catRes.data ?? []) as Array<{ id: string; name: string }>);
      setEquipment((eqRes.data ?? []) as Array<{ id: string; name: string; illustration_key: string | null }>);
    } catch (error) {
      toast(formatSupabaseError(error), 'error');
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = debouncedSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (muscleFilter !== 'all' && r.primary_muscle_group_id !== muscleFilter) return false;
      if (difficultyFilter !== 'all' && r.difficulty !== difficultyFilter) return false;
      if (!term) return true;
      const equipNames = (r.exercise_equipment ?? []).map((e) => equipment.find((eq) => eq.id === e.equipment_id)?.name ?? '').join(' ');
      return [r.name, r.original_name, r.description, r.movement_pattern, ...(r.tags ?? []), equipNames].filter(Boolean).join(' ').toLowerCase().includes(term);
    });
  }, [rows, debouncedSearch, statusFilter, muscleFilter, difficultyFilter, equipment]);

  const openCreate = () => { setEditing(null); setForm({ ...EMPTY_FORM }); setFormError(null); setFormOpen(true); };
  const openEdit = (row: ExerciseRow) => {
    setEditing(row);
    const muscleRows = row.exercise_muscles ?? [];
    setForm({
      name: row.name, original_name: row.original_name ?? '', description: row.description ?? '', primary_muscle_group_id: row.primary_muscle_group_id ?? '',
      category_id: row.category_id ?? '', difficulty: row.difficulty, movement_pattern: row.movement_pattern ?? 'Push', mechanic: row.mechanic ?? '',
      force_type: row.force_type ?? '', position_initial: row.position_initial ?? '', execution: row.execution ?? '', stepsText: (row.steps ?? []).join('\n'),
      errorsText: (row.common_errors ?? []).join('\n'), breathing: row.breathing ?? '', cautions: row.cautions ?? '', tipsText: (row.tips ?? []).join('\n'),
      illustration_key: row.illustration_key ?? 'pattern-push', status: row.status, tagsText: (row.tags ?? []).join(', '), source_name: row.source_name ?? '',
      source_url: row.source_url ?? '', source_license: row.source_license ?? '',
      secondaryIds: muscleRows.filter((m) => m.role === 'secondary').map((m) => m.muscle_group_id),
      equipmentIds: (row.exercise_equipment ?? []).map((e) => e.equipment_id),
      defaultSets: row.default_sets != null ? String(row.default_sets) : '', defaultRepsMin: row.default_reps_min != null ? String(row.default_reps_min) : '', defaultRepsMax: row.default_reps_max != null ? String(row.default_reps_max) : '', defaultRestSec: row.default_rest_sec != null ? String(row.default_rest_sec) : '', defaultLoadMode: row.default_load_mode ?? 'kg',
    });
    setFormError(null); setFormOpen(true);
  };

  const patch = (p: Partial<FormState>) => setForm((prev) => ({ ...prev, ...p }));
  const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);

  const save = async () => {
    setFormError(null);
    if (form.name.trim().length < 3) { setFormError('Informe um nome com pelo menos 3 caracteres.'); return; }
    if (!form.primary_muscle_group_id) { setFormError('Selecione o grupo muscular principal.'); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(), original_name: form.original_name.trim() || null, description: form.description.trim() || null,
        steps: lines(form.stepsText), primary_muscle_group_id: form.primary_muscle_group_id, category_id: form.category_id || null,
        difficulty: form.difficulty, movement_pattern: form.movement_pattern || null, mechanic: form.mechanic || null, force_type: form.force_type || null,
        position_initial: form.position_initial.trim() || null, execution: form.execution.trim() || null, common_errors: lines(form.errorsText),
        breathing: form.breathing.trim() || null, cautions: form.cautions.trim() || null, tips: lines(form.tipsText), illustration_key: form.illustration_key || null,
        status: form.status, tags: form.tagsText.split(',').map((t) => t.trim()).filter(Boolean), source_name: form.source_name.trim() || null,
        source_url: form.source_url.trim() || null, source_license: form.source_license.trim() || null,
        default_sets: form.defaultSets === '' ? null : Math.max(1, Math.min(20, Number(form.defaultSets) || 1)),
        default_reps_min: form.defaultRepsMin === '' ? null : Math.max(1, Math.min(200, Number(form.defaultRepsMin) || 1)),
        default_reps_max: form.defaultRepsMax === '' ? null : Math.max(form.defaultRepsMin === '' ? 1 : Math.max(1, Math.min(200, Number(form.defaultRepsMin) || 1)), Math.min(200, Number(form.defaultRepsMax) || 1)),
        default_rest_sec: form.defaultRestSec === '' ? null : Math.max(0, Math.min(900, Number(form.defaultRestSec) || 0)),
        default_load_mode: form.defaultLoadMode || 'kg',
        archived_at: form.status === 'archived' ? (editing?.status === 'archived' ? undefined : new Date().toISOString()) : null,
      };
      let exerciseId = editing?.id;
      if (editing) {
        const { error } = await supabase.from('exercises').update(payload).eq('id', editing.id);
        if (error) throw error;
      } else {
        const slug = `${slugify(form.name)}-${crypto.randomUUID().slice(0, 5)}`;
        const { data, error } = await supabase.from('exercises').insert({ ...payload, slug, is_seed: false }).select('id').single();
        if (error) throw error;
        exerciseId = data.id as string;
      }
      const musclePayload = [{ exercise_id: exerciseId, muscle_group_id: form.primary_muscle_group_id, role: 'primary' }, ...form.secondaryIds.filter((id) => id !== form.primary_muscle_group_id).map((id) => ({ exercise_id: exerciseId, muscle_group_id: id, role: 'secondary' }))];
      const [delM, delE] = await Promise.all([
        supabase.from('exercise_muscles').delete().eq('exercise_id', exerciseId),
        supabase.from('exercise_equipment').delete().eq('exercise_id', exerciseId),
      ]);
      if (delM.error) throw delM.error; if (delE.error) throw delE.error;
      const insM = await supabase.from('exercise_muscles').insert(musclePayload);
      if (insM.error) throw insM.error;
      if (form.equipmentIds.length) {
        const insE = await supabase.from('exercise_equipment').insert(form.equipmentIds.map((id) => ({ exercise_id: exerciseId, equipment_id: id, is_required: true })));
        if (insE.error) throw insE.error;
      }
      toast(editing ? 'Exercício atualizado.' : 'Exercício criado com sucesso.', 'success');
      setFormOpen(false);
      await load();
    } catch (error) { setFormError(formatSupabaseError(error)); }
    finally { setSaving(false); }
  };

  const duplicate = async (row: ExerciseRow) => {
    try {
      const { id: _id, created_at: _c, primary_muscle: _p, exercise_muscles: _m, exercise_equipment: _e, exercise_media: _media, ...copy } = row;
      const { data, error } = await supabase.from('exercises').insert({ ...copy, name: `${row.name} (cópia)`, slug: `${slugify(row.name)}-${crypto.randomUUID().slice(0, 6)}`, is_seed: false, status: 'active', archived_at: null }).select('id').single();
      if (error) throw error;
      const newId = data.id as string;
      const ms = (row.exercise_muscles ?? []).map((m) => ({ ...m, exercise_id: newId }));
      const es = (row.exercise_equipment ?? []).map((e) => ({ ...e, exercise_id: newId }));
      if (ms.length) await supabase.from('exercise_muscles').insert(ms);
      if (es.length) await supabase.from('exercise_equipment').insert(es);
      toast('Exercício duplicado. Revise o nome e as instruções da cópia.', 'success');
      await load();
    } catch (error) { toast(formatSupabaseError(error), 'error'); }
  };

  const setStatus = async (row: ExerciseRow, status: string) => {
    try {
      const { error } = await supabase.from('exercises').update({ status, archived_at: status === 'archived' ? new Date().toISOString() : null }).eq('id', row.id);
      if (error) throw error;
      toast(status === 'archived' ? 'Exercício arquivado. O histórico foi preservado.' : status === 'active' ? 'Exercício reativado.' : 'Status atualizado.', 'success');
      await load();
    } catch (error) { toast(formatSupabaseError(error), 'error'); }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const { error } = await supabase.from('exercises').delete().eq('id', deleting.id);
      if (error) throw error;
      toast('Exercício excluído.', 'success'); setDeleting(null); await load();
    } catch (error) { toast(formatSupabaseError(error), 'error'); }
    finally { setDeleteBusy(false); }
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file || !editing) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) { toast('Envie uma imagem, GIF ou vídeo.', 'error'); return; }
    setUploading(true);
    try {
      const path = await uploadMedia('exercise-media', file, `exercises/${editing.id}`);
      const kind = file.type.startsWith('video/') ? 'video' : file.type === 'image/gif' ? 'gif' : 'image';
      const { error } = await supabase.from('exercise_media').insert({ exercise_id: editing.id, kind, storage_path: path, alt_text: `${editing.name} — mídia demonstrativa`, is_primary: kind === 'image' ? !(editing.exercise_media ?? []).some((m) => m.is_primary) : false, source: 'Enviado pela equipe', license: 'Uso próprio autorizado' });
      if (error) throw error;
      toast('Mídia enviada com sucesso.', 'success'); await load();
      const refreshed = (await supabase.from('exercises').select('*, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name), exercise_muscles(muscle_group_id, role), exercise_equipment(equipment_id), exercise_media(id, storage_path, external_url, kind, is_primary, alt_text)').eq('id', editing.id).single()).data as unknown as ExerciseRow | null;
      if (refreshed) setEditing(refreshed);
    } catch (error) { toast(formatSupabaseError(error), 'error'); }
    finally { setUploading(false); }
  };

  const removeMedia = async (mediaId: string) => {
    try {
      const { error } = await supabase.from('exercise_media').delete().eq('id', mediaId);
      if (error) throw error;
      await load();
      if (editing) {
        const refreshed = (await supabase.from('exercises').select('*, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name), exercise_muscles(muscle_group_id, role), exercise_equipment(equipment_id), exercise_media(id, storage_path, external_url, kind, is_primary, alt_text)').eq('id', editing.id).single()).data as unknown as ExerciseRow | null;
        if (refreshed) setEditing(refreshed);
      }
      toast('Mídia removida do exercício.', 'success');
    } catch (error) { toast(formatSupabaseError(error), 'error'); }
  };

  const columns: Column<ExerciseRow>[] = [
    { key: 'name', label: 'Exercício', sortValue: (r) => r.name, render: (r) => {
      const media = (r.exercise_media ?? []).find((m) => m.is_primary) ?? (r.exercise_media ?? [])[0];
      const url = media?.storage_path ? publicMediaUrl('exercise-media', media.storage_path) : media?.external_url;
      return <div className="cell-media"><span className="thumb">{url && !media?.storage_path?.match(/\.(mp4|webm)$/i) ? <img src={url} alt="" /> : <ExerciseIllustration illustrationKey={r.illustration_key} size={28} />}</span><div style={{ minWidth: 0 }}><div className="cell-title truncate">{r.name}</div><div className="cell-sub truncate">{r.original_name || r.movement_pattern || 'Sem nome alternativo'}</div></div></div>;
    } },
    { key: 'muscle', label: 'Grupo principal', sortValue: (r) => r.primary_muscle?.name ?? '', render: (r) => <span>{r.primary_muscle?.name ?? '—'}</span> },
    { key: 'difficulty', label: 'Nível', sortValue: (r) => r.difficulty, render: (r) => <Badge tone={r.difficulty === 'beginner' ? 'success' : r.difficulty === 'intermediate' ? 'warning' : 'error'}>{DIFFICULTY_LABELS[r.difficulty as keyof typeof DIFFICULTY_LABELS] ?? r.difficulty}</Badge> },
    { key: 'equipment', label: 'Equipamento', render: (r) => { const items = (r.exercise_equipment ?? []).map((e) => equipment.find((eq) => eq.id === e.equipment_id)).filter(Boolean) as Array<{ id: string; name: string; illustration_key: string | null }>; return items.length ? <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>{items.slice(0, 2).map((eq) => <Equipment3D key={eq.id} kitKey={eq.illustration_key} size={30} flat label={getEquipmentKitItem(eq.illustration_key).name} />)}<span className="small secondary">{items.map((eq) => eq.name).slice(0, 2).join(', ')}</span></div> : <span className="small secondary">Peso corporal</span>; } },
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
      <PageHeader title="Exercícios" subtitle="Catálogo editável com instruções, músculos, aparelhos e mídias. Todos os exercícios iniciais podem ser alterados, duplicados ou arquivados." actions={allowed ? <Button icon={Plus} onClick={openCreate}>Novo exercício</Button> : undefined} />

      {!allowed ? <Notice tone="warning">Você não tem permissão para gerenciar o catálogo. Solicite à proprietária a permissão “Gerenciar catálogo”.</Notice> : null}

      <div className="table-card">
        <div className="table-toolbar">
          <div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, músculo, aparelho, tag…" aria-label="Buscar exercícios" /></div>
          <Select value={muscleFilter} onChange={(e) => setMuscleFilter(e.target.value)} style={{ width: 'auto', minWidth: 150 }} aria-label="Filtrar por músculo"><option value="all">Todos os músculos</option>{muscles.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Select value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value)} style={{ width: 'auto' }} aria-label="Filtrar por nível"><option value="all">Todos os níveis</option>{Object.entries(DIFFICULTY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        </div>
        <div style={{ padding: '10px 16px 0' }}>
          <Tabs value={statusFilter} onChange={setStatusFilter} tabs={[
            { id: 'active', label: 'Ativos', count: rows.filter((r) => r.status === 'active').length },
            { id: 'inactive', label: 'Inativos', count: rows.filter((r) => r.status === 'inactive').length },
            { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length },
            { id: 'all', label: 'Todos', count: rows.length },
          ]} />
        </div>
        <div style={{ padding: '0 16px 12px', color: 'var(--color-text-muted)', fontSize: 12.5 }}>{filtered.length} exercício{filtered.length === 1 ? '' : 's'} encontrado{filtered.length === 1 ? '' : 's'}</div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Dumbbell} emptyTitle="Nenhum exercício encontrado" emptyDescription={rows.length ? 'Tente ajustar a busca ou os filtros.' : 'Cadastre o primeiro exercício ou aguarde a aplicação dos dados iniciais.'} emptyAction={allowed && !rows.length ? <Button icon={Plus} onClick={openCreate}>Cadastrar exercício</Button> : undefined} pageSize={12} />
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Editar exercício' : 'Novo exercício'} description={editing?.is_seed ? 'Exercício inicial do catálogo — edite livremente.' : 'Preencha os dados técnicos e pedagógicos do movimento.'} size="lg"
        footer={<><Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void save()}>{editing ? 'Salvar alterações' : 'Criar exercício'}</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome em português" required className="span-2"><Input value={form.name} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex.: Supino reto com barra" /></Field>
            <Field label="Nome original ou sinônimo"><Input value={form.original_name} onChange={(e) => patch({ original_name: e.target.value })} /></Field>
            <Field label="Status"><Select value={form.status} onChange={(e) => patch({ status: e.target.value })}>{Object.entries(RECORD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Descrição" className="span-2"><Textarea value={form.description} onChange={(e) => patch({ description: e.target.value })} rows={2} /></Field>
            <Field label="Grupo muscular principal" required><Select value={form.primary_muscle_group_id} onChange={(e) => patch({ primary_muscle_group_id: e.target.value })}><option value="">Selecione…</option>{muscles.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            <Field label="Categoria"><Select value={form.category_id} onChange={(e) => patch({ category_id: e.target.value })}><option value="">Sem categoria</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Nível"><Select value={form.difficulty} onChange={(e) => patch({ difficulty: e.target.value })}>{Object.entries(DIFFICULTY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Padrão de movimento"><Select value={form.movement_pattern} onChange={(e) => patch({ movement_pattern: e.target.value })}>{PATTERN_KEYS.map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
            <Field label="Mecânica"><Select value={form.mechanic} onChange={(e) => patch({ mechanic: e.target.value })}><option value="">Não informado</option><option value="compound">Multiarticular</option><option value="isolation">Isolado</option></Select></Field>
            <Field label="Tipo de força"><Select value={form.force_type} onChange={(e) => patch({ force_type: e.target.value })}><option value="">Não informado</option><option value="push">Empurrar</option><option value="pull">Puxar</option><option value="static">Estático</option></Select></Field>
            <Field label="Ilustração esquemática"><Select value={form.illustration_key} onChange={(e) => patch({ illustration_key: e.target.value })}>{PATTERN_KEYS.map((p) => <option key={p} value={`pattern-${slugify(p)}`}>Padrão: {p}</option>)}<option value="equipment-dumbbell">Equipamento: halteres</option><option value="equipment-barbell">Equipamento: barra</option><option value="equipment-machine">Equipamento: máquina</option><option value="equipment-cardio">Equipamento: cardio</option></Select></Field>
            <Field label="Tags" hint="Separe por vírgula" className="span-2"><Input value={form.tagsText} onChange={(e) => patch({ tagsText: e.target.value })} placeholder="peito, empurrar, barra" /></Field>
          </div>
          <div className="card-subtle stack" style={{ gap: 10 }}>
            <div><div className="strong">Prescrição padrão do exercício</div><div className="small muted">Usada como sugestão automática ao adicionar o exercício em um treino no construtor. Pode ser ajustada por aluno e por dia.</div></div>
            <div className="form-grid-3">
              <Field label="Séries padrão"><Input type="number" min={1} max={20} value={form.defaultSets} onChange={(e) => patch({ defaultSets: e.target.value })} placeholder="3" /></Field>
              <Field label="Repetições mín."><Input type="number" min={1} max={200} value={form.defaultRepsMin} onChange={(e) => patch({ defaultRepsMin: e.target.value })} placeholder="8" /></Field>
              <Field label="Repetições máx."><Input type="number" min={1} max={200} value={form.defaultRepsMax} onChange={(e) => patch({ defaultRepsMax: e.target.value })} placeholder="12" /></Field>
              <Field label="Descanso (s)"><Input type="number" min={0} max={900} step={5} value={form.defaultRestSec} onChange={(e) => patch({ defaultRestSec: e.target.value })} placeholder="90" /></Field>
              <Field label="Tipo de carga"><Select value={form.defaultLoadMode} onChange={(e) => patch({ defaultLoadMode: e.target.value })}>{Object.entries(LOAD_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            </div>
          </div>
          <Field label="Grupos musculares secundários"><div className="check-list">{muscles.filter((m) => m.id !== form.primary_muscle_group_id).map((m) => <label key={m.id} className="check-item"><input type="checkbox" checked={form.secondaryIds.includes(m.id)} onChange={(e) => patch({ secondaryIds: e.target.checked ? [...form.secondaryIds, m.id] : form.secondaryIds.filter((id) => id !== m.id) })} />{m.name}</label>)}</div></Field>
          <Field label="Equipamentos utilizados" hint="Exibidos com o ícone 3D do kit de aparelhos no app do aluno."><div className="equip-check-grid">{equipment.map((eq) => { const checked = form.equipmentIds.includes(eq.id); return <label key={eq.id} className={`equip-check ${checked ? 'checked' : ''}`} title={getEquipmentKitItem(eq.illustration_key).name}><input type="checkbox" checked={checked} onChange={(e) => patch({ equipmentIds: e.target.checked ? [...form.equipmentIds, eq.id] : form.equipmentIds.filter((id) => id !== eq.id) })} /><Equipment3D kitKey={eq.illustration_key} size={32} flat /><span>{eq.name}</span></label>; })}</div></Field>
          <div className="form-grid">
            <Field label="Posição inicial" className="span-2"><Textarea value={form.position_initial} onChange={(e) => patch({ position_initial: e.target.value })} rows={2} /></Field>
            <Field label="Execução correta" className="span-2"><Textarea value={form.execution} onChange={(e) => patch({ execution: e.target.value })} rows={2} /></Field>
            <Field label="Passo a passo" hint="Um passo por linha" className="span-2"><Textarea value={form.stepsText} onChange={(e) => patch({ stepsText: e.target.value })} rows={4} /></Field>
            <Field label="Erros comuns" hint="Um por linha" className="span-2"><Textarea value={form.errorsText} onChange={(e) => patch({ errorsText: e.target.value })} rows={3} /></Field>
            <Field label="Respiração"><Input value={form.breathing} onChange={(e) => patch({ breathing: e.target.value })} /></Field>
            <Field label="Cuidados e observações"><Input value={form.cautions} onChange={(e) => patch({ cautions: e.target.value })} /></Field>
            <Field label="Dicas" hint="Uma por linha" className="span-2"><Textarea value={form.tipsText} onChange={(e) => patch({ tipsText: e.target.value })} rows={2} /></Field>
            <Field label="Fonte dos dados"><Input value={form.source_name} onChange={(e) => patch({ source_name: e.target.value })} /></Field>
            <Field label="URL da fonte"><Input value={form.source_url} onChange={(e) => patch({ source_url: e.target.value })} /></Field>
            <Field label="Licença da fonte" className="span-2"><Input value={form.source_license} onChange={(e) => patch({ source_license: e.target.value })} /></Field>
          </div>
          {editing ? (
            <div className="card-subtle stack">
              <div className="row-between"><div><div className="strong">Mídias demonstrativas</div><div className="small muted">Imagem, GIF ou vídeo. Enviados para o Supabase Storage.</div></div>
                <label className={`btn btn-secondary btn-sm ${uploading ? 'disabled' : ''}`} style={{ cursor: 'pointer', opacity: uploading ? 0.6 : 1 }}><Upload size={14} />{uploading ? 'Enviando…' : 'Enviar mídia'}<input type="file" accept="image/*,video/mp4,video/webm" hidden disabled={uploading} onChange={(e) => { void handleUpload(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
              {(editing.exercise_media ?? []).length === 0 ? <div className="small muted">Nenhuma mídia enviada. A ilustração esquemática do padrão de movimento será usada como recurso visual.</div> : (
                <div className="row">{(editing.exercise_media ?? []).map((m) => {
                  const url = m.storage_path ? publicMediaUrl('exercise-media', m.storage_path) : m.external_url;
                  return <div key={m.id} style={{ position: 'relative', width: 108 }}><div className="thumb thumb-lg" style={{ width: 108, height: 82 }}>{url && m.kind !== 'video' ? <img src={url} alt={m.alt_text ?? ''} /> : <ImagePlus size={22} />}</div><button type="button" className="btn btn-ghost btn-icon btn-sm" style={{ position: 'absolute', top: -5, right: -5, background: 'var(--color-surface-elevated)', border: '1px solid var(--color-border)' }} onClick={() => void removeMedia(m.id)} aria-label="Remover mídia"><X size={12} /></button><div className="tiny muted" style={{ marginTop: 3 }}>{m.kind}{m.is_primary ? ' · principal' : ''}</div></div>;
                })}</div>
              )}
            </div>
          ) : <Notice tone="info">Salve o exercício para enviar imagens, GIFs ou vídeos demonstrativos.</Notice>}
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} onConfirm={confirmDelete} loading={deleteBusy} title="Excluir exercício" confirmLabel="Excluir definitivamente"
        message={<><strong>{deleting?.name}</strong> será excluído permanentemente. Se estiver em uso em treinos ou histórico, a exclusão será bloqueada — nesse caso, arquive o exercício para preservar os registros.</>} />
    </div>
  );
}
