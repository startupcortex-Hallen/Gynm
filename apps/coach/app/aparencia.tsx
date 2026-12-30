import React, { useMemo, useState } from 'react';
import { Image, Pressable, Text, useColorScheme, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DEFAULT_APPEARANCE_PREFERENCE, THEME_PRESENTATION, THEMES, applyHighContrastTokens, getTheme, resolveColorMode, type AppearanceMode, type AppearancePreference, type ThemeId, type ThemeTokens } from '@vetor/design-tokens';
import { useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Button, Header, Screen, Toggle } from '@/components/ui';

function Preview({ tokens: p }: { tokens: ThemeTokens }) {
  return (
    <View style={{ backgroundColor: p.background, borderRadius: 16, borderWidth: 1, borderColor: p.border, padding: 11, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Image source={require('../assets/icon.png')} style={{ width: 20, height: 20, borderRadius: 6 }} accessibilityLabel="Logo LIMOVE" /><View style={{ flexDirection: 'row', gap: 4 }}>{[p.primary, p.info, p.warning].map((c, i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c }} />)}</View></View>
      <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 18, lineHeight: 21, color: p.textPrimary }}>Seu treino,{'\n'}no seu ritmo.</Text>
      <View style={{ flexDirection: 'row', gap: 7 }}>
        <View style={{ flex: 1.15, backgroundColor: p.surfaceElevated, borderRadius: 10, borderWidth: 1, borderColor: p.border, padding: 8, gap: 5 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 8, color: p.textMuted }}>VOLUME SEMANAL</Text><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 16, color: p.textPrimary }}>12,4 t</Text><View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 26 }}>{[45, 72, 55, 88, 66, 96].map((h, i) => <View key={i} style={{ flex: 1, height: `${h}%`, backgroundColor: p.chartColors[i % p.chartColors.length], borderRadius: 3 }} />)}</View></View>
        <View style={{ flex: 0.85, backgroundColor: p.surfaceElevated, borderRadius: 10, borderWidth: 1, borderColor: p.border, padding: 8, justifyContent: 'space-between' }}><View><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 8, color: p.textMuted }}>FREQUÊNCIA</Text><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 16, color: p.textPrimary }}>4/5</Text></View><View style={{ backgroundColor: p.primary, borderRadius: 7, paddingVertical: 6, alignItems: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 8.5, color: p.onPrimary }}>Iniciar treino</Text></View></View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: p.navigationBackground, borderRadius: 9, borderWidth: 1, borderColor: p.border, paddingVertical: 6 }}><View style={{ width: 14, height: 5, borderRadius: 4, backgroundColor: p.border }} /><View style={{ width: 22, height: 5, borderRadius: 4, backgroundColor: p.navigationSelected }} /><View style={{ width: 14, height: 5, borderRadius: 4, backgroundColor: p.border }} /><View style={{ width: 14, height: 5, borderRadius: 4, backgroundColor: p.border }} /></View>
    </View>
  );
}

export default function AppearanceScreen() {
  const router = useRouter(); const { tokens, preference, active, isPreviewing, preview, cancelPreview, apply, reset, isDark, setAppearance } = useTheme(); const t = tokens;
  const systemDark = useColorScheme() === 'dark'; const [busy, setBusy] = useState<'apply' | 'reset' | null>(null); const [message, setMessage] = useState<string | null>(null);
  const mode = resolveColorMode(active.appearance, systemDark);
  const update = (patch: Partial<AppearancePreference>) => preview({ ...active, ...patch });
  const options = useMemo(() => THEME_PRESENTATION.map((meta) => { const raw = getTheme(meta.id, mode); return { ...meta, raw, tokens: active.highContrast ? applyHighContrastTokens(raw) : raw }; }), [mode, active.highContrast]);
  const doApply = async () => { setBusy('apply'); const r = await apply(active); setBusy(null); setMessage(r.synced ? 'Tema aplicado e sincronizado com sua conta.' : r.error ?? 'Tema aplicado neste dispositivo.'); };
  const doReset = async () => { setBusy('reset'); const r = await reset(); setBusy(null); setMessage(r.synced ? 'Aparência padrão restaurada e sincronizada.' : 'Aparência padrão restaurada neste dispositivo.'); };
  const doToggleDark = async (enabled: boolean) => { const r = await setAppearance(enabled ? 'dark' : 'light'); setMessage(r.synced ? (enabled ? 'Modo noturno ativado em todas as telas.' : 'Modo noturno desativado.') : r.error ?? 'Modo noturno atualizado neste dispositivo.'); };

  return (
    <Screen>
      <Header title="Aparência" subtitle="Personalize o LIMOVE com pré-visualização instantânea" onBack={() => router.back()} right={<View />} />
      {message ? <AlertBanner tone="success">{message}</AlertBanner> : null}
      {isPreviewing ? <AlertBanner tone="info">Pré-visualizando — toque em “Aplicar tema” para salvar.</AlertBanner> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: tokens.surface, borderWidth: 1.5, borderColor: isDark ? tokens.primary : tokens.border, borderRadius: 18, padding: 14 }}>
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: tokens.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={isDark ? 'moon' : 'sunny'} size={21} color={tokens.onPrimaryContainer} /></View>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 15.5, color: tokens.textPrimary }}>Modo noturno</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: tokens.textSecondary, marginTop: 2 }}>{isDark ? 'Ativado em todas as telas' : 'Desativado — usando o modo claro'}</Text></View>
        <Toggle value={isDark} onChange={(v) => void doToggleDark(v)} label="Modo noturno" />
      </View>
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: tokens.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 }}>Modo de aparência</Text>
        <View style={{ flexDirection: 'row', backgroundColor: tokens.surfaceVariant, borderRadius: tokens.border ? 16 : 16, borderWidth: 1, borderColor: tokens.border, padding: 4, gap: 4 }}>
          {([{ id: 'light' as AppearanceMode, label: 'Claro', icon: 'sunny-outline' as const }, { id: 'dark' as AppearanceMode, label: 'Escuro', icon: 'moon-outline' as const }, { id: 'system' as AppearanceMode, label: 'Automático', icon: 'phone-portrait-outline' as const }]).map((m) => (
            <Pressable key={m.id} onPress={() => update({ appearance: m.id })} accessibilityRole="button" accessibilityState={{ selected: active.appearance === m.id }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 10, borderRadius: 12, backgroundColor: active.appearance === m.id ? tokens.surfaceElevated : 'transparent', minHeight: 44 }}><Ionicons name={m.icon} size={16} color={active.appearance === m.id ? tokens.textPrimary : tokens.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: active.appearance === m.id ? tokens.textPrimary : tokens.textSecondary }}>{m.label}</Text></Pressable>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable onPress={() => update({ highContrast: !active.highContrast })} accessibilityRole="switch" accessibilityState={{ checked: active.highContrast }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: active.highContrast ? tokens.primary : tokens.border, backgroundColor: active.highContrast ? tokens.primaryContainer : tokens.surface }}><Ionicons name="contrast-outline" size={18} color={active.highContrast ? tokens.onPrimaryContainer : tokens.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12.5, color: active.highContrast ? tokens.onPrimaryContainer : tokens.textSecondary, flex: 1 }}>Alto contraste</Text><Ionicons name={active.highContrast ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={active.highContrast ? tokens.onPrimaryContainer : tokens.textMuted} /></Pressable>
        <Pressable onPress={() => update({ reduceMotion: !active.reduceMotion })} accessibilityRole="switch" accessibilityState={{ checked: active.reduceMotion }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: active.reduceMotion ? tokens.primary : tokens.border, backgroundColor: active.reduceMotion ? tokens.primaryContainer : tokens.surface }}><Ionicons name="sparkles-outline" size={18} color={active.reduceMotion ? tokens.onPrimaryContainer : tokens.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12.5, color: active.reduceMotion ? tokens.onPrimaryContainer : tokens.textSecondary, flex: 1 }}>Reduzir movimento</Text><Ionicons name={active.reduceMotion ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={active.reduceMotion ? tokens.onPrimaryContainer : tokens.textMuted} /></Pressable>
      </View>
      <View style={{ gap: 12 }}>
        <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: tokens.textPrimary }}>Escolha uma identidade</Text>
        {options.map((opt) => {
          const selected = active.themeId === opt.id;
          return (
            <Pressable key={opt.id} onPress={() => update({ themeId: opt.id as ThemeId })} accessibilityRole="radio" accessibilityState={{ selected }} style={({ pressed }) => [{ borderRadius: 24, borderWidth: 2, borderColor: selected ? tokens.primary : tokens.border, backgroundColor: tokens.surface, padding: 12, gap: 10, opacity: pressed ? 0.9 : 1 }]}>
              <View style={{ position: 'relative' }}><Preview tokens={opt.tokens} />{selected ? <View style={{ position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: tokens.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: tokens.background }}><Ionicons name="checkmark" size={16} color={tokens.onPrimary} /></View> : null}</View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 15.5, color: tokens.textPrimary }}>{opt.name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: tokens.textSecondary, lineHeight: 18, marginTop: 2 }}>{opt.description}</Text></View>
                <View style={{ flexDirection: 'row', gap: 4 }}>{[opt.raw.primary, opt.raw.secondary, opt.raw.background].map((c, i) => <View key={i} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: c, borderWidth: 1, borderColor: tokens.border }} />)}</View>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: 8 }}>
        <Button title={isPreviewing ? 'Aplicar tema' : 'Tema aplicado'} icon="checkmark-circle-outline" onPress={() => void doApply()} loading={busy === 'apply'} disabled={busy !== null || !isPreviewing} full />
        {isPreviewing ? <Button title="Descartar prévia" variant="ghost" onPress={cancelPreview} full /> : null}
        <Button title="Restaurar padrão" variant="secondary" icon="refresh-outline" onPress={() => void doReset()} loading={busy === 'reset'} disabled={busy !== null} full />
      </View>
      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: tokens.textMuted, textAlign: 'center', lineHeight: 17 }}>Sua preferência é individual, fica salva neste dispositivo e é sincronizada com sua conta. Sem internet, ela continua funcionando e sincroniza quando a conexão voltar.</Text>
    </Screen>
  );
}
