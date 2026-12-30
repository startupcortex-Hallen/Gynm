import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, LayoutAnimation, Platform, Pressable, ScrollView, Text, UIManager, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Header, Illustration, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { Equipment3D } from '@/components/equipment-3d';
import { BLOCK_TYPE_LABELS, addDaysISO, canUseFeature, dateForPlanDay, formatDate, formatDateTime, formatDuration, modalityLabel, normalizeISODate, todayISO, weekdayLabel } from '@vetor/core';
import { getLocalSessionLog, getUnfinishedSession, loadActiveTraining, startLocalSession, type ActiveTraining, type LocalSession, type LocalSessionLogEntry, type PlanDay } from '@/lib/training';
import { supabase } from '@/lib/supabase';
import { useEntitlements } from '@/lib/use-entitlements';

interface SessionHistory { id: string; started_at: string; ended_at?: string | null; day_title: string | null; active_seconds: number; status: string; program_day_id?: string | null; }
interface Occurrence { key: string; dateISO: string; weekIndex: number; day: PlanDay; }
const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const monthTitle = (year: number, month: number) => { const s = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(year, month, 1)); return s.charAt(0).toUpperCase() + s.slice(1); };
const animate = () => { if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) { try { UIManager.setLayoutAnimationEnabledExperimental(true); } catch { /* já habilitado */ } } LayoutAnimation.configureNext(LayoutAnimation.create(180, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity)); };

export default function MyWorkoutScreen() {
  const { user } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const { entitlements } = useEntitlements();
  const params = useLocalSearchParams<{ resgatado?: string }>();
  const [justRedeemed, setJustRedeemed] = useState(params.resgatado === '1');
  const [loading, setLoading] = useState(true); const [training, setTraining] = useState<ActiveTraining | null>(null);
  const [starting, setStarting] = useState<string | null>(null); const [updateBusy, setUpdateBusy] = useState(false); const [unfinished, setUnfinished] = useState<LocalSession | null>(null);
  const [serverHistory, setServerHistory] = useState<SessionHistory[]>([]); const [localLog, setLocalLog] = useState<LocalSessionLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const today = todayISO();
  const [selectedDate, setSelectedDate] = useState(today);
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() }; });
  const initializedRef = useRef<string | null>(null);

  const load = useCallback(async (showLoader = false) => {
    if (!user) return; if (showLoader) setLoading(true);
    const [train, pending, local] = await Promise.all([loadActiveTraining(user.id, { force: true }), getUnfinishedSession(user.id), getLocalSessionLog(user.id)]);
    setTraining(train); setUnfinished(pending); setLocalLog(local);
    if (train) {
      const start = train.assignment.start_date ?? (train.assignment.activated_at ? todayISO(new Date(train.assignment.activated_at)) : null); let idx = 0;
      if (start) { const days = Math.floor((Date.now() - new Date(start).getTime()) / 86400000); idx = Math.max(0, Math.min(train.weeks.length - 1, Math.floor(days / 7))); }
      void idx;
    }
    setLoading(false);
    try {
      const hist = await Promise.race([
        supabase.from('workout_sessions').select('id, started_at, ended_at, day_title, active_seconds, status, program_day_id').eq('student_id', user.id).eq('status', 'completed').order('started_at', { ascending: false }).limit(40),
        new Promise<null>((resolve) => { setTimeout(() => resolve(null), 3500); }),
      ]);
      if (hist && 'data' in hist && !hist.error) setServerHistory((hist.data ?? []) as SessionHistory[]);
    } catch { /* offline: mantém o histórico local */ }
  }, [user]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const startAnchor = training ? (training.assignment.start_date ?? todayISO(training.assignment.activated_at ? new Date(training.assignment.activated_at) : new Date())) : today;
  const occurrences = useMemo<Occurrence[]>(() => {
    if (!training) return [];
    const list: Occurrence[] = [];
    training.weeks.forEach((week, weekIndex) => week.days.forEach((day) => {
      const dateISO = dateForPlanDay(day, weekIndex, startAnchor) ?? normalizeISODate(day.scheduled_date ?? null);
      if (dateISO) list.push({ key: `${week.id}:${day.id}`, dateISO, weekIndex, day });
    }));
    return list.sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.day.label.localeCompare(b.day.label));
  }, [training, startAnchor]);

  const completedFor = useCallback((occ: Occurrence): { at: string; source: 'server' | 'local' } | null => {
    const server = serverHistory.find((s) => s.status === 'completed' && (s.program_day_id === occ.day.id || (!s.program_day_id && normalizeISODate(s.started_at) === occ.dateISO && s.day_title === occ.day.title)));
    if (server) return { at: server.ended_at ?? server.started_at, source: 'server' };
    const local = localLog.find((l) => l.programDayId === occ.day.id || (l.dateISO === occ.dateISO && l.dayTitle === occ.day.title));
    if (local) return { at: local.endedAt ?? local.startedAt, source: 'local' };
    return null;
  }, [serverHistory, localLog]);

  const byDate = useMemo(() => { const map = new Map<string, Occurrence[]>(); for (const occ of occurrences) { const arr = map.get(occ.dateISO) ?? []; arr.push(occ); map.set(occ.dateISO, arr); } return map; }, [occurrences]);

  useEffect(() => {
    if (!training) { initializedRef.current = null; return; }
    const assignmentKey = `${training.assignment.id}:${training.assignment.program_version_id}`;
    if (initializedRef.current === assignmentKey) return;
    initializedRef.current = assignmentKey;
    const hasToday = byDate.has(today);
    const next = occurrences.find((o) => o.dateISO >= today && !completedFor(o));
    const pick = hasToday ? today : (next?.dateISO ?? occurrences[occurrences.length - 1]?.dateISO ?? today);
    setSelectedDate(pick); const d = parseISO(pick); setCursor({ year: d.getFullYear(), month: d.getMonth() });
  }, [training, occurrences, byDate, today, completedFor]);

  const respondUpdate = async (accept: boolean) => {
    if (!training) return; setUpdateBusy(true); setError(null);
    const { error: e } = await supabase.rpc('respond_program_update', { p_assignment_id: training.assignment.id, p_accept: accept });
    setUpdateBusy(false); if (e) { setError('Não foi possível responder agora. Tente novamente.'); return; }
    await load(); Alert.alert(accept ? 'Atualização aplicada' : 'Versão mantida', accept ? 'Seu treino foi atualizado para a nova versão.' : 'Você continuará na versão atual. Sessões e cargas foram preservadas.');
  };

  const startDay = async (occ: Occurrence) => {
    if (!training || !user || starting) return;
    if (unfinished) { Alert.alert('Treino em andamento', 'Você já tem uma sessão em andamento. Retome-a antes de iniciar outra.', [{ text: 'Retomar', onPress: () => router.push(`/sessao/${unfinished.id}`) }, { text: 'Cancelar', style: 'cancel' }]); return; }
    setStarting(occ.key); setError(null);
    try { const session = await startLocalSession({ userId: user.id, training, week: training.weeks[occ.weekIndex], day: occ.day }); router.push(`/sessao/${session.id}`); }
    catch { setError('Não foi possível iniciar o treino neste dispositivo. Tente novamente.'); }
    finally { setStarting(null); }
  };

  const selectDate = (iso: string, jumpMonth = false) => { animate(); setSelectedDate(iso); if (jumpMonth) { const d = parseISO(iso); setCursor({ year: d.getFullYear(), month: d.getMonth() }); } };
  const shiftMonth = (delta: number) => { animate(); setCursor((prev) => { const d = new Date(prev.year, prev.month + delta, 1); return { year: d.getFullYear(), month: d.getMonth() }; }); };

  const calendar = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1); const offset = first.getDay(); const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean } | null> = [];
    for (let i = 0; i < offset; i += 1) { const d = new Date(cursor.year, cursor.month, 1 - (offset - i)); cells.push({ iso: isoOf(d), day: d.getDate(), inMonth: false }); }
    for (let d = 1; d <= daysInMonth; d += 1) cells.push({ iso: isoOf(new Date(cursor.year, cursor.month, d)), day: d, inMonth: true });
    while (cells.length % 7 !== 0) { const last = cells[cells.length - 1]!.iso; const d = parseISO(addDaysISO(last, 1)); cells.push({ iso: isoOf(d), day: d.getDate(), inMonth: false }); }
    return cells;
  }, [cursor]);

  const dayStatus = (iso: string) => { const list = byDate.get(iso); if (!list?.length) return 'none'; const done = list.filter((o) => completedFor(o)).length; return done === list.length ? 'completed' : done > 0 ? 'partial' : 'pending'; };
  const selectedOccurrences = byDate.get(selectedDate) ?? [];
  const isTodaySelected = selectedDate === today;
  const upcoming = useMemo(() => occurrences.filter((o) => o.dateISO >= today && !completedFor(o)).slice(0, 4), [occurrences, today, completedFor]);
  const historyRows = useMemo(() => {
    const merged = new Map<string, { id: string; at: string; title: string; seconds: number }>();
    for (const h of serverHistory) merged.set(h.id, { id: h.id, at: h.ended_at ?? h.started_at, title: h.day_title ?? 'Treino concluído', seconds: h.active_seconds ?? 0 });
    for (const l of localLog) if (!merged.has(l.id)) merged.set(l.id, { id: l.id, at: l.endedAt ?? l.startedAt, title: l.dayTitle, seconds: l.activeSeconds });
    return [...merged.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  }, [serverHistory, localLog]);

  if (loading) return <Screen><Header title="Meu Treino" subtitle="Carregando seu planejamento…" /><Skeleton height={70} radius={radius.lg} /><Skeleton height={330} radius={radius.lg} /><Skeleton height={140} radius={radius.lg} /></Screen>;

  const totalDone = occurrences.filter((o) => completedFor(o)).length;

  return (
    <Screen>
      <Header title="Meu Treino" subtitle={training ? `${training.assignment.program.name} · ${totalDone} de ${occurrences.length} treinos concluídos` : 'Seu planejamento distribuído pela equipe'} right={<View style={{ flexDirection: 'row', gap: 8 }}><Pressable onPress={() => router.push('/exercicios')} accessibilityRole="button" accessibilityLabel="Biblioteca de exercícios" hitSlop={8} style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.primary }}><Ionicons name="library-outline" size={19} color={t.onPrimaryContainer} /></Pressable><Pressable onPress={() => void load(true)} accessibilityRole="button" accessibilityLabel="Atualizar treino" hitSlop={8} style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}><Ionicons name="refresh" size={19} color={t.textPrimary} /></Pressable></View>} />
      {justRedeemed && training ? <AlertBanner tone="success"><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.onSuccessContainer }}>Treino baixado para o seu celular!</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.onSuccessContainer, lineHeight: 18, marginTop: 2 }}>Já pode treinar offline na academia. As datas e os aparelhos estão salvos neste dispositivo.</Text></AlertBanner> : null}
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}

      {unfinished ? (
        <Card style={{ backgroundColor: t.warningContainer, borderColor: t.warning, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Ionicons name="pause-circle" size={24} color={t.onWarningContainer} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.onWarningContainer }}>Sessão em andamento</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.onWarningContainer }}>{unfinished.dayTitle} · seus registros estão salvos neste dispositivo</Text></View></View>
          <Button title="Retomar treino" icon="play" onPress={() => router.push(`/sessao/${unfinished.id}`)} full />
        </Card>
      ) : null}

      {!training ? (
        entitlements && !canUseFeature(entitlements, 'training') ? (
          <Card style={{ gap: 12 }}>
            <EmptyState icon="lock-closed-outline" title="Treinamento não incluído no plano" description="Assine um plano com treinamento para receber, resgatar e executar seus treinos personalizados." action={<Button title="Ver planos" icon="card-outline" onPress={() => router.push('/assinatura')} />} />
          </Card>
        ) : (
          <Card style={{ gap: 12 }}>
            <EmptyState icon="key-outline" title="Nenhum treino atribuído ainda" description="Quando a proprietária ou seu instrutor liberar um planejamento, ele aparecerá aqui. Se você recebeu um código, resgate agora." />
            <Button title="Tenho um código de treino" icon="key-outline" onPress={() => router.push('/resgatar')} full />
            <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 12, flexDirection: 'row', gap: 9 }}><Ionicons name="shield-checkmark-outline" size={18} color={t.primary} /><Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>O código é pessoal e de uso único. Após o resgate, o treino fica vinculado à sua conta e só pode ser acessado por você.</Text></View>
          </Card>
        )
      ) : (
        <>
          {training.assignment.pending_version_id ? (
            <Card style={{ backgroundColor: t.infoContainer, borderColor: t.info, gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 9 }}><Ionicons name="sparkles-outline" size={20} color={t.onInfoContainer} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.onInfoContainer }}>Nova versão disponível (v{training.assignment.pending_version_no})</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.onInfoContainer, lineHeight: 19 }}>Seu treinador atualizou o planejamento. Aplique quando quiser — suas sessões e cargas anteriores serão preservadas.</Text></View></View>
              <View style={{ flexDirection: 'row', gap: 8 }}><Button title="Aplicar atualização" onPress={() => void respondUpdate(true)} loading={updateBusy} style={{ flex: 1 }} /><Button title="Manter atual" variant="secondary" onPress={() => void respondUpdate(false)} disabled={updateBusy} style={{ flex: 1 }} /></View>
            </Card>
          ) : null}

          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="calendar" size={22} color={t.onPrimaryContainer} /></View>
              <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }} numberOfLines={2}>{training.assignment.program.name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{training.assignment.program.objective || 'Planejamento personalizado'} · {training.assignment.version?.frequency_per_week}x por semana</Text>{training.assignment.professional ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>Prescrito por {training.assignment.professional.name} · {training.assignment.professional.council} {training.assignment.professional.registration}{training.assignment.professional.registration_uf ? `/${training.assignment.professional.registration_uf}` : ''}</Text> : null}</View>
              <Badge label="Disponível offline" tone="success" />
            </View>
            {training.assignment.notes ? <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 10, borderLeftWidth: 3, borderLeftColor: t.primary }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Orientações do treinador</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, marginTop: 3, lineHeight: 18 }}>{training.assignment.notes}</Text></View> : null}
          </Card>

          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Pressable onPress={() => shiftMonth(-1)} accessibilityLabel="Mês anterior" hitSlop={8} style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}><Ionicons name="chevron-back" size={19} color={t.textPrimary} /></Pressable>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16.5, color: t.textPrimary }}>{monthTitle(cursor.year, cursor.month)}</Text>
              <Pressable onPress={() => shiftMonth(1)} accessibilityLabel="Próximo mês" hitSlop={8} style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}><Ionicons name="chevron-forward" size={19} color={t.textPrimary} /></Pressable>
            </View>
            <View style={{ flexDirection: 'row' }}>{WEEKDAY_SHORT.map((d, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.textMuted }}>{d}</Text>)}</View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {calendar.map((cell, i) => {
                if (!cell) return <View key={i} style={{ width: `${100 / 7}%`, aspectRatio: 1 }} />;
                const isSel = cell.iso === selectedDate; const isToday = cell.iso === today; const status = dayStatus(cell.iso);
                return (
                  <Pressable key={cell.iso} onPress={() => selectDate(cell.iso, !cell.inMonth)} accessibilityRole="button" accessibilityLabel={`${cell.day}${isToday ? ' hoje' : ''}${status === 'completed' ? ' treino concluído' : status === 'pending' || status === 'partial' ? ' treino programado' : ''}`} accessibilityState={{ selected: isSel }} style={{ width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: 2 }}>
                    <View style={{ width: '88%', aspectRatio: 1, maxWidth: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isSel ? t.primary : isToday ? t.primaryContainer : 'transparent', borderWidth: isToday && !isSel ? 1.5 : 1, borderColor: isToday && !isSel ? t.primary : cell.inMonth ? 'transparent' : t.divider, opacity: cell.inMonth ? 1 : 0.45 }}>
                      <Text style={{ fontFamily: isSel || isToday ? FONT_NAMES.bold : FONT_NAMES.medium, fontSize: 13.5, color: isSel ? t.onPrimary : isToday ? t.onPrimaryContainer : t.textPrimary }}>{cell.day}</Text>
                      {status !== 'none' && cell.inMonth ? <View style={{ flexDirection: 'row', gap: 2, position: 'absolute', bottom: 4 }}>{status === 'completed' ? <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: isSel ? t.onPrimary : t.success }} /> : status === 'partial' ? <><View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: isSel ? t.onPrimary : t.success }} /><View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: isSel ? t.onPrimary : t.primary }} /></> : <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: isSel ? t.onPrimary : t.primary }} />}</View> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.success }} /><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Concluído</Text></View><View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.primary }} /><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Programado</Text></View><View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Ionicons name="today-outline" size={12} color={t.primary} /><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Hoje</Text></View></View>
          </Card>

          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary, textTransform: 'capitalize' }}>{formatDate(selectedDate, { weekday: 'long', day: '2-digit', month: 'long' })}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{selectedOccurrences.length ? `${selectedOccurrences.length} treino${selectedOccurrences.length === 1 ? '' : 's'} neste dia` : 'Nenhum treino programado'}</Text></View>
              {isTodaySelected ? <Badge label="HOJE" tone="primary" /> : <Pressable onPress={() => { animate(); selectDate(today, true); }} accessibilityRole="button" style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: t.primaryContainer }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11.5, color: t.onPrimaryContainer }}>Ir para hoje</Text></Pressable>}
            </View>
            {selectedOccurrences.length === 0 ? <Card><EmptyState icon="calendar-outline" title="Dia livre" description="Não há treino programado para esta data. Selecione outro dia no calendário para ver o treino, ou consulte os próximos treinos abaixo." /></Card> : selectedOccurrences.map((occ) => {
              const done = completedFor(occ); const exerciseCount = occ.day.blocks.reduce((sum, b) => sum + b.exercises.length, 0);
              return (
                <Card key={occ.key} style={{ gap: 12, ...(isTodaySelected ? { borderColor: t.primary, borderWidth: 2 } : {}) }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                    <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: done ? t.successContainer : t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>{done ? <Ionicons name="checkmark" size={22} color={t.onSuccessContainer} /> : <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 18, color: t.onPrimaryContainer }}>{occ.day.label.slice(0, 2)}</Text>}</View>
                    <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>{occ.day.title}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{occ.day.focus || 'Treino planejado'} · {exerciseCount} exercício{exerciseCount === 1 ? '' : 's'}{occ.day.estimated_duration_min ? ` · ~${occ.day.estimated_duration_min} min` : ''}</Text></View>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <Badge label={`${weekdayLabel((parseISO(occ.dateISO).getDay() + 6) % 7)} · ${formatDate(occ.dateISO, { day: '2-digit', month: 'short' })}`} tone={isTodaySelected ? 'primary' : 'info'} />
                    {done ? <Badge label={`Concluído${done.source === 'local' ? ' neste dispositivo' : ''} · ${formatDateTime(done.at)}`} tone="success" /> : occ.dateISO < today ? <Badge label="Pendente / não realizado" tone="warning" /> : <Badge label="Programado" tone="neutral" />}
                  </View>
                  {occ.day.blocks.map((block, bi) => block.exercises.length ? (
                    <View key={block.id} style={{ gap: 8, borderTopWidth: bi === 0 ? 0 : 1, borderTopColor: t.divider, paddingTop: bi === 0 ? 0 : 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>{BLOCK_TYPE_LABELS[block.block_type as keyof typeof BLOCK_TYPE_LABELS] ?? block.block_type}{block.label ? ` · ${block.label}` : ''}</Text>{block.rounds > 1 ? <Badge label={`${block.rounds} voltas`} tone="neutral" /> : null}{block.group_key ? <Badge label={block.group_key} tone="primary" /> : null}</View>
                      {block.exercises.map((ex) => (
                        <View key={ex.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          {ex.equipment_illustration_key ? <Equipment3D kitKey={ex.equipment_illustration_key} size={44} label={ex.equipment_name ?? 'Aparelho'} /> : <Illustration illustrationKey={ex.illustration_key} size={42} />}
                          <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }} numberOfLines={1}>{ex.name}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{ex.sets} × {ex.reps_min === ex.reps_max ? ex.reps_min : `${ex.reps_min}–${ex.reps_max}`}{ex.load_mode === 'time' ? ' s' : ' reps'} · descanso {ex.rest_sec}s{ex.equipment_name ? ` · ${ex.equipment_name}` : ''}</Text></View>
                        </View>
                      ))}
                    </View>
                  ) : null)}
                  {occ.day.cardio.map((c) => <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 10 }}><Ionicons name="heart-outline" size={20} color={t.info} /><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13.5, color: t.textPrimary }}>{c.title} · {modalityLabel(c.modality)}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{c.duration_min ? `${c.duration_min} min` : ''}{c.target_zone ? ` · ${c.target_zone}` : ''}{c.description ? ` · ${c.description}` : ''}</Text></View></View>)}
                  <Button title={starting === occ.key ? 'Preparando treino…' : done ? 'Treinar novamente' : 'Iniciar treino'} icon="play" variant={done ? 'secondary' : 'primary'} onPress={() => void startDay(occ)} loading={starting === occ.key} disabled={starting !== null || Boolean(unfinished)} full />
                  {unfinished ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted, textAlign: 'center' }}>Retome a sessão em andamento para iniciar outro treino.</Text> : null}
                </Card>
              );
            })}
          </View>

          {upcoming.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionTitle title="Próximos treinos" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
                {upcoming.map((occ) => { const done = completedFor(occ); const d = parseISO(occ.dateISO); return (
                  <Pressable key={occ.key} onPress={() => { animate(); selectDate(occ.dateISO, true); }} accessibilityRole="button" accessibilityLabel={`Ver treino de ${formatDate(occ.dateISO)}`} style={({ pressed }) => [{ width: 190, padding: 14, gap: 6, borderRadius: radius.lg, backgroundColor: t.cardBackground, borderWidth: 1, borderColor: t.cardBorder, opacity: pressed ? 0.85 : 1 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Badge label={d.getDate() === new Date().getDate() && occ.dateISO === today ? 'HOJE' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`} tone={occ.dateISO === today ? 'primary' : 'info'} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.textMuted }}>{weekdayLabel((d.getDay() + 6) % 7).slice(0, 3)}</Text></View>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary, lineHeight: 19 }} numberOfLines={2}>{occ.day.title}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }} numberOfLines={1}>{done ? 'Concluído' : occ.day.focus || 'Treino planejado'}</Text>
                  </Pressable>
                ); })}
              </ScrollView>
            </View>
          ) : null}

          {historyRows.length > 0 ? (
            <View style={{ gap: 10 }}>
              <SectionTitle title="Histórico de treinos" />
              {historyRows.map((h) => (
                <Card key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: t.successContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={19} color={t.onSuccessContainer} /></View>
                  <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{h.title}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{formatDateTime(h.at)} · {formatDuration(h.seconds)}</Text></View>
                </Card>
              ))}
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}
