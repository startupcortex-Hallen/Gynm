import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, Field, Illustration, Input } from '@/components/ui';
import { formatClock, formatDuration, formatKg } from '@vetor/core';
import { completeLocalSet, computeActiveSeconds, finishLocalSession, flushQueue, getHistory, getLocalSession, getQueuedMutations, pauseOrResume, skipExercise, advanceExerciseIfDone, type HistoryEntry, type LocalSession } from '@/lib/training';
import { supabase } from '@/lib/supabase';

interface Substitute { id: string; name: string; illustration_key: string | null; primary_muscle_group_id: string | null; primary_muscle?: { name: string } | null; }

export default function LiveSessionScreen() {
  const params = useLocalSearchParams<{ id: string }>(); const sessionId = params.id ?? '';
  const { user } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const [session, setSession] = useState<LocalSession | null>(null); const [loading, setLoading] = useState(true); const [now, setNow] = useState(Date.now()); const [restEndsAt, setRestEndsAt] = useState<number | null>(null); const [pending, setPending] = useState(0); const [syncing, setSyncing] = useState(false); const [currentIdx, setCurrentIdx] = useState(0);
  const [reps, setReps] = useState(''); const [load, setLoad] = useState(''); const [rpe, setRpe] = useState(''); const [busy, setBusy] = useState(false); const [history, setHistory] = useState<Record<string, HistoryEntry[]>>({});
  const [showFinish, setShowFinish] = useState(false); const [finishNotes, setFinishNotes] = useState(''); const [finishRpe, setFinishRpe] = useState<number | null>(8); const [subOpen, setSubOpen] = useState(false); const [substitutes, setSubstitutes] = useState<Substitute[]>([]); const [subBusy, setSubBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [syncError, setSyncError] = useState<string | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const syncNow = useCallback(async () => { setSyncing(true); setSyncError(null); const result = await flushQueue(); setPending(result.pending); setSyncing(false); if (result.error && result.pending > 0) setSyncError('Sem conexão. Seus registros estão salvos neste dispositivo e serão sincronizados automaticamente.'); }, []);

  useEffect(() => {
    (async () => {
      const s = await getLocalSession(sessionId); setSession(s); setLoading(false);
      if (s) { const idx = s.exercises.findIndex((e) => e.status === 'active'); const fallback = s.exercises.findIndex((e) => e.status === 'pending'); setCurrentIdx(idx >= 0 ? idx : Math.max(0, fallback)); if (user) setHistory(await getHistory(user.id)); }
      setPending((await getQueuedMutations()).length); void syncNow();
    })();
    tickRef.current = setInterval(() => setNow(Date.now()), 1000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') { setNow(Date.now()); void syncNow(); } });
    const unsub = NetInfo.addEventListener((state) => { if (state.isConnected) void syncNow(); });
    return () => { if (tickRef.current) clearInterval(tickRef.current); sub.remove(); unsub(); };
  }, [sessionId, user, syncNow]);

  useEffect(() => {
    if (restEndsAt && restEndsAt - now <= 0) { setRestEndsAt(null); Vibration.vibrate([0, 180, 100, 180]); }
  }, [now, restEndsAt]);

  useEffect(() => {
    if (!session) return; const cur = session.exercises[currentIdx]; if (!cur) return;
    const nextSet = cur.sets.find((s) => !s.completed); const lastDone = [...cur.sets].reverse().find((s) => s.completed);
    setReps(String(nextSet?.plannedReps ?? cur.sets[0]?.plannedReps ?? 10)); setLoad(lastDone?.loadKg != null ? String(lastDone.loadKg) : (cur.sets[0]?.loadKg != null ? String(cur.sets[0].loadKg) : '')); setRpe(cur.planned.rpe_target != null ? String(cur.planned.rpe_target) : '8');
  }, [currentIdx, session?.exercises[currentIdx]?.id, session?.exercises[currentIdx]?.sets.filter((s) => s.completed).length]);

  const elapsed = session ? computeActiveSeconds(session) : 0; const restRemaining = restEndsAt ? Math.max(0, Math.ceil((restEndsAt - now) / 1000)) : 0;
  const ex = session?.exercises[currentIdx]; const nextSetIdx = ex ? ex.sets.findIndex((s) => !s.completed) : -1; const nextSet = nextSetIdx >= 0 ? ex?.sets[nextSetIdx] ?? null : null;
  const planned = ex?.planned as { sets?: number; reps_min?: number; reps_max?: number; rest_sec?: number; load_mode?: string; notes?: string | null; block_label?: string | null; block_type?: string; rpe_target?: number | null; duration_sec?: number | null } | undefined;
  const completedSets = session ? session.exercises.reduce((sum, e) => sum + e.sets.filter((s) => s.completed).length, 0) : 0; const totalSets = session ? session.exercises.reduce((sum, e) => sum + e.sets.length, 0) : 0; const doneExercises = session ? session.exercises.filter((e) => e.status === 'completed' || e.status === 'skipped').length : 0;
  const previous = ex ? history[ex.exerciseId]?.[0] : undefined;
  const allDone = session ? session.exercises.every((e) => e.status === 'completed' || e.status === 'skipped' || e.sets.every((s) => s.completed)) : false;

  const completeSet = async () => {
    if (!session || !ex || !nextSet || busy) return; const repsNum = ex.planned.load_mode === 'time' ? null : Number(reps.replace(',', '.')); const loadNum = load.trim() ? Number(load.replace(',', '.')) : (ex.planned.load_mode === 'bodyweight' ? 0 : null); const rpeNum = rpe.trim() ? Number(rpe.replace(',', '.')) : null;
    if (ex.planned.load_mode !== 'time' && ex.planned.load_mode !== 'distance' && (!repsNum || repsNum < 1)) { setError('Informe as repetições realizadas.'); return; }
    if (rpeNum != null && (rpeNum < 1 || rpeNum > 10 || Number.isNaN(rpeNum))) { setError('O RPE deve estar entre 1 e 10.'); return; }
    if (loadNum != null && (Number.isNaN(loadNum) || loadNum < 0)) { setError('Informe uma carga válida.'); return; }
    setError(null); setBusy(true);
    try {
      const values = { reps: repsNum, loadKg: loadNum, durationSec: ex.planned.load_mode === 'time' && reps.trim() ? Number(reps) : null, rpe: rpeNum };
      let updated = await completeLocalSet(session, currentIdx, nextSetIdx, values);
      const exAfter = updated.exercises[currentIdx]; const restSec = Number(exAfter.planned.rest_sec ?? 90);
      if (restSec > 0) setRestEndsAt(Date.now() + restSec * 1000);
      if (exAfter.sets.every((s) => s.completed)) {
        updated = await advanceExerciseIfDone(updated, currentIdx);
        const nextIdx = updated.exercises.findIndex((e, i) => i > currentIdx && e.status === 'active'); if (nextIdx >= 0) setCurrentIdx(nextIdx); else { const anyPending = updated.exercises.findIndex((e) => e.status === 'pending'); if (anyPending >= 0) setCurrentIdx(anyPending); }
      }
      setSession({ ...updated }); setPending((await getQueuedMutations()).length);
    } catch { setError('Não foi possível registrar a série. Tente novamente.'); } finally { setBusy(false); }
  };

  const togglePause = async () => { if (!session) return; const next = await pauseOrResume(session); setSession(next); setRestEndsAt(null); };
  const doFinish = async () => {
    if (!session) return; setBusy(true);
    try { const done = await finishLocalSession(session, finishNotes.trim() || null, finishRpe); setSession(done); setShowFinish(false); setPending((await getQueuedMutations()).length); void syncNow(); }
    catch { setError('Não foi possível finalizar agora. Seus dados continuam salvos.'); } finally { setBusy(false); }
  };
  const skip = () => { if (!session || !ex) return; Alert.alert('Pular exercício', 'Como você quer seguir?', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Pular exercício', style: 'destructive', onPress: async () => { const next = await skipExercise(session, currentIdx); setSession({ ...next }); const ni = next.exercises.findIndex((e, i) => i > currentIdx && e.status === 'active'); if (ni >= 0) setCurrentIdx(ni); else { const p = next.exercises.findIndex((e) => e.status === 'pending'); if (p >= 0) setCurrentIdx(p); } } }, { text: 'Substituir exercício', onPress: () => void openSubstitutes() }]); };
  const openSubstitutes = async () => {
    if (!session || !ex) return; setSubOpen(true); setSubBusy(true); setSubstitutes([]);
    try { const { data, error: e } = await supabase.from('exercises').select('id, name, illustration_key, primary_muscle_group_id, primary_muscle:muscle_groups!exercises_primary_muscle_group_id_fkey(name)').eq('status', 'active').eq('primary_muscle_group_id', ex.primaryMuscleGroupId ?? '').neq('id', ex.exerciseId).order('name').limit(40); if (e) throw e; setSubstitutes((data ?? []) as unknown as Substitute[]); } catch { setError('Não foi possível carregar substituições agora.'); } finally { setSubBusy(false); }
  };
  const chooseSubstitute = async (sub: Substitute) => {
    if (!session || !ex) return; if (!ex.planned.substitution_allowed) { setError('Este exercício não permite substituição no planejamento.'); setSubOpen(false); return; }
    const next = await skipExercise(session, currentIdx, { exerciseId: sub.id, name: sub.name, illustrationKey: sub.illustration_key, primaryMuscle: sub.primary_muscle?.name ?? null, primaryMuscleGroupId: sub.primary_muscle_group_id }, 'Substituição escolhida pelo aluno durante o treino');
    setSession({ ...next }); setSubOpen(false);
  };

  if (loading) return <SafeAreaView style={{ flex: 1, backgroundColor: t.background, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={t.primary} /><Text style={{ color: t.textSecondary, marginTop: 10, fontFamily: FONT_NAMES.medium }}>Abrindo sessão…</Text></SafeAreaView>;
  if (!session) return <SafeAreaView style={{ flex: 1, backgroundColor: t.background, padding: 20, justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 20, color: t.textPrimary, textAlign: 'center' }}>Sessão não encontrada</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, color: t.textSecondary, textAlign: 'center', marginTop: 8 }}>Ela pode ter sido finalizada em outro dispositivo ou removida deste aparelho.</Text><Button title="Voltar ao Meu Treino" onPress={() => router.replace('/(tabs)/treino')} style={{ marginTop: 18 }} /></SafeAreaView>;

  if (session.status === 'completed') {
    const completed = session.exercises.reduce((sum, e) => sum + e.sets.filter((s) => s.completed).length, 0); const volume = session.exercises.reduce((sum, e) => sum + e.sets.reduce((v, s) => v + (s.completed ? (s.loadKg ?? 0) * (s.reps ?? 0) : 0), 0), 0);
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, alignItems: 'center', paddingTop: 48 }}>
          <View style={{ width: 88, height: 88, borderRadius: 30, backgroundColor: t.successContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark-done" size={42} color={t.onSuccessContainer} /></View>
          <View style={{ alignItems: 'center', gap: 6 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 28, color: t.textPrimary, textAlign: 'center', letterSpacing: -0.6 }}>Treino concluído!</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 15, color: t.textSecondary, textAlign: 'center' }}>{session.dayTitle} · {formatDuration(session.activeSeconds)} de dedicação.</Text></View>
          <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
            <Card style={{ flex: 1, alignItems: 'center', gap: 3 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary }}>{completed}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase' }}>Séries concluídas</Text></Card>
            <Card style={{ flex: 1, alignItems: 'center', gap: 3 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary }}>{formatKg(Math.round(volume)).replace(' kg', '')}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase' }}>kg de volume</Text></Card>
          </View>
          <Card style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: pending > 0 ? t.warningContainer : t.successContainer, borderColor: pending > 0 ? t.warning : t.success }}>
            <Ionicons name={pending > 0 ? 'cloud-upload-outline' : 'cloud-done-outline'} size={22} color={pending > 0 ? t.onWarningContainer : t.onSuccessContainer} />
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: pending > 0 ? t.onWarningContainer : t.onSuccessContainer }}>{pending > 0 ? `${pending} registro(s) aguardando sincronização` : 'Sincronizado com o servidor'}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: pending > 0 ? t.onWarningContainer : t.onSuccessContainer }}>{pending > 0 ? 'Pode fechar o app: nada será perdido. Vamos enviar quando a conexão permitir.' : 'Séries, recordes e conquistas foram processados.'}</Text></View>
            {pending > 0 ? <Button title="Tentar" variant="secondary" small onPress={() => void syncNow()} loading={syncing} /> : null}
          </Card>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, textAlign: 'center', lineHeight: 19 }}>Seus dados já estão salvos neste dispositivo. Se a sincronização ainda estiver pendente, ela ocorrerá automaticamente ao reconectar.</Text>
          <Button title="Voltar ao Meu Treino" icon="barbell-outline" onPress={() => router.replace('/(tabs)/treino')} full />
          <Button title="Ir para Evolução" variant="secondary" icon="stats-chart-outline" onPress={() => router.replace('/(tabs)/evolucao')} full />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: space.lg, paddingTop: 8, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={() => router.replace('/(tabs)/treino')} accessibilityLabel="Minimizar treino" hitSlop={8} style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}><Ionicons name="chevron-down" size={21} color={t.textPrimary} /></Pressable>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }} numberOfLines={1}>{session.dayTitle}</Text><Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12, color: t.textSecondary }}>{session.status === 'paused' ? 'Treino pausado' : 'Treino em andamento'} · {doneExercises}/{session.exercises.length} exercícios</Text></View>
            <View style={{ alignItems: 'flex-end' }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 18, color: t.textPrimary, fontVariant: ['tabular-nums'] }}>{formatClock(elapsed)}</Text><Pressable onPress={() => void syncNow()} accessibilityLabel="Sincronizar" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>{syncing ? <ActivityIndicator size="small" color={t.textMuted} /> : <Ionicons name={pending > 0 ? 'cloud-offline-outline' : 'cloud-done-outline'} size={13} color={pending > 0 ? t.warning : t.success} />}<Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: pending > 0 ? t.warning : t.success }}>{pending > 0 ? `${pending} pendente${pending === 1 ? '' : 's'}` : 'Sincronizado'}</Text></Pressable></View>
          </View>
          <View style={{ height: 6, borderRadius: 99, backgroundColor: t.surfaceVariant, overflow: 'hidden' }}><View style={{ height: '100%', width: `${totalSets ? (completedSets / totalSets) * 100 : 0}%`, backgroundColor: t.primary, borderRadius: 99 }} /></View>
        </View>

        {restEndsAt ? (
          <View style={{ marginHorizontal: space.lg, marginTop: 10, backgroundColor: t.infoContainer, borderColor: t.info, borderWidth: 1, borderRadius: radius.lg, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="timer-outline" size={22} color={t.onInfoContainer} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.onInfoContainer }}>Descanso entre séries</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.onInfoContainer }}>Respire e prepare a próxima série.</Text></View><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.onInfoContainer, fontVariant: ['tabular-nums'] }}>{formatClock(restRemaining)}</Text>
          </View>
        ) : null}
        {syncError ? <View style={{ paddingHorizontal: space.lg, marginTop: 8 }}><AlertBanner tone="warning">{syncError}</AlertBanner></View> : null}
        {error ? <View style={{ paddingHorizontal: space.lg, marginTop: 8 }}><AlertBanner tone="error">{error}</AlertBanner></View> : null}

        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          {!ex || allDone ? (
            <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 26 }}><View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: t.successContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="flag-outline" size={28} color={t.onSuccessContainer} /></View><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 19, color: t.textPrimary, textAlign: 'center' }}>Todos os exercícios foram registrados</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary, textAlign: 'center' }}>Finalize a sessão para salvar seu treino no histórico e calcular recordes.</Text></Card>
          ) : (
            <>
              <Card style={{ gap: 14 }}>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Illustration illustrationKey={ex.illustrationKey} size={68} />
                  <View style={{ flex: 1, gap: 3 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.primary, textTransform: 'uppercase', letterSpacing: 0.5 }}>Exercício {currentIdx + 1} de {session.exercises.length}{planned?.block_label ? ` · ${planned.block_label}` : ''}</Text><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 21, lineHeight: 25, color: t.textPrimary, letterSpacing: -0.4 }}>{ex.name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{[ex.primaryMuscle, ex.equipmentName].filter(Boolean).join(' · ') || 'Exercício planejado'}</Text></View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
                  <Badge label={`${planned?.sets ?? ex.sets.length} séries`} tone="primary" /><Badge label={planned?.load_mode === 'time' ? `${planned?.reps_min}–${planned?.reps_max} s` : `${planned?.reps_min}–${planned?.reps_max} reps`} tone="neutral" /><Badge label={`Descanso ${planned?.rest_sec ?? 90}s`} tone="neutral" />{planned?.rpe_target != null ? <Badge label={`RPE alvo ${planned.rpe_target}`} tone="info" /> : null}
                </View>
                {planned?.notes ? <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 10, flexDirection: 'row', gap: 8 }}><Ionicons name="information-circle-outline" size={17} color={t.primary} /><Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>{planned.notes}</Text></View> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 10 }}><Ionicons name="time-outline" size={16} color={t.textMuted} /><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, flex: 1 }}>{previous ? `Última vez: ${formatKg(previous.loadKg)} × ${previous.reps} reps · 1RM est. ${formatKg(previous.estimated1RM)}` : 'Primeira vez registrando este exercício neste dispositivo.'}</Text></View>
              </Card>

              <Card style={{ gap: 12, borderColor: nextSet ? t.primary : t.cardBorder }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>{nextSet ? `Série ${nextSet.setNumber} de ${ex.sets.length}` : 'Exercício concluído'}</Text>{session.status === 'paused' ? <Badge label="Pausado" tone="warning" /> : null}</View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {ex.sets.map((s) => <Pressable key={s.id} onPress={() => { if (s.completed) { Alert.alert(`Série ${s.setNumber} concluída`, `${s.reps ?? '—'} reps · ${s.loadKg != null ? formatKg(s.loadKg) : 'sem carga'}${s.rpe ? ` · RPE ${s.rpe}` : ''}`); } }} accessibilityRole="button" style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: s.completed ? t.primary : s.id === nextSet?.id ? t.primaryContainer : t.surfaceVariant, borderWidth: 1, borderColor: s.completed ? t.primary : s.id === nextSet?.id ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: s.completed ? t.onPrimary : s.id === nextSet?.id ? t.onPrimaryContainer : t.textMuted }}>{s.completed ? <Ionicons name="checkmark" size={17} color={t.onPrimary} /> : s.setNumber}</Text></Pressable>)}
                </View>
                {nextSet ? (
                  <>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={{ flex: 1.2 }}><Field label={planned?.load_mode === 'time' ? 'Tempo (s)' : 'Repetições'}><Input value={reps} onChangeText={setReps} keyboardType="number-pad" placeholder={planned?.load_mode === 'time' ? '30' : '10'} accessibilityLabel="Repetições realizadas" style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 22, textAlign: 'center', minHeight: 58 }} /></Field></View>
                      <View style={{ flex: 1.2 }}><Field label="Carga (kg)"><Input value={load} onChangeText={setLoad} keyboardType="decimal-pad" placeholder="0" editable={planned?.load_mode !== 'bodyweight'} accessibilityLabel="Carga em quilogramas" style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 22, textAlign: 'center', minHeight: 58 }} /></Field></View>
                      <View style={{ flex: 0.8 }}><Field label="RPE"><Input value={rpe} onChangeText={setRpe} keyboardType="decimal-pad" placeholder="8" accessibilityLabel="Esforço percebido" style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 22, textAlign: 'center', minHeight: 58 }} /></Field></View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>{[6, 7, 8, 9, 10].map((v) => <Pressable key={v} onPress={() => setRpe(String(v))} accessibilityRole="button" accessibilityState={{ selected: rpe === String(v) }} style={{ paddingHorizontal: 11, paddingVertical: 6, minHeight: 32, borderRadius: 99, backgroundColor: rpe === String(v) ? t.primaryContainer : t.surfaceVariant, borderWidth: 1, borderColor: rpe === String(v) ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: rpe === String(v) ? t.onPrimaryContainer : t.textSecondary }}>RPE {v}</Text></Pressable>)}</View>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>{rpe.trim() && Number(rpe) >= 1 && Number(rpe) <= 10 ? `RIR estimado: ${Math.max(0, Math.round(10 - Number(rpe)))} repetição(ões) em reserva.` : 'RPE 1–10: perceba o esforço da série. Isso ajuda nas sugestões de progressão.'}</Text>
                    <Button title={session.status === 'paused' ? 'Retome para concluir a série' : `Concluir série ${nextSet.setNumber}`} icon="checkmark-circle-outline" onPress={() => void completeSet()} loading={busy} disabled={session.status === 'paused'} full />
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center' }}>Sugestão de progressão: registre esforço dentro do alvo e avance repetições antes de aumentar a carga.</Text>
                  </>
                ) : (
                  <Button title="Avançar para o próximo exercício" icon="arrow-forward" onPress={async () => { if (!session) return; const updated = await advanceExerciseIfDone(session, currentIdx); setSession({ ...updated }); const ni = updated.exercises.findIndex((e) => e.status === 'active' || e.status === 'pending'); if (ni >= 0) setCurrentIdx(ni); }} full />
                )}
              </Card>
            </>
          )}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title={session.status === 'paused' ? 'Retomar' : 'Pausar'} variant="secondary" icon={session.status === 'paused' ? 'play-outline' : 'pause-outline'} onPress={() => void togglePause()} style={{ flex: 1 }} />
            {ex && !allDone ? <Button title="Pular / substituir" variant="secondary" icon="swap-horizontal-outline" onPress={skip} style={{ flex: 1 }} /> : null}
          </View>
          <Button title="Finalizar treino" variant="primary" icon="flag-outline" onPress={() => setShowFinish(true)} full />
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={showFinish} transparent animationType="slide" onRequestClose={() => setShowFinish(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: t.surfaceElevated, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: space.xl, gap: 14, borderTopWidth: 1, borderColor: t.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 22, color: t.textPrimary }}>Finalizar sessão</Text><Pressable onPress={() => setShowFinish(false)} hitSlop={8} accessibilityLabel="Fechar"><Ionicons name="close" size={24} color={t.textMuted} /></Pressable></View>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, color: t.textSecondary, lineHeight: 20 }}>{completedSets} de {totalSets} séries registradas. Exercícios não concluídos serão marcados como pulados, sem apagar o que já foi feito.</Text>
            <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Esforço percebido da sessão (RPE)</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{[5, 6, 7, 8, 9, 10].map((v) => <Pressable key={v} onPress={() => setFinishRpe(v)} accessibilityRole="button" accessibilityState={{ selected: finishRpe === v }} style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: finishRpe === v ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: finishRpe === v ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: finishRpe === v ? t.onPrimary : t.textSecondary }}>{v}</Text></Pressable>)}</View></View>
            <Field label="Observações da sessão (opcional)"><TextInput value={finishNotes} onChangeText={setFinishNotes} placeholder="Como foi o treino? Alguma sensação ou ajuste?" placeholderTextColor={t.placeholder} multiline style={{ minHeight: 76, textAlignVertical: 'top', borderRadius: radius.sm, borderWidth: 1.5, borderColor: t.inputBorder, backgroundColor: t.inputBackground, color: t.textPrimary, padding: 12, fontFamily: FONT_NAMES.regular, fontSize: 14.5 }} /></Field>
            <Button title="Concluir e salvar treino" icon="checkmark-done-outline" onPress={() => void doFinish()} loading={busy} full />
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center' }}>O treino será salvo primeiro neste dispositivo e sincronizado com o servidor.</Text>
          </View>
        </View>
      </Modal>

      <Modal visible={subOpen} transparent animationType="slide" onRequestClose={() => setSubOpen(false)}>
        <View style={{ flex: 1, backgroundColor: t.overlay, justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: t.surfaceElevated, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: space.lg, gap: 12, maxHeight: '82%', borderTopWidth: 1, borderColor: t.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 21, color: t.textPrimary }}>Substituir exercício</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, marginTop: 2 }}>Alternativas para {ex?.primaryMuscle ?? 'o mesmo grupo muscular'}.</Text></View><Pressable onPress={() => setSubOpen(false)} hitSlop={8} accessibilityLabel="Fechar"><Ionicons name="close" size={24} color={t.textMuted} /></Pressable></View>
            {!ex?.planned.substitution_allowed ? <AlertBanner tone="warning">O planejamento não permite substituir este exercício. Fale com seu treinador.</AlertBanner> : null}
            {subBusy ? <ActivityIndicator color={t.primary} style={{ padding: 24 }} /> : substitutes.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary, paddingVertical: 16 }}>Nenhuma alternativa disponível para este grupo agora. Você pode pular o exercício mantendo o registro.</Text> : <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>{substitutes.map((sub) => <Pressable key={sub.id} disabled={!ex?.planned.substitution_allowed} onPress={() => void chooseSubstitute(sub)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11, borderRadius: radius.md, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.8 : 1 }, !ex?.planned.substitution_allowed && { opacity: 0.45 }]}><Illustration illustrationKey={sub.illustration_key} size={44} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{sub.name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{sub.primary_muscle?.name ?? 'Alternativa'}</Text></View><Ionicons name="swap-horizontal" size={18} color={t.primary} /></Pressable>)}</ScrollView>}
            <Button title="Pular sem substituir" variant="secondary" icon="play-skip-forward-outline" onPress={() => { setSubOpen(false); void (async () => { if (!session) return; const next = await skipExercise(session, currentIdx); setSession({ ...next }); const ni = next.exercises.findIndex((e, i) => i > currentIdx && e.status === 'active'); if (ni >= 0) setCurrentIdx(ni); else { const p = next.exercises.findIndex((e) => e.status === 'pending'); if (p >= 0) setCurrentIdx(p); } })(); }} full />
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center' }}>A substituição é registrada na sessão. Cargas anteriores deste exercício não são transferidas automaticamente para a alternativa.</Text>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
