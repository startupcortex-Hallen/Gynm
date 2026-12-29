import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NutritionTotals } from '@vetor/core';
import { supabase } from './supabase';
import { isoToday } from './helpers';

export interface DietItem {
  id: string; position: number; food_id: string | null; food_name: string; quantity: number; unit: string; reference_portion: number;
  calories_kcal: number; protein_g: number; carbs_g: number; fat_g: number; fiber_g: number | null; photo_path: string | null; notes: string | null;
}
export interface DietMeal {
  id: string; name: string; time_label: string | null; instructions: string | null; photo_path: string | null; notes: string | null;
  position: number; items: DietItem[];
}
export interface DietDay {
  id: string; label: string; weekday: number | null; position: number; notes: string | null; meals: DietMeal[]; totals: NutritionTotals;
}
export interface DietNutritionist {
  id: string; full_name: string; avatar_path: string | null; phone: string | null; email: string | null;
  professional_registration: string | null; council: string | null; registration_uf: string | null; specialty: string | null;
}
export interface DietData {
  locked: boolean; enforced?: boolean; has_diet?: boolean;
  assignment?: { id: string; status: string; start_date: string | null; end_date: string | null; notes: string | null; assigned_at: string | null };
  plan?: { id: string; name: string; objective: string | null; description: string | null; start_date: string | null; end_date: string | null; status: string };
  version?: { id: string; version_no: number; published_at: string | null };
  nutritionist?: DietNutritionist | null;
  days?: DietDay[];
  cachedAt?: string;
}
export interface DietLogEntry { id: string; meal_id: string; meal_date: string; completed_at: string; meal_name: string; day_label: string; assignment_id: string | null; }

const dietCacheKey = (userId: string) => `limove.diet.${userId}`;

function normalizeDiet(raw: unknown): DietData {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as DietData;
  const days = (obj.days ?? []).map((day) => ({
    ...day,
    meals: [...(day.meals ?? [])].sort((a, b) => a.position - b.position).map((meal) => ({ ...meal, items: [...(meal.items ?? [])].sort((a, b) => a.position - b.position) })),
    totals: day.totals ?? { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 },
  })).sort((a, b) => a.position - b.position);
  return { ...obj, days };
}

export async function loadMyDiet(userId: string): Promise<DietData> {
  try {
    const { data, error } = await supabase.rpc('get_my_diet');
    if (!error) {
      const diet = normalizeDiet(data);
      if (!diet.locked) await AsyncStorage.setItem(dietCacheKey(userId), JSON.stringify({ ...diet, cachedAt: new Date().toISOString() })).catch(() => {});
      else await AsyncStorage.removeItem(dietCacheKey(userId)).catch(() => {});
      return diet;
    }
    const missing = error.code === 'PGRST202' || error.code === '42883' || /get_my_diet|does not exist|schema cache/i.test(error.message ?? '');
    if (missing) return { locked: false, has_diet: false, days: [] };
  } catch { /* tenta cache abaixo */ }
  const cached = await AsyncStorage.getItem(dietCacheKey(userId)).catch(() => null);
  if (cached) { try { return normalizeDiet(JSON.parse(cached)); } catch { /* cache inválido */ } }
  return { locked: false, has_diet: false, days: [], cachedAt: undefined };
}

export async function loadMyDietLogs(limit = 60): Promise<DietLogEntry[]> {
  const { data, error } = await supabase.rpc('get_my_diet_logs', { p_limit: limit });
  if (error) return [];
  if (!Array.isArray(data)) return [];
  return data as DietLogEntry[];
}

export async function setMealDone(params: { userId: string; assignmentId: string; mealId: string; completed: boolean; mealDate?: string }): Promise<string | null> {
  const mealDate = params.mealDate ?? isoToday();
  if (params.completed) {
    const { error } = await supabase.from('diet_meal_logs').upsert({ student_id: params.userId, assignment_id: params.assignmentId, meal_id: params.mealId, meal_date: mealDate, completed_at: new Date().toISOString() }, { onConflict: 'student_id,meal_id,meal_date', ignoreDuplicates: true });
    if (error) return error.message;
  } else {
    const { error } = await supabase.from('diet_meal_logs').delete().eq('student_id', params.userId).eq('meal_id', params.mealId).eq('meal_date', mealDate);
    if (error) return error.message;
  }
  return null;
}
