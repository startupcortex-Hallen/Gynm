import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme, FONT_NAMES } from '@/providers';
import { Button, EmptyState, Skeleton } from '@/components/ui';
import { DIFFICULTY_LABELS, canUseFeature } from '@vetor/core';
import { supabase } from '@/lib/supabase';
import { useEntitlements } from '@/lib/use-entitlements';

interface ExerciseRow { id: string; name: string; original_name: string | null; illustration_key: string | null; difficulty: string; movement_pattern: string | null; primary_muscle_group_id: string | null; primary_muscle?: { id: string; name: string } | null; exercise_equipment?: Array<{ equipment?: { id: string; name: string; illustration_key: string | null } | null }>; }
interface Muscle { id: string; name: string; }
const PAGE_SIZE = 30;
const CACHE_LIMIT = 10;
const REQUEST_TIMEOUT_MS = 15_000;
const pageCache = new Map<string, { rows: ExerciseRow[]; total: number; hasMore: boolean }>();

function cachePage(key: string, value: { rows: ExerciseRow[]; total: number; hasMore: boolean }) {
  pageCache.delete(key);
  pageCache.set(key, value);
  while (pageCache.size > CACHE_LIMIT) { const oldest = pageCache.keys().next().value; if (oldest === undefined) break; pageCache.delete(oldest); }
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(promise).then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

function listIcon(item: ExerciseRow): keyof typeof Ionicons.glyphMap {
  const key = `${item.movement_pattern ?? ''} ${(item.illustration_key ?? '').replace(/^(pattern|equipment)-/, '')}`.toLowerCase();
  if (/push|empurr/.test(key)) return 'arrow-up-circle-outline';
  if (/pull|puxar|remo/.test(key)) return 'arrow-down-circle-outline';
  if (/squat|agach|lunge|afundo/.test(key)) return 'walk-outline';
  if (/hinge|dobradi/.test(key)) return 'git-commit-outline';
  if (/core|abdomen/.test(key)) return 'ellipse-outline';
  if (/cardio|bike|corrida|treadmill/.test(key)) return 'heart-outline';
  if (/plyometric|salto/.test(key)) return 'flash-outline';
  if (/carry|transporte/.test(key)) return 'briefcase-outline';
  if (/mobility|stretch|mobil/.test(key)) return 'body-outline';
  if (/rotation|rota/.test(key)) return 'sync-outline';
  return 'fitness-outline';
}

// Linha leve: ícone vetorial de fonte + texto. SVGs (ilustração e ícone 3D do aparelho)
// ficam reservados para a tela de detalhe, evitando crescimento de memória nativa
// e travamentos ao rolar a biblioteca no Android.
const ExerciseCard = React.memo(function ExerciseCard({ item, onOpen }: { item: ExerciseRow; onOpen: (id: string) => void }) {
  const { tokens: t } = useTheme();
  const kit = item.exercise_equipment?.find((e) => e.equipment)?.equipment ?? null;
  return (
    <Pressable onPress={() => onOpen(item.id)} accessibilityRole="button" accessibilityLabel={`Abrir exercício ${item.name}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 86, borderRadius: 20, backgroundColor: t.cardBackground, borderWidth: 1, borderColor: t.cardBorder, opacity: pressed ? 0.86 : 1 }]}>
      <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={listIcon(item)} size={26} color={t.onPrimaryContainer} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14.5, color: t.textPrimary, lineHeight: 19 }} numberOfLines={2}>{item.name}</Text>
        <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }} numberOfLines={1}>{item.primary_muscle?.name ?? 'Corpo inteiro'} · {DIFFICULTY_LABELS[item.difficulty as keyof typeof DIFFICULTY_LABELS] ?? item.difficulty}</Text>
        {item.movement_pattern || kit ? <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11, color: t.primary }} numberOfLines={1}>{item.movement_pattern}{kit ? `${item.movement_pattern ? ' · ' : ''}${kit.name}` : ''}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
    </Pressable>
  );
});

export default function ExercisesScreen() {
  const { tokens: t } = useTheme(); const router = useRouter();
  const { entitlements, loading: entitlementsLoading } = useEntitlements();
  const goBack = () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/treino'); };
  const [muscles, setMuscles] = useState<Muscle[]>([]);
  const [search, setSearch] = useState(''); const [debouncedSearch, setDebouncedSearch] = useState('');
  const [muscleId, setMuscleId] = useState('all'); const [difficulty, setDifficulty] = useState('all');
  const [rows, setRows] = useState<ExerciseRow[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(0);
  const [initialLoading, setInitialLoading] = useState(true); const [loadingMore, setLoadingMore] = useState(false); const [refreshing, setRefreshing] = useState(false); const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seqRef = useRef(0); const loadingRef = useRef(false); const stateRef = useRef({ page: 0, hasMore: true, rows: [] as ExerciseRow[], filterKey: '' });

  useEffect(() => { const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350); return () => clearTimeout(timer); }, [search]);
  useEffect(() => { (async () => { const res = await supabase.from('muscle_groups').select('id, name').neq('slug', 'corpo-inteiro').order('sort_order').limit(30); setMuscles((res.data ?? []) as Muscle[]); })(); }, []);

  const filterKey = `${debouncedSearch.toLowerCase()}|${muscleId}|${difficulty}`;
  stateRef.current.filterKey = filterKey;
  useEffect(() => { stateRef.current.filterKey = filterKey; }, [filterKey]);

  const buildQuery = useCallback((from: number, to: number, count: boolean) => {
    let query = supabase.from('exercises').select('id, name, original_name, illustration_key, difficulty, movement_pattern, primary_muscle_group_id, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(id, name), exercise_equipment(equipment:equipment!exercise_equipment_equipment_id_fkey(id, name, illustration_key))', count ? { count: 'exact' } : undefined).eq('status', 'active');
    if (debouncedSearch) query = query.ilike('name', `%${debouncedSearch.replace(/[%_]/g, '')}%`);
    if (muscleId !== 'all') query = query.eq('primary_muscle_group_id', muscleId);
    if (difficulty !== 'all') query = query.eq('difficulty', difficulty);
    return query.order('name', { ascending: true }).range(from, to);
  }, [debouncedSearch, muscleId, difficulty]);

  const loadPage = useCallback(async (nextPage: number, mode: 'replace' | 'append' | 'refresh') => {
    if (mode !== 'replace' && loadingRef.current) return;
    const seq = mode === 'replace' ? ++seqRef.current : seqRef.current;
    const key = stateRef.current.filterKey; const from = nextPage * PAGE_SIZE;
    loadingRef.current = true;
    if (mode === 'replace') setInitialLoading(true); else if (mode === 'refresh') setRefreshing(true); else setLoadingMore(true);
    if (mode !== 'append') setError(null);
    try {
      const res = await withTimeout(buildQuery(from, from + PAGE_SIZE - 1, nextPage === 0), REQUEST_TIMEOUT_MS);
      if (res.error) throw res.error;
      if (seq !== seqRef.current || key !== stateRef.current.filterKey) return;
      const incoming = (res.data ?? []) as unknown as ExerciseRow[];
      const merged = mode === 'append' ? [...stateRef.current.rows, ...incoming] : incoming;
      const more = incoming.length === PAGE_SIZE;
      stateRef.current = { page: nextPage, hasMore: more, rows: merged, filterKey: key };
      setRows(merged); setPage(nextPage); setHasMore(more);
      if (typeof res.count === 'number') setTotal(res.count);
      if (nextPage === 0) { setTotal((prev) => typeof res.count === 'number' ? res.count : prev); cachePage(key, { rows: incoming, total: typeof res.count === 'number' ? res.count : incoming.length, hasMore: more }); }
      setError(null);
    } catch {
      if (seq === seqRef.current) {
        if (mode === 'append') setError('Não foi possível carregar mais exercícios. Puxe para tentar novamente.');
        else {
          const cached = pageCache.get(key);
          if (cached) { stateRef.current = { page: 0, hasMore: cached.hasMore, rows: cached.rows, filterKey: key }; setRows(cached.rows); setTotal(cached.total); setHasMore(cached.hasMore); setPage(0); setError('Sem conexão: exibindo a última lista carregada neste dispositivo.'); }
          else setError('Não foi possível carregar a biblioteca agora. Verifique sua conexão.');
        }
      }
    } finally {
      loadingRef.current = false;
      if (seq === seqRef.current) { setInitialLoading(false); setLoadingMore(false); setRefreshing(false); }
    }
  }, [buildQuery]);

  useEffect(() => {
    const key = filterKey; const cached = pageCache.get(key);
    if (cached) { stateRef.current = { page: 0, hasMore: cached.hasMore, rows: cached.rows, filterKey: key }; setRows(cached.rows); setTotal(cached.total); setHasMore(cached.hasMore); setInitialLoading(false); }
    else { stateRef.current = { page: 0, hasMore: true, rows: [], filterKey: key }; setRows([]); setPage(0); setTotal(0); setHasMore(true); setInitialLoading(true); }
    void loadPage(0, 'replace');
  }, [filterKey, loadPage]);

  useFocusEffect(useCallback(() => {
    // Ao voltar de um detalhe, não recarrega se já há dados em cache na tela
    if (!stateRef.current.rows.length && !loadingRef.current) void loadPage(0, 'replace');
  }, [loadPage]));

  const loadMore = useCallback(() => {
    if (loadingRef.current || !stateRef.current.hasMore) return;
    void loadPage(stateRef.current.page + 1, 'append');
  }, [loadPage]);
  const onRefresh = useCallback(() => { void loadPage(0, 'refresh'); }, [loadPage]);
  const openExercise = useCallback((id: string) => router.push(`/exercicio/${id}`), [router]);
  const renderItem = useCallback(({ item }: { item: ExerciseRow }) => <ExerciseCard item={item} onOpen={openExercise} />, [openExercise]);
  const keyExtractor = useCallback((item: ExerciseRow) => item.id, []);

  const header = useMemo(() => (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.surfaceVariant, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={t.textPrimary} /></Pressable>
        <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary, letterSpacing: -0.6 }}>Exercícios</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Biblioteca completa com execução, músculos e aparelhos</Text></View>
        <Pressable onPress={() => router.push('/anatomia')} accessibilityRole="button" accessibilityLabel="Abrir mapa anatômico" style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="body-outline" size={21} color={t.onPrimaryContainer} /></Pressable>
      </View>
      <View style={{ justifyContent: 'center' }}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Buscar por nome do exercício…" placeholderTextColor={t.placeholder} autoCorrect={false} returnKeyType="search" accessibilityLabel="Buscar exercícios" style={{ minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderColor: t.inputBorder, backgroundColor: t.inputBackground, color: t.textPrimary, paddingLeft: 40, paddingRight: 14, fontFamily: FONT_NAMES.regular, fontSize: 15 }} />
        <Ionicons name="search-outline" size={18} color={t.textMuted} style={{ position: 'absolute', left: 13 }} />
        {search ? <Pressable onPress={() => setSearch('')} accessibilityLabel="Limpar busca" style={{ position: 'absolute', right: 12, padding: 4 }}><Ionicons name="close-circle" size={18} color={t.textMuted} /></Pressable> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {[{ id: 'all', name: 'Todos' }, ...muscles].map((m) => <Pressable key={m.id} onPress={() => setMuscleId(m.id)} style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 99, backgroundColor: muscleId === m.id ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: muscleId === m.id ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: muscleId === m.id ? t.onPrimary : t.textSecondary }}>{m.name}</Text></Pressable>)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {[['all', 'Todos os níveis'], ['beginner', 'Iniciante'], ['intermediate', 'Intermediário'], ['advanced', 'Avançado']].map(([k, label]) => <Pressable key={k} onPress={() => setDifficulty(k)} style={{ paddingHorizontal: 11, paddingVertical: 6, borderRadius: 99, backgroundColor: difficulty === k ? t.primaryContainer : 'transparent', borderWidth: 1, borderColor: difficulty === k ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12, color: difficulty === k ? t.onPrimaryContainer : t.textSecondary }}>{label}</Text></Pressable>)}
      </ScrollView>
      <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12.5, color: t.textMuted }}>{initialLoading ? 'Carregando catálogo…' : error ? error : `${total} exercício${total === 1 ? '' : 's'} encontrado${total === 1 ? '' : 's'}${rows.length < total ? ` · ${rows.length} carregados` : ''}`}</Text>
    </View>
  ), [t, router, search, muscles, muscleId, difficulty, initialLoading, error, total, rows.length]);

  const locked = !entitlementsLoading && Boolean(entitlements) && !canUseFeature(entitlements, 'exercise_library');
  if (locked) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.background }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.surfaceVariant, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={t.textPrimary} /></Pressable>
          <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary, letterSpacing: -0.6 }}>Exercícios</Text>
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState icon="lock-closed-outline" title="Biblioteca de exercícios" description="A biblioteca completa com execução, músculos e aparelhos está disponível em um plano que inclui este recurso." action={<Button title="Ver planos" icon="card-outline" onPress={() => router.push('/assinatura')} />} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.background }}>
      {header}
      {initialLoading && !rows.length ? (
        <View style={{ padding: 16, gap: 10 }}>{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} height={86} radius={20} />)}</View>
      ) : !rows.length ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>{error ? <EmptyState icon="cloud-offline-outline" title="Não foi possível carregar" description={error} action={<Pressable onPress={onRefresh} style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, backgroundColor: t.primary }}><Text style={{ color: t.onPrimary, fontFamily: FONT_NAMES.bold }}>Tentar novamente</Text></Pressable>} /> : <EmptyState icon="search-outline" title="Nenhum exercício encontrado" description="Tente outro termo, músculo ou nível." />}</View>
      ) : (
        <FlatList
          key={filterKey}
          data={rows} renderItem={renderItem} keyExtractor={keyExtractor}
          style={{ flex: 1, marginTop: 10 }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 130, gap: 10 }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={6} maxToRenderPerBatch={6} updateCellsBatchingPeriod={80} windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
          onEndReached={loadMore} onEndReachedThreshold={0.4}
          refreshing={refreshing} onRefresh={onRefresh}
          ListFooterComponent={loadingMore ? <View style={{ paddingVertical: 16, alignItems: 'center' }}><ActivityIndicator color={t.primary} /></View> : error ? <Text style={{ textAlign: 'center', padding: 12, color: t.textSecondary, fontFamily: FONT_NAMES.regular, fontSize: 12.5 }}>{error}</Text> : !hasMore && rows.length > 0 ? <Text style={{ textAlign: 'center', padding: 14, color: t.textMuted, fontFamily: FONT_NAMES.regular, fontSize: 12 }}>Todos os exercícios foram carregados.</Text> : undefined}
        />
      )}
    </SafeAreaView>
  );
}
