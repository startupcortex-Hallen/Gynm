import { supabase } from './supabase';
import { isoToday, uuid } from './helpers';

export interface StudentProfileDetail {
  id: string; full_name: string; email: string | null; phone: string | null; birth_date: string | null; biological_sex: string | null;
  height_cm: number | null; city: string | null; status: string; avatar_path: string | null; anamnesis: Record<string, unknown> | null; created_at: string;
}
export interface AssignmentVersion { id: string; version_no: number; frequency_per_week: number; duration_weeks: number; estimated_duration_min: number; status: string; }
export interface AssignmentDetail {
  id: string; status: string; update_policy: string; start_date: string | null; end_date: string | null; assigned_at: string; notes: string | null;
  program_id: string; program_version_id: string; pending_version_id: string | null;
  program: { id: string; name: string; objective: string | null; level: string | null; created_by: string | null } | null;
  version: AssignmentVersion | null; pending_version: { id: string; version_no: number } | null;
}
export interface PlanExercise { name: string; sets: number; reps_min: number; reps_max: number; rest_sec: number | null; notes: string | null; load_mode: string | null; }
export interface PlanCardio { title: string; modality: string; duration_min: number | null; notes: string | null; }
export interface PlanDay { id: string; label: string; title: string; focus: string | null; scheduled_date: string | null; weekday: number | null; exercises: PlanExercise[]; cardio: PlanCardio[]; }
export interface PlanWeek { week_number: number; is_deload: boolean; days: PlanDay[]; }
export interface SessionSetDetail { set_number: number; is_warmup: boolean; reps: number | null; load_kg: number | null; duration_sec: number | null; rpe: number | null; rir: number | null; completed: boolean; notes: string | null; }
export interface SessionExerciseDetail { id: string; exercise_id: string; name: string; position: number; status: string; notes: string | null; sets: SessionSetDetail[]; }
export interface SessionDetail {
  id: string; day_title: string | null; status: string; started_at: string; ended_at: string | null; active_seconds: number; perceived_effort: number | null; notes: string | null;
  exercises: SessionExerciseDetail[]; completedSets: number; totalSets: number; volumeKg: number;
}
export interface AssessmentRow {
  id: string; assessed_at: string | null; measured_at: string; weight_kg: number | null; body_fat_pct: number | null; height_cm: number | null; lean_mass_kg: number | null;
  muscle_mass_kg: number | null; body_water_pct: number | null; waist_cm: number | null; hip_cm: number | null; chest_cm: number | null; arm_right_cm: number | null; arm_left_cm: number | null;
  thigh_right_cm: number | null; thigh_left_cm: number | null; calf_right_cm: number | null; calf_left_cm: number | null; neck_cm: number | null; shoulder_cm: number | null; abdomen_cm: number | null;
  objective: string | null; equipment_used: string | null; technical_notes: string | null; notes: string | null; source: string | null; status: string | null;
  professional_name: string | null; edit_history: unknown; measured_by_name?: string | null;
}
export interface PhaseRow { id: string; name: string; phase_type: string; start_date: string; expected_end_date: string | null; end_date: string | null; initial_weight_kg: number | null; target_weight_kg: number | null; status: string; goals: string | null; }
export interface GoalRow { id: string; label: string; target_value: number; initial_value: number | null; unit: string | null; status: string; due_date: string | null; }
export interface AssessmentValues {
  date: string; weight_kg: string; body_fat_pct: string; height_cm: string; lean_mass_kg: string; muscle_mass_kg: string; body_water_pct: string;
  waist_cm: string; hip_cm: string; chest_cm: string; arm_right_cm: string; arm_left_cm: string; thigh_right_cm: string; thigh_left_cm: string; calf_right_cm: string; calf_left_cm: string;
  neck_cm: string; shoulder_cm: string; abdomen_cm: string; objective: string; equipment_used: string; technical_notes: string; notes: string;
}
export const EMPTY_ASSESSMENT: AssessmentValues = {
  date: '', weight_kg: '', body_fat_pct: '', height_cm: '', lean_mass_kg: '', muscle_mass_kg: '', body_water_pct: '', waist_cm: '', hip_cm: '', chest_cm: '',
  arm_right_cm: '', arm_left_cm: '', thigh_right_cm: '', thigh_left_cm: '', calf_right_cm: '', calf_left_cm: '', neck_cm: '', shoulder_cm: '', abdomen_cm: '',
  objective: '', equipment_used: '', technical_notes: '', notes: '',
};

function num(v: unknown): number | null { return v == null ? null : Number(v); }

export async function loadStudentDetail(studentId: string): Promise<{
  profile: StudentProfileDetail | null; assignments: AssignmentDetail[]; plan: PlanWeek[]; sessions: SessionDetail[]; measurements: AssessmentRow[]; phases: PhaseRow[]; goals: GoalRow[];
}> {
  const { data: pData, error: pErr } = await supabase.from('profiles')
    .select('id, full_name, email, phone, birth_date, biological_sex, height_cm, city, status, avatar_path, anamnesis, created_at').eq('id', studentId).maybeSingle();
  if (pErr) throw pErr;
  if (!pData) return { profile: null, assignments: [], plan: [], sessions: [], measurements: [], phases: [], goals: [] };
  const profile = pData as unknown as StudentProfileDetail;

  const [asRes, mRes, phRes, gRes, sRes] = await Promise.all([
    supabase.from('training_assignments')
      .select('id, status, update_policy, start_date, end_date, assigned_at, notes, program_id, program_version_id, pending_version_id, program:workout_programs!training_assignments_program_id_fkey(id, name, objective, level, created_by), version:workout_program_versions!training_assignments_program_version_id_fkey(id, version_no, frequency_per_week, duration_weeks, estimated_duration_min, status), pending_version:workout_program_versions!training_assignments_pending_version_id_fkey(id, version_no)')
      .eq('student_id', studentId).order('assigned_at', { ascending: false }).limit(12),
    supabase.from('body_measurements')
      .select('id, assessed_at, measured_at, weight_kg, body_fat_pct, height_cm, lean_mass_kg, muscle_mass_kg, body_water_pct, waist_cm, hip_cm, chest_cm, arm_right_cm, arm_left_cm, thigh_right_cm, thigh_left_cm, calf_right_cm, calf_left_cm, neck_cm, shoulder_cm, abdomen_cm, objective, equipment_used, technical_notes, notes, source, status, professional_name, edit_history')
      .eq('student_id', studentId).order('assessed_at', { ascending: false }).limit(60),
    supabase.from('training_phases').select('id, name, phase_type, start_date, expected_end_date, end_date, initial_weight_kg, target_weight_kg, status, goals').eq('student_id', studentId).order('start_date', { ascending: false }).limit(5),
    supabase.from('evolution_goals').select('id, label, target_value, initial_value, unit, status, due_date').eq('student_id', studentId).order('created_at', { ascending: false }).limit(6),
    supabase.from('workout_sessions').select('id, day_title, status, started_at, ended_at, active_seconds, perceived_effort, notes').eq('student_id', studentId).order('started_at', { ascending: false }).limit(15),
  ]);
  const assignments = ((asRes.data ?? []) as unknown as AssignmentDetail[]).map((a) => ({
    ...a, version: a.version ? { ...a.version, frequency_per_week: Number(a.version.frequency_per_week), duration_weeks: Number(a.version.duration_weeks), estimated_duration_min: Number(a.version.estimated_duration_min) } : null,
  }));
  const measurements = ((mRes.data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => {
    const out: Record<string, unknown> = { ...row };
    for (const key of ['weight_kg', 'body_fat_pct', 'height_cm', 'lean_mass_kg', 'muscle_mass_kg', 'body_water_pct', 'waist_cm', 'hip_cm', 'chest_cm', 'arm_right_cm', 'arm_left_cm', 'thigh_right_cm', 'thigh_left_cm', 'calf_right_cm', 'calf_left_cm', 'neck_cm', 'shoulder_cm', 'abdomen_cm']) out[key] = num(row[key]);
    return out as unknown as AssessmentRow;
  });
  const phases = (phRes.data ?? []) as unknown as PhaseRow[];
  const goals = (gRes.data ?? []) as unknown as GoalRow[];

  // Estrutura do treino ativo (versão atribuída ao aluno)
  const active = assignments.find((a) => a.status === 'active' && a.version) ?? null;
  const plan: PlanWeek[] = [];
  if (active) {
    const versionId = active.program_version_id;
    const [microRes, cardioRes] = await Promise.all([
      supabase.from('training_microcycles').select('id, week_number, is_deload').eq('version_id', versionId).order('week_number'),
      supabase.from('cardio_programs').select('day_id, modality, title, duration_min, notes, position').eq('version_id', versionId),
    ]);
    const micros = (microRes.data ?? []) as Array<{ id: string; week_number: number; is_deload: boolean }>;
    const cardioRows = (cardioRes.data ?? []) as Array<{ day_id: string | null; modality: string; title: string; duration_min: number | null; notes: string | null; position: number | null }>;
    const microIds = micros.map((m) => m.id);
    const dayRes = microIds.length ? await supabase.from('workout_program_days').select('id, microcycle_id, position, label, title, focus, scheduled_date, weekday').in('microcycle_id', microIds).order('position') : { data: [] };
    const days = (dayRes.data ?? []) as Array<{ id: string; microcycle_id: string; position: number; label: string; title: string; focus: string | null; scheduled_date: string | null; weekday: number | null }>;
    const dayIds = days.map((d) => d.id);
    const blockRes = dayIds.length ? await supabase.from('workout_program_blocks').select('id, day_id, position').in('day_id', dayIds).order('position') : { data: [] };
    const blocks = (blockRes.data ?? []) as Array<{ id: string; day_id: string; position: number }>;
    const blockIds = blocks.map((b) => b.id);
    const exRes = blockIds.length ? await supabase.from('workout_program_exercises').select('block_id, position, exercise_id, sets, reps_min, reps_max, rest_sec, notes, load_mode').in('block_id', blockIds).order('position') : { data: [] };
    const exRows = (exRes.data ?? []) as Array<{ block_id: string; position: number; exercise_id: string; sets: number; reps_min: number; reps_max: number; rest_sec: number | null; notes: string | null; load_mode: string | null }>;
    const exIds = Array.from(new Set(exRows.map((e) => e.exercise_id)));
    const names: Record<string, string> = {};
    if (exIds.length) { const { data: exData } = await supabase.from('exercises').select('id, name').in('id', exIds); for (const e of (exData ?? []) as Array<{ id: string; name: string }>) names[e.id] = e.name; }
    for (const m of micros) {
      const weekDays: PlanDay[] = days.filter((d) => d.microcycle_id === m.id).map((d) => ({
        id: d.id, label: d.label, title: d.title, focus: d.focus, scheduled_date: d.scheduled_date, weekday: d.weekday == null ? null : Number(d.weekday),
        exercises: blocks.filter((b) => b.day_id === d.id).flatMap((b) => exRows.filter((e) => e.block_id === b.id).map((e) => ({ name: names[e.exercise_id] ?? 'Exercício', sets: Number(e.sets ?? 3), reps_min: Number(e.reps_min ?? 8), reps_max: Number(e.reps_max ?? 12), rest_sec: e.rest_sec == null ? null : Number(e.rest_sec), notes: e.notes, load_mode: e.load_mode }))),
        cardio: cardioRows.filter((c) => c.day_id === d.id).map((c) => ({ title: c.title, modality: c.modality, duration_min: c.duration_min == null ? null : Number(c.duration_min), notes: c.notes })),
      }));
      plan.push({ week_number: Number(m.week_number), is_deload: Boolean(m.is_deload), days: weekDays });
    }
  }

  // Execução: sessões do aluno com séries e cargas
  const sRaw = (sRes.data ?? []) as Array<{ id: string; day_title: string | null; status: string; started_at: string; ended_at: string | null; active_seconds: number | null; perceived_effort: number | null; notes: string | null }>;
  let sessions: SessionDetail[] = [];
  if (sRaw.length) {
    const sIds = sRaw.map((s) => s.id);
    const seRes = await supabase.from('workout_session_exercises').select('id, session_id, exercise_id, position, status, notes').in('session_id', sIds).order('position');
    const ses = (seRes.data ?? []) as Array<{ id: string; session_id: string; exercise_id: string; position: number; status: string; notes: string | null }>;
    const seIds = ses.map((e) => e.id);
    const setsRes = seIds.length ? await supabase.from('workout_sets').select('session_exercise_id, set_number, is_warmup, reps, load_kg, duration_sec, rpe, rir, completed, notes').in('session_exercise_id', seIds).order('set_number') : { data: [] };
    const sets = (setsRes.data ?? []) as Array<{ session_exercise_id: string; set_number: number; is_warmup: boolean; reps: number | null; load_kg: number | null; duration_sec: number | null; rpe: number | null; rir: number | null; completed: boolean; notes: string | null }>;
    const exIds2 = Array.from(new Set(ses.map((e) => e.exercise_id)));
    const names2: Record<string, string> = {};
    if (exIds2.length) { const { data } = await supabase.from('exercises').select('id, name').in('id', exIds2); for (const e of (data ?? []) as Array<{ id: string; name: string }>) names2[e.id] = e.name; }
    sessions = sRaw.map((s) => {
      const exercises: SessionExerciseDetail[] = ses.filter((e) => e.session_id === s.id).map((e) => ({
        id: e.id, exercise_id: e.exercise_id, name: names2[e.exercise_id] ?? 'Exercício', position: Number(e.position ?? 0), status: e.status, notes: e.notes,
        sets: sets.filter((st) => st.session_exercise_id === e.id).map((st) => ({
          set_number: Number(st.set_number), is_warmup: Boolean(st.is_warmup), reps: st.reps == null ? null : Number(st.reps), load_kg: st.load_kg == null ? null : Number(st.load_kg),
          duration_sec: st.duration_sec == null ? null : Number(st.duration_sec), rpe: st.rpe == null ? null : Number(st.rpe), rir: st.rir == null ? null : Number(st.rir), completed: Boolean(st.completed), notes: st.notes,
        })),
      }));
      const allSets = exercises.flatMap((e) => e.sets);
      const working = allSets.filter((st) => st.completed && !st.is_warmup);
      const volumeKg = working.reduce((sum, st) => sum + (st.reps ?? 0) * (st.load_kg ?? 0), 0);
      return {
        id: s.id, day_title: s.day_title, status: s.status, started_at: s.started_at, ended_at: s.ended_at, active_seconds: Number(s.active_seconds ?? 0), perceived_effort: s.perceived_effort == null ? null : Number(s.perceived_effort), notes: s.notes,
        exercises, completedSets: allSets.filter((st) => st.completed).length, totalSets: allSets.length, volumeKg: Math.round(volumeKg * 10) / 10,
      };
    });
  }

  return { profile, assignments, plan, sessions, measurements, phases, goals };
}

export function parseAssessmentNumber(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function validateAssessment(values: AssessmentValues): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) return 'Informe a data da avaliação no formato AAAA-MM-DD.';
  const numericKeys: Array<keyof AssessmentValues> = ['weight_kg', 'body_fat_pct', 'height_cm', 'lean_mass_kg', 'muscle_mass_kg', 'body_water_pct', 'waist_cm', 'hip_cm', 'chest_cm', 'arm_right_cm', 'arm_left_cm', 'thigh_right_cm', 'thigh_left_cm', 'calf_right_cm', 'calf_left_cm', 'neck_cm', 'shoulder_cm', 'abdomen_cm'];
  let filled = 0;
  for (const key of numericKeys) {
    const raw = values[key]; if (!raw.trim()) continue;
    const n = parseAssessmentNumber(raw);
    if (n == null) return `Valor numérico inválido em "${key.replace(/_/g, ' ')}".`;
    if (n < 0) return 'Os valores não podem ser negativos.';
    filled += 1;
  }
  if (filled === 0) return 'Preencha ao menos peso, % de gordura ou alguma medida.';
  const w = parseAssessmentNumber(values.weight_kg); if (w != null && (w <= 20 || w >= 400)) return 'Peso deve ficar entre 20 e 400 kg.';
  const bf = parseAssessmentNumber(values.body_fat_pct); if (bf != null && (bf < 2 || bf > 70)) return '% de gordura deve ficar entre 2 e 70.';
  const h = parseAssessmentNumber(values.height_cm); if (h != null && (h <= 50 || h >= 260)) return 'Altura deve ficar entre 50 e 260 cm.';
  return null;
}

export function assessmentValuesFromRow(row: AssessmentRow): AssessmentValues {
  const toStr = (v: number | null | undefined) => (v == null ? '' : String(v));
  return {
    date: (row.assessed_at ?? row.measured_at ?? '').slice(0, 10),
    weight_kg: toStr(row.weight_kg), body_fat_pct: toStr(row.body_fat_pct), height_cm: toStr(row.height_cm), lean_mass_kg: toStr(row.lean_mass_kg), muscle_mass_kg: toStr(row.muscle_mass_kg), body_water_pct: toStr(row.body_water_pct),
    waist_cm: toStr(row.waist_cm), hip_cm: toStr(row.hip_cm), chest_cm: toStr(row.chest_cm), arm_right_cm: toStr(row.arm_right_cm), arm_left_cm: toStr(row.arm_left_cm), thigh_right_cm: toStr(row.thigh_right_cm), thigh_left_cm: toStr(row.thigh_left_cm),
    calf_right_cm: toStr(row.calf_right_cm), calf_left_cm: toStr(row.calf_left_cm), neck_cm: toStr(row.neck_cm), shoulder_cm: toStr(row.shoulder_cm), abdomen_cm: toStr(row.abdomen_cm),
    objective: row.objective ?? '', equipment_used: row.equipment_used ?? '', technical_notes: row.technical_notes ?? '', notes: row.notes ?? '',
  };
}

export async function saveAssessment(args: { studentId: string; professionalId: string; professionalName: string; assessmentId?: string | null; existing?: AssessmentRow | null; values: AssessmentValues }): Promise<void> {
  const { values } = args; const n = parseAssessmentNumber;
  const payload = {
    measured_at: values.date, assessed_at: new Date(`${values.date}T12:00:00`).toISOString(),
    weight_kg: n(values.weight_kg), body_fat_pct: n(values.body_fat_pct), height_cm: n(values.height_cm), lean_mass_kg: n(values.lean_mass_kg), muscle_mass_kg: n(values.muscle_mass_kg), body_water_pct: n(values.body_water_pct),
    waist_cm: n(values.waist_cm), hip_cm: n(values.hip_cm), chest_cm: n(values.chest_cm), arm_right_cm: n(values.arm_right_cm), arm_left_cm: n(values.arm_left_cm), thigh_right_cm: n(values.thigh_right_cm), thigh_left_cm: n(values.thigh_left_cm),
    calf_right_cm: n(values.calf_right_cm), calf_left_cm: n(values.calf_left_cm), neck_cm: n(values.neck_cm), shoulder_cm: n(values.shoulder_cm), abdomen_cm: n(values.abdomen_cm),
    objective: values.objective.trim() || null, equipment_used: values.equipment_used.trim() || null, technical_notes: values.technical_notes.trim() || null, notes: values.notes.trim() || null,
    updated_by: args.professionalId,
  };
  const entry = { at: new Date().toISOString(), by: args.professionalId, name: args.professionalName, action: args.assessmentId ? 'updated' : 'created' };
  if (args.assessmentId) {
    const history = Array.isArray(args.existing?.edit_history) ? (args.existing?.edit_history as unknown[]) : [];
    const { error } = await supabase.from('body_measurements').update({ ...payload, edit_history: [...history, entry] }).eq('id', args.assessmentId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('body_measurements').insert({
      ...payload, client_uuid: uuid(), student_id: args.studentId, source: 'professional', status: 'final', professional_id: args.professionalId, professional_name: args.professionalName,
      extra_measures: {}, edit_history: [entry],
    });
    if (error) throw error;
  }
}

export async function updateAssignmentRow(id: string, patch: { start_date?: string | null; end_date?: string | null; notes?: string | null; update_policy?: 'immediate' | 'confirm'; status?: string }): Promise<void> {
  const { error } = await supabase.from('training_assignments').update(patch).eq('id', id);
  if (error) throw error;
}

export async function revokeAssignment(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_training_assignment', { p_assignment_id: id, p_reason: reason });
  if (error) throw error;
}

export interface MetricDelta { key: string; label: string; unit: string; diff: number; from: number; to: number; improved: boolean | null; }

export const ASSESSMENT_METRICS: Array<{ key: keyof AssessmentRow; label: string; unit: string; better: 'down' | 'up' | 'neutral' }> = [
  { key: 'weight_kg', label: 'Peso', unit: 'kg', better: 'neutral' },
  { key: 'body_fat_pct', label: 'Gordura', unit: '%', better: 'down' },
  { key: 'lean_mass_kg', label: 'Massa magra', unit: 'kg', better: 'up' },
  { key: 'muscle_mass_kg', label: 'Muscular', unit: 'kg', better: 'up' },
  { key: 'body_water_pct', label: 'Água', unit: '%', better: 'up' },
  { key: 'waist_cm', label: 'Cintura', unit: 'cm', better: 'down' },
  { key: 'hip_cm', label: 'Quadril', unit: 'cm', better: 'down' },
  { key: 'chest_cm', label: 'Peitoral', unit: 'cm', better: 'up' },
  { key: 'arm_right_cm', label: 'Braço dir.', unit: 'cm', better: 'up' },
  { key: 'thigh_right_cm', label: 'Coxa dir.', unit: 'cm', better: 'up' },
];

export function deltasBetween(older: AssessmentRow, newer: AssessmentRow): MetricDelta[] {
  const out: MetricDelta[] = [];
  for (const m of ASSESSMENT_METRICS) {
    const from = older[m.key] as number | null; const to = newer[m.key] as number | null;
    if (from == null || to == null) continue;
    const diff = Math.round((to - from) * 100) / 100;
    if (diff === 0) continue;
    const improved = m.better === 'neutral' ? null : m.better === 'up' ? diff > 0 : diff < 0;
    out.push({ key: String(m.key), label: m.label, unit: m.unit, diff, from, to, improved });
  }
  return out;
}

export function defaultAssessmentDate(): string { return isoToday(); }
