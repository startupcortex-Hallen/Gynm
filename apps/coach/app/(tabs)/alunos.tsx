import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Badge, Button, Card, EmptyState, Header, IconButton, Input, Screen, Skeleton } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface StudentRow { student_id: string; created_at: string; student: { id: string; full_name: string; email: string | null; phone: string | null; status: string; avatar_path: string | null; city: string | null } | null; }
interface AssignmentRow { student_id: string | null; status: string; program: { name: string } | null; }

export default function StudentsScreen() {
  const { user, permissions } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]); const [activePrograms, setActivePrograms] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    if (!user) return; setError(null);
    try {
      const { data, error: e } = await supabase.from('coach_students')
        .select('student_id, created_at, student:profiles!coach_students_student_id_fkey(id, full_name, email, phone, status, avatar_path, city)')
        .eq('coach_id', user.id).order('created_at', { ascending: false });
      if (e) throw e;
      const rows = (data ?? []) as unknown as StudentRow[];
      setStudents(rows);
      const ids = rows.map((r) => r.student_id);
      if (ids.length) {
        const { data: assigns } = await supabase.from('training_assignments')
          .select('student_id, status, program:workout_programs!training_assignments_program_id_fkey(name)')
          .in('student_id', ids).eq('status', 'active');
        const map: Record<string, string> = {};
        for (const a of (assigns ?? []) as unknown as AssignmentRow[]) { if (a.student_id && a.program?.name) map[a.student_id] = a.program.name; }
        setActivePrograms(map);
      } else { setActivePrograms({}); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível carregar seus alunos.'); }
    finally { setLoading(false); }
  }, [user]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase(); if (!q) return students;
    return students.filter((s) => `${s.student?.full_name ?? ''} ${s.student?.email ?? ''} ${s.student?.phone ?? ''}`.toLowerCase().includes(q));
  }, [students, query]);

  return (
    <Screen>
      <Header title="Alunos" subtitle={`${students.length} ${students.length === 1 ? 'aluno vinculado' : 'alunos vinculados'}`} right={<View style={{ flexDirection: 'row', gap: 8 }}><IconButton icon="refresh-outline" label="Atualizar alunos" onPress={() => void load()} /></View>} />
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
      <Input value={query} onChangeText={setQuery} placeholder="Buscar por nome, e-mail ou telefone" autoCapitalize="none" returnKeyType="search" />

      {loading ? <><Skeleton height={84} radius={radius.lg} /><Skeleton height={84} radius={radius.lg} /><Skeleton height={84} radius={radius.lg} /></> : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title={students.length === 0 ? 'Nenhum aluno vinculado' : 'Nenhum resultado'}
            description={students.length === 0 ? 'Para começar, gere um código de acesso e entregue ao aluno. Ao resgatar, ele fica vinculado automaticamente a você.' : 'Tente outro nome, e-mail ou telefone.'}
            action={students.length === 0 && permissions?.can_manage_codes ? <Button title="Ir para códigos" icon="key-outline" small onPress={() => router.push('/(tabs)/codigos')} /> : undefined}
          />
        </Card>
      ) : filtered.map((s) => {
        const st = s.student; const active = st ? activePrograms[st.id] : undefined;
        return (
          <Card key={s.student_id} onPress={() => router.push(`/aluno/${s.student_id}` as never)} accessibilityLabel={`Abrir aluno ${st?.full_name ?? ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Avatar name={st?.full_name} path={st?.avatar_path} size={50} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15.5, color: t.textPrimary }} numberOfLines={1}>{st?.full_name ?? 'Aluno'}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }} numberOfLines={1}>{st?.email ?? 'Sem e-mail'}{st?.phone ? ` · ${st.phone}` : ''}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
                <Badge label={st?.status === 'active' ? 'Conta ativa' : 'Conta inativa'} tone={st?.status === 'active' ? 'success' : 'neutral'} />
                {active ? <Badge label={`Treino: ${active}`} tone="primary" /> : <Badge label="Sem treino ativo" tone="neutral" />}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={t.textMuted} />
          </Card>
        );
      })}
    </Screen>
  );
}
