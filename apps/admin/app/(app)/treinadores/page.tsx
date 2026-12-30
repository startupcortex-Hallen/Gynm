'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, BadgeCheck, Edit3, GraduationCap, KeyRound, Link2, Plus, RefreshCw, Settings2, ShieldAlert, UserPlus, UserX } from 'lucide-react';
import { ACCOUNT_STATUS_LABELS, PERMISSION_LABELS, VERIFICATION_STATUS_LABELS, formatDate, initials } from '@vetor/core';
import type { Profile } from '@vetor/core';
import { useAuth, useToast, type CoachProfile } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Toggle, formatSupabaseError, statusTone } from '@/components/ui';

import { publicMediaUrl, supabase } from '@/lib/supabase';
import { adminCreateUser, setAccountStatus } from '@/lib/admin-api';

interface CoachRow extends Profile { permissions?: Record<string, boolean> | null; linkedIds: string[]; cref?: CoachProfile | null; }
const PERMISSION_KEYS = Object.keys(PERMISSION_LABELS);
const DEFAULT_PERMISSIONS: Record<string, boolean> = { can_manage_students: true, can_create_programs: true, can_edit_programs: true, can_manage_codes: true, can_view_progress: true, can_manage_catalog: false, can_manage_community: false, can_view_reports: true, can_manage_content: false, can_manage_challenges: false };
const EMPTY_NEW_COACH = { full_name: '', email: '', phone: '', password: genPassword(), council: 'CREF', professional_registration: '', registration_uf: '', specialty: '', verified: false };
const EMPTY_EDIT_COACH = { full_name: '', phone: '', council: 'CREF', professional_registration: '', registration_uf: '', specialty: '' };
function genPassword() { const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; return Array.from(crypto.getRandomValues(new Uint8Array(14))).map((b) => chars[b % chars.length]).join('') + '!7'; }
function verificationTone(status?: string | null): 'success' | 'warning' | 'error' | 'neutral' { return status === 'verified' ? 'success' : status === 'pending' ? 'warning' : status === 'suspended' || status === 'rejected' ? 'error' : 'neutral'; }

export default function CoachesPage() {
  const { isOwner, user, refresh } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<CoachRow[]>([]); const [students, setStudents] = useState<Array<{ id: string; full_name: string; email: string | null }>>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false); const [newCoach, setNewCoach] = useState(EMPTY_NEW_COACH); const [createBusy, setCreateBusy] = useState(false); const [createError, setCreateError] = useState<string | null>(null); const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [permTarget, setPermTarget] = useState<CoachRow | null>(null); const [permDraft, setPermDraft] = useState<Record<string, boolean>>(DEFAULT_PERMISSIONS); const [permBusy, setPermBusy] = useState(false);
  const [linkTarget, setLinkTarget] = useState<CoachRow | null>(null); const [linkDraft, setLinkDraft] = useState<string[]>([]); const [linkBusy, setLinkBusy] = useState(false);
  const [statusTarget, setStatusTarget] = useState<{ row: CoachRow; status: 'active' | 'suspended' | 'archived' } | null>(null); const [statusReason, setStatusReason] = useState(''); const [statusBusy, setStatusBusy] = useState(false);
  const [editTarget, setEditTarget] = useState<CoachRow | null>(null); const [editForm, setEditForm] = useState(EMPTY_EDIT_COACH); const [editBusy, setEditBusy] = useState(false); const [editError, setEditError] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [rolesRes, profilesRes, permsRes, linksRes, studentRolesRes, crefRes] = await Promise.all([
        supabase.from('user_roles').select('user_id, role'),
        supabase.from('profiles').select('*').order('full_name'),
        supabase.from('coach_permissions').select('*'),
        supabase.from('coach_students').select('coach_id, student_id'),
        supabase.from('user_roles').select('user_id').eq('role', 'student'),
        supabase.from('coach_profiles').select('*'),
      ]);
      const err = [rolesRes, profilesRes, permsRes, linksRes, studentRolesRes, crefRes].find((r) => r.error)?.error; if (err) throw err;
      const roles = (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>;
      const profiles = (profilesRes.data ?? []) as Profile[];
      const perms = new Map(((permsRes.data ?? []) as Array<Record<string, unknown>>).map((p) => [p.user_id as string, p]));
      const links = (linksRes.data ?? []) as Array<{ coach_id: string; student_id: string }>;
      const crefs = new Map(((crefRes.data ?? []) as CoachProfile[]).map((c) => [c.user_id, c]));
      const coachIds = new Set(roles.filter((r) => r.role === 'coach').map((r) => r.user_id));
      setRows(profiles.filter((p) => coachIds.has(p.id)).map((p) => ({ ...p, permissions: (perms.get(p.id) as Record<string, boolean> | undefined) ?? null, linkedIds: links.filter((l) => l.coach_id === p.id).map((l) => l.student_id), cref: crefs.get(p.id) ?? null })));
      const studentIds = new Set(((studentRolesRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
      setStudents(profiles.filter((p) => studentIds.has(p.id) && p.status === 'active').map((p) => ({ id: p.id, full_name: p.full_name, email: p.email })));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openCreate = () => { setNewCoach({ ...EMPTY_NEW_COACH, password: genPassword() }); setCreated(null); setCreateError(null); setCreateOpen(true); };
  const create = async () => {
    setCreateError(null);
    if (newCoach.full_name.trim().length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newCoach.email.trim()) || newCoach.password.length < 8) { setCreateError('Preencha nome, e-mail válido e senha temporária com pelo menos 8 caracteres.'); return; }
    if (newCoach.professional_registration.trim().length < 3) { setCreateError('Informe o número do registro profissional no CREF (ex.: CREF 123456-G/SP). Sem o registro o profissional não pode prescrever treinos.'); return; }
    if (!/^[A-Za-z]{2}$/.test(newCoach.registration_uf.trim())) { setCreateError('Informe a UF do CREF com 2 letras.'); return; }
    if (!/^CREF/i.test(newCoach.council.trim())) { setCreateError('O conselho do profissional de Educação Física deve ser o CREF.'); return; }
    setCreateBusy(true);
    try {
      const result = await adminCreateUser({
        email: newCoach.email.trim().toLowerCase(), password: newCoach.password, full_name: newCoach.full_name.trim(), phone: newCoach.phone.trim() || null, role: 'coach',
        council: newCoach.council.trim().toUpperCase(), professional_registration: newCoach.professional_registration.trim(), registration_uf: newCoach.registration_uf.trim().toUpperCase(),
        specialty: newCoach.specialty.trim(), verification_status: newCoach.verified ? 'verified' : 'pending',
      });
      if (!result.user_id) throw new Error(result.error ?? 'Não foi possível criar o treinador.');
      await supabase.from('coach_permissions').upsert({ user_id: result.user_id, ...DEFAULT_PERMISSIONS, updated_by: user?.id ?? null }, { onConflict: 'user_id' });
      setCreated({ email: newCoach.email.trim().toLowerCase(), password: newCoach.password });
      toast(newCoach.verified ? 'Personal cadastrado com CREF verificado. Já pode prescrever treinos.' : 'Personal cadastrado. Verifique o CREF para liberar a prescrição de treinos.', 'success');
      await load(); await refresh();
    } catch (e) { setCreateError(formatSupabaseError(e)); } finally { setCreateBusy(false); }
  };
  const setVerification = async (row: CoachRow, status: 'verified' | 'suspended' | 'pending') => {
    if (status === 'verified') {
      const c = row.cref;
      if (!c || c.professional_registration.trim().length < 3 || c.registration_uf.trim().length !== 2) { toast('Cadastre o número do CREF e a UF em “Editar dados” antes de verificar.', 'error'); return; }
    }
    setVerifyBusy(row.id);
    try {
      const payload = { verification_status: status, verified_at: status === 'verified' ? new Date().toISOString() : null, verified_by: status === 'verified' ? user?.id ?? null : null };
      const { error: upErr } = row.cref
        ? await supabase.from('coach_profiles').update(payload).eq('user_id', row.id)
        : await supabase.from('coach_profiles').insert({ user_id: row.id, ...payload });
      if (upErr) throw upErr;
      toast(status === 'verified' ? 'CREF verificado. O profissional pode prescrever e publicar treinos.' : status === 'suspended' ? 'Verificação suspensa. A prescrição de treinos fica bloqueada imediatamente.' : 'Verificação reaberta como pendente.', 'success');
      await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setVerifyBusy(null); }
  };
  const openPerm = (row: CoachRow) => { setPermTarget(row); setPermDraft({ ...DEFAULT_PERMISSIONS, ...Object.fromEntries(PERMISSION_KEYS.map((k) => [k, Boolean(row.permissions?.[k])])) }); };
  const savePerm = async () => {
    if (!permTarget) return; setPermBusy(true);
    try { const { error: e } = await supabase.from('coach_permissions').upsert({ user_id: permTarget.id, ...permDraft, updated_by: user?.id ?? null }, { onConflict: 'user_id' }); if (e) throw e; toast('Permissões atualizadas. Elas passam a valer imediatamente no servidor (RLS).', 'success'); setPermTarget(null); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setPermBusy(false); }
  };
  const openLinks = (row: CoachRow) => { setLinkTarget(row); setLinkDraft(row.linkedIds); };
  const saveLinks = async () => {
    if (!linkTarget) return; setLinkBusy(true);
    try {
      const { error: de } = await supabase.from('coach_students').delete().eq('coach_id', linkTarget.id); if (de) throw de;
      if (linkDraft.length) { const { error: ie } = await supabase.from('coach_students').insert(linkDraft.map((sid) => ({ coach_id: linkTarget.id, student_id: sid, created_by: user?.id ?? null }))); if (ie) throw ie; }
      toast('Vínculos de alunos atualizados. O treinador acessa somente os alunos marcados.', 'success'); setLinkTarget(null); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLinkBusy(false); }
  };
  const changeStatus = async () => {
    if (!statusTarget) return; setStatusBusy(true);
    try { await setAccountStatus(statusTarget.row.id, statusTarget.status, statusReason.trim() || null); toast('Status do treinador atualizado e acesso de autenticação sincronizado.', 'success'); setStatusTarget(null); setStatusReason(''); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setStatusBusy(false); }
  };
  const openEdit = (row: CoachRow) => {
    setEditTarget(row);
    setEditForm({ full_name: row.full_name, phone: row.phone ?? '', council: row.cref?.council ?? 'CREF', professional_registration: row.cref?.professional_registration ?? '', registration_uf: row.cref?.registration_uf ?? '', specialty: row.cref?.specialty ?? '' });
    setEditError(null);
  };
  const saveEdit = async () => {
    if (!editTarget) return;
    if (editForm.full_name.trim().length < 3) { setEditError('Informe o nome completo do treinador.'); return; }
    if (editForm.professional_registration.trim().length < 3) { setEditError('Informe o número do registro profissional no CREF.'); return; }
    if (!/^[A-Za-z]{2}$/.test(editForm.registration_uf.trim())) { setEditError('Informe a UF do CREF com 2 letras.'); return; }
    if (!/^CREF/i.test(editForm.council.trim())) { setEditError('O conselho deve ser o CREF.'); return; }
    setEditBusy(true); setEditError(null);
    try {
      const { error: e } = await supabase.from('profiles').update({ full_name: editForm.full_name.trim(), display_name: editForm.full_name.trim(), phone: editForm.phone.trim() || null }).eq('id', editTarget.id);
      if (e) throw e;
      const crefPayload = { user_id: editTarget.id, council: editForm.council.trim().toUpperCase(), professional_registration: editForm.professional_registration.trim(), registration_uf: editForm.registration_uf.trim().toUpperCase(), specialty: editForm.specialty.trim() || null };
      const { error: ce } = await supabase.from('coach_profiles').upsert(crefPayload, { onConflict: 'user_id' });
      if (ce) throw ce;
      toast('Dados e registro profissional do treinador atualizados.', 'success'); setEditTarget(null); await load(); await refresh();
    } catch (e) { setEditError(formatSupabaseError(e)); } finally { setEditBusy(false); }
  };
  const granted = (row: CoachRow) => PERMISSION_KEYS.filter((k) => row.permissions?.[k]);

  if (!isOwner) return <div className="stack"><PageHeader title="Treinadores" /><Notice tone="warning">Somente a proprietária pode gerenciar treinadores, permissões e vínculos de alunos.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Treinadores" subtitle="Cadastre profissionais de Educação Física (CREF), verifique o registro e defina permissões e alunos. No Brasil, a prescrição de treinos é exclusiva de profissional registrado no CREF — a proprietária administra, mas só prescreve com CREF verificado." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button><Button icon={UserPlus} onClick={openCreate}>Novo treinador</Button></>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="card">
        <div className="table-scroll"><table className="table"><thead><tr><th>Treinador</th><th>Status</th><th>CREF / Verificação</th><th>Alunos vinculados</th><th>Permissões ativas</th><th>Criado em</th><th>Ações</th></tr></thead><tbody>
          {loading ? <tr><td colSpan={7}><div className="loading-block"><RefreshCw className="spin" size={20} /></div></td></tr> : rows.length === 0 ? <tr><td colSpan={7}><EmptyState icon={GraduationCap} title="Nenhum treinador cadastrado" description="Cadastre um profissional de Educação Física com CREF para prescrever treinos e acompanhar alunos." action={<Button icon={Plus} onClick={openCreate}>Cadastrar treinador</Button>} /></td></tr> : rows.map((r) => {
            const cref = r.cref; const status = cref?.verification_status ?? 'pending';
            return (
            <tr key={r.id}>
                <td><div className="cell-media"><span className="avatar">{publicMediaUrl('avatars', r.avatar_path) ? <img src={publicMediaUrl('avatars', r.avatar_path) as string} alt="" /> : initials(r.full_name)}</span><div><div className="cell-title">{r.full_name}</div><div className="cell-sub">{r.email ?? 'Sem e-mail'}{r.phone ? ` · ${r.phone}` : ''}</div></div></div></td>
              <td><Badge tone={statusTone(r.status)}>{ACCOUNT_STATUS_LABELS[r.status]}</Badge></td>
              <td>
                <div className="stack" style={{ gap: 4 }}>
                  <Badge tone={verificationTone(status)} icon={status === 'verified' ? BadgeCheck : ShieldAlert}>{VERIFICATION_STATUS_LABELS[status as keyof typeof VERIFICATION_STATUS_LABELS] ?? status}</Badge>
                  <span className="small secondary">{cref?.professional_registration ? `${cref.council || 'CREF'} ${cref.professional_registration}${cref.registration_uf ? `/${cref.registration_uf}` : ''}` : 'Registro não informado'}</span>
                  {status === 'verified'
                    ? <Button variant="secondary" size="sm" icon={ShieldAlert} loading={verifyBusy === r.id} onClick={() => void setVerification(r, 'suspended')}>Suspender CREF</Button>
                    : <Button variant="secondary" size="sm" icon={BadgeCheck} loading={verifyBusy === r.id} onClick={() => void setVerification(r, 'verified')}>Verificar CREF</Button>}
                </div>
              </td>
              <td><Badge tone={r.linkedIds.length ? 'info' : 'neutral'}>{r.linkedIds.length} aluno{r.linkedIds.length === 1 ? '' : 's'}</Badge></td>
              <td><div className="row" style={{ gap: 4 }}>{granted(r).length === 0 ? <span className="small muted">Nenhuma permissão</span> : granted(r).slice(0, 4).map((k) => <Badge key={k} tone="neutral">{PERMISSION_LABELS[k]}</Badge>)}{granted(r).length > 4 ? <span className="small muted">+{granted(r).length - 4}</span> : null}</div></td>
              <td className="small secondary">{formatDate(r.created_at)}</td>
              <td><div className="table-actions"><button className="btn btn-ghost btn-icon btn-sm" title="Editar dados e CREF" onClick={() => openEdit(r)}><Edit3 size={15} /></button><Button variant="secondary" size="sm" icon={Settings2} onClick={() => openPerm(r)}>Permissões</Button><Button variant="secondary" size="sm" icon={Link2} onClick={() => openLinks(r)}>Alunos</Button><button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'active' ? 'Suspender' : 'Reativar'} onClick={() => { setStatusTarget({ row: r, status: r.status === 'active' ? 'suspended' : 'active' }); setStatusReason(''); }}>{r.status === 'active' ? <UserX size={15} /> : <RefreshCw size={15} />}</button>{r.status !== 'archived' ? <button className="btn btn-ghost btn-icon btn-sm" title="Arquivar" onClick={() => { setStatusTarget({ row: r, status: 'archived' }); setStatusReason(''); }}><Archive size={15} /></button> : null}</div></td>
            </tr>
          ); })}
        </tbody></table></div>
      </div>

      <Modal open={createOpen} onClose={() => { if (!createBusy) { setCreateOpen(false); setCreated(null); } }} title={created ? 'Treinador cadastrado' : 'Novo treinador (personal)'} description={created ? 'Envie as credenciais temporárias por um canal seguro.' : 'A conta recebe o papel coach. O registro no CREF é obrigatório para prescrever treinos (regra profissional brasileira).'} size="lg"
        footer={created ? <Button onClick={() => { setCreateOpen(false); setCreated(null); }}>Concluir</Button> : <><Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={createBusy}>Cancelar</Button><Button loading={createBusy} icon={UserPlus} onClick={() => void create()}>Cadastrar treinador</Button></>}>
        {created ? <div className="stack"><Notice tone="success">Conta de treinador criada. A senha não será exibida novamente.</Notice><div className="card-subtle"><div className="small muted">E-mail</div><div className="strong">{created.email}</div><div className="small muted" style={{ marginTop: 8 }}>Senha temporária</div><div className="code-display" style={{ fontSize: 20, padding: 12, letterSpacing: '0.04em' }}>{created.password}</div></div><p className="small muted">O treinador acessa o painel web. Vincule alunos, revise as permissões e verifique o CREF em “Verificar CREF” para liberar a prescrição de treinos.</p></div> : (
          <div className="stack">{createError ? <Notice tone="error">{createError}</Notice> : null}<Notice tone="info">A conta é criada no servidor, que valida se quem chama é a proprietária. A chave de serviço nunca é enviada ao navegador.</Notice>
            <div className="form-grid">
              <Field label="Nome completo" required className="span-2"><Input value={newCoach.full_name} onChange={(e) => setNewCoach((p) => ({ ...p, full_name: e.target.value }))} placeholder="Nome do profissional" /></Field>
              <Field label="E-mail" required><Input type="email" value={newCoach.email} onChange={(e) => setNewCoach((p) => ({ ...p, email: e.target.value }))} placeholder="profissional@exemplo.com" /></Field>
              <Field label="Telefone (opcional)"><Input value={newCoach.phone} onChange={(e) => setNewCoach((p) => ({ ...p, phone: e.target.value }))} placeholder="(00) 00000-0000" /></Field>
              <Field label="Senha temporária" required className="span-2"><div className="row" style={{ flexWrap: 'nowrap' }}><Input value={newCoach.password} onChange={(e) => setNewCoach((p) => ({ ...p, password: e.target.value }))} style={{ fontFamily: 'var(--font-mono)' }} /><Button variant="secondary" icon={RefreshCw} onClick={() => setNewCoach((p) => ({ ...p, password: genPassword() }))}>Gerar</Button></div></Field>
              <Field label="Conselho" required><Input value={newCoach.council} onChange={(e) => setNewCoach((p) => ({ ...p, council: e.target.value }))} placeholder="CREF" /></Field>
              <Field label="Número do CREF" required hint="Ex.: 123456-G/SP"><Input value={newCoach.professional_registration} onChange={(e) => setNewCoach((p) => ({ ...p, professional_registration: e.target.value }))} placeholder="123456-G/SP" /></Field>
              <Field label="UF do registro" required><Input value={newCoach.registration_uf} onChange={(e) => setNewCoach((p) => ({ ...p, registration_uf: e.target.value.toUpperCase().slice(0, 2) }))} placeholder="SP" maxLength={2} /></Field>
              <Field label="Especialidade (opcional)"><Input value={newCoach.specialty} onChange={(e) => setNewCoach((p) => ({ ...p, specialty: e.target.value }))} placeholder="Hipertrofia, emagrecimento…" /></Field>
              <div className="span-full"><Toggle checked={newCoach.verified} onChange={(v) => setNewCoach((p) => ({ ...p, verified: v }))} label="Registro CREF conferido e verificado" description="Libera imediatamente a prescrição e publicação de treinos. Confira o registro antes de marcar." /></div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => { if (!editBusy) setEditTarget(null); }} title="Editar dados e registro do treinador" description="Atualize nome, contato e registro profissional no CREF." size="lg" footer={<><Button variant="secondary" onClick={() => setEditTarget(null)} disabled={editBusy}>Cancelar</Button><Button loading={editBusy} onClick={() => void saveEdit()}>Salvar alterações</Button></>}>
        <div className="stack">
          {editError ? <Notice tone="error">{editError}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome completo" required className="span-2"><Input value={editForm.full_name} onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))} autoComplete="off" /></Field>
            <Field label="Telefone / WhatsApp" className="span-2"><Input value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} placeholder="(11) 99999-9999" inputMode="tel" autoComplete="off" /></Field>
            <Field label="Conselho" required><Input value={editForm.council} onChange={(e) => setEditForm((p) => ({ ...p, council: e.target.value }))} placeholder="CREF" /></Field>
            <Field label="Número do CREF" required><Input value={editForm.professional_registration} onChange={(e) => setEditForm((p) => ({ ...p, professional_registration: e.target.value }))} placeholder="123456-G/SP" /></Field>
            <Field label="UF do registro" required><Input value={editForm.registration_uf} onChange={(e) => setEditForm((p) => ({ ...p, registration_uf: e.target.value.toUpperCase().slice(0, 2) }))} placeholder="SP" maxLength={2} /></Field>
            <Field label="Especialidade (opcional)"><Input value={editForm.specialty} onChange={(e) => setEditForm((p) => ({ ...p, specialty: e.target.value }))} /></Field>
          </div>
          <Notice tone="info">E-mail de acesso e senha são alterados pelos fluxos de autenticação. Após o CREF verificado, somente a proprietária pode alterar os dados do registro.</Notice>
        </div>
      </Modal>

      <Modal open={Boolean(permTarget)} onClose={() => setPermTarget(null)} title={`Permissões — ${permTarget?.full_name ?? ''}`} description="A proprietária sempre tem acesso total. O treinador recebe apenas o que estiver marcado." size="lg" footer={<><Button variant="secondary" onClick={() => setPermTarget(null)} disabled={permBusy}>Cancelar</Button><Button loading={permBusy} onClick={() => void savePerm()}>Salvar permissões</Button></>}>
        <div>{PERMISSION_KEYS.map((key) => <Toggle key={key} checked={Boolean(permDraft[key])} onChange={(v) => setPermDraft((p) => ({ ...p, [key]: v }))} label={PERMISSION_LABELS[key]} description={key === 'can_manage_catalog' ? 'Criar e editar exercícios, aparelhos e métodos.' : key === 'can_edit_programs' ? 'Editar apenas os treinos criados pelo próprio treinador.' : key === 'can_manage_community' ? 'Ocultar/remover publicações e comentários e resolver denúncias.' : key === 'can_manage_codes' ? 'Atribuir treinos e gerar/revogar códigos para alunos vinculados ou criados por ele.' : undefined} />)}</div>
      </Modal>

      <Modal open={Boolean(linkTarget)} onClose={() => setLinkTarget(null)} title={`Alunos de ${linkTarget?.full_name ?? ''}`} description="O treinador só acessa dados de alunos aqui vinculados, respeitando também as permissões." footer={<><Button variant="secondary" onClick={() => setLinkTarget(null)} disabled={linkBusy}>Cancelar</Button><Button loading={linkBusy} onClick={() => void saveLinks()}>Salvar vínculos</Button></>}>
        {students.length === 0 ? <EmptyState icon={Link2} title="Nenhum aluno ativo cadastrado" description="Cadastre alunos antes de vinculá-los a um treinador." /> : <div className="check-list" style={{ maxHeight: 360 }}>{students.map((s) => <label key={s.id} className="check-item"><input type="checkbox" checked={linkDraft.includes(s.id)} onChange={(e) => setLinkDraft((prev) => e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id))} /><span><strong>{s.full_name}</strong><span className="small muted"> · {s.email}</span></span></label>)}</div>}
      </Modal>

      <Modal open={Boolean(statusTarget)} onClose={() => { if (!statusBusy) setStatusTarget(null); }} title={statusTarget?.status === 'active' ? 'Reativar treinador' : statusTarget?.status === 'suspended' ? 'Suspender treinador' : 'Arquivar treinador'} footer={<><Button variant="secondary" onClick={() => setStatusTarget(null)} disabled={statusBusy}>Cancelar</Button><Button variant={statusTarget?.status === 'active' ? 'primary' : 'danger'} loading={statusBusy} onClick={() => void changeStatus()}>{statusTarget?.status === 'active' ? 'Reativar' : statusTarget?.status === 'suspended' ? 'Suspender' : 'Arquivar'}</Button></>}>
        <div className="stack">{statusTarget?.status !== 'active' ? <><Notice tone="warning">O treinador perderá temporariamente o acesso ao painel. Nenhum dado ou vínculo será apagado.</Notice><Field label="Motivo (opcional)"><Input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} /></Field></> : <Notice tone="success">O treinador voltará a acessar o painel com as permissões e vínculos já configurados.</Notice>}</div>
      </Modal>
    </div>
  );
}
