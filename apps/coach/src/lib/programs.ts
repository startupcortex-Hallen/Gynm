import type {
  CardioProgramPayload, ProgramPayload, WorkoutBlockPayload, WorkoutDayPayload, WorkoutExercisePayload, WorkoutMicrocyclePayload,
} from '@vetor/core';
import { emptyMicrocycle, emptyProgramPayload } from '@vetor/core';
import { supabase } from './supabase';

export interface ProgramRecord {
  id: string; name: string; objective: string | null; description: string | null; level: string; student_id: string | null;
  status: string; current_version_id: string | null; created_by: string | null; created_at: string; updated_at: string; archived_at: string | null;
}
export interface VersionRecord {
  id: string; program_id: string; version_no: number; status: 'draft' | 'published' | 'superseded'; change_summary: string | null;
  frequency_per_week: number; duration_weeks: number; estimated_duration_min: number; created_at: string; published_at: string | null;
}

export async function loadProgram(programId: string): Promise<{ program: ProgramRecord; version: VersionRecord; versions: VersionRecord[]; payload: ProgramPayload }> {
  const { data: program, error: pe } = await supabase.from('workout_programs').select('*').eq('id', programId).single();
  if (pe) throw pe;
  const { data: versionRows, error: ve } = await supabase.from('workout_program_versions').select('*').eq('program_id', programId).order('version_no', { ascending: false });
  if (ve) throw ve;
  const versions = (versionRows ?? []) as VersionRecord[];
  if (!versions.length) throw new Error('Este treino ainda não possui versão.');
  const draft = versions.find((v) => v.status === 'draft');
  const version = draft ?? versions.find((v) => v.id === program.current_version_id) ?? versions[0];
  const [mesoRes, microRes, cardioRes] = await Promise.all([
    supabase.from('training_mesocycles').select('*').eq('version_id', version.id).order('position'),
    supabase.from('training_microcycles').select('*').eq('version_id', version.id).order('week_number'),
    supabase.from('cardio_programs').select('*').eq('version_id', version.id).order('position'),
  ]);
  const firstError = [mesoRes, microRes, cardioRes].find((r) => r.error)?.error;
  if (firstError) throw firstError;
  const mesos = (mesoRes.data ?? []) as Array<Record<string, unknown>>;
  const micros = (microRes.data ?? []) as Array<Record<string, unknown>>;
  const rawCardio = (cardioRes.data ?? []) as Array<Record<string, unknown>>;
  const microIds = micros.map((m) => m.id as string);
  const dayRes = microIds.length ? await supabase.from('workout_program_days').select('*').in('microcycle_id', microIds).order('position') : { data: [], error: null };
  if (dayRes.error) throw dayRes.error;
  const rawDays = (dayRes.data ?? []) as Array<Record<string, unknown>>;
  const dayIds = rawDays.map((d) => d.id as string);
  const blockRes = dayIds.length ? await supabase.from('workout_program_blocks').select('*').in('day_id', dayIds).order('position') : { data: [], error: null };
  if (blockRes.error) throw blockRes.error;
  const rawBlocks = (blockRes.data ?? []) as Array<Record<string, unknown>>;
  const blockIds = rawBlocks.map((b) => b.id as string);
  const exRes = blockIds.length ? await supabase.from('workout_program_exercises').select('*').in('block_id', blockIds).order('position') : { data: [], error: null };
  if (exRes.error) throw exRes.error;
  const rawExercises = (exRes.data ?? []) as Array<Record<string, unknown>>;
  const dayIdSet = new Set(dayIds);

  const microcycles: WorkoutMicrocyclePayload[] = micros.map((m) => {
    const meso = mesos.find((x) => x.id === m.mesocycle_id);
    const days: WorkoutDayPayload[] = rawDays.filter((d) => d.microcycle_id === m.id).sort((a, b) => Number(a.position) - Number(b.position)).map((d) => {
      const blocks: WorkoutBlockPayload[] = rawBlocks.filter((b) => b.day_id === d.id && dayIdSet.has(b.day_id as string)).sort((a, b) => Number(a.position) - Number(b.position)).map((b) => ({
        block_type: (b.block_type as WorkoutBlockPayload['block_type']) ?? 'main',
        group_key: (b.group_key as string | null) ?? null,
        method_id: (b.method_id as string | null) ?? null,
        rounds: Number(b.rounds ?? 1), rest_sec: Number(b.rest_sec ?? 60), label: (b.label as string | null) ?? null,
        exercises: rawExercises.filter((e) => e.block_id === b.id).sort((a, c) => Number(a.position) - Number(c.position)).map((e) => ({
          exercise_id: e.exercise_id as string, equipment_id: (e.equipment_id as string | null) ?? null,
          sets: Number(e.sets ?? 3), reps_min: Number(e.reps_min ?? 8), reps_max: Number(e.reps_max ?? 12),
          load_mode: (e.load_mode as WorkoutExercisePayload['load_mode']) ?? 'kg', load_kg: e.load_kg == null ? null : Number(e.load_kg),
          intensity_pct: e.intensity_pct == null ? null : Number(e.intensity_pct), rpe_target: e.rpe_target == null ? null : Number(e.rpe_target),
          rest_sec: Number(e.rest_sec ?? 90), tempo: (e.tempo as string | null) ?? null, duration_sec: e.duration_sec == null ? null : Number(e.duration_sec),
          notes: (e.notes as string | null) ?? null, substitution_allowed: Boolean(e.substitution_allowed ?? true),
          progression_rule: (e.progression_rule as Record<string, unknown>) ?? {},
        })),
      }));
      return {
        weekday: d.weekday == null ? null : Number(d.weekday), scheduled_date: (d.scheduled_date as string | null) ?? null, label: String(d.label ?? 'A'), title: String(d.title ?? 'Treino'), focus: (d.focus as string | null) ?? '',
        estimated_duration_min: d.estimated_duration_min == null ? null : Number(d.estimated_duration_min), blocks,
        cardio_programs: rawCardio.filter((c) => c.day_id === d.id).sort((a, b) => Number(a.position) - Number(b.position)).map((c): CardioProgramPayload => ({
          modality: String(c.modality), title: String(c.title), description: (c.description as string | null) ?? '', duration_min: c.duration_min == null ? null : Number(c.duration_min),
          distance_km: c.distance_km == null ? null : Number(c.distance_km), target_zone: (c.target_zone as string | null) ?? '',
          target_hr_min: (c.target_hr_min as number | null) ?? null, target_hr_max: (c.target_hr_max as number | null) ?? null,
          intervals: (c.intervals as Array<{ label?: string; duration_sec: number; intensity?: string }>) ?? [], notes: (c.notes as string | null) ?? null,
        })),
      };
    });
    return {
      week_number: Number(m.week_number), label: (m.label as string | null) ?? `Semana ${m.week_number}`,
      mesocycle_position: meso ? Number(meso.position) : 1, mesocycle_name: meso ? String(meso.name) : 'Mesociclo 1', mesocycle_focus: meso ? String(meso.focus ?? '') : '',
      mesocycle_start_week: meso ? Number(meso.start_week) : Number(m.week_number), mesocycle_end_week: meso ? Number(meso.end_week) : Number(m.week_number),
      is_deload: Boolean(m.is_deload), volume_multiplier: Number(m.volume_multiplier ?? 1), intensity_multiplier: Number(m.intensity_multiplier ?? 1),
      notes: (m.notes as string | null) ?? '', days,
    };
  });
  for (const meso of mesos) {
    if (!microcycles.some((w) => w.mesocycle_position === Number(meso.position))) {
      microcycles.push({ ...emptyMicrocycle(microcycles.length + 1), mesocycle_position: Number(meso.position), mesocycle_name: String(meso.name), mesocycle_focus: String(meso.focus ?? ''), mesocycle_start_week: Number(meso.start_week), mesocycle_end_week: Number(meso.end_week) });
    }
  }
  const payload: ProgramPayload = {
    name: program.name, objective: program.objective ?? '', description: program.description ?? '', level: program.level as ProgramPayload['level'],
    frequency_per_week: version.frequency_per_week, duration_weeks: version.duration_weeks, estimated_duration_min: version.estimated_duration_min,
    change_summary: version.change_summary ?? '', microcycles: microcycles.sort((a, b) => a.week_number - b.week_number),
  };
  return { program: program as ProgramRecord, version, versions, payload };
}

export async function createEmptyProgram(): Promise<string> {
  const payload = emptyProgramPayload();
  payload.name = 'Novo treino personalizado';
  payload.description = '';
  payload.duration_weeks = 1;
  payload.microcycles[0].days = [];
  const { data, error } = await supabase.rpc('save_workout_program', { p_program_id: null, p_payload: payload, p_publish: false, p_student_id: null });
  if (error) throw error;
  return (data as { program_id: string }).program_id;
}

export function programStatusLabel(status: string): string {
  return status === 'published' ? 'Publicado' : status === 'archived' ? 'Arquivado' : 'Rascunho';
}

export function weekdayIndexFromDate(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return (new Date(y, (m || 1) - 1, d || 1).getDay() + 6) % 7;
}
