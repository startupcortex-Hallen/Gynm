import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Button, Field, IconButton, Input } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { authErrorMessage } from '@vetor/core';

export default function LoginScreen() {
  const { signIn, user, profile, roles, loading, profileError, refresh } = useAuth(); const { tokens: t, space, radius, isDark, toggleDarkMode } = useTheme(); const router = useRouter();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [show, setShow] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  useEffect(() => {
    if (loading || !user) return;
    if (roles.includes('student')) router.replace(profile?.onboarding_completed ? '/(tabs)/inicio' : '/onboarding');
    else if (profile) router.replace('/');
  }, [loading, user, profile, roles, router]);

  const submit = async () => {
    const next: typeof errors = {}; if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Informe um e-mail válido.'; if (password.length < 6) next.password = 'Informe sua senha.'; setErrors(next); if (Object.keys(next).length) return;
    setBusy(true); setError(null); const result = await signIn(email, password); setBusy(false); if (result) setError(result);
  };
  const forgot = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Digite seu e-mail acima para recuperar a senha.'); return; }
    try {
      const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: 'vetor://login' });
      if (e) setError(authErrorMessage(e, 'reset')); else Alert.alert('Verifique seu e-mail', 'Se este e-mail estiver cadastrado, enviaremos um link seguro para redefinir a senha.');
    } catch (e) { setError(authErrorMessage(e, 'reset')); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.xl, justifyContent: 'center', gap: space.xl }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="barbell" size={22} color={t.onPrimary} /></View><View><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 22, letterSpacing: 2.5, color: t.textPrimary }}>LIMOVE</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 9, letterSpacing: 1.2, color: t.textMuted, textTransform: 'uppercase' }}>Treino, nutrição e evolução</Text></View></View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <IconButton icon={isDark ? 'sunny-outline' : 'moon-outline'} label={isDark ? 'Desativar modo noturno' : 'Ativar modo noturno'} onPress={() => void toggleDarkMode()} />
              <IconButton icon="color-palette-outline" label="Aparência" onPress={() => router.push('/aparencia')} />
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <View style={{ alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: t.primaryContainer }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, color: t.onPrimaryContainer }}>APLICATIVO DO ALUNO</Text></View>
            <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 34, lineHeight: 39, letterSpacing: -1, color: t.textPrimary }}>Treine com clareza.{'\n'}Alimente-se com <Text style={{ color: t.primary }}>propósito.</Text></Text>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 15, lineHeight: 22, color: t.textSecondary }}>Acesse seu treino e sua dieta, registre séries e refeições, acompanhe sua evolução e gerencie sua assinatura — inclusive offline no treino.</Text>
          </View>

          <View style={{ backgroundColor: t.cardBackground, borderColor: t.cardBorder, borderWidth: 1, borderRadius: radius.xl, padding: space.lg, gap: space.md, shadowColor: t.shadow, shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 4 }}>
            {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
            {user && !profile && profileError ? <><AlertBanner tone="warning">{profileError}</AlertBanner><Button title="Tentar carregar meu perfil" variant="secondary" onPress={() => void refresh()} full /></> : null}
            <Field label="E-mail" error={errors.email}>
              <Input value={email} onChangeText={(v) => { setEmail(v); setErrors((p) => ({ ...p, email: undefined })); }} placeholder="voce@exemplo.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" invalid={Boolean(errors.email)} />
            </Field>
            <Field label="Senha" error={errors.password}>
              <View style={{ justifyContent: 'center' }}>
                <Input value={password} onChangeText={(v) => { setPassword(v); setErrors((p) => ({ ...p, password: undefined })); }} placeholder="Sua senha" secureTextEntry={!show} autoComplete="password" invalid={Boolean(errors.password)} style={{ paddingRight: 48 }} />
                <Pressable onPress={() => setShow((v) => !v)} accessibilityRole="button" accessibilityLabel={show ? 'Ocultar senha' : 'Mostrar senha'} hitSlop={8} style={{ position: 'absolute', right: 12 }}><Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={t.textMuted} /></Pressable>
              </View>
            </Field>
            <Pressable onPress={() => void forgot()} hitSlop={8} style={{ alignSelf: 'flex-end' }}><Text style={{ color: t.primary, fontFamily: FONT_NAMES.bold, fontSize: 13 }}>Esqueci minha senha</Text></Pressable>
            <Button title="Entrar" onPress={() => void submit()} loading={busy} full icon="log-in-outline" />
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5 }}><Text style={{ color: t.textSecondary, fontFamily: FONT_NAMES.regular, fontSize: 14 }}>Ainda não tem conta?</Text><Link href="/cadastro" style={{ color: t.primary, fontFamily: FONT_NAMES.bold, fontSize: 14 }}>Criar conta</Link></View>
          </View>
          <Text style={{ textAlign: 'center', fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, lineHeight: 17 }}>Seu acesso é individual e protegido. O treino é liberado por código seguro entregue pela equipe, e a dieta pela nutricionista vinculada.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
