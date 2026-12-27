import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, Illustration, Screen, SectionTitle } from '@/components/ui';
import { Equipment3D } from '@/components/equipment-3d';
import { DIFFICULTY_LABELS } from '@vetor/core';
import { mediaUrl, supabase } from '@/lib/supabase';

export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>(); const router = useRouter(); const { tokens: t, radius } = useTheme();
  const [exercise, setExercise] = useState<Record<string, any> | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!id) return; setLoading(true);
    const { data, error: e } = await supabase.from('exercises').select('*, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(id, name), exercise_muscles(role, muscle_group_id, muscle_groups(name)), exercise_equipment(is_required, equipment(id, name, instructions, cautions, illustration_key)), exercise_media(kind, storage_path, external_url, alt_text, is_primary)').eq('id', id).maybeSingle();
    if (e || !data) setError('Exercício não encontrado ou indisponível.'); else setExercise(data as Record<string, any>); setLoading(false);
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  if (loading) return <Screen><ActivityIndicator color={t.primary} style={{ marginTop: 60 }} /></Screen>;
  if (error || !exercise) return <Screen><AlertBanner tone="error">{error ?? 'Exercício indisponível.'}</AlertBanner><Button title="Voltar" variant="secondary" onPress={() => router.back()} /></Screen>;
  const steps: string[] = Array.isArray(exercise.steps) ? exercise.steps : []; const errors: string[] = Array.isArray(exercise.common_errors) ? exercise.common_errors : []; const tips: string[] = Array.isArray(exercise.tips) ? exercise.tips : [];
  const primary = (exercise.exercise_muscles ?? []).filter((m: any) => m.role === 'primary').map((m: any) => m.muscle_groups?.name).filter(Boolean); const secondary = (exercise.exercise_muscles ?? []).filter((m: any) => m.role === 'secondary').map((m: any) => m.muscle_groups?.name).filter(Boolean);
  const equipment = (exercise.exercise_equipment ?? []).map((x: any) => x.equipment).filter(Boolean); const media = (exercise.exercise_media ?? []).filter((m: any) => m.kind !== 'video');
  const mediaList = media.length ? media : [{ kind: 'gif', storage_path: null, external_url: null, is_primary: false }];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => router.back()} accessibilityLabel="Voltar" style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}><Ionicons name="arrow-back" size={20} color={t.textPrimary} /></Pressable>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 23, lineHeight: 27, color: t.textPrimary }}>{exercise.name}</Text>{exercise.original_name ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>{exercise.original_name}</Text> : null}</View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}><Badge label={DIFFICULTY_LABELS[exercise.difficulty as keyof typeof DIFFICULTY_LABELS] ?? exercise.difficulty} tone="primary" />{exercise.movement_pattern ? <Badge label={String(exercise.movement_pattern)} tone="info" /> : null}{exercise.mechanic ? <Badge label={exercise.mechanic === 'compound' ? 'Multiarticular' : 'Isolado'} tone="neutral" /> : null}</View>
      <Card style={{ padding: 10, gap: 8, backgroundColor: t.surfaceVariant }}>
        {mediaList[0]?.storage_path || mediaList[0]?.external_url ? <Image source={{ uri: (mediaList[0].storage_path ? mediaUrl('exercise-media', mediaList[0].storage_path) : mediaList[0].external_url) ?? '' }} style={{ width: '100%', height: 220, borderRadius: radius.md }} resizeMode="cover" accessibilityLabel={mediaList[0].alt_text ?? exercise.name} /> : <View style={{ height: 190, alignItems: 'center', justifyContent: 'center', gap: 8 }}><Illustration illustrationKey={exercise.illustration_key} size={124} /><Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12, color: t.textMuted }}>Ilustração esquemática do padrão de movimento</Text></View>}
        {media.length > 1 ? <View style={{ flexDirection: 'row', gap: 6 }}>{media.slice(1, 5).map((m: any, i: number) => { const uri = m.storage_path ? mediaUrl('exercise-media', m.storage_path) : m.external_url; return uri ? <Image key={i} source={{ uri }} style={{ flex: 1, height: 64, borderRadius: 10 }} /> : null; })}</View> : null}
      </Card>
      {exercise.description ? <Card><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14.5, lineHeight: 22, color: t.textSecondary }}>{exercise.description}</Text></Card> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, gap: 6 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>Músculos principais</Text><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{primary.join(', ') || exercise.primary_muscle?.name || '—'}</Text>{secondary.length ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Secundários: {secondary.join(', ')}</Text> : null}</Card>
        <Card style={{ flex: 1.15, gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>Aparelho / equipamento</Text>{equipment.length ? equipment.map((e: any) => (<View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Equipment3D kitKey={e.illustration_key} size={42} label={e.name} /><Text style={{ flex: 1, fontFamily: FONT_NAMES.semibold, fontSize: 13.5, color: t.textPrimary }}>{e.name}</Text></View>)) : <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>Peso corporal</Text>}{equipment[0]?.cautions ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }} numberOfLines={3}>{equipment[0].cautions}</Text> : null}</Card>
      </View>
      <Button title="Ver músculos no corpo 2D / 3D" variant="secondary" icon="body-outline" onPress={() => router.push({ pathname: '/anatomia', params: { exercise: String(id) } })} full />
      {exercise.position_initial ? <Card style={{ gap: 5 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Posição inicial</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, lineHeight: 21, color: t.textSecondary }}>{exercise.position_initial}</Text></Card> : null}
      {steps.length ? <View style={{ gap: 8 }}><SectionTitle title="Passo a passo" />{steps.map((s, i) => <Card key={i} style={{ flexDirection: 'row', gap: 11, padding: 13 }}><View style={{ width: 26, height: 26, borderRadius: 9, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.onPrimaryContainer }}>{i + 1}</Text></View><Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 14, lineHeight: 21, color: t.textSecondary }}>{s}</Text></Card>)}</View> : null}
      {exercise.execution ? <Card style={{ gap: 5 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Execução correta</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, lineHeight: 21, color: t.textSecondary }}>{exercise.execution}</Text></Card> : null}
      {errors.length ? <Card style={{ gap: 7, borderColor: t.warning }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Erros comuns</Text>{errors.map((e, i) => <Text key={i} style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>• {e}</Text>)}</Card> : null}
      {exercise.breathing ? <Card style={{ gap: 5 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Respiração</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, lineHeight: 21, color: t.textSecondary }}>{exercise.breathing}</Text></Card> : null}
      {exercise.cautions ? <AlertBanner tone="warning">{exercise.cautions}</AlertBanner> : null}
      {tips.length ? <Card style={{ gap: 6 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Dicas</Text>{tips.map((tip, i) => <Text key={i} style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>• {tip}</Text>)}</Card> : null}
      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, lineHeight: 17 }}>Fonte: {exercise.source_name || 'Conteúdo próprio'}{exercise.source_license ? ` · ${exercise.source_license}` : ''}. Conteúdo educativo; em caso de dor ou dúvida, procure orientação profissional.</Text>
    </Screen>
  );
}
