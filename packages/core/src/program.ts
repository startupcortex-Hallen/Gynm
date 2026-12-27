import type { ProgramPayload, WorkoutBlockPayload, WorkoutDayPayload, WorkoutExercisePayload, WorkoutMicrocyclePayload } from './types';

export const WEEKDAYS = [
  { value: 0, label: 'Segunda-feira', short: 'Seg' },
  { value: 1, label: 'Terça-feira', short: 'Ter' },
  { value: 2, label: 'Quarta-feira', short: 'Qua' },
  { value: 3, label: 'Quinta-feira', short: 'Qui' },
  { value: 4, label: 'Sexta-feira', short: 'Sex' },
  { value: 5, label: 'Sábado', short: 'Sáb' },
  { value: 6, label: 'Domingo', short: 'Dom' },
];

export function emptyExercise(exerciseId: string): WorkoutExercisePayload {
  return {
    exercise_id: exerciseId, equipment_id: null, sets: 3, reps_min: 8, reps_max: 12, load_mode: 'kg', load_kg: null,
    intensity_pct: null, rpe_target: 8, rest_sec: 90, tempo: null, duration_sec: null, notes: null,
    substitution_allowed: true, progression_rule: {},
  };
}

export function emptyBlock(): WorkoutBlockPayload {
  return { block_type: 'main', group_key: null, method_id: null, rounds: 1, rest_sec: 90, label: 'Bloco principal', exercises: [] };
}

export function emptyDay(weekday = 0): WorkoutDayPayload {
  return { weekday, scheduled_date: null, label: `Dia ${String.fromCharCode(65 + weekday)}`, title: 'Novo treino', focus: '', estimated_duration_min: 45, blocks: [emptyBlock()], cardio_programs: [] };
}

export function emptyMicrocycle(weekNumber = 1): WorkoutMicrocyclePayload {
  return {
    week_number: weekNumber, label: `Semana ${weekNumber}`, mesocycle_position: 1, mesocycle_name: 'Adaptação', mesocycle_focus: 'Técnica e base',
    mesocycle_start_week: 1, mesocycle_end_week: 4, is_deload: false, volume_multiplier: 1, intensity_multiplier: 1, notes: '', days: [],
  };
}

export function emptyProgramPayload(): ProgramPayload {
  return {
    name: 'Novo treino', objective: 'Hipertrofia', description: '', level: 'beginner', frequency_per_week: 3, duration_weeks: 4,
    estimated_duration_min: 50, change_summary: 'Versão inicial', microcycles: [emptyMicrocycle(1)],
  };
}

export function copyMicrocycle(source: WorkoutMicrocyclePayload, weekNumber: number): WorkoutMicrocyclePayload {
  const clone = JSON.parse(JSON.stringify(source)) as WorkoutMicrocyclePayload;
  clone.week_number = weekNumber;
  clone.label = `Semana ${weekNumber}`;
  return clone;
}

export function ensureWeeks(payload: ProgramPayload): ProgramPayload {
  const count = Math.max(1, Math.min(52, payload.duration_weeks ?? payload.microcycles.length ?? 1));
  const weeks = [...payload.microcycles];
  while (weeks.length < count) {
    weeks.push(copyMicrocycle(weeks[weeks.length - 1] ?? emptyMicrocycle(weeks.length + 1), weeks.length + 1));
  }
  return { ...payload, duration_weeks: count, microcycles: weeks.slice(0, count).map((week, index) => ({ ...week, week_number: index + 1 })) };
}

function exerciseSeconds(exercise: WorkoutExercisePayload): number {
  if (exercise.load_mode === 'time' && exercise.duration_sec) {
    return exercise.duration_sec * Math.max(1, exercise.sets) + (exercise.rest_sec ?? 60) * Math.max(0, exercise.sets - 1);
  }
  const reps = ((exercise.reps_min ?? 8) + (exercise.reps_max ?? 12)) / 2;
  const tempo = exercise.tempo ? exercise.tempo.split('-').reduce((sum, part) => sum + (Number(part) || 0), 0) : 3;
  const setSeconds = reps * Math.max(1, tempo);
  return (setSeconds + (exercise.rest_sec ?? 60)) * Math.max(1, exercise.sets);
}

export function blockDurationMinutes(block: WorkoutBlockPayload): number {
  const rounds = Math.max(1, block.rounds ?? 1);
  const exerciseTotal = block.exercises.reduce((sum, ex) => sum + exerciseSeconds(ex), 0);
  return Math.round(((exerciseTotal * rounds) + (block.rest_sec ?? 0) * rounds) / 60);
}

export function dayDurationMinutes(day: WorkoutDayPayload): number {
  const training = day.blocks.reduce((sum, block) => sum + blockDurationMinutes(block), 0);
  const cardio = (day.cardio_programs ?? []).reduce((sum, item) => sum + (item.duration_min ?? 0), 0);
  return training + cardio;
}

export function microcycleDurationMinutes(week: WorkoutMicrocyclePayload): number {
  return week.days.reduce((sum, day) => sum + dayDurationMinutes(day), 0);
}

export function summarizeProgram(payload: ProgramPayload): { exercises: number; sets: number; sessions: number; duration: number; blocks: number } {
  const firstWeek = payload.microcycles[0];
  const days = firstWeek?.days ?? [];
  let exercises = 0;
  let sets = 0;
  let blocks = 0;
  for (const day of days) {
    for (const block of day.blocks) {
      blocks += 1;
      for (const exercise of block.exercises) {
        exercises += 1;
        sets += exercise.sets;
      }
    }
  }
  return { exercises, sets, sessions: days.length, duration: firstWeek ? microcycleDurationMinutes(firstWeek) : 0, blocks };
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function reorderById<T extends { id?: string }>(items: T[], fromId: string, toId: string): T[] {
  const from = items.findIndex((item) => item.id === fromId);
  const to = items.findIndex((item) => item.id === toId);
  return moveItem(items, from, to);
}

export function validateProgramPayload(payload: ProgramPayload): string[] {
  const errors: string[] = [];
  if (!payload.name.trim()) errors.push('Informe o nome do treino.');
  if (!payload.microcycles.length) errors.push('Adicione ao menos uma semana.');
  if (!payload.microcycles.some((week) => week.days.length > 0)) errors.push('Adicione ao menos um dia de treino.');
  const weekNumbers = new Set<number>();
  for (const week of payload.microcycles) {
    if (weekNumbers.has(week.week_number)) errors.push(`Semana ${week.week_number} duplicada.`);
    weekNumbers.add(week.week_number);
    if ((week.volume_multiplier ?? 1) <= 0 || (week.volume_multiplier ?? 1) > 3) errors.push(`Multiplicador de volume inválido na semana ${week.week_number}.`);
    for (const day of week.days) {
      if (!day.title.trim()) errors.push(`Dia sem título na semana ${week.week_number}.`);
      if (day.scheduled_date && !/^\d{4}-\d{2}-\d{2}$/.test(day.scheduled_date)) errors.push(`Data inválida em "${day.title}" (use AAAA-MM-DD).`);
      for (const block of day.blocks) {
        for (const exercise of block.exercises) {
          if (!exercise.exercise_id) errors.push(`Exercício sem seleção em "${day.title}".`);
          if (exercise.sets < 1 || exercise.sets > 20) errors.push(`Séries inválidas em "${day.title}".`);
          if (exercise.reps_min < 1 || exercise.reps_max < exercise.reps_min) errors.push(`Faixa de repetições inválida em "${day.title}".`);
          if (exercise.rest_sec != null && (exercise.rest_sec < 0 || exercise.rest_sec > 900)) errors.push(`Descanso inválido em "${day.title}".`);
        }
      }
    }
  }
  return errors;
}
