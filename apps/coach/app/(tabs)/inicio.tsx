import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Badge, Button, Card, EmptyState, Header, IconButton, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { councilLabel, greetingForNow } from '@/lib/helpers';
import { createEmptyProgram, programStatusLabel } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import { formatDate, GOAL_LABELS, DIFFICULTY_LABELS } from '@vetor/core';

interface StudentRow { student_id: string; created_at: string; student: { id: string; full_name: string; email: string | null; status: string; avatar_path: string | null } | null; }
interface ProgramRow { id: string; name: string; status: string; objective: string | null; level: string; updated_at: string; created_by: string | null; current_version_id: string | null; versions: Array<{ id: string; version_no: number; status: string; duration_weeks: number }>; }
interface CodeRow { status: string; }

export default function HomeScreen() {
  const { user, profile, coachProfile, canPrescribeTraining, permissions } = useAuth();
  const { tokens: t, space, radius, isDark, toggleDarkMode } = useTheme();
  const router = useRouter();
  const canManageCodes = permissions?.can_manage_codes === true;

  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]); const [programs, setPrograms] = useState<ProgramRow[]>([]); const [activeCodes, setActiveCodes] = useState(0);
  const [creating, setCreating] = useState(false); const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [studentsRes, programsRes, codesRes] = await Promise.all([
        supabase.from('coach_students').select('student_id, created_at, student:profiles!coach_students_student_id_fkey(id, full_name, email, status, avatar_path)').eq('coach_id', user.id).order('created_at', { ascending: false }),
        supabase.from('workout_programs').select('id, name, status, objective, level, updated_at, created_by, current_version_id, versions:workout_program_versions!workout_program_versions_program_id_fkey(id, version_no, status, duration_weeks)').neq('status', 'archived').order('updated_at', { ascending: false }),
        canManageCodes ? supabase.rpc('admin_list_training_codes') : Promise.resolve({ data: [], error: null }),
      ]);
      if (studentsRes.error) throw studentsRes.error; if (programsRes.error) throw programsRes.error;
      setStudents((studentsRes.data ?? []) as unknown as StudentRow[]);
      setPrograms((programsRes.data ?? []) as unknown as ProgramRow[]);
      setActiveCodes(((codesRes.data ?? []) as CodeRow[]).filter((c) => c.status === 'ativo').length);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível carregar o painel.');
    } finally { setLoading(false); }
  }, [user, canManageCodes]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const newProgram = async () => {
    if (creating) return; setCreating(true); setNotice(null);
    try { const id = await createEmptyProgram(); router.push(`/treino/${id}` as never); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Não foi possível criar o treino.'); }
    finally { setCreating(false); }
  };

  const mine = programs.filter((p) => p.created_by === user?.id);
  const published = mine.filter((p) => p.versions?.some((v) => v.id === p.current_version_id && v.status === 'published'));
  const firstName = (profile?.display_name || profile?.full_name || '').split(' ')[0] || 'personal';
  const onGradient = isDark ? t.textPrimary : t.onPrimary;
  const crefVerified = coachProfile?.verification_status === 'verified';

  const crefBanner = !coachProfile
    ? { tone: 'warning' as const, text: 'Seu registro CREF ainda não foi cadastrado. Peça à proprietária para cadastrar e verificar seu CREF no painel de gestão antes de prescrever treinos.' }
    : coachProfile.verification_status === 'pending'
      ? { tone: 'warning' as const, text: 'Seu registro CREF está aguardando verificação da proprietária. Você já pode montar e salvar rascunhos, mas a publicação de treinos fica liberada após a verificação.' }
      : coachProfile.verification_status === 'rejected'
        ? { tone: 'error' as const, text: 'Seu registro CREF foi recusado. Confira os dados do registro com a proprietária para regularizar.' }
        : coachProfile.verification_status === 'suspended'
          ? { tone: 'error' as const, text: 'Seu registro CREF está suspenso. Fale com a proprietária para reativar a prescrição de treinos.' }
          : !canPrescribeTraining
            ? { tone: 'warning' as const, text: 'Seu CREF está verificado, mas faltam permissões de criar/editar treinos. Solicite o ajuste à proprietária.' }
            : null;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={profile?.display_name || profile?.full_name} path={profile?.avatar_path} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>{greetingForNow()},</Text>
          <Text numberOfLines={1} style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 20, color: t.textPrimary }}>{firstName}</Text>
        </View>
        <IconButton icon="color-palette-outline" label="Aparência" onPress={() => router.push('/aparencia')} />
        <IconButton icon={isDark ? 'sunny-outline' : 'moon-outline'} label={isDark ? 'Desativar modo noturno' : 'Ativar modo noturno'} onPress={() => void toggleDarkMode()} />
      </View>

      {crefBanner ? <AlertBanner tone={crefBanner.tone}>{crefBanner.text}</AlertBanner> : null}
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
      {notice ? <AlertBanner tone="error">{notice}</AlertBanner> : null}

      <LinearGradient colors={[t.gradientFrom, t.gradientTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: onGradient, letterSpacing: 0.6 }}>LIMOVE PERSONAL</Text></View>
          {crefVerified ? <Badge label={councilLabel(coachProfile?.council, coachProfile?.professional_registration, coachProfile?.registration_uf)} tone="success" /> : null}
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, lineHeight: 29, color: onGradient, letterSpacing: -0.5 }}>Seus alunos, seus treinos.{'\n'}Tudo em movimento.</Text>
          <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 13.5, lineHeight: 19, color: onGradient, opacity: 0.9 }}>
            {students.length === 0 ? 'Gere um código de acesso para o seu primeiro aluno começar a treinar com você.' : `Você acompanha ${students.length} ${students.length === 1 ? 'aluno' : 'alunos'} e tem ${published.length} ${published.length === 1 ? 'treino publicado' : 'treinos publicados'}.`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {canPrescribeTraining || !crefBanner ? (
            <Pressable onPress={() => void newProgram()} disabled={creating} accessibilityRole="button" accessibilityLabel="Novo treino" style={({ pressed }) => [{ flex: 1, backgroundColor: t.surfaceElevated, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6, opacity: creating ? 0.6 : 1 }, pressed && { opacity: 0.85 }]}>
              <Ionicons name="add" size={18} color={t.textPrimary} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.textPrimary }}>{creating ? 'Criando…' : 'Novo treino'}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => router.push('/(tabs)/alunos')} accessibilityRole="button" accessibilityLabel="Ver alunos" style={({ pressed }) => [{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' }, pressed && { opacity: 0.85 }]}>
            <Ionicons name="people-outline" size={17} color={onGradient} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: onGradient }}>Meus alunos</Text>
          </Pressable>
        </View>
      </LinearGradient>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="people-outline" size={20} color={t.primary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{loading ? '—' : students.length}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Alunos</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="barbell-outline" size={20} color={t.tertiary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{loading ? '—' : published.length}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Treinos publicados</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="key-outline" size={20} color={t.info} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{loading ? '—' : canManageCodes ? activeCodes : mine.filter((p) => p.status === 'draft').length}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>{canManageCodes ? 'Códigos ativos' : 'Rascunhos'}</Text></Card>
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Meus alunos" actionLabel="Ver todos" onAction={() => router.push('/(tabs)/alunos')} />
        {loading ? <><Skeleton height={68} radius={radius.lg} /><Skeleton height={68} radius={radius.lg} /></> : students.length === 0 ? (
          <Card style={{ gap: 10 }}>
            <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.textPrimary }}>Nenhum aluno vinculado ainda</Text>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>O aluno aparece aqui quando resgata um código gerado por você ou quando a proprietária vincula o acompanhamento.</Text>
            {canManageCodes ? <Button title="Gerar código de acesso" icon="key-outline" small onPress={() => router.push('/(tabs)/codigos')} /> : null}
          </Card>
        ) : students.slice(0, 3).map((s) => (
          <Card key={s.student_id} onPress={() => router.push(`/aluno/${s.student_id}` as never)} accessibilityLabel={`Abrir aluno ${s.student?.full_name ?? ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={s.student?.full_name} path={s.student?.avatar_path} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }} numberOfLines={1}>{s.student?.full_name ?? 'Aluno'}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }} numberOfLines={1}>{s.student?.email ?? 'Sem e-mail'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color={t.textMuted} />
          </Card>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Meus treinos" actionLabel="Ver todos" onAction={() => router.push('/(tabs)/treinos')} />
        {loading ? <Skeleton height={92} radius={radius.lg} /> : mine.length === 0 ? (
          <Card><EmptyState icon="barbell-outline" title="Nenhum treino criado" description={canPrescribeTraining ? 'Monte seu primeiro planejamento: semanas, dias, blocos e exercícios.' : 'Os treinos criados por você aparecerão aqui.'} action={canPrescribeTraining ? <Button title="Criar treino" icon="add" small onPress={() => void newProgram()} /> : undefined} /></Card>
        ) : mine.slice(0, 3).map((p) => {
          const current = p.versions?.find((v) => v.id === p.current_version_id);
          const draft = p.versions?.find((v) => v.status === 'draft');
          const isPublished = current?.status === 'published';
          return (
            <Card key={p.id} onPress={() => router.push(`/treino/${p.id}` as never)} accessibilityLabel={`Abrir treino ${p.name}`} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15.5, color: t.textPrimary }} numberOfLines={1}>{p.name}</Text>
                  <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{[GOAL_LABELS[p.objective ?? ''] ?? p.objective, DIFFICULTY_LABELS[p.level as keyof typeof DIFFICULTY_LABELS]].filter(Boolean).join(' · ') || 'Sem objetivo definido'}</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={t.textMuted} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Badge label={isPublished ? `Publicado · v${current?.version_no ?? 1}` : programStatusLabel(p.status === 'published' ? 'published' : 'draft')} tone={isPublished ? 'success' : 'warning'} />
                {draft ? <Badge label={`Rascunho v${draft.version_no}`} tone="info" /> : null}
                <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11.5, color: t.textMuted }}>Atualizado em {formatDate(p.updated_at)}</Text>
              </View>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
