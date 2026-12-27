'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity, Apple, Award, BarChart3, BookOpen, CalendarRange, ChevronRight, CircleDollarSign, ClipboardList, Cog, Dumbbell, FileText,
  Flag, GraduationCap, KeyRound, Layers, LayoutDashboard, LogOut, Medal, Menu, MessageSquare, Palette, ShieldAlert, Sparkles, Target, UserRound, Users, X,
} from 'lucide-react';
import { initials, ROLE_LABELS } from '@vetor/core';
import { FullScreenLoader, useAuth, useTheme } from './providers';
import { Button } from './ui';
import { publicMediaUrl, supabase } from '@/lib/supabase';

interface NavItem { href: string; label: string; icon: React.ComponentType<{ size?: number }>; ownerOnly?: boolean; visible?: (ctx: ReturnType<typeof useAuth>) => boolean; group: string; }

const NAV: NavItem[] = [
  { href: '/', label: 'Visão geral', icon: LayoutDashboard, group: 'Gestão' },
  { href: '/alunos', label: 'Alunos', icon: Users, group: 'Gestão', visible: (a) => a.isOwner || a.can('can_manage_students') || a.can('can_view_progress') || a.can('can_manage_codes') },
  { href: '/treinadores', label: 'Treinadores', icon: GraduationCap, group: 'Gestão', ownerOnly: true },
  { href: '/treinos', label: 'Treinos personalizados', icon: ClipboardList, group: 'Treinamento', visible: (a) => a.isOwner || a.can('can_create_programs') || a.can('can_edit_programs') || a.can('can_view_progress') },
  { href: '/modelos', label: 'Modelos de treino', icon: Layers, group: 'Treinamento', visible: (a) => a.isOwner || a.can('can_create_programs') || a.can('can_edit_programs') },
  { href: '/periodizacao', label: 'Periodização', icon: CalendarRange, group: 'Treinamento', visible: (a) => a.isOwner || a.can('can_create_programs') || a.can('can_edit_programs') || a.can('can_view_progress') },
  { href: '/codigos', label: 'Códigos de acesso', icon: KeyRound, group: 'Treinamento', visible: (a) => a.isOwner || a.can('can_manage_codes') },
  { href: '/exercicios', label: 'Exercícios', icon: Dumbbell, group: 'Biblioteca', visible: (a) => a.isOwner || a.can('can_manage_catalog') },
  { href: '/aparelhos', label: 'Aparelhos', icon: Activity, group: 'Biblioteca', visible: (a) => a.isOwner || a.can('can_manage_catalog') },
  { href: '/metodos', label: 'Métodos de treinamento', icon: Target, group: 'Biblioteca', visible: (a) => a.isOwner || a.can('can_manage_catalog') },
  { href: '/relatorios', label: 'Relatórios', icon: BarChart3, group: 'Acompanhamento', visible: (a) => a.isOwner || a.can('can_view_reports') },
  { href: '/comunidade', label: 'Comunidade', icon: MessageSquare, group: 'Acompanhamento', visible: (a) => a.isOwner || a.can('can_manage_community') },
  { href: '/desafios', label: 'Desafios e conquistas', icon: Flag, group: 'Acompanhamento', visible: (a) => a.isOwner || a.can('can_manage_challenges') },
  { href: '/conteudos', label: 'Conteúdos e vídeos', icon: BookOpen, group: 'Acompanhamento', visible: (a) => a.isOwner || a.can('can_manage_content') },
  { href: '/perfil', label: 'Meu perfil', icon: UserRound, group: 'Sistema' },
  { href: '/configuracoes', label: 'Configurações', icon: Cog, group: 'Sistema' },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Visão geral', '/alunos': 'Alunos', '/treinadores': 'Treinadores', '/treinos': 'Treinos personalizados', '/modelos': 'Modelos de treino',
  '/periodizacao': 'Periodização', '/codigos': 'Códigos de acesso', '/exercicios': 'Exercícios', '/aparelhos': 'Aparelhos', '/metodos': 'Métodos de treinamento',
  '/relatorios': 'Relatórios', '/comunidade': 'Comunidade', '/desafios': 'Desafios e conquistas', '/conteudos': 'Conteúdos e vídeos', '/configuracoes': 'Configurações', '/aparencia': 'Aparência', '/perfil': 'Meu perfil',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const { user, profile, roles, loading, isStaff, isOwner, signOut, refresh } = auth;
  const { openCustomizer } = useTheme();
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => { setSidebarOpen(false); }, [pathname]);

  useEffect(() => {
    const channel = supabase.channel('admin-profile-status')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles', filter: user ? `id=eq.${user.id}` : undefined }, () => { void refresh(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [user, refresh]);

  const items = useMemo(() => NAV.filter((item) => {
    if (item.ownerOnly && !isOwner) return false;
    return item.visible ? item.visible(auth) : true;
  }), [auth, isOwner]);
  const groups = useMemo(() => Array.from(new Set(items.map((item) => item.group))), [items]);
  const title = ROUTE_TITLES[pathname] ?? (pathname.startsWith('/treinos/') ? 'Construtor de treinos' : pathname.startsWith('/alunos/') ? 'Detalhes do aluno' : 'Painel VETOR');

  if (loading) return <FullScreenLoader label="Abrindo o painel VETOR…" />;
  if (!user) return <FullScreenLoader label="Redirecionando para o login…" />;

  const blocked = profile && profile.status !== 'active';
  if (blocked) {
    return (
      <div className="auth-form-side" style={{ minHeight: '100vh' }}>
        <div className="auth-card" style={{ maxWidth: 460 }}>
          <div className="empty-state" style={{ padding: '20px 4px' }}>
            <div className="empty-icon" style={{ background: 'var(--color-error-container)', color: 'var(--color-on-error-container)' }}><ShieldAlert size={24} /></div>
            <div className="empty-title">{profile.status === 'suspended' ? 'Conta suspensa' : 'Conta arquivada'}</div>
            <p className="empty-desc">{profile.suspension_reason || 'Sua conta não está ativa. Fale com a proprietária para regularizar o acesso.'}</p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <Button variant="secondary" icon={Palette} onClick={openCustomizer}>Aparência</Button>
              <Button variant="secondary" icon={LogOut} onClick={() => void signOut()}>Sair</Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="auth-form-side" style={{ minHeight: '100vh' }}>
        <div className="auth-card" style={{ maxWidth: 480 }}>
          <div className="empty-state" style={{ padding: '20px 4px' }}>
            <div className="empty-icon"><ShieldAlert size={24} /></div>
            <div className="empty-title">Acesso restrito à equipe</div>
            <p className="empty-desc">Esta conta é de aluno. Use o aplicativo VETOR para acessar seus treinos, ou entre com uma conta de treinador ou da proprietária.</p>
            <Button icon={LogOut} onClick={async () => { await signOut(); router.replace('/login'); }}>Sair e entrar com outra conta</Button>
          </div>
        </div>
      </div>
    );
  }

  const avatarUrl = publicMediaUrl('avatars', profile?.avatar_path);
  const roleLabel = roles.map((r) => ROLE_LABELS[r] ?? r).join(' · ');

  return (
    <div className="app-shell">
      {sidebarOpen ? <div className="drawer-backdrop sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-hidden /> : null}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Navegação do painel">
        <Link href="/" className="brand">
          <span className="brand-mark"><Dumbbell size={22} /></span>
          <span><span className="brand-name">VETOR</span><span className="brand-sub">Painel de gestão</span></span>
        </Link>
        <div className="nav-scroll">
          {groups.map((group) => (
            <div key={group}>
              <div className="nav-group-label">{group}</div>
              {items.filter((item) => item.group === group).map((item) => {
                const active = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
                    <Icon size={18} /><span className="grow truncate">{item.label}</span>{active ? <ChevronRight size={14} /> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
        <div className="sidebar-footer">
          <Link href="/aparencia" className={`nav-item ${pathname === '/aparencia' ? 'active' : ''}`}>
            <Palette size={18} /><span className="grow">Aparência</span>
          </Link>
          <div className="user-chip">
            <Link href="/perfil" className="user-chip-link" title="Meu perfil — editar nome e foto">
              <span className="avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : initials(profile?.full_name)}</span>
              <div className="grow">
                <div className="user-chip-name">{profile?.display_name || profile?.full_name || user.email}</div>
                <div className="user-chip-role">{roleLabel}</div>
              </div>
            </Link>
            <button className="btn btn-ghost btn-icon btn-sm" onClick={async () => { await signOut(); router.replace('/login'); }} aria-label="Sair" title="Sair"><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="btn btn-ghost btn-icon mobile-only" onClick={() => setSidebarOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button>
          <div className="topbar-title">{title}</div>
          <div className="topbar-actions">
            <span className="badge badge-primary hide-sm"><Sparkles size={12} /> {roles.includes('owner') ? 'Proprietária' : 'Treinador'}</span>
            <Button variant="ghost" size="sm" icon={Palette} onClick={openCustomizer}>Tema</Button>
          </div>
        </header>
        <main className="main-content">{children}</main>
      </div>

    </div>
  );
}
