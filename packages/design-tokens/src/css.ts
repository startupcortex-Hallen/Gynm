import { hexToRgbChannels, parseColor } from './contrast';
import { THEMES } from './themes';
import type { AppearanceMode, ColorMode, ThemeId, ThemeTokens } from './types';

export function resolveColorMode(mode: AppearanceMode, systemDark: boolean): ColorMode {
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  return mode;
}

export function getTheme(themeId: ThemeId, mode: ColorMode): ThemeTokens {
  return THEMES[themeId][mode];
}

export const TOKEN_CSS_VARS: Array<[keyof ThemeTokens, string]> = [
  ['primary', '--color-primary'],
  ['onPrimary', '--color-on-primary'],
  ['primaryContainer', '--color-primary-container'],
  ['onPrimaryContainer', '--color-on-primary-container'],
  ['secondary', '--color-secondary'],
  ['onSecondary', '--color-on-secondary'],
  ['secondaryContainer', '--color-secondary-container'],
  ['onSecondaryContainer', '--color-on-secondary-container'],
  ['tertiary', '--color-tertiary'],
  ['onTertiary', '--color-on-tertiary'],
  ['tertiaryContainer', '--color-tertiary-container'],
  ['onTertiaryContainer', '--color-on-tertiary-container'],
  ['accent', '--color-accent'],
  ['onAccent', '--color-on-accent'],
  ['background', '--color-background'],
  ['surface', '--color-surface'],
  ['surfaceElevated', '--color-surface-elevated'],
  ['surfaceVariant', '--color-surface-variant'],
  ['textPrimary', '--color-text-primary'],
  ['textSecondary', '--color-text-secondary'],
  ['textMuted', '--color-text-muted'],
  ['placeholder', '--color-placeholder'],
  ['border', '--color-border'],
  ['inputBorder', '--color-input-border'],
  ['divider', '--color-divider'],
  ['success', '--color-success'],
  ['onSuccess', '--color-on-success'],
  ['successContainer', '--color-success-container'],
  ['onSuccessContainer', '--color-on-success-container'],
  ['warning', '--color-warning'],
  ['onWarning', '--color-on-warning'],
  ['warningContainer', '--color-warning-container'],
  ['onWarningContainer', '--color-on-warning-container'],
  ['error', '--color-error'],
  ['onError', '--color-on-error'],
  ['errorContainer', '--color-error-container'],
  ['onErrorContainer', '--color-on-error-container'],
  ['info', '--color-info'],
  ['onInfo', '--color-on-info'],
  ['infoContainer', '--color-info-container'],
  ['onInfoContainer', '--color-on-info-container'],
  ['navigationBackground', '--color-navigation-bg'],
  ['navigationSelected', '--color-navigation-selected'],
  ['navigationUnselected', '--color-navigation-unselected'],
  ['onNavigationSelected', '--color-on-navigation-selected'],
  ['inputBackground', '--color-input-bg'],
  ['cardBackground', '--color-card-bg'],
  ['cardBorder', '--color-card-border'],
  ['overlay', '--color-overlay'],
  ['shadow', '--color-shadow'],
  ['focusRing', '--color-focus-ring'],
  ['disabledBackground', '--color-disabled-bg'],
  ['disabledText', '--color-disabled-text'],
  ['skeleton', '--color-skeleton'],
  ['skeletonHighlight', '--color-skeleton-highlight'],
  ['heroOverlay', '--color-hero-overlay'],
  ['gradientFrom', '--color-gradient-from'],
  ['gradientTo', '--color-gradient-to'],
];

export function themeToCssVars(tokens: ThemeTokens): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, cssVar] of TOKEN_CSS_VARS) {
    vars[cssVar] = tokens[key] as string;
  }
  vars['--color-primary-rgb'] = hexToRgbChannels(tokens.primary);
  tokens.chartColors.forEach((color, index) => {
    vars[`--color-chart-${index + 1}`] = color;
    vars[`--color-chart-${index + 1}-rgb`] = hexToRgbChannels(color);
  });
  return vars;
}

export function applyThemeToDocument(tokens: ThemeTokens, options?: { highContrast?: boolean; reduceMotion?: boolean }): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const vars = themeToCssVars(tokens);
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
  root.dataset.theme = tokens.id;
  root.dataset.mode = tokens.mode;
  root.dataset.highContrast = options?.highContrast ? 'true' : 'false';
  root.dataset.reduceMotion = options?.reduceMotion ? 'true' : 'false';
  root.style.colorScheme = tokens.mode;
}

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && value in THEMES;
}

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function normalizeHex(value: string): string {
  const { r, g, b } = parseColor(value);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
