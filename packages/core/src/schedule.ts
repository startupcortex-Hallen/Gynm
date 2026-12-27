const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

export function todayISO(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidISODate(value: string | null | undefined): boolean {
  if (!value) return false;
  const match = ISO_DATE.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export function normalizeISODate(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = ISO_DATE.exec(value.trim());
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  return isValidISODate(iso) ? iso : null;
}

export function addDaysISO(iso: string, days: number): string {
  const match = ISO_DATE.exec(iso);
  if (!match) return iso;
  const base = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  base.setUTCDate(base.getUTCDate() + days);
  return `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, '0')}-${String(base.getUTCDate()).padStart(2, '0')}`;
}

/** 0 = segunda-feira … 6 = domingo */
export function weekdayOfISO(iso: string): number {
  const match = ISO_DATE.exec(iso);
  if (!match) return 0;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return (date.getUTCDay() + 6) % 7;
}

export function startOfWeekISO(iso: string): string {
  return addDaysISO(normalizeISODate(iso) ?? iso, -weekdayOfISO(iso));
}

export interface PlanDayScheduleInput {
  scheduled_date?: string | null;
  weekday?: number | null;
}

/**
 * Resolve a data de um dia de treino:
 * 1) usa a data definida pelo treinador (scheduled_date);
 * 2) senão, projeta a partir do dia da semana na semana correspondente do plano, ancorada na semana do início.
 */
export function dateForPlanDay(day: PlanDayScheduleInput, weekIndex: number, startDate?: string | null): string | null {
  const explicit = normalizeISODate(day.scheduled_date ?? null);
  if (explicit) return explicit;
  const start = normalizeISODate(startDate ?? null);
  if (!start || day.weekday == null || day.weekday < 0 || day.weekday > 6) return null;
  const monday = startOfWeekISO(start);
  return addDaysISO(monday, Math.max(0, weekIndex) * 7 + day.weekday);
}

export function isToday(iso: string | null | undefined, reference: Date = new Date()): boolean {
  return Boolean(iso) && normalizeISODate(iso) === todayISO(reference);
}
