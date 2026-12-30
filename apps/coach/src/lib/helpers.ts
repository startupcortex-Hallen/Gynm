export { formatKg, formatDuration, formatClock, formatDate, formatDateTime, formatRelativeDays, formatTrainingCode, normalizeTrainingCode, initials, pluralize, weekdayLabel, DIFFICULTY_LABELS, GOAL_LABELS, CARDIO_MODALITIES, modalityLabel, modalityMet, bodyMassIndex, bmiClass, estimateOneRm, estimatedCalories, maxHeartRate, heartRateZones, zoneForHeartRate, workingVolume, dayDurationMinutes } from '@vetor/core';

export function uuid(): string {
  const g = globalThis as unknown as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i += 1) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += hex[(Math.random() * 4 | 0) + 8];
    else out += hex[Math.random() * 16 | 0];
  }
  return out;
}

export function isoToday(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function greetingForNow(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

// Monta "CREF 123456-G/SP" sem duplicar a UF quando o número já termina com ela.
export function councilLabel(council: string | null | undefined, registration: string | null | undefined, uf: string | null | undefined): string {
  const c = (council ?? '').trim().toUpperCase() || 'CREF';
  const reg = (registration ?? '').trim();
  const u = (uf ?? '').trim().toUpperCase();
  if (!reg) return c;
  const base = reg.toUpperCase().startsWith(c) ? reg : `${c} ${reg}`;
  if (!u) return base;
  return new RegExp(`[/-]${u}$`, 'i').test(base) ? base : `${base}/${u}`;
}
