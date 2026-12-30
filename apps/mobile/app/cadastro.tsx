import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Button, Field, Header, Input } from '@/components/ui';

export default function SignUpScreen() {
  const { signUp, user, profile, profileError, refresh } = useAuth(); const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  // O cadastro leva direto para a tela principal; a anamnese é opcional (Perfil > Editar anamnese).
  useEffect(() => { if (user && profile) router.replace('/(tabs)/inicio'); }, [user, profile, router]);
  const [fullName, setFullName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [show, setShow] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [info, setInfo] = useState<string | null>(null); const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  const submit = async () => {
    const next: typeof errors = {}; if (fullName.trim().length < 3) next.fullName = 'Informe seu nome completo.'; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Informe um e-mail válido.'; if (password.length < 8) next.password = 'Use pelo menos 8 caracteres.'; if (password !== confirm) next.confirm = 'As senhas não coincidem.'; setErrors(next); if (Object.keys(next).length) return;
    setBusy(true); setError(null); setInfo(null);
    const result = await signUp(email, password, fullName);
    setBusy(false);
    if (result) { if (result.startsWith('Conta criada!')) setInfo(result); else setError(result); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
          <Header title="Criar sua conta" subtitle="Leva menos de um minuto." onBack={() => router.back()} />
          <View style={{ backgroundColor: t.cardBackground, borderColor: t.cardBorder, borderWidth: 1, borderRadius: radius.xl, padding: space.lg, gap: space.md }}>
            {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
            {user && !profile ? (
              <View style={{ alignItems: 'center', gap: 10, paddingVertical: 12 }}>
                <ActivityIndicator color={t.primary} />
                <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 14, color: t.textSecondary, textAlign: 'center' }}>Conta criada! Preparando seu acesso…</Text>
                {profileError ? <><AlertBanner tone="warning">{profileError}</AlertBanner><Button title="Tentar novamente" variant="secondary" onPress={() => void refresh()} full /></> : null}
              </View>
            ) : user && profile ? (
              <View style={{ alignItems: 'center', gap: 8, paddingVertical: 12 }}>
                <ActivityIndicator color={t.primary} />
                <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 14, color: t.textSecondary, textAlign: 'center' }}>Conta criada! Entrando no aplicativo…</Text>
              </View>
            ) : info ? <><AlertBanner tone="success">{info}</AlertBanner><Button title="Ir para o login" onPress={() => router.replace('/login')} full /></> : (
              <>
                <Field label="Nome completo" error={errors.fullName}><Input value={fullName} onChangeText={(v) => { setFullName(v); setErrors((p) => ({ ...p, fullName: undefined })); }} placeholder="Como você quer ser chamado" autoComplete="name" invalid={Boolean(errors.fullName)} /></Field>
                <Field label="E-mail" error={errors.email}><Input value={email} onChangeText={(v) => { setEmail(v); setErrors((p) => ({ ...p, email: undefined })); }} placeholder="voce@exemplo.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" invalid={Boolean(errors.email)} /></Field>
                <Field label="Senha" error={errors.password} hint="Mínimo de 8 caracteres."><View style={{ justifyContent: 'center' }}><Input value={password} onChangeText={(v) => { setPassword(v); setErrors((p) => ({ ...p, password: undefined })); }} placeholder="Crie uma senha" secureTextEntry={!show} autoComplete="new-password" invalid={Boolean(errors.password)} style={{ paddingRight: 48 }} /><Pressable onPress={() => setShow((v) => !v)} hitSlop={8} accessibilityLabel={show ? 'Ocultar senha' : 'Mostrar senha'} style={{ position: 'absolute', right: 12 }}><Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={t.textMuted} /></Pressable></View></Field>
                <Field label="Confirmar senha" error={errors.confirm}><Input value={confirm} onChangeText={(v) => { setConfirm(v); setErrors((p) => ({ ...p, confirm: undefined })); }} placeholder="Repita a senha" secureTextEntry={!show} autoComplete="new-password" invalid={Boolean(errors.confirm)} /></Field>
                <Button title="Criar minha conta" onPress={() => void submit()} loading={busy} full icon="person-add-outline" />
              </>
            )}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5 }}><Text style={{ color: t.textSecondary, fontFamily: FONT_NAMES.regular, fontSize: 14 }}>Já tem uma conta?</Text><Link href="/login" style={{ color: t.primary, fontFamily: FONT_NAMES.bold, fontSize: 14 }}>Entrar</Link></View>
          <Text style={{ textAlign: 'center', fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, lineHeight: 17 }}>Ao criar a conta, você terá o papel de aluno. O treino será vinculado quando você resgatar o código entregue pela equipe.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
