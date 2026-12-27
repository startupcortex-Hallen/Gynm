export type ThemeId = 'vetor' | 'ocean' | 'royal' | 'sunset' | 'ruby';
export type AppearanceMode = 'light' | 'dark' | 'system';
export type ColorMode = 'light' | 'dark';

export const THEME_IDS: ThemeId[] = ['vetor', 'ocean', 'royal', 'sunset', 'ruby'];
export const APPEARANCE_MODES: AppearanceMode[] = ['light', 'dark', 'system'];

export interface ThemeTokens {
  id: ThemeId;
  name: string;
  description: string;
  mode: ColorMode;
  isDark: boolean;

  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  accent: string;
  onAccent: string;

  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceVariant: string;

  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  placeholder: string;

  border: string;
  inputBorder: string;
  divider: string;

  success: string;
  onSuccess: string;
  successContainer: string;
  onSuccessContainer: string;
  warning: string;
  onWarning: string;
  warningContainer: string;
  onWarningContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  info: string;
  onInfo: string;
  infoContainer: string;
  onInfoContainer: string;

  chartColors: string[];

  navigationBackground: string;
  navigationSelected: string;
  navigationUnselected: string;
  onNavigationSelected: string;

  inputBackground: string;
  cardBackground: string;
  cardBorder: string;
  overlay: string;
  shadow: string;
  focusRing: string;
  disabledBackground: string;
  disabledText: string;
  skeleton: string;
  skeletonHighlight: string;
  heroOverlay: string;
  gradientFrom: string;
  gradientTo: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  light: ThemeTokens;
  dark: ThemeTokens;
}

export interface TypographyTokens {
  display: string;
  body: string;
  mono: string;
  weights: { regular: number; medium: number; semibold: number; bold: number };
  sizes: { xs: number; sm: number; md: number; base: number; lg: number; xl: number; '2xl': number; '3xl': number; '4xl': number };
}

export const typography: TypographyTokens = {
  display: "'Sora', 'Segoe UI', system-ui, sans-serif",
  body: "'Manrope', 'Segoe UI', system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
  weights: { regular: 400, medium: 500, semibold: 600, bold: 700 },
  sizes: { xs: 11, sm: 12, md: 14, base: 16, lg: 18, xl: 22, '2xl': 28, '3xl': 34, '4xl': 42 },
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 56,
} as const;

export const radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  '2xl': 32,
  full: 999,
} as const;

export const motion = {
  fast: 140,
  normal: 220,
  slow: 360,
  easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
} as const;
