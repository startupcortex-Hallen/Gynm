import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { Button, EmptyState } from '@/components/ui';

export default function Index() {
  const { user, profile, roles, loading, profileError, signOut, refresh } = useAuth();
  const { tokens: t, space } = useTheme(); const router = useRouter();

  if (loading) return <View style={{ flex: 1, backgroundColor: t.background, alignItems: 'center', justifyContent: 'center', gap: 12 }}><ActivityIndicator size="large" color={t.primary} /><Text style={{ color: t.textSecondary, fontFamily: FONT_NAMES.medium }}>Preparando seu treino…</Text></View>;
  if (!user) return <Redirect href="/login" />;
  if (!profile) return (
    <View style={{ flex: 1, backgroundColor: t.background, padding: space.xl, justifyContent: 'center' }}>
      {profileError ? <EmptyState icon="cloud-offline-outline" title="Não foi possível carregar seu perfil" description={profileError} action={<View style={{ gap: 8 }}><Button title="Tentar novamente" onPress={() => void refresh()} /><Button title="Sair" variant="ghost" onPress={() => void signOut()} /></View>} /> : <ActivityIndicator color={t.primary} />}
    </View>
  );
  if (!roles.includes('student')) return (
    <View style={{ flex: 1, backgroundColor: t.background, padding: space.xl, justifyContent: 'center' }}>
      <EmptyState icon="briefcase-outline" title="Use o painel de gestão LIMOVE" description="Esta conta é de proprietária, personal trainer ou nutricionista. No aplicativo ficam apenas os alunos: é no painel de gestão (navegador) que você monta treinos, prescreve dietas e acompanha seus alunos." action={<Button title="Sair" variant="secondary" onPress={() => void signOut()} />} />
    </View>
  );
  if (profile.status !== 'active') return (
    <View style={{ flex: 1, backgroundColor: t.background, padding: space.xl, justifyContent: 'center' }}>
      <EmptyState icon="shield-outline" title={profile.status === 'suspended' ? 'Conta suspensa' : 'Conta arquivada'} description={profile.suspension_reason || 'Sua conta não está ativa. Fale com a proprietária ou seu treinador para regularizar o acesso.'} action={<Button title="Sair" variant="secondary" onPress={() => void signOut()} />} />
    </View>
  );
  if (!profile.onboarding_completed) return <Redirect href="/onboarding" />;
  return <Redirect href="/(tabs)/inicio" />;
}
