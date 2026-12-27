import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE_PREFERENCE,
  applyHighContrastTokens,
  contrastRatio,
  getTheme,
  parseAppearancePreference,
  resolveColorMode,
  serializeAppearancePreference,
  storageKeyForUser,
  themeToCssVars,
} from '../src';

describe('preferências de aparência', () => {
  it('resolve modo automático pelo sistema', () => {
    expect(resolveColorMode('system', true)).toBe('dark');
    expect(resolveColorMode('system', false)).toBe('light');
    expect(resolveColorMode('light', true)).toBe('light');
    expect(resolveColorMode('dark', false)).toBe('dark');
  });

  it('faz parse seguro de preferências inválidas', () => {
    expect(parseAppearancePreference(null)).toEqual(DEFAULT_APPEARANCE_PREFERENCE);
    expect(parseAppearancePreference('{quebrado')).toEqual(DEFAULT_APPEARANCE_PREFERENCE);
    expect(parseAppearancePreference(JSON.stringify({ themeId: 'neon', appearance: 'neon', highContrast: 1 }))).toEqual({
      themeId: 'vetor', appearance: 'system', highContrast: true, reduceMotion: false,
    });
  });

  it('serializa e restaura a preferência', () => {
    const pref = { themeId: 'ocean' as const, appearance: 'light' as const, highContrast: true, reduceMotion: true };
    expect(parseAppearancePreference(serializeAppearancePreference(pref))).toEqual(pref);
  });

  it('isola a chave local por usuário', () => {
    expect(storageKeyForUser('a')).not.toBe(storageKeyForUser('b'));
    expect(storageKeyForUser(null)).toBe('vetor.appearance.guest');
  });

  it('gera variáveis CSS para todos os tokens e gráficos', () => {
    const vars = themeToCssVars(getTheme('royal', 'dark'));
    expect(vars['--color-primary']).toBe(getTheme('royal', 'dark').primary);
    expect(vars['--color-chart-5']).toBe(getTheme('royal', 'dark').chartColors[4]);
    expect(Object.keys(vars).length).toBeGreaterThan(60);
  });

  it('modo de alto contraste melhora tokens neutros', () => {
    for (const id of ['vetor', 'ocean', 'royal', 'sunset', 'ruby'] as const) {
      for (const mode of ['light', 'dark'] as const) {
        const base = getTheme(id, mode);
        const hc = applyHighContrastTokens(base);
        expect(contrastRatio(hc.textMuted, hc.background)).toBeGreaterThanOrEqual(contrastRatio(base.textMuted, base.background));
        expect(contrastRatio(hc.border, hc.surface)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
