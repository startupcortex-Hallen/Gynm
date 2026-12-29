import type { AppearanceMode, ColorMode, ThemeDefinition, ThemeId, ThemeTokens } from './types';
import { contrastRatio, mixColors } from './contrast';

export interface ThemePresentation {
  id: ThemeId;
  name: string;
  description: string;
  previewImage: string;
}

export const THEME_PRESENTATION: ThemePresentation[] = [
  { id: 'vetor', name: 'LIMOVE Original', description: 'Grafite profundo, verde-limão elétrico e superfícies sofisticadas.', previewImage: '/themes/vetor.svg' },
  { id: 'ocean', name: 'Ocean Blue', description: 'Azul oceano, ciano luminoso e tons escuros elegantes.', previewImage: '/themes/ocean.svg' },
  { id: 'royal', name: 'Royal Purple', description: 'Violeta, roxo profundo e lavanda para uma atmosfera nobre.', previewImage: '/themes/royal.svg' },
  { id: 'sunset', name: 'Sunset Orange', description: 'Laranja queimado, âmbar quente e grafite equilibrado.', previewImage: '/themes/sunset.svg' },
  { id: 'ruby', name: 'Ruby Red', description: 'Vermelho rubi, vinho profundo e neutros escuros precisos.', previewImage: '/themes/ruby.svg' },
];

type Seed = Omit<ThemeTokens, 'id' | 'name' | 'description' | 'mode' | 'isDark'>;

function ensureReadable(preferred: string, fallback: string, backgrounds: string[], target = 3.1): string {
  if (backgrounds.every((bg) => contrastRatio(preferred, bg) >= target)) return preferred;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2;
    const candidate = mixColors(preferred, fallback, mid);
    if (backgrounds.every((bg) => contrastRatio(candidate, bg) >= target)) low = mid;
    else high = mid;
  }
  return mixColors(preferred, fallback, low);
}

function build(id: ThemeId, mode: ColorMode, seed: Seed): ThemeTokens {
  const meta = THEME_PRESENTATION.find((t) => t.id === id)!;
  const border = ensureReadable(seed.border, seed.textMuted, [seed.surface, seed.background]);
  const inputBorder = ensureReadable(seed.inputBorder, seed.textMuted, [seed.inputBackground, seed.surface, seed.background]);
  return { ...seed, border, inputBorder, id, name: meta.name, description: meta.description, mode, isDark: mode === 'dark' };
}

const vetorLight: Seed = {
  primary: '#3D6300', onPrimary: '#FFFFFF', primaryContainer: '#D8F59A', onPrimaryContainer: '#142100',
  secondary: '#3F5A46', onSecondary: '#FFFFFF', secondaryContainer: '#D2E8D6', onSecondaryContainer: '#0B2013',
  tertiary: '#705D00', onTertiary: '#FFFFFF', tertiaryContainer: '#F8E287', onTertiaryContainer: '#221B00',
  accent: '#3D6300', onAccent: '#FFFFFF',
  background: '#F4F6EE', surface: '#FCFDF9', surfaceElevated: '#FFFFFF', surfaceVariant: '#E7ECDE',
  textPrimary: '#12170F', textSecondary: '#3F4A3C', textMuted: '#586454', placeholder: '#5E6B5B',
  border: '#C9D2C1', inputBorder: '#84927F', divider: '#DCE3D6',
  success: '#1C6B3A', onSuccess: '#FFFFFF', successContainer: '#C6F0D4', onSuccessContainer: '#062816',
  warning: '#855200', onWarning: '#FFFFFF', warningContainer: '#FFE7B3', onWarningContainer: '#2A1A00',
  error: '#B3261E', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#410002',
  info: '#1B5FA6', onInfo: '#FFFFFF', infoContainer: '#D0E4FF', onInfoContainer: '#001D36',
  chartColors: ['#3D6300', '#006B5F', '#8A5200', '#3F4FA8', '#7A3E8F', '#00658F'],
  navigationBackground: '#FCFDF9', navigationSelected: '#3D6300', navigationUnselected: '#586454', onNavigationSelected: '#FFFFFF',
  inputBackground: '#FFFFFF', cardBackground: '#FCFDF9', cardBorder: '#D4DCCA',
  overlay: 'rgba(10, 14, 10, 0.55)', shadow: 'rgba(20, 32, 14, 0.14)', focusRing: '#3D6300',
  disabledBackground: '#E1E7DB', disabledText: '#586454',
  skeleton: '#E2E8DB', skeletonHighlight: '#F3F7EF', heroOverlay: 'rgba(8, 13, 7, 0.72)',
  gradientFrom: '#1C2B0A', gradientTo: '#476F00',
};

const vetorDark: Seed = {
  primary: '#C8FF3D', onPrimary: '#172000', primaryContainer: '#2C3F08', onPrimaryContainer: '#E4FFAD',
  secondary: '#A8C7AA', onSecondary: '#12301C', secondaryContainer: '#263D2B', onSecondaryContainer: '#D0ECD2',
  tertiary: '#F2D35C', onTertiary: '#3A2F00', tertiaryContainer: '#4A3D0A', onTertiaryContainer: '#FFE99B',
  accent: '#C8FF3D', onAccent: '#172000',
  background: '#080B08', surface: '#0F1410', surfaceElevated: '#171D17', surfaceVariant: '#202A21',
  textPrimary: '#F3F7EF', textSecondary: '#C0CBBE', textMuted: '#96A492', placeholder: '#93A28F',
  border: '#304033', inputBorder: '#526556', divider: '#263329',
  success: '#6FE092', onSuccess: '#003919', successContainer: '#12351F', onSuccessContainer: '#C6F0D4',
  warning: '#FFD166', onWarning: '#3F2E00', warningContainer: '#4A3600', onWarningContainer: '#FFE7B3',
  error: '#FF8A80', onError: '#690005', errorContainer: '#5C190F', onErrorContainer: '#FFDAD6',
  info: '#7CC8FF', onInfo: '#003258', infoContainer: '#103352', onInfoContainer: '#D0E4FF',
  chartColors: ['#C8FF3D', '#5EEAD4', '#FFD166', '#9BA7FF', '#F0A6FF', '#7CC8FF'],
  navigationBackground: '#0B100C', navigationSelected: '#C8FF3D', navigationUnselected: '#9EAD9A', onNavigationSelected: '#172000',
  inputBackground: '#0C120D', cardBackground: '#101711', cardBorder: '#243229',
  overlay: 'rgba(0, 0, 0, 0.68)', shadow: 'rgba(0, 0, 0, 0.5)', focusRing: '#C8FF3D',
  disabledBackground: '#1C251D', disabledText: '#8C9B8E',
  skeleton: '#18211A', skeletonHighlight: '#253128', heroOverlay: 'rgba(3, 7, 4, 0.8)',
  gradientFrom: '#101A0F', gradientTo: '#2A4309',
};

const oceanLight: Seed = {
  primary: '#00658F', onPrimary: '#FFFFFF', primaryContainer: '#C7E8FA', onPrimaryContainer: '#001E2D',
  secondary: '#3F6475', onSecondary: '#FFFFFF', secondaryContainer: '#C9E6F2', onSecondaryContainer: '#071E27',
  tertiary: '#006B5F', onTertiary: '#FFFFFF', tertiaryContainer: '#B5EBE1', onTertiaryContainer: '#00201C',
  accent: '#00658F', onAccent: '#FFFFFF',
  background: '#F0F7FB', surface: '#FBFDFF', surfaceElevated: '#FFFFFF', surfaceVariant: '#DFEDF5',
  textPrimary: '#0D1B24', textSecondary: '#344955', textMuted: '#4F6472', placeholder: '#586D7B',
  border: '#BDD1DD', inputBorder: '#7E9BAC', divider: '#D6E5ED',
  success: '#166B45', onSuccess: '#FFFFFF', successContainer: '#C3F0DA', onSuccessContainer: '#002114',
  warning: '#825500', onWarning: '#FFFFFF', warningContainer: '#FFE7B3', onWarningContainer: '#2A1A00',
  error: '#B3261E', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#410002',
  info: '#1B5FA6', onInfo: '#FFFFFF', infoContainer: '#D0E4FF', onInfoContainer: '#001D36',
  chartColors: ['#00658F', '#00796B', '#8A5200', '#4C5FBF', '#A1266B', '#2B6F99'],
  navigationBackground: '#FBFDFF', navigationSelected: '#00658F', navigationUnselected: '#4F6472', onNavigationSelected: '#FFFFFF',
  inputBackground: '#FFFFFF', cardBackground: '#FBFDFF', cardBorder: '#C9DBE5',
  overlay: 'rgba(4, 14, 22, 0.56)', shadow: 'rgba(8, 36, 54, 0.14)', focusRing: '#00658F',
  disabledBackground: '#DCE8EF', disabledText: '#4F6472',
  skeleton: '#DDEAF2', skeletonHighlight: '#F2F9FD', heroOverlay: 'rgba(3, 15, 25, 0.74)',
  gradientFrom: '#06293E', gradientTo: '#0079A8',
};

const oceanDark: Seed = {
  primary: '#5CC8FF', onPrimary: '#002B3D', primaryContainer: '#004D6E', onPrimaryContainer: '#C9E9FF',
  secondary: '#9ED0E2', onSecondary: '#093440', secondaryContainer: '#214A58', onSecondaryContainer: '#BAE9F7',
  tertiary: '#7BD8C8', onTertiary: '#00382F', tertiaryContainer: '#0E5046', onTertiaryContainer: '#A3F2E4',
  accent: '#5CC8FF', onAccent: '#002B3D',
  background: '#050F17', surface: '#0A1822', surfaceElevated: '#102431', surfaceVariant: '#163142',
  textPrimary: '#F0F8FD', textSecondary: '#BBD0DD', textMuted: '#90AABA', placeholder: '#8FA9BA',
  border: '#274256', inputBorder: '#3E6077', divider: '#1C3344',
  success: '#62DFA0', onSuccess: '#003821', successContainer: '#0E3525', onSuccessContainer: '#C3F0DA',
  warning: '#FFD166', onWarning: '#3F2E00', warningContainer: '#4A3600', onWarningContainer: '#FFE7B3',
  error: '#FF8A80', onError: '#690005', errorContainer: '#5C190F', onErrorContainer: '#FFDAD6',
  info: '#7CC8FF', onInfo: '#003258', infoContainer: '#103352', onInfoContainer: '#D0E4FF',
  chartColors: ['#5CC8FF', '#57E0C2', '#FFD166', '#9BA7FF', '#F49AC1', '#7CC8FF'],
  navigationBackground: '#08141D', navigationSelected: '#5CC8FF', navigationUnselected: '#9BB3C4', onNavigationSelected: '#002B3D',
  inputBackground: '#0D1E2A', cardBackground: '#0A1822', cardBorder: '#1C3344',
  overlay: 'rgba(0, 6, 12, 0.7)', shadow: 'rgba(0, 0, 0, 0.5)', focusRing: '#5CC8FF',
  disabledBackground: '#152836', disabledText: '#8AA3B5',
  skeleton: '#102331', skeletonHighlight: '#193445', heroOverlay: 'rgba(1, 9, 16, 0.8)',
  gradientFrom: '#061C2B', gradientTo: '#0A4866',
};

const royalLight: Seed = {
  primary: '#5B2DB5', onPrimary: '#FFFFFF', primaryContainer: '#E9DDFF', onPrimaryContainer: '#21005D',
  secondary: '#6A4C93', onSecondary: '#FFFFFF', secondaryContainer: '#E8DFF5', onSecondaryContainer: '#24143D',
  tertiary: '#8A3F7D', onTertiary: '#FFFFFF', tertiaryContainer: '#FFD8F4', onTertiaryContainer: '#3B002F',
  accent: '#5B2DB5', onAccent: '#FFFFFF',
  background: '#F7F3FC', surface: '#FDFBFF', surfaceElevated: '#FFFFFF', surfaceVariant: '#ECE4F8',
  textPrimary: '#171021', textSecondary: '#463A57', textMuted: '#615474', placeholder: '#695D7C',
  border: '#D3C5E8', inputBorder: '#917FB0', divider: '#E4DAF2',
  success: '#1D6B40', onSuccess: '#FFFFFF', successContainer: '#C6F0D4', onSuccessContainer: '#062816',
  warning: '#855200', onWarning: '#FFFFFF', warningContainer: '#FFE7B3', onWarningContainer: '#2A1A00',
  error: '#B3261E', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#410002',
  info: '#2B58B0', onInfo: '#FFFFFF', infoContainer: '#D6E2FF', onInfoContainer: '#001946',
  chartColors: ['#5B2DB5', '#0B7A75', '#8A6200', '#A03F8F', '#2B58B0', '#7A4B00'],
  navigationBackground: '#FDFBFF', navigationSelected: '#5B2DB5', navigationUnselected: '#615474', onNavigationSelected: '#FFFFFF',
  inputBackground: '#FFFFFF', cardBackground: '#FDFBFF', cardBorder: '#DCCFEF',
  overlay: 'rgba(17, 8, 30, 0.56)', shadow: 'rgba(44, 20, 82, 0.14)', focusRing: '#5B2DB5',
  disabledBackground: '#E9E1F4', disabledText: '#615474',
  skeleton: '#EAE2F5', skeletonHighlight: '#F9F6FE', heroOverlay: 'rgba(16, 7, 30, 0.74)',
  gradientFrom: '#241046', gradientTo: '#6B3CC9',
};

const royalDark: Seed = {
  primary: '#CDB0FF', onPrimary: '#2B0A61', primaryContainer: '#45237F', onPrimaryContainer: '#EDDCFF',
  secondary: '#C7B4E8', onSecondary: '#2F2147', secondaryContainer: '#44325F', onSecondaryContainer: '#E9DDFF',
  tertiary: '#F4A9DD', onTertiary: '#531143', tertiaryContainer: '#6B2A5A', onTertiaryContainer: '#FFD8F0',
  accent: '#CDB0FF', onAccent: '#2B0A61',
  background: '#0B0714', surface: '#130D20', surfaceElevated: '#1B132D', surfaceVariant: '#261B3B',
  textPrimary: '#F6F2FC', textSecondary: '#C8BDDA', textMuted: '#A092B8', placeholder: '#A092B8',
  border: '#3A2B57', inputBorder: '#58447A', divider: '#2A1F40',
  success: '#65E09A', onSuccess: '#003821', successContainer: '#0E3525', onSuccessContainer: '#C6F0D4',
  warning: '#FFD166', onWarning: '#3F2E00', warningContainer: '#4A3600', onWarningContainer: '#FFE7B3',
  error: '#FF8A9A', onError: '#5E0017', errorContainer: '#5C190F', onErrorContainer: '#FFDAD6',
  info: '#8DBBFF', onInfo: '#002B63', infoContainer: '#11315F', onInfoContainer: '#D6E2FF',
  chartColors: ['#CDB0FF', '#5AD8D0', '#FFD166', '#B79BFF', '#F4A9DD', '#8DBBFF'],
  navigationBackground: '#0F0A1A', navigationSelected: '#CDB0FF', navigationUnselected: '#A99BC1', onNavigationSelected: '#2B0A61',
  inputBackground: '#181027', cardBackground: '#130D20', cardBorder: '#2A1F40',
  overlay: 'rgba(4, 2, 10, 0.72)', shadow: 'rgba(0, 0, 0, 0.52)', focusRing: '#CDB0FF',
  disabledBackground: '#211832', disabledText: '#9285A8',
  skeleton: '#1B132D', skeletonHighlight: '#2B1E46', heroOverlay: 'rgba(8, 4, 16, 0.8)',
  gradientFrom: '#160C29', gradientTo: '#3E1E73',
};

const sunsetLight: Seed = {
  primary: '#964300', onPrimary: '#FFFFFF', primaryContainer: '#FFDCC2', onPrimaryContainer: '#321300',
  secondary: '#784E2B', onSecondary: '#FFFFFF', secondaryContainer: '#F8DFCA', onSecondaryContainer: '#2D1704',
  tertiary: '#7A5900', onTertiary: '#FFFFFF', tertiaryContainer: '#FFE08C', onTertiaryContainer: '#251A00',
  accent: '#964300', onAccent: '#FFFFFF',
  background: '#FBF5EF', surface: '#FFFDFB', surfaceElevated: '#FFFFFF', surfaceVariant: '#F3E7DA',
  textPrimary: '#21150C', textSecondary: '#534030', textMuted: '#6B5644', placeholder: '#725E4C',
  border: '#E0C9B5', inputBorder: '#A98C74', divider: '#EFE0D2',
  success: '#1D6B3F', onSuccess: '#FFFFFF', successContainer: '#C6F0D4', onSuccessContainer: '#062816',
  warning: '#7E4F00', onWarning: '#FFFFFF', warningContainer: '#FFE08C', onWarningContainer: '#271A00',
  error: '#B3261E', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#410002',
  info: '#275CA6', onInfo: '#FFFFFF', infoContainer: '#D0E4FF', onInfoContainer: '#001D36',
  chartColors: ['#964300', '#0E766E', '#6B4FBB', '#A02D3A', '#7A5900', '#275CA6'],
  navigationBackground: '#FFFDFB', navigationSelected: '#964300', navigationUnselected: '#6B5644', onNavigationSelected: '#FFFFFF',
  inputBackground: '#FFFFFF', cardBackground: '#FFFDFB', cardBorder: '#E4D0BE',
  overlay: 'rgba(27, 14, 5, 0.56)', shadow: 'rgba(74, 40, 12, 0.14)', focusRing: '#964300',
  disabledBackground: '#EFE3D6', disabledText: '#6B5644',
  skeleton: '#F0E4D7', skeletonHighlight: '#FCF7F1', heroOverlay: 'rgba(26, 12, 4, 0.74)',
  gradientFrom: '#3A1B05', gradientTo: '#C25B05',
};

const sunsetDark: Seed = {
  primary: '#FFB067', onPrimary: '#472000', primaryContainer: '#6B3500', onPrimaryContainer: '#FFDCC2',
  secondary: '#F0BE94', onSecondary: '#47290F', secondaryContainer: '#5D3B20', onSecondaryContainer: '#FFDCC2',
  tertiary: '#FFD166', onTertiary: '#3D2F00', tertiaryContainer: '#5A4600', onTertiaryContainer: '#FFE9A3',
  accent: '#FFB067', onAccent: '#472000',
  background: '#110B07', surface: '#1A110B', surfaceElevated: '#241810', surfaceVariant: '#322217',
  textPrimary: '#FFF6EE', textSecondary: '#E3C9B3', textMuted: '#B79E89', placeholder: '#B59C87',
  border: '#4A3322', inputBorder: '#6C4D36', divider: '#38261A',
  success: '#6BE0A0', onSuccess: '#003821', successContainer: '#0E3525', onSuccessContainer: '#C6F0D4',
  warning: '#FFD166', onWarning: '#3F2E00', warningContainer: '#4A3600', onWarningContainer: '#FFE9A3',
  error: '#FF8A80', onError: '#690005', errorContainer: '#5C190F', onErrorContainer: '#FFDAD6',
  info: '#86BEFF', onInfo: '#00315D', infoContainer: '#103352', onInfoContainer: '#D0E4FF',
  chartColors: ['#FFB067', '#5ED6C8', '#FFD166', '#A9A2FF', '#FF9E8A', '#86BEFF'],
  navigationBackground: '#150E09', navigationSelected: '#FFB067', navigationUnselected: '#C7AB93', onNavigationSelected: '#472000',
  inputBackground: '#1C130C', cardBackground: '#1A110B', cardBorder: '#38261A',
  overlay: 'rgba(8, 4, 2, 0.7)', shadow: 'rgba(0, 0, 0, 0.5)', focusRing: '#FFB067',
  disabledBackground: '#2A1D14', disabledText: '#A38B77',
  skeleton: '#251A12', skeletonHighlight: '#352519', heroOverlay: 'rgba(10, 5, 2, 0.8)',
  gradientFrom: '#2A1508', gradientTo: '#703707',
};

const rubyLight: Seed = {
  primary: '#B0002E', onPrimary: '#FFFFFF', primaryContainer: '#FFD9DE', onPrimaryContainer: '#40000D',
  secondary: '#7A3A46', onSecondary: '#FFFFFF', secondaryContainer: '#FAD9DE', onSecondaryContainer: '#2E0912',
  tertiary: '#864A00', onTertiary: '#FFFFFF', tertiaryContainer: '#FFDCC2', onTertiaryContainer: '#2C1600',
  accent: '#B0002E', onAccent: '#FFFFFF',
  background: '#FBF3F4', surface: '#FFFBFB', surfaceElevated: '#FFFFFF', surfaceVariant: '#F3E2E5',
  textPrimary: '#211014', textSecondary: '#553A40', textMuted: '#6E5258', placeholder: '#765B61',
  border: '#E3C6CB', inputBorder: '#B08C93', divider: '#F0DDE0',
  success: '#1D6B3F', onSuccess: '#FFFFFF', successContainer: '#C6F0D4', onSuccessContainer: '#062816',
  warning: '#7E4F00', onWarning: '#FFFFFF', warningContainer: '#FFE08C', onWarningContainer: '#271A00',
  error: '#B3261E', onError: '#FFFFFF', errorContainer: '#FFDAD6', onErrorContainer: '#410002',
  info: '#275CA6', onInfo: '#FFFFFF', infoContainer: '#D0E4FF', onInfoContainer: '#001D36',
  chartColors: ['#B0002E', '#0E766E', '#7B3FA0', '#8A5200', '#275CA6', '#8F3A52'],
  navigationBackground: '#FFFBFB', navigationSelected: '#B0002E', navigationUnselected: '#6E5258', onNavigationSelected: '#FFFFFF',
  inputBackground: '#FFFFFF', cardBackground: '#FFFBFB', cardBorder: '#E8CFD3',
  overlay: 'rgba(27, 6, 10, 0.56)', shadow: 'rgba(74, 14, 24, 0.14)', focusRing: '#B0002E',
  disabledBackground: '#EFDFE1', disabledText: '#6E5258',
  skeleton: '#F0DEE1', skeletonHighlight: '#FDF5F6', heroOverlay: 'rgba(26, 4, 8, 0.74)',
  gradientFrom: '#3D0712', gradientTo: '#C4143F',
};

const rubyDark: Seed = {
  primary: '#FF8A9B', onPrimary: '#5E0017', primaryContainer: '#7E1229', onPrimaryContainer: '#FFD9DE',
  secondary: '#F2B8C2', onSecondary: '#4F1F28', secondaryContainer: '#692F3A', onSecondaryContainer: '#FFD9DE',
  tertiary: '#FFB77C', onTertiary: '#542500', tertiaryContainer: '#753700', onTertiaryContainer: '#FFDCC2',
  accent: '#FF8A9B', onAccent: '#5E0017',
  background: '#100709', surface: '#190B0E', surfaceElevated: '#231015', surfaceVariant: '#32181E',
  textPrimary: '#FFF5F6', textSecondary: '#E4C4C9', textMuted: '#BA9AA1', placeholder: '#B7989F',
  border: '#4C2830', inputBorder: '#6D3D48', divider: '#381C22',
  success: '#6BE0A0', onSuccess: '#003821', successContainer: '#0E3525', onSuccessContainer: '#C6F0D4',
  warning: '#FFD166', onWarning: '#3F2E00', warningContainer: '#4A3600', onWarningContainer: '#FFE9A3',
  error: '#FF8A80', onError: '#690005', errorContainer: '#5C190F', onErrorContainer: '#FFDAD6',
  info: '#86BEFF', onInfo: '#00315D', infoContainer: '#103352', onInfoContainer: '#D0E4FF',
  chartColors: ['#FF8A9B', '#5ED6C8', '#FFD166', '#B7A6FF', '#FFB77C', '#86BEFF'],
  navigationBackground: '#15090C', navigationSelected: '#FF8A9B', navigationUnselected: '#CAAAB1', onNavigationSelected: '#5E0017',
  inputBackground: '#1B0D11', cardBackground: '#190B0E', cardBorder: '#381C22',
  overlay: 'rgba(8, 2, 3, 0.7)', shadow: 'rgba(0, 0, 0, 0.5)', focusRing: '#FF8A9B',
  disabledBackground: '#2A161B', disabledText: '#A6888F',
  skeleton: '#241217', skeletonHighlight: '#341B22', heroOverlay: 'rgba(10, 2, 4, 0.8)',
  gradientFrom: '#2B0810', gradientTo: '#731329',
};

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  vetor: { id: 'vetor', name: 'LIMOVE Original', description: THEME_PRESENTATION[0].description, light: build('vetor', 'light', vetorLight), dark: build('vetor', 'dark', vetorDark) },
  ocean: { id: 'ocean', name: 'Ocean Blue', description: THEME_PRESENTATION[1].description, light: build('ocean', 'light', oceanLight), dark: build('ocean', 'dark', oceanDark) },
  royal: { id: 'royal', name: 'Royal Purple', description: THEME_PRESENTATION[2].description, light: build('royal', 'light', royalLight), dark: build('royal', 'dark', royalDark) },
  sunset: { id: 'sunset', name: 'Sunset Orange', description: THEME_PRESENTATION[3].description, light: build('sunset', 'light', sunsetLight), dark: build('sunset', 'dark', sunsetDark) },
  ruby: { id: 'ruby', name: 'Ruby Red', description: THEME_PRESENTATION[4].description, light: build('ruby', 'light', rubyLight), dark: build('ruby', 'dark', rubyDark) },
};

export const DEFAULT_THEME_ID: ThemeId = 'vetor';
export const DEFAULT_APPEARANCE: AppearanceMode = 'system';
