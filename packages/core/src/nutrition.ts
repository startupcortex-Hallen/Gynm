export const FOOD_UNITS = [
  { value: 'g', label: 'g' },
  { value: 'ml', label: 'ml' },
  { value: 'unidade', label: 'unidade(s)' },
  { value: 'colher', label: 'colher(es)' },
  { value: 'fatia', label: 'fatia(s)' },
  { value: 'porcao', label: 'porção(ões)' },
] as const;

export type FoodUnit = (typeof FOOD_UNITS)[number]['value'];

export interface NutritionValues {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number | null;
}

export interface NutritionTotals {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export const EMPTY_NUTRITION_TOTALS: NutritionTotals = { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 };

export interface Food extends NutritionValues {
  id: string;
  name: string;
  category_id?: string | null;
  category_name?: string | null;
  photo_path?: string | null;
  reference_portion: number;
  reference_unit: string;
  fiber_g?: number | null;
  source_name?: string | null;
  source_url?: string | null;
  status?: string;
  is_seed?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface FoodCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  sort_order?: number;
}

export interface DietItemNutrition extends NutritionValues {
  id?: string;
  food_name: string;
  quantity: number;
  unit: string;
  reference_portion: number;
  fiber_g?: number | null;
  photo_path?: string | null;
  notes?: string | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function safeNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Calcula os valores nutricionais para uma quantidade, respeitando a porção de referência do alimento. */
export function nutritionForQuantity(food: Pick<Food, 'reference_portion' | 'calories_kcal' | 'protein_g' | 'carbs_g' | 'fat_g'> & { fiber_g?: number | null }, quantity: number): NutritionValues {
  const reference = safeNumber(food.reference_portion);
  const qty = safeNumber(quantity);
  if (reference <= 0 || qty < 0) throw new Error('Quantidade ou porção de referência inválida.');
  const factor = qty / reference;
  return {
    calories_kcal: Math.round(safeNumber(food.calories_kcal) * factor * 100) / 100,
    protein_g: Math.round(safeNumber(food.protein_g) * factor * 100) / 100,
    carbs_g: Math.round(safeNumber(food.carbs_g) * factor * 100) / 100,
    fat_g: Math.round(safeNumber(food.fat_g) * factor * 100) / 100,
    fiber_g: food.fiber_g == null ? null : Math.round(safeNumber(food.fiber_g) * factor * 100) / 100,
  };
}

/** Soma os valores já calculados de itens/refeições/dias. */
export function sumNutrition(items: ReadonlyArray<Partial<NutritionValues> & { fiber_g?: number | null }>): NutritionTotals {
  const totals = items.reduce<NutritionTotals>((acc, item) => ({
    calories_kcal: acc.calories_kcal + safeNumber(item.calories_kcal),
    protein_g: acc.protein_g + safeNumber(item.protein_g),
    carbs_g: acc.carbs_g + safeNumber(item.carbs_g),
    fat_g: acc.fat_g + safeNumber(item.fat_g),
    fiber_g: acc.fiber_g + safeNumber(item.fiber_g),
  }), { ...EMPTY_NUTRITION_TOTALS });
  return {
    calories_kcal: round1(totals.calories_kcal),
    protein_g: round1(totals.protein_g),
    carbs_g: round1(totals.carbs_g),
    fat_g: round1(totals.fat_g),
    fiber_g: round1(totals.fiber_g),
  };
}

export function formatKcal(value: number | null | undefined): string {
  const n = safeNumber(value);
  return `${Math.round(n)} kcal`;
}

export function formatGrams(value: number | null | undefined, digits = 1): string {
  const n = safeNumber(value);
  const rounded = digits === 0 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${rounded.toLocaleString('pt-BR', { maximumFractionDigits: digits })} g`;
}

export function formatQuantity(value: number | null | undefined, unit?: string | null): string {
  const n = safeNumber(value);
  const text = Number.isInteger(n) ? String(n) : n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return unit ? `${text} ${unit}` : text;
}

/** Distribuição percentual de macronutrientes por energia (4/4/9 kcal por grama). */
export function macroDistribution(totals: Pick<NutritionTotals, 'protein_g' | 'carbs_g' | 'fat_g'>): { protein: number; carbs: number; fat: number } {
  const proteinKcal = safeNumber(totals.protein_g) * 4;
  const carbsKcal = safeNumber(totals.carbs_g) * 4;
  const fatKcal = safeNumber(totals.fat_g) * 9;
  const total = proteinKcal + carbsKcal + fatKcal;
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 };
  const protein = Math.round((proteinKcal / total) * 100);
  const carbs = Math.round((carbsKcal / total) * 100);
  return { protein, carbs, fat: Math.max(0, 100 - protein - carbs) };
}

export function mealTotals(meals: ReadonlyArray<{ items: ReadonlyArray<Partial<NutritionValues>> }> | null | undefined): NutritionTotals {
  const items = (meals ?? []).flatMap((meal) => meal.items ?? []);
  return sumNutrition(items);
}
