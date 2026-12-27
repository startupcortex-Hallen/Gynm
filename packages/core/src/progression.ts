import { estimateOneRm } from './calculations';
import type { Difficulty } from './types';

export interface PerformanceSnapshot {
  loadKg: number;
  reps: number;
  setsCompleted: number;
  setsPlanned: number;
  rpe?: number | null;
}

export interface ProgressionContext {
  minReps: number;
  maxReps: number;
  targetRpe?: number | null;
  smallestIncrementKg?: number;
  maxIncrementPct?: number;
  recentFailures?: number;
}

export type ProgressionAction = 'increase_load' | 'increase_reps' | 'maintain' | 'reduce_load' | 'deload' | 'collect_more_data';

export interface ProgressionSuggestion {
  action: ProgressionAction;
  loadKg: number | null;
  repTarget: string;
  reason: string;
  confidence: 'low' | 'medium' | 'high';
  safetyNote: string;
}

const roundToIncrement = (value: number, increment: number) => Math.round(value / increment) * increment;

export function suggestProgression(last: PerformanceSnapshot | null, context: ProgressionContext): ProgressionSuggestion {
  const increment = Math.max(0.25, context.smallestIncrementKg ?? 2.5);
  const maxPct = Math.min(0.1, Math.max(0.01, context.maxIncrementPct ?? 0.05));
  const safetyNote = 'Sugestão determinística baseada no histórico. Aplique somente com boa técnica e sem dor.';

  if (!last || last.setsCompleted <= 0 || !Number.isFinite(last.loadKg) || last.loadKg <= 0) {
    return {
      action: 'collect_more_data', loadKg: last?.loadKg ?? null, repTarget: `${context.minReps}–${context.maxReps}`,
      reason: 'Ainda não há série concluída com carga suficiente para projetar progressão.', confidence: 'low', safetyNote,
    };
  }

  const targetRpe = context.targetRpe ?? 8;
  const allSetsDone = last.setsCompleted >= last.setsPlanned;
  const topOfRange = last.reps >= context.maxReps;
  const effortOk = last.rpe == null || last.rpe <= targetRpe + 0.5;

  if ((context.recentFailures ?? 0) >= 2) {
    return {
      action: 'deload', loadKg: roundToIncrement(last.loadKg * 0.9, increment), repTarget: `${context.minReps}–${context.maxReps}`,
      reason: 'Duas sessões recentes sem concluir a meta. Reduza a carga em cerca de 10% e recupere a qualidade das séries.',
      confidence: 'medium', safetyNote,
    };
  }

  if (!allSetsDone || (last.rpe != null && last.rpe > targetRpe + 0.5)) {
    return {
      action: 'reduce_load', loadKg: roundToIncrement(last.loadKg * 0.95, increment), repTarget: `${context.minReps}–${Math.max(context.minReps, last.reps)}`,
      reason: 'A meta de séries ou o esforço ficou acima do alvo. Uma redução discreta favorece técnica e consistência.',
      confidence: 'medium', safetyNote,
    };
  }

  if (topOfRange && effortOk) {
    const proposed = Math.min(last.loadKg * (1 + maxPct), last.loadKg + Math.max(increment, last.loadKg * maxPct));
    return {
      action: 'increase_load', loadKg: roundToIncrement(proposed, increment), repTarget: `${context.minReps}–${context.maxReps}`,
      reason: `Todas as séries concluídas, topo da faixa (${context.maxReps} reps) atingido com esforço dentro do alvo.`,
      confidence: last.rpe == null ? 'medium' : 'high', safetyNote,
    };
  }

  return {
    action: 'increase_reps', loadKg: last.loadKg, repTarget: `${Math.min(context.maxReps, last.reps + 1)}–${context.maxReps}`,
    reason: 'Mantenha a carga e avance uma repetição por vez até dominar o topo da faixa com técnica.',
    confidence: 'medium', safetyNote,
  };
}

export function stagnationDetected(history: Array<{ loadKg: number; reps: number }>, minimumSessions = 3): boolean {
  if (history.length < minimumSessions) return false;
  const window = history.slice(-minimumSessions);
  const first = window[0];
  return window.every((item) => item.loadKg <= first.loadKg && item.reps <= first.reps && !(item.loadKg > first.loadKg || item.reps > first.reps));
}

export function relativeIntensity(loadKg: number, estimated1Rm: number): number | null {
  if (!loadKg || !estimated1Rm || estimated1Rm <= 0) return null;
  return Math.round((loadKg / estimated1Rm) * 1000) / 10;
}

export interface MethodSafety {
  methodSlug: string;
  allowed: boolean;
  reasons: string[];
  requiresSupervision: boolean;
}

const HIGH_COMPLEXITY_METHODS = new Set(['drop-set', 'rest-pause', 'cluster-set', 'giant-set', 'fst-7', 'myo-reps', 'forcadas', 'pos-exaustao', 'pre-exaustao']);

export function methodSafety(methodSlug: string, level: Difficulty, options?: { supervision?: boolean; hasInjuryRestrictions?: boolean }): MethodSafety {
  const reasons: string[] = [];
  let requiresSupervision = methodSlug === 'forcadas';
  let allowed = true;
  if (level === 'beginner' && HIGH_COMPLEXITY_METHODS.has(methodSlug)) {
    allowed = false;
    reasons.push('Método de maior complexidade metabólica; priorize métodos lineares no início.');
  }
  if (options?.hasInjuryRestrictions && methodSlug !== 'tradicional' && HIGH_COMPLEXITY_METHODS.has(methodSlug)) {
    allowed = false;
    reasons.push('Há restrições informadas na anamnese; revise o método manualmente antes de aplicar.');
  }
  if (requiresSupervision && !options?.supervision) {
    allowed = false;
    reasons.push('Repetições forçadas exigem supervisão profissional presencial.');
  }
  return { methodSlug, allowed, reasons, requiresSupervision };
}

export function progressionPreview(loadKg: number, reps: number): number {
  return estimateOneRm(loadKg, reps).average;
}
