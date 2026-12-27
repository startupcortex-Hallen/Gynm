'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Flag, MessageSquare, RefreshCw, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { formatDateTime, initials } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Modal, Notice, PageHeader, Tabs, Toggle, formatSupabaseError, statusTone } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface PostRow { id: string; content: string; image_path: string | null; visibility: string; moderation_status: string; created_at: string; author_id: string; author?: { full_name: string; email: string | null } | null; comments?: Array<{ id: string }>; likes?: Array<{ user_id: string }>; }
interface ReportRow { id: string; target_type: string; target_id: string; reason: string; details: string | null; status: string; created_at: string; reporter?: { full_name: string } | null; }
interface CommentRow { id: string; post_id: string; content: string; moderation_status: string; created_at: string; author_id: string; author?: { full_name: string } | null; }

export default function CommunityModerationPage() {
  const { isOwner, can } = useAuth(); const { toast } = useToast(); const allowed = isOwner || can('can_manage_community');
  const [tab, setTab] = useState<'posts' | 'reports' | 'settings'>('posts'); const [posts, setPosts] = useState<PostRow[]>([]); const [reports, setReports] = useState<ReportRow[]>([]); const [comments, setComments] = useState<CommentRow[]>([]); const [commentsPost, setCommentsPost] = useState<PostRow | null>(null); const [loading, setLoading] = useState(true); const [communityOn, setCommunityOn] = useState(true); const [guidelines, setGuidelines] = useState(''); const [savingSettings, setSavingSettings] = useState(false); const [deletePost, setDeletePost] = useState<PostRow | null>(null); const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [postsRes, reportsRes, settingsRes] = await Promise.all([
        supabase.from('posts').select('*, author:profiles!posts_author_id_fkey(full_name, email), comments:post_comments(id), likes:post_likes(user_id)').order('created_at', { ascending: false }).limit(120),
        supabase.from('reports').select('*, reporter:profiles!reports_reporter_id_fkey(full_name)').order('created_at', { ascending: false }).limit(120),
        supabase.from('app_settings').select('key, value'),
      ]);
      const err = [postsRes, reportsRes, settingsRes].find((r) => r.error)?.error; if (err) throw err;
      setPosts((postsRes.data ?? []) as unknown as PostRow[]); setReports((reportsRes.data ?? []) as unknown as ReportRow[]);
      const rows = (settingsRes.data ?? []) as Array<{ key: string; value: unknown }>;
      setCommunityOn(Boolean(rows.find((r) => r.key === 'community_enabled')?.value)); setGuidelines(String(rows.find((r) => r.key === 'community_guidelines')?.value ?? ''));
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const setModeration = async (post: PostRow, status: string) => {
    const { error } = await supabase.from('posts').update({ moderation_status: status }).eq('id', post.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast(status === 'visible' ? 'Publicação restaurada no feed.' : status === 'hidden' ? 'Publicação oculta do feed.' : 'Publicação marcada como removida.', 'success'); await load(); }
  };
  const confirmDelete = async () => {
    if (!deletePost) return; setBusy(true);
    const { error } = await supabase.from('posts').delete().eq('id', deletePost.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast('Publicação excluída.', 'success'); setDeletePost(null); await load(); } setBusy(false);
  };
  const openComments = async (post: PostRow) => { setCommentsPost(post); setComments([]); const { data, error } = await supabase.from('post_comments').select('*, author:profiles!post_comments_author_id_fkey(full_name)').eq('post_id', post.id).order('created_at'); if (error) toast(formatSupabaseError(error), 'error'); else setComments((data ?? []) as unknown as CommentRow[]); };
  const moderateComment = async (comment: CommentRow, status: string) => { const { error } = await supabase.from('post_comments').update({ moderation_status: status }).eq('id', comment.id); if (error) toast(formatSupabaseError(error), 'error'); else { toast('Comentário moderado.', 'success'); setComments((prev) => prev.map((c) => c.id === comment.id ? { ...c, moderation_status: status } : c)); } };
  const deleteComment = async (comment: CommentRow) => { const { error } = await supabase.from('post_comments').delete().eq('id', comment.id); if (error) toast(formatSupabaseError(error), 'error'); else { toast('Comentário excluído.', 'success'); setComments((prev) => prev.filter((c) => c.id !== comment.id)); } };
  const resolveReport = async (report: ReportRow, status: 'resolved' | 'dismissed') => { const { error } = await supabase.from('reports').update({ status, reviewed_by: (await supabase.auth.getUser()).data.user?.id ?? null, reviewed_at: new Date().toISOString() }).eq('id', report.id); if (error) toast(formatSupabaseError(error), 'error'); else { toast(status === 'resolved' ? 'Denúncia resolvida.' : 'Denúncia arquivada.', 'success'); await load(); } };
  const saveSettings = async () => { setSavingSettings(true); try { const { error } = await supabase.from('app_settings').upsert([{ key: 'community_enabled', value: communityOn, updated_by: (await supabase.auth.getUser()).data.user?.id ?? null }, { key: 'community_guidelines', value: guidelines, updated_by: (await supabase.auth.getUser()).data.user?.id ?? null }], { onConflict: 'key' }); if (error) throw error; toast('Configurações da comunidade salvas.', 'success'); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSavingSettings(false); } };

  if (!allowed) return <div className="stack"><PageHeader title="Comunidade" /><Notice tone="warning">Você não tem permissão para moderar a comunidade.</Notice></div>;
  const openReports = reports.filter((r) => r.status === 'open');

  return (
    <div className="stack">
      <PageHeader title="Comunidade" subtitle="Modere publicações, comentários e denúncias. A comunidade é um módulo independente e pode ser ativada ou desativada sem afetar treinos e evolução." actions={<Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'posts', label: 'Publicações', icon: MessageSquare, count: posts.length }, { id: 'reports', label: 'Denúncias', icon: Flag, count: openReports.length }, { id: 'settings', label: 'Configurações', icon: ShieldCheck }]} />
      {tab === 'posts' ? (
        <div className="stack">
          {posts.length === 0 ? <div className="card"><EmptyState icon={MessageSquare} title="Nenhuma publicação no momento" description="Quando os alunos compartilharem conquistas e experiências, as publicações aparecerão aqui para moderação." /></div> : posts.map((p) => (
            <article key={p.id} className="card stack" style={{ gap: 10 }}>
              <div className="row-between">
                <div className="cell-media"><span className="avatar">{initials(p.author?.full_name)}</span><div><div className="cell-title">{p.author?.full_name ?? 'Autor'}</div><div className="cell-sub">{formatDateTime(p.created_at)} · {p.visibility === 'public' ? 'Pública' : 'Privada'}</div></div></div>
                <div className="row"><Badge tone={statusTone(p.moderation_status)}>{p.moderation_status === 'visible' ? 'Visível' : p.moderation_status === 'hidden' ? 'Oculta' : 'Removida'}</Badge><Badge tone="neutral">{p.likes?.length ?? 0} curtidas · {p.comments?.length ?? 0} comentários</Badge></div>
              </div>
              <p style={{ whiteSpace: 'pre-wrap' }}>{p.content}</p>
              <div className="row">
                <Button variant="secondary" size="sm" icon={MessageSquare} onClick={() => void openComments(p)}>Ver comentários</Button>
                {p.moderation_status !== 'visible' ? <Button variant="secondary" size="sm" icon={Eye} onClick={() => void setModeration(p, 'visible')}>Restaurar</Button> : <Button variant="secondary" size="sm" icon={EyeOff} onClick={() => void setModeration(p, 'hidden')}>Ocultar</Button>}
                {p.moderation_status !== 'removed' ? <Button variant="danger-soft" size="sm" icon={XCircle} onClick={() => void setModeration(p, 'removed')}>Marcar removida</Button> : null}
                <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeletePost(p)}>Excluir</Button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
      {tab === 'reports' ? (
        <div className="table-card">{reports.length === 0 ? <EmptyState icon={Flag} title="Nenhuma denúncia registrada" description="Denúncias de publicações, comentários ou usuários aparecerão aqui." /> : <div className="table-scroll"><table className="table"><thead><tr><th>Denunciante</th><th>Alvo</th><th>Motivo</th><th>Detalhes</th><th>Quando</th><th>Status</th><th>Ações</th></tr></thead><tbody>{reports.map((r) => <tr key={r.id}><td>{r.reporter?.full_name ?? 'Usuário'}</td><td><Badge tone="neutral">{r.target_type}</Badge><div className="cell-sub mono">{r.target_id.slice(0, 8)}…</div></td><td className="strong">{r.reason}</td><td className="small secondary">{r.details || '—'}</td><td className="small secondary">{formatDateTime(r.created_at)}</td><td><Badge tone={statusTone(r.status)}>{r.status === 'open' ? 'Aberta' : r.status === 'resolved' ? 'Resolvida' : 'Arquivada'}</Badge></td><td><div className="table-actions">{r.status === 'open' ? <><Button variant="secondary" size="sm" onClick={() => void resolveReport(r, 'resolved')}>Resolver</Button><Button variant="ghost" size="sm" onClick={() => void resolveReport(r, 'dismissed')}>Arquivar</Button></> : <span className="small muted">—</span>}</div></td></tr>)}</tbody></table></div>}</div>
      ) : null}
      {tab === 'settings' ? (
        <div className="card stack" style={{ maxWidth: 760 }}>
          <div><h2 className="card-title">Configurações da comunidade</h2><p className="small muted">Controla o feed, comentários, curtidas e criação de desafios entre amigos. Não interfere em treinos, códigos ou evolução.</p></div>
          <Toggle checked={communityOn} onChange={setCommunityOn} label="Comunidade ativada" description="Quando desativada, os alunos não conseguem publicar, comentar, curtir nem criar desafios privados. O conteúdo existente é preservado." />
          <div className="field"><label className="field-label" htmlFor="guidelines">Orientações da comunidade</label><textarea id="guidelines" className="textarea" rows={4} value={guidelines} onChange={(e) => setGuidelines(e.target.value)} /></div>
          <div><Button loading={savingSettings} onClick={() => void saveSettings()}>Salvar configurações</Button></div>
        </div>
      ) : null}

      <Modal open={Boolean(commentsPost)} onClose={() => setCommentsPost(null)} title="Comentários da publicação" description={commentsPost?.author?.full_name ? `Publicação de ${commentsPost.author.full_name}` : undefined} size="lg">
        {comments.length === 0 ? <EmptyState icon={MessageSquare} title="Nenhum comentário" description="Esta publicação ainda não recebeu comentários." /> : <div className="stack">{comments.map((c) => <div key={c.id} className="card-subtle stack" style={{ gap: 6 }}><div className="row-between"><div><strong>{c.author?.full_name ?? 'Usuário'}</strong><span className="small muted"> · {formatDateTime(c.created_at)}</span></div><Badge tone={statusTone(c.moderation_status)}>{c.moderation_status === 'visible' ? 'Visível' : c.moderation_status === 'hidden' ? 'Oculto' : 'Removido'}</Badge></div><p className="small" style={{ whiteSpace: 'pre-wrap' }}>{c.content}</p><div className="row">{c.moderation_status !== 'visible' ? <Button size="sm" variant="secondary" onClick={() => void moderateComment(c, 'visible')}>Restaurar</Button> : <Button size="sm" variant="secondary" onClick={() => void moderateComment(c, 'hidden')}>Ocultar</Button>}<Button size="sm" variant="ghost" icon={Trash2} onClick={() => void deleteComment(c)}>Excluir</Button></div></div>)}</div>}
      </Modal>
      <ConfirmDialog open={Boolean(deletePost)} onClose={() => setDeletePost(null)} onConfirm={confirmDelete} loading={busy} title="Excluir publicação" confirmLabel="Excluir definitivamente" message={<>A publicação de <strong>{deletePost?.author?.full_name}</strong>, seus comentários e curtidas serão excluídos permanentemente. Para preservar evidências de moderação, prefira ocultar ou marcar como removida.</>} />
    </div>
  );
}
