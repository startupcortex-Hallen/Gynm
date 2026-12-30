import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Header, IconButton, Input, Screen, Skeleton } from '@/components/ui';
import { createEmptyProgram, loadProgram } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import { DIFFICULTY_LABELS, GOAL_LABELS, formatDate } from '@vetor/core';

interface VersionLite { id: string; version_no: number; status: string; duration_weeks: number; }
interface ProgramRow { id: string; name: string; status: string; objective: string | null; level: string; updated_at: string; created_by: string | null; current_version_id: string | null; versions: VersionLite[]; }

type Scope = 'mine' | 'others'; type StatusFilter = 'all' | 'published' | 'draft';

export default function ProgramsScreen() {
  const { user, canPrescribeTraining, permissions } = useAuth(); const { tokens: t, radius } = useTheme(); const router = useRouter();
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [programs, setPrograms] = useState<ProgramRow[]>([]); const [query, setQuery] = useState(''); const [scope, setScope] = useState<Scope>('mine'); const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return; setError(null);
    try {
      const { data, error: e } = await supabase.from('workout_programs')
        .select('id, name, status, objective, level, updated_at, created_by, current_version_id, versions:workout_program_versions!workout_program_versions_program_id_fkey(id, version_no, status, duration_weeks)')
        .neq('status', 'archived').order('updated_at', { ascending: false });
      if (e) throw e; setPrograms((data ?? []) as unknown as ProgramRow[]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível carregar os treinos.'); }
    finally { setLoading(false); }
  }, [user]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const mine = useMemo(() => programs.filter((p) => p.created_by === user?.id), [programs, user]);
  const others = useMemo(() => programs.filter((p) => p.created_by !== user?.id), [programs, user]);
  const list = useMemo(() => {
    const base = scope === 'mine' ? mine : others; const q = query.trim().toLowerCase();
    return base.filter((p) => {
      if (q && !`${p.name} ${p.objective ?? ''}`.toLowerCase().includes(q)) return false;
      const hasPublished = p.versions?.some((v) => v.id === p.current_version_id && v.status === 'published');
      const hasDraft = p.versions?.some((v) => v.status === 'draft');
      if (statusFilter === 'published') return hasPublished;
      if (statusFilter === 'draft') return hasDraft || !hasPublished;
      return true;
    });
  }, [scope, mine, others, query, statusFilter]);

  const notify = (tone: 'success' | 'error' | 'info', text: string) => setNotice({ tone, text });

  const newProgram = async () => {
    if (busy) return; setBusy('new'); setNotice(null);
    try { const id = await createEmptyProgram(); router.push(`/treino/${id}` as never); }
    catch (e) { notify('error', e instanceof Error ? e.message : 'Não foi possível criar o treino.'); }
    finally { setBusy(null); }
  };

  const duplicate = async (row: ProgramRow) => {
    if (busy) return; setBusy(row.id); setNotice(null);
    try {
      const loaded = await loadProgram(row.id);
      const copy = { ...loaded.payload, name: `${loaded.payload.name} (cópia)`, change_summary: 'Versão inicial' };
      const { data, error: e } = await supabase.rpc('save_workout_program', { p_program_id: null, p_payload: copy, p_publish: false, p_student_id: null });
      if (e) throw e;
      const newId = (data as { program_id: string }).program_id;
      await load(); router.push(`/treino/${newId}` as never);
    } catch (e) { notify('error', e instanceof Error ? e.message : 'Não foi possível duplicar o treino.'); }
    finally { setBusy(null); }
  };

  const canCreate = canPrescribeTraining;
  const canManageCodes = permissions?.can_manage_codes === true;

  return (
    <Screen>
      <Header
        title="Treinos"
        subtitle="Planejamentos de força e condicionamento"
        right={<View style={{ flexDirection: 'row', gap: 8 }}><IconButton icon="refresh-outline" label="Atualizar treinos" onPress={() => void load()} />{canCreate ? <IconButton icon="add" label="Novo treino" tone="primary" onPress={() => void newProgram()} /> : null}</View>}
      />
      {!canPrescribeTraining ? <AlertBanner tone="warning">Você não pode prescrever treinos agora. É necessário ter CREF verificado e permissão de criar/editar treinos. Você pode consultar os treinos vinculados aos seus alunos e atribuir versões já publicadas.</AlertBanner> : null}
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
      {notice ? <AlertBanner tone={notice.tone}>{notice.text}</AlertBanner> : null}

      <Input value={query} onChangeText={setQuery} placeholder="Buscar treino pelo nome ou objetivo" autoCapitalize="none" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['mine', 'Criados por mim'], ['others', 'Acompanho']] as Array<[Scope, string]>).map(([key, label]) => (
          <Pressable key={key} onPress={() => setScope(key)} accessibilityRole="button" accessibilityState={{ selected: scope === key }} style={{ flex: 1, paddingVertical: 10, borderRadius: radius.md, alignItems: 'center', backgroundColor: scope === key ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: scope === key ? t.primary : t.border }}>
            <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: scope === key ? t.onPrimary : t.textPrimary }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {([['all', 'Todos'], ['published', 'Publicados'], ['draft', 'Rascunhos']] as Array<[StatusFilter, string]>).map(([key, label]) => (
          <Pressable key={key} onPress={() => setStatusFilter(key)} accessibilityRole="button" accessibilityState={{ selected: statusFilter === key }} style={{ paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999, backgroundColor: statusFilter === key ? t.primaryContainer : t.surfaceVariant, borderWidth: 1, borderColor: statusFilter === key ? t.primary : t.border }}>
            <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: statusFilter === key ? t.onPrimaryContainer : t.textSecondary }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <><Skeleton height={128} radius={radius.lg} /><Skeleton height={128} radius={radius.lg} /><Skeleton height={128} radius={radius.lg} /></> : list.length === 0 ? (
        <Card>
          <EmptyState
            icon="barbell-outline"
            title={scope === 'mine' ? 'Nenhum treino criado por você' : 'Nenhum treino de outros profissionais'}
            description={scope === 'mine' ? (canCreate ? 'Crie seu primeiro planejamento: defina semanas, dias, blocos, exercícios e publique para os alunos.' : 'Quando você tiver permissão de prescrição, seus treinos aparecerão aqui.') : 'Treinos publicados por outros profissionais e atribuídos aos seus alunos aparecem aqui para consulta.'}
            action={scope === 'mine' && canCreate ? <Button title="Novo treino" icon="add" small loading={busy === 'new'} onPress={() => void newProgram()} /> : undefined}
          />
        </Card>
      ) : list.map((p) => {
        const current = p.versions?.find((v) => v.id === p.current_version_id);
        const draft = p.versions?.find((v) => v.status === 'draft');
        const isMine = p.created_by === user?.id;
        const isPublished = current?.status === 'published';
        const versionRef = draft ?? current ?? p.versions?.[0];
        return (
          <Card key={p.id} onPress={() => router.push(`/treino/${p.id}` as never)} accessibilityLabel={`Abrir treino ${p.name}`} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="barbell-outline" size={22} color={t.onPrimaryContainer} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 16, color: t.textPrimary }} numberOfLines={2}>{p.name}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{[GOAL_LABELS[p.objective ?? ''] ?? p.objective, DIFFICULTY_LABELS[p.level as keyof typeof DIFFICULTY_LABELS]].filter(Boolean).join(' · ') || 'Sem objetivo definido'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={t.textMuted} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {isPublished ? <Badge label={`Publicado · v${current?.version_no}`} tone="success" /> : <Badge label="Sem versão publicada" tone="warning" />}
              {draft ? <Badge label={`Rascunho v${draft.version_no}`} tone="info" /> : null}
              {!isMine ? <Badge label="Outro profissional" tone="neutral" /> : null}
              <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11.5, color: t.textMuted }}>{versionRef ? `${versionRef.duration_weeks} sem.` : ''} · {formatDate(p.updated_at)}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button title={isMine && canCreate ? 'Editar' : 'Visualizar'} icon={isMine && canCreate ? 'create-outline' : 'eye-outline'} small variant="secondary" onPress={() => router.push(`/treino/${p.id}` as never)} />
              {canCreate ? <Button title="Duplicar" icon="copy-outline" small variant="secondary" loading={busy === p.id} onPress={() => void duplicate(p)} /> : null}
              {isPublished && canManageCodes ? <Button title="Códigos" icon="key-outline" small variant="ghost" onPress={() => router.push('/(tabs)/codigos')} /> : null}
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
