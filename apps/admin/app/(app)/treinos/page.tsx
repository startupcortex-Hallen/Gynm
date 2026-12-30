'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, CalendarPlus, ClipboardList, Copy, Edit3, Plus, RotateCcw, Search, Send, Trash2 } from 'lucide-react';
import { DIFFICULTY_LABELS, formatRelativeDays } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Select, Skeleton, Tabs, Textarea, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { createEmptyProgram, loadProgram, programStatusLabel, type ProgramRecord, type VersionRecord } from '@/lib/programs';
import { supabase } from '@/lib/supabase';

interface Row extends ProgramRecord { current_version?: VersionRecord | null; }
interface StudentOption { id: string; full_name: string; email: string | null; }
interface AssignPreview { versionNo: number; weeks: number; frequency: number; days: Array<{ label: string; title: string; focus: string; exercises: string[] }>; }

export default function ProgramsPage() {
  const { can, isOwner, profile, canPrescribeTraining } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const canCreate = canPrescribeTraining;
  const canAssign = isOwner || can('can_manage_codes') || can('can_create_programs') || can('can_edit_programs');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search);
  const [tab, setTab] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [creating, setCreating] = useState(false);
  const [cloneTarget, setCloneTarget] = useState<Row | null>(null);
  const [cloneName, setCloneName] = useState('');
  const [cloneBusy, setCloneBusy] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Row | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [assignTarget, setAssignTarget] = useState<Row | null>(null);
  const [assignStudents, setAssignStudents] = useState<string[]>([]);
  const [assignForm, setAssignForm] = useState({ updatePolicy: 'immediate', startDate: new Date().toISOString().slice(0, 10), endDate: '', notes: '' });
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AssignPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('workout_programs').select('*, current_version:workout_program_versions!workout_programs_current_version_fk(*)').order('updated_at', { ascending: false });
    if (error) toast(formatSupabaseError(error), 'error'); else setRows((data ?? []) as unknown as Row[]);
    setLoading(false);
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const createNew = useCallback(async () => {
    if (!canCreate || creating) return;
    setCreating(true);
    try { const id = await createEmptyProgram(); toast('Rascunho criado. Monte o treino no construtor.', 'success'); router.push(`/treinos/${id}`); }
    catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setCreating(false); }
  }, [canCreate, creating, router, toast]);

  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('novo') === '1' && canCreate) {
      window.history.replaceState({}, '', '/treinos');
      void createNew();
    }
  }, [canCreate, createNew]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => (tab === 'all' || r.status === tab) && (!term || `${r.name} ${r.objective ?? ''} ${r.description ?? ''}`.toLowerCase().includes(term)));
  }, [rows, q, tab]);

  const openClone = (row: Row) => { setCloneTarget(row); setCloneName(`${row.name} (cópia)`); };
  const clone = async () => {
    if (!cloneTarget) return; if (cloneName.trim().length < 3) { toast('Informe um nome para a cópia.', 'error'); return; }
    setCloneBusy(true);
    try {
      const { payload } = await loadProgram(cloneTarget.id);
      const copyPayload = { ...payload, name: cloneName.trim(), change_summary: 'Cópia de treino existente' };
      const { data, error } = await supabase.rpc('save_workout_program', { p_program_id: null, p_payload: copyPayload, p_publish: false, p_student_id: null });
      if (error) throw error;
      toast('Treino duplicado como novo rascunho.', 'success'); setCloneTarget(null); await load();
      const newId = (data as { program_id: string } | null)?.program_id; if (newId) router.push(`/treinos/${newId}`);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setCloneBusy(false); }
  };
  const setStatus = async () => {
    if (!archiveTarget) return;
    const next = archiveTarget.status === 'archived' ? 'draft' : 'archived';
    const { error } = await supabase.from('workout_programs').update({ status: next, archived_at: next === 'archived' ? new Date().toISOString() : null }).eq('id', archiveTarget.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast(next === 'archived' ? 'Treino arquivado. Atribuições e histórico foram preservados.' : 'Treino restaurado como rascunho/versão atual.', 'success'); await load(); }
    setArchiveTarget(null);
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    const { error } = await supabase.from('workout_programs').delete().eq('id', deleteTarget.id);
    if (error) toast(formatSupabaseError(error), 'error');
    else { toast('Treino excluído definitivamente.', 'success'); setDeleteTarget(null); await load(); }
    setDeleteBusy(false);
  };

  const openAssign = async (row: Row) => {
    if (!row.current_version || row.current_version.status !== 'published') { toast('Publique uma versão do treino antes de atribuí-lo aos alunos.', 'error'); return; }
    setAssignTarget(row); setAssignStudents([]); setAssignError(null); setPreview(null);
    setAssignForm({ updatePolicy: 'immediate', startDate: new Date().toISOString().slice(0, 10), endDate: '', notes: '' });
    setStudentsLoading(true); setPreviewLoading(true);
    void (async () => {
      try {
        const { payload, version } = await loadProgram(row.id);
        const firstWeek = payload.microcycles.find((w) => w.week_number === 1) ?? payload.microcycles[0];
        const ids = [...new Set((firstWeek?.days ?? []).flatMap((d) => d.blocks.flatMap((b) => b.exercises.map((e) => e.exercise_id))).filter(Boolean))];
        const nameMap = new Map<string, string>();
        if (ids.length) { const { data } = await supabase.from('exercises').select('id, name').in('id', ids); for (const item of (data ?? []) as Array<{ id: string; name: string }>) nameMap.set(item.id, item.name); }
        setPreview({ versionNo: version.version_no, weeks: payload.microcycles.length, frequency: version.frequency_per_week, days: (firstWeek?.days ?? []).map((d) => ({ label: d.label, title: d.title, focus: d.focus ?? '', exercises: d.blocks.flatMap((b) => b.exercises).map((e) => `${nameMap.get(e.exercise_id) ?? 'Exercício'} (${e.sets}×${e.reps_min === e.reps_max ? e.reps_min : `${e.reps_min}-${e.reps_max}`})`) })) });
      } catch { setPreview(null); } finally { setPreviewLoading(false); }
    })();
    void (async () => {
      try {
        const [profilesRes, rolesRes] = await Promise.all([
          supabase.from('profiles').select('id, full_name, email').eq('status', 'active').order('full_name'),
          supabase.from('user_roles').select('user_id, role').eq('role', 'student'),
        ]);
        let list = (profilesRes.data ?? []) as StudentOption[];
        if (isOwner) { const ids = new Set(((rolesRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id)); list = list.filter((p) => ids.has(p.id)); }
        else list = list.filter((p) => p.id !== profile?.id);
        setStudents(list);
      } catch { setStudents([]); } finally { setStudentsLoading(false); }
    })();
  };

  const confirmAssign = async () => {
    if (!assignTarget) return;
    const versionId = assignTarget.current_version?.id ?? assignTarget.current_version_id;
    if (!versionId) { setAssignError('Este treino não possui uma versão publicada.'); return; }
    if (!assignStudents.length) { setAssignError('Selecione ao menos um aluno para receber o treino.'); return; }
    if (assignForm.endDate && assignForm.startDate && assignForm.endDate < assignForm.startDate) { setAssignError('A validade deve ser posterior à data de início.'); return; }
    setAssignBusy(true); setAssignError(null);
    try {
      // UUID gerado no cliente e inserção sem RETURNING: a RLS de SELECT de atribuições
      // não enxerga a linha recém-criada na mesma instrução (mesmo padrão de /codigos).
      const rows = assignStudents.map((studentId) => ({ id: crypto.randomUUID(), program_id: assignTarget.id, program_version_id: versionId, student_id: studentId, created_by: profile?.id ?? null, status: 'active', update_policy: assignForm.updatePolicy, start_date: assignForm.startDate || null, end_date: assignForm.endDate || null, notes: assignForm.notes.trim() || null }));
      const { error } = await supabase.from('training_assignments').insert(rows);
      if (error) throw error;
      toast(`Treino atribuído a ${rows.length} aluno${rows.length === 1 ? '' : 's'}. O planejamento anterior foi substituído, preservando o histórico.`, 'success');
      setAssignTarget(null); await load();
    } catch (e) { setAssignError(formatSupabaseError(e)); } finally { setAssignBusy(false); }
  };

  const columns: Column<Row>[] = [
    { key: 'name', label: 'Treino', sortValue: (r) => r.name, render: (r) => <div><div className="cell-title">{r.name}</div><div className="cell-sub">{r.objective || 'Sem objetivo definido'} · {DIFFICULTY_LABELS[r.level as keyof typeof DIFFICULTY_LABELS] ?? r.level}</div></div> },
    { key: 'version', label: 'Versão atual', render: (r) => r.current_version ? <Badge tone="neutral">v{r.current_version.version_no} · {r.current_version.duration_weeks} sem.</Badge> : <Badge tone="warning">Sem versão publicada</Badge> },
    { key: 'status', label: 'Status', sortValue: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{programStatusLabel(r.status)}</Badge> },
    { key: 'updated', label: 'Atualizado', sortValue: (r) => r.updated_at, render: (r) => <span className="small secondary">{formatRelativeDays(r.updated_at)}</span> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        <Link href={`/treinos/${r.id}`} className="btn btn-secondary btn-sm"><Edit3 size={14} /> {(canPrescribeTraining && r.created_by === profile?.id) ? 'Editar' : 'Visualizar'}</Link>
        {canAssign && r.status === 'published' && r.current_version?.status === 'published' ? <button className="btn btn-ghost btn-icon btn-sm" title="Atribuir a alunos" onClick={() => void openAssign(r)}><Send size={15} /></button> : null}
        {canCreate ? <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => openClone(r)}><Copy size={15} /></button> : null}
        {(isOwner || (canPrescribeTraining && r.created_by === profile?.id)) ? <button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'archived' ? 'Restaurar' : 'Arquivar'} onClick={() => setArchiveTarget(r)}>{r.status === 'archived' ? <RotateCcw size={15} /> : <Archive size={15} />}</button> : null}
        {isOwner ? <button className="btn btn-ghost btn-icon btn-sm" title="Excluir definitivamente" onClick={() => setDeleteTarget(r)}><Trash2 size={15} color="var(--color-error)" /></button> : null}
      </div>
    ) },
  ];

  return (
    <div className="stack">
      <PageHeader title="Treinos personalizados" subtitle="Monte programas completos com semanas, mesociclos, blocos, métodos, cardio e periodização. Tudo é editável — inclusive os treinos iniciais." actions={canCreate ? <Button icon={Plus} loading={creating} onClick={() => void createNew()}>Novo treino</Button> : undefined} />
      {!canPrescribeTraining ? <Notice tone="warning">{isOwner ? 'A prescrição de treinos é exclusiva de profissional de Educação Física com registro CREF verificado (regra profissional brasileira). Como proprietária, você pode visualizar, atribuir treinos já publicados, gerenciar códigos e arquivar — para criar, editar ou publicar, cadastre o profissional em Treinadores (com CREF) e verifique o registro.' : 'Seu registro CREF ainda não foi verificado pela proprietária (ou faltam permissões de criação/edição de treinos). Você pode consultar os treinos vinculados aos seus alunos, mas não prescrever até a verificação.'}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou objetivo…" /></div></div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'Todos', count: rows.length }, { id: 'published', label: 'Publicados', count: rows.filter((r) => r.status === 'published').length }, { id: 'draft', label: 'Rascunhos', count: rows.filter((r) => r.status === 'draft').length }, { id: 'archived', label: 'Arquivados', count: rows.filter((r) => r.status === 'archived').length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={ClipboardList} emptyTitle="Nenhum treino personalizado ainda" emptyDescription="Crie um treino do zero ou duplique um modelo para começar." emptyAction={canCreate ? <Button icon={Plus} loading={creating} onClick={() => void createNew()}>Criar primeiro treino</Button> : undefined} pageSize={10} />
      </div>

      <Modal open={Boolean(cloneTarget)} onClose={() => setCloneTarget(null)} title="Duplicar treino" description="A cópia será criada como rascunho independente, sem alterar o original." footer={<><Button variant="secondary" onClick={() => setCloneTarget(null)} disabled={cloneBusy}>Cancelar</Button><Button loading={cloneBusy} onClick={() => void clone()}>Criar cópia</Button></>}>
        <Field label="Nome da cópia" required><Input value={cloneName} onChange={(e) => setCloneName(e.target.value)} /></Field>
      </Modal>
      <ConfirmDialog open={Boolean(archiveTarget)} onClose={() => setArchiveTarget(null)} onConfirm={setStatus} title={archiveTarget?.status === 'archived' ? 'Restaurar treino' : 'Arquivar treino'} tone="primary" confirmLabel={archiveTarget?.status === 'archived' ? 'Restaurar' : 'Arquivar'}
        message={archiveTarget?.status === 'archived' ? <>O treino <strong>{archiveTarget?.name}</strong> voltará a ficar disponível para edição e atribuições.</> : <>O treino <strong>{archiveTarget?.name}</strong> deixará de aceitar novas atribuições e será ocultado para os alunos. Sessões, versões e histórico já existentes serão preservados.</>} />
      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={confirmDelete} loading={deleteBusy} title="Excluir treino definitivamente" confirmLabel="Excluir definitivamente"
        message={<>O treino <strong>{deleteTarget?.name}</strong>, suas versões e atribuições ainda sem sessões serão excluídos permanentemente. Se houver sessões concluídas vinculadas, a exclusão será bloqueada — nesse caso, arquive o treino. Prefira arquivar para manter o histórico dos alunos.</>} />

      <Modal open={Boolean(assignTarget)} onClose={() => { if (!assignBusy) setAssignTarget(null); }} title="Atribuir treino a alunos" description="O treino publicado ficará disponível em Meu Treino dos alunos selecionados a partir da data de início." size="lg"
        footer={<><Button variant="secondary" onClick={() => setAssignTarget(null)} disabled={assignBusy}>Cancelar</Button><Button loading={assignBusy} icon={Send} onClick={() => void confirmAssign()} disabled={!assignStudents.length}>Atribuir a {assignStudents.length || 0} aluno{assignStudents.length === 1 ? '' : 's'}</Button></>}>
        <div className="stack">
          {assignError ? <Notice tone="error">{assignError}</Notice> : null}
          {previewLoading ? <Skeleton height={104} /> : preview ? (
            <div className="card-subtle stack" style={{ gap: 8 }}>
              <div className="row-between"><strong>Prévia do treino — {assignTarget?.name}</strong><Badge tone="info">v{preview.versionNo} · {preview.weeks} semana(s) · {preview.frequency}x/semana</Badge></div>
              {preview.days.length === 0 ? <span className="small muted">A primeira semana ainda não possui dias de treino.</span> : preview.days.map((d, idx) => (
                <div key={`${d.label}-${idx}`} className="small"><strong>{d.label} · {d.title}</strong>{d.focus ? <span className="muted"> — {d.focus}</span> : null}<div className="muted" style={{ marginTop: 2 }}>{d.exercises.length ? d.exercises.join(' · ') : 'Sem exercícios'}</div></div>
              ))}
              <span className="small muted">Prévia da primeira semana. Todas as semanas, datas e observações serão entregues após a atribuição.</span>
            </div>
          ) : null}
          <div className="form-grid">
            <Field label="Data de início"><Input type="date" value={assignForm.startDate} onChange={(e) => setAssignForm((p) => ({ ...p, startDate: e.target.value }))} /></Field>
            <Field label="Validade (opcional)"><Input type="date" value={assignForm.endDate} onChange={(e) => setAssignForm((p) => ({ ...p, endDate: e.target.value }))} /></Field>
          </div>
          <Field label="Quando o treino for atualizado pela equipe"><Select value={assignForm.updatePolicy} onChange={(e) => setAssignForm((p) => ({ ...p, updatePolicy: e.target.value }))}><option value="immediate">Aplicar imediatamente ao aluno</option><option value="confirm">Pedir confirmação ao aluno</option></Select></Field>
          <Field label="Observações do treinador (visíveis ao aluno)"><Textarea rows={2} value={assignForm.notes} onChange={(e) => setAssignForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Ex.: manter cadência controlada e avisar em caso de dor." /></Field>
          <Field label={`Alunos (${assignStudents.length} selecionado${assignStudents.length === 1 ? '' : 's'})`} hint={isOwner ? 'Todos os alunos ativos aparecem aqui.' : 'Você só pode atribuir a alunos vinculados ao seu perfil.'}>
            {studentsLoading ? <Skeleton height={92} /> : students.length === 0 ? <Notice tone="warning">Nenhum aluno ativo disponível. Cadastre ou vincule alunos antes de atribuir.</Notice> : (
              <>
                <div className="check-list" style={{ maxHeight: 230 }}>
                  {students.map((s) => <label key={s.id} className="check-item"><input type="checkbox" checked={assignStudents.includes(s.id)} onChange={(e) => setAssignStudents((prev) => e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id))} /><span><strong>{s.full_name}</strong><span className="small muted"> · {s.email ?? 'sem e-mail'}</span></span></label>)}
                </div>
                <div className="row" style={{ marginTop: 6 }}>
                  <Button variant="ghost" size="sm" icon={CalendarPlus} onClick={() => setAssignStudents(students.map((s) => s.id))}>Selecionar todos</Button>
                  <Button variant="ghost" size="sm" onClick={() => setAssignStudents([])}>Limpar seleção</Button>
                </div>
              </>
            )}
          </Field>
          <Notice tone="info">Cada aluno selecionado recebe uma atribuição ativa. O planejamento ativo anterior dele é substituído, mas sessões, cargas e histórico são preservados. A entrega aparece automaticamente em “Meu Treino”.</Notice>
        </div>
      </Modal>
    </div>
  );
}
