import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Badge, Card, EmptyState, Header, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { ASSIGNMENT_STATUS_LABELS, DIFFICULTY_LABELS, GOAL_LABELS, formatDate, formatKg, type AssignmentStatus, type Difficulty } from '@vetor/core';

interface StudentProfile { id: string; full_name: string; email: string | null; phone: string | null; birth_date: string | null; biological_sex: string | null; height_cm: number | null; city: string | null; status: string; avatar_path: string | null; anamnesis: Record<string, unknown> | null; created_at: string; }
interface AssignmentRow { id: string; status: string; start_date: string | null; end_date: string | null; assigned_at: string; notes: string | null; program: { name: string } | null; }
interface MeasurementRow { id: string; assessed_at: string | null; measured_at: string; weight_kg: number | null; body_fat_pct: number | null; lean_mass_kg: number | null; muscle_mass_kg: number | null; waist_cm: number | null; hip_cm: number | null; chest_cm: number | null; arm_right_cm: number | null; thigh_right_cm: number | null; height_cm: number | null; source: string | null; status: string | null; notes: string | null; professional_name: string | null; }
interface PhaseRow { id: string; name: string; phase_type: string; start_date: string; expected_end_date: string | null; end_date: string | null; target_weight_kg: number | null; initial_weight_kg: number | null; status: string; goals: string | null; }
interface GoalRow { id: string; label: string; target_value: number; initial_value: number | null; unit: string | null; status: string; due_date: string | null; }

const PHASE_TYPES: Record<string, string> = { bulking: 'Bulking', cutting: 'Cutting', maintenance: 'Manutenção', recomposition: 'Recomposição', conditioning: 'Condicionamento', custom: 'Personalizada' };
const PHASE_STATUS: Record<string, { label: string; tone: 'success' | 'info' | 'neutral' | 'warning' }> = { active: { label: 'Ativa', tone: 'success' }, planned: { label: 'Planejada', tone: 'info' }, completed: { label: 'Concluída', tone: 'neutral' }, interrupted: { label: 'Interrompida', tone: 'warning' } };
const GOAL_STATUS: Record<string, { label: string; tone: 'success' | 'info' | 'neutral' | 'error' }> = { active: { label: 'Em andamento', tone: 'info' }, achieved: { label: 'Alcançada', tone: 'success' }, missed: { label: 'Não atingida', tone: 'error' }, cancelled: { label: 'Cancelada', tone: 'neutral' } };

function assignmentTone(status: string): 'success' | 'warning' | 'neutral' | 'info' | 'error' {
  if (status === 'active') return 'success';
  if (status === 'pending') return 'warning';
  if (status === 'paused') return 'info';
  if (status === 'revoked' || status === 'expired') return 'error';
  return 'neutral';
}

function num(value: number | null | undefined, suffix = ''): string { return value == null ? '—' : `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${suffix}`; }

export default function StudentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const studentId = Array.isArray(id) ? id[0] : id;
  const router = useRouter(); const { permissions } = useAuth();
  const { tokens: t, space, radius } = useTheme();
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]); const [measurements, setMeasurements] = useState<MeasurementRow[]>([]); const [phases, setPhases] = useState<PhaseRow[]>([]); const [goals, setGoals] = useState<GoalRow[]>([]);

  const load = useCallback(async () => {
    if (!studentId) return; setError(null);
    try {
      const { data: pData, error: pErr } = await supabase.from('profiles').select('id, full_name, email, phone, birth_date, biological_sex, height_cm, city, status, avatar_path, anamnesis, created_at').eq('id', studentId).maybeSingle();
      if (pErr) throw pErr;
      if (!pData) { setProfile(null); setError('Aluno não encontrado ou não vinculado a você.'); return; }
      setProfile(pData as unknown as StudentProfile);
      const [asRes, mRes, phRes, gRes] = await Promise.all([
        supabase.from('training_assignments').select('id, status, start_date, end_date, assigned_at, notes, program:workout_programs!training_assignments_program_id_fkey(name)').eq('student_id', studentId).order('assigned_at', { ascending: false }).limit(6),
        supabase.from('body_measurements').select('id, assessed_at, measured_at, weight_kg, body_fat_pct, lean_mass_kg, muscle_mass_kg, waist_cm, hip_cm, chest_cm, arm_right_cm, thigh_right_cm, height_cm, source, status, notes, professional_name').eq('student_id', studentId).order('assessed_at', { ascending: false }).limit(8),
        supabase.from('training_phases').select('id, name, phase_type, start_date, expected_end_date, end_date, initial_weight_kg, target_weight_kg, status, goals').eq('student_id', studentId).order('start_date', { ascending: false }).limit(5),
        supabase.from('evolution_goals').select('id, label, target_value, initial_value, unit, status, due_date').eq('student_id', studentId).order('created_at', { ascending: false }).limit(6),
      ]);
      setAssignments((asRes.data ?? []) as unknown as AssignmentRow[]);
      setMeasurements((mRes.data ?? []) as unknown as MeasurementRow[]);
      setPhases((phRes.data ?? []) as unknown as PhaseRow[]);
      setGoals((gRes.data ?? []) as unknown as GoalRow[]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível carregar o aluno.'); }
    finally { setLoading(false); }
  }, [studentId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (loading) {
    return (
      <Screen>
        <Header title="Aluno" onBack={() => router.back()} />
        <Skeleton height={150} radius={radius.lg} /><Skeleton height={200} radius={radius.lg} /><Skeleton height={160} radius={radius.lg} />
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
  const canViewProgress = permissions?.can_view_progress === true;

  return (
    <Screen>
      <Header title={profile.full_name.split(' ')[0] || 'Aluno'} subtitle="Ficha e acompanhamento" onBack={() => router.back()} />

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

      <SectionTitle title="Treinos" />
      {assignments.length === 0 ? (
        <Card><EmptyState icon="barbell-outline" title="Nenhum treino atribuído" description="Atribua um treino publicado em Treinos → Publicar → Atribuir aos alunos, ou gere um código de acesso." /></Card>
      ) : assignments.map((a) => (
        <Card key={a.id} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }} numberOfLines={2}>{a.program?.name ?? 'Treino'}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>Atribuído em {formatDate(a.assigned_at)}{a.start_date ? ` · início ${formatDate(a.start_date)}` : ''}{a.end_date ? ` · até ${formatDate(a.end_date)}` : ''}</Text>
            </View>
            <Badge label={ASSIGNMENT_STATUS_LABELS[a.status as AssignmentStatus] ?? a.status} tone={assignmentTone(a.status)} />
          </View>
          {a.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Observações: {a.notes}</Text> : null}
        </Card>
      ))}

      <SectionTitle title="Avaliações físicas" />
      {!canViewProgress ? <AlertBanner tone="info">Você não tem a permissão "Ver progresso" para acessar avaliações e evolução deste aluno.</AlertBanner> : measurements.length === 0 ? (
        <Card><EmptyState icon="scale-outline" title="Nenhuma avaliação registrada" description="As avaliações feitas pelo aluno ou pela profissional aparecerão aqui." /></Card>
      ) : measurements.map((m) => (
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
            {m.waist_cm != null ? <Metric label="Cintura" value={`${num(m.waist_cm)} cm`} /> : null}
            {m.hip_cm != null ? <Metric label="Quadril" value={`${num(m.hip_cm)} cm`} /> : null}
            {m.chest_cm != null ? <Metric label="Peitoral" value={`${num(m.chest_cm)} cm`} /> : null}
            {m.arm_right_cm != null ? <Metric label="Braço dir." value={`${num(m.arm_right_cm)} cm`} /> : null}
            {m.thigh_right_cm != null ? <Metric label="Coxa dir." value={`${num(m.thigh_right_cm)} cm`} /> : null}
          </View>
          {m.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>{m.notes}</Text> : null}
        </Card>
      ))}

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
