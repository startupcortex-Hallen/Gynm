import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Field, Header, IconButton, Input, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { loadProgram, weekdayIndexFromDate, type ProgramRecord, type VersionRecord } from '@/lib/programs';
import { supabase } from '@/lib/supabase';
import { isoToday, uuid } from '@/lib/helpers';
import {
  BLOCK_TYPE_LABELS, CARDIO_MODALITIES, DIFFICULTY_LABELS, WEEKDAYS, copyMicrocycle, dayDurationMinutes, emptyBlock, emptyDay, emptyExercise, emptyMicrocycle,
  ensureWeeks, modalityLabel, summarizeProgram, validateProgramPayload, weekdayLabel,
  type BlockType, type CardioProgramPayload, type Difficulty, type LoadMode, type ProgramPayload, type WorkoutBlockPayload, type WorkoutDayPayload, type WorkoutExercisePayload, type WorkoutMicrocyclePayload,
} from '@vetor/core';

interface CatalogExercise { id: string; name: string; default_sets: number | null; default_reps_min: number | null; default_reps_max: number | null; default_rest_sec: number | null; default_load_mode: string | null; }
interface StudentLink { student_id: string; student: { id: string; full_name: string; email: string | null } | null; }
interface Notice { tone: 'success' | 'error' | 'info' | 'warning'; text: string; }
type TabKey = 'geral' | 'semanas' | 'publicar';

function errorMessage(e: unknown, fallback: string): string {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return e instanceof Error ? e.message : fallback;
}

function Chip({ label, active, onPress, disabled }: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  const { tokens: t } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: active ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: active ? t.primary : t.border, opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: active ? t.onPrimary : t.textPrimary }}>{label}</Text>
    </Pressable>
  );
}

function NumInput({ label, value, onChange, width, min = 0, max = 999, editable = true, commitOnBlur = false }: { label?: string; value: number; onChange: (n: number) => void; width?: number; min?: number; max?: number; editable?: boolean; commitOnBlur?: boolean }) {
  const { tokens: t, radius } = useTheme();
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const commit = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '');
    if (digits === '') return;
    const n = Math.max(min, Math.min(max, Number(digits)));
    if (n !== value) onChange(n);
  };
  return (
    <View style={{ gap: 4, width }}>
      {label ? <Text numberOfLines={1} style={{ fontFamily: FONT_NAMES.semibold, fontSize: 11, color: t.textSecondary }}>{label}</Text> : null}
      <TextInput
        value={text} editable={editable} keyboardType="number-pad" maxLength={4}
        onChangeText={(v) => { const digits = v.replace(/[^0-9]/g, ''); setText(digits); if (!commitOnBlur) commit(digits); }}
        onBlur={() => { if (commitOnBlur) commit(text); setText(String(value)); }}
        style={{ minHeight: 42, borderRadius: radius.sm, borderWidth: 1.5, borderColor: t.inputBorder, backgroundColor: editable ? t.inputBackground : t.surfaceVariant, color: t.textPrimary, textAlign: 'center', fontFamily: FONT_NAMES.bold, fontSize: 14, paddingHorizontal: 6 }}
      />
    </View>
  );
}

function ConfirmBar({ visible, title, message, confirmLabel, busy, onConfirm, onCancel }: { visible: boolean; title: string; message: string; confirmLabel: string; busy?: boolean; onConfirm: () => void; onCancel: () => void }) {
  const { tokens: t, radius, space } = useTheme();
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: space.xl }}>
        <View style={{ backgroundColor: t.background, borderRadius: radius.xl, borderWidth: 1, borderColor: t.border, padding: space.lg, gap: 10 }}>
          <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>{title}</Text>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>{message}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button title="Cancelar" variant="secondary" small style={{ flex: 1 }} onPress={onCancel} />
            <Button title={confirmLabel} variant="danger" small loading={busy} style={{ flex: 1 }} onPress={onConfirm} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ExercisePickerModal({ visible, query, onQueryChange, catalog, onSelect, onClose }: { visible: boolean; query: string; onQueryChange: (v: string) => void; catalog: CatalogExercise[]; onSelect: (ex: CatalogExercise) => void; onClose: () => void }) {
  const { tokens: t, radius, space } = useTheme();
  const filtered = useMemo(() => { const q = query.trim().toLowerCase(); return (q ? catalog.filter((e) => e.name.toLowerCase().includes(q)) : catalog).slice(0, 80); }, [catalog, query]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: t.background, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, height: '88%', borderWidth: 1, borderColor: t.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: t.divider }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>Escolher exercício</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Busque na biblioteca e toque para adicionar ao bloco.</Text>
            </View>
            <IconButton icon="close" label="Fechar seletor de exercícios" onPress={onClose} />
          </View>
          <View style={{ paddingHorizontal: space.lg, paddingVertical: 12 }}>
            <Input value={query} onChangeText={onQueryChange} placeholder="Buscar exercício pelo nome" autoCapitalize="none" autoFocus />
          </View>
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 32, gap: 8 }}>
            {filtered.map((e) => (
              <Pressable key={e.id} onPress={() => onSelect(e)} accessibilityRole="button" accessibilityLabel={`Adicionar exercício ${e.name}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.cardBackground, borderWidth: 1, borderColor: t.cardBorder }, pressed && { opacity: 0.8 }]}>
                <Ionicons name="barbell-outline" size={18} color={t.primary} />
                <Text style={{ flex: 1, fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{e.name}</Text>
                <Ionicons name="add-circle-outline" size={20} color={t.primary} />
              </Pressable>
            ))}
            {filtered.length === 0 ? <Text style={{ textAlign: 'center', padding: 24, color: t.textSecondary, fontFamily: FONT_NAMES.regular }}>{catalog.length === 0 ? 'Carregando biblioteca de exercícios…' : 'Nenhum exercício encontrado.'}</Text> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function DayEditorView({ weekNumber, draft, onChange, onDone, exerciseName, catalog, editable }: { weekNumber: number; draft: WorkoutDayPayload; onChange: (next: WorkoutDayPayload) => void; onDone: () => void; exerciseName: (id: string) => string; catalog: CatalogExercise[]; editable: boolean }) {
  const { tokens: t, space, radius } = useTheme();
  const [dateText, setDateText] = useState(draft.scheduled_date ?? '');
  const [pickerBlock, setPickerBlock] = useState<number | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [cardioOpen, setCardioOpen] = useState(false);
  const [cardioModality, setCardioModality] = useState<string>(CARDIO_MODALITIES[0]?.value ?? 'treadmill');
  const [cardioTitle, setCardioTitle] = useState('');
  const [cardioDuration, setCardioDuration] = useState(20);
  const [cardioNotes, setCardioNotes] = useState('');

  const apply = (next: WorkoutDayPayload) => { const dur = dayDurationMinutes(next); onChange({ ...next, estimated_duration_min: dur > 0 ? dur : null }); };
  const updateBlock = (bi: number, patch: Partial<WorkoutBlockPayload>) => apply({ ...draft, blocks: draft.blocks.map((b, i) => (i === bi ? { ...b, ...patch } : b)) });
  const updateExercise = (bi: number, ei: number, patch: Partial<WorkoutExercisePayload>) => apply({ ...draft, blocks: draft.blocks.map((b, i) => (i === bi ? { ...b, exercises: b.exercises.map((ex, j) => (j === ei ? { ...ex, ...patch } : ex)) } : b)) });
  const removeExercise = (bi: number, ei: number) => apply({ ...draft, blocks: draft.blocks.map((b, i) => (i === bi ? { ...b, exercises: b.exercises.filter((_, j) => j !== ei) } : b)) });
  const removeBlock = (bi: number) => apply({ ...draft, blocks: draft.blocks.filter((_, i) => i !== bi) });
  const addBlock = () => apply({ ...draft, blocks: [...draft.blocks, { ...emptyBlock(), label: draft.blocks.length === 0 ? 'Bloco principal' : `Bloco ${draft.blocks.length + 1}` }] });

  const pickExercise = (ex: CatalogExercise) => {
    if (pickerBlock == null) return;
    const created = emptyExercise(ex.id);
    if (ex.default_sets != null) created.sets = Math.max(1, Math.min(20, ex.default_sets));
    if (ex.default_reps_min != null) created.reps_min = Math.max(1, ex.default_reps_min);
    if (ex.default_reps_max != null) created.reps_max = Math.max(created.reps_min, ex.default_reps_max);
    if (ex.default_rest_sec != null) created.rest_sec = Math.max(0, ex.default_rest_sec);
    if (ex.default_load_mode) created.load_mode = ex.default_load_mode as LoadMode;
    apply({ ...draft, blocks: draft.blocks.map((b, i) => (i === pickerBlock ? { ...b, exercises: [...b.exercises, created] } : b)) });
    setPickerBlock(null); setPickerQuery('');
  };

  const onDateChange = (raw: string) => {
    const clean = raw.replace(/[^0-9-]/g, '').slice(0, 10); setDateText(clean);
    const weekday = weekdayIndexFromDate(clean);
    apply({ ...draft, scheduled_date: clean || null, weekday: weekday ?? draft.weekday ?? null });
  };

  const addCardio = () => {
    const item: CardioProgramPayload = { modality: cardioModality, title: cardioTitle.trim() || modalityLabel(cardioModality), description: '', duration_min: cardioDuration > 0 ? cardioDuration : null, distance_km: null, target_zone: '', target_hr_min: null, target_hr_max: null, intervals: [], notes: cardioNotes.trim() || null };
    apply({ ...draft, cardio_programs: [...(draft.cardio_programs ?? []), item] });
    setCardioTitle(''); setCardioNotes(''); setCardioDuration(20); setCardioOpen(false);
  };
  const removeCardio = (index: number) => apply({ ...draft, cardio_programs: (draft.cardio_programs ?? []).filter((_, i) => i !== index) });

  const scheduledWeekday = weekdayIndexFromDate(dateText);
  const totalExercises = draft.blocks.reduce((sum, b) => sum + b.exercises.length, 0);
  const duration = dayDurationMinutes(draft);

  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Screen>
        <Header title="Editar dia de treino" subtitle={`Semana ${weekNumber} · ${totalExercises} exercício${totalExercises === 1 ? '' : 's'}${duration > 0 ? ` · ~${duration} min` : ''}`} onBack={onDone} right={<View />} />
        {!editable ? <AlertBanner tone="warning">Visualização somente leitura.</AlertBanner> : null}

        <Card style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field label="Letra"><Input value={draft.label} editable={editable} maxLength={3} autoCapitalize="characters" onChangeText={(v) => apply({ ...draft, label: v.toUpperCase().slice(0, 3) })} style={{ width: 72, textAlign: 'center' }} /></Field>
            <View style={{ flex: 1 }}><Field label="Título do dia"><Input value={draft.title} editable={editable} onChangeText={(v) => apply({ ...draft, title: v })} placeholder="Ex.: Peito e tríceps" /></Field></View>
          </View>
          <Field label="Foco / grupos musculares"><Input value={draft.focus ?? ''} editable={editable} onChangeText={(v) => apply({ ...draft, focus: v })} placeholder="Ex.: Peitoral, ombros e tríceps" /></Field>
          <Field label="Data agendada (opcional)" hint={scheduledWeekday != null ? `Dia da semana: ${weekdayLabel(scheduledWeekday)}` : 'Formato AAAA-MM-DD. Deixe vazio para treino livre na semana.'} error={dateText.length > 0 && scheduledWeekday == null ? 'Data inválida. Use o formato AAAA-MM-DD.' : null}>
            <Input value={dateText} editable={editable} onChangeText={onDateChange} placeholder="AAAA-MM-DD" keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} maxLength={10} invalid={dateText.length > 0 && scheduledWeekday == null} />
          </Field>
        </Card>

        <SectionTitle title="Blocos e exercícios" />
        {draft.blocks.map((block, bi) => (
          <Card key={bi} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, fontFamily: FONT_NAMES.displayBold, fontSize: 15, color: t.textPrimary }}>Bloco {bi + 1}</Text>
              {editable && draft.blocks.length > 1 ? <Pressable onPress={() => removeBlock(bi)} accessibilityRole="button" accessibilityLabel={`Remover bloco ${bi + 1}`} hitSlop={8}><Ionicons name="trash-outline" size={19} color={t.error} /></Pressable> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(['warmup', 'main', 'finisher', 'cooldown'] as BlockType[]).map((type) => (
                <Chip key={type} label={BLOCK_TYPE_LABELS[type]} active={block.block_type === type} disabled={!editable} onPress={() => updateBlock(bi, { block_type: type })} />
              ))}
            </View>
            <Field label="Nome do bloco"><Input value={block.label ?? ''} editable={editable} onChangeText={(v) => updateBlock(bi, { label: v })} placeholder="Ex.: Bloco principal" /></Field>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <NumInput label="Rodadas" value={block.rounds ?? 1} min={1} max={20} width={92} editable={editable} onChange={(n) => updateBlock(bi, { rounds: n })} />
              <NumInput label="Descanso (s)" value={block.rest_sec ?? 60} min={0} max={900} width={110} editable={editable} onChange={(n) => updateBlock(bi, { rest_sec: n })} />
            </View>
            {block.exercises.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textMuted }}>Nenhum exercício neste bloco ainda.</Text> : null}
            {block.exercises.map((ex, ei) => (
              <View key={`${ex.exercise_id}-${ei}`} style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, borderWidth: 1, borderColor: t.border, padding: 12, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="barbell-outline" size={17} color={t.primary} />
                  <Text style={{ flex: 1, fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>{exerciseName(ex.exercise_id)}</Text>
                  {editable ? <Pressable onPress={() => removeExercise(bi, ei)} accessibilityRole="button" accessibilityLabel={`Remover exercício ${exerciseName(ex.exercise_id)}`} hitSlop={8}><Ionicons name="close-circle-outline" size={20} color={t.error} /></Pressable> : null}
                </View>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  <NumInput label="Séries" value={ex.sets} min={1} max={20} width={62} editable={editable} onChange={(n) => updateExercise(bi, ei, { sets: n })} />
                  <NumInput label="Reps mín." value={ex.reps_min} min={1} max={100} width={70} editable={editable} onChange={(n) => updateExercise(bi, ei, { reps_min: n, reps_max: Math.max(n, ex.reps_max) })} />
                  <NumInput label="Reps máx." value={ex.reps_max} min={1} max={100} width={70} editable={editable} onChange={(n) => updateExercise(bi, ei, { reps_max: Math.max(n, ex.reps_min) })} />
                  <NumInput label="Desc. (s)" value={ex.rest_sec ?? 90} min={0} max={900} width={72} editable={editable} onChange={(n) => updateExercise(bi, ei, { rest_sec: n })} />
                </View>
                <Input value={ex.notes ?? ''} editable={editable} onChangeText={(v) => updateExercise(bi, ei, { notes: v || null })} placeholder="Observações para o aluno (opcional)" style={{ minHeight: 40, fontSize: 13, paddingVertical: 8 }} />
              </View>
            ))}
            {editable ? <Button title="Adicionar exercício" icon="add" variant="outline" small onPress={() => { setPickerQuery(''); setPickerBlock(bi); }} /> : null}
          </Card>
        ))}
        {editable ? <Button title="Adicionar bloco" icon="add-outline" variant="secondary" full onPress={addBlock} /> : null}

        <SectionTitle title="Cardio do dia" />
        <Card style={{ gap: 10 }}>
          {(draft.cardio_programs ?? []).length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textMuted }}>Nenhum cardio planejado para este dia.</Text> : (draft.cardio_programs ?? []).map((c, i) => (
            <View key={`${c.modality}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.surfaceVariant, borderRadius: radius.md, borderWidth: 1, borderColor: t.border, padding: 10 }}>
              <Ionicons name="pulse-outline" size={17} color={t.info} />
              <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.textPrimary }}>{c.title}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{modalityLabel(c.modality)}{c.duration_min ? ` · ${c.duration_min} min` : ''}{c.notes ? ` · ${c.notes}` : ''}</Text></View>
              {editable ? <Pressable onPress={() => removeCardio(i)} accessibilityRole="button" accessibilityLabel={`Remover cardio ${c.title}`} hitSlop={8}><Ionicons name="close-circle-outline" size={20} color={t.error} /></Pressable> : null}
            </View>
          ))}
          {editable && !cardioOpen ? <Button title="Adicionar cardio" icon="add-outline" variant="outline" small onPress={() => setCardioOpen(true)} /> : null}
          {editable && cardioOpen ? (
            <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CARDIO_MODALITIES.map((m) => <Chip key={m.value} label={m.label} active={cardioModality === m.value} onPress={() => setCardioModality(m.value)} />)}
              </View>
              <Field label="Título (opcional)"><Input value={cardioTitle} onChangeText={setCardioTitle} placeholder={`Ex.: ${modalityLabel(cardioModality)} pós-treino`} /></Field>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
                <NumInput label="Duração (min)" value={cardioDuration} min={1} max={240} width={110} onChange={setCardioDuration} />
                <View style={{ flex: 1 }}><Button title="Adicionar" icon="checkmark" small onPress={addCardio} /></View>
              </View>
              <Field label="Observações (opcional)"><Input value={cardioNotes} onChangeText={setCardioNotes} placeholder="Ex.: manter zona 2, ritmo confortável" /></Field>
            </View>
          ) : null}
        </Card>

        <Button title="Concluir dia" icon="checkmark-done-outline" full onPress={onDone} />
      </Screen>
      <ExercisePickerModal visible={pickerBlock !== null} query={pickerQuery} onQueryChange={setPickerQuery} catalog={catalog} onSelect={pickExercise} onClose={() => { setPickerBlock(null); setPickerQuery(''); }} />
    </View>
  );
}

export default function ProgramEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const programId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { user, permissions, canPrescribeTraining } = useAuth();
  const { tokens: t, space, radius } = useTheme();

  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [program, setProgram] = useState<ProgramRecord | null>(null); const [version, setVersion] = useState<VersionRecord | null>(null); const [versions, setVersions] = useState<VersionRecord[]>([]);
  const [payload, setPayload] = useState<ProgramPayload | null>(null);
  const [tab, setTab] = useState<TabKey>('geral');
  const [selectedWeek, setSelectedWeek] = useState(0);
  const [dayEditor, setDayEditor] = useState<{ weekIndex: number; dayIndex: number; draft: WorkoutDayPayload } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; confirmLabel: string; action: () => void } | null>(null);
  const [saving, setSaving] = useState<'draft' | 'publish' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [students, setStudents] = useState<Array<{ id: string; full_name: string; email: string | null }>>([]);
  const [assignIds, setAssignIds] = useState<string[]>([]); const [assignStart, setAssignStart] = useState(isoToday()); const [assignEnd, setAssignEnd] = useState(''); const [assignPolicy, setAssignPolicy] = useState<'immediate' | 'confirm'>('immediate'); const [assignNotes, setAssignNotes] = useState('');
  const [assignBusy, setAssignBusy] = useState(false); const [assignNotice, setAssignNotice] = useState<Notice | null>(null);

  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 7000); return () => clearTimeout(timer); }, [notice]);

  const reload = useCallback(async () => {
    if (!programId) return;
    const loaded = await loadProgram(programId);
    setProgram(loaded.program); setVersion(loaded.version); setVersions(loaded.versions); setPayload(loaded.payload);
    setSelectedWeek((prev) => Math.max(0, Math.min(prev, Math.max(0, loaded.payload.microcycles.length - 1))));
  }, [programId]);

  useEffect(() => {
    let active = true; setLoading(true); setError(null);
    (async () => {
      try { if (!programId) throw new Error('Treino não informado.'); const loaded = await loadProgram(programId); if (!active) return; setProgram(loaded.program); setVersion(loaded.version); setVersions(loaded.versions); setPayload(loaded.payload); }
      catch (e) { if (active) setError(errorMessage(e, 'Não foi possível carregar o treino.')); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [programId]);

  useEffect(() => { supabase.from('exercises').select('id, name, default_sets, default_reps_min, default_reps_max, default_rest_sec, default_load_mode').eq('status', 'active').order('name').limit(1000).then(({ data }) => setCatalog((data ?? []) as CatalogExercise[])); }, []);
  useEffect(() => {
    if (!user) return;
    supabase.from('coach_students').select('student_id, student:profiles!coach_students_student_id_fkey(id, full_name, email)').eq('coach_id', user.id).then(({ data }) => {
      const rows = (data ?? []) as unknown as StudentLink[];
      setStudents(rows.map((r) => r.student).filter((s): s is { id: string; full_name: string; email: string | null } => Boolean(s)));
    });
  }, [user]);

  const exerciseMap = useMemo(() => { const map: Record<string, string> = {}; for (const e of catalog) map[e.id] = e.name; return map; }, [catalog]);
  const exerciseName = useCallback((eid: string) => exerciseMap[eid] ?? 'Exercício', [exerciseMap]);

  const editable = Boolean(payload && program && canPrescribeTraining && program.created_by === user?.id && !program.archived_at);
  const publishedVersion = useMemo(() => versions.find((v) => v.id === program?.current_version_id && v.status === 'published') ?? null, [versions, program]);
  const canAssign = Boolean(publishedVersion && (editable || permissions?.can_manage_codes || permissions?.can_create_programs || permissions?.can_edit_programs));
  const currentWeek = payload ? Math.min(selectedWeek, payload.microcycles.length - 1) : 0;
  const week = payload ? payload.microcycles[currentWeek] : null;

  const patchPayload = (patch: Partial<ProgramPayload>) => setPayload((prev) => (prev ? { ...prev, ...patch } : prev));
  const patchWeek = (updater: (w: WorkoutMicrocyclePayload) => WorkoutMicrocyclePayload) => {
    setPayload((prev) => (prev ? { ...prev, microcycles: prev.microcycles.map((w, i) => (i === currentWeek ? updater(w) : w)) } : prev));
  };

  const changeDuration = (n: number) => {
    const weeks = Math.max(1, Math.min(52, n));
    setPayload((prev) => (prev ? ensureWeeks({ ...prev, duration_weeks: weeks }) : prev));
    setSelectedWeek((prev) => Math.min(prev, Math.max(0, weeks - 1)));
  };

  const addWeek = () => {
    if (!payload) return; const n = payload.microcycles.length + 1; const last = payload.microcycles[payload.microcycles.length - 1];
    const nextWeek = last && last.days.length > 0 ? copyMicrocycle(last, n) : { ...emptyMicrocycle(n), days: [] };
    setPayload({ ...payload, duration_weeks: n, microcycles: [...payload.microcycles, nextWeek] }); setSelectedWeek(n - 1);
  };

  const removeWeek = (index: number) => {
    if (!payload || payload.microcycles.length <= 1) return;
    const weeks = payload.microcycles.filter((_, i) => i !== index).map((w, i) => ({ ...w, week_number: i + 1, label: w.label && /^Semana \d+$/.test(w.label) ? `Semana ${i + 1}` : w.label }));
    setPayload({ ...payload, duration_weeks: weeks.length, microcycles: weeks }); setSelectedWeek((prev) => Math.max(0, Math.min(prev, weeks.length - 1)));
  };

  const addDay = () => {
    if (!payload || !week) return;
    const days = week.days; const lastDay = days[days.length - 1];
    const nextWeekday = lastDay && lastDay.weekday != null ? (lastDay.weekday + 1) % 7 : days.length % 7;
    const letter = String.fromCharCode(65 + Math.min(25, days.length));
    const newDay: WorkoutDayPayload = { ...emptyDay(nextWeekday), label: letter, title: 'Novo treino', focus: '', blocks: [emptyBlock()], scheduled_date: null };
    const newIndex = days.length;
    patchWeek((w) => ({ ...w, days: [...w.days, newDay] }));
    setDayEditor({ weekIndex: currentWeek, dayIndex: newIndex, draft: JSON.parse(JSON.stringify(newDay)) as WorkoutDayPayload });
  };

  const openDay = (weekIndex: number, dayIndex: number) => {
    if (!payload) return; const day = payload.microcycles[weekIndex]?.days[dayIndex]; if (!day) return;
    setDayEditor({ weekIndex, dayIndex, draft: JSON.parse(JSON.stringify(day)) as WorkoutDayPayload });
  };

  const commitDay = () => {
    if (!dayEditor) return; const { weekIndex, dayIndex, draft } = dayEditor;
    setPayload((prev) => { if (!prev) return prev; const targetWeek = prev.microcycles[weekIndex]; if (!targetWeek) return prev; const days = [...targetWeek.days]; if (dayIndex >= days.length) return prev; days[dayIndex] = JSON.parse(JSON.stringify({ ...draft, weekday: weekdayIndexFromDate(draft.scheduled_date ?? '') ?? draft.weekday ?? null })) as WorkoutDayPayload; return { ...prev, microcycles: prev.microcycles.map((w, i) => (i === weekIndex ? { ...targetWeek, days } : w)) }; });
    setDayEditor(null);
  };

  const removeDay = (weekIndex: number, dayIndex: number) => {
    if (!payload) return; const day = payload.microcycles[weekIndex]?.days[dayIndex]; if (!day) return;
    setConfirm({ title: 'Remover dia de treino', message: `O dia "${day.label} · ${day.title}" e seus exercícios serão removidos deste planejamento.`, confirmLabel: 'Remover', action: () => { setPayload((prev) => (prev ? { ...prev, microcycles: prev.microcycles.map((w, i) => (i === weekIndex ? { ...w, days: w.days.filter((_, j) => j !== dayIndex) } : w)) } : prev)); setConfirm(null); } });
  };

  const save = async (publish: boolean) => {
    if (!payload || !program || saving) return;
    setNotice(null);
    const name = payload.name.trim();
    if (!name) { setNotice({ tone: 'error', text: 'Informe o nome do treino antes de salvar.' }); return; }
    if (publish) { const errors = validateProgramPayload({ ...payload, name }); if (errors.length) { setNotice({ tone: 'error', text: errors.slice(0, 3).join(' ') }); return; } }
    setSaving(publish ? 'publish' : 'draft');
    try {
      const clean: ProgramPayload = { ...payload, name, duration_weeks: payload.microcycles.length, change_summary: publish ? (payload.change_summary?.trim() || 'Atualização do treino') : (payload.change_summary ?? '') };
      const { error: e } = await supabase.rpc('save_workout_program', { p_program_id: program.id, p_payload: clean, p_publish: publish, p_student_id: null });
      if (e) throw e;
      await reload();
      setNotice({ tone: 'success', text: publish ? 'Versão publicada! Agora você pode atribuir o treino aos seus alunos.' : 'Rascunho salvo com sucesso.' });
    } catch (e) { setNotice({ tone: 'error', text: errorMessage(e, 'Não foi possível salvar o treino.') }); }
    finally { setSaving(null); }
  };

  const toggleAssignStudent = (studentId: string) => setAssignIds((prev) => (prev.includes(studentId) ? prev.filter((x) => x !== studentId) : [...prev, studentId]));

  const assign = async () => {
    if (!program || !publishedVersion || !user || assignBusy) return;
    setAssignNotice(null);
    if (!assignIds.length) { setAssignNotice({ tone: 'error', text: 'Selecione ao menos um aluno para receber o treino.' }); return; }
    if (assignEnd && assignStart && assignEnd < assignStart) { setAssignNotice({ tone: 'error', text: 'A validade deve ser posterior à data de início.' }); return; }
    setAssignBusy(true);
    try {
      const rows = assignIds.map((studentId) => ({ id: uuid(), program_id: program.id, program_version_id: publishedVersion.id, student_id: studentId, created_by: user.id, status: 'active', update_policy: assignPolicy, start_date: assignStart || null, end_date: assignEnd || null, notes: assignNotes.trim() || null }));
      const { error: e } = await supabase.from('training_assignments').insert(rows);
      if (e) throw e;
      setAssignNotice({ tone: 'success', text: `Treino atribuído a ${rows.length} aluno${rows.length === 1 ? '' : 's'}. O planejamento anterior foi substituído, preservando o histórico.` });
      setAssignIds([]); setAssignNotes('');
    } catch (e) { setAssignNotice({ tone: 'error', text: errorMessage(e, 'Não foi possível atribuir o treino.') }); }
    finally { setAssignBusy(false); }
  };

  if (loading) {
    return (
      <Screen>
        <Header title="Treino" onBack={() => router.back()} />
        <Skeleton height={48} radius={radius.md} /><Skeleton height={180} radius={radius.lg} /><Skeleton height={140} radius={radius.lg} />
      </Screen>
    );
  }

  if (error || !program || !payload || !version) {
    return (
      <Screen>
        <Header title="Treino" onBack={() => router.back()} />
        <Card><EmptyState icon="alert-circle-outline" title="Não foi possível abrir o treino" description={error ?? 'Treino não encontrado ou sem permissão de acesso.'} action={<Button title="Tentar novamente" variant="secondary" small onPress={() => { setLoading(true); setError(null); void reload().catch((e) => setError(errorMessage(e, 'Não foi possível carregar o treino.'))).finally(() => setLoading(false)); }} />} /></Card>
      </Screen>
    );
  }

  if (dayEditor) {
    return <DayEditorView weekNumber={dayEditor.weekIndex + 1} draft={dayEditor.draft} onChange={(next) => setDayEditor((prev) => (prev ? { ...prev, draft: next } : prev))} onDone={commitDay} exerciseName={exerciseName} catalog={catalog} editable={editable} />;
  }

  const summary = summarizeProgram(payload);
  const firstWeekDays = payload.microcycles[0]?.days.length ?? 0;
  const tabs: Array<[TabKey, string]> = [['geral', 'Geral'], ['semanas', 'Semanas'], ['publicar', 'Publicar']];
  const canSeeAssign = canAssign || Boolean(publishedVersion && students.length === 0);

  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Screen>
        <Header
          title={editable ? 'Editar treino' : 'Visualizar treino'}
          subtitle={program.name}
          onBack={() => router.back()}
          right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Badge label={program.archived_at ? 'Arquivado' : publishedVersion ? `Publicado · v${publishedVersion.version_no}` : 'Sem publicação'} tone={program.archived_at ? 'neutral' : publishedVersion ? 'success' : 'warning'} /></View>}
        />
        {!editable ? (
          <AlertBanner tone={program.archived_at ? 'info' : 'warning'}>
            {program.archived_at ? 'Este treino está arquivado e não pode ser editado nem atribuído.' : !canPrescribeTraining ? 'Modo somente leitura: para criar, editar ou publicar treinos é necessário CREF verificado e permissão de prescrição.' : 'Modo somente leitura: apenas o profissional que criou este treino pode editá-lo.'}
          </AlertBanner>
        ) : null}
        {version.status === 'draft' ? <AlertBanner tone="info">{`Editando o rascunho v${version.version_no}. Salve como rascunho ou publique uma nova versão.`}</AlertBanner> : null}

        <View style={{ flexDirection: 'row', backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 4, gap: 4 }}>
          {tabs.map(([key, label]) => (
            <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} style={{ flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: radius.sm, backgroundColor: tab === key ? t.cardBackground : 'transparent', borderWidth: 1, borderColor: tab === key ? t.border : 'transparent' }}>
              <Text style={{ fontFamily: tab === key ? FONT_NAMES.bold : FONT_NAMES.medium, fontSize: 13, color: tab === key ? t.textPrimary : t.textSecondary }}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {tab === 'geral' ? (
          <>
            <Card style={{ gap: space.md }}>
              <Field label="Nome do treino"><Input value={payload.name} editable={editable} onChangeText={(v) => patchPayload({ name: v })} placeholder="Ex.: Hipertrofia ABC — fase 1" /></Field>
              <Field label="Objetivo"><Input value={payload.objective ?? ''} editable={editable} onChangeText={(v) => patchPayload({ objective: v })} placeholder="Ex.: Hipertrofia, emagrecimento, força" /></Field>
              <Field label="Nível">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {(['beginner', 'intermediate', 'advanced'] as Difficulty[]).map((lv) => <Chip key={lv} label={DIFFICULTY_LABELS[lv]} active={payload.level === lv} disabled={!editable} onPress={() => patchPayload({ level: lv })} />)}
                </View>
              </Field>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                <NumInput label="Semanas" value={payload.duration_weeks ?? payload.microcycles.length} min={1} max={52} width={92} editable={editable} commitOnBlur onChange={changeDuration} />
                <NumInput label="Frequência / semana" value={payload.frequency_per_week ?? 3} min={1} max={7} width={120} editable={editable} onChange={(n) => patchPayload({ frequency_per_week: n })} />
                <NumInput label="Duração sessão (min)" value={payload.estimated_duration_min ?? 50} min={10} max={240} width={132} editable={editable} onChange={(n) => patchPayload({ estimated_duration_min: n })} />
              </View>
              <Field label="Descrição / orientações gerais"><Input value={payload.description ?? ''} editable={editable} onChangeText={(v) => patchPayload({ description: v })} placeholder="Orientações que o aluno verá no treino" multiline style={{ minHeight: 92, textAlignVertical: 'top' }} /></Field>
            </Card>
            <Card style={{ gap: 8 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 15, color: t.textPrimary }}>Resumo do planejamento</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>{payload.microcycles.length} semana{payload.microcycles.length === 1 ? '' : 's'} · {firstWeekDays} dia{firstWeekDays === 1 ? '' : 's'} na 1ª semana · {summary.exercises} exercício{summary.exercises === 1 ? '' : 's'} · ~{summary.duration} min/semana</Text>
              <Button title="Ir para as semanas" icon="calendar-outline" variant="secondary" small onPress={() => setTab('semanas')} />
            </Card>
          </>
        ) : null}

        {tab === 'semanas' ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
              {payload.microcycles.map((w, i) => (
                <Pressable key={w.week_number} onPress={() => setSelectedWeek(i)} accessibilityRole="button" accessibilityLabel={`Semana ${w.week_number}`} accessibilityState={{ selected: i === currentWeek }} style={{ paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, backgroundColor: i === currentWeek ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: i === currentWeek ? t.primary : t.border }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: i === currentWeek ? t.onPrimary : t.textPrimary }}>S{w.week_number} · {w.days.length}d</Text>
                </Pressable>
              ))}
              {editable ? <Pressable onPress={addWeek} accessibilityRole="button" accessibilityLabel="Adicionar semana" style={{ paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, backgroundColor: t.primaryContainer, borderWidth: 1, borderColor: t.primary }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: t.onPrimaryContainer }}>+ Semana</Text></Pressable> : null}
            </ScrollView>

            {week ? (
              <Card style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>{week.label || `Semana ${week.week_number}`}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{week.days.length} dia{week.days.length === 1 ? '' : 's'} · {week.days.reduce((sum, d) => sum + dayDurationMinutes(d), 0)} min na semana</Text>
                  </View>
                  {editable && payload.microcycles.length > 1 ? <Pressable onPress={() => setConfirm({ title: 'Remover semana', message: `A semana ${week.week_number} e todos os seus dias serão removidos deste planejamento.`, confirmLabel: 'Remover', action: () => { removeWeek(currentWeek); setConfirm(null); } })} accessibilityRole="button" accessibilityLabel={`Remover semana ${week.week_number}`} hitSlop={8}><Ionicons name="trash-outline" size={19} color={t.error} /></Pressable> : null}
                </View>
                {editable ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Semana de deload (recuperação)</Text>
                    <Pressable onPress={() => patchWeek((w) => ({ ...w, is_deload: !w.is_deload, volume_multiplier: !w.is_deload ? 0.6 : 1, intensity_multiplier: !w.is_deload ? 0.8 : 1 }))} accessibilityRole="switch" accessibilityLabel="Semana de deload" accessibilityState={{ checked: Boolean(week.is_deload) }} hitSlop={8} style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: week.is_deload ? t.primary : t.border, justifyContent: 'center', alignItems: week.is_deload ? 'flex-end' : 'flex-start' }}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: week.is_deload ? t.onPrimary : t.surfaceElevated }} /></Pressable>
                  </View>
                ) : week.is_deload ? <Badge label="Semana de deload" tone="info" /> : null}
              </Card>
            ) : null}

            {week && week.days.length === 0 ? (
              <Card><EmptyState icon="calendar-outline" title="Nenhum dia nesta semana" description={editable ? 'Adicione um dia de treino com título, data opcional, blocos e exercícios.' : 'Este planejamento ainda não tem dias nesta semana.'} action={editable ? <Button title="Adicionar dia de treino" icon="add" small onPress={addDay} /> : undefined} /></Card>
            ) : null}

            {week ? week.days.map((day, di) => {
              const exercises = day.blocks.reduce((sum, b) => sum + b.exercises.length, 0);
              const dateLabel = day.scheduled_date ? `${weekdayLabel(weekdayIndexFromDate(day.scheduled_date))}, ${day.scheduled_date.split('-').reverse().join('/')}` : day.weekday != null ? weekdayLabel(day.weekday) : 'Sem dia fixo';
              return (
                <Card key={`${week.week_number}-${di}`} style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 17, color: t.onPrimaryContainer }}>{day.label}</Text></View>
                    <Pressable style={{ flex: 1 }} onPress={() => openDay(currentWeek, di)} accessibilityRole="button" accessibilityLabel={`${editable ? 'Editar' : 'Ver'} dia ${day.label} ${day.title}`}>
                      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15.5, color: t.textPrimary }} numberOfLines={1}>{day.title}</Text>
                      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }} numberOfLines={1}>{day.focus || 'Foco não informado'}</Text>
                      <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12, color: t.textMuted, marginTop: 2 }} numberOfLines={1}>{dateLabel} · {exercises} exerc. · ~{dayDurationMinutes(day) || day.estimated_duration_min || 0} min</Text>
                    </Pressable>
                    <Pressable onPress={() => openDay(currentWeek, di)} accessibilityRole="button" accessibilityLabel={`Abrir dia ${day.label}`} hitSlop={8} style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceVariant, borderWidth: 1, borderColor: t.border }}><Ionicons name={editable ? 'create-outline' : 'eye-outline'} size={18} color={t.textPrimary} /></Pressable>
                    {editable ? <Pressable onPress={() => removeDay(currentWeek, di)} accessibilityRole="button" accessibilityLabel={`Remover dia ${day.label} ${day.title}`} hitSlop={8} style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: t.errorContainer, borderWidth: 1, borderColor: t.error }}><Ionicons name="trash-outline" size={17} color={t.onErrorContainer} /></Pressable> : null}
                  </View>
                </Card>
              );
            }) : null}

            {editable && week && week.days.length > 0 ? <Button title="Adicionar dia de treino" icon="add" variant="outline" full onPress={addDay} /> : null}
            {editable ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, lineHeight: 17, color: t.textMuted }}>Ao adicionar uma nova semana, os dias da semana anterior são copiados como ponto de partida. Você pode editar ou remover cada dia.</Text> : null}
          </>
        ) : null}

        {tab === 'publicar' ? (
          <>
            <Card style={{ gap: 10 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Resumo da versão {version.version_no}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Badge label={payload.microcycles.length === 1 ? '1 semana' : `${payload.microcycles.length} semanas`} tone="neutral" />
                <Badge label={`${firstWeekDays} dia${firstWeekDays === 1 ? '' : 's'} na 1ª semana`} tone="neutral" />
                <Badge label={`${summary.exercises} exercício${summary.exercises === 1 ? '' : 's'}`} tone="neutral" />
                <Badge label={`~${summary.duration} min/semana`} tone="neutral" />
              </View>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>{version.status === 'draft' ? `Rascunho v${version.version_no}${publishedVersion ? ` · versão publicada atual: v${publishedVersion.version_no}` : ' · nenhuma versão publicada ainda'}.` : `Versão publicada v${version.version_no}. Edite e salve para gerar um novo rascunho.`}</Text>
            </Card>

            {editable ? (
              <Card style={{ gap: 12 }}>
                <Field label="Resumo da alteração (opcional)" hint="Aparece no histórico de versões do treino."><Input value={payload.change_summary ?? ''} onChangeText={(v) => patchPayload({ change_summary: v })} placeholder="Ex.: Ajuste de cargas e novo dia de core" /></Field>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Button title="Salvar rascunho" icon="save-outline" variant="secondary" loading={saving === 'draft'} disabled={saving !== null} style={{ flex: 1 }} onPress={() => void save(false)} />
                  <Button title="Publicar versão" icon="cloud-upload-outline" loading={saving === 'publish'} disabled={saving !== null} style={{ flex: 1 }} onPress={() => void save(true)} />
                </View>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, lineHeight: 17, color: t.textMuted }}>Salvar rascunho mantém as alterações só para você. Publicar cria uma nova versão e permite atribuir aos alunos — quem já usa a versão anterior só muda conforme a política escolhida na atribuição.</Text>
              </Card>
            ) : null}

            {versions.length > 0 ? (
              <Card style={{ gap: 8 }}>
                <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 15, color: t.textPrimary }}>Histórico de versões</Text>
                {versions.map((v) => (
                  <View key={v.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: t.textPrimary, width: 34 }}>v{v.version_no}</Text>
                    <Badge label={v.status === 'published' ? 'Publicada' : v.status === 'draft' ? 'Rascunho' : 'Anterior'} tone={v.status === 'published' ? 'success' : v.status === 'draft' ? 'info' : 'neutral'} />
                    <Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }} numberOfLines={1}>{v.change_summary || 'Sem descrição'}</Text>
                  </View>
                ))}
              </Card>
            ) : null}

            {canSeeAssign ? (
              <Card style={{ gap: 12 }}>
                <View style={{ gap: 4 }}>
                  <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Atribuir aos alunos</Text>
                  <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>{publishedVersion ? `O treino publicado (v${publishedVersion.version_no}) ficará disponível em Meu Treino dos alunos selecionados a partir da data de início.` : 'Publique uma versão do treino antes de atribuí-lo aos alunos.'}</Text>
                </View>
                {!publishedVersion ? <AlertBanner tone="warning">Nenhuma versão publicada ainda. Vá em "Publicar versão" para liberar o treino.</AlertBanner> : null}
                {assignNotice ? <AlertBanner tone={assignNotice.tone}>{assignNotice.text}</AlertBanner> : null}
                {publishedVersion ? (
                  <>
                    <Field label={`Alunos vinculados (${assignIds.length} selecionado${assignIds.length === 1 ? '' : 's'})`} hint="Somente alunos vinculados a você podem receber o treino.">
                      {students.length === 0 ? <AlertBanner tone="warning">Você ainda não tem alunos vinculados. Gere um código de acesso para o aluno resgatar e ficar vinculado a você.</AlertBanner> : (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {students.map((s) => <Chip key={s.id} label={s.full_name} active={assignIds.includes(s.id)} disabled={!canAssign} onPress={() => toggleAssignStudent(s.id)} />)}
                        </View>
                      )}
                    </Field>
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                      <View style={{ flex: 1, minWidth: 140 }}><Field label="Início"><Input value={assignStart} onChangeText={setAssignStart} placeholder="AAAA-MM-DD" maxLength={10} /></Field></View>
                      <View style={{ flex: 1, minWidth: 140 }}><Field label="Validade (opcional)"><Input value={assignEnd} onChangeText={setAssignEnd} placeholder="AAAA-MM-DD" maxLength={10} /></Field></View>
                    </View>
                    <Field label="Quando o treino for atualizado">
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <Chip label="Aplicar imediatamente" active={assignPolicy === 'immediate'} onPress={() => setAssignPolicy('immediate')} />
                        <Chip label="Pedir confirmação ao aluno" active={assignPolicy === 'confirm'} onPress={() => setAssignPolicy('confirm')} />
                      </View>
                    </Field>
                    <Field label="Observações do treinador (visíveis ao aluno)"><Input value={assignNotes} onChangeText={setAssignNotes} placeholder="Ex.: manter cadência controlada e avisar em caso de dor." multiline style={{ minHeight: 70, textAlignVertical: 'top' }} /></Field>
                    <Button title={`Atribuir a ${assignIds.length || 0} aluno${assignIds.length === 1 ? '' : 's'}`} icon="send-outline" full loading={assignBusy} disabled={!canAssign || assignBusy} onPress={() => void assign()} />
                  </>
                ) : null}
              </Card>
            ) : null}
          </>
        ) : null}
      </Screen>

      {notice ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space['2xl'] }}>
          <AlertBanner tone={notice.tone}>{notice.text}</AlertBanner>
        </View>
      ) : null}
      <ConfirmBar visible={confirm !== null} title={confirm?.title ?? ''} message={confirm?.message ?? ''} confirmLabel={confirm?.confirmLabel ?? 'Confirmar'} onConfirm={() => confirm?.action()} onCancel={() => setConfirm(null)} />
    </View>
  );
}
