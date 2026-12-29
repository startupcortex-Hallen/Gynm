import type { Food, NutritionValues } from '@vetor/core';
import { nutritionForQuantity, sumNutrition } from '@vetor/core';

export interface DietItemRow {
  id: string;
  meal_id: string;
  position: number;
  food_id: string | null;
  food_name: string;
  quantity: number;
  unit: string;
  reference_portion: number;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  photo_path: string | null;
  notes: string | null;
}

export interface DietMealRow {
  id: string;
  day_id: string;
  position: number;
  name: string;
  time_label: string | null;
  instructions: string | null;
  photo_path: string | null;
  notes: string | null;
  items: DietItemRow[];
}

export interface DietDayRow {
  id: string;
  version_id: string;
  position: number;
  label: string;
  weekday: number | null;
  notes: string | null;
  meals: DietMealRow[];
}

export interface DietVersionRow {
  id: string;
  plan_id: string;
  version_no: number;
  status: 'draft' | 'published' | 'superseded';
  notes: string | null;
  change_summary: string | null;
  based_on_version_id?: string | null;
  created_at: string;
  published_at: string | null;
}

export interface DietPlanDetail {
  id: string;
  student_id: string;
  nutritionist_id: string | null;
  name: string;
  objective: string | null;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  current_version_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  student?: { id: string; full_name: string; email: string | null; birth_date?: string | null; biological_sex?: string | null; height_cm?: number | null; city?: string | null } | null;
  nutritionist?: { full_name: string } | null;
}

export interface MealTemplateRow {
  id: string;
  name: string;
  description: string | null;
  time_label: string | null;
  photo_path: string | null;
  notes: string | null;
  status: string;
  items?: Array<{ id: string; food_id: string; quantity: number; unit: string; position: number; notes: string | null; photo_path: string | null; food?: Food | null }>;
}

export const WEEKDAYS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Livre (sem dia fixo)' },
  { value: 1, label: 'Segunda-feira' },
  { value: 2, label: 'Terça-feira' },
  { value: 3, label: 'Quarta-feira' },
  { value: 4, label: 'Quinta-feira' },
  { value: 5, label: 'Sexta-feira' },
  { value: 6, label: 'Sábado' },
  { value: 0, label: 'Domingo' },
];

export function weekdayLabel(value: number | null | undefined): string {
  if (value == null) return 'Livre';
  return WEEKDAYS.find((d) => d.value === value)?.label ?? 'Livre';
}

export function itemsTotals(items: ReadonlyArray<DietItemRow | { calories_kcal?: number; protein_g?: number; carbs_g?: number; fat_g?: number; fiber_g?: number | null }> | null | undefined) {
  return sumNutrition(items ?? []);
}

export function dayTotals(day: DietDayRow) {
  return itemsTotals(day.meals.flatMap((meal) => meal.items));
}

export function mealTotals(meal: DietMealRow) {
  return itemsTotals(meal.items);
}

export function foodPreview(food: Food, quantity: number): NutritionValues {
  return nutritionForQuantity(food, quantity);
}

export function mealIconName(_name: string | null | undefined): 'sunny' | 'restaurant' | 'moon' | 'cafe' | 'nutrition' {
  return 'nutrition';
}
