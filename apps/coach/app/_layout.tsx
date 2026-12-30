import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { AppProviders, useAuth, useTheme } from '@/providers';

function Navigator() {
  const { tokens, mode } = useTheme();
  const { user, profile, roles, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const root = segments[0] as string | undefined;
    const isPublic = root === 'login' || root === 'aparencia';
    if (!user && !isPublic) { router.replace('/login'); return; }
    // Áreas exclusivas do personal trainer; outros papéis veem a tela de orientação em "/".
    const coachOnly = root === '(tabs)' || root === 'aluno' || root === 'treino';
    if (user && profile && roles.length > 0 && !roles.includes('coach') && coachOnly) router.replace('/');
  }, [user, profile, roles, loading, segments, router]);

  if (loading) return <View style={{ flex: 1, backgroundColor: tokens.background, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={tokens.primary} /></View>;

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: tokens.background }, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="login" options={{ animation: 'fade' }} />
        <Stack.Screen name="aparencia" options={{ presentation: 'modal' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="aluno/[id]" />
        <Stack.Screen name="treino/[id]" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Sora_700Bold, Sora_800ExtraBold, Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold });
  if (!fontsLoaded) return <View style={{ flex: 1 }} />;
  return <AppProviders><Navigator /></AppProviders>;
}
