import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { Redirect, Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';

const ITEMS: Array<{ name: string; label: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap }> = [
  { name: 'inicio', label: 'Início', icon: 'home-outline', activeIcon: 'home' },
  { name: 'treino', label: 'Meu Treino', icon: 'barbell-outline', activeIcon: 'barbell' },
  { name: 'nutricao', label: 'Nutrição', icon: 'restaurant-outline', activeIcon: 'restaurant' },
  { name: 'evolucao', label: 'Evolução', icon: 'stats-chart-outline', activeIcon: 'stats-chart' },
  { name: 'perfil', label: 'Perfil', icon: 'person-outline', activeIcon: 'person' },
];

function TabButton({ name, label, icon, activeIcon, focused, onPress }: { name: string; label: string; icon: keyof typeof Ionicons.glyphMap; activeIcon: keyof typeof Ionicons.glyphMap; focused: boolean; onPress: () => void }) {
  const { tokens: t } = useTheme();
  const progress = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(progress, { toValue: focused ? 1 : 0, useNativeDriver: true, damping: 18, stiffness: 210, mass: 0.7 }).start();
  }, [focused, progress]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const pillOpacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const pillScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });
  return (
    <Pressable
      testID={`tab-${name}`}
      onPress={() => { if (!focused) void Haptics.selectionAsync().catch(() => undefined); onPress(); }}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      aria-selected={focused}
      accessibilityLabel={label}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingTop: 4, paddingBottom: 4, minHeight: 62 }}
    >
      <Animated.View style={{ alignItems: 'center', gap: 3, transform: [{ translateY }, { scale }] }}>
        <View style={{ width: 48, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 16, backgroundColor: t.primaryContainer, borderWidth: 1, borderColor: t.primary, opacity: pillOpacity, transform: [{ scale: pillScale }], ...Platform.select({ android: { elevation: focused ? 3 : 0 } }) }} />
          <Ionicons name={focused ? activeIcon : icon} size={21} color={focused ? t.navigationSelected : t.navigationUnselected} />
        </View>
        <Text numberOfLines={1} style={{ fontFamily: focused ? FONT_NAMES.bold : FONT_NAMES.medium, fontSize: 10.5, color: focused ? t.navigationSelected : t.navigationUnselected }}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export default function TabsLayout() {
  const { tokens: t } = useTheme();
  const { user, profile, roles } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // As abas (incluindo "Meu Treino") são exclusivas do aluno. Proprietária e
  // personal trainer entregam os treinos pelo painel e nunca devem ver esta área,
  // mesmo por deep link, cache de sessão ou troca de papel com o app aberto.
  if (!user) return <Redirect href="/login" />;
  if (!profile) return <View style={{ flex: 1, backgroundColor: t.background }} />;
  if (!roles.includes('student')) return <Redirect href="/" />;
  if (profile.status !== 'active') return <Redirect href="/" />;
  if (!profile.onboarding_completed) return <Redirect href="/onboarding" />;

  return (
    <Tabs backBehavior="history" screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.background } }} tabBar={(props) => {
      const { state } = props as any;
      const activeRoute = state.routes[state.index];
      const activeName = activeRoute?.name as string | undefined;
      return (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', backgroundColor: t.navigationBackground, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 8, ...Platform.select({ ios: { shadowColor: t.shadow, shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: -4 } }, android: { elevation: 12 } }) }}>
          {state.routes.map((route: any) => {
            const item = ITEMS.find((i) => i.name === route.name); if (!item) return null;
            const focused = route.name === activeName;
            const onPress = () => {
              if (focused) return;
              router.navigate(`/${item.name}` as never);
            };
            return <TabButton key={route.key} name={item.name} label={item.label} icon={item.icon} activeIcon={item.activeIcon} focused={focused} onPress={onPress} />;
          })}
        </View>
      );
    }}>
      <Tabs.Screen name="inicio" />
      <Tabs.Screen name="treino" />
      <Tabs.Screen name="nutricao" />
      <Tabs.Screen name="evolucao" />
      <Tabs.Screen name="perfil" />
    </Tabs>
  );
}
