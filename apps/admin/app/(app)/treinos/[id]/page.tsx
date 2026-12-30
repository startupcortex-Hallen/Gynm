'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle, ArrowDown, ArrowUp, ArrowLeft, CalendarPlus, CheckCircle2, Clock, Copy, GripVertical, Layers, Plus, Rocket, Save, ShieldAlert, Trash2, X,
} from 'lucide-react';
import {
  BLOCK_TYPE_LABELS, CARDIO_MODALITIES, DIFFICULTY_LABELS, LOAD_MODE_LABELS, WEEKDAYS,
  copyMicrocycle, dayDurationMinutes, emptyBlock, emptyDay, emptyExercise, ensureWeeks, formatDate, formatDuration, moveItem, summarizeProgram, validateProgramPayload,
  type Difficulty, type ProgramPayload, type WorkoutBlockPayload, type WorkoutDayPayload, type WorkoutExercisePayload, type WorkoutMicrocyclePayload,
} from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Select, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { ExerciseIllustration } from '@/components/illustration';
import { Equipment3D } from '@/components/equipment-3d';
import { loadProgram, type ProgramRecord, type VersionRecord } from '@/lib/programs';
import { supabase } from '@/lib/supabase';

interface ExerciseOption { id: string; name: string; illustration_key: string | null; primary_muscle?: { name: string } | null; default_sets?: number | null; default_reps_min?: number | null; default_reps_max?: number | null; default_rest_sec?: number | null; default_load_mode?: string | null; }
interface EquipmentOption { id: string; name: string; illustration_key: string | null; }
interface MethodOption { id: string; name: string; level_min: string; requires_supervision: boolean; short_description: string | null; }

const LEVEL_ORDER: Record<string, number> = { beginner: 1, intermediate: 2, advanced: 3 };

export default function ProgramBuilderPage() {
  const params = useParams<{ id: string }>();
  const programId = params?.id ?? '';
  const router = useRouter();
  const { isOwner, can, profile, canPrescribeTraining } = useAuth();
  const { toast } = useToast();
  const [program, setProgram] = useState<ProgramRecord | null>(null);
  const [version, setVersion] = useState<VersionRecord | null>(null);
  const [versions, setVersions] = useState<VersionRecord[]>([]);
  const [payload, setPayload] = useState<ProgramPayload | null>(null);
  const [snapshot, setSnapshot] = useState('');
  const [weekIdx, setWeekIdx] = useState(0);
  const [exercises, setExercises] = useState<ExerciseOption[]>([]);
  const [equipment, setEquipment] = useState<EquipmentOption[]>([]);
  const [methods, setMethods] = useState<MethodOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<'draft' | 'publish' | 'template' | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [drag, setDrag] = useState<{ day: number; block: number; ex: number } | null>(null);
  const dirtyRef = useRef(false);

  const dirty = useMemo(() => Boolean(payload && JSON.stringify(payload) !== snapshot), [payload, snapshot]);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirtyRef.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const load = useCallback(async (preserveWeek = false) => {
    try {
      setLoading(true); setLoadError(null);
      const [data, exRes, methodRes, equipRes] = await Promise.all([
        loadProgram(programId),
        supabase.from('exercises').select('id, name, illustration_key, default_sets, default_reps_min, default_reps_max, default_rest_sec, default_load_mode, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name)').eq('status', 'active').order('name'),
        supabase.from('training_methods').select('id, name, level_min, requires_supervision, short_description').eq('status', 'active').order('sort_order'),
        supabase.from('equipment').select('id, name, illustration_key').eq('status', 'active').order('name'),
      ]);
      if (exRes.error) throw exRes.error; if (methodRes.error) throw methodRes.error; if (equipRes.error) throw equipRes.error;
      setProgram(data.program); setVersion(data.version); setVersions(data.versions);
      setPayload(data.payload); setSnapshot(JSON.stringify(data.payload));
      setExercises((exRes.data ?? []) as unknown as ExerciseOption[]);
      setEquipment((equipRes.data ?? []) as EquipmentOption[]);
      setMethods((methodRes.data ?? []) as MethodOption[]);
      if (!preserveWeek) setWeekIdx(0); else setWeekIdx((i) => Math.min(i, Math.max(0, data.payload.microcycles.length - 1)));
    } catch (e) { setLoadError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [programId]);

  useEffect(() => { if (programId) void load(); }, [programId, load]);

  const editable = Boolean(program && canPrescribeTraining && program.created_by === profile?.id);
  const activeWeek: WorkoutMicrocyclePayload | undefined = payload?.microcycles[weekIdx] ?? payload?.microcycles[0];
  const sortedExercises = useMemo(() => exercises, [exercises]);

  const patchPayload = (patch: Partial<ProgramPayload>) => setPayload((prev) => (prev ? { ...prev, ...patch } : prev));
  const updateWeek = (fn: (week: WorkoutMicrocyclePayload) => WorkoutMicrocyclePayload) => setPayload((prev) => prev ? { ...prev, microcycles: prev.microcycles.map((w, i) => i === weekIdx ? fn(w) : w) } : prev);
  const updateDay = (dayIdx: number, fn: (day: WorkoutDayPayload) => WorkoutDayPayload) => updateWeek((w) => ({ ...w, days: w.days.map((d, i) => i === dayIdx ? fn(d) : d) }));
  const updateBlock = (dayIdx: number, blockIdx: number, fn: (block: WorkoutBlockPayload) => WorkoutBlockPayload) => updateDay(dayIdx, (d) => ({ ...d, blocks: d.blocks.map((b, i) => i === blockIdx ? fn(b) : b) }));
  const updateExercise = (dayIdx: number, blockIdx: number, exIdx: number, patch: Partial<WorkoutExercisePayload>) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, exercises: b.exercises.map((ex, i) => i === exIdx ? { ...ex, ...patch } : ex) }));

  const changeDuration = (value: number) => {
    setPayload((prev) => {
      if (!prev) return prev;
      const next = ensureWeeks({ ...prev, duration_weeks: Math.max(1, Math.min(52, Number.isFinite(value) ? value : 1)) });
      return next;
    });
    window.setTimeout(() => setWeekIdx((i) => Math.max(0, Math.min(i, Math.max(0, (payload?.duration_weeks ?? 1) - 1)))), 0);
  };

  const addWeek = () => {
    if (!payload || !activeWeek) return;
    const next = copyMicrocycle(activeWeek, payload.microcycles.length + 1);
    next.label = `Semana ${payload.microcycles.length + 1}`;
    next.mesocycle_start_week = payload.microcycles.length + 1;
    next.mesocycle_end_week = payload.microcycles.length + 1;
    patchPayload({ microcycles: [...payload.microcycles, next], duration_weeks: payload.microcycles.length + 1 });
    setWeekIdx(payload.microcycles.length);
  };
  const removeWeek = () => {
    if (!payload || payload.microcycles.length <= 1) { toast('O treino precisa de ao menos uma semana.', 'info'); return; }
    const microcycles = payload.microcycles.filter((_, i) => i !== weekIdx);
    patchPayload({ microcycles, duration_weeks: microcycles.length });
    setWeekIdx((i) => Math.max(0, Math.min(i, microcycles.length - 1)));
  };

  const addDay = () => {
    if (!activeWeek) return;
    const nextLabel = String.fromCharCode(65 + (activeWeek.days.length % 26));
    updateWeek((w) => ({ ...w, days: [...w.days, { ...emptyDay(activeWeek.days.length % 7), label: nextLabel, title: `Treino ${nextLabel}`, blocks: [emptyBlock()] }] }));
  };
  const removeDay = (dayIdx: number) => { if (!activeWeek) return; if (!window.confirm('Remover este dia de treino desta semana?')) return; updateWeek((w) => ({ ...w, days: w.days.filter((_, i) => i !== dayIdx) })); };
  const duplicateDay = (dayIdx: number) => { if (!activeWeek) return; const source = activeWeek.days[dayIdx]; const copy = JSON.parse(JSON.stringify(source)) as WorkoutDayPayload; copy.label = `${source.label} cópia`; copy.title = `${source.title} (cópia)`; updateWeek((w) => ({ ...w, days: [...w.days.slice(0, dayIdx + 1), copy, ...w.days.slice(dayIdx + 1)] })); };
  const addBlock = (dayIdx: number) => updateDay(dayIdx, (d) => ({ ...d, blocks: [...d.blocks, { ...emptyBlock(), label: 'Novo bloco' }] }));
  const removeBlock = (dayIdx: number, blockIdx: number) => updateDay(dayIdx, (d) => ({ ...d, blocks: d.blocks.filter((_, i) => i !== blockIdx) }));
  const addExercise = (dayIdx: number, blockIdx: number) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, exercises: [...b.exercises, emptyExercise('')] }));
  const removeExercise = (dayIdx: number, blockIdx: number, exIdx: number) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, exercises: b.exercises.filter((_, i) => i !== exIdx) }));
  const duplicateExercise = (dayIdx: number, blockIdx: number, exIdx: number) => updateBlock(dayIdx, blockIdx, (b) => { const copy = JSON.parse(JSON.stringify(b.exercises[exIdx])) as WorkoutExercisePayload; return { ...b, exercises: [...b.exercises.slice(0, exIdx + 1), copy, ...b.exercises.slice(exIdx + 1)] }; });
  const moveExercise = (dayIdx: number, blockIdx: number, from: number, to: number) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, exercises: moveItem(b.exercises, from, to) }));

  const handleDrop = (dayIdx: number, blockIdx: number, targetIdx: number) => {
    if (!drag || drag.day !== dayIdx || drag.block !== blockIdx) { setDrag(null); return; }
    if (drag.ex !== targetIdx) moveExercise(dayIdx, blockIdx, drag.ex, targetIdx);
    setDrag(null);
  };

  const persist = async (publish: boolean) => {
    if (!payload || !program) return;
    if (payload.name.trim().length < 3) { setValidationErrors(['Informe um nome com pelo menos 3 caracteres.']); toast('Informe o nome do treino.', 'error'); return; }
    if (publish) {
      const errors = validateProgramPayload({ ...payload, name: payload.name.trim() });
      setValidationErrors(errors);
      if (errors.length) { toast('Corrija os pontos indicados antes de publicar.', 'error'); return; }
    }
    setValidationErrors([]);
    setSaving(publish ? 'publish' : 'draft');
    try {
      const { data, error } = await supabase.rpc('save_workout_program', { p_program_id: program.id, p_payload: payload, p_publish: publish, p_student_id: null });
      if (error) throw error;
      const result = data as { version_id?: string; version_status?: string } | null;
      toast(publish ? 'Nova versão publicada. Alunos com atualização imediata já recebem o novo planejamento; os demais verão um pedido de confirmação.' : 'Rascunho salvo com sucesso.', 'success');
      setConfirmPublish(false);
      await load(true);
      if (result?.version_id) window.history.replaceState({}, '', `/treinos/${program.id}`);
    } catch (e) { setValidationErrors([formatSupabaseError(e)]); toast(formatSupabaseError(e), 'error'); } finally { setSaving(null); }
  };

  const saveAsTemplate = async () => {
    if (!payload || !program) return;
    if (!currentEditableWeekHasContent(payload)) { toast('Adicione ao menos um dia com exercício na primeira semana antes de salvar como modelo.', 'error'); return; }
    setSaving('template');
    try {
      const firstWeek = payload.microcycles[0];
      const { data: tpl, error: te } = await supabase.from('workout_templates').insert({ name: `${payload.name} — Modelo`, objective: payload.objective || null, description: payload.description || null, level: payload.level, frequency_per_week: payload.frequency_per_week ?? firstWeek.days.length, estimated_duration_min: payload.estimated_duration_min ?? 45, status: 'active', is_seed: false, created_by: profile?.id ?? null }).select('id').single();
      if (te) throw te;
      const templateId = tpl.id as string;
      for (const [dIdx, day] of firstWeek.days.entries()) {
        const { data: td, error: de } = await supabase.from('workout_template_days').insert({ template_id: templateId, position: dIdx, label: day.label, title: day.title, focus: day.focus || null }).select('id').single();
        if (de) throw de;
        for (const [bIdx, block] of day.blocks.entries()) {
          const { data: tb, error: be } = await supabase.from('workout_template_blocks').insert({ day_id: td.id, position: bIdx, block_type: block.block_type, group_key: block.group_key || null, method_id: block.method_id || null, rounds: block.rounds ?? 1, rest_sec: block.rest_sec ?? 60, label: block.label || null }).select('id').single();
          if (be) throw be;
          const rows = block.exercises.filter((ex) => ex.exercise_id).map((ex, eIdx) => ({ block_id: tb.id, position: eIdx, exercise_id: ex.exercise_id, equipment_id: ex.equipment_id || null, sets: ex.sets, reps_min: ex.reps_min, reps_max: ex.reps_max, load_mode: ex.load_mode, load_kg: ex.load_kg ?? null, intensity_pct: ex.intensity_pct ?? null, rpe_target: ex.rpe_target ?? null, rest_sec: ex.rest_sec ?? 90, tempo: ex.tempo || null, duration_sec: ex.duration_sec ?? null, notes: ex.notes || null, substitution_allowed: ex.substitution_allowed ?? true }));
          if (rows.length) { const { error: ee } = await supabase.from('workout_template_exercises').insert(rows); if (ee) throw ee; }
        }
      }
      toast('Modelo salvo em “Modelos de treino” com a primeira semana do programa.', 'success');
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSaving(null); }
  };

  if (loading) {
    return <div className="stack"><PageHeader title="Construtor de treinos" subtitle="Carregando estrutura do programa…" /><div className="card"><div className="stack"><div className="skeleton" style={{ height: 34, width: '45%' }} /><div className="skeleton" style={{ height: 120 }} /><div className="skeleton" style={{ height: 240 }} /></div></div></div>;
  }
  if (loadError || !payload || !program || !version) {
    return <div className="stack"><PageHeader title="Construtor de treinos" /><Notice tone="error">{loadError ?? 'Treino não encontrado ou você não tem acesso a ele.'}</Notice><div><Link href="/treinos" className="btn btn-secondary"><ArrowLeft size={16} /> Voltar aos treinos</Link></div></div>;
  }

  const summary = summarizeProgram(payload);
  const weekMinutes = activeWeek ? activeWeek.days.reduce((sum, d) => sum + dayDurationMinutes(d), 0) : 0;
  const weekDaysCount = activeWeek?.days.length ?? 0;

  const renderExerciseRow = (dayIdx: number, blockIdx: number, exIdx: number, ex: WorkoutExercisePayload) => {
    const option = exercises.find((e) => e.id === ex.exercise_id);
    const equip = equipment.find((item) => item.id === ex.equipment_id);
    return (
      <div key={`${blockIdx}-${exIdx}`} className={`exercise-row ${drag?.day === dayIdx && drag.block === blockIdx && drag.ex === exIdx ? 'dragging' : ''}`}
        draggable={editable} onDragStart={(e) => { setDrag({ day: dayIdx, block: blockIdx, ex: exIdx }); e.dataTransfer.effectAllowed = 'move'; }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); handleDrop(dayIdx, blockIdx, exIdx); }} onDragEnd={() => setDrag(null)}>
        <div className="exercise-row-top">
          <span className="drag-handle" title="Arraste para reordenar"><GripVertical size={16} /></span>
          <span className="thumb" style={{ width: 34, height: 34, borderRadius: 9 }}><ExerciseIllustration illustrationKey={option?.illustration_key} size={24} /></span>
          <div className="grow">
            <Select value={ex.exercise_id} disabled={!editable} onChange={(e) => {
              const picked = exercises.find((item) => item.id === e.target.value);
              const defaults: Partial<WorkoutExercisePayload> = picked ? {
                ...(picked.default_sets ? { sets: picked.default_sets } : {}),
                ...(picked.default_reps_min ? { reps_min: picked.default_reps_min } : {}),
                ...(picked.default_reps_max ? { reps_max: picked.default_reps_max } : {}),
                ...(picked.default_rest_sec != null ? { rest_sec: picked.default_rest_sec } : {}),
                ...(picked.default_load_mode ? { load_mode: picked.default_load_mode as WorkoutExercisePayload['load_mode'] } : {}),
              } : {};
              updateExercise(dayIdx, blockIdx, exIdx, { exercise_id: e.target.value, ...defaults });
            }} aria-label="Exercício">
              <option value="">Selecione o exercício…</option>
              {sortedExercises.map((item) => <option key={item.id} value={item.id}>{item.name}{item.primary_muscle?.name ? ` · ${item.primary_muscle.name}` : ''}</option>)}
            </Select>
          </div>
          <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={!editable || exIdx === 0} onClick={() => moveExercise(dayIdx, blockIdx, exIdx, exIdx - 1)} aria-label="Mover para cima" title="Mover para cima"><ArrowUp size={14} /></button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={!editable || exIdx === (activeWeek?.days[dayIdx]?.blocks[blockIdx]?.exercises.length ?? 1) - 1} onClick={() => moveExercise(dayIdx, blockIdx, exIdx, exIdx + 1)} aria-label="Mover para baixo" title="Mover para baixo"><ArrowDown size={14} /></button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={!editable} onClick={() => duplicateExercise(dayIdx, blockIdx, exIdx)} aria-label="Duplicar exercício" title="Duplicar exercício"><Copy size={14} /></button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={!editable} onClick={() => removeExercise(dayIdx, blockIdx, exIdx)} aria-label="Remover exercício" title="Remover exercício"><X size={14} /></button>
          </div>
        </div>
        <div className="exercise-fields">
          <Field label="Aparelho (ícone 3D)" className="span-2">
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <span className="thumb" style={{ width: 36, height: 36, borderRadius: 10, background: 'transparent', border: '1px solid var(--color-border)' }}><Equipment3D kitKey={equip?.illustration_key} size={34} flat /></span>
              <Select selectSize="sm" disabled={!editable} value={ex.equipment_id ?? ''} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { equipment_id: e.target.value || null })} aria-label="Aparelho do exercício">
                <option value="">Sem aparelho / peso corporal</option>
                {equipment.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            </div>
          </Field>
          <Field label="Séries"><Input inputSize="sm" type="number" min={1} max={20} disabled={!editable} value={ex.sets} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { sets: Math.max(1, Number(e.target.value) || 1) })} /></Field>
          <Field label="Reps mín."><Input inputSize="sm" type="number" min={1} disabled={!editable} value={ex.reps_min} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { reps_min: Math.max(1, Number(e.target.value) || 1) })} /></Field>
          <Field label="Reps máx."><Input inputSize="sm" type="number" min={1} disabled={!editable} value={ex.reps_max} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { reps_max: Math.max(1, Number(e.target.value) || 1) })} /></Field>
          <Field label="Tipo de carga"><Select selectSize="sm" disabled={!editable} value={ex.load_mode} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { load_mode: e.target.value as WorkoutExercisePayload['load_mode'] })}>{Object.entries(LOAD_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Carga (kg)"><Input inputSize="sm" type="number" step="0.5" min={0} disabled={!editable || ex.load_mode !== 'kg'} value={ex.load_kg ?? ''} placeholder="—" onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { load_kg: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          <Field label="Descanso (s)"><Input inputSize="sm" type="number" min={0} max={900} step={5} disabled={!editable} value={ex.rest_sec ?? 90} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { rest_sec: Math.max(0, Number(e.target.value) || 0) })} /></Field>
          <Field label="RPE alvo"><Input inputSize="sm" type="number" min={1} max={10} step={0.5} disabled={!editable} value={ex.rpe_target ?? ''} placeholder="—" onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { rpe_target: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
          <Field label="Cadência"><Input inputSize="sm" disabled={!editable} value={ex.tempo ?? ''} placeholder="2-0-2-0" onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { tempo: e.target.value || null })} /></Field>
          <Field label="Observações" className="span-2"><Input inputSize="sm" disabled={!editable} value={ex.notes ?? ''} placeholder="Notas para o aluno" onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { notes: e.target.value || null })} /></Field>
          <Field label="Substituição"><label className="check-item" style={{ minHeight: 34 }}><input type="checkbox" disabled={!editable} checked={ex.substitution_allowed ?? true} onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { substitution_allowed: e.target.checked })} /> Permitida</label></Field>
          <Field label="% 1RM"><Input inputSize="sm" type="number" min={0} max={150} disabled={!editable || ex.load_mode !== 'percent'} value={ex.intensity_pct ?? ''} placeholder="—" onChange={(e) => updateExercise(dayIdx, blockIdx, exIdx, { intensity_pct: e.target.value === '' ? null : Number(e.target.value), load_mode: 'percent' })} /></Field>
        </div>
      </div>
    );
  };

  return (
    <div className="stack">
      <PageHeader
        title={editable ? 'Construtor de treinos' : 'Visualizar treino'}
        subtitle={`${payload.name} · ${payload.microcycles.length} semana${payload.microcycles.length === 1 ? '' : 's'} · versão ${version.version_no} (${version.status === 'draft' ? 'rascunho' : version.status === 'published' ? 'publicada' : 'anterior'})`}
        actions={<>
          <Link href="/treinos" className="btn btn-secondary" onClick={(e) => { if (dirty && !window.confirm('Há alterações não salvas. Deseja sair mesmo assim?')) e.preventDefault(); }}><ArrowLeft size={16} /> Voltar</Link>
          {dirty ? <Badge tone="warning"><AlertTriangle size={12} /> Alterações não salvas</Badge> : <Badge tone="success"><CheckCircle2 size={12} /> Tudo salvo</Badge>}
        </>}
      />

      {!editable ? <Notice tone="info">{isOwner ? 'Modo visualização: a prescrição de treinos é exclusiva de profissional de Educação Física com registro CREF verificado (regra profissional brasileira). A proprietária administra o sistema e pode atribuir/arquivar treinos publicados; para editar ou publicar, use uma conta de personal com CREF verificado cadastrada em Treinadores.' : 'Este treino está em modo de visualização. Somente o profissional de Educação Física com CREF verificado e permissão de edição que criou o treino pode alterá-lo.'}</Notice> : null}
      {validationErrors.length ? <Notice tone="error"><div><strong>Verifique os pontos abaixo:</strong><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{validationErrors.slice(0, 6).map((err, i) => <li key={i}>{err}</li>)}</ul></div></Notice> : null}

      <div className="builder-layout">
        <div className="stack">
          <div className="card stack">
            <div className="row-between">
              <div className="week-tabs" role="tablist" aria-label="Semanas do programa">
                {payload.microcycles.map((w, i) => (
                  <button key={w.week_number} type="button" role="tab" aria-selected={weekIdx === i} className={`week-tab ${weekIdx === i ? 'active' : ''} ${w.is_deload ? 'deload' : ''}`} onClick={() => setWeekIdx(i)}>
                    Semana {w.week_number}{w.is_deload ? ' · deload' : ''}
                  </button>
                ))}
              </div>
              {editable ? <div className="row" style={{ gap: 6 }}>
                <Button variant="secondary" size="sm" icon={CalendarPlus} onClick={addWeek}>Adicionar semana</Button>
                <Button variant="ghost" size="sm" icon={Copy} onClick={() => { if (!payload || !activeWeek) return; const next = copyMicrocycle(activeWeek, payload.microcycles.length + 1); next.label = `Semana ${payload.microcycles.length + 1}`; patchPayload({ microcycles: [...payload.microcycles, next], duration_weeks: payload.microcycles.length + 1 }); setWeekIdx(payload.microcycles.length); }}>Duplicar semana</Button>
                <Button variant="ghost" size="sm" icon={Trash2} disabled={payload.microcycles.length <= 1} onClick={removeWeek}>Remover</Button>
              </div> : null}
            </div>
            {activeWeek ? (
              <>
                <div className="week-config">
                  <Field label="Rótulo da semana"><Input value={activeWeek.label ?? ''} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, label: e.target.value }))} /></Field>
                  <Field label="Mesociclo (posição)"><Input type="number" min={1} max={20} value={activeWeek.mesocycle_position ?? 1} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, mesocycle_position: Math.max(1, Number(e.target.value) || 1) }))} /></Field>
                  <Field label="Nome do mesociclo"><Input value={activeWeek.mesocycle_name ?? ''} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, mesocycle_name: e.target.value }))} /></Field>
                  <Field label="Foco do mesociclo"><Input value={activeWeek.mesocycle_focus ?? ''} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, mesocycle_focus: e.target.value }))} /></Field>
                  <Field label="Multiplicador de volume" hint="Ex.: 0,60 no deload"><Input type="number" step="0.05" min={0.1} max={3} value={activeWeek.volume_multiplier ?? 1} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, volume_multiplier: Number(e.target.value) || 1 }))} /></Field>
                  <Field label="Multiplicador de intensidade"><Input type="number" step="0.05" min={0.1} max={2} value={activeWeek.intensity_multiplier ?? 1} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, intensity_multiplier: Number(e.target.value) || 1 }))} /></Field>
                  <Field label="Início do mesociclo (semana)"><Input type="number" min={1} value={activeWeek.mesocycle_start_week ?? activeWeek.week_number} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, mesocycle_start_week: Number(e.target.value) || w.week_number }))} /></Field>
                  <Field label="Fim do mesociclo (semana)"><Input type="number" min={1} value={activeWeek.mesocycle_end_week ?? activeWeek.week_number} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, mesocycle_end_week: Number(e.target.value) || w.week_number }))} /></Field>
                  <div className="span-2" style={{ display: 'flex', alignItems: 'center' }}>
                    <label className="check-item"><input type="checkbox" checked={Boolean(activeWeek.is_deload)} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, is_deload: e.target.checked }))} /> <strong>Semana de deload</strong> (recuperação planejada)</label>
                  </div>
                  <Field label="Notas da semana" className="span-2"><Input value={activeWeek.notes ?? ''} disabled={!editable} onChange={(e) => updateWeek((w) => ({ ...w, notes: e.target.value }))} placeholder="Orientações para esta semana" /></Field>
                </div>
                <div className="row" style={{ gap: 14 }}>
                  <span className="pill"><Clock size={14} /> {weekDaysCount} dia{weekDaysCount === 1 ? '' : 's'} · ~{formatDuration(weekMinutes * 60)} por semana</span>
                  <span className="pill"><Layers size={14} /> Mesociclo {activeWeek.mesocycle_position ?? 1}: {activeWeek.mesocycle_name || '—'}</span>
                  <span className="pill">Volume ×{activeWeek.volume_multiplier ?? 1} · Intensidade ×{activeWeek.intensity_multiplier ?? 1}</span>
                </div>
              </>
            ) : null}
          </div>

          {activeWeek && activeWeek.days.length === 0 ? (
            <div className="card"><div className="empty-state" style={{ padding: '28px 16px' }}><div className="empty-icon"><CalendarPlus size={24} /></div><div className="empty-title">Nenhum dia nesta semana</div><p className="empty-desc">Adicione um dia de treino, monte os blocos e escolha os exercícios do catálogo.</p>{editable ? <Button icon={Plus} onClick={addDay}>Adicionar primeiro dia</Button> : null}</div></div>
          ) : null}

          {activeWeek?.days.map((day, dayIdx) => (
            <article key={dayIdx} className="day-card">
              <div className="day-head">
                <div className="row-between">
                  <div className="row"><span className="badge badge-primary">{day.label}</span><strong style={{ fontFamily: 'var(--font-display)', fontSize: 16 }}>{day.title || 'Dia sem título'}</strong><span className="small muted">~{dayDurationMinutes(day)} min</span>{day.scheduled_date ? <span className="badge badge-info">{formatDate(day.scheduled_date, { weekday: 'short', day: '2-digit', month: 'short' })}</span> : null}</div>
                  {editable ? <div className="row" style={{ gap: 4 }}><Button variant="ghost" size="sm" icon={Copy} onClick={() => duplicateDay(dayIdx)}>Duplicar dia</Button><Button variant="ghost" size="sm" icon={Trash2} onClick={() => removeDay(dayIdx)}>Remover</Button></div> : null}
                </div>
                <div className="form-grid-3">
                  <Field label="Rótulo"><Input inputSize="sm" value={day.label} disabled={!editable} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, label: e.target.value }))} /></Field>
                  <Field label="Título do treino"><Input inputSize="sm" value={day.title} disabled={!editable} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, title: e.target.value }))} /></Field>
                  <Field label="Dia da semana"><Select selectSize="sm" value={day.weekday ?? ''} disabled={!editable} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, weekday: e.target.value === '' ? null : Number(e.target.value) }))}><option value="">Livre / alternar</option>{WEEKDAYS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}</Select></Field>
                  <Field label="Data do treino" hint="Opcional · definida pelo treinador"><Input inputSize="sm" type="date" value={day.scheduled_date ?? ''} disabled={!editable} onChange={(e) => { const value = e.target.value || null; const derived = value ? (() => { const [y, m, dd] = value.split('-').map(Number); return (new Date(y, (m || 1) - 1, dd || 1).getDay() + 6) % 7; })() : null; updateDay(dayIdx, (d) => ({ ...d, scheduled_date: value, weekday: derived ?? d.weekday })); }} aria-label="Data do treino" /></Field>
                  <Field label="Foco / grupos musculares"><Input inputSize="sm" value={day.focus ?? ''} disabled={!editable} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, focus: e.target.value }))} /></Field>
                  <Field label="Duração estimada (min)"><Input inputSize="sm" type="number" min={5} max={300} value={day.estimated_duration_min ?? ''} disabled={!editable} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, estimated_duration_min: e.target.value === '' ? null : Number(e.target.value) }))} /></Field>
                </div>
              </div>
              <div className="day-body">
                {day.blocks.map((block, blockIdx) => {
                  const selectedMethod = methods.find((m) => m.id === block.method_id);
                  const methodIssue = selectedMethod && (LEVEL_ORDER[selectedMethod.level_min] > LEVEL_ORDER[payload.level] || selectedMethod.requires_supervision);
                  return (
                    <div key={blockIdx} className="block-card">
                      <div className="block-head">
                        <Field label="Tipo de bloco"><Select selectSize="sm" value={block.block_type} disabled={!editable} onChange={(e) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, block_type: e.target.value as WorkoutBlockPayload['block_type'] }))}>{Object.entries(BLOCK_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                        <Field label="Rótulo do bloco"><Input inputSize="sm" value={block.label ?? ''} disabled={!editable} onChange={(e) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, label: e.target.value }))} /></Field>
                        <Field label="Método"><Select selectSize="sm" value={block.method_id ?? ''} disabled={!editable} onChange={(e) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, method_id: e.target.value || null }))}><option value="">Tradicional / livre</option>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                        <Field label="Voltas / rounds"><Input inputSize="sm" type="number" min={1} max={20} disabled={!editable} value={block.rounds ?? 1} onChange={(e) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, rounds: Math.max(1, Number(e.target.value) || 1) }))} /></Field>
                        <Field label="Descanso bloco (s)"><Input inputSize="sm" type="number" min={0} max={900} disabled={!editable} value={block.rest_sec ?? 60} onChange={(e) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, rest_sec: Math.max(0, Number(e.target.value) || 0) }))} /></Field>
                        <Field label="Agrupamento"><div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}><Input inputSize="sm" value={block.group_key ?? ''} disabled={!editable} placeholder="bi-set, tri-set…" onChange={(e) => updateBlock(dayIdx, blockIdx, (b) => ({ ...b, group_key: e.target.value || null }))} />{editable ? <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Remover bloco" onClick={() => removeBlock(dayIdx, blockIdx)}><Trash2 size={14} /></button> : null}</div></Field>
                      </div>
                      {selectedMethod?.short_description ? <div className="small secondary">{selectedMethod.name}: {selectedMethod.short_description}</div> : null}
                      {methodIssue ? (
                        <div className="alert alert-warning"><ShieldAlert size={16} /><div className="small">{selectedMethod?.requires_supervision ? 'Este método exige supervisão profissional presencial.' : `Este método tem nível mínimo ${DIFFICULTY_LABELS[selectedMethod?.level_min as keyof typeof DIFFICULTY_LABELS]} e o programa está como ${DIFFICULTY_LABELS[payload.level]}. Revise antes de publicar.`}</div></div>
                      ) : null}
                      {block.exercises.length === 0 ? <div className="small muted" style={{ padding: '6px 2px' }}>Nenhum exercício neste bloco. Adicione exercícios, superséries ou um circuito usando o agrupamento.</div> : block.exercises.map((ex, exIdx) => renderExerciseRow(dayIdx, blockIdx, exIdx, ex))}
                      {editable ? <div><Button variant="secondary" size="sm" icon={Plus} onClick={() => addExercise(dayIdx, blockIdx)}>Adicionar exercício</Button></div> : null}
                    </div>
                  );
                })}

                {(day.cardio_programs ?? []).length > 0 ? (
                  <div className="block-card">
                    <div className="strong">Cardio do dia</div>
                    {(day.cardio_programs ?? []).map((cardio, cIdx) => (
                      <div key={cIdx} className="exercise-fields">
                        <Field label="Modalidade"><Select selectSize="sm" disabled={!editable} value={cardio.modality} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, cardio_programs: (d.cardio_programs ?? []).map((c, i) => i === cIdx ? { ...c, modality: e.target.value } : c) }))}>{CARDIO_MODALITIES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></Field>
                        <Field label="Título" className="span-2"><Input inputSize="sm" disabled={!editable} value={cardio.title} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, cardio_programs: (d.cardio_programs ?? []).map((c, i) => i === cIdx ? { ...c, title: e.target.value } : c) }))} /></Field>
                        <Field label="Duração (min)"><Input inputSize="sm" type="number" min={1} disabled={!editable} value={cardio.duration_min ?? ''} onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, cardio_programs: (d.cardio_programs ?? []).map((c, i) => i === cIdx ? { ...c, duration_min: e.target.value === '' ? null : Number(e.target.value) } : c) }))} /></Field>
                        <Field label="Zona-alvo"><Input inputSize="sm" disabled={!editable} value={cardio.target_zone ?? ''} placeholder="Z2" onChange={(e) => updateDay(dayIdx, (d) => ({ ...d, cardio_programs: (d.cardio_programs ?? []).map((c, i) => i === cIdx ? { ...c, target_zone: e.target.value } : c) }))} /></Field>
                        <Field label="Ações"><button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={!editable} onClick={() => updateDay(dayIdx, (d) => ({ ...d, cardio_programs: (d.cardio_programs ?? []).filter((_, i) => i !== cIdx) }))} aria-label="Remover cardio"><Trash2 size={14} /></button></Field>
                      </div>
                    ))}
                  </div>
                ) : null}

                {editable ? (
                  <div className="row">
                    <Button variant="secondary" size="sm" icon={Plus} onClick={() => addBlock(dayIdx)}>Adicionar bloco</Button>
                    <Button variant="ghost" size="sm" icon={Plus} onClick={() => updateDay(dayIdx, (d) => ({ ...d, cardio_programs: [...(d.cardio_programs ?? []), { modality: 'treadmill', title: 'Cardio', duration_min: 15, target_zone: 'Z2', description: '' }] }))}>Adicionar cardio</Button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}

          {editable && activeWeek && activeWeek.days.length > 0 ? <div><Button variant="secondary" icon={Plus} onClick={addDay}>Adicionar dia de treino</Button></div> : null}
        </div>

        <aside className="builder-sticky">
          <div className="card stack">
            <div className="row-between"><h2 className="card-title">Dados do programa</h2><Badge tone={statusTone(program.status)}>{program.status === 'published' ? 'Publicado' : program.status === 'archived' ? 'Arquivado' : 'Rascunho'}</Badge></div>
            <Field label="Nome do treino" required><Input value={payload.name} disabled={!editable} onChange={(e) => patchPayload({ name: e.target.value })} /></Field>
            <div className="form-grid">
              <Field label="Objetivo"><Input value={payload.objective ?? ''} disabled={!editable} onChange={(e) => patchPayload({ objective: e.target.value })} placeholder="Hipertrofia, força…" /></Field>
              <Field label="Nível"><Select value={payload.level} disabled={!editable} onChange={(e) => patchPayload({ level: e.target.value as Difficulty })}>{Object.entries(DIFFICULTY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Frequência semanal"><Input type="number" min={1} max={7} value={payload.frequency_per_week ?? 3} disabled={!editable} onChange={(e) => patchPayload({ frequency_per_week: Math.max(1, Math.min(7, Number(e.target.value) || 1)) })} /></Field>
              <Field label="Duração (semanas)"><Input type="number" min={1} max={52} value={payload.microcycles.length} disabled={!editable} onChange={(e) => changeDuration(Number(e.target.value) || 1)} /></Field>
              <Field label="Duração estimada (min)"><Input type="number" min={5} max={300} value={payload.estimated_duration_min ?? 45} disabled={!editable} onChange={(e) => patchPayload({ estimated_duration_min: Number(e.target.value) || 45 })} /></Field>
            </div>
            <Field label="Descrição"><Textarea value={payload.description ?? ''} disabled={!editable} rows={3} onChange={(e) => patchPayload({ description: e.target.value })} /></Field>
            <Field label="Resumo da alteração (versão)"><Input value={payload.change_summary ?? ''} disabled={!editable} onChange={(e) => patchPayload({ change_summary: e.target.value })} placeholder="Ex.: Ajuste de volume em semana 3" /></Field>
            <hr className="divider" />
            <div className="builder-meta">
              <div className="builder-meta-row"><span className="secondary">Dias por semana</span><strong>{summary.sessions}</strong></div>
              <div className="builder-meta-row"><span className="secondary">Exercícios (1ª semana)</span><strong>{summary.exercises}</strong></div>
              <div className="builder-meta-row"><span className="secondary">Séries (1ª semana)</span><strong>{summary.sets}</strong></div>
              <div className="builder-meta-row"><span className="secondary">Blocos</span><strong>{summary.blocks}</strong></div>
              <div className="builder-meta-row"><span className="secondary">Volume semanal estimado</span><strong>{formatDuration(summary.duration * 60)}</strong></div>
            </div>
            {editable ? (
              <div className="stack" style={{ gap: 8 }}>
                <Button icon={Save} variant="secondary" loading={saving === 'draft'} disabled={saving !== null} onClick={() => void persist(false)}>Salvar rascunho</Button>
                <Button icon={Rocket} loading={saving === 'publish'} disabled={saving !== null} onClick={() => { const errors = validateProgramPayload(payload); setValidationErrors(errors); if (errors.length) { toast(errors[0], 'error'); return; } setConfirmPublish(true); }}>Publicar nova versão</Button>
                <Button icon={Layers} variant="ghost" size="sm" loading={saving === 'template'} disabled={saving !== null} onClick={() => void saveAsTemplate()}>Salvar 1ª semana como modelo</Button>
              </div>
            ) : null}
          </div>

          <div className="card stack">
            <h2 className="card-title">Versões</h2>
            <div className="timeline">
              {versions.map((v) => (
                <div key={v.id} className="timeline-item" style={{ paddingBottom: 10 }}>
                  <div className="timeline-dot"><Layers size={14} /></div>
                  <div>
                    <div className="row" style={{ gap: 6 }}><strong>Versão {v.version_no}</strong><Badge tone={statusTone(v.status)}>{v.status === 'draft' ? 'Rascunho' : v.status === 'published' ? 'Publicada' : 'Anterior'}</Badge></div>
                    <div className="small muted">{v.change_summary || 'Sem resumo'} · {v.duration_weeks} sem.</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="note-box">Publicar uma nova versão não apaga sessões concluídas. Alunos com política “imediata” recebem a atualização; com “confirmar”, ela aparece como solicitação em Meu Treino.</div>
          </div>
        </aside>
      </div>

      <ConfirmDialog open={confirmPublish} onClose={() => setConfirmPublish(false)} onConfirm={() => persist(true)} loading={saving === 'publish'} tone="primary" title="Publicar nova versão" confirmLabel="Publicar agora"
        message={<><strong>{payload.name}</strong> será publicado como versão {Math.max(0, ...versions.map((v) => v.version_no)) + 1}. Versões anteriores e sessões já concluídas serão preservadas. Alunos com atualização imediata passarão a ver o novo conteúdo; os demais receberão uma solicitação de confirmação.</>} />
    </div>
  );
}

function currentEditableWeekHasContent(payload: ProgramPayload): boolean {
  return payload.microcycles[0]?.days.some((d) => d.blocks.some((b) => b.exercises.some((e) => e.exercise_id))) ?? false;
}
