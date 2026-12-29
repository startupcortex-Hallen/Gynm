import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { Badge, Button, Card, Avatar, Screen, SectionTitle, Toggle } from '@/components/ui';
import { GOAL_LABELS, DIFFICULTY_LABELS, SUBSCRIPTION_STATUS_LABELS } from '@vetor/core';
import { useEntitlements } from '@/lib/use-entitlements';

export default function ProfileScreen() {
  const { profile, user, signOut } = useAuth(); const { tokens: t, radius, isDark, toggleDarkMode } = useTheme(); const router = useRouter();
  const { entitlements } = useEntitlements();
  const a = profile?.anamnesis ?? {};
  const planLabel = entitlements?.is_owner ? 'Proprietária' : entitlements?.plan ? `${entitlements.plan.name} · ${SUBSCRIPTION_STATUS_LABELS[entitlements.status] ?? entitlements.status}` : 'Sem assinatura';
  const links: Array<{ label: string; sub: string; icon: keyof typeof Ionicons.glyphMap; route: string }> = [
    { label: 'Assinatura', sub: planLabel, icon: 'card-outline', route: '/assinatura' },
    { label: 'Aparência', sub: 'Temas, modo claro/escuro e acessibilidade', icon: 'color-palette-outline', route: '/aparencia' },
    { label: 'Editar anamnese', sub: 'Objetivo, rotina, preferências e cuidados', icon: 'clipboard-outline', route: '/onboarding?edit=1' },
    { label: 'Biblioteca de exercícios', sub: 'Catálogo com execução e músculos', icon: 'library-outline', route: '/exercicios' },
    { label: 'Mapa anatômico', sub: 'Visualização 2D dos músculos', icon: 'body-outline', route: '/anatomia' },
    { label: 'Comunidade', sub: 'Compartilhe conquistas e experiências', icon: 'people-outline', route: '/comunidade' },
    { label: 'Desafios', sub: 'Metas individuais e entre amigos', icon: 'flag-outline', route: '/desafios' },
    { label: 'Notificações', sub: 'Atualizações de treino, dieta e conquistas', icon: 'notifications-outline', route: '/notificacoes' },
  ];
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 8 }}>
        <View>
          <Avatar name={profile?.display_name || profile?.full_name} path={profile?.avatar_path} size={86} radius={28} />
          <Pressable onPress={() => router.push('/perfil-editar')} accessibilityRole="button" accessibilityLabel="Alterar foto de perfil" style={{ position: 'absolute', right: -4, bottom: -4, width: 32, height: 32, borderRadius: 16, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: t.background }}><Ionicons name="camera" size={14} color={t.onPrimary} /></Pressable>
        </View>
        <View style={{ alignItems: 'center', gap: 3 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 23, color: t.textPrimary }}>{profile?.full_name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary }}>{profile?.email ?? user?.email}</Text>{profile?.phone ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>{profile.phone}</Text> : null}{profile?.city ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>{profile.city}</Text> : null}</View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}><Badge label="Aluno LIMOVE" tone="primary" />{entitlements?.plan || entitlements?.is_owner ? <Badge label={planLabel} tone={entitlements?.status === 'active' || entitlements?.status === 'trialing' || entitlements?.is_owner ? 'success' : 'warning'} /> : null}</View>
        <Button title="Editar nome e foto" icon="person-circle-outline" variant="secondary" small onPress={() => router.push('/perfil-editar')} />
      </View>
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Seu perfil de treino" actionLabel="Editar" onAction={() => router.push('/onboarding?edit=1')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
          {a.goal ? <Badge label={GOAL_LABELS[a.goal] ?? a.goal} tone="info" /> : null}{a.experience ? <Badge label={DIFFICULTY_LABELS[a.experience] ?? a.experience} tone="neutral" /> : null}{a.days_per_week ? <Badge label={`${a.days_per_week}x por semana`} tone="neutral" /> : null}{a.session_minutes ? <Badge label={`${a.session_minutes} min`} tone="neutral" /> : null}{a.equipment_access ? <Badge label={a.equipment_access} tone="neutral" /> : null}
        </View>
        {a.restrictions ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, lineHeight: 19 }}>Restrições informadas: {a.restrictions}</Text> : null}
      </Card>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: t.cardBackground, borderWidth: 1, borderColor: isDark ? t.primary : t.cardBorder, borderRadius: radius.lg, padding: 14 }}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={isDark ? 'moon' : 'sunny-outline'} size={20} color={t.onPrimaryContainer} /></View>
          <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14.5, color: t.textPrimary }}>Modo noturno</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{isDark ? 'Ativado em todas as telas' : 'Desativado — toque para ativar'}</Text></View>
          <Toggle value={isDark} onChange={() => void toggleDarkMode()} label="Modo noturno" />
        </View>
        {links.map((l) => (
          <Pressable key={l.label} onPress={() => router.push(l.route as never)} accessibilityRole="button" accessibilityLabel={l.label} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: t.cardBackground, borderWidth: 1, borderColor: t.cardBorder, borderRadius: radius.lg, padding: 14, opacity: pressed ? 0.8 : 1 }]}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={l.icon} size={20} color={t.primary} /></View>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14.5, color: t.textPrimary }}>{l.label}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{l.sub}</Text></View>
            <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
          </Pressable>
        ))}
      </View>
      <Card style={{ gap: 8, backgroundColor: t.surfaceVariant }}>
        <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: t.textPrimary }}>Privacidade e dados</Text>
        <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>Medidas, fotos, histórico de treinos e registros de refeições são privados e visíveis apenas para você e para a equipe autorizada conforme as permissões (seu personal e sua nutricionista vinculada). Para exclusão ou correção de dados, fale com a administração do LIMOVE.</Text>
      </Card>
      <Button title="Sair da conta" variant="secondary" icon="log-out-outline" onPress={() => void signOut()} full />
      <Text style={{ textAlign: 'center', fontFamily: FONT_NAMES.regular, fontSize: 11, color: t.textMuted }}>LIMOVE · versão 1.1.0 · treinamento, nutrição e assinaturas</Text>
    </Screen>
  );
}
