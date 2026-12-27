import { describe, expect, it } from 'vitest';
import {
  bodyMassIndex, brzycki1Rm, emptyDay, emptyMicrocycle, emptyProgramPayload, ensureWeeks, estimateOneRm, estimatedCalories,
  epley1Rm, formatClock, formatKg, formatTrainingCode, heartRateZones, maxHeartRate, methodSafety, normalizeTrainingCode,
  suggestProgression, summarizeProgram, validateProgramPayload, workingVolume,
} from '../src';

describe('cálculos de treino', () => {
  it('estima 1RM com três fórmulas e sinaliza repetições altas', () => {
    const result = estimateOneRm(100, 5);
    expect(result.epley).toBeCloseTo(116.7, 1);
    expect(result.brzycki).toBeCloseTo(112.5, 1);
    expect(result.lombardi).toBeCloseTo(117.5, 1);
    expect(result.reliable).toBe(true);
    expect(estimateOneRm(100, 1).average).toBe(100);
    expect(estimateOneRm(60, 15).reliable).toBe(false);
    expect(() => estimateOneRm(0, 5)).toThrow();
    expect(() => estimateOneRm(50, 21)).toThrow();
    expect(epley1Rm(100, 5)).toBe(116.7);
    expect(brzycki1Rm(100, 5)).toBe(112.5);
  });

  it('calcula volume apenas de séries de trabalho concluídas', () => {
    expect(workingVolume([
      { load_kg: 100, reps: 5, completed: true },
      { load_kg: 50, reps: 10, is_warmup: true, completed: true },
      { load_kg: 100, reps: 5, completed: false },
    ])).toBe(500);
  });

  it('estima calorias por MET e zonas de frequência cardíaca', () => {
    expect(estimatedCalories(7, 70, 30)).toBe(257);
    const max = maxHeartRate(30);
    expect(max).toBe(187);
    const zones = heartRateZones(max);
    expect(zones).toHaveLength(5);
    expect(zones[1].min).toBe(Math.round(max * 0.6));
  });

  it('calcula IMC sem diagnosticar', () => {
    expect(bodyMassIndex(70, 175)).toBe(22.9);
    expect(bodyMassIndex(0, 175)).toBeNull();
  });
});

describe('motor de progressão', () => {
  const base = { minReps: 8, maxReps: 12, targetRpe: 8, smallestIncrementKg: 2.5, maxIncrementPct: 0.05 };

  it('aumenta carga quando topo da faixa é atingido com esforço adequado', () => {
    const s = suggestProgression({ loadKg: 40, reps: 12, setsCompleted: 3, setsPlanned: 3, rpe: 7.5 }, base);
    expect(s.action).toBe('increase_load');
    expect(s.loadKg).toBe(42.5);
  });

  it('mantém carga e aumenta repetições no meio da faixa', () => {
    const s = suggestProgression({ loadKg: 40, reps: 10, setsCompleted: 3, setsPlanned: 3, rpe: 8 }, base);
    expect(s.action).toBe('increase_reps');
    expect(s.loadKg).toBe(40);
  });

  it('reduz carga quando o esforço ou as séries falham', () => {
    const s = suggestProgression({ loadKg: 100, reps: 8, setsCompleted: 2, setsPlanned: 3, rpe: 10 }, base);
    expect(s.action).toBe('reduce_load');
    expect(s.loadKg).toBe(95);
  });

  it('sugere deload após falhas recorrentes e não inventa dados sem histórico', () => {
    const deload = suggestProgression({ loadKg: 100, reps: 8, setsCompleted: 3, setsPlanned: 3, rpe: 9 }, { ...base, recentFailures: 3 });
    expect(deload.action).toBe('deload');
    expect(deload.loadKg).toBe(90);
    expect(suggestProgression(null, base).action).toBe('collect_more_data');
  });

  it('impede métodos avançados para iniciantes e forçadas sem supervisão', () => {
    expect(methodSafety('drop-set', 'beginner').allowed).toBe(false);
    expect(methodSafety('drop-set', 'advanced').allowed).toBe(true);
    expect(methodSafety('forcadas', 'advanced').allowed).toBe(false);
    expect(methodSafety('forcadas', 'advanced', { supervision: true }).allowed).toBe(true);
  });
});

describe('construtor de programas', () => {
  it('normaliza e copia semanas até a duração desejada', () => {
    const payload = { ...emptyProgramPayload(), duration_weeks: 4 };
    const week = emptyMicrocycle(1);
    week.days.push({ ...emptyDay(0), blocks: [{ block_type: 'main' as const, rounds: 1, rest_sec: 60, exercises: [] }] });
    payload.microcycles = [week];
    const result = ensureWeeks(payload);
    expect(result.microcycles).toHaveLength(4);
    expect(result.microcycles[3].days).toHaveLength(1);
    expect(result.microcycles[3].week_number).toBe(4);
  });

  it('valida campos essenciais do treino', () => {
    const payload = { ...emptyProgramPayload(), name: '   ' };
    payload.microcycles[0].days = [];
    const errors = validateProgramPayload(payload);
    expect(errors).toContain('Informe o nome do treino.');
    expect(errors).toContain('Adicione ao menos um dia de treino.');
  });

  it('calcula resumo do programa', () => {
    const payload = emptyProgramPayload();
    payload.microcycles[0].days = [{
      weekday: 0, label: 'A', title: 'Peito', blocks: [{
        block_type: 'main', rounds: 1, rest_sec: 60,
        exercises: [{ exercise_id: 'x', sets: 3, reps_min: 8, reps_max: 12, load_mode: 'kg', rest_sec: 90 }],
      }],
    }];
    const summary = summarizeProgram(payload);
    expect(summary.exercises).toBe(1);
    expect(summary.sets).toBe(3);
    expect(summary.sessions).toBe(1);
    expect(summary.duration).toBeGreaterThan(0);
  });
});

describe('formatação pt-BR', () => {
  it('formata código, carga e cronômetro', () => {
    expect(normalizeTrainingCode('abcd-efgh-ijkl')).toBe('ABCDEFGHIJKL');
    expect(formatTrainingCode('abcdefghijkl')).toBe('ABCD-EFGH-IJKL');
    expect(formatTrainingCode('abc')).toBe('ABC');
    expect(formatKg(12.5)).toContain('12,5 kg');
    expect(formatClock(65)).toBe('01:05');
  });
});
