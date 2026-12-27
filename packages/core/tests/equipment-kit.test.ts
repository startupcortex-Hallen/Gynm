import { describe, expect, it } from 'vitest';
import {
  EQUIPMENT_KIT, EQUIPMENT_KIT_CATEGORIES, EQUIPMENT_KIT_KEYS, addDaysISO, dateForPlanDay, emptyDay, equipmentKitByCategory,
  equipmentKitGrouped, equipmentKitLabel, getEquipmentKitItem, isToday, isValidISODate, normalizeISODate, resolveEquipmentKitKey,
  startOfWeekISO, suggestEquipmentKitKey, todayISO, validateProgramPayload, weekdayOfISO,
} from '../src';

describe('kit 3D de aparelhos', () => {
  it('cobre todas as categorias com chaves únicas e desenhos vetoriais', () => {
    expect(EQUIPMENT_KIT_KEYS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(EQUIPMENT_KIT_KEYS).size).toBe(EQUIPMENT_KIT_KEYS.length);
    for (const category of EQUIPMENT_KIT_CATEGORIES) {
      const items = equipmentKitByCategory(category.id);
      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item.shapes.length).toBeGreaterThan(0);
        expect(item.category).toBe(category.id);
        expect(item.name.length).toBeGreaterThan(2);
      }
    }
    expect(equipmentKitGrouped().reduce((sum, group) => sum + group.items.length, 0)).toBe(EQUIPMENT_KIT.length);
  });

  it('resolve chaves antigas, atuais e desconhecidas', () => {
    expect(resolveEquipmentKitKey('equipment-machine')).toBe('weight-stack-machine');
    expect(resolveEquipmentKitKey('equipment-treadmill')).toBe('treadmill');
    expect(resolveEquipmentKitKey('leg-press')).toBe('leg-press');
    expect(resolveEquipmentKitKey('equipment-nao-existe')).toBe('weight-stack-machine');
    expect(resolveEquipmentKitKey(null)).toBe('weight-stack-machine');
    expect(getEquipmentKitItem('equipment-dumbbell').key).toBe('dumbbells');
    expect(equipmentKitLabel('cable-row')).toContain('Remada');
  });

  it('sugere o ícone correto pelo nome do aparelho', () => {
    expect(suggestEquipmentKitKey('Cadeira extensora')).toBe('leg-extension');
    expect(suggestEquipmentKitKey('Supino máquina')).toBe('chest-press');
    expect(suggestEquipmentKitKey('Puxada alta')).toBe('lat-pulldown');
    expect(suggestEquipmentKitKey('Abdutora')).toBe('hip-abductor');
    expect(suggestEquipmentKitKey('Esteira')).toBe('treadmill');
    expect(suggestEquipmentKitKey('Rosca bíceps máquina')).toBe('biceps-curl');
    expect(suggestEquipmentKitKey('Aparelho inexistente xyz')).toBeNull();
  });
});

describe('agenda de dias de treino', () => {
  it('valida e normaliza datas ISO', () => {
    expect(isValidISODate('2026-12-26')).toBe(true);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('26/12/2026')).toBe(false);
    expect(normalizeISODate('2026-12-26T10:00:00Z')).toBe('2026-12-26');
    expect(normalizeISODate('2026-13-01')).toBeNull();
  });

  it('soma dias e calcula dia da semana com segunda = 0', () => {
    expect(addDaysISO('2026-12-26', 1)).toBe('2026-12-27');
    expect(addDaysISO('2026-12-28', -1)).toBe('2026-12-27');
    expect(weekdayOfISO('2026-12-21')).toBe(0);
    expect(weekdayOfISO('2026-12-26')).toBe(5);
    expect(weekdayOfISO('2026-12-27')).toBe(6);
    expect(startOfWeekISO('2026-12-26')).toBe('2026-12-21');
  });

  it('usa a data explícita do treinador e projeta pela semana de início quando ausente', () => {
    expect(dateForPlanDay({ scheduled_date: '2027-01-04', weekday: 2 }, 0, '2026-12-21')).toBe('2027-01-04');
    expect(dateForPlanDay({ scheduled_date: null, weekday: 0 }, 0, '2026-12-23')).toBe('2026-12-21');
    expect(dateForPlanDay({ scheduled_date: null, weekday: 5 }, 0, '2026-12-21')).toBe('2026-12-26');
    expect(dateForPlanDay({ scheduled_date: null, weekday: 0 }, 1, '2026-12-21')).toBe('2026-12-28');
    expect(dateForPlanDay({ scheduled_date: null, weekday: null }, 0, '2026-12-21')).toBeNull();
    expect(dateForPlanDay({ scheduled_date: null, weekday: 0 }, 0, null)).toBeNull();
  });

  it('identifica hoje e inclui data no payload padrão', () => {
    expect(isToday('2026-12-26', new Date(2026, 11, 26, 10, 0, 0))).toBe(true);
    expect(isToday('2026-12-25', new Date(2026, 11, 26, 10, 0, 0))).toBe(false);
    expect(todayISO(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(emptyDay(2).scheduled_date).toBeNull();
    const payload = {
      name: 'Teste', level: 'beginner' as const, duration_weeks: 1, change_summary: '',
      microcycles: [{ week_number: 1, days: [{ ...emptyDay(0), title: 'Dia A', scheduled_date: 'data-invalida' }] }],
    };
    expect(validateProgramPayload(payload).some((message) => message.includes('Data inválida'))).toBe(true);
  });
});
