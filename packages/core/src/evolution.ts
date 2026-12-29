export type PhaseType = 'bulking' | 'cutting' | 'maintenance' | 'recomposition' | 'conditioning' | 'custom';
export type PhaseStatus = 'planned' | 'active' | 'completed' | 'interrupted';
export type GoalStatus = 'active' | 'achieved' | 'missed' | 'cancelled';
export type EvolutionSource = 'student' | 'professional';

export const PHASE_TYPES: Array<{ value: PhaseType; label: string; description: string }> = [
  { value: 'bulking', label: 'Bulking', description: 'Superávit calórico controlado para ganho de massa.' },
  { value: 'cutting', label: 'Cutting', description: 'Déficit calórico controlado para redução de gordura.' },
  { value: 'maintenance', label: 'Manutenção', description: 'Preservar peso e composição atuais.' },
  { value: 'recomposition', label: 'Recomposição corporal', description: 'Reduzir gordura e ganhar massa simultaneamente.' },
  { value: 'conditioning', label: 'Condicionamento físico', description: 'Melhorar capacidade aeróbica e desempenho.' },
  { value: 'custom', label: 'Personalizado', description: 'Objetivo definido pelo profissional.' },
];

export const PHASE_TYPE_LABELS: Record<PhaseType, string> = {
  bulking: 'Bulking', cutting: 'Cutting', maintenance: 'Manutenção', recomposition: 'Recomposição corporal', conditioning: 'Condicionamento físico', custom: 'Personalizado',
};

export const PHASE_STATUS_LABELS: Record<PhaseStatus, string> = {
  planned: 'Planejada', active: 'Em andamento', completed: 'Concluída', interrupted: 'Interrompida',
};

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Ativa', achieved: 'Atingida', missed: 'Não atingida', cancelled: 'Cancelada',
};

export const PHOTO_POSES = ['Frontal', 'Lateral', 'Posterior', 'Extra'] as const;
export type PhotoPose = (typeof PHOTO_POSES)[number];

export interface MeasureField { key: string; label: string; group: 'upper' | 'torso' | 'lower' | 'other'; }

export const EVOLUTION_MEASURE_FIELDS: MeasureField[] = [
  { key: 'arm_right_cm', label: 'Braço direito', group: 'upper' },
  { key: 'arm_left_cm', label: 'Braço esquerdo', group: 'upper' },
  { key: 'forearm_right_cm', label: 'Antebraço direito', group: 'upper' },
  { key: 'forearm_left_cm', label: 'Antebraço esquerdo', group: 'upper' },
  { key: 'chest_cm', label: 'Peitoral', group: 'torso' },
  { key: 'waist_cm', label: 'Cintura', group: 'torso' },
  { key: 'abdomen_cm', label: 'Abdômen', group: 'torso' },
  { key: 'hip_cm', label: 'Quadril', group: 'torso' },
  { key: 'thigh_right_cm', label: 'Coxa direita', group: 'lower' },
  { key: 'thigh_left_cm', label: 'Coxa esquerda', group: 'lower' },
  { key: 'calf_right_cm', label: 'Panturrilha direita', group: 'lower' },
  { key: 'calf_left_cm', label: 'Panturrilha esquerda', group: 'lower' },
];

export const EVOLUTION_EXTRA_MEASURES: MeasureField[] = [
  { key: 'neck_cm', label: 'Pescoço', group: 'other' },
  { key: 'shoulder_cm', label: 'Ombros', group: 'other' },
];

export const BODY_FAT_METHODS = ['Dobras cutâneas', 'Bioimpedância', 'DEXA', 'BOD POD', 'Antropometria (fita)', 'Estimativa por circunferências', 'Outro'];

export interface ChartMetric { key: string; label: string; unit: 'kg' | 'cm' | '%'; keys?: string[]; }

export const EVOLUTION_CHART_METRICS: ChartMetric[] = [
  { key: 'weight_kg', label: 'Peso', unit: 'kg', keys: ['weight_kg'] },
  { key: 'waist_cm', label: 'Cintura', unit: 'cm', keys: ['waist_cm'] },
  { key: 'abdomen_cm', label: 'Abdômen', unit: 'cm', keys: ['abdomen_cm'] },
  { key: 'chest_cm', label: 'Peitoral', unit: 'cm', keys: ['chest_cm'] },
  { key: 'arm_avg_cm', label: 'Braços', unit: 'cm', keys: ['arm_right_cm', 'arm_left_cm'] },
  { key: 'thigh_avg_cm', label: 'Coxas', unit: 'cm', keys: ['thigh_right_cm', 'thigh_left_cm'] },
  { key: 'calf_avg_cm', label: 'Panturrilhas', unit: 'cm', keys: ['calf_right_cm', 'calf_left_cm'] },
  { key: 'body_fat_pct', label: 'Gordura', unit: '%', keys: ['body_fat_pct'] },
  { key: 'muscle_mass_kg', label: 'Massa muscular', unit: 'kg', keys: ['muscle_mass_kg'] },
];

export const EVOLUTION_PERIODS: Array<{ value: string; label: string; days: number | null }> = [
  { value: '30', label: '30 dias', days: 30 },
  { value: '90', label: '90 dias', days: 90 },
  { value: '180', label: '6 meses', days: 180 },
  { value: '365', label: '12 meses', days: 365 },
  { value: 'all', label: 'Tudo', days: null },
];

export const GOAL_METRIC_OPTIONS: Array<{ value: string; label: string; unit: string }> = [
  { value: 'weight_kg', label: 'Peso', unit: 'kg' },
  { value: 'waist_cm', label: 'Cintura', unit: 'cm' },
  { value: 'abdomen_cm', label: 'Abdômen', unit: 'cm' },
  { value: 'chest_cm', label: 'Peitoral', unit: 'cm' },
  { value: 'arm_right_cm', label: 'Braço direito', unit: 'cm' },
  { value: 'thigh_right_cm', label: 'Coxa direita', unit: 'cm' },
  { value: 'body_fat_pct', label: 'Gordura corporal', unit: '%' },
  { value: 'muscle_mass_kg', label: 'Massa muscular', unit: 'kg' },
  { value: 'custom', label: 'Outra métrica', unit: '' },
];

export function phaseTypeLabel(type: string | null | undefined): string {
  return PHASE_TYPE_LABELS[(type ?? '') as PhaseType] ?? (type || 'Fase');
}

export function phaseStatusLabel(status: string | null | undefined): string {
  return PHASE_STATUS_LABELS[(status ?? '') as PhaseStatus] ?? (status || '—');
}

export function goalStatusLabel(status: string | null | undefined): string {
  return GOAL_STATUS_LABELS[(status ?? '') as GoalStatus] ?? (status || '—');
}

export function calcBmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (!weightKg || !heightCm || heightCm <= 0) return null;
  const meters = heightCm / 100;
  const bmi = weightKg / (meters * meters);
  return Number.isFinite(bmi) ? Math.round(bmi * 10) / 10 : null;
}

/** Valor numérico de uma métrica em uma avaliação; médias para métricas bilaterais. */
export function measurementMetric(measurement: Record<string, unknown> | null | undefined, metricKey: string): number | null {
  if (!measurement) return null;
  const metric = EVOLUTION_CHART_METRICS.find((m) => m.key === metricKey);
  const keys = metric?.keys ?? (GOAL_METRIC_OPTIONS.some((g) => g.value === metricKey) ? [metricKey] : []);
  const values = keys.map((k) => measurement[k]).filter((v): v is number => v != null && Number.isFinite(Number(v))).map(Number);
  if (!values.length) return null;
  if (values.length === 1) return values[0];
  return Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10;
}

/** Fase vigente em uma data (YYYY-MM-DD): maior prioridade para a fase que contém a data. */
export function phaseAtDate<T extends { start_date: string; end_date: string | null; expected_end_date?: string | null; status?: string | null }>(phases: T[], dateISO: string): T | null {
  const date = dateISO.slice(0, 10);
  const candidates = phases.filter((p) => p.start_date.slice(0, 10) <= date && (!p.end_date || p.end_date.slice(0, 10) >= date));
  if (!candidates.length) return null;
  return candidates.sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
}

export function currentPhase<T extends { start_date: string; status?: string | null }>(phases: T[]): T | null {
  const active = phases.find((p) => p.status === 'active');
  if (active) return active;
  return [...phases].sort((a, b) => b.start_date.localeCompare(a.start_date))[0] ?? null;
}

export function periodCutoffISO(period: string): string | null {
  const found = EVOLUTION_PERIODS.find((p) => p.value === period);
  if (!found || found.days == null) return null;
  const date = new Date();
  date.setDate(date.getDate() - found.days);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function filterMeasurementsByPeriod<T extends { measured_at: string }>(rows: T[], period: string): T[] {
  const cutoff = periodCutoffISO(period);
  if (!cutoff) return rows;
  return rows.filter((row) => row.measured_at.slice(0, 10) >= cutoff);
}

export function deltaLabel(current: number | null | undefined, previous: number | null | undefined, unit = ''): string | null {
  if (current == null || previous == null) return null;
  const diff = Number(current) - Number(previous);
  if (!Number.isFinite(diff)) return null;
  const rounded = Math.round(diff * 10) / 10;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ''}`;
}
