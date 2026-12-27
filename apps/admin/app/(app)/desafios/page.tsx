'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, Edit3, Flag, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { formatDate, formatNumber } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface ChallengeRow { id: string; title: string; description: string | null; metric: string; target_value: number; unit: string; starts_on: string; ends_on: string; visibility: string; invite_code: string | null; status: string; max_participants: number | null; created_at: string; participants?: Array<{ user_id: string; status: string; progress_value: number; user?: { full_name: string } | null }>; }
interface AchievementRow { id: string; code: string; title: string; description: string; icon: string; rule: { metric?: string; threshold?: number }; points: number; category: string; sort_order: number; is_active: boolean; }
const METRICS: Record<string, string> = { completed_sessions: 'Treinos concluídos', cardio_minutes: 'Minutos de cardio', total_volume: 'Volume total (kg)', active_days: 'Dias ativos', longest_streak: 'Sequência de dias', personal_records: 'Recordes pessoais', measurements: 'Medidas registradas', completed_challenges: 'Desafios concluídos' };
const STATUS_LABELS: Record<string, string> = { draft: 'Rascunho', active: 'Ativo', ended: 'Encerrado', cancelled: 'Cancelado' };
const EMPTY_CHALLENGE = { title: '', description: '', metric: 'completed_sessions', target_value: '8', unit: 'treinos', starts_on: new Date().toISOString().slice(0, 10), ends_on: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), visibility: 'public', status: 'active', max_participants: '' };
const EMPTY_ACH = { title: '', description: '', icon: 'trophy', metric: 'completed_sessions', threshold: '1', points: '10', category: 'treino', sort_order: '20', is_active: true };

export default function ChallengesPage() {
  const { isOwner, can, user } = useAuth(); const { toast } = useToast(); const allowed = isOwner || can('can_manage_challenges');
  const [tab, setTab] = useState<'challenges' | 'achievements'>('challenges'); const [challenges, setChallenges] = useState<ChallengeRow[]>([]); const [achievements, setAchievements] = useState<AchievementRow[]>([]); const [loading, setLoading] = useState(true);
  const [chOpen, setChOpen] = useState(false); const [chEditing, setChEditing] = useState<ChallengeRow | null>(null); const [chForm, setChForm] = useState(EMPTY_CHALLENGE); const [chError, setChError] = useState<string | null>(null); const [chSaving, setChSaving] = useState(false);
  const [achOpen, setAchOpen] = useState(false); const [achEditing, setAchEditing] = useState<AchievementRow | null>(null); const [achForm, setAchForm] = useState(EMPTY_ACH); const [achError, setAchError] = useState<string | null>(null); const [achSaving, setAchSaving] = useState(false);
  const [deleteCh, setDeleteCh] = useState<ChallengeRow | null>(null); const [deleteAch, setDeleteAch] = useState<AchievementRow | null>(null); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [chRes, partRes, achRes] = await Promise.all([
      supabase.from('challenges').select('*').order('created_at', { ascending: false }),
      supabase.from('challenge_participants').select('challenge_id, user_id, status, progress_value, user:profiles!challenge_participants_user_id_fkey(full_name)'),
      supabase.from('achievements').select('*').order('sort_order'),
    ]);
    const err = [chRes, partRes, achRes].find((r) => r.error)?.error; if (err) toast(formatSupabaseError(err), 'error');
    const parts = (partRes.data ?? []) as unknown as Array<{ challenge_id: string; user_id: string; status: string; progress_value: number; user?: { full_name: string } | null }>;
    setChallenges(((chRes.data ?? []) as ChallengeRow[]).map((c) => ({ ...c, participants: parts.filter((p) => p.challenge_id === c.id) })));
    setAchievements((achRes.data ?? []) as AchievementRow[]); setLoading(false);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const openChallenge = (c?: ChallengeRow) => { setChEditing(c ?? null); setChError(null); setChForm(c ? { title: c.title, description: c.description ?? '', metric: c.metric, target_value: String(c.target_value), unit: c.unit, starts_on: c.starts_on, ends_on: c.ends_on, visibility: c.visibility, status: c.status, max_participants: c.max_participants ? String(c.max_participants) : '' } : { ...EMPTY_CHALLENGE, visibility: isOwner ? 'public' : 'private' }); setChOpen(true); };
  const saveChallenge = async () => {
    if (chForm.title.trim().length < 3 || Number(chForm.target_value) <= 0 || chForm.ends_on < chForm.starts_on) { setChError('Preencha título, meta positiva e datas válidas.'); return; }
    setChSaving(true); setChError(null);
    try {
      const payload: Record<string, unknown> = { title: chForm.title.trim(), description: chForm.description.trim() || null, metric: chForm.metric, target_value: Number(chForm.target_value), unit: chForm.unit.trim() || 'unidades', starts_on: chForm.starts_on, ends_on: chForm.ends_on, visibility: chForm.visibility, status: chForm.status, max_participants: chForm.max_participants ? Number(chForm.max_participants) : null };
      if (chEditing) { const { error } = await supabase.from('challenges').update(payload).eq('id', chEditing.id); if (error) throw error; }
      else { const { error } = await supabase.from('challenges').insert({ ...payload, created_by: user?.id ?? null }); if (error) throw error; }
      toast(chEditing ? 'Desafio atualizado.' : 'Desafio criado.', 'success'); setChOpen(false); await load();
    } catch (e) { setChError(formatSupabaseError(e)); } finally { setChSaving(false); }
  };
  const saveAchievement = async () => {
    if (!achForm.title.trim() || !achForm.description.trim() || Number(achForm.threshold) <= 0) { setAchError('Preencha título, descrição e meta positiva.'); return; }
    setAchSaving(true); setAchError(null);
    try {
      const payload = { title: achForm.title.trim(), description: achForm.description.trim(), icon: achForm.icon.trim() || 'trophy', rule: { metric: achForm.metric, threshold: Number(achForm.threshold) }, points: Number(achForm.points) || 0, category: achForm.category.trim() || 'treino', sort_order: Number(achForm.sort_order) || 0, is_active: achForm.is_active };
      if (achEditing) { const { error } = await supabase.from('achievements').update(payload).eq('id', achEditing.id); if (error) throw error; }
      else { const { error } = await supabase.from('achievements').insert({ ...payload, code: `custom_${Date.now()}` }); if (error) throw error; }
      toast(achEditing ? 'Conquista atualizada.' : 'Conquista criada. As regras são avaliadas no servidor.', 'success'); setAchOpen(false); await load();
    } catch (e) { setAchError(formatSupabaseError(e)); } finally { setAchSaving(false); }
  };
  const confirmDelete = async () => {
    setBusy(true);
    try {
      if (deleteCh) { const { error } = await supabase.from('challenges').delete().eq('id', deleteCh.id); if (error) throw error; toast('Desafio excluído.', 'success'); setDeleteCh(null); }
      if (deleteAch) { const { error } = await supabase.from('achievements').delete().eq('id', deleteAch.id); if (error) throw error; toast('Conquista excluída.', 'success'); setDeleteAch(null); }
      await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <PageHeader title="Desafios e conquistas" subtitle="Publique desafios com metas verificáveis e gerencie conquistas. O progresso é calculado no servidor a partir de sessões, cardio, volume e recordes reais — o aluno não consegue alterar manualmente." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{allowed ? <Button icon={Plus} onClick={() => tab === 'challenges' ? openChallenge() : (() => { setAchEditing(null); setAchForm({ ...EMPTY_ACH, sort_order: String(achievements.length + 1) }); setAchError(null); setAchOpen(true); })()}>{tab === 'challenges' ? 'Novo desafio' : 'Nova conquista'}</Button> : null}</>} />
      {!allowed ? <Notice tone="warning">Você não tem permissão para gerenciar desafios e conquistas.</Notice> : null}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'challenges', label: 'Desafios', icon: Flag, count: challenges.length }, { id: 'achievements', label: 'Conquistas', icon: Award, count: achievements.length }]} />

      {tab === 'challenges' ? (
        challenges.length === 0 ? <div className="card"><EmptyState icon={Flag} title="Nenhum desafio cadastrado" description="Crie um desafio com meta e período para engajar os alunos." action={allowed ? <Button icon={Plus} onClick={() => openChallenge()}>Criar desafio</Button> : undefined} /></div> : (
          <div className="grid grid-2">{challenges.map((c) => (
            <article key={c.id} className="card stack" style={{ gap: 10 }}>
              <div className="row-between"><div className="row"><h2 className="card-title">{c.title}</h2><Badge tone={statusTone(c.status)}>{STATUS_LABELS[c.status] ?? c.status}</Badge><Badge tone={c.visibility === 'public' ? 'info' : 'neutral'}>{c.visibility === 'public' ? 'Público' : 'Entre amigos'}</Badge></div>{allowed ? <div className="row" style={{ gap: 2 }}><button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => openChallenge(c)}><Edit3 size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleteCh(c)}><Trash2 size={15} /></button></div> : null}</div>
              <p className="small secondary">{c.description || 'Sem descrição.'}</p>
              <div className="kpi-row"><div className="kpi"><span className="kpi-value">{formatNumber(c.target_value, 0)}</span><span className="kpi-label">{c.unit}</span></div><div className="kpi"><span className="kpi-value" style={{ fontSize: 15 }}>{METRICS[c.metric] ?? c.metric}</span><span className="kpi-label">Métrica verificada</span></div><div className="kpi"><span className="kpi-value" style={{ fontSize: 15 }}>{formatDate(c.starts_on)} – {formatDate(c.ends_on)}</span><span className="kpi-label">Período</span></div></div>
              {(c.participants ?? []).length > 0 ? <div className="card-subtle stack" style={{ gap: 6 }}><div className="small strong">Participantes ({c.participants?.length})</div>{c.participants!.sort((a, b) => Number(b.progress_value) - Number(a.progress_value)).slice(0, 5).map((p) => <div key={p.user_id} className="row-between small"><span>{p.user?.full_name ?? 'Aluno'}</span><span><strong>{formatNumber(p.progress_value, 1)}</strong> / {formatNumber(c.target_value, 0)} {p.status === 'completed' ? <Badge tone="success">Concluiu</Badge> : null}</span></div>)}</div> : <div className="small muted">Nenhum participante ainda.</div>}
            </article>
          ))}</div>
        )
      ) : (
        <div className="table-card"><div className="table-scroll"><table className="table"><thead><tr><th>Conquista</th><th>Regra verificável</th><th>Pontos</th><th>Categoria</th><th>Status</th><th>Ações</th></tr></thead><tbody>{achievements.map((a) => <tr key={a.id}><td><div className="cell-title">{a.title}</div><div className="cell-sub">{a.description}</div></td><td><Badge tone="neutral">{METRICS[a.rule?.metric ?? ''] ?? a.rule?.metric} ≥ {a.rule?.threshold}</Badge></td><td>{a.points}</td><td className="small secondary">{a.category}</td><td><Badge tone={a.is_active ? 'success' : 'neutral'}>{a.is_active ? 'Ativa' : 'Inativa'}</Badge></td><td><div className="table-actions">{isOwner ? <><button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => { setAchEditing(a); setAchForm({ title: a.title, description: a.description, icon: a.icon, metric: a.rule?.metric ?? 'completed_sessions', threshold: String(a.rule?.threshold ?? 1), points: String(a.points), category: a.category, sort_order: String(a.sort_order), is_active: a.is_active }); setAchError(null); setAchOpen(true); }}><Edit3 size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleteAch(a)}><Trash2 size={15} color="var(--color-error)" /></button></> : <span className="small muted">Somente proprietária</span>}</div></td></tr>)}</tbody></table></div></div>
      )}

      <Modal open={chOpen} onClose={() => setChOpen(false)} title={chEditing ? 'Editar desafio' : 'Novo desafio'} description="Metas são verificadas no servidor a partir de dados reais de treino." footer={<><Button variant="secondary" onClick={() => setChOpen(false)} disabled={chSaving}>Cancelar</Button><Button loading={chSaving} onClick={() => void saveChallenge()}>{chEditing ? 'Salvar' : 'Criar desafio'}</Button></>}>
        <div className="stack">{chError ? <Notice tone="error">{chError}</Notice> : null}<div className="form-grid"><Field label="Título" required className="span-2"><Input value={chForm.title} onChange={(e) => setChForm((p) => ({ ...p, title: e.target.value }))} /></Field><Field label="Descrição" className="span-2"><Textarea rows={2} value={chForm.description} onChange={(e) => setChForm((p) => ({ ...p, description: e.target.value }))} /></Field><Field label="Métrica"><Select value={chForm.metric} onChange={(e) => setChForm((p) => ({ ...p, metric: e.target.value }))}>{Object.entries(METRICS).filter(([k]) => k !== 'longest_streak' && k !== 'completed_challenges').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Meta" required><Input type="number" min={1} step="0.1" value={chForm.target_value} onChange={(e) => setChForm((p) => ({ ...p, target_value: e.target.value }))} /></Field><Field label="Unidade"><Input value={chForm.unit} onChange={(e) => setChForm((p) => ({ ...p, unit: e.target.value }))} /></Field><Field label="Máximo de participantes (opcional)"><Input type="number" min={1} value={chForm.max_participants} onChange={(e) => setChForm((p) => ({ ...p, max_participants: e.target.value }))} /></Field><Field label="Início"><Input type="date" value={chForm.starts_on} onChange={(e) => setChForm((p) => ({ ...p, starts_on: e.target.value }))} /></Field><Field label="Término"><Input type="date" value={chForm.ends_on} onChange={(e) => setChForm((p) => ({ ...p, ends_on: e.target.value }))} /></Field><Field label="Visibilidade"><Select value={chForm.visibility} onChange={(e) => setChForm((p) => ({ ...p, visibility: e.target.value }))}><option value="public">Público (todos os alunos)</option><option value="private">Entre amigos (convite)</option></Select></Field><Field label="Status"><Select value={chForm.status} onChange={(e) => setChForm((p) => ({ ...p, status: e.target.value }))}>{Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field></div></div>
      </Modal>
      <Modal open={achOpen} onClose={() => setAchOpen(false)} title={achEditing ? 'Editar conquista' : 'Nova conquista'} description="A regra é avaliada por função no banco; o cliente não altera conquistas." footer={<><Button variant="secondary" onClick={() => setAchOpen(false)} disabled={achSaving}>Cancelar</Button><Button loading={achSaving} onClick={() => void saveAchievement()}>{achEditing ? 'Salvar' : 'Criar conquista'}</Button></>}>
        <div className="stack">{achError ? <Notice tone="error">{achError}</Notice> : null}<div className="form-grid"><Field label="Título" required className="span-2"><Input value={achForm.title} onChange={(e) => setAchForm((p) => ({ ...p, title: e.target.value }))} /></Field><Field label="Descrição" required className="span-2"><Textarea rows={2} value={achForm.description} onChange={(e) => setAchForm((p) => ({ ...p, description: e.target.value }))} /></Field><Field label="Métrica"><Select value={achForm.metric} onChange={(e) => setAchForm((p) => ({ ...p, metric: e.target.value }))}>{Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Limite (threshold)" required><Input type="number" min={1} value={achForm.threshold} onChange={(e) => setAchForm((p) => ({ ...p, threshold: e.target.value }))} /></Field><Field label="Ícone"><Input value={achForm.icon} onChange={(e) => setAchForm((p) => ({ ...p, icon: e.target.value }))} placeholder="trophy, flame, medal…" /></Field><Field label="Pontos"><Input type="number" value={achForm.points} onChange={(e) => setAchForm((p) => ({ ...p, points: e.target.value }))} /></Field><Field label="Categoria"><Input value={achForm.category} onChange={(e) => setAchForm((p) => ({ ...p, category: e.target.value }))} /></Field><Field label="Ordem"><Input type="number" value={achForm.sort_order} onChange={(e) => setAchForm((p) => ({ ...p, sort_order: e.target.value }))} /></Field><label className="check-item span-2"><input type="checkbox" checked={achForm.is_active} onChange={(e) => setAchForm((p) => ({ ...p, is_active: e.target.checked }))} /> Conquista ativa</label></div></div>
      </Modal>
      <ConfirmDialog open={Boolean(deleteCh || deleteAch)} onClose={() => { setDeleteCh(null); setDeleteAch(null); }} onConfirm={confirmDelete} loading={busy} title="Excluir registro" confirmLabel="Excluir" message={deleteCh ? <>Excluir o desafio <strong>{deleteCh.title}</strong> e seus participantes? O histórico de conquistas dos alunos não será afetado.</> : <>Excluir a conquista <strong>{deleteAch?.title}</strong>? Alunos que já a desbloquearam perderão o registro desta conquista.</>} />
    </div>
  );
}
