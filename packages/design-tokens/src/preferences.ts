export const THEME_STORAGE_PREFIX = 'vetor.appearance';

export interface AppearancePreference {
  themeId: import('./types').ThemeId;
  appearance: import('./types').AppearanceMode;
  highContrast: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_APPEARANCE_PREFERENCE: AppearancePreference = {
  themeId: 'vetor',
  appearance: 'system',
  highContrast: false,
  reduceMotion: false,
};

export function storageKeyForUser(userId: string | null | undefined): string {
  return `${THEME_STORAGE_PREFIX}.${userId ?? 'guest'}`;
}

export function parseAppearancePreference(raw: string | null | undefined): AppearancePreference {
  if (!raw) return { ...DEFAULT_APPEARANCE_PREFERENCE };
  try {
    const parsed = JSON.parse(raw) as Partial<AppearancePreference>;
    const validThemes = ['vetor', 'ocean', 'royal', 'sunset', 'ruby'];
    const validModes = ['light', 'dark', 'system'];
    return {
      themeId: validThemes.includes(parsed.themeId as string) ? parsed.themeId as AppearancePreference['themeId'] : 'vetor',
      appearance: validModes.includes(parsed.appearance as string) ? parsed.appearance as AppearancePreference['appearance'] : 'system',
      highContrast: Boolean(parsed.highContrast),
      reduceMotion: Boolean(parsed.reduceMotion),
    };
  } catch {
    return { ...DEFAULT_APPEARANCE_PREFERENCE };
  }
}

export function serializeAppearancePreference(pref: AppearancePreference): string {
  return JSON.stringify(pref);
}

export function isHighContrast(tokens: import('./types').ThemeTokens): boolean {
  return false;
}

export function applyHighContrastTokens(tokens: import('./types').ThemeTokens): import('./types').ThemeTokens {
  return {
    ...tokens,
    textSecondary: tokens.textPrimary,
    textMuted: tokens.textPrimary,
    border: tokens.textSecondary,
    inputBorder: tokens.textSecondary,
    divider: tokens.textSecondary,
    cardBorder: tokens.textSecondary,
    placeholder: tokens.textSecondary,
  };
}
