'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Cog, PlugZap, Save, ShieldCheck } from 'lucide-react';
import { formatDateTime } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Field, Input, Notice, PageHeader, Toggle, formatSupabaseError } from '@/components/ui';
import { DataTable, type Column } from '@/components/data-table';
import { supabase } from '@/lib/supabase';

interface AuditRow { id: number; actor_id: string | null; action: string; entity_type: string; entity_id: string | null; created_at: string; actor?: { full_name: string } | null; }
interface HealthInfo {
  ok: boolean; service?: string;
  checks?: Record<string, boolean>;
  integrations?: { infinitepay?: { configured: boolean; handleConfigured: boolean; apiKeyConfigured: boolean; webhookUrlConfigured: boolean; appUrlConfigured: boolean; recurrenceOfficial: boolean }; webhookPath?: string; note?: string };
}

export default function AdministrationPage() {
  const { isOwner, user } = useAuth(); const { toast } = useToast();
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ app_name: 'LIMOVE', community_enabled: true, subscriptions_enforced: false, community_guidelines: '' });
  const [health, setHealth] = useState<HealthInfo | null>(null); const [audit, setAudit] = useState<AuditRow[]>([]); const [auditLoading, setAuditLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const { data, error: se } = await supabase.from('app_settings').select('key, value'); if (se) throw se;
      const map = new Map(((data ?? []) as Array<{ key: string; value: unknown }>).map((r) => [r.key, r.value]));
      setForm({
        app_name: String(map.get('app_name') ?? 'LIMOVE').replace(/^"|"$/g, ''),
        community_enabled: map.get('community_enabled') === true,
        subscriptions_enforced: map.get('subscriptions_enforced') === true,
        community_guidelines: typeof map.get('community_guidelines') === 'string' ? map.get('community_guidelines') as string : '',
      });
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try { const { data, error: e } = await supabase.from('audit_log').select('id, actor_id, action, entity_type, entity_id, created_at, actor:profiles!audit_log_actor_id_fkey(full_name)').order('created_at', { ascending: false }).limit(80); if (e) throw e; setAudit((data ?? []) as unknown as AuditRow[]); }
    catch { setAudit([]); } finally { setAuditLoading(false); }
  }, []);

  useEffect(() => { void load(); void loadAudit(); fetch('/api/health').then((r) => r.json()).then((j) => setHealth(j as HealthInfo)).catch(() => setHealth(null)); }, [load, loadAudit]);

  const save = async () => {
    setSaving(true);
    try {
      const { error: e } = await supabase.from('app_settings').upsert([
        { key: 'app_name', value: form.app_name.trim() || 'LIMOVE', updated_by: user?.id ?? null },
        { key: 'community_enabled', value: form.community_enabled, updated_by: user?.id ?? null },
        { key: 'subscriptions_enforced', value: form.subscriptions_enforced, updated_by: user?.id ?? null },
        { key: 'community_guidelines', value: form.community_guidelines, updated_by: user?.id ?? null },
      ], { onConflict: 'key' });
      if (e) throw e;
      toast(form.subscriptions_enforced ? 'Configurações salvas. A cobrança obrigatória está ATIVA e o RLS já aplica os recursos dos planos.' : 'Configurações salvas. A cobrança obrigatória está desativada: todos os alunos ativos mantêm acesso completo.', 'success');
      await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSaving(false); }
  };

  const auditColumns: Column<AuditRow>[] = [
    { key: 'when', label: 'Quando', sortValue: (r) => r.created_at, render: (r) => <span className="small secondary">{formatDateTime(r.created_at)}</span> },
    { key: 'actor', label: 'Ator', render: (r) => <span className="small">{r.actor?.full_name ?? (r.actor_id ? r.actor_id.slice(0, 8) : 'Sistema/servidor')}</span> },
    { key: 'action', label: 'Ação', render: (r) => <Badge tone="neutral">{r.action}</Badge> },
    { key: 'entity', label: 'Entidade', render: (r) => <span className="small mono">{r.entity_type}{r.entity_id ? ` · ${r.entity_id.slice(0, 12)}` : ''}</span> },
  ];

  if (!isOwner) return <div className="stack"><PageHeader title="Administração" /><Notice tone="warning">Área exclusiva da proprietária.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Administração" subtitle="Configurações globais do LIMOVE, controle de cobrança obrigatória, status das integrações e auditoria." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="split">
        <div className="stack">
          <section className="card stack">
            <div className="row"><Cog size={19} color="var(--color-primary)" /><div><h2 className="card-title">Configurações do aplicativo</h2><p className="small muted">Somente a proprietária edita. Alterações valem imediatamente para todos os usuários.</p></div></div>
            {loading ? <div className="skeleton" style={{ height: 180 }} /> : (
              <>
                <Field label="Nome do aplicativo" hint="Exibido no painel e usado como referência interna."><Input value={form.app_name} onChange={(e) => setForm((p) => ({ ...p, app_name: e.target.value }))} /></Field>
                <Toggle checked={form.community_enabled} onChange={(v) => setForm((p) => ({ ...p, community_enabled: v }))} label="Módulo Comunidade ativado" description="Feed, comentários, curtidas, desafios privados e compartilhamento. Se desativado, publicações novas são bloqueadas; treinos, nutrição e evolução continuam." />
                <Toggle checked={form.subscriptions_enforced} onChange={(v) => setForm((p) => ({ ...p, subscriptions_enforced: v }))} label="Exigir assinatura para liberar recursos (cobrança obrigatória)" description="Quando ATIVO, o RLS e os RPCs só liberam os recursos marcados no plano vigente do aluno (ativo, teste ou atraso dentro do período). Conta, configurações e histórico de sessões/evolução continuam legíveis. Quando DESATIVADO, todos os alunos ativos mantêm acesso completo (compatível com o uso atual)." />
                {form.subscriptions_enforced ? <Notice tone="warning">Atenção: com a cobrança obrigatória ativa, alunos sem assinatura vigente perdem acesso a treino, nutrição, biblioteca, comunidade, desafios e anatomia 3D, exceto históricos já legíveis. Crie planos e assinaturas antes de ativar em produção.</Notice> : <Notice tone="info">Cobrança obrigatória desativada: o app continua liberando tudo para alunos ativos. Planos, checkout InfinitePay e assinaturas já podem ser testados normalmente.</Notice>}
                <Field label="Orientações da comunidade"><textarea className="textarea" rows={3} value={form.community_guidelines} onChange={(e) => setForm((p) => ({ ...p, community_guidelines: e.target.value }))} /></Field>
                <div><Button icon={Save} loading={saving} onClick={() => void save()}>Salvar configurações</Button></div>
              </>
            )}
          </section>

          <section className="card stack">
            <div className="row-between"><div className="row"><Activity size={19} color="var(--color-primary)" /><div><h2 className="card-title">Auditoria recente</h2><p className="small muted">Últimos registros de audit_log (treinos, dietas, alimentos, assinaturas e contas).</p></div></div><Button variant="secondary" size="sm" icon={Activity} onClick={() => void loadAudit()} loading={auditLoading}>Atualizar</Button></div>
            <DataTable rows={audit} columns={auditColumns} loading={auditLoading} emptyIcon={ShieldCheck} emptyTitle="Nenhum registro de auditoria" emptyDescription="As ações auditadas aparecem aqui conforme o uso do painel." pageSize={8} />
          </section>
        </div>

        <aside className="stack">
          <section className="card stack">
            <div className="row"><ShieldCheck size={18} color="var(--color-primary)" /><h2 className="card-title">Saúde do servidor</h2></div>
            {health ? (
              <>
                <div className="builder-meta-row"><span className="secondary">Serviço</span><Badge tone={health.ok ? 'success' : 'error'}>{health.ok ? 'Operacional' : 'Verifique a configuração'}</Badge></div>
                {Object.entries(health.checks ?? {}).map(([key, value]) => <div key={key} className="builder-meta-row"><span className="secondary mono">{key}</span><Badge tone={value ? 'success' : 'error'}>{value ? 'OK' : 'Ausente'}</Badge></div>)}
              </>
            ) : <div className="small muted">Não foi possível consultar /api/health.</div>}
          </section>

          <section className="card stack">
            <div className="row"><PlugZap size={18} color="var(--color-primary)" /><h2 className="card-title">InfinitePay — Checkout Integrado</h2></div>
            {health?.integrations?.infinitepay ? (
              <>
                <div className="builder-meta-row"><span className="secondary">Integração configurada</span><Badge tone={health.integrations.infinitepay.configured ? 'success' : 'warning'}>{health.integrations.infinitepay.configured ? 'Sim' : 'Não'}</Badge></div>
                <div className="builder-meta-row"><span className="secondary">Handle</span><Badge tone={health.integrations.infinitepay.handleConfigured ? 'success' : 'warning'}>{health.integrations.infinitepay.handleConfigured ? 'Definida' : 'Ausente'}</Badge></div>
                <div className="builder-meta-row"><span className="secondary">API Key (servidor)</span><Badge tone={health.integrations.infinitepay.apiKeyConfigured ? 'success' : 'neutral'}>{health.integrations.infinitepay.apiKeyConfigured ? 'Definida' : 'Opcional'}</Badge></div>
                <div className="builder-meta-row"><span className="secondary">URL do webhook</span><Badge tone={health.integrations.infinitepay.webhookUrlConfigured ? 'success' : 'warning'}>{health.integrations.infinitepay.webhookUrlConfigured ? 'Definida' : 'Derivada da origem'}</Badge></div>
                <div className="builder-meta-row"><span className="secondary">Recorrência oficial</span><Badge tone="neutral">Não existe</Badge></div>
              </>
            ) : <div className="small muted">Status indisponível.</div>}
            <p className="small secondary">Variáveis no servidor (nunca no app): <span className="mono">INFINITEPAY_HANDLE</span>, <span className="mono">INFINITEPAY_API_KEY</span> (opcional, necessária para single_payment/expiração), <span className="mono">INFINITEPAY_WEBHOOK_URL</span> (HTTPS público; padrão: <span className="mono">/api/webhooks/infinitepay</span> deste painel) e <span className="mono">APP_URL</span>.</p>
            <Notice tone="info">A API oficial do Checkout Integrado é de links avulsos e não tem assinatura de webhook nem cobrança recorrente. Por isso: o pagamento só é confirmado no servidor via <span className="mono">/payment_check</span>; o valor é conferido contra o pedido; o processamento é idempotente; renovações são novas cobranças avulsas.</Notice>
            <p className="tiny muted">O painel administrativo não é publicado no GitHub Pages (usa rotas de servidor com service role). Publique-o em Vercel/Docker com as variáveis acima para o checkout funcionar em produção.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
