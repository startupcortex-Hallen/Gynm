'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, BadgeCheck, Edit3, HeartPulse, Link2, Plus, RefreshCw, ShieldAlert, UserPlus, UserX } from 'lucide-react';
import { ACCOUNT_STATUS_LABELS, VERIFICATION_STATUS_LABELS, formatDate, initials } from '@vetor/core';
import type { Profile } from '@vetor/core';
import { useAuth, useToast, type NutritionistProfile } from '@/components/providers';
import { Badge, Button, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Tabs, Toggle, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { publicMediaUrl, supabase } from '@/lib/supabase';
import { adminCreateUser, setAccountStatus } from '@/lib/admin-api';

interface NutritionistRow extends Profile { nutri?: NutritionistProfile | null; linkedIds: string[]; }
const COUNCILS = ['CRN', 'CRN-1', 'CRN-2', 'CRN-3', 'CRN-4', 'CRN-5', 'CRN-6', 'CRN-7', 'CRN-8', 'CRN-9', 'CRN-10'];

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(14))).map((b) => chars[b % chars.length]).join('') + '!7';
}

const EMPTY_FORM = { full_name: '', email: '', phone: '', password: genPassword(), council: 'CRN', professional_registration: '', registration_uf: '', specialty: '', verified: false };

export default function NutritionistsPage() {
  const { isOwner, user, refresh } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<NutritionistRow[]>([]); const [students, setStudents] = useState<Array<{ id: string; full_name: string; email: string | null }>>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [tab, setTab] = useState<'all' | 'verified' | 'pending' | 'suspended'>('all');
  const [createOpen, setCreateOpen] = useState(false); const [form, setForm] = useState(EMPTY_FORM); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null); const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [editTarget, setEditTarget] = useState<NutritionistRow | null>(null); const [editForm, setEditForm] = useState({ full_name: '', phone: '', council: '', professional_registration: '', registration_uf: '', specialty: '', bio: '' }); const [editError, setEditError] = useState<string | null>(null);
  const [linkTarget, setLinkTarget] = useState<NutritionistRow | null>(null); const [linkDraft, setLinkDraft] = useState<string[]>([]); const [linkBusy, setLinkBusy] = useState(false);
  const [statusTarget, setStatusTarget] = useState<{ row: NutritionistRow; status: 'active' | 'suspended' | 'archived' } | null>(null); const [statusReason, setStatusReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [rolesRes, profilesRes, nutriRes, linksRes, studentRolesRes] = await Promise.all([
        supabase.from('user_roles').select('user_id, role'),
        supabase.from('profiles').select('*').order('full_name'),
        supabase.from('nutritionist_profiles').select('*'),
        supabase.from('nutritionist_students').select('nutritionist_id, student_id'),
        supabase.from('user_roles').select('user_id').eq('role', 'student'),
      ]);
      const err = [rolesRes, profilesRes, nutriRes, linksRes, studentRolesRes].find((r) => r.error)?.error; if (err) throw err;
      const roles = (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>;
      const profiles = (profilesRes.data ?? []) as Profile[];
      const nutris = new Map(((nutriRes.data ?? []) as NutritionistProfile[]).map((n) => [n.user_id, n]));
      const links = (linksRes.data ?? []) as Array<{ nutritionist_id: string; student_id: string }>;
      const ids = new Set(roles.filter((r) => r.role === 'nutritionist').map((r) => r.user_id));
      setRows(profiles.filter((p) => ids.has(p.id)).map((p) => ({ ...p, nutri: nutris.get(p.id) ?? null, linkedIds: links.filter((l) => l.nutritionist_id === p.id).map((l) => l.student_id) })));
      const studentIds = new Set(((studentRolesRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id));
      setStudents(profiles.filter((p) => studentIds.has(p.id) && p.status === 'active').map((p) => ({ id: p.id, full_name: p.full_name, email: p.email })));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => {
      const status = r.nutri?.verification_status ?? 'pending';
      if (tab !== 'all' && status !== tab) return false;
      return !term || `${r.full_name} ${r.email ?? ''} ${r.phone ?? ''} ${r.nutri?.specialty ?? ''} ${r.nutri?.professional_registration ?? ''}`.toLowerCase().includes(term);
    });
  }, [rows, q, tab]);

  if (!isOwner) return <div className="stack"><PageHeader title="Nutricionistas" /><Notice tone="warning">Somente a proprietária pode cadastrar nutricionistas, verificar registro profissional e vincular alunos.</Notice></div>;

  const openCreate = () => { setForm({ ...EMPTY_FORM, password: genPassword() }); setCreated(null); setFormError(null); setCreateOpen(true); };

  const create = async () => {
    setFormError(null);
    if (form.full_name.trim().length < 3) { setFormError('Informe o nome completo.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setFormError('Informe um e-mail válido.'); return; }
    if (form.password.length < 8) { setFormError('A senha temporária precisa de pelo menos 8 caracteres.'); return; }
    if (form.professional_registration.trim().length < 3) { setFormError('Informe o registro profissional (ex.: CRN 12345).'); return; }
    if (form.registration_uf.trim().length !== 2) { setFormError('Informe a UF do registro com 2 letras.'); return; }
    setBusy(true);
    try {
      const result = await adminCreateUser({
        email: form.email.trim().toLowerCase(), password: form.password, full_name: form.full_name.trim(), phone: form.phone.trim() || null, role: 'nutritionist',
        council: form.council, professional_registration: form.professional_registration.trim(), registration_uf: form.registration_uf.trim().toUpperCase(), specialty: form.specialty.trim(),
        verification_status: form.verified ? 'verified' : 'pending',
      });
      if (!result.user_id) throw new Error(result.error ?? 'Não foi possível criar a nutricionista.');
      setCreated({ email: form.email.trim().toLowerCase(), password: form.password });
      toast(form.verified ? 'Nutricionista cadastrada e verificada.' : 'Nutricionista cadastrada. Verifique o registro para liberar a prescrição.', 'success');
      await load(); await refresh();
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const openEdit = (row: NutritionistRow) => {
    setEditTarget(row);
    setEditForm({ full_name: row.full_name, phone: row.phone ?? '', council: row.nutri?.council ?? 'CRN', professional_registration: row.nutri?.professional_registration ?? '', registration_uf: row.nutri?.registration_uf ?? '', specialty: row.nutri?.specialty ?? '', bio: row.nutri?.bio ?? '' });
    setEditError(null);
  };
  const saveEdit = async () => {
    if (!editTarget) return;
    if (editForm.full_name.trim().length < 3) { setEditError('Informe o nome completo.'); return; }
    if (editForm.professional_registration.trim().length < 3) { setEditError('Informe o número do registro profissional no CRN.'); return; }
    if (editForm.registration_uf.trim().length !== 2) { setEditError('Informe a UF do registro com 2 letras.'); return; }
    if (!/^CRN/i.test(editForm.council.trim())) { setEditError('O conselho da nutricionista deve ser o CRN.'); return; }
    setBusy(true); setEditError(null);
    try {
      const { error: pe } = await supabase.from('profiles').update({ full_name: editForm.full_name.trim(), display_name: editForm.full_name.trim(), phone: editForm.phone.trim() || null }).eq('id', editTarget.id);
      if (pe) throw pe;
      const { error: ne } = await supabase.from('nutritionist_profiles').update({
        council: editForm.council.trim(), professional_registration: editForm.professional_registration.trim(), registration_uf: editForm.registration_uf.trim().toUpperCase().slice(0, 2), specialty: editForm.specialty.trim() || null, bio: editForm.bio.trim() || null,
      }).eq('user_id', editTarget.id);
      if (ne) throw ne;
      toast('Dados da nutricionista atualizados.', 'success'); setEditTarget(null); await load();
    } catch (e) { setEditError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const setVerification = async (row: NutritionistRow, status: NutritionistProfile['verification_status']) => {
    if (status === 'verified') {
      const n = row.nutri;
      if (!n || n.professional_registration.trim().length < 3 || n.registration_uf.trim().length !== 2 || !/^CRN/i.test(n.council)) {
        toast('Cadastre o número do CRN, conselho CRN e UF em “Editar dados” antes de verificar.', 'error');
        return;
      }
    }
    try {
      const { error } = await supabase.from('nutritionist_profiles').update({
        verification_status: status, verified_at: status === 'verified' ? new Date().toISOString() : null, verified_by: status === 'verified' ? user?.id ?? null : null,
      }).eq('user_id', row.id);
      if (error) throw error;
      toast(status === 'verified' ? 'Registro verificado. A nutricionista pode prescrever e publicar dietas.' : status === 'suspended' ? 'Verificação suspensa. A prescrição fica bloqueada imediatamente.' : 'Verificação atualizada.', 'success');
      await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const openLinks = (row: NutritionistRow) => { setLinkTarget(row); setLinkDraft(row.linkedIds); };
  const saveLinks = async () => {
    if (!linkTarget) return; setLinkBusy(true);
    try {
      const { error: de } = await supabase.from('nutritionist_students').delete().eq('nutritionist_id', linkTarget.id); if (de) throw de;
      if (linkDraft.length) { const { error: ie } = await supabase.from('nutritionist_students').insert(linkDraft.map((sid) => ({ nutritionist_id: linkTarget.id, student_id: sid, created_by: user?.id ?? null }))); if (ie) throw ie; }
      toast('Alunos vinculados atualizados. A nutricionista acessa apenas os alunos marcados.', 'success'); setLinkTarget(null); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLinkBusy(false); }
  };

  const changeStatus = async () => {
    if (!statusTarget) return; setBusy(true);
    try {
      await setAccountStatus(statusTarget.row.id, statusTarget.status, statusReason.trim() || null);
      toast('Status da conta atualizado.', 'success'); setStatusTarget(null); setStatusReason(''); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setBusy(false); }
  };

  const columns: Column<NutritionistRow>[] = [
    { key: 'name', label: 'Nutricionista', sortValue: (r) => r.full_name, render: (r) => { const url = publicMediaUrl('avatars', r.avatar_path); return <div className="cell-media"><span className="avatar">{url ? <img src={url} alt="" /> : initials(r.full_name)}</span><div><div className="cell-title">{r.full_name}</div><div className="cell-sub">{r.email ?? 'Sem e-mail'}{r.phone ? ` · ${r.phone}` : ''}</div></div></div>; } },
    { key: 'registration', label: 'Registro profissional', sortValue: (r) => r.nutri?.professional_registration ?? '', render: (r) => <div><div className="small strong">{r.nutri?.council} {r.nutri?.professional_registration || '—'}{r.nutri?.registration_uf ? `/${r.nutri.registration_uf}` : ''}</div><div className="tiny muted">{r.nutri?.specialty || 'Sem especialidade informada'}</div></div> },
    { key: 'verification', label: 'Verificação', sortValue: (r) => r.nutri?.verification_status ?? 'pending', render: (r) => { const st = r.nutri?.verification_status ?? 'pending'; return <Badge tone={st === 'verified' ? 'success' : st === 'pending' ? 'warning' : 'error'} icon={st === 'verified' ? BadgeCheck : ShieldAlert}>{VERIFICATION_STATUS_LABELS[st] ?? st}</Badge>; } },
    { key: 'account', label: 'Conta', render: (r) => <Badge tone={statusTone(r.status)}>{ACCOUNT_STATUS_LABELS[r.status]}</Badge> },
    { key: 'linked', label: 'Alunos vinculados', render: (r) => <Badge tone={r.linkedIds.length ? 'info' : 'neutral'}>{r.linkedIds.length} aluno{r.linkedIds.length === 1 ? '' : 's'}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => {
      const st = r.nutri?.verification_status ?? 'pending';
      return (
        <div className="table-actions">
          {st !== 'verified' ? <Button variant="secondary" size="sm" icon={BadgeCheck} onClick={() => void setVerification(r, 'verified')}>Verificar</Button> : <Button variant="secondary" size="sm" icon={ShieldAlert} onClick={() => void setVerification(r, 'suspended')}>Suspender verificação</Button>}
          <Button variant="secondary" size="sm" icon={Link2} onClick={() => openLinks(r)}>Alunos</Button>
          <button className="btn btn-ghost btn-icon btn-sm" title="Editar dados profissionais" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
          <button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'active' ? 'Suspender conta' : 'Reativar conta'} onClick={() => { setStatusTarget({ row: r, status: r.status === 'active' ? 'suspended' : 'active' }); setStatusReason(''); }}>{r.status === 'active' ? <UserX size={15} /> : <RefreshCw size={15} />}</button>
          {r.status !== 'archived' ? <button className="btn btn-ghost btn-icon btn-sm" title="Arquivar conta" onClick={() => { setStatusTarget({ row: r, status: 'archived' }); setStatusReason(''); }}><Archive size={15} /></button> : null}
        </div>
      );
    } },
  ];

  return (
    <div className="stack">
      <PageHeader title="Nutricionistas" subtitle="Cadastre nutricionistas, verifique o registro profissional e vincule alunos. Somente profissionais verificados prescrevem e publicam dietas; o personal não recebe acesso às dietas." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button><Button icon={UserPlus} onClick={openCreate}>Nova nutricionista</Button></>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, e-mail, registro ou especialidade…" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todas', count: rows.length }, { id: 'verified', label: 'Verificadas', count: rows.filter((r) => r.nutri?.verification_status === 'verified').length }, { id: 'pending', label: 'Pendentes', count: rows.filter((r) => (r.nutri?.verification_status ?? 'pending') === 'pending').length }, { id: 'suspended', label: 'Suspensas', count: rows.filter((r) => r.nutri?.verification_status === 'suspended' || r.nutri?.verification_status === 'rejected').length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={HeartPulse} emptyTitle="Nenhuma nutricionista encontrada" emptyDescription="Cadastre a primeira nutricionista, verifique o registro e vincule alunos para liberar a prescrição de dietas." emptyAction={<Button icon={Plus} onClick={openCreate}>Cadastrar nutricionista</Button>} pageSize={10} />
      </div>

      <Modal open={createOpen} onClose={() => { if (!busy) { setCreateOpen(false); setCreated(null); } }} title={created ? 'Nutricionista cadastrada' : 'Nova nutricionista'} description={created ? 'Envie as credenciais temporárias por um canal seguro.' : 'A conta recebe o papel nutritionist, separado do personal trainer e do aluno.'} size="lg"
        footer={created ? <Button onClick={() => { setCreateOpen(false); setCreated(null); }}>Concluir</Button> : <><Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={busy}>Cancelar</Button><Button loading={busy} icon={UserPlus} onClick={() => void create()}>Cadastrar nutricionista</Button></>}>
        {created ? (
          <div className="stack"><Notice tone="success">Conta criada. A senha não será exibida novamente.</Notice><div className="card-subtle"><div className="small muted">E-mail</div><div className="strong">{created.email}</div><div className="small muted" style={{ marginTop: 8 }}>Senha temporária</div><div className="code-display" style={{ fontSize: 20, padding: 12 }}>{created.password}</div></div><p className="small muted">A nutricionista acessa o painel web, vê apenas os alunos vinculados e só prescreve após a verificação do registro profissional.</p></div>
        ) : (
          <div className="stack">
            {formError ? <Notice tone="error">{formError}</Notice> : null}
            <div className="form-grid">
              <Field label="Nome completo" required className="span-2"><Input value={form.full_name} onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))} placeholder="Nome completo" autoComplete="off" /></Field>
              <Field label="E-mail" required><Input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="nutricionista@exemplo.com" autoComplete="off" /></Field>
              <Field label="Telefone / contato"><Input value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} placeholder="(00) 00000-0000" inputMode="tel" /></Field>
              <Field label="Conselho"><Select value={form.council} onChange={(e) => setForm((p) => ({ ...p, council: e.target.value }))}>{COUNCILS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
              <Field label="Registro profissional" required><Input value={form.professional_registration} onChange={(e) => setForm((p) => ({ ...p, professional_registration: e.target.value }))} placeholder="Ex.: 12345" /></Field>
              <Field label="UF do registro" required><Input value={form.registration_uf} onChange={(e) => setForm((p) => ({ ...p, registration_uf: e.target.value.toUpperCase().slice(0, 2) }))} placeholder="SP" maxLength={2} /></Field>
              <Field label="Especialidade"><Input value={form.specialty} onChange={(e) => setForm((p) => ({ ...p, specialty: e.target.value }))} placeholder="Ex.: Nutrição esportiva" /></Field>
              <Field label="Senha temporária" required className="span-2" hint="Mínimo de 8 caracteres."><div className="row" style={{ flexWrap: 'nowrap' }}><Input value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} style={{ fontFamily: 'var(--font-mono)' }} /><Button variant="secondary" icon={RefreshCw} onClick={() => setForm((p) => ({ ...p, password: genPassword() }))}>Gerar</Button></div></Field>
            </div>
            <Toggle checked={form.verified} onChange={(v) => setForm((p) => ({ ...p, verified: v }))} label="Registro já conferido — marcar como verificado" description="Sem verificação, a profissional entra no painel mas não consegue prescrever nem publicar dietas." />
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => { if (!busy) setEditTarget(null); }} title="Editar nutricionista" size="lg" footer={<><Button variant="secondary" onClick={() => setEditTarget(null)} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={() => void saveEdit()}>Salvar</Button></>}>
        <div className="stack">
          {editError ? <Notice tone="error">{editError}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome completo" required className="span-2"><Input value={editForm.full_name} onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))} /></Field>
            <Field label="Telefone / contato"><Input value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} /></Field>
            <Field label="Especialidade"><Input value={editForm.specialty} onChange={(e) => setEditForm((p) => ({ ...p, specialty: e.target.value }))} /></Field>
            <Field label="Conselho"><Select value={editForm.council} onChange={(e) => setEditForm((p) => ({ ...p, council: e.target.value }))}>{COUNCILS.map((c) => <option key={c} value={c}>{c}</option>)}</Select></Field>
            <Field label="Registro profissional"><Input value={editForm.professional_registration} onChange={(e) => setEditForm((p) => ({ ...p, professional_registration: e.target.value }))} /></Field>
            <Field label="UF do registro"><Input value={editForm.registration_uf} onChange={(e) => setEditForm((p) => ({ ...p, registration_uf: e.target.value.toUpperCase().slice(0, 2) }))} maxLength={2} /></Field>
            <Field label="Mini biografia" className="span-2"><textarea className="textarea" rows={3} value={editForm.bio} onChange={(e) => setEditForm((p) => ({ ...p, bio: e.target.value }))} /></Field>
          </div>
          <p className="small muted">Foto e nome de exibição do painel: a profissional edita a foto em “Meu perfil”. A senha é alterada pelo fluxo de recuperação.</p>
        </div>
      </Modal>

      <Modal open={Boolean(linkTarget)} onClose={() => setLinkTarget(null)} title={`Alunos de ${linkTarget?.full_name ?? ''}`} description="A nutricionista acessa somente os alunos vinculados aqui. O personal trainer não ganha acesso às dietas por causa deste vínculo." footer={<><Button variant="secondary" onClick={() => setLinkTarget(null)} disabled={linkBusy}>Cancelar</Button><Button loading={linkBusy} onClick={() => void saveLinks()}>Salvar vínculos</Button></>}>
        {students.length === 0 ? <EmptyState icon={Link2} title="Nenhum aluno ativo cadastrado" description="Cadastre alunos antes de vinculá-los." /> : <div className="check-list" style={{ maxHeight: 380 }}>{students.map((s) => <label key={s.id} className="check-item"><input type="checkbox" checked={linkDraft.includes(s.id)} onChange={(e) => setLinkDraft((prev) => e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id))} /><span><strong>{s.full_name}</strong><span className="small muted"> · {s.email}</span></span></label>)}</div>}
      </Modal>

      <Modal open={Boolean(statusTarget)} onClose={() => { if (!busy) setStatusTarget(null); }} title={statusTarget?.status === 'active' ? 'Reativar conta' : statusTarget?.status === 'suspended' ? 'Suspender conta' : 'Arquivar conta'} footer={<><Button variant="secondary" onClick={() => setStatusTarget(null)} disabled={busy}>Cancelar</Button><Button variant={statusTarget?.status === 'active' ? 'primary' : 'danger'} loading={busy} onClick={() => void changeStatus()}>{statusTarget?.status === 'active' ? 'Reativar' : statusTarget?.status === 'suspended' ? 'Suspender' : 'Arquivar'}</Button></>}>
        <div className="stack">
          <Notice tone={statusTarget?.status === 'active' ? 'success' : 'warning'}>{statusTarget?.status === 'active' ? 'A nutricionista voltará a acessar o painel conforme verificação e vínculos.' : 'O acesso ao painel será bloqueado. Nenhum plano alimentar ou histórico será apagado.'}</Notice>
          {statusTarget?.status !== 'active' ? <Field label="Motivo (opcional)"><Input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} /></Field> : null}
        </div>
      </Modal>
    </div>
  );
}
