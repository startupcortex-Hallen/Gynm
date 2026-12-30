import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Button, Field, Input, Sheet } from '@/components/ui';
import { EMPTY_ASSESSMENT, assessmentValuesFromRow, defaultAssessmentDate, saveAssessment, validateAssessment, type AssessmentRow, type AssessmentValues } from '@/lib/student-detail';

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const { tokens: t } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 14.5, color: t.textPrimary }}>{title}</Text>
      {children}
    </View>
  );
}

function Pair({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>;
}

function errorText(e: unknown, fallback: string): string {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return e instanceof Error ? e.message : fallback;
}

export function AssessmentSheet({ visible, onClose, studentId, professionalId, professionalName, editing, onSaved }: {
  visible: boolean; onClose: () => void; studentId: string; professionalId: string; professionalName: string; editing: AssessmentRow | null; onSaved: (mode: 'created' | 'updated') => void;
}) {
  const { space } = useTheme();
  const [values, setValues] = useState<AssessmentValues>(EMPTY_ASSESSMENT);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    if (editing) setValues(assessmentValuesFromRow(editing));
    else setValues({ ...EMPTY_ASSESSMENT, date: defaultAssessmentDate() });
  }, [visible, editing]);

  const set = (key: keyof AssessmentValues) => (v: string) => { setValues((prev) => ({ ...prev, [key]: v })); setError(null); };
  const numField = (key: keyof AssessmentValues, label: string) => (
    <View style={{ flex: 1, minWidth: 130 }}><Field label={label}><Input value={values[key]} onChangeText={set(key)} placeholder="—" keyboardType="decimal-pad" inputMode="decimal" accessibilityLabel={label} /></Field></View>
  );

  const submit = async () => {
    const invalid = validateAssessment(values);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(null);
    try {
      await saveAssessment({ studentId, professionalId, professionalName, assessmentId: editing?.id ?? null, existing: editing, values });
      onSaved(editing ? 'updated' : 'created');
    } catch (e) { setError(errorText(e, 'Não foi possível salvar a avaliação.')); }
    finally { setBusy(false); }
  };

  return (
    <Sheet
      visible={visible}
      title={editing ? 'Editar avaliação' : 'Nova avaliação'}
      subtitle="Registro profissional do aluno (antes e depois). Aparece também na Evolução do app do aluno."
      onClose={() => { if (!busy) onClose(); }}
      footer={<View style={{ gap: 8 }}>{error ? <AlertBanner tone="error">{error}</AlertBanner> : null}<Button title="Salvar avaliação" icon="checkmark" full loading={busy} disabled={busy} onPress={() => void submit()} /></View>}
    >
      <Group title="Avaliação">
        <Field label="Data da avaliação" hint="Formato AAAA-MM-DD"><Input value={values.date} onChangeText={set('date')} placeholder="AAAA-MM-DD" maxLength={10} accessibilityLabel="Data da avaliação" /></Field>
        <Pair>{numField('weight_kg', 'Peso (kg)')}{numField('body_fat_pct', 'Gordura (%)')}</Pair>
        <Pair>{numField('height_cm', 'Altura (cm)')}{numField('lean_mass_kg', 'Massa magra (kg)')}</Pair>
        <Pair>{numField('muscle_mass_kg', 'Massa muscular (kg)')}{numField('body_water_pct', 'Água corporal (%)')}</Pair>
      </Group>

      <Group title="Medidas (cm)">
        <Pair>{numField('waist_cm', 'Cintura')}{numField('hip_cm', 'Quadril')}</Pair>
        <Pair>{numField('chest_cm', 'Peitoral')}{numField('abdomen_cm', 'Abdômen')}</Pair>
        <Pair>{numField('shoulder_cm', 'Ombros')}{numField('neck_cm', 'Pescoço')}</Pair>
        <Pair>{numField('arm_right_cm', 'Braço direito')}{numField('arm_left_cm', 'Braço esquerdo')}</Pair>
        <Pair>{numField('thigh_right_cm', 'Coxa direita')}{numField('thigh_left_cm', 'Coxa esquerda')}</Pair>
        <Pair>{numField('calf_right_cm', 'Panturrilha dir.')}{numField('calf_left_cm', 'Panturrilha esq.')}</Pair>
      </Group>

      <Group title="Contexto e observações">
        <Field label="Objetivo da avaliação"><Input value={values.objective} onChangeText={set('objective')} placeholder="Ex.: acompanhamento de emagrecimento" accessibilityLabel="Objetivo da avaliação" /></Field>
        <Field label="Equipamento / método utilizado"><Input value={values.equipment_used} onChangeText={set('equipment_used')} placeholder="Ex.: bioimpedância, adipômetro, fita métrica" accessibilityLabel="Equipamento / método utilizado" /></Field>
        <Field label="Observações técnicas"><Input value={values.technical_notes} onChangeText={set('technical_notes')} placeholder="Ex.: avaliação em jejum, hidratação normal" multiline style={{ minHeight: 74, textAlignVertical: 'top' }} accessibilityLabel="Observações técnicas" /></Field>
        <Field label="Notas visíveis ao aluno"><Input value={values.notes} onChangeText={set('notes')} placeholder="Ex.: boa evolução de massa magra; manter déficit leve" multiline style={{ minHeight: 74, textAlignVertical: 'top' }} accessibilityLabel="Notas visíveis ao aluno" /></Field>
      </Group>
      <View style={{ height: space.xs }} />
    </Sheet>
  );
}
