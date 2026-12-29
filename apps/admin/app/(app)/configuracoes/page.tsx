'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Cog, Palette, Save, ShieldCheck, Smartphone, UserCog } from 'lucide-react';
import { useAuth, useTheme, useToast } from '@/components/providers';
import { Badge, Button, Field, Input, Notice, PageHeader, Select, Textarea, Toggle, formatSupabaseError } from '@/components/ui';
import { THEME_PRESENTATION } from '@vetor/design-tokens';
import { supabase } from '@/lib/supabase';

export default function SettingsPage() {
  const { profile, roles, isOwner, isNutritionist, user } = useAuth(); const { openCustomizer, preference, active, apply, isDark, setMode } = useTheme(); const { toast } = useToast();
  const [appName, setAppName] = useState('LIMOVE'); const [guidelines, setGuidelines] = useState(''); const [community, setCommunity] = useState(true); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('app_settings').select('key, value');
    if (error) toast(formatSupabaseError(error), 'error');
    const rows = (data ?? []) as Array<{ key: string; value: unknown }>;
    setAppName(String(rows.find((r) => r.key === 'app_name')?.value ?? 'LIMOVE')); setCommunity(Boolean(rows.find((r) => r.key === 'community_enabled')?.value)); setGuidelines(String(rows.find((r) => r.key === 'community_guidelines')?.value ?? '')); setLoading(false);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.from('app_settings').upsert([{ key: 'app_name', value: appName.trim() || 'LIMOVE', updated_by: user?.id ?? null }, { key: 'community_enabled', value: community, updated_by: user?.id ?? null }, { key: 'community_guidelines', value: guidelines, updated_by: user?.id ?? null }], { onConflict: 'key' });
      if (error) throw error; toast('Configurações gerais salvas.', 'success');
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setBusy(false); }
  };
  const quickTheme = async (themeId: typeof active.themeId) => { const result = await apply({ ...preference, themeId }); toast(result.synced ? 'Tema aplicado e sincronizado.' : 'Tema aplicado neste dispositivo.', result.synced ? 'success' : 'info'); };

  return (
    <div className="stack">
      <PageHeader title="Configurações" subtitle="Aparência individual, dados da conta e configurações gerais do aplicativo particular." />

      <div className="split">
        <div className="stack">
          <section className="card stack">
            <div className="row-between"><div className="row"><Palette size={19} color="var(--color-primary)" /><div><h2 className="card-title">Aparência</h2><p className="small muted">Preferência individual salva em user_settings e sincronizada entre dispositivos.</p></div></div><Badge tone="primary">{THEME_PRESENTATION.find((t) => t.id === active.themeId)?.name} · {active.appearance === 'system' ? 'automático' : active.appearance === 'dark' ? 'escuro' : 'claro'}</Badge></div>
            <Toggle checked={isDark} onChange={(value) => void setMode(value ? 'dark' : 'light')} label="Modo noturno" description="Ativa o tema escuro em todas as telas do painel. Desative para usar o modo claro." />
            <div className="row">{THEME_PRESENTATION.map((t) => <Button key={t.id} variant={preference.themeId === t.id ? 'primary' : 'secondary'} size="sm" onClick={() => void quickTheme(t.id)}>{t.name}</Button>)}</div>
            <div className="row"><Button icon={Palette} onClick={openCustomizer}>Personalizar tema e modo</Button><Link href="/aparencia" className="btn btn-ghost">Abrir estúdio de aparência</Link></div>
          </section>

          {isOwner ? (
            <section className="card stack">
              <div><h2 className="card-title">Configurações do aplicativo</h2><p className="small muted">Visíveis apenas para a proprietária. A cobrança obrigatória, a integração InfinitePay e a auditoria ficam em Sistema → Administração.</p></div>
              {loading ? <div className="skeleton" style={{ height: 130 }} /> : (
                <>
                  <Field label="Nome do aplicativo"><Input value={appName} onChange={(e) => setAppName(e.target.value)} /></Field>
                  <Toggle checked={community} onChange={setCommunity} label="Módulo Comunidade ativado" description="Feed, comentários, curtidas, desafios privados e compartilhamento de conquistas. Treinos e evolução continuam funcionando normalmente se desativado." />
                  <Field label="Orientações da comunidade"><Textarea rows={3} value={guidelines} onChange={(e) => setGuidelines(e.target.value)} /></Field>
                  <div><Button icon={Save} loading={busy} onClick={() => void save()}>Salvar configurações</Button></div>
                </>
              )}
            </section>
          ) : <Notice tone="info">As configurações gerais do aplicativo são editáveis apenas pela proprietária.</Notice>}
        </div>

        <aside className="stack">
          <section className="card stack">
            <div className="row"><UserCog size={18} color="var(--color-primary)" /><h2 className="card-title">Sua conta</h2></div>
            <div><div className="strong">{profile?.full_name}</div><div className="small secondary">{profile?.email ?? user?.email}</div></div>
            <div className="builder-meta-row"><span className="secondary">Papéis</span><span className="row" style={{ gap: 4 }}>{roles.map((r) => <Badge key={r} tone="primary">{r === 'owner' ? 'Proprietária' : r === 'coach' ? 'Personal trainer' : r === 'nutritionist' ? 'Nutricionista' : 'Aluno'}</Badge>)}</span></div>
            <div className="builder-meta-row"><span className="secondary">Acesso</span><strong>{isOwner ? 'Administrativo total' : isNutritionist ? 'Nutrição conforme vínculos e verificação' : 'Conforme permissões e vínculos'}</strong></div>
            <p className="small muted">O acesso é definido por papéis (owner, coach, nutritionist, student), permissões delegadas, verificação profissional e vínculos com alunos. O personal trainer não recebe acesso às dietas.</p>
          </section>
          <section className="card stack">
            <div className="row"><ShieldCheck size={18} color="var(--color-primary)" /><h2 className="card-title">Segurança e privacidade</h2></div>
            <ul className="list-clean small secondary">
              <li>• RLS habilitada em todas as tabelas públicas.</li>
              <li>• Códigos de treino armazenados apenas como hash, com resgate transacional e limite de tentativas.</li>
              <li>• Fotos de evolução em bucket privado, acessíveis somente ao próprio aluno.</li>
              <li>• Papéis nunca são aceitos do frontend; o cadastro público cria apenas alunos.</li>
              <li>• Exclusão de contas é lógica (arquivamento) para preservar histórico.</li>
            </ul>
          </section>
          <section className="card stack">
            <div className="row"><Smartphone size={18} color="var(--color-primary)" /><h2 className="card-title">Aplicativo do aluno</h2></div>
            <p className="small secondary">O app Expo usa os mesmos tokens de tema e sincroniza a preferência individual pelo mesmo registro em <span className="mono">user_settings</span>.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
