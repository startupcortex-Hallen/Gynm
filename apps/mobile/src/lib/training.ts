import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { uuid } from './helpers';

export interface PlannedExercise { id: string; exercise_id: string; name: string; illustration_key: string | null; primary_muscle: string | null; primary_muscle_group_id: string | null; equipment_id: string | null; equipment_name: string | null; equipment_illustration_key: string | null; sets: number; reps_min: number; reps_max: number; load_mode: string; load_kg: number | null; intensity_pct: number | null; rpe_target: number | null; rest_sec: number; tempo: string | null; duration_sec: number | null; notes: string | null; substitution_allowed: boolean; }
export interface PlanBlock { id: string; block_type: string; label: string | null; group_key: string | null; method_id: string | null; rounds: number; rest_sec: number; exercises: PlannedExercise[]; }
export interface PlanCardio { id: string; modality: string; title: string; description: string | null; duration_min: number | null; distance_km: number | null; target_zone: string | null; }
export interface PlanDay { id: string; weekday: number | null; scheduled_date: string | null; label: string; title: string; focus: string | null; estimated_duration_min: number | null; blocks: PlanBlock[]; cardio: PlanCardio[]; }
export interface PlanWeek { id: string; week_number: number; label: string; is_deload: boolean; volume_multiplier: number; intensity_multiplier: number; notes: string | null; days: PlanDay[]; }
export interface ActiveTraining { assignment: { id: string; program_id: string; program_version_id: string; pending_version_id: string | null; pending_version_no: number | null; update_policy: string; start_date: string | null; end_date: string | null; activated_at: string | null; notes: string | null; created_by: string | null; program: { name: string; objective: string | null; description: string | null; level: string }; professional?: { name: string; council: string | null; registration: string | null; registration_uf: string | null } | null; version: { version_no: number; duration_weeks: number; frequency_per_week: number; estimated_duration_min: number } | null }; weeks: PlanWeek[]; cachedAt?: string; }

const cacheKey = (userId: string) => `vetor.training.${userId}`;

async function readTrainingCache(userId: string): Promise<ActiveTraining | null> {
  try { const cached = await AsyncStorage.getItem(cacheKey(userId)); return cached ? (JSON.parse(cached) as ActiveTraining) : null; } catch { return null; }
}

function mapRpcTraining(payload: Record<string, any>): ActiveTraining | null {
  const assignment = payload.assignment;
  if (!assignment) return null;
  const exercises = new Map<string, Record<string, any>>((payload.exercises ?? []).map((e: Record<string, any>) => [String(e.id), e]));
  const equipments = new Map<string, { name: string; illustration_key: string | null }>((payload.equipment ?? []).map((e: Record<string, any>) => [String(e.id), { name: String(e.name ?? ''), illustration_key: e.illustration_key ?? null }]));
  const byPosition = (a: Record<string, any>, b: Record<string, any>) => Number(a.position ?? 0) - Number(b.position ?? 0);
  const weeks: PlanWeek[] = [...((payload.microcycles ?? []) as Array<Record<string, any>>)].sort((a, b) => Number(a.week_number) - Number(b.week_number)).map((m) => ({
    id: m.id, week_number: Number(m.week_number), label: String(m.label ?? `Semana ${m.week_number}`), is_deload: Boolean(m.is_deload), volume_multiplier: Number(m.volume_multiplier ?? 1), intensity_multiplier: Number(m.intensity_multiplier ?? 1), notes: m.notes ?? null,
    days: [...((m.days ?? []) as Array<Record<string, any>>)].sort(byPosition).map((d) => ({
      id: d.id, weekday: d.weekday == null ? null : Number(d.weekday), scheduled_date: (d.scheduled_date as string | null) ?? null, label: String(d.label ?? 'A'), title: String(d.title ?? 'Treino'), focus: d.focus ?? null, estimated_duration_min: d.estimated_duration_min == null ? null : Number(d.estimated_duration_min),
      blocks: [...((d.blocks ?? []) as Array<Record<string, any>>)].sort(byPosition).map((b) => ({
        id: b.id, block_type: String(b.block_type ?? 'main'), label: b.label ?? null, group_key: b.group_key ?? null, method_id: b.method_id ?? null, rounds: Number(b.rounds ?? 1), rest_sec: Number(b.rest_sec ?? 60),
        exercises: [...((b.exercises ?? []) as Array<Record<string, any>>)].sort(byPosition).map((e) => {
          const ex = exercises.get(String(e.exercise_id));
          const eqId: string | null = (e.equipment_id as string | null) ?? (Array.isArray(ex?.equipment_ids) && ex.equipment_ids.length ? String(ex.equipment_ids[0]) : null);
          const eqInfo = eqId ? equipments.get(eqId) ?? null : null;
          return { id: e.id, exercise_id: e.exercise_id, name: String(ex?.name ?? 'Exercício'), illustration_key: ex?.illustration_key ?? null, primary_muscle: ex?.primary_muscle_name ?? null, primary_muscle_group_id: ex?.primary_muscle_group_id ?? null, equipment_id: eqId, equipment_name: eqInfo?.name ?? null, equipment_illustration_key: eqInfo?.illustration_key ?? null, sets: Number(e.sets ?? 3), reps_min: Number(e.reps_min ?? 8), reps_max: Number(e.reps_max ?? 12), load_mode: String(e.load_mode ?? 'kg'), load_kg: e.load_kg == null ? null : Number(e.load_kg), intensity_pct: e.intensity_pct == null ? null : Number(e.intensity_pct), rpe_target: e.rpe_target == null ? null : Number(e.rpe_target), rest_sec: Number(e.rest_sec ?? 90), tempo: e.tempo ?? null, duration_sec: e.duration_sec == null ? null : Number(e.duration_sec), notes: e.notes ?? null, substitution_allowed: e.substitution_allowed !== false };
        }),
      })),
      cardio: [...((d.cardio ?? []) as Array<Record<string, any>>)].sort(byPosition).map((c) => ({ id: c.id, modality: String(c.modality), title: String(c.title), description: c.description ?? null, duration_min: c.duration_min == null ? null : Number(c.duration_min), distance_km: c.distance_km == null ? null : Number(c.distance_km), target_zone: c.target_zone ?? null })),
    })),
  }));
  return {
    assignment: {
      id: assignment.id, program_id: assignment.program_id, program_version_id: assignment.program_version_id, pending_version_id: assignment.pending_version_id ?? null, pending_version_no: assignment.pending_version_no ?? null, update_policy: assignment.update_policy, start_date: assignment.start_date, end_date: assignment.end_date, activated_at: assignment.activated_at, notes: assignment.notes, created_by: assignment.created_by, program: assignment.program, professional: assignment.professional ?? null, version: assignment.version,
    }, weeks, cachedAt: new Date().toISOString(),
  };
}

async function fetchActiveTraining(userId: string): Promise<ActiveTraining | null> {
  const { data, error } = await supabase.rpc('get_my_training');
  if (!error) {
    const payload = (data ?? {}) as Record<string, any>;
    if (payload.locked || !payload.assignment) { await AsyncStorage.removeItem(cacheKey(userId)).catch(() => {}); return null; }
    const result = mapRpcTraining(payload);
    if (!result) { await AsyncStorage.removeItem(cacheKey(userId)).catch(() => {}); return null; }
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(result)).catch(() => {});
    return result;
  }
  const missing = error.code === 'PGRST202' || error.code === '42883' || /get_my_training|does not exist|schema cache/i.test(error.message ?? '');
  if (!missing) throw error;
  return fetchActiveTrainingLegacy(userId);
}

async function fetchActiveTrainingLegacy(userId: string): Promise<ActiveTraining | null> {
  const { data: assignmentRow, error } = await supabase
      .from('training_assignments')
      .select('*, program:workout_programs!training_assignments_program_id_fkey(name, objective, description, level), version:workout_program_versions!training_assignments_program_version_id_fkey(version_no, duration_weeks, frequency_per_week, estimated_duration_min), pending_version:workout_program_versions!training_assignments_pending_version_id_fkey(version_no)')
      .eq('student_id', userId).eq('status', 'active').order('activated_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    if (!assignmentRow) { await AsyncStorage.removeItem(cacheKey(userId)); return null; }
    const assignment = assignmentRow as unknown as Record<string, any>;
    const versionId = assignment.program_version_id as string;

    // Uma única consulta aninhada traz semanas, dias, blocos, exercícios e cardio.
    // Isso reduz de 6 para 3 idas ao servidor e evita cair no timeout em redes lentas.
    const { data: microData, error: microError } = await supabase
      .from('training_microcycles')
      .select('*, days:workout_program_days(*, blocks:workout_program_blocks(*, exercises:workout_program_exercises(*)), cardio:cardio_programs(*))')
      .eq('version_id', versionId)
      .order('week_number');
    if (microError) throw microError;
    const micros = (microData ?? []) as Array<Record<string, any>>;
    const rawExercises: Array<Record<string, any>> = [];
    for (const m of micros) for (const d of (m.days ?? []) as Array<Record<string, any>>) for (const b of (d.blocks ?? []) as Array<Record<string, any>>) for (const e of (b.exercises ?? []) as Array<Record<string, any>>) rawExercises.push(e);
    const exIds = [...new Set(rawExercises.map((e) => e.exercise_id as string))];
    const [exerciseRes, equipRes] = await Promise.all([
      exIds.length ? supabase.from('exercises').select('id, name, illustration_key, primary_muscle_group_id, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name), exercise_equipment(equipment_id)').in('id', exIds) : Promise.resolve({ data: [], error: null }),
      supabase.from('equipment').select('id, name, illustration_key'),
    ]);
    const exMap = new Map(((exerciseRes.data ?? []) as unknown as Array<Record<string, any>>).map((e) => [e.id as string, e]));
    const eqMap = new Map(((equipRes.data ?? []) as Array<{ id: string; name: string; illustration_key: string | null }>).map((e) => [e.id, { name: e.name, illustration_key: e.illustration_key ?? null }]));
    const byPosition = (a: Record<string, any>, b: Record<string, any>) => Number(a.position ?? 0) - Number(b.position ?? 0);

    const weeks: PlanWeek[] = micros.map((m) => ({
      id: m.id, week_number: Number(m.week_number), label: String(m.label ?? `Semana ${m.week_number}`), is_deload: Boolean(m.is_deload), volume_multiplier: Number(m.volume_multiplier ?? 1), intensity_multiplier: Number(m.intensity_multiplier ?? 1), notes: m.notes ?? null,
      days: [...((m.days ?? []) as Array<Record<string, any>>)].sort(byPosition).map((d) => ({
        id: d.id, weekday: d.weekday == null ? null : Number(d.weekday), scheduled_date: (d.scheduled_date as string | null) ?? null, label: String(d.label ?? 'A'), title: String(d.title ?? 'Treino'), focus: d.focus ?? null, estimated_duration_min: d.estimated_duration_min == null ? null : Number(d.estimated_duration_min),
        blocks: [...((d.blocks ?? []) as Array<Record<string, any>>)].sort(byPosition).map((b) => ({
          id: b.id, block_type: String(b.block_type ?? 'main'), label: b.label ?? null, group_key: b.group_key ?? null, method_id: b.method_id ?? null, rounds: Number(b.rounds ?? 1), rest_sec: Number(b.rest_sec ?? 60),
          exercises: [...((b.exercises ?? []) as Array<Record<string, any>>)].sort(byPosition).map((e) => {
            const ex = exMap.get(e.exercise_id); const exEquipId = ((ex?.exercise_equipment as Array<{ equipment_id: string }> | undefined)?.[0]?.equipment_id ?? null); const eqId = (e.equipment_id as string | null) ?? exEquipId; const eqInfo = eqId ? eqMap.get(eqId) : null;
            return { id: e.id, exercise_id: e.exercise_id, name: String(ex?.name ?? 'Exercício'), illustration_key: ex?.illustration_key ?? null, primary_muscle: ex?.primary_muscle?.name ?? null, primary_muscle_group_id: ex?.primary_muscle_group_id ?? null, equipment_id: eqId, equipment_name: eqInfo?.name ?? null, equipment_illustration_key: eqInfo?.illustration_key ?? null, sets: Number(e.sets ?? 3), reps_min: Number(e.reps_min ?? 8), reps_max: Number(e.reps_max ?? 12), load_mode: String(e.load_mode ?? 'kg'), load_kg: e.load_kg == null ? null : Number(e.load_kg), intensity_pct: e.intensity_pct == null ? null : Number(e.intensity_pct), rpe_target: e.rpe_target == null ? null : Number(e.rpe_target), rest_sec: Number(e.rest_sec ?? 90), tempo: e.tempo ?? null, duration_sec: e.duration_sec == null ? null : Number(e.duration_sec), notes: e.notes ?? null, substitution_allowed: e.substitution_allowed !== false };
          }),
        })),
        cardio: [...((d.cardio ?? []) as Array<Record<string, any>>)].sort(byPosition).map((c) => ({ id: c.id, modality: String(c.modality), title: String(c.title), description: c.description ?? null, duration_min: c.duration_min == null ? null : Number(c.duration_min), distance_km: c.distance_km == null ? null : Number(c.distance_km), target_zone: c.target_zone ?? null })),
      })),
    }));

    const result: ActiveTraining = {
      assignment: {
        id: assignment.id, program_id: assignment.program_id, program_version_id: assignment.program_version_id, pending_version_id: assignment.pending_version_id ?? null, pending_version_no: assignment.pending_version?.version_no ?? null, update_policy: assignment.update_policy, start_date: assignment.start_date, end_date: assignment.end_date, activated_at: assignment.activated_at, notes: assignment.notes, created_by: assignment.created_by, program: assignment.program, professional: assignment.professional ?? null, version: assignment.version,
      }, weeks, cachedAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(result)).catch(() => {});
    return result;
}

export async function loadActiveTraining(userId: string, options?: { force?: boolean }): Promise<ActiveTraining | null> {
  void options;
  const cached = await readTrainingCache(userId);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((_, reject) => { timer = setTimeout(() => reject(new Error('offline-timeout')), 12000); });
    const fresh = await Promise.race([fetchActiveTraining(userId), timeout]);
    return fresh;
  } catch {
    return cached;
  } finally { if (timer) clearTimeout(timer); }
}

export interface LocalSet { id: string; clientUuid: string; setNumber: number; isWarmup: boolean; plannedReps: number; reps: number | null; loadKg: number | null; durationSec: number | null; rpe: number | null; rir: number | null; completed: boolean; completedAt: string | null; }
export interface LocalExercise { id: string; clientUuid: string; programExerciseId: string | null; exerciseId: string; name: string; illustrationKey: string | null; primaryMuscle: string | null; primaryMuscleGroupId: string | null; equipmentId: string | null; equipmentName: string | null; equipmentIllustrationKey?: string | null; position: number; planned: Record<string, unknown>; status: 'pending' | 'active' | 'completed' | 'skipped'; notes: string | null; sets: LocalSet[]; }
export interface LocalSession { id: string; clientUuid: string; assignmentId: string; programVersionId: string; microcycleId: string; programDayId: string; dayTitle: string; status: 'in_progress' | 'paused' | 'completed'; startedAt: string; endedAt: string | null; pausedAt: string | null; pausedAccumSec: number; activeSeconds: number; notes: string | null; perceivedEffort: number | null; exercises: LocalExercise[]; userId: string; }
interface QueuedMutation { sessionId: string; mutation: { mutation_id: string; entity: 'session' | 'session_exercise' | 'set'; data: Record<string, unknown> }; }
export interface HistoryEntry { date: string; loadKg: number; reps: number; estimated1RM: number; }

const sessionKey = (id: string) => `vetor.session.${id}`;
const queueKey = 'vetor.syncQueue';
const historyKey = (userId: string) => `vetor.history.${userId}`;
const lastSessionKey = (userId: string) => `vetor.lastSession.${userId}`;

export async function getQueuedMutations(): Promise<QueuedMutation[]> { try { const raw = await AsyncStorage.getItem(queueKey); return raw ? JSON.parse(raw) as QueuedMutation[] : []; } catch { return []; } }
async function saveQueue(items: QueuedMutation[]) { await AsyncStorage.setItem(queueKey, JSON.stringify(items)).catch(() => {}); }
export async function pendingMutationCount(): Promise<number> { return (await getQueuedMutations()).length; }
async function enqueue(sessionId: string, entity: QueuedMutation['mutation']['entity'], data: Record<string, unknown>) {
  const items = await getQueuedMutations();
  items.push({ sessionId, mutation: { mutation_id: uuid(), entity, data } });
  await saveQueue(items);
}

function sessionData(session: LocalSession): Record<string, unknown> {
  return { id: session.id, client_uuid: session.clientUuid, assignment_id: session.assignmentId, program_version_id: session.programVersionId, microcycle_id: session.microcycleId, program_day_id: session.programDayId, day_title: session.dayTitle, status: session.status, started_at: session.startedAt, ended_at: session.endedAt, active_seconds: session.activeSeconds, notes: session.notes, perceived_effort: session.perceivedEffort };
}
function exerciseData(sessionId: string, ex: LocalExercise): Record<string, unknown> {
  return { id: ex.id, client_uuid: ex.clientUuid, session_id: sessionId, program_exercise_id: ex.programExerciseId, exercise_id: ex.exerciseId, equipment_id: ex.equipmentId, position: ex.position, planned: ex.planned, status: ex.status, notes: ex.notes };
}
function setData(ex: LocalExercise, s: LocalSet): Record<string, unknown> {
  return { id: s.id, client_uuid: s.clientUuid, session_exercise_id: ex.id, set_number: s.setNumber, is_warmup: s.isWarmup, planned_reps: s.plannedReps, reps: s.reps, load_kg: s.loadKg, duration_sec: s.durationSec, rpe: s.rpe, rir: s.rir, completed: s.completed, completed_at: s.completedAt };
}

export async function saveLocalSession(session: LocalSession): Promise<void> { await AsyncStorage.setItem(sessionKey(session.id), JSON.stringify(session)).catch(() => {}); }
export async function getLocalSession(id: string): Promise<LocalSession | null> { try { const raw = await AsyncStorage.getItem(sessionKey(id)); return raw ? JSON.parse(raw) as LocalSession : null; } catch { return null; } }

export function computeActiveSeconds(session: LocalSession): number {
  const now = session.endedAt ? new Date(session.endedAt).getTime() : Date.now();
  const pausedNow = session.pausedAt ? (now - new Date(session.pausedAt).getTime()) / 1000 : 0;
  return Math.max(0, Math.round((now - new Date(session.startedAt).getTime()) / 1000 - session.pausedAccumSec - pausedNow));
}

export async function startLocalSession(params: { userId: string; training: ActiveTraining; week: PlanWeek; day: PlanDay }): Promise<LocalSession> {
  const { userId, training, week, day } = params;
  const id = uuid();
  const startedAt = new Date().toISOString();
  const plannedExercises = day.blocks.flatMap((b) => b.exercises.map((e) => ({ e, b })));
  const exercises: LocalExercise[] = plannedExercises.map(({ e, b }, index) => {
    const idEx = uuid();
    return {
      id: idEx, clientUuid: idEx, programExerciseId: e.id, exerciseId: e.exercise_id, name: e.name, illustrationKey: e.illustration_key, primaryMuscle: e.primary_muscle, primaryMuscleGroupId: e.primary_muscle_group_id, equipmentId: e.equipment_id, equipmentName: e.equipment_name, equipmentIllustrationKey: e.equipment_illustration_key ?? null, position: index,
      planned: { sets: e.sets, reps_min: e.reps_min, reps_max: e.reps_max, load_mode: e.load_mode, load_kg: e.load_kg, intensity_pct: e.intensity_pct, rpe_target: e.rpe_target, rest_sec: e.rest_sec, tempo: e.tempo, duration_sec: e.duration_sec, notes: e.notes, substitution_allowed: e.substitution_allowed, block_type: b.block_type, block_label: b.label, block_position: b.exercises[0]?.id === e.id ? 0 : undefined, group_key: b.group_key, rounds: b.rounds, block_rest_sec: b.rest_sec, method_id: b.method_id },
      status: index === 0 ? 'active' : 'pending', notes: null,
      sets: Array.from({ length: e.sets }, (_, i) => ({ id: uuid(), clientUuid: '', setNumber: i + 1, isWarmup: false, plannedReps: e.reps_max, reps: null, loadKg: e.load_kg, durationSec: null, rpe: null, rir: null, completed: false, completedAt: null })),
    };
  });
  exercises.forEach((ex) => ex.sets.forEach((s) => { s.clientUuid = s.id; }));
  const session: LocalSession = { id, clientUuid: id, assignmentId: training.assignment.id, programVersionId: training.assignment.program_version_id, microcycleId: week.id, programDayId: day.id, dayTitle: day.title, status: 'in_progress', startedAt, endedAt: null, pausedAt: null, pausedAccumSec: 0, activeSeconds: 0, notes: null, perceivedEffort: null, exercises, userId };
  await saveLocalSession(session);
  await AsyncStorage.setItem(lastSessionKey(userId), id).catch(() => {});
  await enqueue(id, 'session', sessionData(session));
  for (const ex of exercises) await enqueue(id, 'session_exercise', exerciseData(id, ex));
  void flushQueue();
  return session;
}

export async function flushQueue(): Promise<{ synced: number; pending: number; error?: string }> {
  const items = await getQueuedMutations();
  if (!items.length) return { synced: 0, pending: 0 };
  const groups = new Map<string, QueuedMutation[]>();
  for (const item of items) { const list = groups.get(item.sessionId) ?? []; list.push(item); groups.set(item.sessionId, list); }
  let synced = 0; const failedIds = new Set<string>(); let lastError: string | undefined;
  for (const [sessionId, group] of groups) {
    try {
      const { data, error } = await supabase.rpc('sync_workout_batch', { p_session_id: sessionId, p_mutations: group.map((g) => g.mutation) });
      if (error) throw error; void data; synced += group.length; group.forEach((g) => failedIds.add(g.mutation.mutation_id));
    } catch (e) { lastError = e instanceof Error ? e.message : 'Falha de sincronização'; }
  }
  const remaining = items.filter((item) => !failedIds.has(item.mutation.mutation_id));
  await saveQueue(remaining);
  return { synced, pending: remaining.length, error: lastError };
}

export async function pauseOrResume(session: LocalSession): Promise<LocalSession> {
  const now = Date.now();
  let next: LocalSession;
  if (session.status === 'paused') next = { ...session, status: 'in_progress', pausedAccumSec: session.pausedAccumSec + (session.pausedAt ? (now - new Date(session.pausedAt).getTime()) / 1000 : 0), pausedAt: null, activeSeconds: computeActiveSeconds(session) };
  else next = { ...session, status: 'paused', pausedAt: new Date().toISOString(), activeSeconds: computeActiveSeconds(session) };
  await saveLocalSession(next); await enqueue(next.id, 'session', sessionData(next)); void flushQueue(); return next;
}

export async function completeLocalSet(session: LocalSession, exerciseIndex: number, setIndex: number, values: { reps: number | null; loadKg: number | null; durationSec: number | null; rpe: number | null }): Promise<LocalSession> {
  const now = new Date().toISOString();
  const exercises = session.exercises.map((ex, ei) => ei !== exerciseIndex ? ex : { ...ex, status: 'active' as const, sets: ex.sets.map((s, si) => si !== setIndex ? s : { ...s, reps: values.reps, loadKg: values.loadKg, durationSec: values.durationSec, rpe: values.rpe, rir: values.rpe != null ? Math.max(0, Math.round(10 - values.rpe)) : null, completed: true, completedAt: now }) });
  const next: LocalSession = { ...session, exercises, activeSeconds: computeActiveSeconds(session) };
  await saveLocalSession(next);
  const ex = next.exercises[exerciseIndex]; const s = ex.sets[setIndex];
  await enqueue(next.id, 'set', setData(ex, s)); void flushQueue(); return next;
}

export async function skipExercise(session: LocalSession, exerciseIndex: number, replacement?: { exerciseId: string; name: string; illustrationKey: string | null; primaryMuscle: string | null; primaryMuscleGroupId: string | null }, reason?: string): Promise<LocalSession> {
  const exercises = session.exercises.map((ex, i) => {
    if (i !== exerciseIndex) return ex;
    if (replacement) return { ...ex, exerciseId: replacement.exerciseId, name: replacement.name, illustrationKey: replacement.illustrationKey, primaryMuscle: replacement.primaryMuscle, primaryMuscleGroupId: replacement.primaryMuscleGroupId, equipmentId: null, equipmentName: null, status: 'active' as const, sets: ex.sets.map((s) => ({ ...s, reps: null, loadKg: null, durationSec: null, rpe: null, completed: false, completedAt: null })) };
    return { ...ex, status: 'skipped' as const };
  });
  let next: LocalSession = { ...session, exercises };
  if (!replacement) {
    const nextIdx = exercises.findIndex((e, i) => i > exerciseIndex && e.status !== 'completed' && e.status !== 'skipped');
    if (nextIdx >= 0) exercises[nextIdx] = { ...exercises[nextIdx], status: 'active' };
  }
  next = { ...next, exercises, activeSeconds: computeActiveSeconds(session) };
  await saveLocalSession(next); await enqueue(next.id, 'session_exercise', exerciseData(next.id, next.exercises[exerciseIndex]));
  if (replacement) { try { await supabase.from('exercise_substitutions').insert({ session_exercise_id: next.exercises[exerciseIndex].id, original_exercise_id: session.exercises[exerciseIndex].exerciseId, replacement_exercise_id: replacement.exerciseId, reason: reason ?? 'Substituição durante o treino', created_by: session.userId }); } catch { /* será registrada quando houver conexão */ } }
  void flushQueue(); return next;
}

export async function advanceExerciseIfDone(session: LocalSession, exerciseIndex: number): Promise<LocalSession> {
  const ex = session.exercises[exerciseIndex]; if (!ex) return session;
  const allDone = ex.sets.every((s) => s.completed);
  if (!allDone) return session;
  const exercises = session.exercises.map((e, i) => i === exerciseIndex ? { ...e, status: 'completed' as const } : e);
  const nextIdx = exercises.findIndex((e, i) => i > exerciseIndex && e.status !== 'completed' && e.status !== 'skipped');
  if (nextIdx >= 0) exercises[nextIdx] = { ...exercises[nextIdx], status: 'active' };
  const next = { ...session, exercises, activeSeconds: computeActiveSeconds(session) }; await saveLocalSession(next); await enqueue(next.id, 'session_exercise', exerciseData(next.id, exercises[exerciseIndex])); void flushQueue(); return next;
}

export async function finishLocalSession(session: LocalSession, notes: string | null, perceivedEffort: number | null): Promise<LocalSession> {
  const endedAt = new Date().toISOString(); const activeSeconds = computeActiveSeconds({ ...session, endedAt, pausedAt: null });
  const exercises = session.exercises.map((ex) => ({ ...ex, status: ex.sets.some((s) => s.completed) || ex.status === 'skipped' ? ex.status : 'skipped' as const }));
  const next: LocalSession = { ...session, exercises, status: 'completed', endedAt, pausedAt: null, activeSeconds, notes, perceivedEffort };
  await saveLocalSession(next); await enqueue(next.id, 'session', sessionData(next));
  const history = await getHistory(next.userId);
  for (const ex of next.exercises) {
    const best = ex.sets.filter((s) => s.completed && s.reps && (s.loadKg ?? 0) > 0).sort((a, b) => ((b.loadKg ?? 0) * (1 + (b.reps ?? 0) / 30)) - ((a.loadKg ?? 0) * (1 + (a.reps ?? 0) / 30)))[0];
    if (best) { const entry: HistoryEntry = { date: endedAt, loadKg: best.loadKg ?? 0, reps: best.reps ?? 0, estimated1RM: Math.round((best.loadKg ?? 0) * (1 + (best.reps ?? 0) / 30) * 10) / 10 }; history[ex.exerciseId] = [entry, ...(history[ex.exerciseId] ?? [])].slice(0, 12); }
  }
  await AsyncStorage.setItem(historyKey(next.userId), JSON.stringify(history)).catch(() => {});
  await appendLocalSessionLog(next.userId, { id: next.id, dateISO: localDateISO(endedAt), startedAt: next.startedAt, endedAt, dayTitle: next.dayTitle, programDayId: next.programDayId, activeSeconds });
  await AsyncStorage.removeItem(lastSessionKey(next.userId)).catch(() => {});
  void flushQueue(); return next;
}

export interface LocalSessionLogEntry { id: string; dateISO: string; startedAt: string; endedAt: string | null; dayTitle: string; programDayId: string; activeSeconds: number; }
const sessionLogKey = (userId: string) => `vetor.sessionLog.${userId}`;
function localDateISO(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export async function getLocalSessionLog(userId: string): Promise<LocalSessionLogEntry[]> {
  try { const raw = await AsyncStorage.getItem(sessionLogKey(userId)); return raw ? (JSON.parse(raw) as LocalSessionLogEntry[]) : []; } catch { return []; }
}
async function appendLocalSessionLog(userId: string, entry: LocalSessionLogEntry): Promise<void> {
  const list = await getLocalSessionLog(userId);
  const next = [entry, ...list.filter((e) => e.id !== entry.id)].slice(0, 60);
  await AsyncStorage.setItem(sessionLogKey(userId), JSON.stringify(next)).catch(() => {});
}

export async function getHistory(userId: string): Promise<Record<string, HistoryEntry[]>> { try { const raw = await AsyncStorage.getItem(historyKey(userId)); return raw ? JSON.parse(raw) as Record<string, HistoryEntry[]> : {}; } catch { return {}; } }
export async function getUnfinishedSession(userId: string): Promise<LocalSession | null> { const id = await AsyncStorage.getItem(lastSessionKey(userId)).catch(() => null); if (!id) return null; const s = await getLocalSession(id); return s && s.status !== 'completed' ? s : null; }
export async function clearLastSession(userId: string) { await AsyncStorage.removeItem(lastSessionKey(userId)).catch(() => {}); }
