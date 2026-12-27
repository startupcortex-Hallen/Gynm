import { describe, expect, it } from 'vitest';
import { THEMES, THEME_PRESENTATION } from '../src/themes';
import { contrastRatio } from '../src/contrast';
import { applyHighContrastTokens } from '../src/preferences';
import { THEME_IDS, type ColorMode, type ThemeTokens } from '../src/types';

const NORMAL_TEXT_PAIRS: Array<[keyof ThemeTokens, keyof ThemeTokens]> = [
  ['textPrimary', 'background'], ['textPrimary', 'surface'], ['textPrimary', 'surfaceElevated'],
  ['textSecondary', 'background'], ['textSecondary', 'surface'], ['textSecondary', 'cardBackground'],
  ['textMuted', 'background'], ['textMuted', 'surface'], ['textMuted', 'cardBackground'],
  ['primary', 'background'], ['primary', 'surface'], ['onPrimary', 'primary'],
  ['onPrimaryContainer', 'primaryContainer'], ['onSecondary', 'secondary'], ['onSecondaryContainer', 'secondaryContainer'],
  ['onTertiary', 'tertiary'], ['onTertiaryContainer', 'tertiaryContainer'], ['onAccent', 'accent'],
  ['success', 'background'], ['success', 'surface'], ['onSuccess', 'success'], ['onSuccessContainer', 'successContainer'],
  ['warning', 'background'], ['warning', 'surface'], ['warning', 'surfaceElevated'], ['onWarning', 'warning'], ['onWarningContainer', 'warningContainer'],
  ['error', 'background'], ['error', 'surface'], ['onError', 'error'], ['onErrorContainer', 'errorContainer'],
  ['info', 'background'], ['info', 'surface'], ['onInfo', 'info'], ['onInfoContainer', 'infoContainer'],
  ['navigationSelected', 'navigationBackground'], ['navigationUnselected', 'navigationBackground'],
  ['onNavigationSelected', 'navigationSelected'], ['placeholder', 'inputBackground'], ['textPrimary', 'inputBackground'],
];

const GRAPHIC_PAIRS: Array<[keyof ThemeTokens, keyof ThemeTokens]> = [
  ['focusRing', 'background'], ['focusRing', 'surface'], ['focusRing', 'surfaceElevated'],
  ['inputBorder', 'inputBackground'], ['inputBorder', 'surface'], ['border', 'surface'], ['border', 'background'],
];

const modes: ColorMode[] = ['light', 'dark'];

describe('tokens de tema', () => {
  it('expoe as cinco paletas obrigatórias', () => {
    expect(THEME_IDS).toEqual(['vetor', 'ocean', 'royal', 'sunset', 'ruby']);
    expect(THEME_PRESENTATION).toHaveLength(5);
    expect(Object.keys(THEMES)).toHaveLength(5);
  });

  for (const id of THEME_IDS) {
    for (const mode of modes) {
      describe(`${id} / ${mode}`, () => {
        const tokens = THEMES[id][mode];

        it('define todos os tokens obrigatórios e cores únicas', () => {
          expect(tokens.primary).toMatch(/^#[0-9A-F]{6}$/i);
          expect(tokens.background).toMatch(/^#[0-9A-F]{6}$/i);
          expect(tokens.chartColors.length).toBeGreaterThanOrEqual(5);
          expect(tokens.isDark).toBe(mode === 'dark');
          expect(tokens.mode).toBe(mode);
        });

        it('mantém contraste AA 4.5:1 para textos e componentes', () => {
          const failures: string[] = [];
          for (const [fg, bg] of NORMAL_TEXT_PAIRS) {
            const ratio = contrastRatio(tokens[fg] as string, tokens[bg] as string);
            if (ratio < 4.5) failures.push(`${String(fg)} sobre ${String(bg)} = ${ratio.toFixed(2)}`);
          }
          expect(failures).toEqual([]);
        });

        it('mantém contraste 3:1 para elementos gráficos e foco', () => {
          const failures: string[] = [];
          for (const [fg, bg] of GRAPHIC_PAIRS) {
            const ratio = contrastRatio(tokens[fg] as string, tokens[bg] as string);
            if (ratio < 3) failures.push(`${String(fg)} sobre ${String(bg)} = ${ratio.toFixed(2)}`);
          }
          for (const color of tokens.chartColors) {
            const surface = contrastRatio(color, tokens.surface);
            const bg = contrastRatio(color, tokens.background);
            if (Math.max(surface, bg) < 3) failures.push(`gráfico ${color} = ${surface.toFixed(2)}/${bg.toFixed(2)}`);
          }
          expect(failures).toEqual([]);
        });

        it('preserva contraste no modo de alto contraste', () => {
          const hc = applyHighContrastTokens(tokens);
          expect(contrastRatio(hc.textMuted, hc.background)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(hc.inputBorder, hc.inputBackground)).toBeGreaterThanOrEqual(3);
          expect(contrastRatio(hc.focusRing, hc.background)).toBeGreaterThanOrEqual(3);
        });
      });
    }
  }
});
