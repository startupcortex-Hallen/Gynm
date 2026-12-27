import React, { useCallback, useState } from 'react';
import { Alert, Image, Platform, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Field, Input, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { CARDIO_MODALITIES, estimatedCalories, formatDate, formatDuration, formatKg, formatNumber, modalityLabel, modalityMet } from '@vetor/core';
import { isoToday, uuid } from '@/lib/helpers';
import { supabase, uploadToBucket } from '@/lib/supabase';

interface Measurement { id: string; measured_at: string; weight_kg: number | null; body_fat_pct: number | null; waist_cm: number | null; abdomen_cm: number | null; hip_cm: number | null; arm_right_cm: number | null; thigh_right_cm: number | null; notes: string | null; }
interface PR { id: string; record_type: string; value: number; weight_kg: number | null; reps: number | null; achieved_at: string; exercise?: { name: string } | null; }
interface Cardio { id: string; modality: string; duration_sec: number; performed_at: string; calories_est: number | null; distance_m: number | null; intensity_zone: string | null; }
interface SessionRow { id: string; started_at: string; active_seconds: number; }
interface ProgressPhoto { id: string; storage_path: string; taken_at: string; pose: string | null; notes: string | null; created_at: string; url?: string | null; }

export default function EvolutionScreen() {
  const { user, profile } = useAuth(); const { tokens: t, space, radius } = useTheme();
  const [loading, setLoading] = useState(true); const [measurements, setMeasurements] = useState<Measurement[]>([]); const [prs, setPrs] = useState<PR[]>([]); const [cardio, setCardio] = useState<Cardio[]>([]); const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]); const [photoBusy, setPhotoBusy] = useState(false);

  const loadPhotos = useCallback(async () => {
    if (!user) return;
    const { data, error: e } = await supabase.from('progress_photos').select('id, storage_path, taken_at, pose, notes, created_at').eq('student_id', user.id).order('taken_at', { ascending: false }).limit(24);
    if (e) return;
    const rows = (data ?? []) as ProgressPhoto[];
    const signed = await Promise.all(rows.map(async (p) => ({ ...p, url: (await supabase.storage.from('progress-photos').createSignedUrl(p.storage_path, 3600)).data?.signedUrl ?? null })));
    setPhotos(signed);
  }, [user]);

  const addPhoto = async () => {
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
      const { error: e } = await supabase.from('progress_photos').insert({ student_id: user.id, storage_path: path, taken_at: isoToday(), pose: 'Frente', notes: null });
      if (e) { await supabase.storage.from('progress-photos').remove([path]).catch(() => undefined); throw e; }
      await loadPhotos(); Alert.alert('Foto privada adicionada', 'Somente você pode visualizar suas fotos de evolução. A equipe não tem acesso a este bucket.');
    } catch { Alert.alert('Não foi possível enviar a foto', 'Verifique sua conexão e tente novamente. Nenhuma imagem pública foi criada.'); }
    finally { setPhotoBusy(false); }
  };

  const removePhoto = async (photo: ProgressPhoto) => {
    const remove = async () => {
      await supabase.storage.from('progress-photos').remove([photo.storage_path]);
      const { error: e } = await supabase.from('progress_photos').delete().eq('id', photo.id);
      if (e) { Alert.alert('Não foi possível excluir', 'Tente novamente.'); return; }
      await loadPhotos();
    };
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Excluir foto privada? Esta foto será removida definitivamente do seu espaço privado.')) await remove();
      return;
    }
    Alert.alert('Excluir foto privada', 'Esta foto será removida definitivamente do seu espaço privado.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => { void remove(); } }]);
  };
  const [panel, setPanel] = useState<'none' | 'measure' | 'cardio'>('none'); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [m, setM] = useState({ measured_at: isoToday(), weight_kg: '', body_fat_pct: '', waist_cm: '', abdomen_cm: '', hip_cm: '', arm_right_cm: '', thigh_right_cm: '', notes: '' }); const [c, setC] = useState({ modality: 'treadmill', duration_min: '20', distance_km: '', avg_hr: '', intensity: 'Z2', notes: '' });

  const load = useCallback(async () => {
    if (!user) return;
    const [mRes, prRes, cRes, sRes] = await Promise.all([
      supabase.from('body_measurements').select('*').eq('student_id', user.id).order('measured_at', { ascending: false }).limit(60),
      supabase.from('personal_records').select('id, record_type, value, weight_kg, reps, achieved_at, exercise:exercises!personal_records_exercise_id_fkey(name)').eq('student_id', user.id).eq('is_current', true).order('achieved_at', { ascending: false }).limit(24),
      supabase.from('cardio_sessions').select('id, modality, duration_sec, performed_at, calories_est, distance_m, intensity_zone').eq('student_id', user.id).order('performed_at', { ascending: false }).limit(24),
      supabase.from('workout_sessions').select('id, started_at, active_seconds').eq('student_id', user.id).eq('status', 'completed').order('started_at', { ascending: false }).limit(40),
    ]);
    setMeasurements((mRes.data ?? []) as Measurement[]); setPrs((prRes.data ?? []) as unknown as PR[]); setCardio((cRes.data ?? []) as Cardio[]); setSessions((sRes.data ?? []) as SessionRow[]); setLoading(false);
    await loadPhotos();
  }, [user, loadPhotos]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const num = (v: string) => { const n = Number(v.replace(',', '.')); return v.trim() && Number.isFinite(n) ? n : null; };
  const saveMeasurement = async () => {
    if (!user) return; const weight = num(m.weight_kg); if (m.weight_kg.trim() && (weight == null || weight <= 20 || weight >= 400)) { setError('Informe um peso válido em kg.'); return; }
    setBusy(true); setError(null);
    try {
      const { error: e } = await supabase.from('body_measurements').insert({ student_id: user.id, measured_at: m.measured_at || isoToday(), weight_kg: weight, body_fat_pct: num(m.body_fat_pct), waist_cm: num(m.waist_cm), abdomen_cm: num(m.abdomen_cm), hip_cm: num(m.hip_cm), arm_right_cm: num(m.arm_right_cm), thigh_right_cm: num(m.thigh_right_cm), notes: m.notes.trim() || null, client_uuid: uuid() });
      if (e) { setError('Não foi possível salvar suas medidas. Verifique os valores e tente novamente.'); return; }
      setM({ measured_at: isoToday(), weight_kg: '', body_fat_pct: '', waist_cm: '', abdomen_cm: '', hip_cm: '', arm_right_cm: '', thigh_right_cm: '', notes: '' }); setPanel('none'); await load();
    } catch {
      setError('Não foi possível salvar suas medidas. Verifique os valores e tente novamente.');
    } finally { setBusy(false); }
  };
  const saveCardio = async () => {
    if (!user) return; const minutes = num(c.duration_min); if (!minutes || minutes <= 0 || minutes > 600) { setError('Informe a duração do cardio em minutos.'); return; }
    setBusy(true); setError(null); const weight = measurements.find((x) => x.weight_kg)?.weight_kg ?? 70; const hr = num(c.avg_hr); const zone = hr ? (hr >= 0.9 * (208 - 0.7 * (profile?.birth_date ? new Date().getFullYear() - new Date(profile.birth_date).getFullYear() : 30)) ? 'Z5' : hr >= 0.8 * (208 - 0.7 * 30) ? 'Z4' : hr >= 0.7 * (208 - 0.7 * 30) ? 'Z3' : hr >= 0.6 * (208 - 0.7 * 30) ? 'Z2' : 'Z1') : c.intensity;
    try {
      const { error: e } = await supabase.from('cardio_sessions').insert({ student_id: user.id, client_uuid: uuid(), modality: c.modality, duration_sec: Math.round(minutes * 60), distance_m: c.distance_km.trim() && num(c.distance_km) != null ? Number(num(c.distance_km)) * 1000 : null, avg_hr: hr, calories_est: estimatedCalories(modalityMet(c.modality), Number(weight), minutes), intensity_zone: zone, notes: c.notes.trim() || null, performed_at: new Date().toISOString() });
      if (e) { setError('Não foi possível registrar o cardio agora.'); return; }
      setC({ modality: 'treadmill', duration_min: '20', distance_km: '', avg_hr: '', intensity: 'Z2', notes: '' }); setPanel('none'); await load();
    } catch {
      setError('Não foi possível registrar o cardio agora.');
    } finally { setBusy(false); }
  };

  const weights = measurements.filter((x) => x.weight_kg != null).slice(0, 10).reverse(); const weightValues = weights.map((x) => Number(x.weight_kg)); const minW = Math.min(...weightValues, 0); const maxW = Math.max(...weightValues, 1); const firstW = weights[0]?.weight_kg ?? null; const lastW = weights[weights.length - 1]?.weight_kg ?? null;
  const totalMinutes = Math.round(cardio.reduce((s, x) => s + x.duration_sec, 0) / 60); const totalSessions = sessions.length;
  if (loading) return <Screen><Skeleton height={130} radius={radius.lg} /><Skeleton height={160} radius={radius.lg} /></Screen>;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><View><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, color: t.textPrimary, letterSpacing: -0.6 }}>Evolução</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, color: t.textSecondary, marginTop: 2 }}>Seus dados privados de treino, medidas e cardio</Text></View><Pressable onPress={() => setPanel(panel === 'measure' ? 'none' : 'measure')} accessibilityLabel="Registrar medidas" style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={24} color={t.onPrimary} /></Pressable></View>
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
      {panel === 'measure' ? (
        <Card style={{ gap: 12, borderColor: t.primary }}>
          <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>Nova avaliação corporal</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Field label="Data"><Input value={m.measured_at} onChangeText={(v) => setM((p) => ({ ...p, measured_at: v }))} placeholder="AAAA-MM-DD" /></Field></View><View style={{ flex: 1 }}><Field label="Peso (kg)"><Input value={m.weight_kg} onChangeText={(v) => setM((p) => ({ ...p, weight_kg: v }))} keyboardType="decimal-pad" placeholder="72,5" /></Field></View><View style={{ flex: 1 }}><Field label="Gordura (%)"><Input value={m.body_fat_pct} onChangeText={(v) => setM((p) => ({ ...p, body_fat_pct: v }))} keyboardType="decimal-pad" placeholder="18" /></Field></View></View>
          <View style={{ flexDirection: 'row', gap: 8 }}>{[['waist_cm', 'Cintura'], ['abdomen_cm', 'Abdômen'], ['hip_cm', 'Quadril']].map(([k, label]) => <View key={k} style={{ flex: 1 }}><Field label={`${label} (cm)`}><Input value={(m as any)[k]} onChangeText={(v) => setM((p) => ({ ...p, [k]: v }))} keyboardType="decimal-pad" /></Field></View>)}</View>
          <View style={{ flexDirection: 'row', gap: 8 }}>{[['arm_right_cm', 'Braço D.'], ['thigh_right_cm', 'Coxa D.']].map(([k, label]) => <View key={k} style={{ flex: 1 }}><Field label={`${label} (cm)`}><Input value={(m as any)[k]} onChangeText={(v) => setM((p) => ({ ...p, [k]: v }))} keyboardType="decimal-pad" /></Field></View>)}<View style={{ flex: 1 }}><Field label="Observações"><Input value={m.notes} onChangeText={(v) => setM((p) => ({ ...p, notes: v }))} placeholder="Opcional" /></Field></View></View>
          <View style={{ flexDirection: 'row', gap: 8 }}><Button title="Salvar medidas" onPress={() => void saveMeasurement()} loading={busy} style={{ flex: 1 }} /><Button title="Cancelar" variant="secondary" onPress={() => setPanel('none')} /></View>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>O IMC é apenas um indicador limitado. Percentual de gordura depende do método utilizado e deve ser interpretado por profissional habilitado.</Text>
        </Card>
      ) : null}
      {panel === 'cardio' ? (
        <Card style={{ gap: 12, borderColor: t.info }}>
          <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>Registrar cardio</Text>
          <Field label="Modalidade"><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{CARDIO_MODALITIES.slice(0, 8).map((mod) => <Pressable key={mod.value} onPress={() => setC((p) => ({ ...p, modality: mod.value }))} style={{ paddingHorizontal: 11, paddingVertical: 8, borderRadius: 99, backgroundColor: c.modality === mod.value ? t.primaryContainer : t.surfaceVariant, borderWidth: 1, borderColor: c.modality === mod.value ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12, color: c.modality === mod.value ? t.onPrimaryContainer : t.textSecondary }}>{mod.label}</Text></Pressable>)}</View></Field>
          <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Field label="Duração (min)"><Input value={c.duration_min} onChangeText={(v) => setC((p) => ({ ...p, duration_min: v }))} keyboardType="number-pad" /></Field></View><View style={{ flex: 1 }}><Field label="Distância (km)"><Input value={c.distance_km} onChangeText={(v) => setC((p) => ({ ...p, distance_km: v }))} keyboardType="decimal-pad" placeholder="Opcional" /></Field></View><View style={{ flex: 1 }}><Field label="FC média"><Input value={c.avg_hr} onChangeText={(v) => setC((p) => ({ ...p, avg_hr: v }))} keyboardType="number-pad" placeholder="Opcional" /></Field></View></View>
          <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Field label="Zona/intensidade"><Input value={c.intensity} onChangeText={(v) => setC((p) => ({ ...p, intensity: v }))} placeholder="Z2" /></Field></View><View style={{ flex: 2 }}><Field label="Observações"><Input value={c.notes} onChangeText={(v) => setC((p) => ({ ...p, notes: v }))} placeholder="Opcional" /></Field></View></View>
          <View style={{ flexDirection: 'row', gap: 8 }}><Button title="Salvar cardio" onPress={() => void saveCardio()} loading={busy} style={{ flex: 1 }} /><Button title="Cancelar" variant="secondary" onPress={() => setPanel('none')} /></View>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, padding: 14, gap: 3 }}><Ionicons name="barbell-outline" size={19} color={t.primary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 23, color: t.textPrimary }}>{totalSessions}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.textMuted, textTransform: 'uppercase' }}>Treinos concluídos</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 3 }}><Ionicons name="trophy-outline" size={19} color={t.tertiary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 23, color: t.textPrimary }}>{prs.length}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.textMuted, textTransform: 'uppercase' }}>Recordes atuais</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 3 }}><Ionicons name="heart-outline" size={19} color={t.info} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 23, color: t.textPrimary }}>{totalMinutes}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.textMuted, textTransform: 'uppercase' }}>Minutos de cardio</Text></Card>
      </View>

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><SectionTitle title="Peso corporal" /><Button title="+ Cardio" variant="secondary" small icon="heart-outline" onPress={() => setPanel(panel === 'cardio' ? 'none' : 'cardio')} /></View>
        {weights.length === 0 ? <EmptyState icon="scale-outline" title="Nenhum peso registrado" description="Toque em + para registrar sua primeira avaliação corporal." /> : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 150, paddingTop: 8 }}>{weights.map((w, i) => <View key={w.id} style={{ flex: 1, alignItems: 'center', gap: 5 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: t.textSecondary }}>{formatNumber(w.weight_kg, 1)}</Text><View style={{ width: '72%', minHeight: 8, height: 12 + ((Number(w.weight_kg) - minW) / Math.max(1, maxW - minW)) * 86, backgroundColor: i === weights.length - 1 ? t.primary : t.primaryContainer, borderRadius: 8 }} /><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 9.5, color: t.textMuted }}>{formatDate(w.measured_at, { day: '2-digit', month: '2-digit' })}</Text></View>)}</View>
            {firstW != null && lastW != null && weights.length > 1 ? <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 13, color: t.textSecondary }}>Variação no período registrado: {lastW - firstW > 0 ? '+' : ''}{formatNumber(lastW - firstW, 1)} kg ({weights.length} avaliações).</Text> : null}
          </>
        )}
      </Card>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Recordes pessoais" />
        {prs.length === 0 ? <Card><EmptyState icon="trophy-outline" title="Seus recordes aparecerão aqui" description="Conclua sessões com séries de trabalho para o servidor calcular maior carga, 1RM estimado e maior volume em série." /></Card> : prs.slice(0, 8).map((pr) => (
          <Card key={pr.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}><View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.tertiaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={pr.record_type === 'estimated_1rm' ? 'trending-up' : 'trophy'} size={19} color={t.onTertiaryContainer} /></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{pr.exercise?.name ?? 'Exercício'}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{pr.record_type === 'max_weight' ? 'Maior carga' : pr.record_type === 'estimated_1rm' ? '1RM estimado' : 'Maior volume em série'} · {formatDate(pr.achieved_at)}</Text></View><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 17, color: t.textPrimary }}>{formatKg(pr.value)}</Text></Card>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Medidas corporais" />
        {measurements.length === 0 ? <Card><EmptyState icon="resize-outline" title="Nenhuma medida registrada" description="Acompanhe cintura, abdômen, braços e coxas ao longo do tempo." action={<Button title="Registrar medidas" variant="secondary" small onPress={() => setPanel('measure')} />} /></Card> : measurements.slice(0, 8).map((x) => (
          <Card key={x.id} style={{ gap: 7, padding: 13 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>{formatDate(x.measured_at)}</Text>{x.weight_kg != null ? <Badge label={formatKg(x.weight_kg)} tone="primary" /> : null}</View><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{x.waist_cm != null ? <Badge label={`Cintura ${x.waist_cm} cm`} tone="neutral" /> : null}{x.abdomen_cm != null ? <Badge label={`Abdômen ${x.abdomen_cm} cm`} tone="neutral" /> : null}{x.hip_cm != null ? <Badge label={`Quadril ${x.hip_cm} cm`} tone="neutral" /> : null}{x.arm_right_cm != null ? <Badge label={`Braço ${x.arm_right_cm} cm`} tone="neutral" /> : null}{x.thigh_right_cm != null ? <Badge label={`Coxa ${x.thigh_right_cm} cm`} tone="neutral" /> : null}{x.body_fat_pct != null ? <Badge label={`Gordura ${x.body_fat_pct}%`} tone="info" /> : null}</View>{x.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{x.notes}</Text> : null}</Card>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle title="Cardio recente" />
        {cardio.length === 0 ? <Card><EmptyState icon="heart-outline" title="Nenhum cardio registrado" description="Registre caminhada, corrida, bike ou HIIT para acompanhar minutos e calorias estimadas." action={<Button title="Registrar cardio" variant="secondary" small onPress={() => setPanel('cardio')} />} /></Card> : cardio.slice(0, 8).map((x) => (
          <Card key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}><View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.infoContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="heart" size={18} color={t.onInfoContainer} /></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{modalityLabel(x.modality)} · {formatDuration(x.duration_sec)}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{formatDate(x.performed_at)}{x.intensity_zone ? ` · ${x.intensity_zone}` : ''}{x.distance_m ? ` · ${formatNumber(x.distance_m / 1000, 2)} km` : ''}</Text></View><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: t.textSecondary }}>{x.calories_est ? `${x.calories_est} kcal` : '—'}</Text></Card>
        ))}
      </View>
      <View style={{ gap: 10 }}>
        <SectionTitle title="Fotos de evolução" />
        <Card style={{ gap: 12, borderColor: t.primary }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="lock-closed-outline" size={20} color={t.onPrimaryContainer} /></View>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>Álbum privado</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>Bucket privado: apenas você acessa por links assinados temporários. Nada é compartilhado automaticamente.</Text></View>
          </View>
          <Button title={photoBusy ? 'Enviando foto…' : 'Adicionar foto privada'} icon="camera-outline" variant="secondary" onPress={() => void addPhoto()} loading={photoBusy} full />
        </Card>
        {photos.length === 0 ? <Card><EmptyState icon="images-outline" title="Nenhuma foto registrada" description="Registre sua evolução com fotos privadas. Escolha imagens da galeria; elas ficam armazenadas em bucket privado e não aparecem na comunidade." /></Card> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {photos.map((photo) => (
              <View key={photo.id} style={{ width: '48%', borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: t.cardBorder, backgroundColor: t.cardBackground }}>
                {photo.url ? <Image source={{ uri: photo.url }} style={{ width: '100%', aspectRatio: 0.8, backgroundColor: t.surfaceVariant }} resizeMode="cover" accessibilityLabel={`Foto privada de ${formatDate(photo.taken_at)}`} /> : <View style={{ width: '100%', aspectRatio: 0.8, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceVariant }}><Ionicons name="image-outline" size={30} color={t.textMuted} /></View>}
                <View style={{ padding: 9, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 12.5, color: t.textPrimary }}>{formatDate(photo.taken_at)}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11, color: t.textMuted }}>{photo.pose || 'Registro'} · privado</Text></View>
                  <Pressable onPress={() => void removePhoto(photo)} accessibilityRole="button" accessibilityLabel={`Excluir foto de ${formatDate(photo.taken_at)}`} hitSlop={8} style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: t.errorContainer }}><Ionicons name="trash-outline" size={16} color={t.onErrorContainer} /></Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
      <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center', lineHeight: 17 }}>Calorias são estimativas por MET e não substituem equipamentos de medição. Seus dados de medidas, fotos e evolução são privados por padrão.</Text>
    </Screen>
  );
}
