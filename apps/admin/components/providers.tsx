'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  DEFAULT_APPEARANCE_PREFERENCE,
  applyHighContrastTokens,
  applyThemeToDocument, getTheme, parseAppearancePreference, resolveColorMode, serializeAppearancePreference, storageKeyForUser,
  type AppearanceMode, type AppearancePreference, type ThemeId,
} from '@vetor/design-tokens';
import { authErrorMessage } from '@vetor/core';
import type { AppRole, CoachPermissions, Profile, UserSettings } from '@vetor/core';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export interface NutritionistProfile {
  user_id: string;
  professional_registration: string;
  council: string;
  registration_uf: string;
  specialty: string | null;
  bio: string | null;
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended';
  verified_at: string | null;
}

export interface CoachProfile {
  user_id: string;
  professional_registration: string;
  council: string;
  registration_uf: string;
  specialty: string | null;
  bio: string | null;
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended';
  verified_at: string | null;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  roles: AppRole[];
  permissions: CoachPermissions | null;
  settings: UserSettings | null;
  nutritionistProfile: NutritionistProfile | null;
  coachProfile: CoachProfile | null;
  loading: boolean;
  isOwner: boolean;
  isCoach: boolean;
  isNutritionist: boolean;
  isStaff: boolean;
  /** Prescrição de dieta: somente nutricionista com CRN verificado (a proprietária/admin não prescreve sem registro). */
  canManageNutrition: boolean;
  /** Prescrição de treino: somente profissional de Educação Física com CREF verificado e permissão de treinos. */
  canPrescribeTraining: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  can: (permission: keyof CoachPermissions) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSettings(row: Record<string, unknown> | null, userId: string): UserSettings | null {
  if (!row) return null;
  return {
    user_id: userId,
    theme_id: String(row.theme_id ?? 'vetor'),
    appearance_mode: (row.appearance_mode as UserSettings['appearance_mode']) ?? 'system',
    high_contrast: Boolean(row.high_contrast),
    reduce_motion: Boolean(row.reduce_motion),
    rest_timer_default_sec: Number(row.rest_timer_default_sec ?? 90),
    auto_start_rest: Boolean(row.auto_start_rest ?? true),
    notifications_enabled: Boolean(row.notifications_enabled ?? true),
    share_activity: Boolean(row.share_activity),
    updated_at: String(row.updated_at ?? ''),
  };
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [permissions, setPermissions] = useState<CoachPermissions | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [nutritionistProfile, setNutritionistProfile] = useState<NutritionistProfile | null>(null);
  const [coachProfile, setCoachProfile] = useState<CoachProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  const loadContext = useCallback(async (nextUser: User | null) => {
    if (!nextUser) {
      setProfile(null); setRoles([]); setPermissions(null); setSettings(null); setNutritionistProfile(null); setCoachProfile(null); return;
    }
    try {
      // Recém-criados (aluno/personal/nutricionista) têm o profile criado pelo trigger
      // handle_new_user; tenta novamente algumas vezes para evitar corrida no 1º login.
      const fetchProfile = () => supabase.from('profiles').select('*').eq('id', nextUser.id).maybeSingle();
      let profileRes = await fetchProfile();
      for (let attempt = 0; attempt < 3 && (profileRes.error || !profileRes.data); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        profileRes = await fetchProfile();
      }
      const [rolesRes, permsRes, settingsRes, nutriRes, coachRes] = await Promise.all([
        supabase.from('user_roles').select('role').eq('user_id', nextUser.id),
        supabase.from('coach_permissions').select('*').eq('user_id', nextUser.id).maybeSingle(),
        supabase.from('user_settings').select('*').eq('user_id', nextUser.id).maybeSingle(),
        supabase.from('nutritionist_profiles').select('*').eq('user_id', nextUser.id).maybeSingle(),
        supabase.from('coach_profiles').select('*').eq('user_id', nextUser.id).maybeSingle(),
      ]);
      if (!mounted.current) return;
      setProfile((profileRes.data as Profile | null) ?? null);
      setRoles(((rolesRes.data ?? []) as Array<{ role: AppRole }>).map((r) => r.role));
      setPermissions((permsRes.data as CoachPermissions | null) ?? null);
      setSettings(mapSettings(settingsRes.data as Record<string, unknown> | null, nextUser.id));
      setNutritionistProfile((nutriRes.data as NutritionistProfile | null) ?? null);
      setCoachProfile((coachRes.data as CoachProfile | null) ?? null);
    } catch {
      if (mounted.current) {
        setProfile(null); setRoles([]); setPermissions(null); setSettings(null); setNutritionistProfile(null); setCoachProfile(null);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        const session: Session | null = data.session;
        setUser(session?.user ?? null);
        await loadContext(session?.user ?? null);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      void loadContext(session?.user ?? null);
      setLoading(false);
    });
    return () => { active = false; mounted.current = false; sub.subscription.unsubscribe(); };
  }, [loadContext]);

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error || !data.session || !data.user) return { error: authErrorMessage(error, 'login') };
      setUser(data.user);
      await loadContext(data.user);
      return { error: null };
    } catch (error) {
      return { error: authErrorMessage(error, 'login') };
    }
  }, [loadContext]);

  const signOut = useCallback(async () => {
    try { await supabase.auth.signOut(); } catch { /* sessão local é limpa de qualquer forma */ }
    setUser(null); setProfile(null); setRoles([]); setPermissions(null); setSettings(null); setNutritionistProfile(null); setCoachProfile(null);
  }, []);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setUser(data.session?.user ?? null);
    await loadContext(data.session?.user ?? null);
  }, [loadContext]);

  const isOwner = roles.includes('owner');
  const isCoach = roles.includes('coach');
  const isNutritionist = roles.includes('nutritionist');
  const can = useCallback((permission: keyof CoachPermissions) => {
    if (isOwner) return true;
    return Boolean(isCoach && permissions?.[permission]);
  }, [isOwner, isCoach, permissions]);
  // Regras profissionais (Brasil): prescrição exige registro verificado (CRN/CREF).
  // A proprietária administra o sistema, mas não prescreve sem possuir o registro.
  const canManageNutrition = isNutritionist && nutritionistProfile?.verification_status === 'verified';
  const canPrescribeTraining = isCoach && coachProfile?.verification_status === 'verified' && (permissions?.can_create_programs === true || permissions?.can_edit_programs === true);

  const value = useMemo<AuthContextValue>(() => ({
    user, profile, roles, permissions, settings, nutritionistProfile, coachProfile, loading, isOwner, isCoach, isNutritionist,
    isStaff: isOwner || isCoach || isNutritionist, canManageNutrition, canPrescribeTraining,
    signIn, signOut, refresh, can,
  }), [user, profile, roles, permissions, settings, nutritionistProfile, coachProfile, loading, isOwner, isCoach, isNutritionist, canManageNutrition, canPrescribeTraining, signIn, signOut, refresh, can]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}

interface ThemeContextValue {
  preference: AppearancePreference;
  active: AppearancePreference;
  isPreviewing: boolean;
  isDark: boolean;
  customizerOpen: boolean;
  preview: (next: AppearancePreference) => void;
  cancelPreview: () => void;
  apply: (next: AppearancePreference) => Promise<{ synced: boolean; error?: string }>;
  reset: () => Promise<{ synced: boolean; error?: string }>;
  setMode: (appearance: AppearanceMode) => Promise<void>;
  setTheme: (themeId: ThemeId) => Promise<void>;
  openCustomizer: () => void;
  closeCustomizer: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function preferenceFromSettings(settings: UserSettings | null): AppearancePreference | null {
  if (!settings) return null;
  return {
    themeId: parseAppearancePreference(JSON.stringify({ themeId: settings.theme_id })).themeId,
    appearance: settings.appearance_mode,
    highContrast: settings.high_contrast,
    reduceMotion: settings.reduce_motion,
  };
}

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, settings, loading } = useAuth();
  const [systemDark, setSystemDark] = useState(false);
  const [preference, setPreference] = useState<AppearancePreference>(DEFAULT_APPEARANCE_PREFERENCE);
  const [previewPref, setPreviewPref] = useState<AppearancePreference | null>(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const handler = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    if (loading) return;
    const key = storageKeyForUser(user?.id);
    let cancelled = false;
    const fromDb = user ? preferenceFromSettings(settings) : null;
    if (fromDb) {
      setPreference(fromDb);
      try { localStorage.setItem(key, serializeAppearancePreference(fromDb)); } catch { /* cache indisponível */ }
      setHydratedKey(key);
      return;
    }
    try {
      const cached = localStorage.getItem(key);
      if (cached) setPreference(parseAppearancePreference(cached));
      else if (user) setPreference(DEFAULT_APPEARANCE_PREFERENCE);
      else setPreference(DEFAULT_APPEARANCE_PREFERENCE);
    } catch {
      setPreference(DEFAULT_APPEARANCE_PREFERENCE);
    }
    setHydratedKey(key);
    return () => { cancelled = true; void cancelled; };
  }, [user, settings, loading]);

  const active = previewPref ?? preference;

  useEffect(() => {
    if (hydratedKey === null) return;
    const base = getTheme(active.themeId, resolveColorMode(active.appearance, systemDark));
    const tokens = active.highContrast ? applyHighContrastTokens(base) : base;
    applyThemeToDocument(tokens, { highContrast: active.highContrast, reduceMotion: active.reduceMotion });
    // Mantém a barra do navegador móvel (acima do topbar) e a área abaixo do app
    // com a mesma cor de fundo do tema ativo — inclusive nos temas alternativos.
    document.documentElement.style.backgroundColor = tokens.background;
    if (document.body) document.body.style.backgroundColor = tokens.background;
    // Atualiza o content no lugar (sem remover nós gerenciados pelo React/Next).
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length) metas.forEach((meta) => meta.setAttribute('content', tokens.background));
    else { const meta = document.createElement('meta'); meta.setAttribute('name', 'theme-color'); meta.setAttribute('content', tokens.background); document.head.appendChild(meta); }
  }, [active, systemDark, hydratedKey]);

  const persist = useCallback(async (next: AppearancePreference): Promise<{ synced: boolean; error?: string }> => {
    const key = storageKeyForUser(user?.id);
    try {
      localStorage.setItem(key, serializeAppearancePreference(next));
      localStorage.removeItem(`${key}.pending`);
    } catch { /* cache local indisponível */ }
    if (!user) return { synced: false };
    const { error } = await supabase.from('user_settings').upsert({
      user_id: user.id,
      theme_id: next.themeId,
      appearance_mode: next.appearance,
      high_contrast: next.highContrast,
      reduce_motion: next.reduceMotion,
    }, { onConflict: 'user_id' });
    if (error) {
      try { localStorage.setItem(`${key}.pending`, serializeAppearancePreference(next)); } catch { /* ignora */ }
      return { synced: false, error: 'Preferência salva neste dispositivo. A sincronização será tentada quando a conexão voltar.' };
    }
    return { synced: true };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const flush = async () => {
      const key = storageKeyForUser(user.id);
      let pendingRaw: string | null = null;
      try { pendingRaw = localStorage.getItem(`${key}.pending`); } catch { return; }
      if (!pendingRaw) return;
      const pending = parseAppearancePreference(pendingRaw);
      const result = await persist(pending);
      if (result.synced) await new Promise((resolve) => setTimeout(resolve, 0));
    };
    window.addEventListener('online', flush);
    void flush();
    return () => window.removeEventListener('online', flush);
  }, [user, persist]);

  const apply = useCallback(async (next: AppearancePreference) => {
    setPreference(next);
    setPreviewPref(null);
    return persist(next);
  }, [persist]);

  const reset = useCallback(async () => {
    setPreference({ ...DEFAULT_APPEARANCE_PREFERENCE });
    setPreviewPref(null);
    return persist({ ...DEFAULT_APPEARANCE_PREFERENCE });
  }, [persist]);

  const value = useMemo<ThemeContextValue>(() => ({
    preference, active, isPreviewing: previewPref !== null, isDark: resolveColorMode(active.appearance, systemDark) === 'dark',
    customizerOpen,
    preview: setPreviewPref,
    cancelPreview: () => setPreviewPref(null),
    apply, reset,
    setMode: async (appearance) => { await apply({ ...preference, appearance }); },
    setTheme: async (themeId) => { await apply({ ...preference, themeId }); },
    openCustomizer: () => setCustomizerOpen(true),
    closeCustomizer: () => { setPreviewPref(null); setCustomizerOpen(false); },
  }), [preference, active, previewPref, customizerOpen, systemDark, apply, reset]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme deve ser usado dentro de ThemeProvider');
  return ctx;
}

type ToastTone = 'success' | 'error' | 'info';
interface ToastItem { id: number; message: string; tone: ToastTone; }
const ToastContext = createContext<{ toast: (message: string, tone?: ToastTone) => void } | null>(null);

function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const remove = useCallback((id: number) => setItems((prev) => prev.filter((t) => t.id !== id)), []);
  const toast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = ++counter.current;
    setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => remove(id), tone === 'error' ? 6500 : 4200);
  }, [remove]);
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.tone}`}>
            {item.tone === 'success' ? <CheckCircle2 size={18} color="var(--color-success)" /> : item.tone === 'error' ? <AlertCircle size={18} color="var(--color-error)" /> : <Info size={18} color="var(--color-info)" />}
            <span className="grow">{item.message}</span>
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => remove(item.id)} aria-label="Fechar aviso"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast deve ser usado dentro de ToastProvider');
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

export function FullScreenLoader({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="loading-block" style={{ minHeight: '60vh' }}>
      <Loader2 className="spin" size={28} color="var(--color-primary)" />
      <span>{label}</span>
    </div>
  );
}
