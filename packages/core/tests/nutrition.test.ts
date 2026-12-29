import { describe, expect, it } from 'vitest';
import { EMPTY_NUTRITION_TOTALS, FOOD_UNITS, formatGrams, formatKcal, formatQuantity, macroDistribution, nutritionForQuantity, sumNutrition } from '../src';

const food = { reference_portion: 100, calories_kcal: 159, protein_g: 32, carbs_g: 0, fat_g: 2.5, fiber_g: 0 };

describe('Cálculos nutricionais', () => {
  it('respeita a porção de referência ao calcular a quantidade', () => {
    expect(nutritionForQuantity(food, 100)).toMatchObject({ calories_kcal: 159, protein_g: 32, fat_g: 2.5 });
    expect(nutritionForQuantity(food, 50)).toMatchObject({ calories_kcal: 79.5, protein_g: 16, fat_g: 1.25 });
    expect(nutritionForQuantity(food, 150).calories_kcal).toBe(238.5);
    expect(nutritionForQuantity(food, 0).calories_kcal).toBe(0);
  });

  it('mantém fibra nula quando a fonte não informa fibra', () => {
    const result = nutritionForQuantity({ ...food, fiber_g: null }, 50);
    expect(result.fiber_g).toBeNull();
  });

  it('rejeita quantidade negativa e porção inválida', () => {
    expect(() => nutritionForQuantity(food, -10)).toThrow();
    expect(() => nutritionForQuantity({ ...food, reference_portion: 0 }, 100)).toThrow();
  });

  it('soma itens e arredonda os totais', () => {
    const totals = sumNutrition([
      { calories_kcal: 100.14, protein_g: 10.1, carbs_g: 20.2, fat_g: 2.2, fiber_g: 1.1 },
      { calories_kcal: 50.25, protein_g: 5.2, carbs_g: 1.1, fat_g: 1.3, fiber_g: 0.4 },
    ]);
    expect(totals).toEqual({ calories_kcal: 150.4, protein_g: 15.3, carbs_g: 21.3, fat_g: 3.5, fiber_g: 1.5 });
    expect(sumNutrition([])).toEqual(EMPTY_NUTRITION_TOTALS);
  });

  it('calcula a distribuição dos macronutrientes por energia', () => {
    expect(macroDistribution({ protein_g: 100, carbs_g: 200, fat_g: 50 })).toEqual({ protein: 24, carbs: 48, fat: 28 });
    expect(macroDistribution({ protein_g: 0, carbs_g: 0, fat_g: 0 })).toEqual({ protein: 0, carbs: 0, fat: 0 });
  });

  it('formata kcal, gramas e quantidades em pt-BR', () => {
    expect(formatKcal(123.4)).toBe('123 kcal');
    expect(formatGrams(12.34)).toBe('12,3 g');
    expect(formatGrams(12.6, 0)).toBe('13 g');
    expect(formatQuantity(2, 'unidade')).toBe('2 unidade');
    expect(formatQuantity(12.5, 'g')).toBe('12,5 g');
    expect(FOOD_UNITS.map((u) => u.value)).toContain('g');
  });
});
