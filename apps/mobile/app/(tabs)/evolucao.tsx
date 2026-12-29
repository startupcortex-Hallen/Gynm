import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Image, Platform, Pressable, Text, View, type ScrollViewInstance } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Field, Input, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { LineChart, type LineChartPoint } from '@/components/line-chart';
import {
  BODY_FAT_METHODS, CARDIO_MODALITIES, EVOLUTION_CHART_METRICS, EVOLUTION_EXTRA_MEASURES, EVOLUTION_MEASURE_FIELDS, EVOLUTION_PERIODS, GOAL_METRIC_OPTIONS, PHOTO_POSES,
  calcBmi, canUseFeature, currentPhase, deltaLabel, estimatedCalories, filterMeasurementsByPeriod, formatDate, formatDuration, formatKg, formatNumber, goalStatusLabel, measurementMetric,
  modalityLabel, modalityMet, phaseAtDate, phaseStatusLabel, phaseTypeLabel,
  type EvolutionSource, type GoalStatus, type PhaseStatus, type PhaseType,
} from '@vetor/core';
import { isoToday, uuid } from '@/lib/helpers';
import { supabase, uploadToBucket } from '@/lib/supabase';
import { useEntitlements } from '@/lib/use-entitlements';

interface Measurement {
  id: string; measured_at: string; assessed_at: string | null; source: EvolutionSource; status: string; professional_name: string | null;
  weight_kg: number | null; height_cm: number | null; objective: string | null; notes: string | null;
  body_fat_pct: number | null; body_fat_method: string | null; fat_mass_kg: number | null; lean_mass_kg: number | null; muscle_mass_kg: number | null; body_water_pct: number | null;
  chest_cm: number | null; waist_cm: number | null; abdomen_cm: number | null; hip_cm: number | null;
  arm_right_cm: number | null; arm_left_cm: number | null; forearm_right_cm: number | null; forearm_left_cm: number | null;
  thigh_right_cm: number | null; thigh_left_cm: number | null; calf_right_cm: number | null; calf_left_cm: number | null;
  neck_cm: number | null; shoulder_cm: number | null;
  equipment_used: string | null; technical_notes: string | null; extra_measures: Record<string, number | string> | null;
}
interface Phase { id: string; name: string; phase_type: PhaseType; start_date: string; expected_end_date: string | null; end_date: string | null; initial_weight_kg: number | null; reference_weight_kg: number | null; target_weight_kg: number | null; goals: string | null; notes: string | null; status: PhaseStatus; }
interface Goal { id: string; metric: string; label: string; unit: string | null; initial_value: number | null; target_value: number; start_date: string; due_date: string | null; status: GoalStatus; notes: string | null; }
interface GoalUpdate { id: string; goal_id: string; value: number; note: string | null; recorded_at: string; }
interface PR { id: string; record_type: string; value: number; achieved_at: string; exercise?: { name: string } | null; }
interface Cardio { id: string; modality: string; duration_sec: number; performed_at: string; calories_est: number | null; distance_m: number | null; intensity_zone: string | null; }
interface SessionRow { id: string; started_at: string; active_seconds: number; }
interface ProgressPhoto { id: string; storage_path: string; taken_at: string; pose: string | null; notes: string | null; assessment_id: string | null; created_at: string; url?: string | null; }

type NumericFieldKey = 'weight_kg' | 'height_cm' | 'body_fat_pct' | 'fat_mass_kg' | 'lean_mass_kg' | 'muscle_mass_kg' | 'body_water_pct' | 'chest_cm' | 'waist_cm' | 'abdomen_cm' | 'hip_cm' | 'arm_right_cm' | 'arm_left_cm' | 'forearm_right_cm' | 'forearm_left_cm' | 'thigh_right_cm' | 'thigh_left_cm' | 'calf_right_cm' | 'calf_left_cm' | 'neck_cm' | 'shoulder_cm';

const EMPTY_FORM: Record<string, string> = {
  measured_at: '', weight_kg: '', height_cm: '', objective: '', notes: '', body_fat_pct: '', body_fat_method: '', fat_mass_kg: '', lean_mass_kg: '', muscle_mass_kg: '', body_water_pct: '',
  chest_cm: '', waist_cm: '', abdomen_cm: '', hip_cm: '', arm_right_cm: '', arm_left_cm: '', forearm_right_cm: '', forearm_left_cm: '',
  thigh_right_cm: '', thigh_left_cm: '', calf_right_cm: '', calf_left_cm: '', neck_cm: '', shoulder_cm: '', equipment_used: '', technical_notes: '',
};

const MEASURE_GROUPS: Array<{ title: string; fields: typeof EVOLUTION_MEASURE_FIELDS }> = [
  { title: 'Membros superiores', fields: EVOLUTION_MEASURE_FIELDS.filter((f) => f.group === 'upper') },
  { title: 'Tronco', fields: EVOLUTION_MEASURE_FIELDS.filter((f) => f.group === 'torso') },
  { title: 'Membros inferiores', fields: EVOLUTION_MEASURE_FIELDS.filter((f) => f.group === 'lower') },
];

function num(value: string): number | null {
  const parsed = Number(value.replace(',', '.'));
  return value.trim() && Number.isFinite(parsed) ? parsed : null;
}

function assessmentDate(m: Pick<Measurement, 'assessed_at' | 'measured_at'>): string {
  return m.assessed_at ?? m.measured_at;
}

function sourceLabel(m: Pick<Measurement, 'source' | 'professional_name'>): string {
  if (m.source === 'professional') return m.professional_name ? `Profissional: ${m.professional_name}` : 'Avaliação profissional';
  return 'Informado pelo aluno';
}

function phaseTone(status: string): 'primary' | 'success' | 'warning' | 'neutral' {
  if (status === 'active') return 'primary';
  if (status === 'completed') return 'success';
  if (status === 'planned') return 'warning';
  return 'neutral';
}

function goalTone(status: string): 'primary' | 'success' | 'warning' | 'error' | 'neutral' {
  if (status === 'active') return 'primary';
  if (status === 'achieved') return 'success';
  if (status === 'missed') return 'warning';
  if (status === 'cancelled') return 'neutral';
  return 'neutral';
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { tokens: t } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ paddingHorizontal: 12, paddingVertical: 7, minHeight: 34, borderRadius: 99, backgroundColor: active ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: active ? t.primary : t.border, justifyContent: 'center' }}>
      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: active ? t.onPrimary : t.textSecondary }}>{label}</Text>
    </Pressable>
  );
}

function SummaryStat({ icon, label, value, tone }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string; tone: string }) {
  const { tokens: t } = useTheme();
  return (
    <Card style={{ flex: 1, padding: 13, gap: 3 }}>
      <Ionicons name={icon} size={18} color={tone} />
      <Text numberOfLines={1} style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 18, color: t.textPrimary }}>{value}</Text>
      <Text numberOfLines={2} style={{ fontFamily: FONT_NAMES.bold, fontSize: 9.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</Text>
    </Card>
  );
}

export default function EvolutionScreen() {
  const { user, profile } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const { entitlements } = useEntitlements();
  const canWrite = !entitlements || canUseFeature(entitlements, 'evolution');
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]); const [phases, setPhases] = useState<Phase[]>([]); const [goals, setGoals] = useState<Goal[]>([]); const [goalUpdates, setGoalUpdates] = useState<GoalUpdate[]>([]);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]); const [prs, setPrs] = useState<PR[]>([]); const [cardio, setCardio] = useState<Cardio[]>([]); const [sessions, setSessions] = useState<SessionRow[]>([]);

  const [panel, setPanel] = useState<'none' | 'assessment' | 'cardio'>('none'); const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Record<string, string>>(EMPTY_FORM); const [extraRows, setExtraRows] = useState<Array<{ name: string; value: string }>>([]);
  const [formSection, setFormSection] = useState<'general' | 'measures' | 'composition'>('general');
  const [c, setC] = useState({ modality: 'treadmill', duration_min: '20', distance_km: '', avg_hr: '', intensity: 'Z2', notes: '' });

  const [photoPose, setPhotoPose] = useState<string>('Frontal'); const [photoAssessmentId, setPhotoAssessmentId] = useState<string>(''); const [photoDate, setPhotoDate] = useState<string>(isoToday()); const [photoBusy, setPhotoBusy] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const [chartMetric, setChartMetric] = useState('weight_kg'); const [chartPeriod, setChartPeriod] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadPhotos = useCallback(async () => {
    if (!user) return;
    const { data, error: e } = await supabase.from('progress_photos').select('id, storage_path, taken_at, pose, notes, assessment_id, created_at').eq('student_id', user.id).order('taken_at', { ascending: false }).limit(60);
    if (e) return;
    const rows = (data ?? []) as ProgressPhoto[];
    const signed = await Promise.all(rows.map(async (p) => ({ ...p, url: (await supabase.storage.from('progress-photos').createSignedUrl(p.storage_path, 3600)).data?.signedUrl ?? null })));
    setPhotos(signed);
  }, [user]);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    const [mRes, pRes, gRes, uRes, prRes, cRes, sRes] = await Promise.all([
      supabase.from('body_measurements').select('*').eq('student_id', user.id).order('measured_at', { ascending: false }).order('assessed_at', { ascending: false }).limit(180),
      supabase.from('training_phases').select('*').eq('student_id', user.id).order('start_date', { ascending: false }),
      supabase.from('evolution_goals').select('*').eq('student_id', user.id).order('created_at', { ascending: false }),
      supabase.from('evolution_goal_updates').select('id, goal_id, value, note, recorded_at').eq('student_id', user.id).order('recorded_at', { ascending: false }).limit(120),
      supabase.from('personal_records').select('id, record_type, value, achieved_at, exercise:exercises!personal_records_exercise_id_fkey(name)').eq('student_id', user.id).eq('is_current', true).order('achieved_at', { ascending: false }).limit(24),
      supabase.from('cardio_sessions').select('id, modality, duration_sec, performed_at, calories_est, distance_m, intensity_zone').eq('student_id', user.id).order('performed_at', { ascending: false }).limit(24),
      supabase.from('workout_sessions').select('id, started_at, active_seconds').eq('student_id', user.id).eq('status', 'completed').order('started_at', { ascending: false }).limit(60),
    ]);
    setMeasurements((mRes.data ?? []) as Measurement[]); setPhases((pRes.data ?? []) as Phase[]); setGoals((gRes.data ?? []) as Goal[]); setGoalUpdates((uRes.data ?? []) as GoalUpdate[]);
    setPrs((prRes.data ?? []) as unknown as PR[]); setCardio((cRes.data ?? []) as Cardio[]); setSessions((sRes.data ?? []) as SessionRow[]);
    setLoading(false);
    await loadPhotos();
  }, [user, loadPhotos]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const openAssessment = () => {
    if (!canWrite) { setError('Seu plano atual não inclui o registro de novos dados de evolução. Assine um plano com Evolução para registrar; o histórico continua visível.'); return; }
    setPanel('assessment'); setFormSection('general'); setForm({ ...EMPTY_FORM, measured_at: isoToday(), height_cm: profile?.height_cm ? String(profile.height_cm) : '' }); setExtraRows([]); setError(null);
    setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 60);
  };

  const setField = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const saveAssessment = async () => {
    if (!canWrite) { setError('Seu plano atual não inclui o registro de novos dados de evolução.'); return; }
    if (!user) return;
    const measuredAt = form.measured_at.trim() || isoToday();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(measuredAt)) { setError('Informe a data no formato AAAA-MM-DD.'); return; }
    const weight = num(form.weight_kg);
    if (form.weight_kg.trim() && (weight == null || weight <= 20 || weight >= 400)) { setError('Informe um peso válido em kg (entre 20 e 400).'); return; }
    const height = num(form.height_cm);
    if (form.height_cm.trim() && (height == null || height <= 50 || height >= 260)) { setError('Informe uma altura válida em cm (entre 50 e 260).'); return; }
    const bodyFat = num(form.body_fat_pct);
    if (form.body_fat_pct.trim() && (bodyFat == null || bodyFat < 2 || bodyFat > 70)) { setError('O percentual de gordura deve ficar entre 2% e 70%.'); return; }
    const numericKeys = Object.keys(EMPTY_FORM).filter((key) => !['measured_at', 'objective', 'notes', 'body_fat_method', 'equipment_used', 'technical_notes'].includes(key)) as NumericFieldKey[];
    const values: Partial<Record<NumericFieldKey, number | null>> = {};
    for (const key of numericKeys) {
      const raw = form[key] ?? '';
      const parsed = num(raw);
      if (raw.trim() && (parsed == null || parsed < 0 || parsed > 500)) { setError('Revise os valores numéricos das medidas. Use apenas números positivos.'); return; }
      values[key] = parsed;
    }
    const extra: Record<string, number | string> = {};
    for (const row of extraRows) {
      const name = row.name.trim(); if (!name) continue;
      extra[name] = num(row.value) ?? row.value.trim();
    }
    setBusy(true); setError(null);
    try {
      const { error: e } = await supabase.from('body_measurements').insert({
        student_id: user.id, client_uuid: uuid(), measured_at: measuredAt, assessed_at: new Date().toISOString(), source: 'student', status: 'final',
        ...values, objective: form.objective.trim() || null, notes: form.notes.trim() || null, body_fat_method: form.body_fat_method.trim() || null,
        equipment_used: form.equipment_used.trim() || null, technical_notes: form.technical_notes.trim() || null, extra_measures: extra,
      });
      if (e) { setError('Não foi possível salvar sua avaliação. Verifique os valores e tente novamente.'); return; }
      setForm(EMPTY_FORM); setExtraRows([]); setPanel('none');
      await load();
      Alert.alert('Avaliação registrada', 'Um novo registro foi adicionado ao seu histórico. As avaliações anteriores foram preservadas.');
    } catch {
      setError('Não foi possível salvar sua avaliação. Verifique sua conexão e tente novamente.');
    } finally { setBusy(false); }
  };

  const saveCardio = async () => {
    if (!canWrite) { setError('Seu plano atual não inclui o registro de novos dados de evolução.'); return; }
    if (!user) return; const minutes = num(c.duration_min); if (!minutes || minutes <= 0 || minutes > 600) { setError('Informe a duração do cardio em minutos.'); return; }
    setBusy(true); setError(null); const weight = measurements.find((x) => x.weight_kg)?.weight_kg ?? 70; const hr = num(c.avg_hr);
    const age = profile?.birth_date ? new Date().getFullYear() - new Date(profile.birth_date).getFullYear() : 30; const maxHr = 208 - 0.7 * age;
    const zone = hr ? (hr >= 0.9 * maxHr ? 'Z5' : hr >= 0.8 * maxHr ? 'Z4' : hr >= 0.7 * maxHr ? 'Z3' : hr >= 0.6 * maxHr ? 'Z2' : 'Z1') : c.intensity;
    try {
      const { error: e } = await supabase.from('cardio_sessions').insert({ student_id: user.id, client_uuid: uuid(), modality: c.modality, duration_sec: Math.round(minutes * 60), distance_m: c.distance_km.trim() && num(c.distance_km) != null ? Number(num(c.distance_km)) * 1000 : null, avg_hr: hr, calories_est: estimatedCalories(modalityMet(c.modality), Number(weight), minutes), intensity_zone: zone, notes: c.notes.trim() || null, performed_at: new Date().toISOString() });
      if (e) { setError('Não foi possível registrar o cardio agora.'); return; }
      setC({ modality: 'treadmill', duration_min: '20', distance_km: '', avg_hr: '', intensity: 'Z2', notes: '' }); setPanel('none'); await load();
    } catch { setError('Não foi possível registrar o cardio agora.'); } finally { setBusy(false); }
  };

  const addPhoto = async () => {
    if (!canWrite) { Alert.alert('Evolução', 'Seu plano atual não inclui o registro de novos dados de evolução.'); return; }
    if (!user || photoBusy) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permissão necessária', 'Autorize o acesso às fotos para enviar uma imagem privada de evolução.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.82, allowsEditing: false });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setPhotoBusy(true);
    try {
      const mime = asset.mimeType ?? 'image/jpeg'; const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${user.id}/${uuid()}.${ext}`;
      await uploadToBucket('progress-photos', path, asset.uri, mime);
      const { error: e } = await supabase.from('progress_photos').insert({ student_id: user.id, storage_path: path, taken_at: photoDate || isoToday(), pose: photoPose, notes: null, assessment_id: photoAssessmentId || null, uploaded_by: user.id });
      if (e) { await supabase.storage.from('progress-photos').remove([path]).catch(() => undefined); throw e; }
      await loadPhotos(); Alert.alert('Foto privada adicionada', 'A foto foi vinculada à avaliação selecionada e armazenada no seu bucket privado. As fotos anteriores foram preservadas.');
    } catch { Alert.alert('Não foi possível enviar a foto', 'Verifique sua conexão e tente novamente. Nenhuma imagem pública foi criada.'); }
    finally { setPhotoBusy(false); }
  };

  const removePhoto = async (photo: ProgressPhoto) => {
    const remove = async () => {
      await supabase.storage.from('progress-photos').remove([photo.storage_path]);
      const { error: e } = await supabase.from('progress_photos').delete().eq('id', photo.id);
      if (e) { Alert.alert('Não foi possível excluir', 'Tente novamente.'); return; }
      setCompareIds((prev) => prev.filter((id) => id !== photo.id));
      await loadPhotos();
    };
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Excluir foto privada? Esta foto será removida definitivamente do seu espaço privado.')) await remove();
      return;
    }
    Alert.alert('Excluir foto privada', 'Esta foto será removida definitivamente do seu espaço privado.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => { void remove(); } }]);
  };

  const toggleCompare = (photo: ProgressPhoto) => {
    setCompareIds((prev) => {
      if (prev.includes(photo.id)) return prev.filter((id) => id !== photo.id);
      if (prev.length >= 2) return [prev[1], photo.id];
      return [...prev, photo.id];
    });
  };

  const sortedAsc = useMemo(() => [...measurements].sort((a, b) => assessmentDate(a).localeCompare(assessmentDate(b))), [measurements]);
  const latest = measurements[0] ?? null;
  const previousWithWeight = measurements.slice(1).find((m) => m.weight_kg != null) ?? null;
  const weightDelta = latest?.weight_kg != null && previousWithWeight?.weight_kg != null ? deltaLabel(latest.weight_kg, previousWithWeight.weight_kg, 'kg') : null;
  const latestHeight = measurements.find((m) => m.height_cm != null)?.height_cm ?? profile?.height_cm ?? null;
  const bmi = calcBmi(latest?.weight_kg, latestHeight);
  const activePhase = currentPhase(phases);
  const totalMinutes = Math.round(cardio.reduce((s, x) => s + x.duration_sec, 0) / 60);
  const totalSessions = sessions.length;

  const chartMetricDef = EVOLUTION_CHART_METRICS.find((m) => m.key === chartMetric) ?? EVOLUTION_CHART_METRICS[0];
  const chartPoints = useMemo<LineChartPoint[]>(() => filterMeasurementsByPeriod(sortedAsc, chartPeriod)
    .map((m) => ({ date: m.measured_at, value: measurementMetric(m as unknown as Record<string, unknown>, chartMetricDef.key) }))
    .filter((p): p is { date: string; value: number } => p.value != null), [sortedAsc, chartPeriod, chartMetricDef.key]);
  const chartDelta = chartPoints.length > 1 ? deltaLabel(chartPoints[chartPoints.length - 1].value, chartPoints[0].value, chartMetricDef.unit) : null;

  const latestMetricValue = (metric: string): number | null => {
    for (const m of measurements) {
      if (metric === 'custom') return null;
      const value = measurementMetric(m as unknown as Record<string, unknown>, metric);
      if (value != null) return value;
    }
    return null;
  };

  const photosByAssessment = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of photos) if (p.assessment_id) map.set(p.assessment_id, (map.get(p.assessment_id) ?? 0) + 1);
    return map;
  }, [photos]);

  const comparePhotos = compareIds.map((id) => photos.find((p) => p.id === id)).filter((p): p is ProgressPhoto => Boolean(p));
  const compareReady = comparePhotos.length === 2 && comparePhotos[0].pose === comparePhotos[1].pose;

  if (loading) return <Screen><Skeleton height={130} radius={radius.lg} /><Skeleton height={160} radius={radius.lg} /><Skeleton height={120} radius={radius.lg} /></Screen>;

  const liveBmi = calcBmi(num(form.weight_kg), num(form.height_cm));

  return (
    <Screen scrollRef={scrollRef}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary, letterSpacing: -0.6 }}>Minha Evolução</Text>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary, marginTop: 2 }}>Avaliações, medidas, fases, metas e fotos privadas</Text>
        </View>
        <Pressable onPress={openAssessment} accessibilityRole="button" accessibilityLabel="Nova avaliação corporal" style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: t.primary, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="add" size={22} color={t.onPrimary} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: t.onPrimary }}>Avaliação</Text>
        </Pressable>
      </View>

      {!canWrite ? <Card style={{ gap: 10 }}><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, lineHeight: 19 }}>Seu plano atual não inclui o registro de novos dados de evolução. O histórico continua visível; para voltar a registrar, escolha um plano com Evolução.</Text><Button title="Ver planos" variant="secondary" small icon="card-outline" onPress={() => router.push('/assinatura')} /></Card> : null}
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}

      {panel === 'assessment' ? (
        <Card style={{ gap: 12, borderColor: t.primary }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>Nova avaliação corporal</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>Registro do aluno — salvo como uma nova data no histórico</Text></View>
            <Pressable onPress={() => setPanel('none')} accessibilityRole="button" accessibilityLabel="Fechar formulário" style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={18} color={t.textPrimary} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Chip label="Dados gerais" active={formSection === 'general'} onPress={() => setFormSection('general')} />
            <Chip label="Medidas" active={formSection === 'measures'} onPress={() => setFormSection('measures')} />
            <Chip label="Composição" active={formSection === 'composition'} onPress={() => setFormSection('composition')} />
          </View>

          {formSection === 'general' ? (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Data"><Input value={form.measured_at} onChangeText={(v) => setField('measured_at', v)} placeholder="AAAA-MM-DD" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Peso (kg)"><Input value={form.weight_kg} onChangeText={(v) => setField('weight_kg', v)} keyboardType="decimal-pad" placeholder="72,5" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Altura (cm)"><Input value={form.height_cm} onChangeText={(v) => setField('height_cm', v)} keyboardType="decimal-pad" placeholder="175" /></Field></View>
              </View>
              {liveBmi != null ? <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12.5, color: t.textSecondary }}>IMC calculado: {formatNumber(liveBmi, 1)} kg/m² — indicador geral, não mede gordura corporal.</Text> : null}
              <Field label="Objetivo atual"><Input value={form.objective} onChangeText={(v) => setField('objective', v)} placeholder="Ex.: ganho de massa, redução de gordura…" /></Field>
              <Field label="Observações"><Input value={form.notes} onChangeText={(v) => setField('notes', v)} placeholder="Como você se sentiu, rotina, sono…" /></Field>
              <Button title="Continuar para medidas" icon="resize-outline" onPress={() => setFormSection('measures')} full />
            </View>
          ) : null}

          {formSection === 'measures' ? (
            <View style={{ gap: 12 }}>
              {MEASURE_GROUPS.map((group) => (
                <View key={group.title} style={{ gap: 8 }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>{group.title} (cm)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {group.fields.map((f) => (
                      <View key={f.key} style={{ width: '48%' }}><Field label={f.label}><Input value={form[f.key] ?? ''} onChangeText={(v) => setField(f.key, v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
                    ))}
                  </View>
                </View>
              ))}
              <View style={{ gap: 8 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Outras medidas (cm)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {EVOLUTION_EXTRA_MEASURES.map((f) => (
                    <View key={f.key} style={{ width: '48%' }}><Field label={f.label}><Input value={form[f.key] ?? ''} onChangeText={(v) => setField(f.key, v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
                  ))}
                </View>
                {extraRows.map((row, index) => (
                  <View key={index} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                    <View style={{ flex: 1.2 }}><Field label="Medida adicional"><Input value={row.name} onChangeText={(v) => setExtraRows((prev) => prev.map((r, i) => i === index ? { ...r, name: v } : r))} placeholder="Ex.: punho" /></Field></View>
                    <View style={{ flex: 1 }}><Field label="Valor (cm)"><Input value={row.value} onChangeText={(v) => setExtraRows((prev) => prev.map((r, i) => i === index ? { ...r, value: v } : r))} keyboardType="decimal-pad" placeholder="—" /></Field></View>
                    <Pressable onPress={() => setExtraRows((prev) => prev.filter((_, i) => i !== index))} accessibilityRole="button" accessibilityLabel="Remover medida adicional" style={{ width: 44, height: 48, borderRadius: 12, backgroundColor: t.errorContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={17} color={t.onErrorContainer} /></Pressable>
                  </View>
                ))}
                <Button title="Adicionar medida extra" variant="secondary" small icon="add-circle-outline" onPress={() => setExtraRows((prev) => [...prev, { name: '', value: '' }])} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Voltar" variant="secondary" small onPress={() => setFormSection('general')} />
                <Button title="Continuar para composição" icon="analytics-outline" small onPress={() => setFormSection('composition')} style={{ flex: 1 }} />
              </View>
            </View>
          ) : null}

          {formSection === 'composition' ? (
            <View style={{ gap: 10 }}>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted, lineHeight: 17 }}>Preencha apenas o que foi medido ou estimado com método adequado. Valores de composição não são calculados automaticamente pelo app.</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Gordura (%)"><Input value={form.body_fat_pct} onChangeText={(v) => setField('body_fat_pct', v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Massa gorda (kg)"><Input value={form.fat_mass_kg} onChangeText={(v) => setField('fat_mass_kg', v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Massa magra (kg)"><Input value={form.lean_mass_kg} onChangeText={(v) => setField('lean_mass_kg', v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Massa muscular (kg)"><Input value={form.muscle_mass_kg} onChangeText={(v) => setField('muscle_mass_kg', v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Água corporal (%)"><Input value={form.body_water_pct} onChangeText={(v) => setField('body_water_pct', v)} keyboardType="decimal-pad" placeholder="—" /></Field></View>
              </View>
              <Field label="Método de avaliação">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {BODY_FAT_METHODS.map((method) => <Chip key={method} label={method} active={form.body_fat_method === method} onPress={() => setField('body_fat_method', form.body_fat_method === method ? '' : method)} />)}
                </View>
              </Field>
              <Field label="Equipamento utilizado (opcional)"><Input value={form.equipment_used} onChangeText={(v) => setField('equipment_used', v)} placeholder="Ex.: adipômetro científico, bioimpedância…" /></Field>
              <Field label="Observações técnicas"><Input value={form.technical_notes} onChangeText={(v) => setField('technical_notes', v)} placeholder="Condições da medição, jejum, etc." /></Field>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Voltar" variant="secondary" small onPress={() => setFormSection('measures')} />
                <Button title="Salvar avaliação" icon="checkmark-circle-outline" onPress={() => void saveAssessment()} loading={busy} style={{ flex: 1 }} />
              </View>
            </View>
          ) : null}
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, lineHeight: 17 }}>Cada avaliação é salva como um registro independente com data e hora. Avaliações anteriores nunca são substituídas. O IMC é apenas um indicador e não substitui avaliação profissional.</Text>
        </Card>
      ) : null}

      <Card style={{ gap: 14, borderColor: t.primary }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>Resumo atual</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 4 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 34, lineHeight: 38, color: t.textPrimary }}>{latest?.weight_kg != null ? formatNumber(latest.weight_kg, 1) : '—'}</Text>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textSecondary, marginBottom: 5 }}>kg</Text>
              {weightDelta ? <Badge label={weightDelta} tone="info" /> : null}
            </View>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{latest ? `Última avaliação: ${formatDate(assessmentDate(latest))}${latest.assessed_at ? ` · ${formatDate(latest.assessed_at, { hour: '2-digit', minute: '2-digit' })}` : ''}` : 'Nenhuma avaliação registrada ainda'}</Text>
          </View>
          <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="scale-outline" size={25} color={t.onPrimaryContainer} /></View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {activePhase ? <Badge label={`Fase: ${activePhase.name} · ${phaseTypeLabel(activePhase.phase_type)}`} tone="primary" /> : <Badge label="Sem fase ativa" tone="neutral" />}
          {bmi != null ? <Badge label={`IMC ${formatNumber(bmi, 1)}`} tone="info" /> : null}
          {latest?.objective ? <Badge label={latest.objective} tone="neutral" /> : null}
          <Badge label={latest?.source === 'professional' ? 'Última: profissional' : latest ? 'Última: aluno' : 'Histórico vazio'} tone={latest?.source === 'professional' ? 'success' : 'neutral'} />
        </View>
        {latest ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {latest.waist_cm != null ? <Badge label={`Cintura ${formatNumber(latest.waist_cm, 1)} cm`} tone="neutral" /> : null}
            {latest.abdomen_cm != null ? <Badge label={`Abdômen ${formatNumber(latest.abdomen_cm, 1)} cm`} tone="neutral" /> : null}
            {latest.body_fat_pct != null ? <Badge label={`Gordura ${formatNumber(latest.body_fat_pct, 1)}%`} tone="warning" /> : null}
            {latest.muscle_mass_kg != null ? <Badge label={`Músculo ${formatNumber(latest.muscle_mass_kg, 1)} kg`} tone="success" /> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Registrar medidas" icon="add" onPress={openAssessment} style={{ flex: 1 }} small />
          <Button title="Registrar cardio" icon="heart-outline" variant="secondary" onPress={() => { setPanel(panel === 'cardio' ? 'none' : 'cardio'); setError(null); if (panel !== 'cardio') { setC({ modality: 'treadmill', duration_min: '20', distance_km: '', avg_hr: '', intensity: 'Z2', notes: '' }); setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80); } }} small />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <SummaryStat icon="barbell-outline" label="Treinos concluídos" value={String(totalSessions)} tone={t.primary} />
        <SummaryStat icon="trophy-outline" label="Recordes atuais" value={String(prs.length)} tone={t.tertiary} />
        <SummaryStat icon="heart-outline" label="Min. de cardio" value={String(totalMinutes)} tone={t.info} />
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Gráficos de evolução" />
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {EVOLUTION_CHART_METRICS.map((m) => <Chip key={m.key} label={m.label} active={chartMetric === m.key} onPress={() => setChartMetric(m.key)} />)}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {EVOLUTION_PERIODS.map((p) => <Chip key={p.value} label={p.label} active={chartPeriod === p.value} onPress={() => setChartPeriod(p.value)} />)}
          </View>
          {chartPoints.length >= 2 ? (
            <>
              <LineChart points={chartPoints} unit={chartMetricDef.unit} color={t.primary} accessibilityLabel={`Gráfico de ${chartMetricDef.label}`} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Badge label={`${chartPoints.length} avaliações no período`} tone="neutral" />
                <Badge label={`Início ${formatNumber(chartPoints[0].value, 1)} ${chartMetricDef.unit}`} tone="info" />
                <Badge label={`Atual ${formatNumber(chartPoints[chartPoints.length - 1].value, 1)} ${chartMetricDef.unit}`} tone="primary" />
                {chartDelta ? <Badge label={`Variação ${chartDelta}`} tone="neutral" /> : null}
              </View>
            </>
          ) : (
            <EmptyState icon="analytics-outline" title="Sem dados suficientes" description={`Não há avaliações suficientes com ${chartMetricDef.label.toLowerCase()} nesse período para gerar o gráfico. Registre pelo menos duas avaliações com esse dado.`} />
          )}
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, lineHeight: 17 }}>Os gráficos usam apenas os valores registrados nas suas avaliações. Datas sem medição não são preenchidas com zero.</Text>
        </Card>
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title={`Linha do tempo (${measurements.length})`} />
        {measurements.length === 0 ? <Card><EmptyState icon="resize-outline" title="Nenhuma avaliação registrada" description="Registre sua primeira avaliação corporal para começar o histórico com data, medidas e composição." action={<Button title="Registrar medidas" variant="secondary" small onPress={openAssessment} />} /></Card> : measurements.map((x, index) => {
          const prev = measurements[index + 1] ?? null;
          const phase = phaseAtDate(phases, assessmentDate(x));
          const delta = deltaLabel(x.weight_kg, prev?.weight_kg, 'kg');
          const expanded = expandedId === x.id;
          const measureBadges = [...EVOLUTION_MEASURE_FIELDS, ...EVOLUTION_EXTRA_MEASURES].filter((f) => (x as unknown as Record<string, unknown>)[f.key] != null);
          const extraEntries = Object.entries(x.extra_measures ?? {});
          const photoCount = photosByAssessment.get(x.id) ?? 0;
          return (
            <Card key={x.id} style={{ gap: 9, padding: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: x.source === 'professional' ? t.successContainer : t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={x.source === 'professional' ? 'medkit-outline' : 'person-outline'} size={17} color={x.source === 'professional' ? t.onSuccessContainer : t.onPrimaryContainer} /></View>
                  <View><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>{formatDate(assessmentDate(x), { day: '2-digit', month: 'short', year: 'numeric' })}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textSecondary }}>{x.assessed_at ? formatDate(x.assessed_at, { hour: '2-digit', minute: '2-digit' }) + ' · ' : ''}{sourceLabel(x)}</Text></View>
                </View>
                <Badge label={index === 0 ? 'Mais recente' : index === measurements.length - 1 ? 'Inicial' : `#${measurements.length - index}`} tone={index === 0 ? 'primary' : 'neutral'} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {x.weight_kg != null ? <Badge label={`Peso ${formatKg(x.weight_kg)}`} tone="primary" /> : null}
                {delta ? <Badge label={`${delta} vs anterior`} tone="info" /> : null}
                {x.body_fat_pct != null ? <Badge label={`Gordura ${formatNumber(x.body_fat_pct, 1)}%`} tone="warning" /> : null}
                {x.muscle_mass_kg != null ? <Badge label={`Músculo ${formatNumber(x.muscle_mass_kg, 1)} kg`} tone="success" /> : null}
                {phase ? <Badge label={phase.name} tone="neutral" /> : null}
                {photoCount > 0 ? <Badge label={`${photoCount} foto${photoCount === 1 ? '' : 's'}`} tone="info" /> : null}
              </View>
              {!expanded && measureBadges.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {measureBadges.slice(0, 4).map((f) => <Badge key={f.key} label={`${f.label} ${formatNumber((x as unknown as Record<string, number>)[f.key], 1)} cm`} tone="neutral" />)}
                  {measureBadges.length > 4 ? <Badge label={`+${measureBadges.length - 4} medidas`} tone="neutral" /> : null}
                </View>
              ) : null}
              {x.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>{x.notes}</Text> : null}
              {expanded ? (
                <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 9 }}>
                  {x.height_cm != null ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Altura: {formatNumber(x.height_cm, 1)} cm{calcBmi(x.weight_kg, x.height_cm) != null ? ` · IMC ${formatNumber(calcBmi(x.weight_kg, x.height_cm), 1)}` : ''}</Text> : null}
                  {x.objective ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Objetivo: {x.objective}</Text> : null}
                  {measureBadges.map((f) => <View key={f.key} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{f.label}</Text><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12.5, color: t.textPrimary }}>{formatNumber((x as unknown as Record<string, number>)[f.key], 1)} cm</Text></View>)}
                  {extraEntries.map(([name, value]) => <View key={name} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{name}</Text><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12.5, color: t.textPrimary }}>{typeof value === 'number' ? formatNumber(value, 1) : String(value)}</Text></View>)}
                  {x.fat_mass_kg != null ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Massa gorda: {formatNumber(x.fat_mass_kg, 1)} kg</Text> : null}
                  {x.lean_mass_kg != null ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Massa magra: {formatNumber(x.lean_mass_kg, 1)} kg</Text> : null}
                  {x.body_water_pct != null ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Água corporal: {formatNumber(x.body_water_pct, 1)}%</Text> : null}
                  {x.body_fat_method ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Método: {x.body_fat_method}{x.equipment_used ? ` · ${x.equipment_used}` : ''}</Text> : null}
                  {x.technical_notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>Obs. técnicas: {x.technical_notes}</Text> : null}
                  {phase ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Fase vigente: {phase.name} ({phaseTypeLabel(phase.phase_type)}) · {phaseStatusLabel(phase.status)}</Text> : null}
                </View>
              ) : null}
              <Pressable onPress={() => setExpandedId(expanded ? null : x.id)} accessibilityRole="button" accessibilityState={{ expanded }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 6 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: t.primary }}>{expanded ? 'Ocultar detalhes' : 'Ver todos os dados'}</Text>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={15} color={t.primary} />
              </Pressable>
            </Card>
          );
        })}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Fases de treinamento" />
        {phases.length === 0 ? <Card><EmptyState icon="flag-outline" title="Nenhuma fase cadastrada" description="Seu profissional pode registrar Bulking, Cutting, Manutenção e outras fases com período, metas e observações. Cada fase fica salva no histórico." /></Card> : phases.map((phase) => {
          const inPhase = measurements.filter((m) => {
            const d = assessmentDate(m).slice(0, 10);
            return d >= phase.start_date.slice(0, 10) && (!phase.end_date || d <= phase.end_date.slice(0, 10));
          });
          const weights = inPhase.filter((m) => m.weight_kg != null);
          const firstWeight = weights.length ? weights[weights.length - 1].weight_kg : phase.initial_weight_kg;
          const lastWeight = weights.length ? weights[0].weight_kg : null;
          const variation = deltaLabel(lastWeight, firstWeight, 'kg');
          return (
            <Card key={phase.id} style={{ gap: 8, padding: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }}>{phase.name}</Text>
                  <Badge label={phaseTypeLabel(phase.phase_type)} tone="primary" />
                  <Badge label={phaseStatusLabel(phase.status)} tone={phaseTone(phase.status)} />
                </View>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{formatDate(phase.start_date, { day: '2-digit', month: 'short', year: 'numeric' })} → {phase.end_date ? formatDate(phase.end_date, { day: '2-digit', month: 'short', year: 'numeric' }) : phase.expected_end_date ? `prev. ${formatDate(phase.expected_end_date, { day: '2-digit', month: 'short', year: 'numeric' })}` : 'em aberto'}</Text>
              </View>
              {phase.goals ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, lineHeight: 19 }}>Objetivo: {phase.goals}</Text> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {phase.initial_weight_kg != null ? <Badge label={`Inicial ${formatKg(phase.initial_weight_kg)}`} tone="neutral" /> : null}
                {phase.reference_weight_kg != null ? <Badge label={`Referência ${formatKg(phase.reference_weight_kg)}`} tone="neutral" /> : null}
                {phase.target_weight_kg != null ? <Badge label={`Meta ${formatKg(phase.target_weight_kg)}`} tone="info" /> : null}
                {variation ? <Badge label={`Variação ${variation}`} tone="info" /> : null}
                <Badge label={`${inPhase.length} avaliação${inPhase.length === 1 ? '' : 'ões'}`} tone="neutral" />
              </View>
              {phase.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted, lineHeight: 18 }}>{phase.notes}</Text> : null}
            </Card>
          );
        })}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Metas" />
        {goals.length === 0 ? <Card><EmptyState icon="trophy-outline" title="Nenhuma meta cadastrada" description="Metas de peso, circunferências e composição definidas pelo profissional aparecem aqui com prazo, status e histórico." /></Card> : goals.map((goal) => {
          const current = goal.metric === 'custom' ? null : latestMetricValue(goal.metric);
          const updates = goalUpdates.filter((u) => u.goal_id === goal.id);
          const shown = updates.length ? updates[0].value : current;
          const initial = goal.initial_value ?? (updates.length ? updates[updates.length - 1].value : null);
          let progress = 0;
          if (shown != null && initial != null && Number(goal.target_value) !== Number(initial)) {
            progress = (Number(shown) - Number(initial)) / (Number(goal.target_value) - Number(initial));
          }
          const pct = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
          const unit = goal.unit ?? GOAL_METRIC_OPTIONS.find((o) => o.value === goal.metric)?.unit ?? '';
          return (
            <Card key={goal.id} style={{ gap: 8, padding: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary, flex: 1 }}>{goal.label}</Text>
                <Badge label={goalStatusLabel(goal.status)} tone={goalTone(goal.status)} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {initial != null ? <Badge label={`Inicial ${formatNumber(initial, 1)} ${unit}`} tone="neutral" /> : null}
                <Badge label={`Meta ${formatNumber(goal.target_value, 1)} ${unit}`} tone="primary" />
                {shown != null ? <Badge label={`Atual ${formatNumber(shown, 1)} ${unit}`} tone="info" /> : null}
                {goal.due_date ? <Badge label={`Prazo ${formatDate(goal.due_date, { day: '2-digit', month: 'short', year: 'numeric' })}`} tone="neutral" /> : null}
              </View>
              <View style={{ height: 8, borderRadius: 99, backgroundColor: t.surfaceVariant, overflow: 'hidden' }}><View style={{ width: `${Math.round(pct * 100)}%`, height: 8, borderRadius: 99, backgroundColor: t.primary }} /></View>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textSecondary }}>{Math.round(pct * 100)}% do caminho entre o valor inicial e a meta · criada em {formatDate(goal.start_date)}</Text>
              {goal.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted, lineHeight: 18 }}>{goal.notes}</Text> : null}
              {updates.length ? <View style={{ gap: 3, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 7 }}>{updates.slice(0, 3).map((u) => <Text key={u.id} style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textSecondary }}>{formatDate(u.recorded_at, { day: '2-digit', month: 'short' })} · {formatNumber(u.value, 1)} {unit}{u.note ? ` · ${u.note}` : ''}</Text>)}</View> : null}
            </Card>
          );
        })}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Fotos de evolução" />
        <Card style={{ gap: 12, borderColor: t.primary }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="lock-closed-outline" size={20} color={t.onPrimaryContainer} /></View>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>Álbum privado por avaliação</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>Bucket privado com links assinados temporários. Você e os profissionais autorizados vinculados conseguem ver; nada é compartilhado automaticamente.</Text></View>
          </View>
          <Field label="Posição da foto">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{PHOTO_POSES.map((pose) => <Chip key={pose} label={pose} active={photoPose === pose} onPress={() => setPhotoPose(pose)} />)}</View>
          </Field>
          <Field label="Vincular a uma avaliação (opcional)">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label="Sem vínculo" active={!photoAssessmentId} onPress={() => setPhotoAssessmentId('')} />
              {measurements.slice(0, 6).map((m) => <Chip key={m.id} label={formatDate(assessmentDate(m), { day: '2-digit', month: '2-digit', year: '2-digit' })} active={photoAssessmentId === m.id} onPress={() => setPhotoAssessmentId(m.id)} />)}
            </View>
          </Field>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Field label="Data da foto"><Input value={photoDate} onChangeText={setPhotoDate} placeholder="AAAA-MM-DD" /></Field></View>
          </View>
          <Button title={photoBusy ? 'Enviando foto…' : 'Adicionar foto privada'} icon="camera-outline" variant="secondary" onPress={() => void addPhoto()} loading={photoBusy} full />
        </Card>

        {comparePhotos.length > 0 ? (
          <Card style={{ gap: 10, borderColor: compareReady ? t.primary : t.warning }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>Comparar fotos</Text>
              <Button title="Limpar" variant="secondary" small onPress={() => setCompareIds([])} />
            </View>
            {compareReady ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {comparePhotos.map((p) => (
                  <View key={p.id} style={{ flex: 1, gap: 4 }}>
                    {p.url ? <Image source={{ uri: p.url }} style={{ width: '100%', aspectRatio: 0.8, borderRadius: radius.md, backgroundColor: t.surfaceVariant }} resizeMode="cover" accessibilityLabel={`Foto ${p.pose} de ${formatDate(p.taken_at)}`} /> : <View style={{ width: '100%', aspectRatio: 0.8, borderRadius: radius.md, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image-outline" size={28} color={t.textMuted} /></View>}
                    <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textPrimary, textAlign: 'center' }}>{formatDate(p.taken_at, { day: '2-digit', month: 'short', year: 'numeric' })}</Text>
                  </View>
                ))}
              </View>
            ) : <AlertBanner tone="warning">Selecione duas fotos da mesma posição para comparar lado a lado.</AlertBanner>}
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Selecione até duas fotos da mesma posição na galeria abaixo.</Text>
          </Card>
        ) : null}

        {photos.length === 0 ? <Card><EmptyState icon="images-outline" title="Nenhuma foto registrada" description="Registre sua evolução com fotos frontais, laterais, posteriores ou extras. Elas ficam no bucket privado e vinculadas às avaliações." /></Card> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {photos.map((photo) => {
              const selected = compareIds.includes(photo.id);
              const linked = photo.assessment_id ? measurements.find((m) => m.id === photo.assessment_id) : null;
              return (
                <View key={photo.id} style={{ width: '48%', borderRadius: radius.lg, overflow: 'hidden', borderWidth: selected ? 2 : 1, borderColor: selected ? t.primary : t.cardBorder, backgroundColor: t.cardBackground }}>
                  {photo.url ? <Image source={{ uri: photo.url }} style={{ width: '100%', aspectRatio: 0.8, backgroundColor: t.surfaceVariant }} resizeMode="cover" accessibilityLabel={`Foto privada de ${formatDate(photo.taken_at)}`} /> : <View style={{ width: '100%', aspectRatio: 0.8, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceVariant }}><Ionicons name="image-outline" size={30} color={t.textMuted} /></View>}
                  <View style={{ padding: 9, gap: 6 }}>
                    <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12.5, color: t.textPrimary }}>{formatDate(photo.taken_at)}</Text>
                    <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11, color: t.textMuted }}>{photo.pose || 'Registro'} · privado{linked ? ` · aval. ${formatDate(assessmentDate(linked), { day: '2-digit', month: '2-digit' })}` : ''}</Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Pressable onPress={() => toggleCompare(photo)} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`Selecionar foto de ${formatDate(photo.taken_at)} para comparar`} style={{ flex: 1, height: 32, borderRadius: 10, backgroundColor: selected ? t.primary : t.surfaceVariant, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}><Ionicons name={selected ? 'checkmark' : 'swap-horizontal'} size={14} color={selected ? t.onPrimary : t.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: selected ? t.onPrimary : t.textSecondary }}>{selected ? 'Selecionada' : 'Comparar'}</Text></Pressable>
                      <Pressable onPress={() => void removePhoto(photo)} accessibilityRole="button" accessibilityLabel={`Excluir foto de ${formatDate(photo.taken_at)}`} hitSlop={6} style={{ width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.errorContainer }}><Ionicons name="trash-outline" size={15} color={t.onErrorContainer} /></Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Cardio recente" />
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary, flex: 1 }}>Registre caminhada, corrida, bike ou HIIT para acompanhar minutos e calorias estimadas.</Text>
            <Button title={panel === 'cardio' ? 'Fechar' : '+ Cardio'} variant="secondary" small icon="heart-outline" onPress={() => { setPanel(panel === 'cardio' ? 'none' : 'cardio'); setError(null); }} />
          </View>
          {panel === 'cardio' ? (
            <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 12 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 16, color: t.textPrimary }}>Registrar cardio</Text>
              <Field label="Modalidade"><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{CARDIO_MODALITIES.slice(0, 8).map((mod) => <Chip key={mod.value} label={mod.label} active={c.modality === mod.value} onPress={() => setC((p) => ({ ...p, modality: mod.value }))} />)}</View></Field>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Duração (min)"><Input value={c.duration_min} onChangeText={(v) => setC((p) => ({ ...p, duration_min: v }))} keyboardType="number-pad" /></Field></View>
                <View style={{ flex: 1 }}><Field label="Distância (km)"><Input value={c.distance_km} onChangeText={(v) => setC((p) => ({ ...p, distance_km: v }))} keyboardType="decimal-pad" placeholder="Opcional" /></Field></View>
                <View style={{ flex: 1 }}><Field label="FC média"><Input value={c.avg_hr} onChangeText={(v) => setC((p) => ({ ...p, avg_hr: v }))} keyboardType="number-pad" placeholder="Opcional" /></Field></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Zona/intensidade"><Input value={c.intensity} onChangeText={(v) => setC((p) => ({ ...p, intensity: v }))} placeholder="Z2" /></Field></View>
                <View style={{ flex: 2 }}><Field label="Observações"><Input value={c.notes} onChangeText={(v) => setC((p) => ({ ...p, notes: v }))} placeholder="Opcional" /></Field></View>
              </View>
              <Button title="Salvar cardio" onPress={() => void saveCardio()} loading={busy} full />
            </View>
          ) : null}
        </Card>
        {cardio.length === 0 ? <Card><EmptyState icon="heart-outline" title="Nenhum cardio registrado" description="Toque em + Cardio para registrar sua primeira atividade aeróbica." /></Card> : cardio.slice(0, 8).map((x) => (
          <Card key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}><View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.infoContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="heart" size={18} color={t.onInfoContainer} /></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{modalityLabel(x.modality)} · {formatDuration(x.duration_sec)}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{formatDate(x.performed_at)}{x.intensity_zone ? ` · ${x.intensity_zone}` : ''}{x.distance_m ? ` · ${formatNumber(x.distance_m / 1000, 2)} km` : ''}</Text></View><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: t.textSecondary }}>{x.calories_est ? `${x.calories_est} kcal` : '—'}</Text></Card>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Recordes pessoais" />
        {prs.length === 0 ? <Card><EmptyState icon="trophy-outline" title="Seus recordes aparecerão aqui" description="Conclua sessões com séries de trabalho para o servidor calcular maior carga, 1RM estimado e maior volume em série." /></Card> : prs.slice(0, 8).map((pr) => (
          <Card key={pr.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}><View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.tertiaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={pr.record_type === 'estimated_1rm' ? 'trending-up' : 'trophy'} size={19} color={t.onTertiaryContainer} /></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{pr.exercise?.name ?? 'Exercício'}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{pr.record_type === 'max_weight' ? 'Maior carga' : pr.record_type === 'estimated_1rm' ? '1RM estimado' : 'Maior volume em série'} · {formatDate(pr.achieved_at)}</Text></View><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 17, color: t.textPrimary }}>{formatKg(pr.value)}</Text></Card>
        ))}
      </View>

      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center', lineHeight: 17 }}>Calorias são estimativas por MET e não substituem equipamentos de medição. Avaliações profissionais só podem ser criadas/editadas por profissionais autorizados. Seus dados de medidas, fases, metas e fotos são privados por padrão (LGPD).</Text>
    </Screen>
  );
}
