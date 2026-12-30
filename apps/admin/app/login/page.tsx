'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, BarChart3, Dumbbell, Eye, EyeOff, KeyRound, Loader2, LockKeyhole, Mail, Moon, Palette, ShieldCheck, Sparkles, Sun, Target } from 'lucide-react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { useAuth, useTheme } from '@/components/providers';
import { supabase } from '@/lib/supabase';
import { authErrorMessage } from '@vetor/core';

export default function LoginPage() {
  const { user, profile, loading, isStaff, signIn, signOut } = useAuth();
  const { openCustomizer, isDark, setMode: setAppearanceMode } = useTheme();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [resetSent, setResetSent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  useEffect(() => {
    if (!loading && user && isStaff && profile?.status === 'active') router.replace('/');
  }, [loading, user, isStaff, profile, router]);

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Informe um e-mail válido.';
    if (mode === 'login' && password.length < 6) next.password = 'A senha deve ter pelo menos 6 caracteres.';
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      if (mode === 'forgot') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}/redefinir-senha`,
        });
        if (resetError) setError(authErrorMessage(resetError, 'reset'));
        else setResetSent(true);
        return;
      }
      const result = await signIn(email, password);
      if (result.error) setError(result.error);
    } catch (e) {
      setError(authErrorMessage(e, 'login'));
    } finally {
      setSubmitting(false);
    }
  };

  const blockedStudent = !loading && user && !isStaff;

  return (
    <div className="auth-page">
      <section className="auth-art" aria-label="Sobre o LIMOVE">
        <div className="row-between" style={{ position: 'relative', zIndex: 1 }}>
          <div className="brand" style={{ padding: 0, color: 'inherit' }}>
            <span className="brand-mark"><Dumbbell size={22} /></span>
            <span><span className="brand-name">LIMOVE</span><span className="brand-sub" style={{ color: 'inherit', opacity: 0.72 }}>Treino · Nutrição · Assinaturas</span></span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn" style={{ background: 'color-mix(in srgb, var(--color-on-gradient) 14%, transparent)', color: 'inherit', borderColor: 'color-mix(in srgb, var(--color-on-gradient) 24%, transparent)' }} onClick={() => void setAppearanceMode(isDark ? 'light' : 'dark')}>
              {isDark ? <Sun size={16} /> : <Moon size={16} />} {isDark ? 'Modo claro' : 'Modo noturno'}
            </button>
            <button type="button" className="btn" style={{ background: 'color-mix(in srgb, var(--color-on-gradient) 14%, transparent)', color: 'inherit', borderColor: 'color-mix(in srgb, var(--color-on-gradient) 24%, transparent)' }} onClick={openCustomizer}>
              <Palette size={16} /> Aparência
            </button>
          </div>
        </div>
        <div className="auth-art-content">
          <div className="pill" style={{ background: 'color-mix(in srgb, var(--color-on-gradient) 10%, transparent)', color: 'inherit', borderColor: 'color-mix(in srgb, var(--color-on-gradient) 22%, transparent)' }}>
            <Sparkles size={14} /> Treinamento, nutrição e assinaturas
          </div>
          <h1 className="auth-headline">Treino e nutrição.<br /><span>Gestão completa.</span></h1>
          <p>Organize alunos, personais, nutricionistas, biblioteca de exercícios, alimentos, dietas versionadas, periodização e assinaturas InfinitePay em um só lugar.</p>
        </div>
        <div className="auth-features">
          <div className="auth-feature"><Target size={20} /><strong>Treinos sob medida</strong><small>Construtor completo e periodização editável.</small></div>
          <div className="auth-feature"><KeyRound size={20} /><strong>Nutrição profissional</strong><small>Dietas com fotos, porções calculadas e histórico do aluno.</small></div>
          <div className="auth-feature"><BarChart3 size={20} /><strong>Assinaturas e evolução</strong><small>Planos personalizados com liberação validada no servidor.</small></div>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="auth-brand-mobile brand">
            <span className="brand-mark"><Dumbbell size={22} /></span>
            <span><span className="brand-name">LIMOVE</span><span className="brand-sub">Painel de gestão</span></span>
          </div>
          <div className="auth-card">
            {blockedStudent ? (
              <div className="stack" style={{ textAlign: 'center', justifyItems: 'center' }}>
                <div className="empty-icon"><ShieldCheck size={24} /></div>
                <h1 style={{ fontSize: 22 }}>Esta conta é de aluno</h1>
                <p className="secondary small">O painel administrativo é exclusivo para a proprietária, personal trainers e nutricionistas autorizados. Use o aplicativo LIMOVE para acessar seus treinos, sua dieta e sua assinatura.</p>
                <Button variant="secondary" onClick={async () => { await signOut(); setError(null); }}>Entrar com outra conta</Button>
              </div>
            ) : (
              <>
                <div style={{ marginBottom: 20 }}>
                  <span className="badge badge-primary"><LockKeyhole size={12} /> Acesso da equipe</span>
                  <h1 style={{ fontSize: 26, marginTop: 12 }}>{mode === 'login' ? 'Entrar no painel' : 'Recuperar acesso'}</h1>
                  <p className="secondary small" style={{ marginTop: 6 }}>
                    {mode === 'login' ? 'Use sua conta de proprietária ou treinador autorizado.' : 'Enviaremos um link seguro para você criar uma nova senha.'}
                  </p>
                </div>

                {error ? <div style={{ marginBottom: 14 }}><Notice tone="error">{error}</Notice></div> : null}
                {resetSent && mode === 'forgot' ? (
                  <div className="stack">
                    <Notice tone="success">Se este e-mail estiver cadastrado, o link de recuperação chegará em instantes. Verifique também a caixa de spam.</Notice>
                    <Button variant="secondary" onClick={() => { setMode('login'); setResetSent(false); }}>Voltar para o login</Button>
                  </div>
                ) : (
                  <form className="stack" onSubmit={handleSubmit} noValidate>
                    <Field label="E-mail" error={fieldErrors.email} required htmlFor="login-email">
                      <div style={{ position: 'relative' }}>
                        <Mail size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                        <Input id="login-email" type="email" autoComplete="email" placeholder="voce@exemplo.com" value={email} onChange={(e) => { setEmail(e.target.value); setFieldErrors((p) => ({ ...p, email: undefined })); }} invalid={Boolean(fieldErrors.email)} style={{ paddingLeft: 38 }} />
                      </div>
                    </Field>
                    {mode === 'login' ? (
                      <Field label="Senha" error={fieldErrors.password} required htmlFor="login-password">
                        <div style={{ position: 'relative' }}>
                          <LockKeyhole size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-muted)' }} />
                          <Input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Sua senha" value={password} onChange={(e) => { setPassword(e.target.value); setFieldErrors((p) => ({ ...p, password: undefined })); }} invalid={Boolean(fieldErrors.password)} style={{ paddingLeft: 38, paddingRight: 42 }} />
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }} onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                        </div>
                      </Field>
                    ) : null}
                    <div className="row-between">
                      <button type="button" className="small strong" style={{ background: 'none', border: 0, color: 'var(--color-primary)', padding: 0 }} onClick={() => { setMode(mode === 'login' ? 'forgot' : 'login'); setError(null); setResetSent(false); }}>
                        {mode === 'login' ? 'Esqueci minha senha' : 'Voltar para o login'}
                      </button>
                    </div>
                    <Button type="submit" size="lg" className="btn-block" loading={submitting} icon={submitting ? undefined : mode === 'login' ? ArrowRight : Mail}>
                      {mode === 'login' ? 'Entrar' : 'Enviar link de recuperação'}
                    </Button>
                  </form>
                )}
                <div className="divider" style={{ margin: '20px 0 14px' }} />
                <p className="small muted" style={{ textAlign: 'center' }}>As preferências de tema são salvas por usuário e sincronizadas com segurança.</p>
              </>
            )}
          </div>
          <div className="row mobile-only" style={{ justifyContent: 'center', marginTop: 12, gap: 8 }}>
            <Button variant="ghost" size="sm" icon={isDark ? Sun : Moon} onClick={() => void setAppearanceMode(isDark ? 'light' : 'dark')}>{isDark ? 'Modo claro' : 'Modo noturno'}</Button>
            <Button variant="ghost" size="sm" icon={Palette} onClick={openCustomizer}>Aparência</Button>
          </div>
          <p className="tiny muted" style={{ textAlign: 'center', marginTop: 14 }}>LIMOVE · Treinamento, nutrição e assinaturas · Acesso protegido por RLS</p>
        </div>
      </section>
    </div>
  );
}
