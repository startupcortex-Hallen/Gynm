import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session, User } from '@supabase/supabase-js';
import {
  DEFAULT_APPEARANCE_PREFERENCE, THEMES, applyHighContrastTokens, getTheme, parseAppearancePreference, resolveColorMode, serializeAppearancePreference, storageKeyForUser, typography, spacing, radii,
  type AppearanceMode, type AppearancePreference, type ColorMode, type ThemeId, type ThemeTokens,
} from '@vetor/design-tokens';
import { authErrorMessage, isDuplicateSignup } from '@vetor/core';
import type { AppRole, Anamnesis, CoachPermissions, Profile, UserSettings } from '@vetor/core';
import { supabase } from './lib/supabase';

export interface CoachProfile {
  user_id: string; professional_registration: string; council: string; registration_uf: string; specialty: string | null; bio: string | null;
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended'; verified_at: string | null;
}

interface AuthContextValue {
  user: User | null; profile: Profile | null; roles: AppRole[]; permissions: CoachPermissions | null; settings: UserSettings | null; coachProfile: CoachProfile | null; canPrescribeTraining: boolean;
  loading: boolean; profileError: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, fullName: string) => Promise<string | null>;
  signOut: () => Promise<void>; refresh: () => Promise<void>;
  saveOnboarding: (data: { full_name: string; anamnesis: Anamnesis; birth_date?: string | null; biological_sex?: string | null; height_cm?: number | null }) => Promise<string | null>;
  updateProfile: (patch: Partial<Profile>, anamnesis?: Anamnesis) => Promise<string | null>;
}
const AuthContext = createContext<AuthContextValue | null>(null);

function mapSettings(row: Record<string, unknown> | null, userId: string): UserSettings | null {
  if (!row) return null;
  return {
    user_id: userId, theme_id: String(row.theme_id ?? 'vetor'), appearance_mode: (row.appearance_mode as UserSettings['appearance_mode']) ?? 'system',
    high_contrast: Boolean(row.high_contrast), reduce_motion: Boolean(row.reduce_motion), rest_timer_default_sec: Number(row.rest_timer_default_sec ?? 90),
    auto_start_rest: row.auto_start_rest == null ? true : Boolean(row.auto_start_rest), notifications_enabled: row.notifications_enabled == null ? true : Boolean(row.notifications_enabled), share_activity: Boolean(row.share_activity),
  };
}

const CONTEXT_CACHE_PREFIX = 'vetor.context.';
const LAST_USER_KEY = 'vetor.lastUser';
interface CachedAuthContext { profile: Profile | null; roles: AppRole[]; permissions: CoachPermissions | null; settings: UserSettings | null; coachProfile?: CoachProfile | null; }
async function readCachedContext(userId: string): Promise<CachedAuthContext | null> {
  try { const raw = await AsyncStorage.getItem(`${CONTEXT_CACHE_PREFIX}${userId}`); return raw ? JSON.parse(raw) as CachedAuthContext : null; } catch { return null; }
}

function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null); const [profile, setProfile] = useState<Profile | null>(null); const [roles, setRoles] = useState<AppRole[]>([]); const [permissions, setPermissions] = useState<CoachPermissions | null>(null); const [settings, setSettings] = useState<UserSettings | null>(null); const [coachProfile, setCoachProfile] = useState<CoachProfile | null>(null);
  const [loading, setLoading] = useState(true); const [profileError, setProfileError] = useState<string | null>(null); const mounted = useRef(true);

  const applyContext = useCallback((cached: CachedAuthContext) => {
    setProfile(cached.profile ?? null); setRoles(cached.roles ?? []); setPermissions(cached.permissions ?? null); setSettings(cached.settings ?? null); setCoachProfile(cached.coachProfile ?? null);
  }, []);

  const loadContext = useCallback(async (nextUser: User | null) => {
    if (!nextUser) { setProfile(null); setRoles([]); setPermissions(null); setSettings(null); setCoachProfile(null); setProfileError(null); return; }
    const cached = await readCachedContext(nextUser.id);
    if (cached && mounted.current) { applyContext(cached); setProfileError(null); }
    try {
      // Após cadastro/login o profile é criado pelo trigger handle_new_user; em
      // conexões lentas pode levar alguns instantes — tenta novamente antes de falhar.
      const fetchProfile = () => supabase.from('profiles').select('*').eq('id', nextUser.id).maybeSingle();
      let pRes = await fetchProfile();
      for (let attempt = 0; attempt < 3 && (pRes.error || !pRes.data); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        pRes = await fetchProfile();
      }
      const [rRes, permRes, sRes, coachRes] = await Promise.all([
        supabase.from('user_roles').select('role').eq('user_id', nextUser.id),
        supabase.from('coach_permissions').select('*').eq('user_id', nextUser.id).maybeSingle(),
        supabase.from('user_settings').select('*').eq('user_id', nextUser.id).maybeSingle(),
        supabase.from('coach_profiles').select('*').eq('user_id', nextUser.id).maybeSingle(),
      ]);
      if (!mounted.current) return;
      if (pRes.error) {
        if (!cached) setProfileError('Não foi possível carregar seu perfil. Verifique a conexão e tente novamente.');
        return;
      }
      const nextProfile = (pRes.data as Profile | null) ?? null;
      const nextRoles = ((rRes.data ?? []) as Array<{ role: AppRole }>).map((r) => r.role);
      const nextPermissions = (permRes.data as CoachPermissions | null) ?? null;
      const nextSettings = mapSettings(sRes.data as Record<string, unknown> | null, nextUser.id);
      const nextCoachProfile = (coachRes.data as CoachProfile | null) ?? null;
      setProfileError(null); setProfile(nextProfile); setRoles(nextRoles); setPermissions(nextPermissions); setSettings(nextSettings); setCoachProfile(nextCoachProfile);
      const snapshot: CachedAuthContext = { profile: nextProfile, roles: nextRoles, permissions: nextPermissions, settings: nextSettings, coachProfile: nextCoachProfile };
      await AsyncStorage.setItem(`${CONTEXT_CACHE_PREFIX}${nextUser.id}`, JSON.stringify(snapshot)).catch(() => {});
      await AsyncStorage.setItem(LAST_USER_KEY, JSON.stringify({ userId: nextUser.id, email: nextUser.email ?? null })).catch(() => {});
    } catch {
      if (mounted.current && !cached) setProfileError('Sem conexão com o servidor. Verifique sua internet e tente novamente.');
    }
  }, [applyContext]);

  useEffect(() => {
    mounted.current = true; let active = true;
    (async () => {
      let sessionUser: User | null = null;
      try {
        const { data } = await supabase.auth.getSession();
        sessionUser = data.session?.user ?? null;
      } catch { sessionUser = null; }
      if (!active) return;
      if (!sessionUser) {
        try {
          const raw = await AsyncStorage.getItem(LAST_USER_KEY);
          if (raw) {
            const last = JSON.parse(raw) as { userId?: string; email?: string | null };
            if (last.userId) {
              const cached = await readCachedContext(last.userId);
              if (cached?.profile) sessionUser = { id: last.userId, email: last.email ?? null } as unknown as User;
            }
          }
        } catch { /* sem cache local */ }
      }
      if (!active) return;
      setUser(sessionUser);
      await loadContext(sessionUser);
      if (active) setLoading(false);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session?.user) { setUser(session.user); void loadContext(session.user); }
      else if (event === 'SIGNED_OUT') { setUser(null); void loadContext(null); }
      setLoading(false);
    });
    return () => { active = false; mounted.current = false; sub.subscription.unsubscribe(); };
  }, [loadContext]);

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error || !data.session || !data.user) return authErrorMessage(error, 'login');
      setUser(data.user); await loadContext(data.user); return null;
    } catch (error) {
      return authErrorMessage(error, 'login');
    }
  }, [loadContext]);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    try {
      const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password, options: { data: { full_name: fullName.trim() } } });
      if (error) return authErrorMessage(error, 'signup');
      if (!data.user || isDuplicateSignup(data.user)) return 'Já existe uma conta com este e-mail. Faça login ou recupere a senha.';
      // Com a confirmação de e-mail desativada no projeto, o Supabase já devolve a
      // sessão e o usuário entra direto (sem precisar fazer login novamente).
      if (!data.session) return 'Conta criada! Confirme seu e-mail para entrar.';
      setUser(data.session.user); await loadContext(data.session.user); return null;
    } catch (error) {
      return authErrorMessage(error, 'signup');
    }
  }, [loadContext]);

  const signOut = useCallback(async () => {
    const uid = user?.id;
    try { await supabase.auth.signOut(); } catch { /* sessão local será limpa de qualquer forma */ }
    if (uid) await AsyncStorage.removeItem(`${CONTEXT_CACHE_PREFIX}${uid}`).catch(() => {});
    await AsyncStorage.removeItem(LAST_USER_KEY).catch(() => {});
    setUser(null); setProfile(null); setRoles([]); setPermissions(null); setSettings(null); setCoachProfile(null);
  }, [user]);
  const refresh = useCallback(async () => { const { data } = await supabase.auth.getSession(); setUser(data.session?.user ?? null); await loadContext(data.session?.user ?? null); }, [loadContext]);

  const saveOnboarding = useCallback(async (data: { full_name: string; anamnesis: Anamnesis; birth_date?: string | null; biological_sex?: string | null; height_cm?: number | null }) => {
    if (!user) return 'Sessão expirada.';
    const { error } = await supabase.from('profiles').update({ full_name: data.full_name.trim(), display_name: data.full_name.trim(), onboarding_completed: true, anamnesis: data.anamnesis, birth_date: data.birth_date || null, biological_sex: data.biological_sex || null, height_cm: data.height_cm ?? null }).eq('id', user.id);
    if (error) return 'Não foi possível salvar sua anamnese. Tente novamente.';
    await refresh(); return null;
  }, [user, refresh]);

  const updateProfile = useCallback(async (patch: Partial<Profile>, anamnesis?: Anamnesis) => {
    if (!user) return 'Sessão expirada.';
    const payload: Record<string, unknown> = {};
    for (const key of ['full_name', 'display_name', 'phone', 'birth_date', 'biological_sex', 'height_cm', 'city', 'bio', 'avatar_path'] as const) { if (key in patch) payload[key] = patch[key]; }
    if (anamnesis) payload.anamnesis = anamnesis;
    const { error } = await supabase.from('profiles').update(payload).eq('id', user.id);
    if (error) return 'Não foi possível salvar as alterações.'; await refresh(); return null;
  }, [user, refresh]);

  const canPrescribeTraining = roles.includes('coach') && coachProfile?.verification_status === 'verified' && (permissions?.can_create_programs === true || permissions?.can_edit_programs === true);
  const value = useMemo<AuthContextValue>(() => ({ user, profile, roles, permissions, settings, coachProfile, canPrescribeTraining, loading, profileError, signIn, signUp, signOut, refresh, saveOnboarding, updateProfile }), [user, profile, roles, permissions, settings, coachProfile, canPrescribeTraining, loading, profileError, signIn, signUp, signOut, refresh, saveOnboarding, updateProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('useAuth fora do AuthProvider'); return ctx; }

interface ThemeContextValue {
  tokens: ThemeTokens; t: ThemeTokens; mode: ColorMode; isDark: boolean; preference: AppearancePreference; active: AppearancePreference; isPreviewing: boolean; fontsLoaded: boolean;
  font: { display: string; body: string }; space: typeof spacing; radius: typeof radii;
  preview: (p: AppearancePreference) => void; cancelPreview: () => void; apply: (p: AppearancePreference) => Promise<{ synced: boolean; error?: string }>; reset: () => Promise<{ synced: boolean; error?: string }>;
  setAppearance: (appearance: AppearanceMode) => Promise<{ synced: boolean; error?: string }>; toggleDarkMode: () => Promise<{ synced: boolean; error?: string }>;
}
const ThemeContext = createContext<ThemeContextValue | null>(null);

function prefFromSettings(settings: UserSettings | null): AppearancePreference | null {
  if (!settings) return null;
  return { themeId: parseAppearancePreference(JSON.stringify({ themeId: settings.theme_id })).themeId, appearance: settings.appearance_mode, highContrast: settings.high_contrast, reduceMotion: settings.reduce_motion };
}

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, settings, loading } = useAuth(); const system = useColorScheme(); const systemDark = system === 'dark';
  const [preference, setPreference] = useState<AppearancePreference>(DEFAULT_APPEARANCE_PREFERENCE); const [previewPref, setPreviewPref] = useState<AppearancePreference | null>(null); const [key, setKey] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    const k = storageKeyForUser(user?.id); let cancelled = false;
    (async () => {
      const db = user ? prefFromSettings(settings) : null;
      if (db) { setPreference(db); await AsyncStorage.setItem(k, serializeAppearancePreference(db)).catch(() => {}); if (!cancelled) setKey(k); return; }
      const cached = await AsyncStorage.getItem(k).catch(() => null);
      if (cancelled) return;
      setPreference(parseAppearancePreference(cached)); setKey(k);
    })();
    return () => { cancelled = true; };
  }, [user, settings, loading]);

  const active = previewPref ?? preference;
  const mode = resolveColorMode(active.appearance, systemDark);
  const base = getTheme(active.themeId, mode);
  const tokens = useMemo(() => active.highContrast ? applyHighContrastTokens(base) : base, [active.highContrast, base]);

  // No navegador (web/PWA/Pages), mantém a cor do chrome do navegador e das áreas
  // acima/abaixo do app iguais ao fundo real do tema selecionado pelo usuário.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const bg = tokens.background;
    document.documentElement.style.backgroundColor = bg;
    document.documentElement.style.colorScheme = mode;
    if (document.body) document.body.style.backgroundColor = bg;
    const rootEl = document.getElementById('root');
    if (rootEl) rootEl.style.backgroundColor = bg;
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    if (metas.length) metas.forEach((meta) => meta.setAttribute('content', bg));
    else { const meta = document.createElement('meta'); meta.setAttribute('name', 'theme-color'); meta.setAttribute('content', bg); document.head.appendChild(meta); }
  }, [tokens, mode]);

  const persist = useCallback(async (next: AppearancePreference) => {
    const k = storageKeyForUser(user?.id);
    await AsyncStorage.setItem(k, serializeAppearancePreference(next)).catch(() => {});
    await AsyncStorage.removeItem(`${k}.pending`).catch(() => {});
    if (!user) return { synced: false };
    const { error } = await supabase.from('user_settings').upsert({ user_id: user.id, theme_id: next.themeId, appearance_mode: next.appearance, high_contrast: next.highContrast, reduce_motion: next.reduceMotion }, { onConflict: 'user_id' });
    if (error) { await AsyncStorage.setItem(`${k}.pending`, serializeAppearancePreference(next)).catch(() => {}); return { synced: false, error: 'Preferência salva neste dispositivo. Vamos sincronizar quando a conexão voltar.' }; }
    return { synced: true };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const flush = async () => { const k = storageKeyForUser(user.id); const pending = await AsyncStorage.getItem(`${k}.pending`).catch(() => null); if (!pending || cancelled) return; const parsed = parseAppearancePreference(pending); await persist(parsed); };
    const timer = setInterval(() => { void flush(); }, 15000); void flush();
    return () => { cancelled = true; clearInterval(timer); };
  }, [user, persist]);

  const apply = useCallback(async (next: AppearancePreference) => { setPreference(next); setPreviewPref(null); return persist(next); }, [persist]);
  const reset = useCallback(async () => { const def = { ...DEFAULT_APPEARANCE_PREFERENCE }; setPreference(def); setPreviewPref(null); return persist(def); }, [persist]);
  const setAppearance = useCallback(async (appearance: AppearanceMode) => apply({ ...active, appearance }), [active, apply]);
  const toggleDarkMode = useCallback(async () => setAppearance(mode === 'dark' ? 'light' : 'dark'), [mode, setAppearance]);

  const value = useMemo<ThemeContextValue>(() => ({
    tokens, t: tokens, mode, isDark: mode === 'dark', preference, active, isPreviewing: previewPref !== null, fontsLoaded: key !== null, font: { display: 'Sora_700Bold', body: 'Manrope_400Regular' }, space: spacing, radius: radii,
    preview: setPreviewPref, cancelPreview: () => setPreviewPref(null), apply, reset, setAppearance, toggleDarkMode,
  }), [tokens, mode, preference, active, previewPref, key, apply, reset, setAppearance, toggleDarkMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
export function useTheme() { const ctx = useContext(ThemeContext); if (!ctx) throw new Error('useTheme fora do ThemeProvider'); return ctx; }

export function AppProviders({ children }: { children: React.ReactNode }) {
  return <AuthProvider><ThemeProvider>{children}</ThemeProvider></AuthProvider>;
}

export const FONT_NAMES = {
  displayBold: 'Sora_700Bold', displayExtra: 'Sora_800ExtraBold',
  regular: 'Manrope_400Regular', medium: 'Manrope_500Medium', semibold: 'Manrope_600SemiBold', bold: 'Manrope_700Bold',
};
export { typography };
