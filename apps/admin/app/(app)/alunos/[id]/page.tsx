'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Activity, Archive, ArrowLeft, CalendarDays, CalendarPlus, CheckCircle2, ClipboardList, Dumbbell, HeartPulse, Pause, Play, RefreshCw, Ruler, ShieldAlert, Trash2, UserX } from 'lucide-react';
import { ACCOUNT_STATUS_LABELS, ASSIGNMENT_STATUS_LABELS, GOAL_LABELS, ROLE_LABELS, SESSION_STATUS_LABELS, formatDate, formatDateTime, formatDuration, formatKg, initials } from '@vetor/core';
import type { Profile } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Skeleton, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { setAccountStatus } from '@/lib/admin-api';
import { loadProgram } from '@/lib/programs';

interface Assignment { id: string; program_id: string; program_version_id: string; pending_version_id: string | null; student_id: string; status: string; update_policy: string; start_date: string | null; end_date: string | null; assigned_at: string; activated_at: string | null; notes: string | null; revoked_at: string | null; program?: { name: string } | null; version?: { version_no: number; duration_weeks: number; frequency_per_week: number } | null; pending_version?: { version_no: number } | null; }
interface Session { id: string; started_at: string; status: string; day_title: string | null; active_seconds: number; perceived_effort: number | null; program_day_id?: string | null; }
interface PlannedDay { id: string; microcycleId: string; weekNumber: number; weekday: number | null; scheduledDate: string | null; label: string; title: string; focus: string | null; estimatedDuration: number | null; dateISO: string | null; }
interface PlannedExercise { id: string; name: string; sets: number; repsMin: number; repsMax: number; restSec: number; }
interface ProgramSchedule { versionId: string; days: PlannedDay[]; exercisesByDay: Record<string, PlannedExercise[]>; }
interface AssignPreview { versionNo: number; weeks: number; frequency: number; days: Array<{ label: string; title: string; focus: string; exercises: string[] }>; }

function pad2(value: number): string { return String(value).padStart(2, '0'); }
function isoOf(date: Date): string { return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`; }
function parseISO(iso: string): Date { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); }
function addDaysISO(iso: string, days: number): string { const d = parseISO(iso); d.setDate(d.getDate() + days); return isoOf(d); }
function mondayOfISO(iso: string): string { const d = parseISO(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoOf(d); }
function dateForDay(day: { scheduledDate: string | null; weekday: number | null }, weekNumber: number, startDate: string | null): string | null {
  if (day.scheduledDate) return day.scheduledDate;
  if (!startDate || day.weekday == null || day.weekday < 0 || day.weekday > 6) return null;
  return addDaysISO(mondayOfISO(startDate), Math.max(0, weekNumber - 1) * 7 + day.weekday);
}
interface Measurement { id: string; measured_at: string; weight_kg: number | null; body_fat_pct: number | null; waist_cm: number | null; abdomen_cm: number | null; hip_cm: number | null; arm_right_cm: number | null; thigh_right_cm: number | null; notes: string | null; }
interface PR { id: string; record_type: string; value: number; weight_kg: number | null; reps: number | null; achieved_at: string; exercise?: { name: string } | null; }
interface Cardio { id: string; modality: string; duration_sec: number; performed_at: string; calories_est: number | null; distance_m: number | null; }
interface ProgramOption { id: string; name: string; status: string; current_version_id: string | null; current_version?: { id: string; version_no: number } | null; versions?: Array<{ id: string; version_no: number; status: string; duration_weeks: number }>; }

const ANAMNESIS_LABELS: Array<[string, string]> = [['goal', 'Objetivo'], ['experience', 'Experiência'], ['days_per_week', 'Dias disponíveis por semana'], ['session_minutes', 'Duração desejada da sessão (min)'], ['equipment_access', 'Equipamentos disponíveis'], ['preferences', 'Preferências'], ['restrictions', 'Restrições informadas'], ['injury_history', 'Histórico de lesões informado'], ['avoid_exercises', 'Exercícios que deseja evitar'], ['notes', 'Observações']];

export default function StudentDetailPage() {
  const params = useParams<{ id: string }>(); const studentId = params?.id ?? '';
  const { isOwner, can, profile: me } = useAuth(); const { toast } = useToast();
  const canManage = isOwner || can('can_manage_students') || can('can_create_programs') || can('can_edit_programs');
  const canViewProgram = isOwner || can('can_view_progress');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]); const [sessions, setSessions] = useState<Session[]>([]); const [measurements, setMeasurements] = useState<Measurement[]>([]); const [prs, setPrs] = useState<PR[]>([]); const [cardio, setCardio] = useState<Cardio[]>([]);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [schedule, setSchedule] = useState<ProgramSchedule | null>(null); const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [calendarCursor, setCalendarCursor] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() }; });
  const [calendarSelected, setCalendarSelected] = useState<string | null>(isoOf(new Date()));
  const [loading, setLoading] = useState(true); const [tab, setTab] = useState<'overview' | 'schedule' | 'plans' | 'history' | 'progress'>('overview'); const [loadError, setLoadError] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState(false); const [assignBusy, setAssignBusy] = useState(false); const [assignError, setAssignError] = useState<string | null>(null);
  const [assignForm, setAssignForm] = useState({ programId: '', versionId: '', updatePolicy: 'immediate', startDate: new Date().toISOString().slice(0, 10), endDate: '', notes: '' });
  const [preview, setPreview] = useState<AssignPreview | null>(null); const [previewLoading, setPreviewLoading] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Assignment | null>(null); const [revokeBusy, setRevokeBusy] = useState(false); const [statusTarget, setStatusTarget] = useState<'suspended' | 'active' | 'archived' | null>(null); const [statusReason, setStatusReason] = useState(''); const [statusBusy, setStatusBusy] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<{ assignment: Assignment; next: 'paused' | 'active' | 'completed' } | null>(null); const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const loadSchedule = useCallback(async (assignment: Assignment): Promise<ProgramSchedule | null> => {
    const versionId = assignment.program_version_id;
    const { data: micros, error: microError } = await supabase.from('training_microcycles').select('id, week_number').eq('version_id', versionId).order('week_number');
    if (microError) throw microError;
    const microRows = (micros ?? []) as Array<{ id: string; week_number: number }>;
    if (!microRows.length) return { versionId, days: [], exercisesByDay: {} };
    const weekMap = new Map(microRows.map((m) => [m.id, Number(m.week_number)]));
    const { data: dayRows, error: dayError } = await supabase.from('workout_program_days').select('id, microcycle_id, weekday, scheduled_date, label, title, focus, estimated_duration_min').in('microcycle_id', microRows.map((m) => m.id)).order('position');
    if (dayError) throw dayError;
    const days = ((dayRows ?? []) as Array<Record<string, unknown>>).map((d) => {
      const base = { scheduledDate: (d.scheduled_date as string | null) ?? null, weekday: d.weekday == null ? null : Number(d.weekday) };
      const weekNumber = weekMap.get(d.microcycle_id as string) ?? 1;
      return { id: d.id as string, microcycleId: d.microcycle_id as string, weekNumber, weekday: base.weekday, scheduledDate: base.scheduledDate, label: String(d.label ?? 'A'), title: String(d.title ?? 'Treino'), focus: (d.focus as string | null) ?? null, estimatedDuration: d.estimated_duration_min == null ? null : Number(d.estimated_duration_min), dateISO: dateForDay(base, weekNumber, assignment.start_date) };
    }).sort((a, b) => (a.dateISO ?? '9999').localeCompare(b.dateISO ?? '9999') || a.weekNumber - b.weekNumber || a.label.localeCompare(b.label));
    if (!days.length) return { versionId, days: [], exercisesByDay: {} };
    const { data: blockRows, error: blockError } = await supabase.from('workout_program_blocks').select('id, day_id').in('day_id', days.map((d) => d.id));
    if (blockError) throw blockError;
    const blocks = (blockRows ?? []) as Array<{ id: string; day_id: string }>;
    if (!blocks.length) return { versionId, days, exercisesByDay: {} };
    const { data: exRows, error: exError } = await supabase.from('workout_program_exercises').select('id, block_id, exercise_id, sets, reps_min, reps_max, rest_sec, exercise:exercises!workout_program_exercises_exercise_id_fkey(name)').in('block_id', blocks.map((b) => b.id)).order('position');
    if (exError) throw exError;
    const blockDay = new Map(blocks.map((b) => [b.id, b.day_id]));
    const exercisesByDay: Record<string, PlannedExercise[]> = {};
    for (const row of (exRows ?? []) as unknown as Array<Record<string, any>>) {
      const dayId = blockDay.get(row.block_id as string); if (!dayId) continue;
      const list = exercisesByDay[dayId] ?? [];
      list.push({ id: row.id as string, name: String(row.exercise?.name ?? 'Exercício'), sets: Number(row.sets ?? 3), repsMin: Number(row.reps_min ?? 8), repsMax: Number(row.reps_max ?? 12), restSec: Number(row.rest_sec ?? 60) });
      exercisesByDay[dayId] = list;
    }
    return { versionId, days, exercisesByDay };
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const [pRes, aRes, sRes, mRes, prRes, cRes, progRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', studentId).single(),
        supabase.from('training_assignments').select('*, program:workout_programs!training_assignments_program_id_fkey(name), version:workout_program_versions!training_assignments_program_version_id_fkey(version_no, duration_weeks, frequency_per_week), pending_version:workout_program_versions!training_assignments_pending_version_id_fkey(version_no)').eq('student_id', studentId).order('assigned_at', { ascending: false }),
        supabase.from('workout_sessions').select('id, started_at, status, day_title, active_seconds, perceived_effort, program_day_id').eq('student_id', studentId).order('started_at', { ascending: false }).limit(80),
        supabase.from('body_measurements').select('*').eq('student_id', studentId).order('measured_at', { ascending: false }).limit(60),
        supabase.from('personal_records').select('id, record_type, value, weight_kg, reps, achieved_at, exercise:exercises!personal_records_exercise_id_fkey(name)').eq('student_id', studentId).eq('is_current', true).order('achieved_at', { ascending: false }).limit(30),
        supabase.from('cardio_sessions').select('id, modality, duration_sec, performed_at, calories_est, distance_m').eq('student_id', studentId).order('performed_at', { ascending: false }).limit(30),
        supabase.from('workout_programs').select('id, name, status, current_version_id, current_version:workout_program_versions!workout_programs_current_version_fk(id, version_no), versions:workout_program_versions!workout_program_versions_program_id_fkey(id, version_no, status, duration_weeks)').neq('status', 'archived').order('name'),
      ]);
      if (pRes.error) throw pRes.error;
      const assignmentRows = (aRes.data ?? []) as unknown as Assignment[];
      setProfile(pRes.data as Profile); setAssignments(assignmentRows); setSessions((sRes.data ?? []) as Session[]); setMeasurements((mRes.data ?? []) as Measurement[]); setPrs((prRes.data ?? []) as unknown as PR[]); setCardio((cRes.data ?? []) as Cardio[]);
      setPrograms((progRes.data ?? []) as unknown as ProgramOption[]);
      const current = assignmentRows.find((a) => a.status === 'active') ?? assignmentRows.find((a) => a.status === 'paused');
      if (current && canViewProgram) {
        try { setSchedule(await loadSchedule(current)); setScheduleError(null); }
        catch { setSchedule(null); setScheduleError('Não foi possível carregar a programação atual. Verifique se o treino ainda está publicado e se você tem a permissão “Ver evolução e progresso”.'); }
      } else { setSchedule(null); setScheduleError(null); }
    } catch (e) { setLoadError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [studentId, canViewProgram, loadSchedule]);
  useEffect(() => { if (studentId) void load(); }, [studentId, load]);

  const openAssign = () => { setAssignForm({ programId: '', versionId: '', updatePolicy: 'immediate', startDate: new Date().toISOString().slice(0, 10), endDate: '', notes: '' }); setAssignError(null); setPreview(null); setAssignOpen(true); };
  const selectedProgram = useMemo(() => programs.find((p) => p.id === assignForm.programId), [programs, assignForm.programId]);
  const publishedVersions = useMemo(() => (selectedProgram?.versions ?? []).filter((v) => v.status === 'published' || v.id === selectedProgram?.current_version_id), [selectedProgram]);
  const loadPreview = useCallback(async (programId: string) => {
    if (!programId) { setPreview(null); return; }
    setPreviewLoading(true);
    try {
      const { payload, version } = await loadProgram(programId);
      const firstWeek = payload.microcycles.find((w) => w.week_number === 1) ?? payload.microcycles[0];
      const ids = [...new Set((firstWeek?.days ?? []).flatMap((d) => d.blocks.flatMap((b) => b.exercises.map((e) => e.exercise_id))).filter(Boolean))];
      const nameMap = new Map<string, string>();
      if (ids.length) { const { data } = await supabase.from('exercises').select('id, name').in('id', ids); for (const row of (data ?? []) as Array<{ id: string; name: string }>) nameMap.set(row.id, row.name); }
      setPreview({
        versionNo: version.version_no, weeks: payload.microcycles.length, frequency: version.frequency_per_week,
        days: (firstWeek?.days ?? []).map((d) => ({ label: d.label, title: d.title, focus: d.focus ?? '', exercises: d.blocks.flatMap((b) => b.exercises).map((e) => `${nameMap.get(e.exercise_id) ?? 'Exercício'} (${e.sets}×${e.reps_min === e.reps_max ? e.reps_min : `${e.reps_min}-${e.reps_max}`})`) })),
      });
    } catch { setPreview(null); } finally { setPreviewLoading(false); }
  }, []);
  const selectProgram = (id: string) => { const p = programs.find((x) => x.id === id); const v = p?.versions?.find((x) => x.status === 'published') ?? p?.versions?.find((x) => x.id === p.current_version_id); setAssignForm((prev) => ({ ...prev, programId: id, versionId: v?.id ?? '' })); void loadPreview(id); };

  const assign = async () => {
    if (!assignForm.programId || !assignForm.versionId) { setAssignError('Selecione um treino e uma versão publicada.'); return; }
    if (assignForm.endDate && assignForm.endDate < assignForm.startDate) { setAssignError('A data final deve ser posterior à data inicial.'); return; }
    setAssignBusy(true); setAssignError(null);
    try {
      const { error } = await supabase.from('training_assignments').insert({ program_id: assignForm.programId, program_version_id: assignForm.versionId, student_id: studentId, created_by: me?.id ?? null, status: 'active', update_policy: assignForm.updatePolicy, start_date: assignForm.startDate || null, end_date: assignForm.endDate || null, notes: assignForm.notes.trim() || null });
      if (error) throw error;
      toast('Treino atribuído ao aluno. O planejamento anterior ativo foi substituído, mas o histórico foi preservado.', 'success'); setAssignOpen(false); await load();
    } catch (e) { setAssignError(formatSupabaseError(e)); } finally { setAssignBusy(false); }
  };
  const revoke = async () => {
    if (!revokeTarget) return; setRevokeBusy(true);
    try { const { error } = await supabase.rpc('revoke_training_assignment', { p_assignment_id: revokeTarget.id, p_reason: 'Acesso revogado pela equipe.' }); if (error) throw error; toast('Atribuição revogada. O histórico de sessões permanece preservado.', 'success'); setRevokeTarget(null); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setRevokeBusy(false); }
  };
  const changeStatus = async () => {
    if (!statusTarget) return; setStatusBusy(true);
    try { await setAccountStatus(studentId, statusTarget, statusReason.trim() || null); toast('Status da conta atualizado e acesso sincronizado.', 'success'); setStatusTarget(null); setStatusReason(''); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setStatusBusy(false); }
  };
  const changeLifecycle = async () => {
    if (!lifecycleTarget) return; setLifecycleBusy(true);
    try {
      const { data: updated, error } = await supabase.from('training_assignments').update({ status: lifecycleTarget.next }).eq('id', lifecycleTarget.assignment.id).select('id');
      if (error) throw error;
      if (!updated?.length) throw new Error('Não foi possível atualizar o planejamento. Verifique suas permissões.');
      toast(lifecycleTarget.next === 'paused' ? 'Planejamento pausado. O aluno não verá o treino enquanto estiver pausado.' : lifecycleTarget.next === 'completed' ? 'Planejamento encerrado. O histórico de sessões foi preservado.' : 'Planejamento retomado e ativo para o aluno.', 'success');
      setLifecycleTarget(null); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLifecycleBusy(false); }
  };

  if (loading) return <div className="stack"><PageHeader title="Aluno" subtitle="Carregando dados…" /><div className="card"><div className="skeleton" style={{ height: 160 }} /></div></div>;
  if (loadError || !profile) return <div className="stack"><PageHeader title="Aluno" /><Notice tone="error">{loadError ?? 'Aluno não encontrado ou acesso não autorizado.'}</Notice><Link href="/alunos" className="btn btn-secondary" style={{ justifySelf: 'start' }}><ArrowLeft size={16} /> Voltar</Link></div>;

  const activeAssignment = assignments.find((a) => a.status === 'active');
  const currentAssignment = activeAssignment ?? assignments.find((a) => a.status === 'paused');
  const completed = sessions.filter((s) => s.status === 'completed');
  const totalSeconds = completed.reduce((sum, s) => sum + (s.active_seconds ?? 0), 0);
  const latestMeasurement = measurements[0];
  const anamnesis = (profile.anamnesis ?? {}) as Record<string, unknown>;
  const todayIso = isoOf(new Date());
  const scheduleDays = schedule?.days ?? [];
  const hasDayIds = sessions.some((s) => Boolean(s.program_day_id));
  const isDayDone = (day: PlannedDay) => completed.some((s) => s.program_day_id === day.id || (!hasDayIds && Boolean(day.dateISO) && isoOf(new Date(s.started_at)) === day.dateISO));
  const completedPlanned = scheduleDays.filter(isDayDone).length;
  const pendingPlanned = scheduleDays.filter((d) => !isDayDone(d) && Boolean(d.dateISO) && (d.dateISO as string) < todayIso).length;
  const daysByDate = new Map<string, PlannedDay[]>();
  for (const day of scheduleDays) if (day.dateISO) { const list = daysByDate.get(day.dateISO) ?? []; list.push(day); daysByDate.set(day.dateISO, list); }
  const calendarFirst = new Date(calendarCursor.year, calendarCursor.month, 1);
  const calendarOffset = calendarFirst.getDay();
  const calendarDaysInMonth = new Date(calendarCursor.year, calendarCursor.month + 1, 0).getDate();
  const calendarCells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
  for (let i = 0; i < calendarOffset; i += 1) { const d = new Date(calendarCursor.year, calendarCursor.month, 1 - (calendarOffset - i)); calendarCells.push({ iso: isoOf(d), day: d.getDate(), inMonth: false }); }
  for (let d = 1; d <= calendarDaysInMonth; d += 1) calendarCells.push({ iso: isoOf(new Date(calendarCursor.year, calendarCursor.month, d)), day: d, inMonth: true });
  while (calendarCells.length % 7 !== 0) { const last = calendarCells[calendarCells.length - 1]!.iso; const d = parseISO(addDaysISO(last, 1)); calendarCells.push({ iso: isoOf(d), day: d.getDate(), inMonth: false }); }
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(calendarFirst);
  const selectedDayList = calendarSelected ? daysByDate.get(calendarSelected) ?? [] : [];
  const shiftCalendar = (delta: number) => setCalendarCursor((prev) => { const d = new Date(prev.year, prev.month + delta, 1); return { year: d.getFullYear(), month: d.getMonth() }; });
  const dayStatusLabel = (day: PlannedDay) => isDayDone(day) ? 'Concluído' : day.dateISO && day.dateISO < todayIso ? 'Pendente' : day.dateISO === todayIso ? 'Hoje' : day.dateISO ? 'Programado' : 'Sem data';
  const dayStatusTone = (day: PlannedDay) => isDayDone(day) ? 'success' : day.dateISO && day.dateISO < todayIso ? 'warning' : day.dateISO === todayIso ? 'primary' : 'info';

  return (
    <div className="stack">
      <PageHeader title={profile.full_name} subtitle={`${ROLE_LABELS.student} · desde ${formatDate(profile.created_at)} · ${profile.email ?? 'sem e-mail'}`}
        actions={<>
          <Link href="/alunos" className="btn btn-secondary"><ArrowLeft size={16} /> Voltar</Link>
          {canManage ? <Button icon={CalendarPlus} onClick={openAssign}>Atribuir treino</Button> : null}
          {isOwner && profile.status !== 'active' ? <Button variant="secondary" icon={RefreshCw} onClick={() => { setStatusTarget('active'); setStatusReason(''); }}>Reativar</Button> : null}
          {isOwner && profile.status === 'active' ? <Button variant="secondary" icon={UserX} onClick={() => { setStatusTarget('suspended'); setStatusReason(''); }}>Suspender</Button> : null}
          {isOwner && profile.status !== 'archived' ? <Button variant="secondary" icon={Archive} onClick={() => { setStatusTarget('archived'); setStatusReason(''); }}>Arquivar</Button> : null}
        </>} />

      <div className="card">
        <div className="row-between">
          <div className="row" style={{ gap: 14 }}>
            <span className="avatar" style={{ width: 58, height: 58, fontSize: 19 }}>{initials(profile.full_name)}</span>
            <div><div className="row"><h2 style={{ fontSize: 20 }}>{profile.full_name}</h2><Badge tone={statusTone(profile.status)}>{ACCOUNT_STATUS_LABELS[profile.status]}</Badge>{profile.onboarding_completed ? <Badge tone="info">Anamnese preenchida</Badge> : <Badge tone="warning">Anamnese pendente</Badge>}</div><div className="small secondary" style={{ marginTop: 4 }}>{profile.email}{profile.phone ? ` · ${profile.phone}` : ''}{profile.city ? ` · ${profile.city}` : ''}</div></div>
          </div>
          <div className="kpi-row">
            <div className="kpi"><span className="kpi-value">{completed.length}</span><span className="kpi-label">Treinos concluídos</span></div>
            <div className="kpi"><span className="kpi-value">{formatDuration(totalSeconds)}</span><span className="kpi-label">Tempo treinado</span></div>
            <div className="kpi"><span className="kpi-value">{prs.length}</span><span className="kpi-label">Recordes atuais</span></div>
            <div className="kpi"><span className="kpi-value">{latestMeasurement?.weight_kg ? formatKg(latestMeasurement.weight_kg) : '—'}</span><span className="kpi-label">Último peso</span></div>
          </div>
        </div>
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Visão geral', icon: ShieldAlert }, { id: 'schedule', label: 'Programação e calendário', icon: CalendarDays, count: scheduleDays.length }, { id: 'plans', label: 'Treinos', icon: ClipboardList, count: assignments.length }, { id: 'history', label: 'Histórico', icon: Activity, count: sessions.length + cardio.length }, { id: 'progress', label: 'Evolução', icon: Ruler, count: measurements.length }]} />

      {tab === 'overview' ? (
        <div className="split">
          <div className="card stack">
            <div className="card-header"><div><h2 className="card-title">Anamnese e perfil</h2><p className="small muted">Informações fornecidas pelo aluno — não constituem diagnóstico médico.</p></div></div>
            {profile.onboarding_completed ? <div className="grid grid-2">{ANAMNESIS_LABELS.map(([key, label]) => <div key={key} className="card-subtle"><div className="tiny muted strong" style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div><div style={{ marginTop: 4 }}>{typeof anamnesis[key] === 'string' && String(anamnesis[key]).trim() ? String(anamnesis[key]) : key === 'goal' && anamnesis[key] ? (GOAL_LABELS[String(anamnesis[key])] ?? String(anamnesis[key])) : 'Não informado'}</div></div>)}</div> : <EmptyState icon={ShieldAlert} title="Anamnese ainda não preenchida" description="O aluno responde à anamnese no primeiro acesso ao aplicativo. Os dados aparecerão aqui para orientar o planejamento." />}
          </div>
          <div className="stack">
            <div className="card stack"><h2 className="card-title">Dados físicos</h2><div className="builder-meta-row"><span className="secondary">Altura</span><strong>{profile.height_cm ? `${profile.height_cm} cm` : '—'}</strong></div><div className="builder-meta-row"><span className="secondary">Data de nascimento</span><strong>{profile.birth_date ? formatDate(profile.birth_date) : '—'}</strong></div><div className="builder-meta-row"><span className="secondary">Sexo biológico</span><strong>{profile.biological_sex || '—'}</strong></div><div className="builder-meta-row"><span className="secondary">Conta criada em</span><strong>{formatDate(profile.created_at)}</strong></div></div>
            <div className="card stack"><h2 className="card-title">Situação atual</h2>{profile.status === 'suspended' ? <Notice tone="warning">Conta suspensa{profile.suspension_reason ? `: ${profile.suspension_reason}` : '.'}</Notice> : profile.status === 'archived' ? <Notice tone="warning">Conta arquivada (exclusão lógica).</Notice> : null}{activeAssignment ? <div className="card-subtle"><Badge tone="success">Treino ativo</Badge><div className="strong" style={{ marginTop: 6 }}>{activeAssignment.program?.name}</div><div className="small muted">Versão {activeAssignment.version?.version_no} · {activeAssignment.start_date ? `início ${formatDate(activeAssignment.start_date)}` : 'sem data de início'}{activeAssignment.end_date ? ` · validade ${formatDate(activeAssignment.end_date)}` : ''}</div></div> : <EmptyState icon={ClipboardList} title="Sem treino ativo" description="Atribua um treino publicado para liberar a aba Meu Treino." action={canManage ? <Button icon={CalendarPlus} size="sm" onClick={openAssign}>Atribuir treino</Button> : undefined} />}</div>
          </div>
        </div>
      ) : null}

      {tab === 'schedule' ? (
        <div className="stack">
          {!canViewProgram ? <div className="card"><EmptyState icon={ShieldAlert} title="Sem permissão para ver a programação" description="Seu perfil não possui a permissão “Ver evolução e progresso”. Solicite à proprietária para acompanhar calendário e exercícios atribuídos." /></div> : scheduleError ? <Notice tone="error">{scheduleError}</Notice> : !currentAssignment ? <div className="card"><EmptyState icon={CalendarDays} title="Nenhum planejamento em andamento" description="Atribua um treino publicado para o aluno para visualizar o calendário e os exercícios atribuídos." action={canManage ? <Button icon={CalendarPlus} onClick={openAssign}>Atribuir treino</Button> : undefined} /></div> : (
            <>
              <div className="card">
                <div className="card-header">
                  <div><h2 className="card-title">Calendário do treino atual</h2><p className="small muted">{currentAssignment.program?.name ?? 'Treino'} · versão {currentAssignment.version?.version_no} · {scheduleDays.length} dia(s) programado(s)</p></div>
                  <div className="row"><Badge tone={currentAssignment.status === 'paused' ? 'warning' : 'success'}>{currentAssignment.status === 'paused' ? 'Planejamento pausado' : 'Treino ativo'}</Badge><Badge tone="success">{completedPlanned} concluído(s)</Badge><Badge tone="warning">{pendingPlanned} pendente(s)</Badge></div>
                </div>
                {scheduleDays.length === 0 ? <EmptyState icon={CalendarDays} title="Programação sem dias" description="O treino atribuído ainda não possui dias cadastrados ou datas definidas." /> : (
                  <div className="split">
                    <div>
                      <div className="row-between" style={{ marginBottom: 8 }}>
                        <Button variant="secondary" size="sm" onClick={() => shiftCalendar(-1)} aria-label="Mês anterior">←</Button>
                        <strong style={{ textTransform: 'capitalize', fontFamily: 'var(--font-display)' }}>{monthLabel}</strong>
                        <Button variant="secondary" size="sm" onClick={() => shiftCalendar(1)} aria-label="Próximo mês">→</Button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
                        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <div key={`w${i}`} className="tiny muted strong" style={{ textAlign: 'center', padding: '4px 0' }}>{d}</div>)}
                        {calendarCells.map((cell) => {
                          const list = daysByDate.get(cell.iso) ?? []; const allDone = list.length > 0 && list.every(isDayDone); const selected = calendarSelected === cell.iso; const today = cell.iso === todayIso;
                          return <button key={cell.iso} type="button" onClick={() => setCalendarSelected(cell.iso)} aria-label={`${cell.day}${today ? ' hoje' : ''}${list.length ? `, ${list.length} treino(s)` : ''}`} aria-pressed={selected} style={{ position: 'relative', aspectRatio: '1 / 1', borderRadius: 12, border: `1px solid ${selected ? 'var(--color-primary)' : today ? 'var(--color-primary)' : 'transparent'}`, background: selected ? 'var(--color-primary)' : today ? 'var(--color-primary-container)' : cell.inMonth ? 'var(--color-surface)' : 'transparent', color: selected ? 'var(--color-on-primary)' : cell.inMonth ? 'var(--color-text-primary)' : 'var(--color-text-muted)', font: 'inherit', fontWeight: list.length ? 800 : 500, fontSize: 13, cursor: 'pointer', opacity: cell.inMonth ? 1 : 0.5 }}>
                            {cell.day}
                            {list.length ? <span style={{ position: 'absolute', bottom: 5, left: '50%', transform: 'translateX(-50%)', width: 6, height: 6, borderRadius: 3, background: selected ? 'var(--color-on-primary)' : allDone ? 'var(--color-success)' : 'var(--color-primary)' }} /> : null}
                          </button>;
                        })}
                      </div>
                      <div className="row" style={{ gap: 12, marginTop: 10, fontSize: 11.5, color: 'var(--color-text-muted)' }}>
                        <span className="row" style={{ gap: 5 }}><span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--color-success)' }} />Concluído</span>
                        <span className="row" style={{ gap: 5 }}><span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--color-primary)' }} />Programado</span>
                        <span className="row" style={{ gap: 5 }}><span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--color-primary-container)', border: '1px solid var(--color-primary)' }} />Hoje</span>
                      </div>
                    </div>
                    <div className="card-subtle stack" style={{ gap: 8 }}>
                      <div className="row-between"><strong style={{ textTransform: 'capitalize' }}>{calendarSelected ? formatDate(calendarSelected, { weekday: 'long', day: '2-digit', month: 'long' }) : 'Selecione uma data'}</strong>{calendarSelected === todayIso ? <Badge tone="primary">Hoje</Badge> : null}</div>
                      {selectedDayList.length === 0 ? <p className="small muted">Nenhum treino programado para esta data. Escolha um dia com indicador no calendário.</p> : selectedDayList.map((day) => (
                        <div key={day.id} className="stack" style={{ gap: 6 }}>
                          <div className="row"><Badge tone={dayStatusTone(day)}>{dayStatusLabel(day)}</Badge><strong>{day.label} · {day.title}</strong></div>
                          {day.focus ? <div className="small muted">{day.focus}</div> : null}
                          {(schedule?.exercisesByDay[day.id] ?? []).length === 0 ? <div className="small muted">Sem exercícios cadastrados neste dia.</div> : (schedule?.exercisesByDay[day.id] ?? []).map((ex) => (
                            <div key={ex.id} className="row-between small" style={{ gap: 8 }}><span>{ex.name}</span><span className="muted">{ex.sets}×{ex.repsMin === ex.repsMax ? ex.repsMin : `${ex.repsMin}-${ex.repsMax}`} · {ex.restSec}s</span></div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="card stack">
                <div className="card-header"><div><h2 className="card-title">Exercícios atribuídos</h2><p className="small muted">Sequência completa do planejamento atual com datas e status de execução</p></div><Badge tone="info">{scheduleDays.length} dia(s)</Badge></div>
                {scheduleDays.map((day) => {
                  const exercises = schedule?.exercisesByDay[day.id] ?? [];
                  return <div key={day.id} className="card-subtle stack" style={{ gap: 8 }}>
                    <div className="row-between"><div className="row"><Badge tone={dayStatusTone(day)}>{dayStatusLabel(day)}</Badge><strong>{day.label} · {day.title}</strong>{day.focus ? <span className="small muted">· {day.focus}</span> : null}</div><span className="small secondary">{day.dateISO ? formatDate(day.dateISO, { weekday: 'short', day: '2-digit', month: 'short' }) : 'Sem data definida'}{day.estimatedDuration ? ` · ~${day.estimatedDuration} min` : ''}</span></div>
                    {exercises.length === 0 ? <div className="small muted">Nenhum exercício cadastrado neste dia.</div> : <div className="grid grid-2" style={{ gap: 6 }}>{exercises.map((ex) => <div key={ex.id} className="small row-between" style={{ gap: 8 }}><span><strong style={{ fontWeight: 600 }}>{ex.name}</strong></span><span className="muted">{ex.sets} séries × {ex.repsMin === ex.repsMax ? ex.repsMin : `${ex.repsMin}-${ex.repsMax}`} reps · descanso {ex.restSec}s</span></div>)}</div>}
                  </div>;
                })}
              </div>
            </>
          )}
        </div>
      ) : null}

      {tab === 'plans' ? (
        <div className="stack">
          {assignments.length === 0 ? <div className="card"><EmptyState icon={ClipboardList} title="Nenhum treino atribuído" description="Atribua um planejamento publicado ou gere um código de acesso para entrega." action={canManage ? <Button icon={CalendarPlus} onClick={openAssign}>Atribuir treino</Button> : undefined} /></div> : assignments.map((a) => (
            <div key={a.id} className="card">
              <div className="row-between">
                <div><div className="row"><h3 className="card-title">{a.program?.name ?? 'Treino'}</h3><Badge tone={statusTone(a.status)}>{ASSIGNMENT_STATUS_LABELS[a.status as keyof typeof ASSIGNMENT_STATUS_LABELS] ?? a.status}</Badge>{a.pending_version_id ? <Badge tone="warning">Atualização aguardando aluno (v{a.pending_version?.version_no})</Badge> : null}</div><div className="small secondary" style={{ marginTop: 5 }}>Versão {a.version?.version_no} · {a.version?.frequency_per_week}x/semana · {a.version?.duration_weeks} semanas · Política de atualização: {a.update_policy === 'immediate' ? 'imediata' : 'confirmar com o aluno'}</div><div className="small muted" style={{ marginTop: 3 }}>Atribuído em {formatDateTime(a.assigned_at)}{a.start_date ? ` · início ${formatDate(a.start_date)}` : ''}{a.end_date ? ` · validade ${formatDate(a.end_date)}` : ' · sem validade definida'}{a.notes ? ` · ${a.notes}` : ''}</div></div>
                {canManage && !['revoked', 'replaced', 'completed', 'cancelled'].includes(a.status) ? (
                  <div className="row" style={{ gap: 6 }}>
                    {a.status === 'active' ? <Button variant="secondary" size="sm" icon={Pause} onClick={() => setLifecycleTarget({ assignment: a, next: 'paused' })}>Pausar</Button> : null}
                    {a.status === 'paused' ? <Button variant="secondary" size="sm" icon={Play} onClick={() => setLifecycleTarget({ assignment: a, next: 'active' })}>Retomar</Button> : null}
                    {['active', 'paused'].includes(a.status) ? <Button variant="secondary" size="sm" icon={CheckCircle2} onClick={() => setLifecycleTarget({ assignment: a, next: 'completed' })}>Encerrar</Button> : null}
                    <Button variant="danger-soft" size="sm" icon={Trash2} onClick={() => setRevokeTarget(a)}>Revogar acesso</Button>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="split-even">
          <div className="card stack"><h2 className="card-title">Sessões de musculação</h2>{sessions.length === 0 ? <EmptyState icon={Activity} title="Nenhuma sessão registrada" description="As sessões executadas pelo aluno aparecerão aqui." /> : <div className="table-scroll"><table className="table"><thead><tr><th>Data</th><th>Treino</th><th>Duração</th><th>Status</th></tr></thead><tbody>{sessions.map((s) => <tr key={s.id}><td>{formatDateTime(s.started_at)}</td><td>{s.day_title ?? 'Sessão'}</td><td>{formatDuration(s.active_seconds)}</td><td><Badge tone={statusTone(s.status)}>{SESSION_STATUS_LABELS[s.status as keyof typeof SESSION_STATUS_LABELS] ?? s.status}</Badge></td></tr>)}</tbody></table></div>}</div>
          <div className="card stack"><h2 className="card-title">Sessões de cardio</h2>{cardio.length === 0 ? <EmptyState icon={HeartPulse} title="Nenhum cardio registrado" description="As sessões aeróbicas aparecerão aqui." /> : <div className="table-scroll"><table className="table"><thead><tr><th>Data</th><th>Modalidade</th><th>Duração</th><th>Calorias est.</th></tr></thead><tbody>{cardio.map((c) => <tr key={c.id}><td>{formatDateTime(c.performed_at)}</td><td>{c.modality}</td><td>{formatDuration(c.duration_sec)}</td><td>{c.calories_est ? `${c.calories_est} kcal` : '—'}</td></tr>)}</tbody></table></div>}</div>
        </div>
      ) : null}

      {tab === 'progress' ? (
        <div className="stack">
          <div className="card stack"><h2 className="card-title">Recordes pessoais atuais</h2>{prs.length === 0 ? <EmptyState icon={Dumbbell} title="Nenhum recorde registrado ainda" description="Os recordes são calculados no servidor ao concluir sessões com séries de trabalho." /> : <div className="grid grid-3">{prs.map((pr) => <div key={pr.id} className="card-subtle"><div className="tiny muted strong" style={{ textTransform: 'uppercase' }}>{pr.record_type === 'max_weight' ? 'Maior carga' : pr.record_type === 'estimated_1rm' ? '1RM estimado' : 'Maior volume em série'}</div><div className="strong" style={{ fontSize: 18, marginTop: 3 }}>{pr.record_type === 'estimated_1rm' ? formatKg(pr.value) : formatKg(pr.value)}</div><div className="small secondary">{pr.exercise?.name ?? 'Exercício'}{pr.reps ? ` · ${pr.reps} reps` : ''} · {formatDate(pr.achieved_at)}</div></div>)}</div>}</div>
          <div className="card stack"><h2 className="card-title">Medidas corporais</h2>{measurements.length === 0 ? <EmptyState icon={Ruler} title="Nenhuma medida registrada" description="O aluno pode registrar peso e medidas no app; os dados são privados e visíveis conforme sua permissão." /> : <div className="table-scroll"><table className="table"><thead><tr><th>Data</th><th>Peso</th><th>Gordura</th><th>Cintura</th><th>Abdômen</th><th>Quadril</th><th>Braço</th><th>Coxa</th><th>Observações</th></tr></thead><tbody>{measurements.map((m) => <tr key={m.id}><td>{formatDate(m.measured_at)}</td><td>{m.weight_kg ? formatKg(m.weight_kg) : '—'}</td><td>{m.body_fat_pct ? `${m.body_fat_pct}%` : '—'}</td><td>{m.waist_cm ? `${m.waist_cm} cm` : '—'}</td><td>{m.abdomen_cm ? `${m.abdomen_cm} cm` : '—'}</td><td>{m.hip_cm ? `${m.hip_cm} cm` : '—'}</td><td>{m.arm_right_cm ? `${m.arm_right_cm} cm` : '—'}</td><td>{m.thigh_right_cm ? `${m.thigh_right_cm} cm` : '—'}</td><td className="small secondary">{m.notes || '—'}</td></tr>)}</tbody></table></div>}</div>
        </div>
      ) : null}

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Atribuir treino ao aluno" description="Selecione um treino publicado. A atribuição ativa anterior deste aluno será substituída, preservando o histórico." footer={<><Button variant="secondary" onClick={() => setAssignOpen(false)} disabled={assignBusy}>Cancelar</Button><Button loading={assignBusy} onClick={() => void assign()} icon={CalendarPlus}>Atribuir agora</Button></>}>
        <div className="stack">
          {assignError ? <Notice tone="error">{assignError}</Notice> : null}
          <Field label="Treino publicado" required><Select value={assignForm.programId} onChange={(e) => selectProgram(e.target.value)}><option value="">Selecione…</option>{programs.filter((p) => p.status === 'published' || (p.versions ?? []).some((v) => v.status === 'published')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Versão" required><Select value={assignForm.versionId} onChange={(e) => setAssignForm((p) => ({ ...p, versionId: e.target.value }))} disabled={!selectedProgram}><option value="">Selecione…</option>{publishedVersions.map((v) => <option key={v.id} value={v.id}>Versão {v.version_no} · {v.duration_weeks} semanas{v.id === selectedProgram?.current_version_id ? ' (atual)' : ''}</option>)}</Select></Field>
          {previewLoading ? <Skeleton height={92} /> : preview ? (
            <div className="card-subtle stack" style={{ gap: 8 }}>
              <div className="row-between"><strong>Prévia do treino</strong><Badge tone="info">v{preview.versionNo} · {preview.weeks} semana(s) · {preview.frequency}x/semana</Badge></div>
              {preview.days.length === 0 ? <span className="small muted">A primeira semana ainda não possui dias de treino.</span> : preview.days.map((d, idx) => (
                <div key={`${d.label}-${idx}`} className="small"><strong>{d.label} · {d.title}</strong>{d.focus ? <span className="muted"> — {d.focus}</span> : null}<div className="muted" style={{ marginTop: 2 }}>{d.exercises.length ? d.exercises.join(' · ') : 'Sem exercícios'}</div></div>
              ))}
              <span className="small muted">Prévia da primeira semana. O aluno verá todas as semanas e datas após a atribuição.</span>
            </div>
          ) : null}
          <div className="form-grid">
            <Field label="Data de início"><Input type="date" value={assignForm.startDate} onChange={(e) => setAssignForm((p) => ({ ...p, startDate: e.target.value }))} /></Field>
            <Field label="Validade (opcional)"><Input type="date" value={assignForm.endDate} onChange={(e) => setAssignForm((p) => ({ ...p, endDate: e.target.value }))} /></Field>
          </div>
          <Field label="Quando o treino for atualizado pela equipe"><Select value={assignForm.updatePolicy} onChange={(e) => setAssignForm((p) => ({ ...p, updatePolicy: e.target.value }))}><option value="immediate">Aplicar imediatamente ao aluno</option><option value="confirm">Pedir confirmação ao aluno</option></Select></Field>
          <Field label="Observações internas"><Textarea rows={2} value={assignForm.notes} onChange={(e) => setAssignForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
          <Notice tone="info">Nenhum código é necessário para alunos já cadastrados. Para entregar a um aluno que ainda não tem conta, use “Códigos de acesso”.</Notice>
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(revokeTarget)} onClose={() => setRevokeTarget(null)} onConfirm={revoke} loading={revokeBusy} title="Revogar acesso ao treino" confirmLabel="Revogar acesso" message={<>O aluno deixará de conseguir iniciar novas sessões deste planejamento. Códigos pendentes serão invalidados. Sessões e histórico já registrados não serão apagados.</>} />

      <ConfirmDialog open={Boolean(lifecycleTarget)} onClose={() => setLifecycleTarget(null)} onConfirm={changeLifecycle} loading={lifecycleBusy}
        title={lifecycleTarget?.next === 'paused' ? 'Pausar planejamento' : lifecycleTarget?.next === 'completed' ? 'Encerrar planejamento' : 'Retomar planejamento'}
        confirmLabel={lifecycleTarget?.next === 'paused' ? 'Pausar' : lifecycleTarget?.next === 'completed' ? 'Encerrar' : 'Retomar'}
        tone={lifecycleTarget?.next === 'completed' ? 'danger' : 'primary'}
        message={lifecycleTarget?.next === 'paused' ? <>O aluno deixará de ver o treino <strong>{lifecycleTarget.assignment.program?.name}</strong> enquanto estiver pausado. Sessões e histórico já registrados são preservados e você pode retomar depois.</> : lifecycleTarget?.next === 'completed' ? <>O planejamento <strong>{lifecycleTarget.assignment.program?.name}</strong> será marcado como encerrado. O aluno não iniciará novas sessões e todo o histórico permanece salvo.</> : <>O planejamento <strong>{lifecycleTarget?.assignment.program?.name}</strong> voltará a ficar ativo para o aluno. Qualquer outro planejamento ativo ou pausado deste aluno será substituído, preservando o histórico.</>} />

      <Modal open={Boolean(statusTarget)} onClose={() => { if (!statusBusy) setStatusTarget(null); }} title={statusTarget === 'active' ? 'Reativar aluno' : statusTarget === 'suspended' ? 'Suspender aluno' : 'Arquivar aluno (exclusão lógica)'} footer={<><Button variant="secondary" onClick={() => setStatusTarget(null)} disabled={statusBusy}>Cancelar</Button><Button variant={statusTarget === 'active' ? 'primary' : 'danger'} loading={statusBusy} onClick={() => void changeStatus()}>{statusTarget === 'active' ? 'Reativar' : statusTarget === 'suspended' ? 'Suspender' : 'Arquivar'}</Button></>}>
        <div className="stack">{statusTarget && statusTarget !== 'active' ? <Field label="Motivo (opcional, visível ao aluno)"><Input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} /></Field> : <Notice tone="success">A conta voltará a ficar ativa e o aluno poderá acessar o aplicativo.</Notice>}</div>
      </Modal>
    </div>
  );
}
