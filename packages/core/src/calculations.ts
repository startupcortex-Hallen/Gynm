export interface OneRmEstimate {
  weightKg: number;
  reps: number;
  epley: number;
  brzycki: number;
  lombardi: number;
  average: number;
  reliable: boolean;
  note: string;
}

const round = (value: number, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

export function estimateOneRm(weightKg: number, reps: number): OneRmEstimate {
  if (!Number.isFinite(weightKg) || weightKg <= 0) throw new Error('A carga deve ser maior que zero.');
  if (!Number.isInteger(reps) || reps < 1 || reps > 20) throw new Error('As repetições devem estar entre 1 e 20.');
  if (reps === 1) {
    return { weightKg, reps, epley: weightKg, brzycki: weightKg, lombardi: weightKg, average: weightKg, reliable: true, note: 'Carga máxima registrada diretamente (1 repetição).' };
  }
  const epley = weightKg * (1 + reps / 30);
  const brzycki = reps < 37 ? (weightKg * 36) / (37 - reps) : Number.NaN;
  const lombardi = weightKg * reps ** 0.1;
  const values = [epley, brzycki, lombardi].filter(Number.isFinite);
  const reliable = reps <= 12;
  return {
    weightKg,
    reps,
    epley: round(epley),
    brzycki: round(brzycki),
    lombardi: round(lombardi),
    average: round(values.reduce((a, b) => a + b, 0) / values.length),
    reliable,
    note: reliable
      ? 'Estimativa matemática. Não representa um teste máximo real.'
      : 'Acima de 12 repetições a estimativa perde precisão e deve ser interpretada apenas como referência.',
  };
}

export function epley1Rm(weightKg: number, reps: number): number {
  return reps === 1 ? weightKg : round(weightKg * (1 + reps / 30));
}

export function brzycki1Rm(weightKg: number, reps: number): number {
  if (reps >= 37) return Number.NaN;
  return reps === 1 ? weightKg : round((weightKg * 36) / (37 - reps));
}

export function rpeToRir(rpe: number): number {
  return Math.max(0, Math.round(10 - rpe));
}

export function rirToRpe(rir: number): number {
  return Math.max(0, Math.min(10, 10 - rir));
}

export function setVolume(loadKg: number | null | undefined, reps: number | null | undefined): number {
  if (!loadKg || !reps || loadKg <= 0 || reps <= 0) return 0;
  return round(loadKg * reps, 2);
}

export function workingVolume(sets: Array<{ load_kg?: number | null; reps?: number | null; is_warmup?: boolean; completed?: boolean }>): number {
  return round(sets.reduce((total, item) => {
    if (item.is_warmup || item.completed === false) return total;
    return total + setVolume(item.load_kg, item.reps);
  }, 0), 1);
}

export function estimatedCalories(modalityMet: number, weightKg: number, durationMinutes: number): number {
  if (modalityMet <= 0 || weightKg <= 0 || durationMinutes <= 0) return 0;
  return Math.round((modalityMet * 3.5 * weightKg / 200) * durationMinutes);
}

export function maxHeartRate(age: number): number {
  return Math.round(208 - 0.7 * age);
}

export function heartRateZones(maxHr: number): Array<{ zone: string; label: string; min: number; max: number }> {
  return [
    { zone: 'Z1', label: 'Recuperação', min: Math.round(maxHr * 0.5), max: Math.round(maxHr * 0.6) },
    { zone: 'Z2', label: 'Base aeróbica', min: Math.round(maxHr * 0.6), max: Math.round(maxHr * 0.7) },
    { zone: 'Z3', label: 'Ritmo moderado', min: Math.round(maxHr * 0.7), max: Math.round(maxHr * 0.8) },
    { zone: 'Z4', label: 'Limiar', min: Math.round(maxHr * 0.8), max: Math.round(maxHr * 0.9) },
    { zone: 'Z5', label: 'Máximo', min: Math.round(maxHr * 0.9), max: maxHr },
  ];
}

export function zoneForHeartRate(age: number, bpm: number): string | null {
  if (!bpm || bpm <= 0) return null;
  const zones = heartRateZones(maxHeartRate(age));
  const match = zones.find((z) => bpm >= z.min && bpm <= z.max);
  return match ? match.zone : bpm < zones[0].min ? 'Abaixo de Z1' : 'Acima de Z5';
}

export function bodyMassIndex(weightKg: number, heightCm: number): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
  return round(weightKg / (heightCm / 100) ** 2, 1);
}

export function bmiClass(bmi: number): string {
  if (bmi < 18.5) return 'Abaixo da faixa de referência';
  if (bmi < 25) return 'Faixa de referência';
  if (bmi < 30) return 'Sobrepeso';
  return 'Obesidade';
}
