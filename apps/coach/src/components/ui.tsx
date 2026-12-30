import React from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type StyleProp, type TextStyle, type ViewStyle, type TextInputProps } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_NAMES } from '@/providers';
import { mediaUrl } from '@/lib/supabase';

export function useUi() {
  const { tokens: t, space, radius } = useTheme();
  return { t, space, radius };
}

export function Screen({ children, scroll = true, padded = true, style, edges, scrollRef }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; style?: StyleProp<ViewStyle>; edges?: Array<'top' | 'bottom' | 'left' | 'right'>; scrollRef?: React.RefObject<ScrollViewInstance | null> }) {
  const { t, space } = useTheme();
  const inner = <View style={[{ padding: padded ? space.lg : 0, gap: space.lg, paddingBottom: space['4xl'] + 24 }, style]}>{children}</View>;
  return (
    <SafeAreaView edges={edges ?? ['top']} style={{ flex: 1, backgroundColor: t.background }}>
      {scroll ? <ScrollView ref={scrollRef} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function Avatar({ name, path, size = 46, radius }: { name?: string | null; path?: string | null; size?: number; radius?: number }) {
  const { t } = useTheme();
  const uri = mediaUrl('avatars', path);
  const label = (name ?? 'A').split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || 'A';
  return (
    <View style={{ width: size, height: size, borderRadius: radius ?? size * 0.34, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} accessibilityLabel={`Foto de perfil de ${name ?? 'aluno'}`} /> : <Text style={{ fontFamily: FONT_NAMES.displayExtra, color: t.onPrimaryContainer, fontSize: Math.round(size * 0.36) }}>{label}</Text>}
    </View>
  );
}

export function Header({ title, subtitle, right, onBack }: { title: string; subtitle?: string; right?: React.ReactNode; onBack?: () => void }) {
  const { t, space, isDark, toggleDarkMode } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} style={{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceVariant, borderWidth: 1, borderColor: t.border }}>
          <Ionicons name="arrow-back" size={20} color={t.textPrimary} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary, letterSpacing: -0.6 }}>{title}</Text>
        {subtitle ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary, marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      {right ?? <IconButton icon={isDark ? 'sunny-outline' : 'moon-outline'} label={isDark ? 'Desativar modo noturno' : 'Ativar modo noturno'} onPress={() => void toggleDarkMode()} />}
    </View>
  );
}

export function Card({ children, style, variant = 'card', onPress, accessibilityLabel }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; variant?: 'card' | 'elevated' | 'variant'; onPress?: () => void; accessibilityLabel?: string }) {
  const { t, radius } = useTheme();
  const bg = variant === 'elevated' ? t.surfaceElevated : variant === 'variant' ? t.surfaceVariant : t.cardBackground;
  const base: ViewStyle = { backgroundColor: bg, borderRadius: radius.lg, borderWidth: 1, borderColor: variant === 'variant' ? t.border : t.cardBorder, padding: 16, shadowColor: t.shadow, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 2 };
  if (onPress) return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [base, style, pressed && { opacity: 0.88, transform: [{ scale: 0.995 }] }]}>{children}</Pressable>;
  return <View style={[base, style]}>{children}</View>;
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, small, full, style }: { title: string; onPress: () => void; variant?: BtnVariant; icon?: keyof typeof Ionicons.glyphMap; loading?: boolean; disabled?: boolean; small?: boolean; full?: boolean; style?: StyleProp<ViewStyle> }) {
  const { t, radius } = useTheme();
  const palette: Record<BtnVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: t.primary, fg: t.onPrimary, border: t.primary },
    secondary: { bg: t.surfaceVariant, fg: t.textPrimary, border: t.border },
    ghost: { bg: 'transparent', fg: t.textSecondary, border: 'transparent' },
    danger: { bg: t.error, fg: t.onError, border: t.error },
    outline: { bg: 'transparent', fg: t.primary, border: t.primary },
  };
  const p = palette[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable onPress={onPress} disabled={isDisabled} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: isDisabled, busy: loading }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: p.bg, borderColor: p.border, borderWidth: 1.5, borderRadius: small ? radius.sm : radius.md, paddingVertical: small ? 9 : 14, paddingHorizontal: small ? 12 : 18, minHeight: small ? 38 : 50, opacity: isDisabled ? 0.5 : 1, alignSelf: full ? 'stretch' : 'auto' }, full && { width: '100%' }, pressed && !isDisabled && { opacity: 0.82, transform: [{ scale: 0.99 }] }, style]}>
      {loading ? <ActivityIndicator size="small" color={p.fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 18} color={p.fg} /> : null}
      <Text style={{ color: p.fg, fontFamily: FONT_NAMES.bold, fontSize: small ? 13 : 15, textAlign: 'center' }}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, badge, tone }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string; badge?: number; tone?: 'primary' | 'plain' }) {
  const { t } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={({ pressed }) => [{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'primary' ? t.primaryContainer : t.surfaceVariant, borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.75 }]}>
      <Ionicons name={icon} size={20} color={tone === 'primary' ? t.onPrimaryContainer : t.textPrimary} />
      {badge && badge > 0 ? <View style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: t.error, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: t.onError, fontSize: 10, fontFamily: FONT_NAMES.bold }}>{badge > 9 ? '9+' : badge}</Text></View> : null}
    </Pressable>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (value: boolean) => void; label: string }) {
  const { t } = useTheme();
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} hitSlop={8} style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: value ? t.primary : t.border, justifyContent: 'center', alignItems: value ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: value ? t.onPrimary : t.surfaceElevated }} />
    </Pressable>
  );
}

export function Field({ label, hint, error, children }: { label?: string; hint?: string; error?: string | null; children: React.ReactNode }) {
  const { t } = useTheme();
  const labelled = label ? React.Children.map(children, (child) => {
    if (!React.isValidElement(child) || child.type !== Input) return child;
    const props = child.props as { accessibilityLabel?: string; accessibilityHint?: string };
    return React.cloneElement(child as React.ReactElement<{ accessibilityLabel?: string; accessibilityHint?: string }>, {
      accessibilityLabel: props.accessibilityLabel ?? label,
      accessibilityHint: props.accessibilityHint ?? (error || hint || undefined),
    });
  }) : children;
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>{label}</Text> : null}
      {labelled}
      {error ? <Text accessibilityRole="alert" style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12, color: t.error }}>{error}</Text> : hint ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>{hint}</Text> : null}
    </View>
  );
}

export function Input(props: TextInputProps & { invalid?: boolean }) {
  const { t, radius } = useTheme(); const { invalid, style, ...rest } = props;
  return <TextInput placeholderTextColor={t.placeholder} style={[{ minHeight: 48, borderRadius: radius.sm, borderWidth: 1.5, borderColor: invalid ? t.error : t.inputBorder, backgroundColor: t.inputBackground, color: t.textPrimary, paddingHorizontal: 14, paddingVertical: 10, fontFamily: FONT_NAMES.regular, fontSize: 15 }, style]} {...rest} />;
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'error' | 'info' }) {
  const { t } = useTheme();
  const map = { neutral: [t.surfaceVariant, t.textSecondary, t.border], primary: [t.primaryContainer, t.onPrimaryContainer, t.primary], success: [t.successContainer, t.onSuccessContainer, t.success], warning: [t.warningContainer, t.onWarningContainer, t.warning], error: [t.errorContainer, t.onErrorContainer, t.error], info: [t.infoContainer, t.onInfoContainer, t.info] } as const;
  const [bg, fg, border] = map[tone];
  return <View style={{ backgroundColor: bg, borderColor: border, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' }}><Text style={{ color: fg, fontFamily: FONT_NAMES.bold, fontSize: 11 }}>{label}</Text></View>;
}

export function EmptyState({ icon = 'sparkles-outline', title, description, action }: { icon?: keyof typeof Ionicons.glyphMap; title: string; description?: string; action?: React.ReactNode }) {
  const { t, space } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space['3xl'], paddingHorizontal: space.lg, gap: 10 }}>
      <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={28} color={t.onPrimaryContainer} /></View>
      <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary, textAlign: 'center' }}>{title}</Text>
      {description ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary, textAlign: 'center', lineHeight: 20, maxWidth: 330 }}>{description}</Text> : null}
      {action}
    </View>
  );
}

export function Skeleton({ width, height = 16, radius }: { width?: number | `${number}%`; height?: number; radius?: number }) {
  const { t } = useTheme();
  return <View style={{ width: width ?? '100%', height, borderRadius: radius ?? 10, backgroundColor: t.skeleton, opacity: 0.9 }} />;
}

export function RingProgress({ progress, size = 74, stroke = 7, label, sublabel, color }: { progress: number; size?: number; stroke?: number; label?: string; sublabel?: string; color?: string }) {
  const { t } = useTheme();
  const Svg = require('react-native-svg'); const { Svg: SvgRoot, Circle } = Svg;
  const radius = (size - stroke) / 2; const circumference = 2 * Math.PI * radius; const clamped = Math.max(0, Math.min(1, progress));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <SvgRoot width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={t.surfaceVariant} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={color ?? t.primary} strokeWidth={stroke} fill="none" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - clamped)} strokeLinecap="round" />
      </SvgRoot>
      {label ? <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: size > 64 ? 19 : 14, color: t.textPrimary }}>{label}</Text> : null}
      {sublabel ? <Text numberOfLines={1} style={{ fontFamily: FONT_NAMES.bold, fontSize: 9, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>{sublabel}</Text> : null}
    </View>
  );
}

export function Illustration({ illustrationKey, size = 84 }: { illustrationKey?: string | null; size?: number }) {
  const { t } = useTheme();
  const Svg = require('react-native-svg'); const { Svg: SvgRoot, Circle, Path, Rect } = Svg;
  const key = (illustrationKey ?? 'pattern-isolation').replace(/^(pattern|equipment)-/, '');
  const stroke = { fill: 'none', stroke: t.primary, strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  let art: React.ReactNode;
  if (key === 'push') art = <><Circle cx="24" cy="22" r="7" {...stroke} /><Path d="M24 29v22M24 36l-18 8M24 36l18 8M12 48h24M16 60h16M24 51v15" {...stroke} /></>;
  else if (key === 'pull') art = <><Path d="M8 14h48M32 14v14" {...stroke} /><Circle cx="32" cy="34" r="6" {...stroke} /><Path d="M32 40v20M32 46L18 32M32 46l14-14M22 60h20" {...stroke} /></>;
  else if (key === 'squat' || key === 'lunge') art = <><Circle cx="32" cy="12" r="6" {...stroke} /><Path d="M32 18v16M32 34l-12 10-6 14M32 34l12 10 6 14M14 58h12M38 58h12" {...stroke} /></>;
  else if (key === 'hinge') art = <><Circle cx="44" cy="20" r="6" {...stroke} /><Path d="M42 26L26 40l-5 20M26 40l16 6M21 60h-8M42 46l4 14M46 60h8" {...stroke} /></>;
  else if (key === 'cardio' || key === 'bike' || key === 'treadmill') art = <><Circle cx="14" cy="48" r="9" {...stroke} /><Circle cx="50" cy="48" r="9" {...stroke} /><Path d="M14 48l12-20h10l8 20H14M36 28l6-10h6M26 28l-4-6" {...stroke} /></>;
  else if (key === 'plyometric' || key === 'carry') art = <><Circle cx="32" cy="12" r="6" {...stroke} /><Path d="M32 18v18M32 26l-12-8M32 26l12-8M32 36l-9 18M32 36l9 18M10 54h14M40 54h14" {...stroke} /></>;
  else if (key === 'machine') art = <><Rect x="8" y="10" width="48" height="44" rx="8" {...stroke} /><Path d="M16 46V26h16v20M40 18v28M46 22h8M40 46h12" {...stroke} /></>;
  else if (key === 'dumbbell') art = <><Path d="M14 32h36M10 24v16M18 22v20M46 22v20M54 24v16" {...stroke} /></>;
  else if (key === 'barbell') art = <><Path d="M6 32h52M14 20v24M22 18v28M42 18v28M50 20v24" {...stroke} /></>;
  else if (key === 'cable') art = <><Path d="M10 58V10h20v14M30 24l14 6M44 30v16M36 46h16l4 8H32z" {...stroke} /></>;
  else if (key === 'core') art = <><Circle cx="12" cy="40" r="6" {...stroke} /><Path d="M18 40l24-10 14 10M42 30l8-16M18 40l10 18 18-8" {...stroke} /></>;
  else if (key === 'band' || key === 'suspension' || key === 'functional') art = <><Path d="M8 12h48M18 12v22M46 12v22M18 34c0 12 6 18 14 18s14-6 14-18" {...stroke} /><Circle cx="32" cy="46" r="5" {...stroke} /></>;
  else art = <><Circle cx="32" cy="14" r="6" {...stroke} /><Path d="M32 20v20M32 28L16 38M32 28l16 10M32 40l-8 20M32 40l8 20M12 60h40" {...stroke} /></>;
  return <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><SvgRoot viewBox="0 0 64 68" width={size * 0.78} height={size * 0.78}>{art}</SvgRoot></View>;
}

export function SectionTitle({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  const { t } = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary, letterSpacing: -0.2 }}>{title}</Text>{actionLabel && onAction ? <Pressable onPress={onAction} hitSlop={8}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: t.primary }}>{actionLabel}</Text></Pressable> : null}</View>;
}

export function Divider() { const { t } = useTheme(); return <View style={{ height: 1, backgroundColor: t.divider }} />; }

// Folha inferior (bottom sheet) com altura definida: cabeçalho e rodapé ficam fixos
// e somente o conteúdo entre eles rola; o rodapé respeita a área segura do aparelho.
export function Sheet({ visible, title, subtitle, onClose, children, footer }: { visible: boolean; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const { tokens: t, radius, space } = useTheme();
  const insets = useSafeAreaInsets();
  const [overlayH, setOverlayH] = React.useState(0);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }} onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (h > 0 && h !== overlayH) setOverlayH(h); }}>
          <View style={{ backgroundColor: t.background, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, height: overlayH > 0 ? Math.round(overlayH * 0.92) : '92%', maxHeight: '92%', borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: t.divider }}>
              <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>{title}</Text>{subtitle ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary, marginTop: 2 }}>{subtitle}</Text> : null}</View>
              <IconButton icon="close" label="Fechar" onPress={onClose} />
            </View>
            <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
            {footer ? <View style={{ paddingHorizontal: space.lg, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12), borderTopWidth: 1, borderTopColor: t.divider, backgroundColor: t.background }}>{footer}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function AlertBanner({ tone = 'info', children }: { tone?: 'info' | 'success' | 'warning' | 'error'; children: React.ReactNode }) {
  const { t, radius } = useTheme();
  const map = { info: [t.infoContainer, t.onInfoContainer, t.info, 'information-circle' as const], success: [t.successContainer, t.onSuccessContainer, t.success, 'checkmark-circle' as const], warning: [t.warningContainer, t.onWarningContainer, t.warning, 'warning' as const], error: [t.errorContainer, t.onErrorContainer, t.error, 'alert-circle' as const] } as const;
  const [bg, fg, border, icon] = map[tone];
  return <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 9, alignItems: 'flex-start', backgroundColor: bg, borderColor: border, borderWidth: 1, borderRadius: radius.sm, padding: 12 }}><Ionicons name={icon} size={18} color={fg} style={{ marginTop: 1 }} /><View style={{ flex: 1 }}>{typeof children === 'string' || typeof children === 'number' || Array.isArray(children) ? <Text style={{ color: fg, fontFamily: FONT_NAMES.medium, fontSize: 13.5, lineHeight: 19 }}>{children}</Text> : children}</View></View>;
}
