'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Archive, Eye, Plus, RefreshCw, Search, UserCheck, UserCog, UserPlus, UserX } from 'lucide-react';
import { ACCOUNT_STATUS_LABELS, formatDate, formatRelativeDays, initials } from '@vetor/core';
import type { Profile } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Select, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { publicMediaUrl, supabase } from '@/lib/supabase';
import { adminCreateUser, setAccountStatus } from '@/lib/admin-api';

interface StudentRow extends Profile { }

function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes).map((b) => chars[b % chars.length]).join('') + '!7';
}

export default function StudentsPage() {
  const { user, isOwner, can, profile: me } = useAuth(); const { toast } = useToast();
  const canManage = isOwner || can('can_manage_students');
  const [rows, setRows] = useState<StudentRow[]>([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [trainingByStudent, setTrainingByStudent] = useState<Record<string, string>>({});
  const [lastByStudent, setLastByStudent] = useState<Record<string, { at: string; status: string }>>({});
  const [tab, setTab] = useState<'all' | 'active' | 'without' | 'suspended' | 'archived'>('all');
  const [createOpen, setCreateOpen] = useState(false); const [createBusy, setCreateBusy] = useState(false); const [createError, setCreateError] = useState<string | null>(null);
  const [newStudent, setNewStudent] = useState({ full_name: '', email: '', password: generatePassword(), phone: '' });
  const [createdInfo, setCreatedInfo] = useState<{ email: string; password: string } | null>(null);
  const [editTarget, setEditTarget] = useState<StudentRow | null>(null); const [editForm, setEditForm] = useState({ full_name: '', phone: '', birth_date: '', biological_sex: '', height_cm: '', city: '', display_name: '' }); const [editBusy, setEditBusy] = useState(false); const [editError, setEditError] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ row: StudentRow; status: 'suspended' | 'active' | 'archived' } | null>(null); const [statusReason, setStatusReason] = useState(''); const [statusBusy, setStatusBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [profilesRes, rolesRes, assignmentsRes, sessionsRes] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('user_roles').select('user_id, role'),
        supabase.from('training_assignments').select('student_id, status, program:workout_programs!training_assignments_program_id_fkey(name)').eq('status', 'active'),
        supabase.from('workout_sessions').select('student_id, started_at, status').order('started_at', { ascending: false }).limit(400),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (rolesRes.error && isOwner) throw rolesRes.error;
      const profiles = (profilesRes.data ?? []) as Profile[];
      const roleRows = (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>;
      if (isOwner) {
        const studentIds = new Set(roleRows.filter((r) => r.role === 'student').map((r) => r.user_id));
        setRows(profiles.filter((p) => studentIds.has(p.id)));
      } else {
        setRows(profiles.filter((p) => p.id !== user?.id));
      }
      const training: Record<string, string> = {};
      for (const a of (assignmentsRes.data ?? []) as unknown as Array<{ student_id: string | null; status: string; program?: { name?: string } | null }>) {
        if (a.student_id && a.status === 'active' && a.program?.name && !training[a.student_id]) training[a.student_id] = a.program.name;
      }
      setTrainingByStudent(training);
      const last: Record<string, { at: string; status: string }> = {};
      for (const s of (sessionsRes.data ?? []) as Array<{ student_id: string; started_at: string; status: string }>) {
        if (!last[s.student_id]) last[s.student_id] = { at: s.started_at, status: s.status };
      }
      setLastByStudent(last);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLoading(false); }
  }, [isOwner, user, toast]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => { const t = q.toLowerCase(); return rows.filter((r) => {
    if (tab === 'without') { if (r.status !== 'active' || trainingByStudent[r.id]) return false; }
    else if (tab !== 'all' && r.status !== tab) return false;
    return !t || `${r.full_name} ${r.email ?? ''} ${r.phone ?? ''} ${r.city ?? ''}`.toLowerCase().includes(t);
  }); }, [rows, q, tab, trainingByStudent]);
  const withoutTrainingCount = useMemo(() => rows.filter((r) => r.status === 'active' && !trainingByStudent[r.id]).length, [rows, trainingByStudent]);

  const openCreate = () => { setNewStudent({ full_name: '', email: '', password: generatePassword(), phone: '' }); setCreatedInfo(null); setCreateError(null); setCreateOpen(true); };
  const createStudent = async () => {
    setCreateError(null);
    if (newStudent.full_name.trim().length < 3) { setCreateError('Informe o nome completo do aluno.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newStudent.email.trim())) { setCreateError('Informe um e-mail válido.'); return; }
    if (newStudent.password.length < 8) { setCreateError('A senha temporária deve ter pelo menos 8 caracteres.'); return; }
    setCreateBusy(true);
    try {
      const result = await adminCreateUser({ email: newStudent.email.trim().toLowerCase(), password: newStudent.password, full_name: newStudent.full_name.trim(), phone: newStudent.phone.trim() || null, role: 'student' });
      if (!result.user_id) throw new Error(result.error ?? 'Não foi possível criar a conta do aluno.');
      if (!isOwner && user) await supabase.from('coach_students').upsert({ coach_id: user.id, student_id: result.user_id, created_by: user.id }, { onConflict: 'coach_id,student_id' });
      setCreatedInfo({ email: newStudent.email.trim().toLowerCase(), password: newStudent.password });
      toast('Aluno cadastrado. Envie as credenciais temporárias com segurança.', 'success'); await load();
    } catch (e) { setCreateError(formatSupabaseError(e)); } finally { setCreateBusy(false); }
  };

  const openEdit = (row: StudentRow) => { setEditTarget(row); setEditForm({ full_name: row.full_name, phone: row.phone ?? '', birth_date: row.birth_date ?? '', biological_sex: row.biological_sex ?? '', height_cm: row.height_cm != null ? String(row.height_cm) : '', city: row.city ?? '', display_name: row.display_name ?? '' }); setEditError(null); };
  const saveEdit = async () => {
    if (!editTarget) return; if (editForm.full_name.trim().length < 3) { setEditError('Informe o nome completo.'); return; }
    setEditBusy(true); setEditError(null);
    try {
      const height = editForm.height_cm ? Number(editForm.height_cm.replace(',', '.')) : null;
      if (height != null && (height < 80 || height > 250)) { setEditError('Altura deve estar entre 80 e 250 cm.'); setEditBusy(false); return; }
      const { error } = await supabase.from('profiles').update({ full_name: editForm.full_name.trim(), display_name: editForm.display_name.trim() || editForm.full_name.trim(), phone: editForm.phone.trim() || null, birth_date: editForm.birth_date || null, biological_sex: editForm.biological_sex || null, height_cm: height, city: editForm.city.trim() || null }).eq('id', editTarget.id);
      if (error) throw error; toast('Dados do aluno atualizados.', 'success'); setEditTarget(null); await load();
    } catch (e) { setEditError(formatSupabaseError(e)); } finally { setEditBusy(false); }
  };

  const changeStatus = async () => {
    if (!statusTarget) return; setStatusBusy(true);
    try {
      await setAccountStatus(statusTarget.row.id, statusTarget.status, statusReason.trim() || null);
      toast(statusTarget.status === 'active' ? 'Aluno reativado.' : statusTarget.status === 'suspended' ? 'Aluno suspenso. O acesso foi bloqueado no servidor.' : 'Aluno arquivado (exclusão lógica).', 'success'); setStatusTarget(null); setStatusReason(''); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setStatusBusy(false); }
  };

  const columns: Column<StudentRow>[] = [
    { key: 'name', label: 'Aluno', sortValue: (r) => r.full_name, render: (r) => { const avatarUrl = publicMediaUrl('avatars', r.avatar_path); return <div className="cell-media"><span className="avatar">{avatarUrl ? <img src={avatarUrl} alt="" /> : initials(r.full_name)}</span><div><div className="cell-title">{r.full_name}</div><div className="cell-sub">{r.email ?? 'Sem e-mail'}{r.phone ? ` · ${r.phone}` : ''}</div></div></div>; } },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{ACCOUNT_STATUS_LABELS[r.status] ?? r.status}</Badge> },
    { key: 'training', label: 'Treino atual', sortValue: (r) => trainingByStudent[r.id] ?? '', render: (r) => trainingByStudent[r.id] ? <span className="cell-title" style={{ fontWeight: 600, display: 'inline-block', maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', verticalAlign: 'bottom' }} title={trainingByStudent[r.id]}>{trainingByStudent[r.id]}</span> : <Badge tone="warning">Sem treino ativo</Badge> },
    { key: 'activity', label: 'Última atividade', sortValue: (r) => lastByStudent[r.id]?.at ?? '', render: (r) => { const last = lastByStudent[r.id]; return last ? <div><div className="small">{formatRelativeDays(last.at)}</div><div className="tiny muted">{last.status === 'completed' ? 'Treino concluído' : last.status === 'in_progress' ? 'Em andamento' : 'Pausado'}</div></div> : <span className="small muted">—</span>; } },
    { key: 'onboarding', label: 'Anamnese', render: (r) => r.onboarding_completed ? <Badge tone="success" icon={UserCheck}>Preenchida</Badge> : <Badge tone="warning">Pendente</Badge> },
    { key: 'objective', label: 'Objetivo', render: (r) => <span className="small secondary">{r.anamnesis?.goal || '—'}</span> },
    { key: 'created', label: 'Cadastro', sortValue: (r) => r.created_at, render: (r) => <span className="small secondary">{formatDate(r.created_at)}</span> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        <Link href={`/alunos/${r.id}`} className="btn btn-secondary btn-sm"><Eye size={14} /> Abrir</Link>
        {canManage ? <button className="btn btn-ghost btn-icon btn-sm" title="Editar dados" onClick={() => openEdit(r)}><UserCog size={15} /></button> : null}
        {isOwner && r.status !== 'active' ? <button className="btn btn-ghost btn-icon btn-sm" title="Reativar" onClick={() => { setStatusTarget({ row: r, status: 'active' }); setStatusReason(''); }}><RefreshCw size={15} /></button> : null}
        {isOwner && r.status === 'active' ? <button className="btn btn-ghost btn-icon btn-sm" title="Suspender" onClick={() => { setStatusTarget({ row: r, status: 'suspended' }); setStatusReason(''); }}><UserX size={15} /></button> : null}
        {isOwner && r.status !== 'archived' ? <button className="btn btn-ghost btn-icon btn-sm" title="Arquivar (exclusão lógica)" onClick={() => { setStatusTarget({ row: r, status: 'archived' }); setStatusReason(''); }}><Archive size={15} /></button> : null}
      </div>
    ) },
  ];

  return (
    <div className="stack">
      <PageHeader title="Alunos" subtitle="Cadastre, edite, suspenda, reative ou arquive contas de alunos. A exclusão é lógica para preservar histórico e registros de treino." actions={<div className="row">{canManage ? <Button icon={UserPlus} onClick={openCreate}>Novo aluno</Button> : null}</div>} />
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, e-mail, telefone ou cidade…" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'active', label: 'Ativos', count: rows.filter((r) => r.status === 'active').length }, { id: 'without', label: 'Sem treino', count: withoutTrainingCount }, { id: 'suspended', label: 'Suspensos', count: rows.filter((r) => r.status === 'suspended').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={UserPlus} emptyTitle="Nenhum aluno encontrado" emptyDescription={isOwner ? 'Cadastre o primeiro aluno ou peça para ele criar a conta e resgatar um código.' : 'Você só visualiza alunos vinculados pela proprietária.'} emptyAction={canManage && !rows.length ? <Button icon={Plus} onClick={openCreate}>Cadastrar aluno</Button> : undefined} pageSize={10} />
      </div>

      <Modal open={createOpen} onClose={() => { if (!createBusy) { setCreateOpen(false); setCreatedInfo(null); } }} title={createdInfo ? 'Aluno cadastrado' : 'Novo aluno'} description={createdInfo ? 'Compartilhe as credenciais temporárias por um canal seguro. O aluno poderá alterar a senha.' : 'A conta é criada com papel de aluno. Nenhuma permissão administrativa é concedida.'}
        footer={createdInfo ? <Button onClick={() => { setCreateOpen(false); setCreatedInfo(null); }}>Concluir</Button> : <><Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={createBusy}>Cancelar</Button><Button loading={createBusy} onClick={() => void createStudent()} icon={UserPlus}>Cadastrar aluno</Button></>}>
        {createdInfo ? (
          <div className="stack">
            <Notice tone="success">Conta criada. Guarde ou envie estes dados agora; a senha não será exibida novamente.</Notice>
            <div className="card-subtle"><div className="small muted">E-mail</div><div className="strong">{createdInfo.email}</div><div className="small muted" style={{ marginTop: 10 }}>Senha temporária</div><div className="code-display" style={{ fontSize: 20, letterSpacing: '0.04em', padding: 12 }}>{createdInfo.password}</div><Button variant="secondary" size="sm" icon={RefreshCw} style={{ marginTop: 10 }} onClick={() => void navigator.clipboard.writeText(`E-mail: ${createdInfo.email}\nSenha temporária: ${createdInfo.password}`).then(() => toast('Credenciais copiadas.', 'success'))}>Copiar credenciais</Button></div>
            <p className="small muted">O aluno entra pelo aplicativo LIMOVE. Para liberar o treino, atribua um planejamento e entregue o código de acesso em “Códigos de acesso”.</p>
          </div>
        ) : (
          <div className="stack">
            {createError ? <Notice tone="error">{createError}</Notice> : null}
            <Notice tone="info">A criação de contas acontece no servidor, com validação de permissão e chave de serviço usada apenas no backend.</Notice>
            <div className="form-grid">
              <Field label="Nome completo" required className="span-2"><Input value={newStudent.full_name} onChange={(e) => setNewStudent((p) => ({ ...p, full_name: e.target.value }))} placeholder="Nome do aluno" autoComplete="off" /></Field>
              <Field label="E-mail" required><Input type="email" value={newStudent.email} onChange={(e) => setNewStudent((p) => ({ ...p, email: e.target.value }))} placeholder="aluno@exemplo.com" autoComplete="off" /></Field>
              <Field label="Telefone (opcional)"><Input value={newStudent.phone} onChange={(e) => setNewStudent((p) => ({ ...p, phone: e.target.value }))} placeholder="(00) 00000-0000" /></Field>
              <Field label="Senha temporária" required hint="Mínimo de 8 caracteres; compartilhe com segurança." className="span-2"><div className="row" style={{ flexWrap: 'nowrap' }}><Input value={newStudent.password} onChange={(e) => setNewStudent((p) => ({ ...p, password: e.target.value }))} style={{ fontFamily: 'var(--font-mono)' }} /><Button variant="secondary" icon={RefreshCw} onClick={() => setNewStudent((p) => ({ ...p, password: generatePassword() }))}>Gerar</Button></div></Field>
            </div>
            <p className="small muted">A conta nasce ativa com papel <strong>student</strong>. A proprietária poderá suspender ou arquivar depois.</p>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title="Editar dados do aluno" description="Dados cadastrais e antropométricos básicos." footer={<><Button variant="secondary" onClick={() => setEditTarget(null)} disabled={editBusy}>Cancelar</Button><Button loading={editBusy} onClick={() => void saveEdit()}>Salvar</Button></>}>
        <div className="stack">
          {editError ? <Notice tone="error">{editError}</Notice> : null}
          <div className="form-grid">
            <Field label="Nome completo" required className="span-2"><Input value={editForm.full_name} onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))} /></Field>
            <Field label="Nome de exibição"><Input value={editForm.display_name} onChange={(e) => setEditForm((p) => ({ ...p, display_name: e.target.value }))} /></Field>
            <Field label="Telefone"><Input value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} /></Field>
            <Field label="Data de nascimento"><Input type="date" value={editForm.birth_date} onChange={(e) => setEditForm((p) => ({ ...p, birth_date: e.target.value }))} /></Field>
            <Field label="Sexo biológico (opcional)"><Select value={editForm.biological_sex} onChange={(e) => setEditForm((p) => ({ ...p, biological_sex: e.target.value }))}><option value="">Não informado</option><option value="feminino">Feminino</option><option value="masculino">Masculino</option><option value="outro">Outro / prefiro não informar</option></Select></Field>
            <Field label="Altura (cm)"><Input inputMode="decimal" value={editForm.height_cm} onChange={(e) => setEditForm((p) => ({ ...p, height_cm: e.target.value }))} placeholder="175" /></Field>
            <Field label="Cidade"><Input value={editForm.city} onChange={(e) => setEditForm((p) => ({ ...p, city: e.target.value }))} /></Field>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(statusTarget)} onClose={() => { if (!statusBusy) setStatusTarget(null); }} title={statusTarget?.status === 'active' ? 'Reativar aluno' : statusTarget?.status === 'suspended' ? 'Suspender aluno' : 'Arquivar aluno (exclusão lógica)'}
        footer={<><Button variant="secondary" onClick={() => setStatusTarget(null)} disabled={statusBusy}>Cancelar</Button><Button variant={statusTarget?.status === 'active' ? 'primary' : 'danger'} loading={statusBusy} onClick={() => void changeStatus()}>{statusTarget?.status === 'active' ? 'Reativar conta' : statusTarget?.status === 'suspended' ? 'Suspender acesso' : 'Arquivar conta'}</Button></>}>
        <div className="stack">
          <Notice tone={statusTarget?.status === 'active' ? 'success' : 'warning'}>
            {statusTarget?.status === 'active' ? 'O aluno voltará a acessar o aplicativo e seus dados.' : statusTarget?.status === 'suspended' ? 'O aluno continuará existindo, mas não conseguirá acessar treinos, histórico ou evolução enquanto estiver suspenso. Nada será apagado.' : 'A conta será arquivada e o acesso bloqueado. Os registros permanecem preservados e a conta pode ser reativada depois.'}
          </Notice>
          {statusTarget ? <div className="card-subtle"><strong>{statusTarget.row.full_name}</strong><div className="small muted">{statusTarget.row.email}</div></div> : null}
          {statusTarget?.status !== 'active' ? <Field label="Motivo (opcional, visível ao aluno)"><Input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} placeholder="Ex.: pausa solicitada pelo aluno" /></Field> : null}
        </div>
      </Modal>
    </div>
  );
}
