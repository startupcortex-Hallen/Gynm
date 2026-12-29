'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Clock, Copy, KeyRound, Plus, RefreshCw, ShieldCheck, Ticket, Users } from 'lucide-react';
import { ASSIGNMENT_STATUS_LABELS, formatDate, formatDateTime } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface CodeRow { id: string; assignment_id: string; program_id: string; program_name: string; student_id: string | null; student_name: string | null; code_prefix: string; note: string | null; status: string; max_redemptions: number; redemption_count: number; expires_at: string | null; revoked_at: string | null; created_at: string; recipient_name?: string | null; recipient_phone?: string | null; }
interface PendingAssignment { id: string; program_id: string; program_version_id: string; student_id: string | null; status: string; start_date: string | null; end_date: string | null; assigned_at: string; program?: { name: string } | null; student?: { full_name: string; email: string | null; phone?: string | null } | null; }
interface ProgramOption { id: string; name: string; current_version_id: string | null; versions: Array<{ id: string; version_no: number; status: string; duration_weeks: number }>; }
interface Person { id: string; full_name: string; email: string | null; }

const STATUS_LABELS: Record<string, string> = { ativo: 'Ativo', resgatado: 'Resgatado', expirado: 'Expirado', revogado: 'Revogado', cancelado: 'Cancelado' };

export default function CodesPage() {
  const { isOwner, can, user, profile: me } = useAuth(); const { toast } = useToast();
  const canManage = isOwner || can('can_manage_codes');
  const [codes, setCodes] = useState<CodeRow[]>([]); const [pending, setPending] = useState<PendingAssignment[]>([]); const [programs, setPrograms] = useState<ProgramOption[]>([]); const [students, setStudents] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null);
  const [forAssignment, setForAssignment] = useState<PendingAssignment | null>(null);
  const [form, setForm] = useState({ programId: '', versionId: '', studentId: '', updatePolicy: 'confirm', startDate: new Date().toISOString().slice(0, 10), endDate: '', expiryDays: '30', note: '', maxRedemptions: 1, recipientName: '', recipientPhone: '' });
  const [generated, setGenerated] = useState<{ code: string; program: string; expiresAt: string | null; student: string | null; assignmentId: string; recipientName: string | null; recipientPhone: string | null } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<CodeRow | null>(null); const [revokeBusy, setRevokeBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<PendingAssignment | null>(null); const [cancelBusy, setCancelBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [codesRes, pendingRes, programsRes, peopleRes] = await Promise.all([
        supabase.rpc('admin_list_training_codes'),
        supabase.from('training_assignments').select('id, program_id, program_version_id, student_id, status, start_date, end_date, assigned_at, program:workout_programs!training_assignments_program_id_fkey(name), student:profiles!training_assignments_student_id_fkey(full_name, email, phone)').eq('status', 'pending').order('assigned_at', { ascending: false }),
        supabase.from('workout_programs').select('id, name, current_version_id, versions:workout_program_versions!workout_program_versions_program_id_fkey(id, version_no, status, duration_weeks)').neq('status', 'archived').order('name'),
        supabase.from('profiles').select('id, full_name, email').eq('status', 'active').order('full_name'),
      ]);
      if (codesRes.error) throw codesRes.error; if (pendingRes.error) throw pendingRes.error; if (programsRes.error) throw programsRes.error; if (peopleRes.error) throw peopleRes.error;
      setCodes((codesRes.data ?? []) as CodeRow[]); setPending((pendingRes.data ?? []) as unknown as PendingAssignment[]); setPrograms((programsRes.data ?? []) as unknown as ProgramOption[]);
      setStudents(((peopleRes.data ?? []) as Person[]).filter((p) => p.id !== user?.id));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [user]);
  useEffect(() => { void load(); }, [load]);

  const selectedProgram = useMemo(() => programs.find((p) => p.id === form.programId), [programs, form.programId]);
  const publishedVersions = useMemo(() => (selectedProgram?.versions ?? []).filter((v) => v.status === 'published' || v.id === selectedProgram?.current_version_id), [selectedProgram]);

  const openForNew = () => { setForAssignment(null); setGenerated(null); setFormError(null); setForm({ programId: '', versionId: '', studentId: '', updatePolicy: 'confirm', startDate: new Date().toISOString().slice(0, 10), endDate: '', expiryDays: '30', note: '', maxRedemptions: 1, recipientName: '', recipientPhone: '' }); setOpen(true); };
  const openForAssignment = (a: PendingAssignment) => { setForAssignment(a); setGenerated(null); setFormError(null); setForm((prev) => ({ ...prev, expiryDays: '30', note: '', maxRedemptions: 1, recipientName: a.student?.full_name ?? '', recipientPhone: a.student?.phone ?? '' })); setOpen(true); };
  const chooseProgram = (programId: string) => { const p = programs.find((x) => x.id === programId); const v = p?.versions.find((x) => x.status === 'published') ?? p?.versions.find((x) => x.id === p.current_version_id); setForm((prev) => ({ ...prev, programId, versionId: v?.id ?? '' })); };

  const generate = async () => {
    setFormError(null); setBusy(true);
    try {
      const recipientName = form.recipientName.trim(); const recipientPhone = form.recipientPhone.trim(); const phoneDigits = recipientPhone.replace(/\D/g, '');
      if (recipientName.length < 3) throw new Error('Informe o nome do aluno que vai receber o código.');
      if (phoneDigits.length < 10 || phoneDigits.length > 13) throw new Error('Informe o número do aluno com DDD (ex.: 11 99999-9999).');
      let assignmentId = forAssignment?.id; let programName = forAssignment?.program?.name ?? ''; let studentName = forAssignment?.student?.full_name ?? null;
      if (!assignmentId) {
        if (!form.programId || !form.versionId) throw new Error('Selecione um treino e uma versão publicada.');
        if (form.endDate && form.endDate < form.startDate) throw new Error('A validade deve ser posterior ao início.');
        const newAssignmentId = crypto.randomUUID();
        const { error: ae } = await supabase.from('training_assignments').insert({ id: newAssignmentId, program_id: form.programId, program_version_id: form.versionId, student_id: form.studentId || null, created_by: user?.id ?? null, status: 'pending', update_policy: form.updatePolicy, start_date: form.startDate || null, end_date: form.endDate || null, notes: form.note.trim() || null });
        if (ae) throw ae; assignmentId = newAssignmentId;
        programName = programs.find((p) => p.id === form.programId)?.name ?? 'Treino'; studentName = students.find((s) => s.id === form.studentId)?.full_name ?? null;
      }
      const days = Number(form.expiryDays);
      let expiresAt: string | null = null;
      if (Number.isFinite(days) && days > 0) { const d = new Date(); d.setDate(d.getDate() + Math.min(365, Math.floor(days))); expiresAt = d.toISOString(); }
      const noteText = form.note.trim() || null;
      let result = await supabase.rpc('create_training_code', { p_assignment_id: assignmentId, p_expires_at: expiresAt, p_note: noteText, p_recipient_name: recipientName, p_recipient_phone: recipientPhone });
      if (result.error && /could not find the function|schema cache/i.test(result.error.message)) {
        const fallbackNote = [noteText, `Destinatário: ${recipientName} · ${recipientPhone}`].filter(Boolean).join(' · ');
        result = await supabase.rpc('create_training_code', { p_assignment_id: assignmentId, p_expires_at: expiresAt, p_note: fallbackNote });
      }
      if (result.error) throw result.error;
      const data = result.data;
      const row = (Array.isArray(data) ? data[0] : data) as { code_id: string; code: string; expires_at: string | null } | null;
      if (!row?.code) throw new Error('O servidor não retornou o código gerado.');
      setGenerated({ code: row.code, program: programName, expiresAt: row.expires_at, student: studentName, assignmentId: assignmentId!, recipientName, recipientPhone });
      toast('Código gerado. Ele será exibido apenas nesta tela.', 'success'); await load();
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const revokeCode = async () => {
    if (!revokeTarget) return; setRevokeBusy(true);
    try { const { error: e } = await supabase.rpc('revoke_training_code', { p_code_id: revokeTarget.id }); if (e) throw e; toast('Código revogado. Não poderá mais ser resgatado.', 'success'); setRevokeTarget(null); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setRevokeBusy(false); }
  };
  const cancelPending = async () => {
    if (!cancelTarget) return; setCancelBusy(true);
    try { const { error: e } = await supabase.rpc('revoke_training_assignment', { p_assignment_id: cancelTarget.id, p_reason: 'Atribuição pendente cancelada antes do resgate.' }); if (e) throw e; toast('Atribuição pendente cancelada e códigos vinculados revogados.', 'success'); setCancelTarget(null); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setCancelBusy(false); }
  };

  const copyCode = async () => { if (!generated) return; try { await navigator.clipboard.writeText(generated.code); toast('Código copiado.', 'success'); } catch { toast('Não foi possível copiar automaticamente. Selecione o código manualmente.', 'info'); } };
  const deliveryMessage = generated ? `Olá, ${generated.recipientName ?? generated.student ?? 'aluno'}! Seu treino "${generated.program}" está pronto no app LIMOVE.\n\n1) Entre ou crie sua conta com e-mail e senha.\n2) Abra "Tenho um código de treino" e informe:\nNome: ${generated.recipientName ?? ''}\nNúmero: ${generated.recipientPhone ?? ''}\nCódigo: ${generated.code}\n\nO treino fica salvo no seu celular para usar offline na academia.${generated.expiresAt ? `\nCódigo válido até ${formatDateTime(generated.expiresAt)}.` : ''}` : '';
  const copyMessage = async () => { if (!deliveryMessage) return; try { await navigator.clipboard.writeText(deliveryMessage); toast('Mensagem de entrega copiada.', 'success'); } catch { toast('Não foi possível copiar a mensagem.', 'info'); } };

  return (
    <div className="stack">
      <PageHeader title="Códigos de acesso" subtitle="Gere o treino, informe nome e número do aluno e entregue o código. O aluno entra com e-mail e senha, resgata com nome + número + código e baixa o treino para usar offline. Não há pagamento, assinatura ou cobrança." actions={<div className="row"><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{canManage ? <Button icon={Plus} onClick={openForNew}>Atribuir e gerar código</Button> : null}</div>} />
      {!canManage ? <Notice tone="warning">Você não tem permissão para gerar ou revogar códigos.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="grid grid-3">
        <div className="stat-card"><div className="stat-top"><span>Códigos ativos</span><span className="stat-icon"><Ticket size={17} /></span></div><div className="stat-value">{codes.filter((c) => c.status === 'ativo').length}</div><div className="stat-hint">Aguardando resgate por um aluno</div></div>
        <div className="stat-card"><div className="stat-top"><span>Códigos resgatados</span><span className="stat-icon"><CheckCircle2 size={17} /></span></div><div className="stat-value">{codes.filter((c) => c.status === 'resgatado').length}</div><div className="stat-hint">Treinos já vinculados a uma conta</div></div>
        <div className="stat-card"><div className="stat-top"><span>Atribuições pendentes</span><span className="stat-icon"><Clock size={17} /></span></div><div className="stat-value">{pending.length}</div><div className="stat-hint">Sem código gerado ou aguardando resgate</div></div>
      </div>

      {pending.length > 0 ? (
        <div className="card stack">
          <div className="card-header"><div><h2 className="card-title">Aguardando resgate</h2><p className="small muted">Atribuições criadas sem código. Gere um código para entregar ou cancele a atribuição.</p></div></div>
          <div className="grid grid-2">
            {pending.map((a) => (
              <div key={a.id} className="card-subtle stack" style={{ gap: 8 }}>
                <div className="row-between"><div><div className="strong">{a.program?.name ?? 'Treino'}</div><div className="small secondary">{a.student ? `Vinculado a ${a.student.full_name} (${a.student.email ?? 'sem e-mail'})` : 'Liberado para o primeiro aluno que resgatar'}</div></div><Badge tone="warning">Aguardando resgate</Badge></div>
                <div className="small muted">Criado em {formatDateTime(a.assigned_at)}{a.end_date ? ` · válido até ${formatDate(a.end_date)}` : ''}</div>
                {canManage ? <div className="row"><Button size="sm" icon={KeyRound} onClick={() => openForAssignment(a)}>Gerar código</Button><Button size="sm" variant="ghost" icon={Ban} onClick={() => setCancelTarget(a)}>Cancelar</Button></div> : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="table-card">
        <div className="table-toolbar"><div className="strong"><ShieldCheck size={16} style={{ display: 'inline', marginRight: 6, verticalAlign: '-3px' }} />Códigos gerados</div><span className="small muted">Por segurança, o código completo aparece apenas uma vez, no momento da geração. O servidor guarda somente um hash.</span></div>
        {loading ? <div className="loading-block"><RefreshCw className="spin" size={22} /></div> : codes.length === 0 ? <EmptyState icon={KeyRound} title="Nenhum código gerado" description="Crie uma atribuição pendente ou atribua um treino a um aluno que ainda não tem conta e gere o primeiro código." action={canManage ? <Button icon={Plus} onClick={openForNew}>Atribuir e gerar código</Button> : undefined} /> : (
          <div className="table-scroll"><table className="table"><thead><tr><th>Treino</th><th>Aluno</th><th>Código</th><th>Status</th><th>Resgates</th><th>Validade</th><th>Criado em</th><th>Ações</th></tr></thead><tbody>
            {codes.map((c) => (
              <tr key={c.id}>
                <td><div className="cell-title">{c.program_name}</div><div className="cell-sub">{c.note || 'Sem observação'}</div></td>
                <td>{c.recipient_name || c.student_name ? <><span className="strong">{c.recipient_name || c.student_name}</span>{c.recipient_phone ? <div className="cell-sub">{c.recipient_phone}</div> : c.student_name && c.recipient_name ? <div className="cell-sub">Vinculado a {c.student_name}</div> : null}</> : <span className="small muted">Informado no resgate</span>}</td>
                <td><span className="mono strong">••••-••••-{c.code_prefix}</span></td>
                <td><Badge tone={statusTone(c.status)}>{STATUS_LABELS[c.status] ?? c.status}</Badge></td>
                <td>{c.redemption_count} / {c.max_redemptions}</td>
                <td className="small secondary">{c.expires_at ? formatDateTime(c.expires_at) : 'Sem validade'}</td>
                <td className="small secondary">{formatDate(c.created_at)}</td>
                <td><div className="table-actions">{c.status === 'ativo' && canManage ? <Button variant="danger-soft" size="sm" icon={Ban} onClick={() => setRevokeTarget(c)}>Revogar</Button> : <span className="small muted">—</span>}</div></td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
          <ShieldCheck size={18} color="var(--color-primary)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="strong">Como a entrega e a segurança funcionam</div>
            <div className="small secondary" style={{ marginTop: 3 }}>O instrutor gera o código informando o nome e o número do aluno. O código tem 12 caracteres aleatórios e fica salvo apenas como hash HMAC-SHA-256 no Supabase, com validade opcional. O resgate exige login e confere nome + número + código em função transacional no servidor, com limite de tentativas. Ao resgatar, o app baixa o planejamento completo para o celular do aluno e funciona offline na academia. Acesso aos dados protegido por RLS.</div>
          </div>
        </div>
      </div>

      <Modal open={open} onClose={() => { if (!busy) { setOpen(false); setGenerated(null); } }} title={generated ? 'Código gerado com sucesso' : forAssignment ? 'Gerar código para atribuição' : 'Atribuir treino e gerar código'} description={generated ? 'Copie o código ou a mensagem de entrega e envie ao aluno. Por segurança, não exibiremos o código completo novamente.' : 'O código será salvo no Supabase e vinculado ao nome e número informados e a uma atribuição pendente de um treino publicado.'}
        footer={generated ? <><Button variant="secondary" icon={Copy} onClick={() => void copyCode()}>Copiar código</Button><Button icon={Copy} onClick={() => void copyMessage()}>Copiar mensagem de entrega</Button><Button variant="ghost" onClick={() => { setOpen(false); setGenerated(null); }}>Concluir</Button></> : <><Button variant="secondary" onClick={() => { if (forAssignment || form.programId) { /* atribuição criada somente ao gerar */ } setOpen(false); }} disabled={busy}>Cancelar</Button><Button loading={busy} icon={KeyRound} onClick={() => void generate()}>Gerar código seguro</Button></>}>
        {generated ? (
          <div className="stack">
            <Notice tone="success">Código criado, salvo no Supabase e atribuição registrada. Compartilhe apenas com {generated.recipientName ?? generated.student ?? 'o aluno destinado'}.</Notice>
            <div className="code-display" aria-label="Código de acesso">{generated.code}</div>
            <div className="row" style={{ justifyContent: 'center' }}><Button variant="secondary" size="sm" icon={Copy} onClick={() => void copyCode()}>Copiar código</Button><Button size="sm" icon={Copy} onClick={() => void copyMessage()}>Copiar mensagem de entrega</Button></div>
            <div className="card-subtle"><div className="builder-meta-row"><span className="secondary">Treino</span><strong>{generated.program}</strong></div><div className="builder-meta-row"><span className="secondary">Nome do aluno</span><strong>{generated.recipientName ?? '—'}</strong></div><div className="builder-meta-row"><span className="secondary">Número</span><strong>{generated.recipientPhone ?? '—'}</strong></div><div className="builder-meta-row"><span className="secondary">Validade</span><strong>{generated.expiresAt ? formatDateTime(generated.expiresAt) : 'Sem validade'}</strong></div><div className="builder-meta-row"><span className="secondary">Resgates permitidos</span><strong>1 uso</strong></div></div>
            <p className="small muted">O aluno deve entrar no app com e-mail e senha e, em “Tenho um código de treino”, informar nome, número e o código acima. O treino é baixado para o celular e pode ser usado offline na academia. Se precisar redefinir, revogue este código na lista e gere outro.</p>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12.5, margin: 0, padding: 12, borderRadius: 10, background: 'var(--color-input-bg)', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)' }}>{deliveryMessage}</pre>
          </div>
        ) : (
          <div className="stack">
            {formError ? <Notice tone="error">{formError}</Notice> : null}
            {forAssignment ? (
              <div className="card-subtle"><div className="strong">{forAssignment.program?.name}</div><div className="small secondary">{forAssignment.student ? `Destinatário vinculado: ${forAssignment.student.full_name} (${forAssignment.student.email ?? 'sem e-mail'})` : 'Liberado para o primeiro aluno que resgatar com o nome e número abaixo'}</div></div>
            ) : (
              <>
                <Field label="Treino publicado" required><Select value={form.programId} onChange={(e) => chooseProgram(e.target.value)}><option value="">Selecione…</option>{programs.filter((p) => p.versions.some((v) => v.status === 'published')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
                <Field label="Versão publicada" required><Select value={form.versionId} onChange={(e) => setForm((p) => ({ ...p, versionId: e.target.value }))} disabled={!selectedProgram}><option value="">Selecione…</option>{publishedVersions.map((v) => <option key={v.id} value={v.id}>Versão {v.version_no} · {v.duration_weeks} semanas{v.id === selectedProgram?.current_version_id ? ' (atual)' : ''}</option>)}</Select></Field>
                <Field label="Conta vinculada (opcional)" hint="Se o aluno já tem conta, selecione para vincular. Sem seleção, o treino é liberado para quem resgatar com nome e número."><Select value={form.studentId} onChange={(e) => { const sid = e.target.value; const st = students.find((s) => s.id === sid); setForm((p) => ({ ...p, studentId: sid, recipientName: st?.full_name ?? p.recipientName })); }}><option value="">Sem conta vinculada</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.email ? ` · ${s.email}` : ''}</option>)}</Select></Field>
                <div className="form-grid">
                  <Field label="Início do treino"><Input type="date" value={form.startDate} onChange={(e) => setForm((p) => ({ ...p, startDate: e.target.value }))} /></Field>
                  <Field label="Fim do treino (opcional)"><Input type="date" value={form.endDate} onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))} /></Field>
                </div>
                <Field label="Atualizações futuras"><Select value={form.updatePolicy} onChange={(e) => setForm((p) => ({ ...p, updatePolicy: e.target.value }))}><option value="confirm">Pedir confirmação ao aluno antes de aplicar</option><option value="immediate">Aplicar imediatamente quando a equipe publicar</option></Select></Field>
              </>
            )}
            <div className="form-grid">
              <Field label="Nome do aluno destinatário" required><Input value={form.recipientName} onChange={(e) => setForm((p) => ({ ...p, recipientName: e.target.value }))} placeholder="Nome e sobrenome" autoComplete="off" /></Field>
              <Field label="Número (WhatsApp) com DDD" required><Input value={form.recipientPhone} onChange={(e) => setForm((p) => ({ ...p, recipientPhone: e.target.value }))} placeholder="(11) 99999-9999" inputMode="tel" autoComplete="off" /></Field>
            </div>
            <div className="form-grid">
              <Field label="Validade do código (dias)" hint="0 = sem expiração"><Input type="number" min={0} max={365} value={form.expiryDays} onChange={(e) => setForm((p) => ({ ...p, expiryDays: e.target.value }))} /></Field>
              <Field label="Observação interna"><Input value={form.note} onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))} placeholder="Ex.: entregue no WhatsApp" /></Field>
            </div>
            <Notice tone="info">O aluno precisará informar exatamente este nome e número (além do código) depois de entrar no app. O código é de uso único por padrão, fica salvo no Supabase e o treino é baixado para uso offline.</Notice>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={Boolean(revokeTarget)} onClose={() => setRevokeTarget(null)} onConfirm={revokeCode} loading={revokeBusy} title="Revogar código" confirmLabel="Revogar código" message={<>O código terminado em <strong>{revokeTarget?.code_prefix}</strong> não poderá mais ser resgatado. Se já tiver sido resgatado, revogue a atribuição na página do aluno para encerrar o acesso.</>} />
      <ConfirmDialog open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} onConfirm={cancelPending} loading={cancelBusy} title="Cancelar atribuição pendente" confirmLabel="Cancelar atribuição" message={<>A atribuição pendente de <strong>{cancelTarget?.program?.name}</strong> será cancelada e todos os códigos ainda não resgatados vinculados a ela serão revogados.</>} />
    </div>
  );
}
