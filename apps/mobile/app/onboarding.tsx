import React, { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Button, Field, Input } from '@/components/ui';
import { DIFFICULTY_LABELS, GOAL_LABELS } from '@vetor/core';
import type { Anamnesis } from '@vetor/core';

const STEPS = ['Objetivo', 'Experiência', 'Rotina', 'Cuidados'];
const EQUIPMENT_OPTIONS = ['Academia completa', 'Academia básica', 'Condomínio / home gym', 'Peso corporal e elásticos', 'Ar livre'];

export default function OnboardingScreen() {
  const { profile, saveOnboarding } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const params = useLocalSearchParams<{ edit?: string }>(); const edit = params.edit === '1';
  const initial = profile?.anamnesis ?? {};
  const [step, setStep] = useState(0); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState(profile?.full_name ?? ''); const [birthDate, setBirthDate] = useState(profile?.birth_date ?? ''); const [sex, setSex] = useState(profile?.biological_sex ?? ''); const [height, setHeight] = useState(profile?.height_cm ? String(profile.height_cm) : '');
  const [a, setA] = useState<Anamnesis>({ goal: initial.goal ?? '', experience: initial.experience ?? '', days_per_week: initial.days_per_week ?? 3, session_minutes: initial.session_minutes ?? 60, equipment_access: initial.equipment_access ?? '', preferences: initial.preferences ?? '', restrictions: initial.restrictions ?? '', injury_history: initial.injury_history ?? '', avoid_exercises: initial.avoid_exercises ?? '', notes: initial.notes ?? '' });
  const patch = (p: Partial<Anamnesis>) => setA((prev) => ({ ...prev, ...p }));
  const progress = useMemo(() => (step + 1) / STEPS.length, [step]);

  const next = () => {
    setError(null);
    if (step === 0) { if (fullName.trim().length < 3) { setError('Informe seu nome completo.'); return; } if (!a.goal) { setError('Escolha seu objetivo principal.'); return; } }
    if (step === 1 && !a.experience) { setError('Escolha seu nível de experiência.'); return; }
    if (step === 2 && !a.equipment_access) { setError('Informe onde e com quais equipamentos você costuma treinar.'); return; }
    if (step < STEPS.length - 1) setStep(step + 1);
  };
  const finish = async () => {
    if (!profile) { setError('Perfil ainda carregando. Tente novamente.'); return; }
    const heightNum = height.trim() ? Number(height.replace(',', '.')) : null; if (heightNum != null && (Number.isNaN(heightNum) || heightNum < 80 || heightNum > 250)) { setError('Altura deve estar entre 80 e 250 cm.'); return; }
    setBusy(true); setError(null);
    const result = await saveOnboarding({ full_name: fullName, anamnesis: a, birth_date: birthDate.trim() || null, biological_sex: sex || null, height_cm: heightNum });
    setBusy(false);
    if (result) { setError(result); return; }
    if (edit) router.back(); else router.replace('/(tabs)/inicio');
  };

  const Chip = ({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ paddingHorizontal: 14, paddingVertical: 11, borderRadius: radius.md, borderWidth: 1.5, borderColor: active ? t.primary : t.border, backgroundColor: active ? t.primaryContainer : t.surface, minHeight: 44, justifyContent: 'center' }}><Text style={{ color: active ? t.onPrimaryContainer : t.textSecondary, fontFamily: FONT_NAMES.semibold, fontSize: 13.5 }}>{label}</Text></Pressable>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>{edit ? <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.primary }}>EDITAR ANAMNESE</Text> : <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.primary }}>CONFIGURAÇÃO INICIAL</Text>}<Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 26, color: t.textPrimary, letterSpacing: -0.6, marginTop: 2 }}>{STEPS[step]}</Text></View>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: t.textMuted }}>{step + 1} de {STEPS.length}</Text>
            </View>
            <View style={{ height: 7, borderRadius: 99, backgroundColor: t.surfaceVariant, overflow: 'hidden' }}><View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: t.primary, borderRadius: 99 }} /></View>
          </View>
          {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}

          {step === 0 ? (
            <View style={{ gap: space.lg }}>
              <Text style={{ color: t.textSecondary, fontFamily: FONT_NAMES.regular, fontSize: 14.5, lineHeight: 21 }}>Essas informações ajudam a personalizar seu planejamento. Elas não substituem avaliação médica ou profissional.</Text>
              <Field label="Nome completo"><Input value={fullName} onChangeText={setFullName} placeholder="Seu nome" /></Field>
              <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Qual seu objetivo principal?</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{Object.entries(GOAL_LABELS).map(([k, v]) => <Chip key={k} label={v} active={a.goal === k} onPress={() => patch({ goal: k as Anamnesis['goal'] })} />)}</View></View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field label="Nascimento (opcional)"><Input value={birthDate} onChangeText={setBirthDate} placeholder="AAAA-MM-DD" keyboardType="numbers-and-punctuation" /></Field>
                <Field label="Altura em cm (opcional)"><Input value={height} onChangeText={setHeight} placeholder="175" keyboardType="decimal-pad" /></Field>
              </View>
              <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Sexo biológico (opcional, para estimativas)</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[['feminino', 'Feminino'], ['masculino', 'Masculino'], ['outro', 'Prefiro não informar']].map(([k, v]) => <Chip key={k} label={v} active={sex === k} onPress={() => setSex(sex === k ? '' : k)} />)}</View></View>
            </View>
          ) : null}

          {step === 1 ? (
            <View style={{ gap: space.lg }}>
              <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Nível de experiência com musculação</Text><View style={{ gap: 8 }}>{Object.entries(DIFFICULTY_LABELS).map(([k, v]) => <Chip key={k} label={`${v}${k === 'beginner' ? ' — começando ou retomando' : k === 'intermediate' ? ' — treino com consistência' : ' — anos de treino e boa técnica'}`} active={a.experience === k} onPress={() => patch({ experience: k as Anamnesis['experience'] })} />)}</View></View>
              <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Dias disponíveis por semana</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[2, 3, 4, 5, 6].map((d) => <Chip key={d} label={`${d} dias`} active={a.days_per_week === d} onPress={() => patch({ days_per_week: d })} />)}</View></View>
              <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Duração desejada da sessão</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{[30, 45, 60, 75, 90].map((m) => <Chip key={m} label={`${m} min`} active={a.session_minutes === m} onPress={() => patch({ session_minutes: m })} />)}</View></View>
            </View>
          ) : null}

          {step === 2 ? (
            <View style={{ gap: space.lg }}>
              <View style={{ gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>Onde e com quais equipamentos você treina?</Text><View style={{ gap: 8 }}>{EQUIPMENT_OPTIONS.map((opt) => <Chip key={opt} label={opt} active={a.equipment_access === opt} onPress={() => patch({ equipment_access: opt })} />)}</View></View>
              <Field label="Preferências de treino"><Input value={a.preferences ?? ''} onChangeText={(v) => patch({ preferences: v })} placeholder="Ex.: prefiro treinos pela manhã, gosto de halteres…" multiline style={{ minHeight: 84, textAlignVertical: 'top' }} /></Field>
            </View>
          ) : null}

          {step === 3 ? (
            <View style={{ gap: space.lg }}>
              <AlertBanner tone="info">Conte apenas o que se sentir confortável. Restrições e lesões informadas serão úteis para o treinador revisar o planejamento — isto não é um diagnóstico médico.</AlertBanner>
              <Field label="Restrições ou limitações informadas"><Input value={a.restrictions ?? ''} onChangeText={(v) => patch({ restrictions: v })} placeholder="Ex.: evitar impacto nos joelhos" multiline style={{ minHeight: 76, textAlignVertical: 'top' }} /></Field>
              <Field label="Histórico de lesões (opcional)"><Input value={a.injury_history ?? ''} onChangeText={(v) => patch({ injury_history: v })} placeholder="Lesões antigas ou atuais que devemos conhecer" multiline style={{ minHeight: 76, textAlignVertical: 'top' }} /></Field>
              <Field label="Exercícios que deseja evitar (opcional)"><Input value={a.avoid_exercises ?? ''} onChangeText={(v) => patch({ avoid_exercises: v })} placeholder="Ex.: agachamento livre" /></Field>
              <Field label="Outras observações"><Input value={a.notes ?? ''} onChangeText={(v) => patch({ notes: v })} placeholder="Algo mais que seu treinador deve saber?" multiline style={{ minHeight: 76, textAlignVertical: 'top' }} /></Field>
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            {step > 0 ? <Button title="Voltar" variant="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
            {step < STEPS.length - 1 ? <Button title="Continuar" onPress={next} icon="arrow-forward" style={{ flex: 1 }} /> : <Button title={edit ? 'Salvar alterações' : 'Concluir e começar'} onPress={() => void finish()} loading={busy} icon="checkmark-circle-outline" style={{ flex: 1 }} />}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
