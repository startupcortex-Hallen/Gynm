import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Badge, Button, Card, EmptyState, Field, Header, Input, Screen, SectionTitle, Sheet, Skeleton } from '@/components/ui';
import { AssessmentSheet } from '@/components/assessment-sheet';
import { ASSIGNMENT_STATUS_LABELS, DIFFICULTY_LABELS, GOAL_LABELS, formatDate, formatDateTime, formatDuration, formatKg, weekdayLabel, type AssignmentStatus, type Difficulty } from '@vetor/core';
import { deltasBetween, loadStudentDetail, revokeAssignment, updateAssignmentRow, type AssessmentRow, type AssignmentDetail, type GoalRow, type MetricDelta, type PhaseRow, type PlanWeek, type SessionDetail, type StudentProfileDetail } from '@/lib/student-detail';

const PHASE_TYPES: Record<string, string> = { bulking: 'Bulking', cutting: 'Cutting', maintenance: 'Manutenção', recomposition: 'Recomposição', conditioning: 'Condicionamento', custom: 'Personalizada' };
const PHASE_STATUS: Record<string, { label: string; tone: 'success' | 'info' | 'neutral' | 'warning' }> = { active: { label: 'Ativa', tone: 'success' }, planned: { label: 'Planejada', tone: 'info' }, completed: { label: 'Concluída', tone: 'neutral' }, interrupted: { label: 'Interrompida', tone: 'warning' } };
const GOAL_STATUS: Record<string, { label: string; tone: 'success' | 'info' | 'neutral' | 'error' }> = { active: { label: 'Em andamento', tone: 'info' }, achieved: { label: 'Alcançada', tone: 'success' }, missed: { label: 'Não atingida', tone: 'error' }, cancelled: { label: 'Cancelada', tone: 'neutral' } };
const SESSION_STATUS: Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' | 'error' }> = { completed: { label: 'Concluído', tone: 'success' }, in_progress: { label: 'Em andamento', tone: 'info' }, paused: { label: 'Pausado', tone: 'warning' }, abandoned: { label: 'Não concluído', tone: 'error' } };
const POLICY_LABEL: Record<string, string> = { immediate: 'Atualização imediata', confirm: 'Confirmação do aluno' };

function assignmentTone(status: string): 'success' | 'warning' | 'neutral' | 'info' | 'error' {
  if (status === 'active') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'paused') return 'info';
  if (status === 'revoked' || status === 'expired') return 'error';
  return 'neutral';
}
function num(value: number | null | undefined, suffix = ''): string { return value == null ? '—' : `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${suffix}`; }
function errMessage(e: unknown, fallback: string): string {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return e instanceof Error ? e.message : fallback;
}
function dateBR(iso: string | null | undefined): string { return iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—'; }
function deltaText(d: MetricDelta): string { const v = Math.abs(d.diff).toLocaleString('pt-BR', { maximumFractionDigits: 1 }); return `${d.diff > 0 ? '+' : '−'}${v}${d.unit === '%' ? ' p.p.' : ` ${d.unit}`}`; }
function deltaColor(d: MetricDelta, t: { success: string; error: string; textSecondary: string }): string { return d.improved === true ? t.success : d.improved === false ? t.error : t.textSecondary; }

export default function StudentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const studentId = Array.isArray(id) ? id[0] : id;
  const router = useRouter(); const { user, profile: me, permissions } = useAuth();
  const { tokens: t, space, radius } = useTheme();
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [profile, setProfile] = useState<StudentProfileDetail | null>(null);
  const [assignments, setAssignments] = useState<AssignmentDetail[]>([]); const [plan, setPlan] = useState<PlanWeek[]>([]);
  const [sessions, setSessions] = useState<SessionDetail[]>([]); const [measurements, setMeasurements] = useState<AssessmentRow[]>([]);
  const [phases, setPhases] = useState<PhaseRow[]>([]); const [goals, setGoals] = useState<GoalRow[]>([]);
  const [expandedSession, setExpandedSession] = useState<string | null>(null);
  const [assessmentOpen, setAssessmentOpen] = useState(false); const [assessmentEditing, setAssessmentEditing] = useState<AssessmentRow | null>(null);
  const [assignSheet, setAssignSheet] = useState<{ assignment: AssignmentDetail; start: string; end: string; notes: string; policy: 'immediate' | 'confirm'; error: string | null; busy: boolean } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; confirmLabel: string; run: () => Promise<void> } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(async () => {
    if (!studentId) return; setError(null);
    try {
      const data = await loadStudentDetail(studentId);
      setProfile(data.profile); setAssignments(data.assignments); setPlan(data.plan); setSessions(data.sessions); setMeasurements(data.measurements); setPhases(data.phases); setGoals(data.goals);
      if (!data.profile) setError('Aluno não encontrado ou não vinculado a você.');
    } catch (e) { setError(errMessage(e, 'Não foi possível carregar o aluno.')); }
    finally { setLoading(false); }
  }, [studentId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const canViewProgress = permissions?.can_view_progress === true;
  const canManageAssignments = Boolean(canViewProgress || permissions?.can_manage_codes || permissions?.can_create_programs || permissions?.can_edit_programs);
  const active = useMemo(() => assignments.find((a) => a.status === 'active') ?? assignments.find((a) => a.status === 'paused') ?? null, [assignments]);
  const history = useMemo(() => assignments.filter((a) => a.id !== active?.id).slice(0, 5), [assignments, active]);
  const orderedMeasurements = useMemo(() => [...measurements].sort((a, b) => String(b.assessed_at ?? b.measured_at).localeCompare(String(a.assessed_at ?? a.measured_at))), [measurements]);
  const sessionSummary = useMemo(() => {
    const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const completed = sessions.filter((s) => s.status === 'completed');
    return { completed: completed.length, weekDone: completed.filter((s) => new Date(s.started_at) >= monday).length, last: sessions[0]?.started_at ?? null, weekTarget: active?.version?.frequency_per_week ?? 0 };
  }, [sessions, active]);

  const runConfirm = async () => {
    if (!confirm || actionBusy) return; setActionBusy(true);
    try { await confirm.run(); } catch (e) { setNotice({ tone: 'error', text: errMessage(e, 'Não foi possível concluir a ação.') }); }
    finally { setActionBusy(false); setConfirm(null); }
  };

  const togglePause = async (a: AssignmentDetail) => {
    if (actionBusy) return; setActionBusy(true); setNotice(null);
    try { await updateAssignmentRow(a.id, { status: a.status === 'active' ? 'paused' : 'active' }); setNotice({ tone: 'success', text: a.status === 'active' ? 'Atribuição pausada. O aluno não verá o treino como ativo até retomar.' : 'Atribuição retomada. O treino voltou a ficar ativo para o aluno.' }); await load(); }
    catch (e) { setNotice({ tone: 'error', text: errMessage(e, 'Não foi possível alterar o status da atribuição.') }); }
    finally { setActionBusy(false); }
  };

  const saveAssignment = async () => {
    if (!assignSheet || assignSheet.busy) return;
    const s = assignSheet;
    const setErr = (msg: string) => setAssignSheet((p) => (p ? { ...p, error: msg } : p));
    const start = s.start.trim(); const end = s.end.trim();
    if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) { setErr('Data de início inválida. Use AAAA-MM-DD.'); return; }
    if (end && !/^\d{4}-\d{2}-\d{2}$/.test(end)) { setErr('Validade inválida. Use AAAA-MM-DD.'); return; }
    if (start && end && end < start) { setErr('A validade deve ser posterior à data de início.'); return; }
    setAssignSheet({ ...s, busy: true, error: null });
    try {
      await updateAssignmentRow(s.assignment.id, { start_date: start || null, end_date: end || null, notes: s.notes.trim() || null, update_policy: s.policy });
      setAssignSheet(null); setNotice({ tone: 'success', text: 'Atribuição atualizada.' }); await load();
    } catch (e) { setAssignSheet((p) => (p ? { ...p, busy: false, error: errMessage(e, 'Não foi possível salvar a atribuição.') } : p)); }
  };

  const onAssessmentSaved = async (mode: 'created' | 'updated') => {
    setAssessmentOpen(false); setAssessmentEditing(null);
    setNotice({ tone: 'success', text: mode === 'created' ? 'Avaliação registrada para o aluno.' : 'Avaliação atualizada.' });
    await load();
  };

  if (loading) {
    return (
      <Screen>
        <Header title="Aluno" onBack={() => router.back()} />
        <Skeleton height={150} radius={radius.lg} /><Skeleton height={220} radius={radius.lg} /><Skeleton height={160} radius={radius.lg} />
      </Screen>
    );
  }
  if (error || !profile) {
    return (
      <Screen>
        <Header title="Aluno" onBack={() => router.back()} />
        <Card><EmptyState icon="person-outline" title="Não foi possível abrir o aluno" description={error ?? 'Aluno não encontrado.'} /></Card>
      </Screen>
    );
  }

  const anamnese = (profile.anamnesis ?? {}) as Record<string, unknown>;
  const goal = typeof anamnese.goal === 'string' ? anamnese.goal : '';
  const experience = typeof anamnese.experience === 'string' ? anamnese.experience : '';
  const restrictions = typeof anamnese.restrictions === 'string' ? anamnese.restrictions : '';
  const injuries = typeof anamnese.injury_history === 'string' ? anamnese.injury_history : '';
  const notes = typeof anamnese.notes === 'string' ? anamnese.notes : '';
  const newest = orderedMeasurements[0] ?? null; const oldest = orderedMeasurements.length > 1 ? orderedMeasurements[orderedMeasurements.length - 1] : null;
  const beforeAfter = oldest && newest ? deltasBetween(oldest, newest) : [];

  return (
    <Screen>
      <Header title={profile.full_name.split(' ')[0] || 'Aluno'} subtitle="Ficha e acompanhamento" onBack={() => router.back()} />
      {notice ? <AlertBanner tone={notice.tone}>{notice.text}</AlertBanner> : null}

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={profile.full_name} path={profile.avatar_path} size={60} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 19, color: t.textPrimary }} numberOfLines={2}>{profile.full_name}</Text>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }} numberOfLines={1}>{profile.email ?? 'Sem e-mail'}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Badge label={profile.status === 'active' ? 'Conta ativa' : 'Conta inativa'} tone={profile.status === 'active' ? 'success' : 'neutral'} />
          {goal && GOAL_LABELS[goal] ? <Badge label={GOAL_LABELS[goal]} tone="primary" /> : null}
          {experience && DIFFICULTY_LABELS[experience as Difficulty] ? <Badge label={DIFFICULTY_LABELS[experience as Difficulty]} tone="info" /> : null}
        </View>
        <View style={{ gap: 6 }}>
          {profile.phone ? <Row icon="call-outline" label="Telefone" value={profile.phone} /> : null}
          {profile.city ? <Row icon="location-outline" label="Cidade" value={profile.city} /> : null}
          {profile.birth_date ? <Row icon="calendar-outline" label="Nascimento" value={formatDate(profile.birth_date)} /> : null}
          {profile.height_cm ? <Row icon="resize-outline" label="Altura" value={`${num(profile.height_cm)} cm`} /> : null}
          {typeof anamnese.days_per_week === 'number' ? <Row icon="repeat-outline" label="Dias por semana" value={`${anamnese.days_per_week}x`} /> : null}
          {typeof anamnese.session_minutes === 'number' ? <Row icon="time-outline" label="Sessão" value={`${anamnese.session_minutes} min`} /> : null}
        </View>
        {restrictions || injuries || notes ? (
          <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 10 }}>
            {restrictions ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}><Text style={{ fontFamily: FONT_NAMES.bold, color: t.textPrimary }}>Restrições: </Text>{restrictions}</Text> : null}
            {injuries ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}><Text style={{ fontFamily: FONT_NAMES.bold, color: t.textPrimary }}>Lesões: </Text>{injuries}</Text> : null}
            {notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}><Text style={{ fontFamily: FONT_NAMES.bold, color: t.textPrimary }}>Observações: </Text>{notes}</Text> : null}
          </View>
        ) : null}
      </Card>

      <SectionTitle title="Treino do aluno" />
      {!active ? (
        <Card><EmptyState icon="barbell-outline" title="Nenhum treino ativo" description="Publique um treino em Treinos e atribua a este aluno, ou gere um código de acesso para ele resgatar." action={<Button title="Ir para treinos" icon="barbell-outline" small onPress={() => router.push('/(tabs)/treinos')} />} /></Card>
      ) : (
        <>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>{active.program?.name ?? 'Treino'}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>
                  {[active.version ? `Versão v${active.version.version_no}` : null, active.version ? `${active.version.frequency_per_week}x/semana` : null, active.version ? `${active.version.duration_weeks} semana${active.version.duration_weeks === 1 ? '' : 's'}` : null, active.version?.estimated_duration_min ? `~${active.version.estimated_duration_min} min` : null].filter(Boolean).join(' · ')}
                </Text>
                <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12, color: t.textMuted, marginTop: 2 }}>Início {dateBR(active.start_date)}{active.end_date ? ` · até ${dateBR(active.end_date)}` : ''} · {POLICY_LABEL[active.update_policy] ?? active.update_policy}</Text>
              </View>
              <Badge label={ASSIGNMENT_STATUS_LABELS[active.status as AssignmentStatus] ?? active.status} tone={assignmentTone(active.status)} />
            </View>
            {active.pending_version ? <AlertBanner tone="warning">{`O personal publicou a versão v${active.pending_version.version_no}, aguardando confirmação do aluno em Meu Treino.`}</AlertBanner> : null}
            {active.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>Observações ao aluno: {active.notes}</Text> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button title={active.program?.created_by === user?.id ? 'Editar treino' : 'Ver treino'} icon="create-outline" small variant="secondary" onPress={() => router.push(`/treino/${active.program_id}` as never)} />
              {canManageAssignments ? <Button title="Editar atribuição" icon="calendar-outline" small variant="secondary" onPress={() => setAssignSheet({ assignment: active, start: active.start_date ?? '', end: active.end_date ?? '', notes: active.notes ?? '', policy: active.update_policy === 'confirm' ? 'confirm' : 'immediate', error: null, busy: false })} /> : null}
              {canManageAssignments ? <Button title={active.status === 'active' ? 'Pausar' : 'Retomar'} icon={active.status === 'active' ? 'pause-outline' : 'play-outline'} small variant="ghost" loading={actionBusy} onPress={() => void togglePause(active)} /> : null}
              {canManageAssignments ? <Button title="Revogar acesso" icon="ban-outline" small variant="ghost" loading={actionBusy} onPress={() => setConfirm({ title: 'Revogar acesso ao treino', message: `O aluno perderá o acesso ao treino "${active.program?.name ?? 'Treino'}". O histórico de sessões é preservado.`, confirmLabel: 'Revogar', run: async () => { await revokeAssignment(active.id, 'Acesso revogado pelo personal trainer.'); setNotice({ tone: 'success', text: 'Acesso ao treino revogado. O histórico de sessões foi preservado.' }); await load(); } })} /> : null}
            </View>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, lineHeight: 17, color: t.textMuted }}>Para alterar exercícios, séries, repetições, cargas, datas dos dias ou adicionar exercícios, abra o treino e edite item por item e publique uma nova versão. Com atualização imediata, o aluno recebe a nova versão assim que ela é publicada.</Text>
          </Card>

          {plan.map((week) => (
            <View key={week.week_number} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>Semana {week.week_number}{week.is_deload ? ' · deload' : ''}</Text>
                <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11.5, color: t.textMuted }}>· {week.days.length} dia{week.days.length === 1 ? '' : 's'}</Text>
              </View>
              {week.days.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>Sem dias nesta semana.</Text> : null}
              {week.days.map((day) => (
                <View key={day.id} style={{ backgroundColor: t.cardBackground, borderRadius: radius.lg, borderWidth: 1, borderColor: t.cardBorder, padding: 14, gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 15, color: t.onPrimaryContainer }}>{day.label}</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }} numberOfLines={1}>{day.title}</Text>
                      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }} numberOfLines={1}>{[day.focus, day.weekday != null ? weekdayLabel(day.weekday) : null, day.scheduled_date ? dateBR(day.scheduled_date) : null].filter(Boolean).join(' · ') || 'Sem dia fixo'}</Text>
                    </View>
                  </View>
                  {day.exercises.map((ex, i) => (
                    <Text key={`${day.id}-${i}`} style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>
                      • {ex.name} — <Text style={{ fontFamily: FONT_NAMES.bold, color: t.textPrimary }}>{ex.sets}×{ex.reps_min === ex.reps_max ? ex.reps_min : `${ex.reps_min}-${ex.reps_max}`}</Text>{ex.rest_sec != null ? ` · desc. ${ex.rest_sec}s` : ''}{ex.notes ? ` · ${ex.notes}` : ''}
                    </Text>
                  ))}
                  {day.cardio.map((c, i) => (
                    <Text key={`${day.id}-c-${i}`} style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>• Cardio: {c.title}{c.duration_min ? ` (${c.duration_min} min)` : ''}{c.notes ? ` · ${c.notes}` : ''}</Text>
                  ))}
                  {day.exercises.length === 0 && day.cardio.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>Sem exercícios neste dia.</Text> : null}
                </View>
              ))}
            </View>
          ))}
        </>
      )}

      {history.length > 0 ? (
        <Card style={{ gap: 8 }}>
          <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 15, color: t.textPrimary }}>Histórico de atribuições</Text>
          {history.map((a) => (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textPrimary }} numberOfLines={1}>{a.program?.name ?? 'Treino'}{a.version ? ` · v${a.version.version_no}` : ''}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Atribuído em {formatDate(a.assigned_at)}{a.start_date ? ` · início ${dateBR(a.start_date)}` : ''}{a.end_date ? ` · até ${dateBR(a.end_date)}` : ''}</Text>
              </View>
              <Badge label={ASSIGNMENT_STATUS_LABELS[a.status as AssignmentStatus] ?? a.status} tone={assignmentTone(a.status)} />
            </View>
          ))}
        </Card>
      ) : null}

      <SectionTitle title="Execução dos treinos" />
      {!canViewProgress ? <AlertBanner tone="info">Você não tem a permissão "Ver progresso" para acessar as sessões e avaliações deste aluno.</AlertBanner> : (
        <>
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Metric label="Concluídos" value={String(sessionSummary.completed)} /></View>
              <View style={{ flex: 1 }}><Metric label="Esta semana" value={sessionSummary.weekTarget > 0 ? `${sessionSummary.weekDone}/${sessionSummary.weekTarget}` : String(sessionSummary.weekDone)} /></View>
              <View style={{ flex: 1 }}><Metric label="Último treino" value={sessionSummary.last ? formatDate(sessionSummary.last) : '—'} /></View>
            </View>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>
              {sessions.length === 0
                ? 'O aluno ainda não registrou nenhum treino neste ou em outros planejamentos.'
                : sessionSummary.last && (Date.now() - new Date(sessionSummary.last).getTime()) > 7 * 24 * 3600 * 1000
                  ? `Atenção: o último registro do aluno foi em ${formatDate(sessionSummary.last)} — verifique se ele parou de registrar os treinos.`
                  : `Acompanhe abaixo cada sessão registrada pelo aluno: datas, séries concluídas, repetições e cargas.`}
            </Text>
          </Card>
          {sessions.map((s) => {
            const st = SESSION_STATUS[s.status] ?? { label: s.status, tone: 'neutral' as const };
            const open = expandedSession === s.id;
            return (
              <Card key={s.id} onPress={() => setExpandedSession(open ? null : s.id)} accessibilityLabel={`Ver sessão ${s.day_title ?? 'Treino'} ${dateBR(String(s.started_at).slice(0, 10))}`} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }}>{s.day_title || 'Treino'}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{formatDateTime(s.started_at)} · {formatDuration(s.active_seconds)}</Text>
                  </View>
                  <Badge label={st.label} tone={st.tone} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Badge label={`Volume ${formatKg(s.volumeKg)}`} tone="primary" />
                  <Badge label={`${s.completedSets} de ${s.totalSets} séries`} tone={s.totalSets > 0 && s.completedSets >= s.totalSets ? 'success' : 'neutral'} />
                  {s.perceived_effort != null ? <Badge label={`Esforço ${s.perceived_effort}/10`} tone="info" /> : null}
                </View>
                {open ? (
                  <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 10 }}>
                    {s.exercises.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>Nenhum exercício registrado nesta sessão.</Text> : s.exercises.map((ex) => (
                      <View key={ex.id} style={{ gap: 3 }}>
                        <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.textPrimary }}>{ex.name}</Text>
                        {ex.sets.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>Sem séries registradas.</Text> : ex.sets.map((set) => (
                          <Text key={`${set.set_number}-${set.is_warmup ? 'w' : 'n'}`} style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>
                            {`Série ${set.set_number}${set.is_warmup ? ' (aquecimento)' : ''}: `}{set.reps == null && set.duration_sec != null ? `${set.duration_sec}s` : `${set.reps ?? '—'} reps${set.load_kg != null ? ` × ${num(set.load_kg)} kg` : ''}`}{set.rpe != null ? ` · RPE ${set.rpe}` : ''}{set.rir != null ? ` · RIR ${set.rir}` : ''}{set.completed ? ' · concluída' : ' · não concluída'}{set.notes ? ` · ${set.notes}` : ''}
                          </Text>
                        ))}
                        {ex.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>Obs. do exercício: {ex.notes}</Text> : null}
                      </View>
                    ))}
                    {s.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Observações do aluno: {s.notes}</Text> : null}
                  </View>
                ) : <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: t.primary }}>Toque para ver séries, repetições e cargas</Text>}
              </Card>
            );
          })}
        </>
      )}

      <SectionTitle title="Avaliações físicas" />
      {!canViewProgress ? <AlertBanner tone="info">Você não tem a permissão "Ver progresso" para acessar avaliações e evolução deste aluno.</AlertBanner> : (
        <>
          {canViewProgress ? <Button title="Nova avaliação" icon="add" full onPress={() => { setAssessmentEditing(null); setAssessmentOpen(true); }} /> : null}
          {beforeAfter.length > 0 && oldest && newest ? (
            <Card style={{ gap: 10 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 15, color: t.textPrimary }}>Antes e depois</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>De {formatDate(oldest.assessed_at ?? oldest.measured_at)} até {formatDate(newest.assessed_at ?? newest.measured_at)}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {beforeAfter.map((d) => (
                  <View key={d.key} style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.sm, borderWidth: 1, borderColor: t.border, paddingVertical: 6, paddingHorizontal: 9 }}>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 }}>{d.label}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: deltaColor(d, t) }}>{d.from.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} → {d.to.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ({deltaText(d)})</Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}
          {orderedMeasurements.length === 0 ? (
            <Card><EmptyState icon="scale-outline" title="Nenhuma avaliação registrada" description="Crie a primeira avaliação física do aluno com peso, composição, medidas e observações. Ela também aparece na Evolução do app do aluno." action={<Button title="Nova avaliação" icon="add" small onPress={() => { setAssessmentEditing(null); setAssessmentOpen(true); }} />} /></Card>
          ) : orderedMeasurements.map((m, index) => {
            const prev = orderedMeasurements[index + 1] ?? null;
            const deltas = prev ? deltasBetween(prev, m) : [];
            return (
              <Card key={m.id} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.textPrimary }}>{formatDate(m.assessed_at ?? m.measured_at)}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{m.source === 'professional' ? `Avaliação profissional${m.professional_name ? ` · ${m.professional_name}` : ''}` : 'Autorregistro do aluno'}{m.status === 'draft' ? ' · rascunho' : ''}</Text>
                  </View>
                  {m.weight_kg != null ? <Badge label={formatKg(m.weight_kg)} tone="primary" /> : null}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {m.body_fat_pct != null ? <Metric label="Gordura" value={num(m.body_fat_pct, '%')} /> : null}
                  {m.lean_mass_kg != null ? <Metric label="Massa magra" value={`${num(m.lean_mass_kg)} kg`} /> : null}
                  {m.muscle_mass_kg != null ? <Metric label="Muscular" value={`${num(m.muscle_mass_kg)} kg`} /> : null}
                  {m.body_water_pct != null ? <Metric label="Água" value={num(m.body_water_pct, '%')} /> : null}
                  {m.height_cm != null ? <Metric label="Altura" value={`${num(m.height_cm)} cm`} /> : null}
                  {m.waist_cm != null ? <Metric label="Cintura" value={`${num(m.waist_cm)} cm`} /> : null}
                  {m.hip_cm != null ? <Metric label="Quadril" value={`${num(m.hip_cm)} cm`} /> : null}
                  {m.chest_cm != null ? <Metric label="Peitoral" value={`${num(m.chest_cm)} cm`} /> : null}
                  {m.arm_right_cm != null ? <Metric label="Braço dir." value={`${num(m.arm_right_cm)} cm`} /> : null}
                  {m.arm_left_cm != null ? <Metric label="Braço esq." value={`${num(m.arm_left_cm)} cm`} /> : null}
                  {m.thigh_right_cm != null ? <Metric label="Coxa dir." value={`${num(m.thigh_right_cm)} cm`} /> : null}
                  {m.thigh_left_cm != null ? <Metric label="Coxa esq." value={`${num(m.thigh_left_cm)} cm`} /> : null}
                  {m.calf_right_cm != null ? <Metric label="Panturrilha dir." value={`${num(m.calf_right_cm)} cm`} /> : null}
                  {m.calf_left_cm != null ? <Metric label="Panturrilha esq." value={`${num(m.calf_left_cm)} cm`} /> : null}
                  {m.neck_cm != null ? <Metric label="Pescoço" value={`${num(m.neck_cm)} cm`} /> : null}
                  {m.shoulder_cm != null ? <Metric label="Ombros" value={`${num(m.shoulder_cm)} cm`} /> : null}
                  {m.abdomen_cm != null ? <Metric label="Abdômen" value={`${num(m.abdomen_cm)} cm`} /> : null}
                </View>
                {deltas.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {deltas.map((d) => <Text key={d.key} style={{ fontFamily: FONT_NAMES.bold, fontSize: 11.5, color: deltaColor(d, t) }}>{d.label} {deltaText(d)}</Text>)}
                  </View>
                ) : null}
                {m.objective ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Objetivo: {m.objective}</Text> : null}
                {m.equipment_used ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Equipamento: {m.equipment_used}</Text> : null}
                {m.technical_notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>Técnicas: {m.technical_notes}</Text> : null}
                {m.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>{m.notes}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Editar avaliação" icon="create-outline" small variant="secondary" onPress={() => { setAssessmentEditing(m); setAssessmentOpen(true); }} />
                </View>
              </Card>
            );
          })}
        </>
      )}

      {canViewProgress ? (
        <>
          <SectionTitle title="Fases de treinamento" />
          {phases.length === 0 ? <Card><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Nenhuma fase registrada.</Text></Card> : phases.map((p) => {
            const st = PHASE_STATUS[p.status] ?? { label: p.status, tone: 'neutral' as const };
            return (
              <Card key={p.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.textPrimary }}>{p.name}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{PHASE_TYPES[p.phase_type] ?? p.phase_type} · desde {formatDate(p.start_date)}{p.expected_end_date ? ` · até ${formatDate(p.expected_end_date)}` : ''}</Text>
                  </View>
                  <Badge label={st.label} tone={st.tone} />
                </View>
                {p.target_weight_kg != null || p.initial_weight_kg != null ? <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12.5, color: t.textSecondary }}>Peso inicial {p.initial_weight_kg != null ? formatKg(p.initial_weight_kg) : '—'} · meta {p.target_weight_kg != null ? formatKg(p.target_weight_kg) : '—'}</Text> : null}
                {p.goals ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>{p.goals}</Text> : null}
              </Card>
            );
          })}

          <SectionTitle title="Metas" />
          {goals.length === 0 ? <Card><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Nenhuma meta registrada.</Text></Card> : goals.map((g) => {
            const st = GOAL_STATUS[g.status] ?? { label: g.status, tone: 'neutral' as const };
            return (
              <Card key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.textPrimary }}>{g.label}</Text>
                  <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>Alvo: {num(g.target_value)}{g.unit ? ` ${g.unit}` : ''}{g.initial_value != null ? ` · inicial ${num(g.initial_value)}${g.unit ? ` ${g.unit}` : ''}` : ''}{g.due_date ? ` · até ${formatDate(g.due_date)}` : ''}</Text>
                </View>
                <Badge label={st.label} tone={st.tone} />
              </Card>
            );
          })}
        </>
      ) : null}

      <AssessmentSheet
        visible={assessmentOpen}
        editing={assessmentEditing}
        studentId={profile.id}
        professionalId={user?.id ?? ''}
        professionalName={me?.full_name ?? 'Personal trainer'}
        onClose={() => { setAssessmentOpen(false); setAssessmentEditing(null); }}
        onSaved={onAssessmentSaved}
      />

      <Sheet
        visible={assignSheet !== null}
        title="Editar atribuição"
        subtitle={assignSheet?.assignment.program?.name ?? 'Treino'}
        onClose={() => { if (!assignSheet?.busy) setAssignSheet(null); }}
        footer={(
          <View style={{ gap: 8 }}>
            {assignSheet?.error ? <AlertBanner tone="error">{assignSheet.error}</AlertBanner> : null}
            <Button title="Salvar atribuição" icon="checkmark" full loading={Boolean(assignSheet?.busy)} disabled={Boolean(assignSheet?.busy)} onPress={() => void saveAssignment()} />
          </View>
        )}
      >
        {assignSheet ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label="Início" hint="AAAA-MM-DD"><Input value={assignSheet.start} onChangeText={(v) => setAssignSheet((p) => (p ? { ...p, start: v } : p))} placeholder="AAAA-MM-DD" maxLength={10} /></Field></View>
              <View style={{ flex: 1 }}><Field label="Validade (opcional)" hint="AAAA-MM-DD"><Input value={assignSheet.end} onChangeText={(v) => setAssignSheet((p) => (p ? { ...p, end: v } : p))} placeholder="AAAA-MM-DD" maxLength={10} /></Field></View>
            </View>
            <Field label="Quando o treino for atualizado">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {([['immediate', 'Aplicar imediatamente'], ['confirm', 'Pedir confirmação ao aluno']] as Array<['immediate' | 'confirm', string]>).map(([key, label]) => (
                  <Pressable key={key} onPress={() => setAssignSheet((p) => (p ? { ...p, policy: key } : p))} accessibilityRole="button" accessibilityState={{ selected: assignSheet.policy === key }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: assignSheet.policy === key ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: assignSheet.policy === key ? t.primary : t.border }}>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: assignSheet.policy === key ? t.onPrimary : t.textPrimary }}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </Field>
            <Field label="Observações do treinador (visíveis ao aluno)"><Input value={assignSheet.notes} onChangeText={(v) => setAssignSheet((p) => (p ? { ...p, notes: v } : p))} placeholder="Ex.: manter cadência controlada e avisar em caso de dor." multiline style={{ minHeight: 74, textAlignVertical: 'top' }} /></Field>
          </>
        ) : null}
      </Sheet>

      {confirm ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => { if (!actionBusy) setConfirm(null); }}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: space.xl }}>
            <View style={{ backgroundColor: t.background, borderRadius: radius.xl, borderWidth: 1, borderColor: t.border, padding: space.lg, gap: 10 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>{confirm.title}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>{confirm.message}</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Button title="Voltar" variant="secondary" small style={{ flex: 1 }} onPress={() => setConfirm(null)} />
                <Button title={confirm.confirmLabel} variant="danger" small loading={actionBusy} style={{ flex: 1 }} onPress={() => void runConfirm()} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}

function Row({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  const { tokens: t } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name={icon} size={16} color={t.textMuted} />
      <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 13, color: t.textSecondary }}>{label}:</Text>
      <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textPrimary }}>{value}</Text>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const { tokens: t, radius } = useTheme();
  return (
    <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.sm, borderWidth: 1, borderColor: t.border, paddingVertical: 6, paddingHorizontal: 10, minWidth: 86 }}>
      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</Text>
      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.textPrimary, marginTop: 1 }}>{value}</Text>
    </View>
  );
}
