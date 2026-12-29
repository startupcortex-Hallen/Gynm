'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Camera, CheckCircle2, ChevronDown, ChevronUp, Flag, Plus, Ruler, Scale, Target, Trash2 } from 'lucide-react';
import {
  BODY_FAT_METHODS, EVOLUTION_CHART_METRICS, EVOLUTION_EXTRA_MEASURES, EVOLUTION_MEASURE_FIELDS, EVOLUTION_PERIODS, GOAL_METRIC_OPTIONS, PHASE_TYPES, PHOTO_POSES,
  calcBmi, currentPhase, deltaLabel, filterMeasurementsByPeriod, formatDate, formatDateTime, formatNumber, goalStatusLabel, measurementMetric, phaseAtDate, phaseStatusLabel, phaseTypeLabel,
  type EvolutionSource, type GoalStatus, type PhaseStatus, type PhaseType,
} from '@vetor/core';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, Select, Skeleton, Textarea, formatSupabaseError } from '@/components/ui';
import { useAuth, useToast } from '@/components/providers';
import { supabase } from '@/lib/supabase';

interface Measurement {
  id: string; measured_at: string; assessed_at: string | null; source: EvolutionSource; status: string; professional_id: string | null; professional_name: string | null;
  weight_kg: number | null; height_cm: number | null; objective: string | null; notes: string | null;
  body_fat_pct: number | null; body_fat_method: string | null; fat_mass_kg: number | null; lean_mass_kg: number | null; muscle_mass_kg: number | null; body_water_pct: number | null;
  chest_cm: number | null; waist_cm: number | null; abdomen_cm: number | null; hip_cm: number | null;
  arm_right_cm: number | null; arm_left_cm: number | null; forearm_right_cm: number | null; forearm_left_cm: number | null;
  thigh_right_cm: number | null; thigh_left_cm: number | null; calf_right_cm: number | null; calf_left_cm: number | null;
  neck_cm: number | null; shoulder_cm: number | null;
  equipment_used: string | null; technical_notes: string | null; extra_measures: Record<string, number | string> | null; edit_history: Array<Record<string, unknown>> | null;
}
interface Phase { id: string; name: string; phase_type: PhaseType; start_date: string; expected_end_date: string | null; end_date: string | null; initial_weight_kg: number | null; reference_weight_kg: number | null; target_weight_kg: number | null; goals: string | null; notes: string | null; status: PhaseStatus; created_at: string; }
interface Goal { id: string; metric: string; label: string; unit: string | null; initial_value: number | null; target_value: number; start_date: string; due_date: string | null; status: GoalStatus; notes: string | null; created_at: string; }
interface GoalUpdate { id: string; goal_id: string; value: number; note: string | null; recorded_at: string; }
interface PhotoRow { id: string; storage_path: string; taken_at: string; pose: string | null; notes: string | null; assessment_id: string | null; created_at: string; url?: string | null; }

const TODAY = new Date().toISOString().slice(0, 10);
const ASSESSMENT_TEXT_KEYS = ['objective', 'notes', 'body_fat_method', 'equipment_used', 'technical_notes'];
const NUMERIC_KEYS = ['weight_kg', 'height_cm', 'body_fat_pct', 'fat_mass_kg', 'lean_mass_kg', 'muscle_mass_kg', 'body_water_pct', 'chest_cm', 'waist_cm', 'abdomen_cm', 'hip_cm', 'arm_right_cm', 'arm_left_cm', 'forearm_right_cm', 'forearm_left_cm', 'thigh_right_cm', 'thigh_left_cm', 'calf_right_cm', 'calf_left_cm', 'neck_cm', 'shoulder_cm'];

function emptyAssessment(heightCm: number | null): Record<string, string> {
  const base: Record<string, string> = { measured_at: TODAY, height_cm: heightCm ? String(heightCm) : '' };
  for (const key of [...NUMERIC_KEYS, ...ASSESSMENT_TEXT_KEYS]) if (!(key in base)) base[key] = '';
  return base;
}
function numOrNull(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const text = typeof value === 'number' ? String(value) : value;
  const parsed = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(parsed) ? parsed : null;
}
function assessmentDate(m: Pick<Measurement, 'assessed_at' | 'measured_at'>): string { return m.assessed_at ?? m.measured_at; }
function sourceLabel(m: Pick<Measurement, 'source' | 'professional_name'>): string {
  if (m.source === 'professional') return m.professional_name ? `Profissional: ${m.professional_name}` : 'Avaliação profissional';
  return 'Informado pelo aluno';
}
function phaseTone(status: string): 'primary' | 'success' | 'warning' | 'neutral' { return status === 'active' ? 'primary' : status === 'completed' ? 'success' : status === 'planned' ? 'warning' : 'neutral'; }
function goalTone(status: string): 'primary' | 'success' | 'warning' | 'neutral' { return status === 'active' ? 'primary' : status === 'achieved' ? 'success' : status === 'missed' ? 'warning' : 'neutral'; }

function EvolutionLineChart({ points, unit }: { points: Array<{ date: string; value: number }>; unit: string }) {
  const width = 560; const height = 200; const pad = { top: 18, right: 18, bottom: 30, left: 46 };
  const values = points.map((p) => p.value);
  const rawMin = Math.min(...values); const rawMax = Math.max(...values);
  const span = rawMax - rawMin; const padValue = span === 0 ? Math.max(1, Math.abs(rawMax) * 0.02) : span * 0.14;
  const min = rawMin - padValue; const max = rawMax + padValue;
  const innerW = width - pad.left - pad.right; const innerH = height - pad.top - pad.bottom;
  const coords = points.map((p, i) => ({ x: pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW), y: pad.top + innerH - ((p.value - min) / (max - min || 1)) * innerH, ...p }));
  const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + innerH).toFixed(1)} Z`;
  const mid = (min + max) / 2;
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label={`Evolução da métrica (${unit})`}>
        {[max, mid, min].map((v, i) => {
          const y = pad.top + innerH - ((v - min) / (max - min || 1)) * innerH;
          return <g key={i}><line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="chart-grid" /><text x={pad.left - 6} y={y + 3} textAnchor="end" className="chart-axis-label">{formatNumber(v, 1)}</text></g>;
        })}
        {points.length > 1 ? <path d={area} fill="var(--color-primary)" opacity="0.12" /> : null}
        {points.length > 1 ? <path d={line} className="chart-line" stroke="var(--color-primary)" /> : null}
        {coords.map((c, i) => (
          <g key={`${c.date}-${i}`}>
            <circle cx={c.x} cy={c.y} r={i === coords.length - 1 ? 5 : 3.6} className="chart-dot" fill="var(--color-primary)" />
            {i === 0 || i === coords.length - 1 || (coords.length > 2 && i === Math.floor((coords.length - 1) / 2)) ? <text x={c.x} y={height - 8} textAnchor={i === 0 ? 'start' : i === coords.length - 1 ? 'end' : 'middle'} className="chart-axis-label">{formatDate(c.date, { day: '2-digit', month: '2-digit', year: '2-digit' })}</text> : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function StudentEvolution({ studentId, studentName, studentHeightCm, onChanged }: { studentId: string; studentName: string; studentHeightCm: number | null; onChanged?: () => void | Promise<void> }) {
  const { user, profile, isOwner, can } = useAuth(); const { toast } = useToast();
  const canManage = isOwner || can('can_view_progress');
  const [loading, setLoading] = useState(true);
  const [measurements, setMeasurements] = useState<Measurement[]>([]); const [phases, setPhases] = useState<Phase[]>([]); const [goals, setGoals] = useState<Goal[]>([]); const [goalUpdates, setGoalUpdates] = useState<GoalUpdate[]>([]);
  const [photos, setPhotos] = useState<PhotoRow[]>([]);

  const [assessmentOpen, setAssessmentOpen] = useState(false); const [editingAssessment, setEditingAssessment] = useState<Measurement | null>(null);
  const [assessmentForm, setAssessmentForm] = useState<Record<string, string>>(emptyAssessment(studentHeightCm)); const [extraRows, setExtraRows] = useState<Array<{ name: string; value: string }>>([]);
  const [saving, setSaving] = useState(false); const [formError, setFormError] = useState<string | null>(null);

  const [phaseOpen, setPhaseOpen] = useState(false); const [editingPhase, setEditingPhase] = useState<Phase | null>(null);
  const [phaseForm, setPhaseForm] = useState({ name: '', phase_type: 'bulking', status: 'active', start_date: TODAY, expected_end_date: '', end_date: '', initial_weight_kg: '', reference_weight_kg: '', target_weight_kg: '', goals: '', notes: '' });
  const [goalOpen, setGoalOpen] = useState(false); const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [goalForm, setGoalForm] = useState({ metric: 'weight_kg', label: 'Peso', unit: 'kg', initial_value: '', target_value: '', start_date: TODAY, due_date: '', status: 'active', notes: '' });
  const [progressGoal, setProgressGoal] = useState<Goal | null>(null); const [progressForm, setProgressForm] = useState({ value: '', note: '' });

  const [photoPose, setPhotoPose] = useState<string>('Frontal'); const [photoDate, setPhotoDate] = useState(TODAY); const [photoAssessmentId, setPhotoAssessmentId] = useState(''); const [photoBusy, setPhotoBusy] = useState(false); const [compareIds, setCompareIds] = useState<string[]>([]);
  const [chartMetric, setChartMetric] = useState('weight_kg'); const [chartPeriod, setChartPeriod] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'phase' | 'goal' | 'photo'; id: string; label: string } | null>(null); const [deleteBusy, setDeleteBusy] = useState(false);

  const loadPhotos = useCallback(async () => {
    const { data } = await supabase.from('progress_photos').select('id, storage_path, taken_at, pose, notes, assessment_id, created_at').eq('student_id', studentId).order('taken_at', { ascending: false }).limit(60);
    const rows = (data ?? []) as PhotoRow[];
    const signed = await Promise.all(rows.map(async (p) => ({ ...p, url: (await supabase.storage.from('progress-photos').createSignedUrl(p.storage_path, 3600)).data?.signedUrl ?? null })));
    setPhotos(signed);
  }, [studentId]);

  const load = useCallback(async () => {
    setLoading(true);
    const [mRes, pRes, gRes, uRes] = await Promise.all([
      supabase.from('body_measurements').select('*').eq('student_id', studentId).order('measured_at', { ascending: false }).order('assessed_at', { ascending: false }).limit(180),
      supabase.from('training_phases').select('*').eq('student_id', studentId).order('start_date', { ascending: false }),
      supabase.from('evolution_goals').select('*').eq('student_id', studentId).order('created_at', { ascending: false }),
      supabase.from('evolution_goal_updates').select('id, goal_id, value, note, recorded_at').eq('student_id', studentId).order('recorded_at', { ascending: false }).limit(200),
    ]);
    setMeasurements((mRes.data ?? []) as Measurement[]); setPhases((pRes.data ?? []) as Phase[]); setGoals((gRes.data ?? []) as Goal[]); setGoalUpdates((uRes.data ?? []) as GoalUpdate[]);
    await loadPhotos(); setLoading(false);
  }, [studentId, loadPhotos]);
  useEffect(() => { void load(); }, [load]);

  const sortedAsc = useMemo(() => [...measurements].sort((a, b) => assessmentDate(a).localeCompare(assessmentDate(b))), [measurements]);
  const latest = measurements[0] ?? null;
  const previousWeight = measurements.slice(1).find((m) => m.weight_kg != null) ?? null;
  const activePhase = currentPhase(phases);
  const weightDelta = latest?.weight_kg != null && previousWeight?.weight_kg != null ? deltaLabel(latest.weight_kg, previousWeight.weight_kg, 'kg') : null;
  const latestHeight = measurements.find((m) => m.height_cm != null)?.height_cm ?? studentHeightCm;
  const chartMetricDef = EVOLUTION_CHART_METRICS.find((m) => m.key === chartMetric) ?? EVOLUTION_CHART_METRICS[0];
  const chartPoints = useMemo(() => filterMeasurementsByPeriod(sortedAsc, chartPeriod).map((m) => ({ date: m.measured_at, value: measurementMetric(m as unknown as Record<string, unknown>, chartMetricDef.key) })).filter((p): p is { date: string; value: number } => p.value != null), [sortedAsc, chartPeriod, chartMetricDef.key]);
  const comparePhotos = compareIds.map((id) => photos.find((p) => p.id === id)).filter((p): p is PhotoRow => Boolean(p));
  const compareReady = comparePhotos.length === 2 && comparePhotos[0].pose === comparePhotos[1].pose;
  const photosByAssessment = useMemo(() => { const map = new Map<string, number>(); for (const p of photos) if (p.assessment_id) map.set(p.assessment_id, (map.get(p.assessment_id) ?? 0) + 1); return map; }, [photos]);

  if (!canManage) return <div className="card"><EmptyState icon={Ruler} title="Sem permissão para ver a evolução" description="Seu perfil não possui a permissão “Ver evolução e progresso” para este aluno." /></div>;
  if (loading) return <div className="stack"><Skeleton height={110} /><Skeleton height={190} /><Skeleton height={150} /></div>;

  // ----------------------------- Avaliações -----------------------------
  const openAssessment = (measurement?: Measurement) => {
    setFormError(null); setEditingAssessment(measurement ?? null);
    if (measurement) {
      const next: Record<string, string> = { measured_at: measurement.measured_at.slice(0, 10) };
      for (const key of NUMERIC_KEYS) { const v = (measurement as unknown as Record<string, unknown>)[key]; next[key] = v == null ? '' : String(v); }
      for (const key of ASSESSMENT_TEXT_KEYS) { const v = (measurement as unknown as Record<string, unknown>)[key]; next[key] = v == null ? '' : String(v); }
      setAssessmentForm(next);
      setExtraRows(Object.entries(measurement.extra_measures ?? {}).map(([name, value]) => ({ name, value: String(value) })));
    } else {
      setAssessmentForm(emptyAssessment(latestHeight)); setExtraRows([]);
    }
    setAssessmentOpen(true);
  };

  const saveAssessment = async () => {
    if (!canManage) { setFormError('Sem permissão para salvar avaliações.'); return; }
    const measuredAt = assessmentForm.measured_at?.trim() || TODAY;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(measuredAt)) { setFormError('Informe a data no formato AAAA-MM-DD.'); return; }
    const payload: Record<string, unknown> = { measured_at: measuredAt };
    for (const key of NUMERIC_KEYS) {
      const parsed = numOrNull(assessmentForm[key]);
      if (assessmentForm[key]?.trim() && parsed == null) { setFormError('Revise os valores numéricos: use apenas números.'); return; }
      payload[key] = parsed;
    }
    for (const key of ASSESSMENT_TEXT_KEYS) payload[key] = assessmentForm[key]?.trim() || null;
    if (payload.weight_kg != null && (Number(payload.weight_kg) <= 20 || Number(payload.weight_kg) >= 400)) { setFormError('Informe um peso válido (entre 20 e 400 kg).'); return; }
    if (payload.body_fat_pct != null && (Number(payload.body_fat_pct) < 2 || Number(payload.body_fat_pct) > 70)) { setFormError('O percentual de gordura deve ficar entre 2% e 70%.'); return; }
    if (payload.height_cm != null && (Number(payload.height_cm) <= 50 || Number(payload.height_cm) >= 260)) { setFormError('Informe uma altura válida (entre 50 e 260 cm).'); return; }
    const extra: Record<string, number | string> = {}; for (const row of extraRows) { const name = row.name.trim(); if (!name) continue; extra[name] = numOrNull(row.value) ?? row.value.trim(); }
    payload.extra_measures = extra;
    setSaving(true); setFormError(null);
    try {
      if (editingAssessment) {
        const history = Array.isArray(editingAssessment.edit_history) ? editingAssessment.edit_history : [];
        const snapshot: Record<string, unknown> = { edited_at: new Date().toISOString(), edited_by: user?.id ?? null, edited_by_name: profile?.full_name ?? null, previous: { measured_at: editingAssessment.measured_at, weight_kg: editingAssessment.weight_kg, height_cm: editingAssessment.height_cm, body_fat_pct: editingAssessment.body_fat_pct, waist_cm: editingAssessment.waist_cm, abdomen_cm: editingAssessment.abdomen_cm, hip_cm: editingAssessment.hip_cm, chest_cm: editingAssessment.chest_cm, notes: editingAssessment.notes, objective: editingAssessment.objective } };
        payload.edit_history = [...history, snapshot]; payload.updated_by = user?.id ?? null;
        const { error } = await supabase.from('body_measurements').update(payload).eq('id', editingAssessment.id);
        if (error) throw error;
        toast('Avaliação corrigida. A versão anterior foi preservada no histórico de edições.', 'success');
      } else {
        const { error } = await supabase.from('body_measurements').insert({ ...payload, student_id: studentId, assessed_at: new Date().toISOString(), source: 'professional', status: assessmentForm.status === 'draft' ? 'draft' : 'final', professional_id: user?.id ?? null, professional_name: profile?.full_name ?? null });
        if (error) throw error;
        toast('Nova avaliação profissional registrada. As avaliações anteriores foram preservadas.', 'success');
      }
      setAssessmentOpen(false); setEditingAssessment(null); await load(); await onChanged?.();
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setSaving(false); }
  };

  // ----------------------------- Fases -----------------------------
  const openPhase = (phase?: Phase) => {
    setEditingPhase(phase ?? null);
    setPhaseForm(phase ? { name: phase.name, phase_type: phase.phase_type, status: phase.status, start_date: phase.start_date.slice(0, 10), expected_end_date: phase.expected_end_date?.slice(0, 10) ?? '', end_date: phase.end_date?.slice(0, 10) ?? '', initial_weight_kg: phase.initial_weight_kg == null ? '' : String(phase.initial_weight_kg), reference_weight_kg: phase.reference_weight_kg == null ? '' : String(phase.reference_weight_kg), target_weight_kg: phase.target_weight_kg == null ? '' : String(phase.target_weight_kg), goals: phase.goals ?? '', notes: phase.notes ?? '' } : { name: '', phase_type: 'bulking', status: 'active', start_date: TODAY, expected_end_date: '', end_date: '', initial_weight_kg: latest?.weight_kg != null ? String(latest.weight_kg) : '', reference_weight_kg: '', target_weight_kg: '', goals: '', notes: '' });
    setPhaseOpen(true);
  };
  const savePhase = async () => {
    if (!phaseForm.name.trim()) { toast('Informe um nome para a fase.', 'error'); return; }
    const payload = { student_id: studentId, created_by: user?.id ?? null, name: phaseForm.name.trim(), phase_type: phaseForm.phase_type, status: phaseForm.status, start_date: phaseForm.start_date, expected_end_date: phaseForm.expected_end_date || null, end_date: phaseForm.end_date || null, initial_weight_kg: numOrNull(phaseForm.initial_weight_kg), reference_weight_kg: numOrNull(phaseForm.reference_weight_kg), target_weight_kg: numOrNull(phaseForm.target_weight_kg), goals: phaseForm.goals.trim() || null, notes: phaseForm.notes.trim() || null };
    setSaving(true);
    try {
      const { error } = editingPhase ? await supabase.from('training_phases').update(payload).eq('id', editingPhase.id) : await supabase.from('training_phases').insert(payload);
      if (error) throw error;
      toast(editingPhase ? 'Fase atualizada.' : 'Fase cadastrada. O histórico anterior foi preservado.', 'success'); setPhaseOpen(false); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSaving(false); }
  };

  // ----------------------------- Metas -----------------------------
  const openGoal = (goal?: Goal) => {
    setEditingGoal(goal ?? null);
    setGoalForm(goal ? { metric: goal.metric, label: goal.label, unit: goal.unit ?? '', initial_value: goal.initial_value == null ? '' : String(goal.initial_value), target_value: String(goal.target_value), start_date: goal.start_date.slice(0, 10), due_date: goal.due_date?.slice(0, 10) ?? '', status: goal.status, notes: goal.notes ?? '' } : { metric: 'weight_kg', label: 'Peso', unit: 'kg', initial_value: latest?.weight_kg != null ? String(latest.weight_kg) : '', target_value: '', start_date: TODAY, due_date: '', status: 'active', notes: '' });
    setGoalOpen(true);
  };
  const saveGoal = async () => {
    if (!goalForm.label.trim() || numOrNull(goalForm.target_value) == null) { toast('Informe o nome e o valor desejado da meta.', 'error'); return; }
    const payload = { student_id: studentId, created_by: user?.id ?? null, metric: goalForm.metric, label: goalForm.label.trim(), unit: goalForm.unit.trim() || null, initial_value: numOrNull(goalForm.initial_value), target_value: Number(numOrNull(goalForm.target_value)), start_date: goalForm.start_date || TODAY, due_date: goalForm.due_date || null, status: goalForm.status, notes: goalForm.notes.trim() || null };
    setSaving(true);
    try {
      const { error } = editingGoal ? await supabase.from('evolution_goals').update(payload).eq('id', editingGoal.id) : await supabase.from('evolution_goals').insert(payload);
      if (error) throw error;
      toast(editingGoal ? 'Meta atualizada. O histórico de atualizações foi preservado.' : 'Meta cadastrada.', 'success'); setGoalOpen(false); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSaving(false); }
  };
  const saveGoalProgress = async () => {
    if (!progressGoal) return; const value = numOrNull(progressForm.value); if (value == null) { toast('Informe o valor medido.', 'error'); return; }
    setSaving(true);
    try {
      const { error } = await supabase.from('evolution_goal_updates').insert({ goal_id: progressGoal.id, student_id: studentId, value, note: progressForm.note.trim() || null, recorded_by: user?.id ?? null });
      if (error) throw error;
      toast('Atualização registrada no histórico da meta.', 'success'); setProgressGoal(null); setProgressForm({ value: '', note: '' }); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSaving(false); }
  };

  // ----------------------------- Fotos -----------------------------
  const uploadPhoto = async (file: File | undefined) => {
    if (!file || !user) return;
    setPhotoBusy(true);
    try {
      if (!file.type.startsWith('image/')) throw new Error('Selecione um arquivo de imagem (JPG, PNG ou WEBP).');
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${studentId}/${crypto.randomUUID()}.${ext}`;
      const { error: upError } = await supabase.storage.from('progress-photos').upload(path, file, { upsert: false, contentType: file.type || 'image/jpeg' });
      if (upError) throw upError;
      const { error: rowError } = await supabase.from('progress_photos').insert({ student_id: studentId, storage_path: path, taken_at: photoDate || TODAY, pose: photoPose, assessment_id: photoAssessmentId || null, uploaded_by: user.id });
      if (rowError) { await supabase.storage.from('progress-photos').remove([path]); throw rowError; }
      toast('Foto privada vinculada ao aluno. Fotos anteriores foram preservadas.', 'success'); await loadPhotos();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setPhotoBusy(false); }
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return; setDeleteBusy(true);
    try {
      if (deleteTarget.kind === 'phase') { const { error } = await supabase.from('training_phases').delete().eq('id', deleteTarget.id); if (error) throw error; }
      else if (deleteTarget.kind === 'goal') { const { error } = await supabase.from('evolution_goals').delete().eq('id', deleteTarget.id); if (error) throw error; }
      else { const photo = photos.find((p) => p.id === deleteTarget.id); if (photo) { await supabase.storage.from('progress-photos').remove([photo.storage_path]); } const { error } = await supabase.from('progress_photos').delete().eq('id', deleteTarget.id); if (error) throw error; setCompareIds((prev) => prev.filter((id) => id !== deleteTarget.id)); }
      toast('Registro excluído.', 'success'); setDeleteTarget(null); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setDeleteBusy(false); }
  };

  const toggleCompare = (id: string) => setCompareIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 2 ? [prev[1], id] : [...prev, id]);

  return (
    <div className="stack">
      {/* Resumo */}
      <div className="card">
        <div className="row-between" style={{ alignItems: 'flex-end' }}>
          <div>
            <h2 className="card-title">Avaliação e Evolução</h2>
            <p className="small muted">Histórico físico completo de {studentName} — avaliações com data/hora, composição, fases, metas e fotos privadas.</p>
            <div className="row" style={{ marginTop: 10 }}>
              <div className="kpi"><span className="kpi-value">{latest?.weight_kg != null ? formatNumber(latest.weight_kg, 1) : '—'}<span className="small muted" style={{ fontWeight: 600 }}> kg</span></span><span className="kpi-label">Último peso</span></div>
              <div className="kpi"><span className="kpi-value">{weightDelta ?? '—'}</span><span className="kpi-label">Variação vs anterior</span></div>
              <div className="kpi"><span className="kpi-value">{calcBmi(latest?.weight_kg, latestHeight) != null ? formatNumber(calcBmi(latest?.weight_kg, latestHeight), 1) : '—'}</span><span className="kpi-label">IMC atual</span></div>
              <div className="kpi"><span className="kpi-value">{measurements.length}</span><span className="kpi-label">Avaliações</span></div>
              <div className="kpi"><span className="kpi-value">{activePhase ? phaseTypeLabel(activePhase.phase_type) : '—'}</span><span className="kpi-label">Fase atual</span></div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              {latest ? <Badge tone={latest.source === 'professional' ? 'success' : 'neutral'}>{latest.source === 'professional' ? `Última profissional · ${formatDateTime(assessmentDate(latest))}` : `Última informada pelo aluno · ${formatDateTime(assessmentDate(latest))}`}</Badge> : <Badge tone="warning">Nenhuma avaliação registrada</Badge>}
              {latest?.objective ? <Badge tone="info">{latest.objective}</Badge> : null}
              {activePhase ? <Badge tone="primary">{activePhase.name}</Badge> : null}
            </div>
          </div>
          <div className="row">
            <Button icon={Plus} onClick={() => openAssessment()}>Nova avaliação</Button>
          </div>
        </div>
      </div>

      {/* Gráficos */}
      <div className="card stack">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <div><h2 className="card-title">Gráficos de evolução</h2><p className="small muted">Somente valores reais registrados nas avaliações; datas sem medição não viram zero.</p></div>
          <div className="row">
            <Select value={chartMetric} onChange={(e) => setChartMetric(e.target.value)} selectSize="sm" aria-label="Métrica do gráfico">{EVOLUTION_CHART_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</Select>
            <Select value={chartPeriod} onChange={(e) => setChartPeriod(e.target.value)} selectSize="sm" aria-label="Período do gráfico">{EVOLUTION_PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
          </div>
        </div>
        {chartPoints.length >= 2 ? (
          <>
            <EvolutionLineChart points={chartPoints} unit={chartMetricDef.unit} />
            <div className="row">
              <Badge tone="neutral">{chartPoints.length} avaliações no período</Badge>
              <Badge tone="info">Início {formatNumber(chartPoints[0].value, 1)} {chartMetricDef.unit}</Badge>
              <Badge tone="primary">Atual {formatNumber(chartPoints[chartPoints.length - 1].value, 1)} {chartMetricDef.unit}</Badge>
              {deltaLabel(chartPoints[chartPoints.length - 1].value, chartPoints[0].value, chartMetricDef.unit) ? <Badge tone="neutral">Variação {deltaLabel(chartPoints[chartPoints.length - 1].value, chartPoints[0].value, chartMetricDef.unit)}</Badge> : null}
            </div>
          </>
        ) : <EmptyState icon={Activity} title="Sem avaliações suficientes" description="Registre pelo menos duas avaliações com essa medida no período para gerar o gráfico." />}
      </div>

      {/* Linha do tempo */}
      <div className="card stack">
        <div className="card-header"><div><h2 className="card-title">Histórico de avaliações</h2><p className="small muted">Cada avaliação é um registro independente. Avaliações finalizadas não são alteradas silenciosamente: correções preservam a versão anterior.</p></div><Badge tone="info">{measurements.length} registro(s)</Badge></div>
        {measurements.length === 0 ? <EmptyState icon={Ruler} title="Nenhuma avaliação registrada" description="Crie a primeira avaliação profissional com data, medidas e composição corporal." action={<Button icon={Plus} size="sm" onClick={() => openAssessment()}>Nova avaliação</Button>} /> : measurements.map((m, index) => {
          const prev = measurements[index + 1] ?? null; const phase = phaseAtDate(phases, assessmentDate(m)); const delta = deltaLabel(m.weight_kg, prev?.weight_kg, 'kg');
          const expanded = expandedId === m.id; const entries = Object.entries(m.extra_measures ?? {});
          const measures = [...EVOLUTION_MEASURE_FIELDS, ...EVOLUTION_EXTRA_MEASURES].filter((f) => (m as unknown as Record<string, unknown>)[f.key] != null);
          return (
            <div key={m.id} className="card-subtle stack" style={{ gap: 8 }}>
              <div className="row-between">
                <div className="row">
                  <strong>{formatDate(assessmentDate(m), { day: '2-digit', month: 'short', year: 'numeric' })}</strong>
                  {m.assessed_at ? <span className="small muted">{formatDate(m.assessed_at, { hour: '2-digit', minute: '2-digit' })}</span> : null}
                  <Badge tone={m.source === 'professional' ? 'success' : 'neutral'}>{sourceLabel(m)}</Badge>
                  {m.status === 'draft' ? <Badge tone="warning">Rascunho</Badge> : null}
                  {phase ? <Badge tone="primary">{phase.name} · {phaseTypeLabel(phase.phase_type)}</Badge> : null}
                  {m.edit_history && m.edit_history.length ? <Badge tone="warning">{m.edit_history.length} correção(ões) registrada(s)</Badge> : null}
                  {(photosByAssessment.get(m.id) ?? 0) > 0 ? <Badge tone="info">{photosByAssessment.get(m.id)} foto(s)</Badge> : null}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Button variant="secondary" size="sm" onClick={() => setExpandedId(expanded ? null : m.id)}>{expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{expanded ? 'Ocultar' : 'Detalhes'}</Button>
                  <Button variant="secondary" size="sm" onClick={() => openAssessment(m)}>Editar</Button>
                </div>
              </div>
              <div className="row">
                {m.weight_kg != null ? <Badge tone="primary">Peso {formatNumber(m.weight_kg, 1)} kg</Badge> : null}
                {delta ? <Badge tone="info">{delta} vs anterior</Badge> : null}
                {m.body_fat_pct != null ? <Badge tone="warning">Gordura {formatNumber(m.body_fat_pct, 1)}%</Badge> : null}
                {m.muscle_mass_kg != null ? <Badge tone="success">Músculo {formatNumber(m.muscle_mass_kg, 1)} kg</Badge> : null}
                {m.waist_cm != null ? <Badge tone="neutral">Cintura {formatNumber(m.waist_cm, 1)} cm</Badge> : null}
                {m.abdomen_cm != null ? <Badge tone="neutral">Abdômen {formatNumber(m.abdomen_cm, 1)} cm</Badge> : null}
                {m.chest_cm != null ? <Badge tone="neutral">Peitoral {formatNumber(m.chest_cm, 1)} cm</Badge> : null}
              </div>
              {m.notes ? <div className="small secondary">{m.notes}</div> : null}
              {expanded ? (
                <div className="grid grid-2" style={{ gap: 8, borderTop: '1px solid var(--color-divider)', paddingTop: 10 }}>
                  <div className="card stack" style={{ gap: 4, padding: 12 }}>
                    <strong className="small">Medidas corporais (cm)</strong>
                    {measures.length === 0 ? <span className="small muted">Nenhuma medida registrada.</span> : measures.map((f) => <div key={f.key} className="row-between small"><span className="secondary">{f.label}</span><span className="strong">{formatNumber((m as unknown as Record<string, number>)[f.key], 1)}</span></div>)}
                    {entries.map(([name, value]) => <div key={name} className="row-between small"><span className="secondary">{name}</span><span className="strong">{typeof value === 'number' ? formatNumber(value, 1) : String(value)}</span></div>)}
                  </div>
                  <div className="card stack" style={{ gap: 4, padding: 12 }}>
                    <strong className="small">Composição corporal</strong>
                    {m.height_cm != null ? <div className="row-between small"><span className="secondary">Altura</span><span className="strong">{formatNumber(m.height_cm, 1)} cm</span></div> : null}
                    {calcBmi(m.weight_kg, m.height_cm) != null ? <div className="row-between small"><span className="secondary">IMC (indicador)</span><span className="strong">{formatNumber(calcBmi(m.weight_kg, m.height_cm), 1)}</span></div> : null}
                    {m.body_fat_pct != null ? <div className="row-between small"><span className="secondary">Gordura corporal</span><span className="strong">{formatNumber(m.body_fat_pct, 1)}%{m.body_fat_method ? ` · ${m.body_fat_method}` : ''}</span></div> : null}
                    {m.fat_mass_kg != null ? <div className="row-between small"><span className="secondary">Massa gorda</span><span className="strong">{formatNumber(m.fat_mass_kg, 1)} kg</span></div> : null}
                    {m.lean_mass_kg != null ? <div className="row-between small"><span className="secondary">Massa livre de gordura</span><span className="strong">{formatNumber(m.lean_mass_kg, 1)} kg</span></div> : null}
                    {m.muscle_mass_kg != null ? <div className="row-between small"><span className="secondary">Massa muscular estimada</span><span className="strong">{formatNumber(m.muscle_mass_kg, 1)} kg</span></div> : null}
                    {m.body_water_pct != null ? <div className="row-between small"><span className="secondary">Água corporal</span><span className="strong">{formatNumber(m.body_water_pct, 1)}%</span></div> : null}
                    {m.equipment_used ? <div className="small secondary">Equipamento: {m.equipment_used}</div> : null}
                    {m.technical_notes ? <div className="small muted">{m.technical_notes}</div> : null}
                    {m.objective ? <div className="small secondary">Objetivo: {m.objective}</div> : null}
                    {!m.weight_kg && !m.body_fat_pct && !m.muscle_mass_kg ? <span className="small muted">Nenhum dado de composição registrado.</span> : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Fases */}
      <div className="card stack">
        <div className="card-header">
          <div><h2 className="card-title">Fases de treinamento</h2><p className="small muted">Bulking, Cutting, Manutenção, Recomposição, Condicionamento ou personalizadas. Cada fase é preservada no histórico.</p></div>
          <Button variant="secondary" icon={Plus} onClick={() => openPhase()}>Nova fase</Button>
        </div>
        {phases.length === 0 ? <EmptyState icon={Flag} title="Nenhuma fase cadastrada" description="Defina o objetivo físico do aluno por período (ex.: Bulking de janeiro a março, Cutting de abril a junho)." action={<Button icon={Plus} size="sm" onClick={() => openPhase()}>Nova fase</Button>} /> : phases.map((phase) => {
          const inPhase = measurements.filter((m) => { const d = assessmentDate(m).slice(0, 10); return d >= phase.start_date.slice(0, 10) && (!phase.end_date || d <= phase.end_date.slice(0, 10)); });
          const weights = inPhase.filter((m) => m.weight_kg != null);
          const firstWeight = weights.length ? weights[weights.length - 1].weight_kg : phase.initial_weight_kg; const lastWeight = weights.length ? weights[0].weight_kg : null; const variation = deltaLabel(lastWeight, firstWeight, 'kg');
          return (
            <div key={phase.id} className="card-subtle stack" style={{ gap: 7 }}>
              <div className="row-between">
                <div className="row"><strong>{phase.name}</strong><Badge tone="primary">{phaseTypeLabel(phase.phase_type)}</Badge><Badge tone={phaseTone(phase.status)}>{phaseStatusLabel(phase.status)}</Badge><span className="small muted">{formatDate(phase.start_date)} → {phase.end_date ? formatDate(phase.end_date) : phase.expected_end_date ? `prev. ${formatDate(phase.expected_end_date)}` : 'em aberto'}</span></div>
                <div className="row" style={{ gap: 6 }}><Button variant="secondary" size="sm" onClick={() => openPhase(phase)}>Editar</Button><Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setDeleteTarget({ kind: 'phase', id: phase.id, label: phase.name })}>Excluir</Button></div>
              </div>
              {phase.goals ? <div className="small secondary">Objetivo: {phase.goals}</div> : null}
              <div className="row">
                {phase.initial_weight_kg != null ? <Badge tone="neutral">Inicial {formatNumber(phase.initial_weight_kg, 1)} kg</Badge> : null}
                {phase.reference_weight_kg != null ? <Badge tone="neutral">Referência {formatNumber(phase.reference_weight_kg, 1)} kg</Badge> : null}
                {phase.target_weight_kg != null ? <Badge tone="info">Meta {formatNumber(phase.target_weight_kg, 1)} kg</Badge> : null}
                {variation ? <Badge tone="info">Variação {variation}</Badge> : null}
                <Badge tone="neutral">{inPhase.length} avaliação(ões) no período</Badge>
              </div>
              {phase.notes ? <div className="small muted">{phase.notes}</div> : null}
            </div>
          );
        })}
      </div>

      {/* Metas */}
      <div className="card stack">
        <div className="card-header">
          <div><h2 className="card-title">Metas individuais</h2><p className="small muted">Valor inicial, valor desejado, prazo, responsável, status e histórico de atualizações. A leitura do resultado depende do contexto da fase.</p></div>
          <Button variant="secondary" icon={Plus} onClick={() => openGoal()}>Nova meta</Button>
        </div>
        {goals.length === 0 ? <EmptyState icon={Target} title="Nenhuma meta cadastrada" description="Cadastre metas de peso, circunferências ou composição corporal com prazo e acompanhe as atualizações." action={<Button icon={Plus} size="sm" onClick={() => openGoal()}>Nova meta</Button>} /> : goals.map((goal) => {
          const updates = goalUpdates.filter((u) => u.goal_id === goal.id);
          let current: number | null = null; for (const m of measurements) { if (goal.metric === 'custom') break; const v = measurementMetric(m as unknown as Record<string, unknown>, goal.metric); if (v != null) { current = v; break; } }
          const shown = updates.length ? updates[0].value : current; const initial = goal.initial_value ?? (updates.length ? updates[updates.length - 1].value : null);
          let pct = 0; if (shown != null && initial != null && Number(goal.target_value) !== Number(initial)) pct = (Number(shown) - Number(initial)) / (Number(goal.target_value) - Number(initial));
          pct = Math.max(0, Math.min(1, Number.isFinite(pct) ? pct : 0));
          const unit = goal.unit ?? GOAL_METRIC_OPTIONS.find((o) => o.value === goal.metric)?.unit ?? '';
          return (
            <div key={goal.id} className="card-subtle stack" style={{ gap: 7 }}>
              <div className="row-between">
                <div className="row"><strong>{goal.label}</strong><Badge tone={goalTone(goal.status)}>{goalStatusLabel(goal.status)}</Badge>{goal.due_date ? <span className="small muted">Prazo {formatDate(goal.due_date)}</span> : null}</div>
                <div className="row" style={{ gap: 6 }}><Button variant="secondary" size="sm" icon={CheckCircle2} onClick={() => { setProgressGoal(goal); setProgressForm({ value: shown != null ? String(shown) : '', note: '' }); }}>Registrar progresso</Button><Button variant="secondary" size="sm" onClick={() => openGoal(goal)}>Editar</Button><Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setDeleteTarget({ kind: 'goal', id: goal.id, label: goal.label })}>Excluir</Button></div>
              </div>
              <div className="row">
                {initial != null ? <Badge tone="neutral">Inicial {formatNumber(initial, 1)} {unit}</Badge> : null}
                <Badge tone="primary">Meta {formatNumber(goal.target_value, 1)} {unit}</Badge>
                {shown != null ? <Badge tone="info">Atual {formatNumber(shown, 1)} {unit}</Badge> : null}
                <Badge tone="neutral">{Math.round(pct * 100)}% do caminho</Badge>
                <Badge tone="neutral">Criada em {formatDate(goal.start_date)}</Badge>
              </div>
              <div className="progress-bar"><div className="progress-fill" style={{ width: `${Math.round(pct * 100)}%` }} /></div>
              {goal.notes ? <div className="small muted">{goal.notes}</div> : null}
              {updates.length ? <div className="stack" style={{ gap: 3 }}>{updates.slice(0, 5).map((u) => <div key={u.id} className="small secondary">{formatDateTime(u.recorded_at)} · <strong>{formatNumber(u.value, 1)} {unit}</strong>{u.note ? ` · ${u.note}` : ''}</div>)}</div> : null}
            </div>
          );
        })}
      </div>

      {/* Fotos */}
      <div className="card stack">
        <div className="card-header">
          <div><h2 className="card-title">Fotografias de evolução</h2><p className="small muted">Bucket privado (links assinados temporários). Acesso do aluno, da equipe vinculada com permissão e da proprietária. Fotos antigas nunca são substituídas.</p></div>
          <Badge tone="info">{photos.length} foto(s)</Badge>
        </div>
        <div className="card-subtle stack" style={{ gap: 10 }}>
          <div className="form-grid-3">
            <Field label="Posição"><Select value={photoPose} onChange={(e) => setPhotoPose(e.target.value)}>{PHOTO_POSES.map((pose) => <option key={pose} value={pose}>{pose}</option>)}</Select></Field>
            <Field label="Data da foto"><Input type="date" value={photoDate} onChange={(e) => setPhotoDate(e.target.value)} /></Field>
            <Field label="Vincular à avaliação"><Select value={photoAssessmentId} onChange={(e) => setPhotoAssessmentId(e.target.value)}><option value="">Sem vínculo</option>{measurements.slice(0, 20).map((m) => <option key={m.id} value={m.id}>{formatDate(assessmentDate(m), { day: '2-digit', month: '2-digit', year: 'numeric' })} · {sourceLabel(m)}</option>)}</Select></Field>
          </div>
          <Field label="Enviar foto privada" hint="JPG, PNG ou WEBP até 10 MB. A imagem é armazenada no bucket privado do aluno.">
            <Input type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy || !canManage} onChange={(e) => { const file = e.target.files?.[0]; void uploadPhoto(file); e.currentTarget.value = ''; }} />
          </Field>
          {photoBusy ? <span className="small muted">Enviando foto…</span> : null}
        </div>
        {comparePhotos.length > 0 ? (
          <div className="card-subtle stack" style={{ gap: 8 }}>
            <div className="row-between"><strong>Comparar fotos</strong><Button variant="secondary" size="sm" onClick={() => setCompareIds([])}>Limpar seleção</Button></div>
            {compareReady ? (
              <div className="grid grid-2" style={{ gap: 10 }}>
                {comparePhotos.map((p) => <div key={p.id} className="stack" style={{ gap: 4 }}>{p.url ? <img src={p.url} alt={`Foto ${p.pose ?? ''} de ${formatDate(p.taken_at)}`} style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', borderRadius: 12, background: 'var(--color-surface-variant)' }} /> : <div className="skeleton" style={{ aspectRatio: '4 / 5' }} />}<div className="small strong" style={{ textAlign: 'center' }}>{formatDate(p.taken_at)} · {p.pose}</div></div>)}
              </div>
            ) : <Notice tone="warning">Selecione duas fotos da mesma posição para comparar lado a lado.</Notice>}
          </div>
        ) : null}
        {photos.length === 0 ? <EmptyState icon={Camera} title="Nenhuma foto registrada" description="Envie fotos frontais, laterais, posteriores ou extras e vincule a uma avaliação." /> : (
          <div className="kit-gallery">
            {photos.map((p) => {
              const selected = compareIds.includes(p.id);
              const linked = p.assessment_id ? measurements.find((m) => m.id === p.assessment_id) : null;
              return (
                <div key={p.id} className="stack" style={{ gap: 6, padding: 8, borderRadius: 12, border: `2px solid ${selected ? 'var(--color-primary)' : 'var(--color-border)'}`, background: 'var(--color-surface)' }}>
                  {p.url ? <img src={p.url} alt={`Foto privada de ${formatDate(p.taken_at)}`} style={{ width: '100%', aspectRatio: '4 / 5', objectFit: 'cover', borderRadius: 9, background: 'var(--color-surface-variant)' }} /> : <div className="skeleton" style={{ aspectRatio: '4 / 5' }} />}
                  <div className="small strong">{formatDate(p.taken_at)}</div>
                  <div className="tiny muted">{p.pose || 'Registro'} · privado{linked ? ` · aval. ${formatDate(assessmentDate(linked), { day: '2-digit', month: '2-digit' })}` : ''}</div>
                  <div className="row" style={{ gap: 6 }}>
                    <Button variant={selected ? 'primary' : 'secondary'} size="sm" onClick={() => toggleCompare(p.id)}>{selected ? 'Selecionada' : 'Comparar'}</Button>
                    <Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setDeleteTarget({ kind: 'photo', id: p.id, label: `foto de ${formatDate(p.taken_at)}` })}>Excluir</Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal avaliação */}
      <Modal open={assessmentOpen} onClose={() => { if (!saving) setAssessmentOpen(false); }} size="xl" title={editingAssessment ? 'Corrigir avaliação' : 'Nova avaliação corporal'} description={editingAssessment ? 'A versão anterior será preservada no histórico de edições da avaliação.' : 'Registro profissional independente com data, hora e responsável. Avaliações anteriores nunca são substituídas.'} footer={<><Button variant="secondary" onClick={() => setAssessmentOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void saveAssessment()}>{editingAssessment ? 'Salvar correção' : 'Salvar avaliação'}</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div>
            <div className="card-title" style={{ marginBottom: 8 }}>Dados gerais</div>
            <div className="form-grid-3">
              <Field label="Data da avaliação" required><Input type="date" value={assessmentForm.measured_at} onChange={(e) => setAssessmentForm((p) => ({ ...p, measured_at: e.target.value }))} /></Field>
              <Field label="Peso (kg)"><Input inputMode="decimal" value={assessmentForm.weight_kg} onChange={(e) => setAssessmentForm((p) => ({ ...p, weight_kg: e.target.value }))} /></Field>
              <Field label="Altura (cm)"><Input inputMode="decimal" value={assessmentForm.height_cm} onChange={(e) => setAssessmentForm((p) => ({ ...p, height_cm: e.target.value }))} /></Field>
              {!editingAssessment ? <Field label="Status"><Select value={assessmentForm.status ?? 'final'} onChange={(e) => setAssessmentForm((p) => ({ ...p, status: e.target.value }))}><option value="final">Finalizada</option><option value="draft">Rascunho</option></Select></Field> : null}
              <Field label="Objetivo atual" className="span-2"><Input value={assessmentForm.objective} onChange={(e) => setAssessmentForm((p) => ({ ...p, objective: e.target.value }))} placeholder="Ex.: Bulking, redução de gordura, manutenção…" /></Field>
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>Responsável: {profile?.full_name ?? 'Profissional'} · IMC calculado automaticamente: {calcBmi(numOrNull(assessmentForm.weight_kg), numOrNull(assessmentForm.height_cm)) != null ? formatNumber(calcBmi(numOrNull(assessmentForm.weight_kg), numOrNull(assessmentForm.height_cm)), 1) : '—'} (indicador geral, não mede gordura).</div>
          </div>
          <div>
            <div className="card-title" style={{ marginBottom: 8 }}>Medidas corporais (cm)</div>
            <div className="form-grid-3">
              {[...EVOLUTION_MEASURE_FIELDS, ...EVOLUTION_EXTRA_MEASURES].map((f) => (
                <Field key={f.key} label={f.label}><Input inputMode="decimal" value={assessmentForm[f.key] ?? ''} onChange={(e) => setAssessmentForm((p) => ({ ...p, [f.key]: e.target.value }))} /></Field>
              ))}
            </div>
            {extraRows.map((row, index) => (
              <div key={index} className="row" style={{ marginTop: 8, alignItems: 'end' }}>
                <Field label="Medida adicional" className="grow"><Input value={row.name} onChange={(e) => setExtraRows((prev) => prev.map((r, i) => i === index ? { ...r, name: e.target.value } : r))} placeholder="Ex.: punho" /></Field>
                <Field label="Valor"><Input inputMode="decimal" value={row.value} onChange={(e) => setExtraRows((prev) => prev.map((r, i) => i === index ? { ...r, value: e.target.value } : r))} /></Field>
                <Button variant="danger-soft" icon={Trash2} onClick={() => setExtraRows((prev) => prev.filter((_, i) => i !== index))} aria-label="Remover medida adicional" />
              </div>
            ))}
            <Button variant="secondary" size="sm" icon={Plus} style={{ marginTop: 8 }} onClick={() => setExtraRows((prev) => [...prev, { name: '', value: '' }])}>Adicionar medida extra</Button>
          </div>
          <div>
            <div className="card-title" style={{ marginBottom: 8 }}>Composição corporal</div>
            <div className="form-grid-3">
              <Field label="Gordura corporal (%)"><Input inputMode="decimal" value={assessmentForm.body_fat_pct} onChange={(e) => setAssessmentForm((p) => ({ ...p, body_fat_pct: e.target.value }))} /></Field>
              <Field label="Método de avaliação"><Select value={assessmentForm.body_fat_method} onChange={(e) => setAssessmentForm((p) => ({ ...p, body_fat_method: e.target.value }))}><option value="">Não informado</option>{BODY_FAT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
              <Field label="Equipamento utilizado"><Input value={assessmentForm.equipment_used} onChange={(e) => setAssessmentForm((p) => ({ ...p, equipment_used: e.target.value }))} placeholder="Ex.: adipômetro, bioimpedância…" /></Field>
              <Field label="Massa gorda (kg)"><Input inputMode="decimal" value={assessmentForm.fat_mass_kg} onChange={(e) => setAssessmentForm((p) => ({ ...p, fat_mass_kg: e.target.value }))} /></Field>
              <Field label="Massa livre de gordura (kg)"><Input inputMode="decimal" value={assessmentForm.lean_mass_kg} onChange={(e) => setAssessmentForm((p) => ({ ...p, lean_mass_kg: e.target.value }))} /></Field>
              <Field label="Massa muscular estimada (kg)"><Input inputMode="decimal" value={assessmentForm.muscle_mass_kg} onChange={(e) => setAssessmentForm((p) => ({ ...p, muscle_mass_kg: e.target.value }))} /></Field>
              <Field label="Água corporal (%)"><Input inputMode="decimal" value={assessmentForm.body_water_pct} onChange={(e) => setAssessmentForm((p) => ({ ...p, body_water_pct: e.target.value }))} /></Field>
              <Field label="Observações" className="span-2"><Input value={assessmentForm.notes} onChange={(e) => setAssessmentForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
              <Field label="Observações técnicas" className="span-full"><Textarea rows={2} value={assessmentForm.technical_notes} onChange={(e) => setAssessmentForm((p) => ({ ...p, technical_notes: e.target.value }))} placeholder="Condições da medição, jejum, equipamento, etc." /></Field>
            </div>
          </div>
          <Notice tone="info">Registre composição apenas quando houver medição ou método adequado. Valores estimados não são tratados como medição direta; o app não calcula nem inventa resultados.</Notice>
        </div>
      </Modal>

      {/* Modal fase */}
      <Modal open={phaseOpen} onClose={() => { if (!saving) setPhaseOpen(false); }} size="lg" title={editingPhase ? 'Editar fase de treinamento' : 'Nova fase de treinamento'} description="Cada fase é preservada no histórico do aluno e relaciona as avaliações do período." footer={<><Button variant="secondary" onClick={() => setPhaseOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void savePhase()}>{editingPhase ? 'Salvar fase' : 'Cadastrar fase'}</Button></>}>
        <div className="stack">
          <div className="form-grid">
            <Field label="Nome da fase" required><Input value={phaseForm.name} onChange={(e) => setPhaseForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Bulking de verão" /></Field>
            <Field label="Tipo" required><Select value={phaseForm.phase_type} onChange={(e) => setPhaseForm((p) => ({ ...p, phase_type: e.target.value }))}>{PHASE_TYPES.map((pt) => <option key={pt.value} value={pt.value}>{pt.label} — {pt.description}</option>)}</Select></Field>
            <Field label="Status"><Select value={phaseForm.status} onChange={(e) => setPhaseForm((p) => ({ ...p, status: e.target.value }))}><option value="planned">Planejada</option><option value="active">Em andamento</option><option value="completed">Concluída</option><option value="interrupted">Interrompida</option></Select></Field>
            <Field label="Data de início" required><Input type="date" value={phaseForm.start_date} onChange={(e) => setPhaseForm((p) => ({ ...p, start_date: e.target.value }))} /></Field>
            <Field label="Término previsto"><Input type="date" value={phaseForm.expected_end_date} onChange={(e) => setPhaseForm((p) => ({ ...p, expected_end_date: e.target.value }))} /></Field>
            <Field label="Encerramento efetivo"><Input type="date" value={phaseForm.end_date} onChange={(e) => setPhaseForm((p) => ({ ...p, end_date: e.target.value }))} /></Field>
            <Field label="Peso inicial (kg)"><Input inputMode="decimal" value={phaseForm.initial_weight_kg} onChange={(e) => setPhaseForm((p) => ({ ...p, initial_weight_kg: e.target.value }))} /></Field>
            <Field label="Peso de referência (kg)"><Input inputMode="decimal" value={phaseForm.reference_weight_kg} onChange={(e) => setPhaseForm((p) => ({ ...p, reference_weight_kg: e.target.value }))} /></Field>
            <Field label="Meta de peso (kg)"><Input inputMode="decimal" value={phaseForm.target_weight_kg} onChange={(e) => setPhaseForm((p) => ({ ...p, target_weight_kg: e.target.value }))} /></Field>
          </div>
          <Field label="Objetivos da fase"><Textarea rows={2} value={phaseForm.goals} onChange={(e) => setPhaseForm((p) => ({ ...p, goals: e.target.value }))} placeholder="Ex.: ganhar massa muscular mantendo cintura estável" /></Field>
          <Field label="Observações do profissional"><Textarea rows={2} value={phaseForm.notes} onChange={(e) => setPhaseForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
          <Notice tone="info">Fases são exemplos de organização do acompanhamento definidos pelo profissional; o app não gera prescrições nem recomendações clínicas automáticas.</Notice>
        </div>
      </Modal>

      {/* Modal meta */}
      <Modal open={goalOpen} onClose={() => { if (!saving) setGoalOpen(false); }} size="lg" title={editingGoal ? 'Editar meta' : 'Nova meta individual'} description="A meta guarda valor inicial, valor desejado, prazo, status e histórico de atualizações." footer={<><Button variant="secondary" onClick={() => setGoalOpen(false)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void saveGoal()}>{editingGoal ? 'Salvar meta' : 'Cadastrar meta'}</Button></>}>
        <div className="stack">
          <div className="form-grid">
            <Field label="Métrica"><Select value={goalForm.metric} onChange={(e) => { const metric = e.target.value; const option = GOAL_METRIC_OPTIONS.find((o) => o.value === metric); setGoalForm((p) => ({ ...p, metric, label: metric === 'custom' ? p.label : option?.label ?? p.label, unit: metric === 'custom' ? p.unit : option?.unit ?? p.unit })); }}>{GOAL_METRIC_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
            <Field label="Nome da meta" required><Input value={goalForm.label} onChange={(e) => setGoalForm((p) => ({ ...p, label: e.target.value }))} placeholder="Ex.: Peso alvo, cintura…" /></Field>
            <Field label="Unidade"><Input value={goalForm.unit} onChange={(e) => setGoalForm((p) => ({ ...p, unit: e.target.value }))} placeholder="kg, cm, %…" /></Field>
            <Field label="Valor inicial"><Input inputMode="decimal" value={goalForm.initial_value} onChange={(e) => setGoalForm((p) => ({ ...p, initial_value: e.target.value }))} /></Field>
            <Field label="Valor desejado" required><Input inputMode="decimal" value={goalForm.target_value} onChange={(e) => setGoalForm((p) => ({ ...p, target_value: e.target.value }))} /></Field>
            <Field label="Data de criação"><Input type="date" value={goalForm.start_date} onChange={(e) => setGoalForm((p) => ({ ...p, start_date: e.target.value }))} /></Field>
            <Field label="Prazo"><Input type="date" value={goalForm.due_date} onChange={(e) => setGoalForm((p) => ({ ...p, due_date: e.target.value }))} /></Field>
            <Field label="Status"><Select value={goalForm.status} onChange={(e) => setGoalForm((p) => ({ ...p, status: e.target.value }))}><option value="active">Ativa</option><option value="achieved">Atingida</option><option value="missed">Não atingida</option><option value="cancelled">Cancelada</option></Select></Field>
          </div>
          <Field label="Observações"><Textarea rows={2} value={goalForm.notes} onChange={(e) => setGoalForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
        </div>
      </Modal>

      {/* Modal progresso da meta */}
      <Modal open={Boolean(progressGoal)} onClose={() => { if (!saving) setProgressGoal(null); }} title={`Registrar progresso · ${progressGoal?.label ?? ''}`} description="O valor entra no histórico de atualizações da meta. Não classifica automaticamente como positivo ou negativo." footer={<><Button variant="secondary" onClick={() => setProgressGoal(null)} disabled={saving}>Cancelar</Button><Button loading={saving} onClick={() => void saveGoalProgress()}>Salvar atualização</Button></>}>
        <div className="stack">
          <Field label={`Valor medido (${progressGoal?.unit ?? GOAL_METRIC_OPTIONS.find((o) => o.value === progressGoal?.metric)?.unit ?? ''})`} required><Input inputMode="decimal" value={progressForm.value} onChange={(e) => setProgressForm((p) => ({ ...p, value: e.target.value }))} /></Field>
          <Field label="Observação"><Input value={progressForm.note} onChange={(e) => setProgressForm((p) => ({ ...p, note: e.target.value }))} /></Field>
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={confirmDelete} loading={deleteBusy} title="Excluir registro" confirmLabel="Excluir" message={<>Excluir <strong>{deleteTarget?.label}</strong>? Esta ação remove o registro selecionado. As avaliações corporais e o histórico de evolução não serão apagados.</>} />
    </div>
  );
}
