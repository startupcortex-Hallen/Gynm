import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import NetInfo from '@react-native-community/netinfo';
import { AppProviders, useAuth, useTheme } from '@/providers';
import { flushQueue } from '@/lib/training';

function Navigator() {
  const { tokens, mode } = useTheme();
  const { user, profile, roles, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => { if (state.isConnected) void flushQueue(); });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (loading) return;
    const root = segments[0] as string | undefined;
    const isPublic = root === 'login' || root === 'cadastro' || root === 'aparencia';
    if (!user && !isPublic) { router.replace('/login'); return; }
    // Rotas exclusivas do aluno: proprietária e personal trainer são redirecionados
    // para a tela de orientação (o painel de gestão fica no navegador).
    const studentOnly = root === '(tabs)' || root === 'sessao' || root === 'resgatar' || root === 'onboarding' || root === 'assinatura' || root === 'exercicios';
    if (user && profile && roles.length > 0 && !roles.includes('student') && studentOnly) router.replace('/');
  }, [user, profile, roles, loading, segments, router]);

  if (loading) return <View style={{ flex: 1, backgroundColor: tokens.background, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={tokens.primary} /></View>;

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: tokens.background }, animation: 'slide_from_right' }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="login" options={{ animation: 'fade' }} />
        <Stack.Screen name="cadastro" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="aparencia" options={{ presentation: 'modal' }} />
        <Stack.Screen name="perfil-editar" />
        <Stack.Screen name="assinatura" />
        <Stack.Screen name="exercicios" />
        <Stack.Screen name="resgatar" options={{ presentation: 'modal' }} />
        <Stack.Screen name="sessao/[id]" options={{ gestureEnabled: false, animation: 'fade' }} />
        <Stack.Screen name="exercicio/[id]" />
        <Stack.Screen name="anatomia" />
        <Stack.Screen name="post/[id]" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Sora_700Bold, Sora_800ExtraBold, Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold });
  if (!fontsLoaded) return <View style={{ flex: 1 }} />;
  return <AppProviders><Navigator /></AppProviders>;
}
