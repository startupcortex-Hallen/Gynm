import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Button, Card, EmptyState, Header, IconButton, RingProgress, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { greetingForNow } from '@/lib/helpers';
import { canUseFeature, formatDate, formatDuration, formatKg, type FeatureKey } from '@vetor/core';
import { getUnfinishedSession, loadActiveTraining, type ActiveTraining, type LocalSession } from '@/lib/training';
import { supabase } from '@/lib/supabase';
import { useEntitlements } from '@/lib/use-entitlements';

interface ContentItem { id: string; title: string; subtitle: string | null; body: string | null; type: string; }
const QUICK_LINKS: Array<{ label: string; icon: keyof typeof Ionicons.glyphMap; route: string; feature?: FeatureKey }> = [
  { label: 'Exercícios', icon: 'barbell-outline', route: '/exercicios', feature: 'exercise_library' },
  { label: 'Anatomia', icon: 'body-outline', route: '/anatomia' },
  { label: 'Comunidade', icon: 'people-outline', route: '/comunidade', feature: 'community' },
  { label: 'Desafios', icon: 'flag-outline', route: '/desafios', feature: 'challenges' },
];

export default function HomeScreen() {
  const { user, profile } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const { entitlements } = useEntitlements();
  const [loading, setLoading] = useState(true); const [training, setTraining] = useState<ActiveTraining | null>(null); const [weekSessions, setWeekSessions] = useState(0); const [totalSessions, setTotalSessions] = useState(0); const [prCount, setPrCount] = useState(0); const [latestWeight, setLatestWeight] = useState<number | null>(null); const [contents, setContents] = useState<ContentItem[]>([]); const [unread, setUnread] = useState(0); const [unfinished, setUnfinished] = useState<LocalSession | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    const now = new Date(); const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const [train, weekRes, totalRes, prRes, weightRes, contentRes, notifRes, pending] = await Promise.all([
      loadActiveTraining(user.id), supabase.from('workout_sessions').select('id', { count: 'exact', head: true }).eq('student_id', user.id).eq('status', 'completed').gte('started_at', monday.toISOString()),
      supabase.from('workout_sessions').select('id', { count: 'exact', head: true }).eq('student_id', user.id).eq('status', 'completed'),
      supabase.from('personal_records').select('id', { count: 'exact', head: true }).eq('student_id', user.id).eq('is_current', true),
      supabase.from('body_measurements').select('weight_kg').eq('student_id', user.id).not('weight_kg', 'is', null).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('content_items').select('id, title, subtitle, body, type').eq('status', 'active').in('audience', ['all', 'students']).order('is_featured', { ascending: false }).order('sort_order').limit(6),
      supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null),
      getUnfinishedSession(user.id),
    ]);
    setTraining(train); setWeekSessions(weekRes.count ?? 0); setTotalSessions(totalRes.count ?? 0); setPrCount(prRes.count ?? 0); setLatestWeight(weightRes.data?.weight_kg != null ? Number(weightRes.data.weight_kg) : null); setContents((contentRes.data ?? []) as ContentItem[]); setUnread(notifRes.count ?? 0); setUnfinished(pending); setLoading(false);
  }, [user]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const firstName = (profile?.full_name ?? '').split(' ')[0] || 'aluno';
  const frequency = training?.assignment.version?.frequency_per_week ?? 0;
  const progress = frequency > 0 ? Math.min(1, weekSessions / frequency) : 0;
  const nextDay = training?.weeks[0]?.days[0] ?? null;
  // O card do planejamento usa gradiente escuro em todos os temas; o texto precisa
  // ser sempre claro (no modo noturno, t.onPrimary é escuro porque o primário é claro).
  const onGradient = t.isDark ? t.textPrimary : t.onPrimary;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={() => router.push('/perfil-editar')} accessibilityRole="button" accessibilityLabel="Editar perfil e foto"><Avatar name={profile?.display_name || profile?.full_name} path={profile?.avatar_path} size={48} /></Pressable>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>{greetingForNow()},</Text><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 20, color: t.textPrimary }} numberOfLines={1}>{profile?.display_name?.split(' ')[0] || firstName}</Text></View>
        <IconButton icon="notifications-outline" label="Notificações" badge={unread} onPress={() => router.push('/notificacoes')} />
      </View>

      {unfinished ? (
        <Pressable onPress={() => router.push(`/sessao/${unfinished.id}`)} accessibilityRole="button" accessibilityLabel="Retomar treino em andamento" style={{ backgroundColor: t.warningContainer, borderColor: t.warning, borderWidth: 1, borderRadius: radius.lg, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="pause-circle" size={24} color={t.onWarningContainer} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, color: t.onWarningContainer, fontSize: 14 }}>Você tem um treino em andamento</Text><Text style={{ fontFamily: FONT_NAMES.regular, color: t.onWarningContainer, fontSize: 12.5 }}>{unfinished.dayTitle} · toque para retomar</Text></View><Ionicons name="arrow-forward" size={18} color={t.onWarningContainer} />
        </Pressable>
      ) : null}

      {training ? (
        <LinearGradient colors={[t.gradientFrom, t.gradientTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: 20, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: onGradient, letterSpacing: 0.6 }}>SEU PLANEJAMENTO ATUAL</Text></View>
              <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, lineHeight: 29, color: onGradient, letterSpacing: -0.5 }}>{training.assignment.program.name}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: onGradient, opacity: 0.86 }}>Versão {training.assignment.version?.version_no} · {frequency}x por semana{training.assignment.end_date ? ` · até ${formatDate(training.assignment.end_date)}` : ''}</Text>
            </View>
            <View style={{ backgroundColor: t.surfaceElevated, borderRadius: 24, padding: 5 }}><RingProgress progress={progress} size={76} label={`${weekSessions}/${frequency || '—'}`} sublabel="semana" /></View>
          </View>
          <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 13.5, color: onGradient, opacity: 0.9 }}>{weekSessions === 0 ? 'Sua semana começa com o próximo treino. Vá no seu ritmo.' : weekSessions >= frequency ? 'Meta semanal concluída. Excelente consistência!' : `Você já concluiu ${weekSessions} de ${frequency} treinos nesta semana.`}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={() => router.push('/(tabs)/treino')} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, backgroundColor: t.surfaceElevated, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }, pressed && { opacity: 0.85 }]}><Ionicons name="barbell" size={17} color={t.textPrimary} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.textPrimary }}>Abrir Meu Treino</Text></Pressable>
          </View>
        </LinearGradient>
      ) : loading ? <Skeleton height={200} radius={radius.xl} /> : entitlements && !canUseFeature(entitlements, 'training') ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="lock-closed-outline" size={21} color={t.onPrimaryContainer} /></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>Treinamento não incluído no seu plano</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, marginTop: 2 }}>Assine um plano com treinamento para receber e executar seus treinos personalizados.</Text></View></View>
          <Button title="Ver planos" icon="card-outline" onPress={() => router.push('/assinatura')} full />
        </Card>
      ) : (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="key-outline" size={21} color={t.onPrimaryContainer} /></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>Libere seu planejamento</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, marginTop: 2 }}>Você ainda não tem um treino ativo. Use o código entregue pela equipe.</Text></View></View>
          <Button title="Tenho um código de treino" icon="key-outline" onPress={() => router.push('/resgatar')} full />
        </Card>
      )}

      {training?.assignment.pending_version_id ? (
        <Pressable onPress={() => router.push('/(tabs)/treino')} accessibilityRole="button" style={{ backgroundColor: t.infoContainer, borderColor: t.info, borderWidth: 1, borderRadius: radius.md, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 10 }}><Ionicons name="sparkles-outline" size={20} color={t.onInfoContainer} /><Text style={{ flex: 1, fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.onInfoContainer }}>Seu treinador publicou a versão {training.assignment.pending_version_no}. Confirme em Meu Treino para aplicá-la.</Text><Ionicons name="chevron-forward" size={18} color={t.onInfoContainer} /></Pressable>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="checkmark-done-circle-outline" size={20} color={t.primary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{totalSessions}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Treinos concluídos</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="trophy-outline" size={20} color={t.tertiary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{prCount}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Recordes atuais</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="scale-outline" size={20} color={t.info} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 20, color: t.textPrimary }}>{latestWeight != null ? formatKg(latestWeight).replace(' kg', '') : '—'}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>{latestWeight != null ? 'kg · último peso' : 'Peso não registrado'}</Text></Card>
      </View>

      {nextDay ? (
        <View style={{ gap: 10 }}>
          <SectionTitle title="Próximo treino" actionLabel="Ver todos" onAction={() => router.push('/(tabs)/treino')} />
          <Card onPress={() => router.push('/(tabs)/treino')} accessibilityLabel={`Abrir treino ${nextDay.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 18, color: t.onPrimaryContainer }}>{nextDay.label.slice(0, 1)}</Text></View>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }}>{nextDay.title}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{nextDay.focus || 'Treino planejado'} · {nextDay.blocks.reduce((sum, b) => sum + b.exercises.length, 0)} exercícios{nextDay.estimated_duration_min ? ` · ~${nextDay.estimated_duration_min} min` : ''}</Text></View>
            <Ionicons name="chevron-forward" size={20} color={t.textMuted} />
          </Card>
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <SectionTitle title="Acesso rápido" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {QUICK_LINKS.map((q) => {
            const locked = Boolean(q.feature && entitlements && !canUseFeature(entitlements, q.feature));
            return (
              <Pressable key={q.label} onPress={() => router.push((locked ? '/assinatura' : q.route) as never)} accessibilityRole="button" accessibilityLabel={locked ? `${q.label} — disponível em planos` : q.label} style={({ pressed }) => [{ flex: 1, backgroundColor: t.cardBackground, borderWidth: 1, borderColor: t.cardBorder, borderRadius: radius.lg, paddingVertical: 14, alignItems: 'center', gap: 7 }, pressed && { opacity: 0.8 }]}>
                <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={locked ? 'lock-closed-outline' : q.icon} size={20} color={locked ? t.textMuted : t.primary} /></View><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 11.5, color: locked ? t.textMuted : t.textSecondary }}>{q.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {contents.length > 0 ? (
        <View style={{ gap: 10 }}>
          <SectionTitle title="Para ler e aplicar" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 4 }}>
            {contents.map((c) => (
              <Pressable key={c.id} onPress={() => router.push({ pathname: '/post/[id]', params: { id: 'conteudo', title: c.title, body: c.body ?? '', subtitle: c.subtitle ?? '' } })} accessibilityRole="button" style={({ pressed }) => [{ width: 264, backgroundColor: t.cardBackground, borderColor: t.cardBorder, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 8 }, pressed && { opacity: 0.85 }]}>
                <View style={{ alignSelf: 'flex-start', backgroundColor: t.primaryContainer, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.onPrimaryContainer }}>{c.type === 'tip' ? 'DICA' : c.type === 'video' ? 'VÍDEO' : 'ARTIGO'}</Text></View>
                <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary, lineHeight: 21 }} numberOfLines={2}>{c.title}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, lineHeight: 19 }} numberOfLines={3}>{c.body}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </Screen>
  );
}
