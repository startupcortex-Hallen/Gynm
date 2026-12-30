'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, Copy, Edit3, Layers, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { DIFFICULTY_LABELS, RECORD_STATUS_LABELS } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface TemplateRow { id: string; name: string; objective: string | null; description: string | null; level: string; division_id: string | null; frequency_per_week: number; estimated_duration_min: number; status: string; is_seed: boolean; division?: { name: string } | null; days?: Array<{ id: string }>; }

export default function TemplatesPage() {
  const { isOwner, canPrescribeTraining } = useAuth(); const { toast } = useToast(); const router = useRouter();
  const allowed = canPrescribeTraining;
  const [rows, setRows] = useState<TemplateRow[]>([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [tab, setTab] = useState<'active' | 'inactive' | 'archived' | 'all'>('active'); const [busy, setBusy] = useState(false); const [archiveTarget, setArchiveTarget] = useState<TemplateRow | null>(null); const [duplicateTarget, setDuplicateTarget] = useState<TemplateRow | null>(null); const [dupName, setDupName] = useState(''); const [dupBusy, setDupBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TemplateRow | null>(null); const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('workout_templates').select('*, division:training_divisions!workout_templates_division_id_fkey(name), days:workout_template_days(id)').order('name');
    if (error) toast(formatSupabaseError(error), 'error'); else setRows((data ?? []) as unknown as TemplateRow[]);
    setLoading(false);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => { const t = q.toLowerCase(); return rows.filter((r) => (tab === 'all' || r.status === tab) && (!t || `${r.name} ${r.objective ?? ''} ${r.description ?? ''}`.toLowerCase().includes(t))); }, [rows, q, tab]);

  const create = async () => {
    if (!allowed || busy) return; setBusy(true);
    try {
      const { data, error } = await supabase.from('workout_templates').insert({ name: 'Novo modelo de treino', objective: '', description: '', level: 'beginner', frequency_per_week: 3, estimated_duration_min: 45, status: 'active', is_seed: false }).select('id').single();
      if (error) throw error; toast('Modelo criado. Monte os dias e exercícios.', 'success'); router.push(`/modelos/${data.id}`);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setBusy(false); }
  };

  const duplicate = async () => {
    if (!duplicateTarget) return; setDupBusy(true);
    try {
      const [daysRes, blocksRes] = await Promise.all([
        supabase.from('workout_template_days').select('*').eq('template_id', duplicateTarget.id).order('position'),
        supabase.from('workout_template_blocks').select('*').order('position'),
      ]);
      if (daysRes.error) throw daysRes.error; if (blocksRes.error) throw blocksRes.error;
      const oldDays = daysRes.data ?? []; const oldBlocks = blocksRes.data ?? [];
      const oldDayIds = new Set(oldDays.map((d) => d.id));
      const relevantBlocks = oldBlocks.filter((b) => oldDayIds.has(b.day_id));
      const blockIds = relevantBlocks.map((b) => b.id);
      const exRes = blockIds.length ? await supabase.from('workout_template_exercises').select('*').in('block_id', blockIds).order('position') : { data: [], error: null };
      if (exRes.error) throw exRes.error;
      const { data: tpl, error: te } = await supabase.from('workout_templates').insert({ name: dupName.trim() || `${duplicateTarget.name} (cópia)`, objective: duplicateTarget.objective, description: duplicateTarget.description, level: duplicateTarget.level, division_id: duplicateTarget.division_id, frequency_per_week: duplicateTarget.frequency_per_week, estimated_duration_min: duplicateTarget.estimated_duration_min, status: 'active', is_seed: false }).select('id').single();
      if (te) throw te;
      const newTemplateId = tpl.id as string;
      for (const d of oldDays) {
        const { data: nd, error: de } = await supabase.from('workout_template_days').insert({ template_id: newTemplateId, position: d.position, label: d.label, title: d.title, focus: d.focus }).select('id').single(); if (de) throw de;
        for (const b of relevantBlocks.filter((x) => x.day_id === d.id)) {
          const { data: nb, error: be } = await supabase.from('workout_template_blocks').insert({ day_id: nd.id, position: b.position, block_type: b.block_type, group_key: b.group_key, method_id: b.method_id, rounds: b.rounds, rest_sec: b.rest_sec, label: b.label }).select('id').single(); if (be) throw be;
          const exs = (exRes.data ?? []).filter((e) => e.block_id === b.id);
          if (exs.length) { const { error: ee } = await supabase.from('workout_template_exercises').insert(exs.map((e) => ({ block_id: nb.id, position: e.position, exercise_id: e.exercise_id, equipment_id: e.equipment_id, sets: e.sets, reps_min: e.reps_min, reps_max: e.reps_max, load_mode: e.load_mode, load_kg: e.load_kg, intensity_pct: e.intensity_pct, rpe_target: e.rpe_target, rest_sec: e.rest_sec, tempo: e.tempo, duration_sec: e.duration_sec, notes: e.notes, substitution_allowed: e.substitution_allowed }))); if (ee) throw ee; }
        }
      }
      toast('Modelo duplicado como um novo registro independente.', 'success'); setDuplicateTarget(null); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setDupBusy(false); }
  };

  const setStatus = async () => {
    if (!archiveTarget) return; const next = archiveTarget.status === 'archived' ? 'active' : 'archived';
    const { error } = await supabase.from('workout_templates').update({ status: next, archived_at: next === 'archived' ? new Date().toISOString() : null }).eq('id', archiveTarget.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast('Status do modelo atualizado.', 'success'); await load(); }
    setArchiveTarget(null);
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return; setDeleteBusy(true);
    const { error } = await supabase.from('workout_templates').delete().eq('id', deleteTarget.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast('Modelo excluído definitivamente.', 'success'); setDeleteTarget(null); await load(); }
    setDeleteBusy(false);
  };

  const columns: Column<TemplateRow>[] = [
    { key: 'name', label: 'Modelo', sortValue: (r) => r.name, render: (r) => <div><div className="cell-title">{r.name}{r.is_seed ? <Badge tone="neutral">Inicial editável</Badge> : null}</div><div className="cell-sub">{r.objective || 'Sem objetivo'} · {DIFFICULTY_LABELS[r.level as keyof typeof DIFFICULTY_LABELS] ?? r.level}</div></div> },
    { key: 'division', label: 'Divisão', render: (r) => <span>{r.division?.name ?? 'Personalizada'}</span> },
    { key: 'days', label: 'Dias', sortValue: (r) => r.days?.length ?? 0, render: (r) => <Badge tone="neutral">{r.days?.length ?? 0} dia{(r.days?.length ?? 0) === 1 ? '' : 's'}</Badge> },
    { key: 'freq', label: 'Frequência', render: (r) => <span>{r.frequency_per_week}x/sem · {r.estimated_duration_min} min</span> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{RECORD_STATUS_LABELS[r.status as keyof typeof RECORD_STATUS_LABELS] ?? r.status}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => <div className="table-actions"><Link href={`/modelos/${r.id}`} className="btn btn-secondary btn-sm"><Edit3 size={14} /> {allowed ? 'Editar' : 'Ver'}</Link>{allowed ? <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => { setDuplicateTarget(r); setDupName(`${r.name} (cópia)`); }}><Copy size={15} /></button> : null}{allowed ? <button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'archived' ? 'Reativar' : 'Arquivar'} onClick={() => setArchiveTarget(r)}>{r.status === 'archived' ? <RotateCcw size={15} /> : <Archive size={15} />}</button> : null}{allowed ? <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleteTarget(r)}><Trash2 size={15} color="var(--color-error)" /></button> : null}</div> },
  ];

  return (
    <div className="stack">
      <PageHeader title="Modelos de treino" subtitle="Pontos de partida reutilizáveis. Todos os modelos iniciais — Full Body, ABC, Upper/Lower, PPL e outros — podem ser editados, duplicados ou arquivados." actions={allowed ? <Button icon={Plus} loading={busy} onClick={() => void create()}>Novo modelo</Button> : undefined} />
      {!allowed ? <Notice tone="warning">{isOwner ? 'Modelos de treino são conteúdo de prescrição: criar, editar, duplicar ou arquivar exige profissional de Educação Física com registro CREF verificado (regra profissional brasileira). A proprietária pode consultar os modelos.' : 'A criação e edição de modelos de treino são liberadas após a verificação do seu registro CREF e permissão de treinos.'}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar modelo…" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'active', label: 'Ativos', count: rows.filter((r) => r.status === 'active').length }, { id: 'inactive', label: 'Inativos', count: rows.filter((r) => r.status === 'inactive').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }, { id: 'all', label: 'Todos', count: rows.length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Layers} emptyTitle="Nenhum modelo encontrado" pageSize={10} />
      </div>
      <ConfirmDialog open={Boolean(archiveTarget)} onClose={() => setArchiveTarget(null)} onConfirm={setStatus} tone="primary" title={archiveTarget?.status === 'archived' ? 'Reativar modelo' : 'Arquivar modelo'} confirmLabel={archiveTarget?.status === 'archived' ? 'Reativar' : 'Arquivar'} message={archiveTarget?.status === 'archived' ? 'O modelo voltará a ficar disponível para uso e edição.' : <>O modelo <strong>{archiveTarget?.name}</strong> deixará de aparecer para novas atribuições. Treinos já criados a partir dele não serão alterados.</>} />
      <Modal open={Boolean(duplicateTarget)} onClose={() => { if (!dupBusy) setDuplicateTarget(null); }} title="Duplicar modelo" description="Uma cópia independente será criada com todos os dias, blocos e exercícios." footer={<><Button variant="secondary" onClick={() => setDuplicateTarget(null)} disabled={dupBusy}>Cancelar</Button><Button loading={dupBusy} onClick={() => void duplicate()}>Criar cópia</Button></>}>
        <Field label="Nome da cópia" required><Input value={dupName} onChange={(e) => setDupName(e.target.value)} placeholder="Nome da cópia" /></Field>
      </Modal>
      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={confirmDelete} loading={deleteBusy} title="Excluir modelo" confirmLabel="Excluir definitivamente" message={<>O modelo <strong>{deleteTarget?.name}</strong> e todos os seus dias, blocos e exercícios serão excluídos permanentemente. Treinos já criados a partir dele não serão alterados. Se quiser apenas ocultá-lo, arquive.</>} />
    </div>
  );
}
