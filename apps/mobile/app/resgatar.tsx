import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Button, Field, Header, Input, Screen } from '@/components/ui';
import { formatTrainingCode } from '@vetor/core';
import { supabase } from '@/lib/supabase';
import { flushQueue, loadActiveTraining } from '@/lib/training';

function friendlyError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('muitas tentativas')) return 'Muitas tentativas de resgate. Aguarde 15 minutos e tente novamente.';
  if (lower.includes('conferem')) return 'Nome ou número não conferem com este código. Confira exatamente como o instrutor cadastrou.';
  if (lower.includes('informe seu nome e número')) return 'Informe seu nome e número de telefone para resgatar este código.';
  if (lower.includes('não está ativa')) return 'Sua conta não está ativa. Fale com seu instrutor.';
  return 'Código inválido ou indisponível. Confira os caracteres, o nome e o número e tente novamente.';
}

export default function RedeemScreen() {
  const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const { user, profile } = useAuth();
  const [name, setName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!user) { setError('Entre na sua conta para resgatar o código.'); return; }
    const raw = code.replace(/[^A-Za-z0-9]/g, ''); if (raw.length !== 12) { setError('Digite os 12 caracteres do código.'); return; }
    if (name.trim().length < 3) { setError('Informe seu nome completo, igual ao cadastrado pelo instrutor.'); return; }
    const digits = phone.replace(/\D/g, ''); if (digits.length < 10) { setError('Informe seu número com DDD. Ex.: (11) 99999-9999.'); return; }
    setBusy(true); setStep('Validando nome, número e código…');
    try {
      let result = await supabase.rpc('redeem_training_code', { p_code: code, p_name: name.trim(), p_phone: phone.trim() });
      if (result.error && /could not find the function|schema cache/i.test(result.error.message)) {
        result = await supabase.rpc('redeem_training_code', { p_code: code });
      }
      if (result.error) throw result.error;
      setStep('Baixando o treino para usar offline…');
      await loadActiveTraining(user.id, { force: true });
      void flushQueue();
      router.replace('/(tabs)/treino?resgatado=1');
    } catch (e) { const msg = e instanceof Error ? e.message : (typeof e === 'object' && e && 'message' in e ? String((e as { message?: string }).message ?? '') : ''); setError(friendlyError(msg)); }
    finally { setBusy(false); setStep(null); }
  };

  return (
    <Screen>
      <Header title="Resgatar treino" subtitle="Entre com sua conta e informe nome, número e código" onBack={() => router.back()} right={<View />} />
      <View style={{ gap: space.md, paddingTop: space.md }}>
          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={{ width: 68, height: 68, borderRadius: 24, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="key-outline" size={30} color={t.onPrimaryContainer} /></View>
            <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary, textAlign: 'center', letterSpacing: -0.5 }}>Tenho um código de treino</Text>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, color: t.textSecondary, textAlign: 'center', lineHeight: 20, maxWidth: 340 }}>O instrutor gera o código com o seu nome e número. Preencha exatamente como ele cadastrou: o treino é validado e baixado para o seu celular.</Text>
          </View>
          {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
          {step ? <AlertBanner tone="info">{step}</AlertBanner> : null}
          <View style={{ backgroundColor: t.cardBackground, borderColor: t.cardBorder, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md }}>
            <Field label="Seu nome completo"><Input value={name} onChangeText={(v) => { setName(v); setError(null); }} placeholder="Nome e sobrenome" autoComplete="name" autoFocus={!name} invalid={Boolean(error)} returnKeyType="next" /></Field>
            <Field label="Seu número (WhatsApp) com DDD"><Input value={phone} onChangeText={(v) => { setPhone(v); setError(null); }} placeholder="(11) 99999-9999" keyboardType="phone-pad" autoComplete="tel" invalid={Boolean(error)} /></Field>
            <Field label="Código de acesso" hint="Exemplo: ABCD-EFGH-JKLM">
              <Input value={code} onChangeText={(v) => { setCode(formatTrainingCode(v)); setError(null); }} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} maxLength={14} style={{ textAlign: 'center', fontFamily: FONT_NAMES.displayBold, fontSize: 22, letterSpacing: 2, minHeight: 58, borderColor: t.primary }} invalid={Boolean(error)} accessibilityLabel="Código de acesso" />
            </Field>
            <Button title={busy ? 'Preparando seu treino…' : 'Resgatar e baixar treino'} icon="cloud-download-outline" onPress={() => void submit()} loading={busy} full />
          </View>
          <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 12, flexDirection: 'row', gap: 9 }}>
            <Ionicons name="cloud-offline-outline" size={19} color={t.primary} />
            <Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>Ao resgatar, o planejamento completo (dias, datas, exercícios, aparelhos com ícones em 3D e cargas) fica salvo no seu celular. Você poderá treinar sem internet na academia e sincronizar os registros depois.</Text>
          </View>
      </View>
    </Screen>
  );
}
