'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Dumbbell, Eye, EyeOff, LockKeyhole, Moon, Palette, Sun } from 'lucide-react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { useTheme } from '@/components/providers';
import { supabase } from '@/lib/supabase';

export default function ResetPasswordPage() {
  const router = useRouter();
  const { openCustomizer, isDark, setMode } = useTheme();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setHasSession(Boolean(data.session));
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || session) { setHasSession(true); setReady(true); }
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) { setError('Use uma senha com pelo menos 8 caracteres.'); return; }
    if (password !== confirm) { setError('As senhas não coincidem.'); return; }
    setBusy(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) setError(updateError.message.includes('should be different') ? 'A nova senha deve ser diferente da atual.' : 'Não foi possível atualizar a senha. Solicite um novo link.');
      else { setDone(true); window.setTimeout(() => router.replace('/login'), 1800); }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-form-side" style={{ minHeight: '100vh' }}>
      <div className="auth-form-wrap">
        <div className="row" style={{ justifyContent: 'center', marginBottom: 18 }}>
          <div className="brand" style={{ padding: 0 }}><span className="brand-mark"><Dumbbell size={22} /></span><span><span className="brand-name">LIMOVE</span><span className="brand-sub">Redefinir senha</span></span></div>
        </div>
        <div className="auth-card stack">
          {done ? (
            <div className="empty-state" style={{ padding: '12px 4px' }}>
              <div className="empty-icon"><CheckCircle2 size={24} /></div>
              <div className="empty-title">Senha atualizada</div>
              <p className="empty-desc">Você será direcionado para o login.</p>
            </div>
          ) : !ready ? (
            <p className="secondary">Validando link seguro…</p>
          ) : !hasSession ? (
            <>
              <div className="empty-icon"><LockKeyhole size={24} /></div>
              <h1 style={{ fontSize: 22 }}>Link inválido ou expirado</h1>
              <p className="secondary small">Abra novamente o link enviado para seu e-mail ou solicite uma nova recuperação na tela de login.</p>
              <Button onClick={() => router.replace('/login')}>Voltar para o login</Button>
            </>
          ) : (
            <>
              <div>
                <span className="badge badge-primary"><LockKeyhole size={12} /> Segurança da conta</span>
                <h1 style={{ fontSize: 24, marginTop: 10 }}>Crie uma nova senha</h1>
                <p className="secondary small" style={{ marginTop: 4 }}>Mínimo de 8 caracteres.</p>
              </div>
              {error ? <Notice tone="error">{error}</Notice> : null}
              <form className="stack" onSubmit={submit}>
                <Field label="Nova senha" required htmlFor="new-password">
                  <div style={{ position: 'relative' }}>
                    <Input id="new-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Nova senha" style={{ paddingRight: 42 }} />
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }} onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                </Field>
                <Field label="Confirmar nova senha" required htmlFor="confirm-password">
                  <Input id="confirm-password" type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repita a nova senha" />
                </Field>
                <Button type="submit" size="lg" loading={busy}>Salvar nova senha</Button>
              </form>
            </>
          )}
        </div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 14, gap: 8 }}>
          <Button variant="ghost" size="sm" icon={isDark ? Sun : Moon} onClick={() => void setMode(isDark ? 'light' : 'dark')}>{isDark ? 'Modo claro' : 'Modo noturno'}</Button>
          <Button variant="ghost" size="sm" icon={Palette} onClick={openCustomizer}>Aparência</Button>
        </div>
      </div>
    </div>
  );
}
