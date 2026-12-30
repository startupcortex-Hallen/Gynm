import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { Button, EmptyState } from '@/components/ui';

export default function Index() {
  const { user, profile, roles, loading, profileError, signOut, refresh } = useAuth();
  const { tokens: t, space } = useTheme(); const router = useRouter();

  if (loading) return <View style={{ flex: 1, backgroundColor: t.background, alignItems: 'center', justifyContent: 'center', gap: 12 }}><ActivityIndicator size="large" color={t.primary} /><Text style={{ color: t.textSecondary, fontFamily: FONT_NAMES.medium }}>Preparando seu painel…</Text></View>;
  if (!user) return <Redirect href="/login" />;
  if (!profile) return (
    <View style={{ flex: 1, backgroundColor: t.background, padding: space.xl, justifyContent: 'center' }}>
      {profileError ? <EmptyState icon="cloud-offline-outline" title="Não foi possível carregar seu perfil" description={profileError} action={<View style={{ gap: 8 }}><Button title="Tentar novamente" onPress={() => void refresh()} /><Button title="Sair" variant="ghost" onPress={() => void signOut()} /></View>} /> : <ActivityIndicator color={t.primary} />}
    </View>
  );
  if (profile.status !== 'active') return (
    <View style={{ flex: 1, backgroundColor: t.background, padding: space.xl, justifyContent: 'center' }}>
      <EmptyState icon="shield-outline" title={profile.status === 'suspended' ? 'Conta suspensa' : 'Conta arquivada'} description={profile.suspension_reason || 'Sua conta não está ativa. Fale com a proprietária para regularizar o acesso.'} action={<Button title="Sair" variant="secondary" onPress={() => void signOut()} />} />
    </View>
  );
  if (!roles.includes('coach')) {
    const isStudent = roles.includes('student');
    return (
      <View style={{ flex: 1, backgroundColor: t.background, padding: space.xl, justifyContent: 'center' }}>
        <EmptyState
          icon={isStudent ? 'barbell-outline' : 'briefcase-outline'}
          title={isStudent ? 'Use o aplicativo do aluno' : 'Use o painel de gestão'}
          description={isStudent ? 'Esta conta é de aluno. O LIMOVE Personal é exclusivo para personal trainers. Baixe/abra o app do aluno para treinar, registrar evolução e acompanhar sua dieta.' : 'Esta conta é de proprietária ou nutricionista. O LIMOVE Personal é exclusivo do personal trainer; para administrar alunos, treinos, nutrição e assinaturas use o painel de gestão no navegador.'}
          action={<Button title="Sair" variant="secondary" onPress={() => void signOut()} />}
        />
      </View>
    );
  }
  return <Redirect href="/(tabs)/inicio" />;
}
