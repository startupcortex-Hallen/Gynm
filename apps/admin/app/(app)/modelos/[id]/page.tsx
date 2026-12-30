'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Layers, Plus, Save, Trash2, X } from 'lucide-react';
import { BLOCK_TYPE_LABELS, DIFFICULTY_LABELS, LOAD_MODE_LABELS, WEEKDAYS, emptyBlock, emptyDay, emptyExercise, formatDuration, moveItem, type Difficulty, type WorkoutBlockPayload, type WorkoutDayPayload, type WorkoutExercisePayload } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Field, Input, Notice, PageHeader, Select, Textarea, formatSupabaseError } from '@/components/ui';
import { ExerciseIllustration } from '@/components/illustration';
import { supabase } from '@/lib/supabase';

interface TemplateMeta { id: string; name: string; objective: string | null; description: string | null; level: string; division_id: string | null; frequency_per_week: number; estimated_duration_min: number; status: string; is_seed: boolean; }
interface ExOption { id: string; name: string; illustration_key: string | null; primary_muscle?: { name: string } | null; }
interface DayState extends WorkoutDayPayload { }
const DAYS = [{ value: 0, label: 'Segunda-feira' }, { value: 1, label: 'Terça-feira' }, { value: 2, label: 'Quarta-feira' }, { value: 3, label: 'Quinta-feira' }, { value: 4, label: 'Sexta-feira' }, { value: 5, label: 'Sábado' }, { value: 6, label: 'Domingo' }];

export default function TemplateEditorPage() {
  const params = useParams<{ id: string }>(); const id = params?.id ?? '';
  const { isOwner, canPrescribeTraining } = useAuth(); const { toast } = useToast();
  const allowed = canPrescribeTraining;
  const [meta, setMeta] = useState<TemplateMeta | null>(null);
  const [days, setDays] = useState<DayState[]>([]);
  const [exercises, setExercises] = useState<ExOption[]>([]);
  const [divisions, setDivisions] = useState<Array<{ id: string; name: string }>>([]);
  const [methods, setMethods] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [error, setError] = useState<string | null>(null); const [snapshot, setSnapshot] = useState('');
  const dirty = JSON.stringify({ meta, days }) !== snapshot;

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [tpl, dayRes, exRes, divRes, methodRes] = await Promise.all([
        supabase.from('workout_templates').select('*').eq('id', id).single(),
        supabase.from('workout_template_days').select('*').eq('template_id', id).order('position'),
        supabase.from('exercises').select('id, name, illustration_key, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name)').eq('status', 'active').order('name'),
        supabase.from('training_divisions').select('id, name').order('name'),
        supabase.from('training_methods').select('id, name').eq('status', 'active').order('sort_order'),
      ]);
      const err = [tpl, dayRes, exRes, divRes, methodRes].find((r) => r.error)?.error; if (err) throw err;
      const rawDays = dayRes.data ?? []; const dayIds = rawDays.map((d) => d.id);
      const blockRes = dayIds.length ? await supabase.from('workout_template_blocks').select('*').in('day_id', dayIds).order('position') : { data: [], error: null }; if (blockRes.error) throw blockRes.error;
      const blocks = blockRes.data ?? []; const blockIds = blocks.map((b) => b.id);
      const exRowsRes = blockIds.length ? await supabase.from('workout_template_exercises').select('*').in('block_id', blockIds).order('position') : { data: [], error: null }; if (exRowsRes.error) throw exRowsRes.error;
      const builtDays: DayState[] = rawDays.map((d) => ({
        weekday: null, label: d.label, title: d.title, focus: d.focus ?? '',
        blocks: blocks.filter((b) => b.day_id === d.id).map((b): WorkoutBlockPayload => ({
          block_type: (b.block_type as WorkoutBlockPayload['block_type']) ?? 'main', group_key: b.group_key ?? null, method_id: b.method_id ?? null, rounds: b.rounds ?? 1, rest_sec: b.rest_sec ?? 60, label: b.label ?? null,
          exercises: (exRowsRes.data ?? []).filter((e) => e.block_id === b.id).map((e): WorkoutExercisePayload => ({ exercise_id: e.exercise_id, equipment_id: e.equipment_id ?? null, sets: e.sets, reps_min: e.reps_min, reps_max: e.reps_max, load_mode: e.load_mode, load_kg: e.load_kg == null ? null : Number(e.load_kg), intensity_pct: e.intensity_pct == null ? null : Number(e.intensity_pct), rpe_target: e.rpe_target == null ? null : Number(e.rpe_target), rest_sec: e.rest_sec ?? 90, tempo: e.tempo ?? null, duration_sec: e.duration_sec ?? null, notes: e.notes ?? null, substitution_allowed: e.substitution_allowed ?? true })),
        })),
      }));
      setMeta(tpl.data as TemplateMeta); setDays(builtDays);
      setExercises((exRes.data ?? []) as unknown as ExOption[]); setDivisions((divRes.data ?? []) as Array<{ id: string; name: string }>); setMethods((methodRes.data ?? []) as Array<{ id: string; name: string }>);
      setSnapshot(JSON.stringify({ meta: tpl.data, days: builtDays }));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [id]);
  useEffect(() => { if (id) void load(); }, [id, load]);

  const patchMeta = (p: Partial<TemplateMeta>) => setMeta((prev) => prev ? { ...prev, ...p } : prev);
  const updateDay = (di: number, fn: (d: DayState) => DayState) => setDays((prev) => prev.map((d, i) => i === di ? fn(d) : d));
  const updateBlock = (di: number, bi: number, fn: (b: WorkoutBlockPayload) => WorkoutBlockPayload) => updateDay(di, (d) => ({ ...d, blocks: d.blocks.map((b, i) => i === bi ? fn(b) : b) }));
  const updateEx = (di: number, bi: number, ei: number, patch: Partial<WorkoutExercisePayload>) => updateBlock(di, bi, (b) => ({ ...b, exercises: b.exercises.map((e, i) => i === ei ? { ...e, ...patch } : e) }));

  const save = async () => {
    if (!meta) return;
    if (meta.name.trim().length < 3) { setError('Informe o nome do modelo.'); return; }
    if (days.some((d) => d.blocks.some((b) => b.exercises.some((e) => !e.exercise_id)))) { setError('Selecione o exercício em todas as linhas ou remova as linhas vazias.'); return; }
    setSaving(true); setError(null);
    try {
      const { error: me } = await supabase.from('workout_templates').update({ name: meta.name.trim(), objective: meta.objective || null, description: meta.description || null, level: meta.level, division_id: meta.division_id || null, frequency_per_week: meta.frequency_per_week, estimated_duration_min: meta.estimated_duration_min, status: meta.status }).eq('id', id);
      if (me) throw me;
      const { error: de } = await supabase.from('workout_template_days').delete().eq('template_id', id); if (de) throw de;
      for (const [di, day] of days.entries()) {
        const { data: nd, error: dErr } = await supabase.from('workout_template_days').insert({ template_id: id, position: di, label: day.label || String.fromCharCode(65 + di), title: day.title || `Treino ${di + 1}`, focus: day.focus || null }).select('id').single(); if (dErr) throw dErr;
        for (const [bi, block] of day.blocks.entries()) {
          const { data: nb, error: bErr } = await supabase.from('workout_template_blocks').insert({ day_id: nd.id, position: bi, block_type: block.block_type, group_key: block.group_key || null, method_id: block.method_id || null, rounds: block.rounds ?? 1, rest_sec: block.rest_sec ?? 60, label: block.label || null }).select('id').single(); if (bErr) throw bErr;
          const rows = block.exercises.map((ex, ei) => ({ block_id: nb.id, position: ei, exercise_id: ex.exercise_id, equipment_id: ex.equipment_id || null, sets: ex.sets, reps_min: ex.reps_min, reps_max: ex.reps_max, load_mode: ex.load_mode, load_kg: ex.load_kg ?? null, intensity_pct: ex.intensity_pct ?? null, rpe_target: ex.rpe_target ?? null, rest_sec: ex.rest_sec ?? 90, tempo: ex.tempo || null, duration_sec: ex.duration_sec ?? null, notes: ex.notes || null, substitution_allowed: ex.substitution_allowed ?? true }));
          if (rows.length) { const { error: eErr } = await supabase.from('workout_template_exercises').insert(rows); if (eErr) throw eErr; }
        }
      }
      toast('Modelo salvo com sucesso. As alterações não modificam treinos já criados a partir dele.', 'success'); await load();
    } catch (e) { setError(formatSupabaseError(e)); } finally { setSaving(false); }
  };

  if (loading) return <div className="stack"><PageHeader title="Editor de modelo" subtitle="Carregando modelo…" /><div className="card"><div className="skeleton" style={{ height: 180 }} /></div></div>;
  if (error && !meta) return <div className="stack"><PageHeader title="Editor de modelo" /><Notice tone="error">{error}</Notice><Link href="/modelos" className="btn btn-secondary" style={{ justifySelf: 'start' }}><ArrowLeft size={16} /> Voltar</Link></div>;

  return (
    <div className="stack">
      <PageHeader title={allowed ? 'Editar modelo de treino' : 'Visualizar modelo'} subtitle={`${meta?.name}${meta?.is_seed ? ' · modelo inicial editável' : ''}`} actions={<><Link href="/modelos" className="btn btn-secondary"><ArrowLeft size={16} /> Voltar</Link>{allowed ? <Button icon={Save} loading={saving} onClick={() => void save()}>Salvar modelo</Button> : null}</>} />
      {!allowed ? <Notice tone="info">{isOwner ? 'Modo visualização: modelos de treino são conteúdo de prescrição e só podem ser alterados por profissional de Educação Física com registro CREF verificado (regra profissional brasileira). A proprietária administra o sistema, mas não prescreve sem o registro.' : 'Este modelo está em modo de visualização. Somente profissional com CREF verificado e permissão de treinos pode alterá-lo.'}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {dirty && allowed ? <Notice tone="warning">Há alterações não salvas neste modelo.</Notice> : null}
      <div className="card stack">
        <div className="grid grid-3">
          <Field label="Nome do modelo" required className="span-2"><Input value={meta?.name ?? ''} disabled={!allowed} onChange={(e) => patchMeta({ name: e.target.value })} /></Field>
          <Field label="Status"><Select value={meta?.status ?? 'active'} disabled={!allowed} onChange={(e) => patchMeta({ status: e.target.value })}><option value="active">Ativo</option><option value="inactive">Inativo</option><option value="archived">Arquivado</option></Select></Field>
          <Field label="Objetivo"><Input value={meta?.objective ?? ''} disabled={!allowed} onChange={(e) => patchMeta({ objective: e.target.value })} placeholder="Hipertrofia, força…" /></Field>
          <Field label="Nível"><Select value={meta?.level ?? 'beginner'} disabled={!allowed} onChange={(e) => patchMeta({ level: e.target.value })}>{Object.entries(DIFFICULTY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Divisão"><Select value={meta?.division_id ?? ''} disabled={!allowed} onChange={(e) => patchMeta({ division_id: e.target.value || null })}><option value="">Personalizada</option>{divisions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
          <Field label="Frequência semanal"><Input type="number" min={1} max={7} value={meta?.frequency_per_week ?? 3} disabled={!allowed} onChange={(e) => patchMeta({ frequency_per_week: Math.min(7, Math.max(1, Number(e.target.value) || 1)) })} /></Field>
          <Field label="Duração estimada (min)"><Input type="number" min={5} max={300} value={meta?.estimated_duration_min ?? 45} disabled={!allowed} onChange={(e) => patchMeta({ estimated_duration_min: Number(e.target.value) || 45 })} /></Field>
          <Field label="Descrição" className="span-full"><Textarea value={meta?.description ?? ''} disabled={!allowed} rows={2} onChange={(e) => patchMeta({ description: e.target.value })} /></Field>
        </div>
      </div>

      {days.length === 0 ? <div className="card"><div className="empty-state"><div className="empty-icon"><Layers size={24} /></div><div className="empty-title">Este modelo ainda não tem dias</div><p className="empty-desc">Adicione dias de treino e exercícios para formar o modelo.</p>{allowed ? <Button icon={Plus} onClick={() => setDays([{ ...emptyDay(0), blocks: [emptyBlock()] }])}>Adicionar primeiro dia</Button> : null}</div></div> : null}

      {days.map((day, di) => (
        <article key={di} className="day-card">
          <div className="day-head">
            <div className="row-between"><div className="row"><Badge tone="primary">{day.label || String.fromCharCode(65 + di)}</Badge><strong style={{ fontFamily: 'var(--font-display)' }}>{day.title || 'Dia sem título'}</strong></div>{allowed ? <div className="row" style={{ gap: 4 }}><Button variant="ghost" size="sm" icon={Copy} onClick={() => { const copy = JSON.parse(JSON.stringify(day)) as DayState; copy.label = `${day.label} cópia`; copy.title = `${day.title} (cópia)`; setDays((prev) => [...prev.slice(0, di + 1), copy, ...prev.slice(di + 1)]); }}>Duplicar dia</Button><Button variant="ghost" size="sm" icon={Trash2} onClick={() => { if (window.confirm('Remover este dia do modelo?')) setDays((prev) => prev.filter((_, i) => i !== di)); }}>Remover</Button></div> : null}</div>
            <div className="form-grid-3">
              <Field label="Rótulo"><Input inputSize="sm" value={day.label} disabled={!allowed} onChange={(e) => updateDay(di, (d) => ({ ...d, label: e.target.value }))} /></Field>
              <Field label="Título"><Input inputSize="sm" value={day.title} disabled={!allowed} onChange={(e) => updateDay(di, (d) => ({ ...d, title: e.target.value }))} /></Field>
              <Field label="Foco"><Input inputSize="sm" value={day.focus ?? ''} disabled={!allowed} onChange={(e) => updateDay(di, (d) => ({ ...d, focus: e.target.value }))} /></Field>
            </div>
          </div>
          <div className="day-body">
            {day.blocks.map((block, bi) => (
              <div key={bi} className="block-card">
                <div className="block-head">
                  <Field label="Tipo de bloco"><Select selectSize="sm" value={block.block_type} disabled={!allowed} onChange={(e) => updateBlock(di, bi, (b) => ({ ...b, block_type: e.target.value as WorkoutBlockPayload['block_type'] }))}>{Object.entries(BLOCK_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field label="Rótulo do bloco"><Input inputSize="sm" value={block.label ?? ''} disabled={!allowed} onChange={(e) => updateBlock(di, bi, (b) => ({ ...b, label: e.target.value }))} /></Field>
                  <Field label="Método"><Select selectSize="sm" value={block.method_id ?? ''} disabled={!allowed} onChange={(e) => updateBlock(di, bi, (b) => ({ ...b, method_id: e.target.value || null }))}><option value="">Tradicional / livre</option>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
                  <Field label="Rounds"><Input inputSize="sm" type="number" min={1} max={20} value={block.rounds ?? 1} disabled={!allowed} onChange={(e) => updateBlock(di, bi, (b) => ({ ...b, rounds: Math.max(1, Number(e.target.value) || 1) }))} /></Field>
                  <Field label="Descanso (s)"><Input inputSize="sm" type="number" min={0} max={900} value={block.rest_sec ?? 60} disabled={!allowed} onChange={(e) => updateBlock(di, bi, (b) => ({ ...b, rest_sec: Math.max(0, Number(e.target.value) || 0) }))} /></Field>
                  {allowed ? <Field label="Bloco"><button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => updateDay(di, (d) => ({ ...d, blocks: d.blocks.filter((_, i) => i !== bi) }))} title="Remover bloco"><Trash2 size={14} /></button></Field> : null}
                </div>
                {block.exercises.map((ex, ei) => {
                  const option = exercises.find((e) => e.id === ex.exercise_id);
                  return (
                    <div key={ei} className="exercise-row">
                      <div className="exercise-row-top">
                        <span className="thumb" style={{ width: 34, height: 34, borderRadius: 9 }}><ExerciseIllustration illustrationKey={option?.illustration_key} size={24} /></span>
                        <div className="grow"><Select value={ex.exercise_id} disabled={!allowed} onChange={(e) => updateEx(di, bi, ei, { exercise_id: e.target.value })}><option value="">Selecione o exercício…</option>{exercises.map((item) => <option key={item.id} value={item.id}>{item.name}{item.primary_muscle?.name ? ` · ${item.primary_muscle.name}` : ''}</option>)}</Select></div>
                        {allowed ? <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={ei === 0} onClick={() => updateBlock(di, bi, (b) => ({ ...b, exercises: moveItem(b.exercises, ei, ei - 1) }))} aria-label="Mover para cima"><ArrowUp size={14} /></button>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={ei === block.exercises.length - 1} onClick={() => updateBlock(di, bi, (b) => ({ ...b, exercises: moveItem(b.exercises, ei, ei + 1) }))} aria-label="Mover para baixo"><ArrowDown size={14} /></button>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => updateBlock(di, bi, (b) => { const copy = { ...ex }; return { ...b, exercises: [...b.exercises.slice(0, ei + 1), copy, ...b.exercises.slice(ei + 1)] }; })} aria-label="Duplicar exercício"><Copy size={14} /></button>
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => updateBlock(di, bi, (b) => ({ ...b, exercises: b.exercises.filter((_, i) => i !== ei) }))} aria-label="Remover exercício"><X size={14} /></button>
                        </div> : null}
                      </div>
                      <div className="exercise-fields">
                        <Field label="Séries"><Input inputSize="sm" type="number" min={1} max={20} disabled={!allowed} value={ex.sets} onChange={(e) => updateEx(di, bi, ei, { sets: Math.max(1, Number(e.target.value) || 1) })} /></Field>
                        <Field label="Reps mín."><Input inputSize="sm" type="number" min={1} disabled={!allowed} value={ex.reps_min} onChange={(e) => updateEx(di, bi, ei, { reps_min: Math.max(1, Number(e.target.value) || 1) })} /></Field>
                        <Field label="Reps máx."><Input inputSize="sm" type="number" min={1} disabled={!allowed} value={ex.reps_max} onChange={(e) => updateEx(di, bi, ei, { reps_max: Math.max(1, Number(e.target.value) || 1) })} /></Field>
                        <Field label="Tipo de carga"><Select selectSize="sm" disabled={!allowed} value={ex.load_mode} onChange={(e) => updateEx(di, bi, ei, { load_mode: e.target.value as WorkoutExercisePayload['load_mode'] })}>{Object.entries(LOAD_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                        <Field label="Descanso (s)"><Input inputSize="sm" type="number" min={0} max={900} disabled={!allowed} value={ex.rest_sec ?? 90} onChange={(e) => updateEx(di, bi, ei, { rest_sec: Math.max(0, Number(e.target.value) || 0) })} /></Field>
                        <Field label="RPE alvo"><Input inputSize="sm" type="number" min={1} max={10} step={0.5} disabled={!allowed} value={ex.rpe_target ?? ''} placeholder="—" onChange={(e) => updateEx(di, bi, ei, { rpe_target: e.target.value === '' ? null : Number(e.target.value) })} /></Field>
                      </div>
                    </div>
                  );
                })}
                {allowed ? <div><Button variant="secondary" size="sm" icon={Plus} onClick={() => updateBlock(di, bi, (b) => ({ ...b, exercises: [...b.exercises, emptyExercise('')] }))}>Adicionar exercício</Button></div> : null}
              </div>
            ))}
            {allowed ? <div><Button variant="secondary" size="sm" icon={Plus} onClick={() => updateDay(di, (d) => ({ ...d, blocks: [...d.blocks, emptyBlock()] }))}>Adicionar bloco</Button></div> : null}
          </div>
        </article>
      ))}
      {allowed ? <div><Button variant="secondary" icon={Plus} onClick={() => { const label = String.fromCharCode(65 + (days.length % 26)); setDays((prev) => [...prev, { ...emptyDay(days.length % 7), label, title: `Treino ${label}`, blocks: [emptyBlock()] }]); }}>Adicionar dia</Button></div> : null}
    </div>
  );
}
