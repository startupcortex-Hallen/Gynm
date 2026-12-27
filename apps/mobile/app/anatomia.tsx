import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_NAMES } from '@/providers';
import { Badge, Button, Card, EmptyState, Illustration, Screen, SectionTitle } from '@/components/ui';
import { AnatomyMap, type AnatomyView, type BodySide } from '@/components/anatomy-map';
import { supabase } from '@/lib/supabase';

interface Muscle { id: string; slug: string; name: string; region: string; view_side: string; anatomy_keys: string[]; }
interface ExRow { id: string; name: string; illustration_key: string | null; role: string; }
const SIDE_VIEW_SLUGS = ['trapezio', 'ombros', 'peitoral', 'costas', 'biceps', 'triceps', 'antebracos', 'abdomen', 'gluteos', 'abdutores', 'quadriceps', 'posterior-coxa', 'panturrilhas'];
const VIEW_OPTIONS: Array<{ id: AnatomyView; label: string }> = [{ id: 'front', label: 'Frente' }, { id: 'back', label: 'Costas' }, { id: 'side', label: 'Lateral' }];
const SIDE_OPTIONS: Array<{ id: BodySide; label: string }> = [{ id: 'both', label: 'Ambos' }, { id: 'left', label: 'Esquerdo' }, { id: 'right', label: 'Direito' }];

export default function AnatomyScreen() {
  const params = useLocalSearchParams<{ exercise?: string }>(); const router = useRouter(); const { tokens: t, radius } = useTheme();
  const [muscles, setMuscles] = useState<Muscle[]>([]); const [selected, setSelected] = useState<Muscle | null>(null); const [view, setView] = useState<AnatomyView>('front'); const [bodySide, setBodySide] = useState<BodySide>('both'); const [exercises, setExercises] = useState<ExRow[]>([]); const [loading, setLoading] = useState(true); const [exLoading, setExLoading] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('muscle_groups').select('id, slug, name, region, view_side, anatomy_keys').order('sort_order');
      const list = (data ?? []) as Muscle[]; setMuscles(list); setLoading(false);
      if (params.exercise) {
        const { data: rows } = await supabase.from('exercise_muscles').select('muscle_group_id, role').eq('exercise_id', params.exercise);
        const primary = (rows ?? []).find((r) => r.role === 'primary')?.muscle_group_id as string | undefined; const m = list.find((x) => x.id === primary); if (m) { setSelected(m); setView(m.view_side === 'back' ? 'back' : 'front'); }
      }
    })();
  }, [params.exercise]);

  const loadExercises = useCallback(async (m: Muscle) => {
    setExLoading(true);
    const { data } = await supabase.from('exercise_muscles').select('role, exercise:exercises!exercise_muscles_exercise_id_fkey(id, name, illustration_key, status)').eq('muscle_group_id', m.id).limit(80);
    const rows = ((data ?? []) as unknown as Array<{ role: string; exercise: { id: string; name: string; illustration_key: string | null; status: string } | null }>).filter((r) => r.exercise?.status === 'active').map((r) => ({ id: r.exercise!.id, name: r.exercise!.name, illustration_key: r.exercise!.illustration_key, role: r.role }));
    setExercises(rows.sort((a, b) => (a.role === 'primary' ? -1 : 1) - (b.role === 'primary' ? -1 : 1) || a.name.localeCompare(b.name, 'pt-BR')));
    setExLoading(false);
  }, []);
  useEffect(() => { if (selected) void loadExercises(selected); else setExercises([]); }, [selected, loadExercises]);

  const visible = useMemo(() => muscles.filter((m) => m.slug !== 'corpo-inteiro' && (view === 'side' ? SIDE_VIEW_SLUGS.includes(m.slug) : (m.view_side === view || m.view_side === 'both'))), [muscles, view]);

  const pickFromMap = useCallback((slug: string, tappedSide?: 'left' | 'right') => {
    const m = muscles.find((x) => x.slug === slug);
    if (m) { setSelected(m); if (tappedSide) setBodySide(tappedSide); }
  }, [muscles]);

  const open3D = () => {
    const query: Record<string, string> = {};
    if (selected) { query.slug = selected.slug; query.keys = (selected.anatomy_keys ?? []).join(','); query.name = selected.name; if (bodySide !== 'both') query.side = bodySide; }
    router.push({ pathname: '/anatomia3d', params: query });
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => router.back()} accessibilityLabel="Voltar" style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}><Ionicons name="arrow-back" size={20} color={t.textPrimary} /></Pressable>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary, letterSpacing: -0.5 }}>Mapa anatômico</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Toque em um músculo para destacar e ver os exercícios</Text></View>
      </View>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flexDirection: 'row', backgroundColor: t.surfaceVariant, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: t.border }}>{VIEW_OPTIONS.map((v) => <Pressable key={v.id} onPress={() => setView(v.id)} accessibilityRole="tab" accessibilityState={{ selected: view === v.id }} style={{ paddingHorizontal: 14, paddingVertical: 8, minHeight: 38, borderRadius: 10, backgroundColor: view === v.id ? t.primary : 'transparent', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: view === v.id ? t.onPrimary : t.textSecondary }}>{v.label}</Text></Pressable>)}</View>
          <Button title="Ver em 3D" variant="secondary" small icon="cube-outline" onPress={open3D} />
        </View>
        {view !== 'side' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12, color: t.textMuted }}>Lado</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>{SIDE_OPTIONS.map((s) => <Pressable key={s.id} onPress={() => setBodySide(s.id)} accessibilityRole="button" accessibilityState={{ selected: bodySide === s.id }} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99, backgroundColor: bodySide === s.id ? t.primaryContainer : t.surfaceVariant, borderWidth: 1, borderColor: bodySide === s.id ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11.5, color: bodySide === s.id ? t.onPrimaryContainer : t.textSecondary }}>{s.label}</Text></Pressable>)}</View>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ width: 158, height: 320, borderRadius: radius.lg, backgroundColor: t.surfaceVariant, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
            <AnatomyMap view={view} selectedSlug={selected?.slug ?? null} side={bodySide} onSelect={pickFromMap} height={320} />
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
            {loading ? <ActivityIndicator color={t.primary} /> : visible.map((m) => { const active = selected?.id === m.id; return <Pressable key={m.id} onPress={() => { setSelected(m); setBodySide('both'); }} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ paddingHorizontal: 12, paddingVertical: 9, minHeight: 38, borderRadius: 12, backgroundColor: active ? t.primaryContainer : t.surface, borderWidth: 1, borderColor: active ? t.primary : t.border, justifyContent: 'center' }}><Text numberOfLines={1} style={{ fontFamily: active ? FONT_NAMES.bold : FONT_NAMES.semibold, fontSize: 12.5, color: active ? t.onPrimaryContainer : t.textSecondary }}>{m.name}</Text></Pressable>; })}
          </ScrollView>
        </View>
        {selected ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}><Badge label={selected.name} tone="primary" />{view !== 'side' && bodySide !== 'both' ? <Badge label={bodySide === 'left' ? 'Lado esquerdo' : 'Lado direito'} tone="info" /> : null}<Badge label={selected.region} tone="neutral" /></View> : null}
        <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Mapa esquemático por grupo muscular com seleção independente de lado (na vista frontal, o lado esquerdo da tela corresponde ao seu lado direito). No 3D, o Open Anatomy 3D (CC BY 4.0) destaca o grupo selecionado usando as regiões anatômicas equivalentes do modelo.</Text>
      </Card>
      {selected ? (
        <View style={{ gap: 10 }}>
          <SectionTitle title={`Exercícios para ${selected.name}`} />
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}><Badge label={selected.region} tone="info" /><Badge label={selected.view_side === 'both' ? 'Frente e costas' : selected.view_side === 'front' ? 'Vista frontal' : 'Vista posterior'} tone="neutral" /><Badge label={`${exercises.length} exercício${exercises.length === 1 ? '' : 's'}`} tone="primary" /></View>
          {exLoading ? <ActivityIndicator color={t.primary} /> : exercises.length === 0 ? <Card><EmptyState icon="barbell-outline" title="Nenhum exercício relacionado" description="Cadastre exercícios com este grupo muscular no painel administrativo." /></Card> : exercises.map((ex) => (
            <Card key={ex.id} onPress={() => router.push(`/exercicio/${ex.id}`)} accessibilityLabel={`Abrir ${ex.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11 }}>
              <Illustration illustrationKey={ex.illustration_key} size={50} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{ex.name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{ex.role === 'primary' ? 'Músculo principal' : 'Músculo secundário'}</Text></View><Ionicons name="chevron-forward" size={18} color={t.textMuted} />
            </Card>
          ))}
        </View>
      ) : <Card><EmptyState icon="body-outline" title="Escolha um músculo" description="Toque em uma região do corpo ou na lista ao lado para destacar apenas o músculo selecionado e listar os exercícios que o trabalham." /></Card>}
    </Screen>
  );
}
