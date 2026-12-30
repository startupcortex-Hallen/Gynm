'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Ban, CalendarRange, CheckCircle2, Edit3, Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { ASSIGNMENT_STATUS_LABELS, formatDate } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, formatSupabaseError, statusTone } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface AssignmentOpt { id: string; student_id: string | null; program_id: string; program_version_id: string; status: string; start_date: string | null; end_date: string | null; program?: { name: string } | null; student?: { full_name: string } | null; }
interface Cycle { id: string; student_id: string; assignment_id: string | null; name: string; objective: string | null; starts_on: string; ends_on: string | null; status: string; notes: string | null; student?: { full_name: string } | null; }
const CYCLE_STATUS_LABELS: Record<string, string> = { draft: 'Rascunho', active: 'Ativo', completed: 'Concluído', cancelled: 'Cancelado' };
const emptyCycleForm = () => ({ student_id: '', name: '', objective: '', starts_on: new Date().toISOString().slice(0, 10), ends_on: '', notes: '', status: 'active' });

export default function PeriodizationPage() {
  const { isOwner, user, canPrescribeTraining } = useAuth(); const { toast } = useToast(); const canEdit = canPrescribeTraining;
  const [assignments, setAssignments] = useState<AssignmentOpt[]>([]); const [cycles, setCycles] = useState<Cycle[]>([]); const [students, setStudents] = useState<Array<{ id: string; full_name: string }>>([]); const [selectedId, setSelectedId] = useState(''); const [mesos, setMesos] = useState<Array<Record<string, unknown>>>([]); const [micros, setMicros] = useState<Array<Record<string, unknown>>>([]); const [loading, setLoading] = useState(true); const [detailLoading, setDetailLoading] = useState(false);
  const [cycleOpen, setCycleOpen] = useState(false); const [cycleEditing, setCycleEditing] = useState<Cycle | null>(null); const [cycleForm, setCycleForm] = useState(emptyCycleForm()); const [cycleBusy, setCycleBusy] = useState(false); const [cycleError, setCycleError] = useState<string | null>(null);
  const [cycleDelete, setCycleDelete] = useState<Cycle | null>(null); const [cycleDeleteBusy, setCycleDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, cRes, pRes] = await Promise.all([
        supabase.from('training_assignments').select('id, student_id, program_id, program_version_id, status, start_date, end_date, program:workout_programs!training_assignments_program_id_fkey(name), student:profiles!training_assignments_student_id_fkey(full_name)').in('status', ['active', 'paused', 'pending']).order('assigned_at', { ascending: false }),
        supabase.from('training_cycles').select('*, student:profiles!training_cycles_student_id_fkey(full_name)').order('starts_on', { ascending: false }),
        supabase.from('profiles').select('id, full_name').order('full_name'),
      ]);
      const err = [aRes, cRes, pRes].find((r) => r.error)?.error; if (err) throw err;
      const list = (aRes.data ?? []) as unknown as AssignmentOpt[]; setAssignments(list); setCycles((cRes.data ?? []) as unknown as Cycle[]); setStudents(((pRes.data ?? []) as Array<{ id: string; full_name: string }>).filter((p) => p.id !== user?.id));
      setSelectedId((prev) => prev && list.some((a) => a.id === prev) ? prev : (list[0]?.id ?? ''));
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLoading(false); }
  }, [toast, user]);
  useEffect(() => { void load(); }, [load]);

  const selected = useMemo(() => assignments.find((a) => a.id === selectedId) ?? null, [assignments, selectedId]);
  useEffect(() => {
    if (!selected) { setMesos([]); setMicros([]); return; }
    (async () => {
      setDetailLoading(true);
      const [m, w] = await Promise.all([
        supabase.from('training_mesocycles').select('*').eq('version_id', selected.program_version_id).order('position'),
        supabase.from('training_microcycles').select('*').eq('version_id', selected.program_version_id).order('week_number'),
      ]);
      if (m.error || w.error) toast(formatSupabaseError(m.error ?? w.error), 'error'); else { setMesos(m.data ?? []); setMicros(w.data ?? []); }
      setDetailLoading(false);
    })();
  }, [selected, toast]);

  const openCreateCycle = () => { setCycleEditing(null); setCycleForm({ ...emptyCycleForm(), student_id: selected?.student_id ?? '' }); setCycleError(null); setCycleOpen(true); };
  const openEditCycle = (c: Cycle) => { setCycleEditing(c); setCycleForm({ student_id: c.student_id, name: c.name, objective: c.objective ?? '', starts_on: c.starts_on, ends_on: c.ends_on ?? '', notes: c.notes ?? '', status: c.status }); setCycleError(null); setCycleOpen(true); };
  const saveCycle = async () => {
    if (!cycleForm.student_id || cycleForm.name.trim().length < 3) { setCycleError('Selecione o aluno e informe o nome do macrociclo.'); return; }
    if (cycleForm.ends_on && cycleForm.ends_on < cycleForm.starts_on) { setCycleError('A data final deve ser posterior ao início.'); return; }
    setCycleBusy(true); setCycleError(null);
    try {
      if (cycleEditing) {
        const { error } = await supabase.from('training_cycles').update({ student_id: cycleForm.student_id, name: cycleForm.name.trim(), objective: cycleForm.objective.trim() || null, starts_on: cycleForm.starts_on, ends_on: cycleForm.ends_on || null, notes: cycleForm.notes.trim() || null, status: cycleForm.status }).eq('id', cycleEditing.id);
        if (error) throw error; toast('Macrociclo atualizado.', 'success');
      } else {
        const { error } = await supabase.from('training_cycles').insert({ student_id: cycleForm.student_id, assignment_id: selected?.student_id === cycleForm.student_id ? selected.id : null, name: cycleForm.name.trim(), objective: cycleForm.objective.trim() || null, starts_on: cycleForm.starts_on, ends_on: cycleForm.ends_on || null, notes: cycleForm.notes.trim() || null, status: cycleForm.status, created_by: user?.id ?? null });
        if (error) throw error; toast('Macrociclo registrado para o aluno.', 'success');
      }
      setCycleOpen(false); await load();
    } catch (e) { setCycleError(formatSupabaseError(e)); } finally { setCycleBusy(false); }
  };
  const setCycleStatus = async (cycle: Cycle, status: string) => {
    const { error } = await supabase.from('training_cycles').update({ status }).eq('id', cycle.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast(status === 'completed' ? 'Macrociclo concluído.' : status === 'cancelled' ? 'Macrociclo cancelado.' : 'Macrociclo reativado.', 'success'); await load(); }
  };
  const confirmDeleteCycle = async () => {
    if (!cycleDelete) return; setCycleDeleteBusy(true);
    const { error } = await supabase.from('training_cycles').delete().eq('id', cycleDelete.id);
    if (error) toast(formatSupabaseError(error), 'error'); else { toast('Macrociclo excluído.', 'success'); setCycleDelete(null); await load(); }
    setCycleDeleteBusy(false);
  };

  return (
    <div className="stack">
      <PageHeader title="Periodização" subtitle="Organize macrociclos, mesociclos e microciclos. As semanas de cada versão publicada trazem multiplicadores de volume e intensidade, deload e notas." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{canEdit ? <Button icon={Plus} onClick={openCreateCycle}>Novo macrociclo</Button> : null}</>} />
      {!canEdit ? <Notice tone="warning">{isOwner ? 'A periodização e os macrociclos são parte da prescrição de treino: criar ou editar exige profissional de Educação Física com registro CREF verificado. A proprietária pode consultar o planejamento.' : 'A criação e edição de macrociclos são liberadas após a verificação do seu registro CREF e permissão de treinos.'}</Notice> : null}

      <div className="card stack">
        <div className="row-between"><div><h2 className="card-title">Treinos ativos e pendentes</h2><p className="small muted">Selecione um planejamento para visualizar as fases e semanas.</p></div><Select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} style={{ width: 'auto', minWidth: 280 }} aria-label="Selecionar atribuição"><option value="">Selecione…</option>{assignments.map((a) => <option key={a.id} value={a.id}>{a.student?.full_name ?? 'Sem aluno'} · {a.program?.name} ({ASSIGNMENT_STATUS_LABELS[a.status as keyof typeof ASSIGNMENT_STATUS_LABELS]})</option>)}</Select></div>
        {!selected ? <EmptyState icon={CalendarRange} title="Nenhum planejamento ativo" description="Atribua um treino a um aluno para visualizar e acompanhar a periodização." /> : (
          <>
            <div className="grid grid-4">
              <div className="card-subtle"><div className="tiny muted strong">MACROCICLO</div><div className="strong" style={{ marginTop: 4 }}>{selected.program?.name}</div><div className="small secondary">{selected.start_date ? formatDate(selected.start_date) : 'Início livre'}{selected.end_date ? ` → ${formatDate(selected.end_date)}` : ' → sem término'}</div></div>
              <div className="card-subtle"><div className="tiny muted strong">ALUNO</div><div className="strong" style={{ marginTop: 4 }}>{selected.student?.full_name ?? 'Aguardando resgate'}</div><Badge tone={statusTone(selected.status)}>{ASSIGNMENT_STATUS_LABELS[selected.status as keyof typeof ASSIGNMENT_STATUS_LABELS]}</Badge></div>
              <div className="card-subtle"><div className="tiny muted strong">MESOCICLOS</div><div className="stat-value" style={{ fontSize: 26, marginTop: 4 }}>{mesos.length}</div><div className="small secondary">fases planejadas</div></div>
              <div className="card-subtle"><div className="tiny muted strong">MICROCICLOS</div><div className="stat-value" style={{ fontSize: 26, marginTop: 4 }}>{micros.length}</div><div className="small secondary">{micros.filter((m) => m.is_deload).length} semana(s) de deload</div></div>
            </div>
            {detailLoading ? <div className="skeleton" style={{ height: 140 }} /> : (
              <div className="stack">
                <div className="grid grid-2">{mesos.map((m) => <div key={String(m.id)} className="card-subtle"><div className="row-between"><Badge tone="primary">Mesociclo {String(m.position)}</Badge><span className="small muted">Semanas {String(m.start_week)}–{String(m.end_week)}</span></div><div className="strong" style={{ marginTop: 6 }}>{String(m.name)}</div><div className="small secondary">{String(m.focus ?? 'Sem foco definido')}</div></div>)}</div>
                <div className="table-scroll"><table className="table"><thead><tr><th>Semana</th><th>Rótulo</th><th>Volume</th><th>Intensidade</th><th>Deload</th><th>Notas</th><th>Ação</th></tr></thead><tbody>{micros.map((w) => <tr key={String(w.id)}><td className="strong">Semana {String(w.week_number)}</td><td>{String(w.label ?? '—')}</td><td>× {String(w.volume_multiplier)}</td><td>× {String(w.intensity_multiplier)}</td><td>{w.is_deload ? <Badge tone="warning">Deload</Badge> : <span className="small muted">—</span>}</td><td className="small secondary">{String(w.notes ?? '—')}</td><td>{canEdit && selected.program_id ? <Link href={`/treinos/${selected.program_id}`} className="btn btn-secondary btn-sm"><Edit3 size={14} /> Editar no construtor</Link> : <span className="small muted">—</span>}</td></tr>)}</tbody></table></div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="table-card">
        <div className="table-toolbar"><div><div className="strong" style={{ fontSize: 15 }}>Macrociclos dos alunos</div><div className="small muted">Registro do objetivo e período maior de treinamento por aluno. Edite, conclua, reabra ou exclua cada ciclo.</div></div>{canEdit ? <Button size="sm" icon={Plus} onClick={openCreateCycle}>Novo macrociclo</Button> : null}</div>
        {loading ? <div className="loading-block"><RefreshCw className="spin" size={20} /></div> : cycles.length === 0 ? <EmptyState icon={CalendarRange} title="Nenhum macrociclo registrado" description="Crie um macrociclo para acompanhar o objetivo de longo prazo de um aluno." action={canEdit ? <Button icon={Plus} size="sm" onClick={openCreateCycle}>Novo macrociclo</Button> : undefined} /> : (
          <div className="table-scroll"><table className="table"><thead><tr><th>Aluno</th><th>Macrociclo</th><th>Objetivo</th><th>Período</th><th>Status</th>{canEdit ? <th>Ações</th> : null}</tr></thead><tbody>
            {cycles.map((c) => (
              <tr key={c.id}>
                <td className="strong">{c.student?.full_name ?? 'Aluno'}</td>
                <td><div className="cell-title">{c.name}</div>{c.notes ? <div className="cell-sub">{c.notes}</div> : null}</td>
                <td className="secondary">{c.objective || '—'}</td>
                <td className="small secondary">{formatDate(c.starts_on)} → {c.ends_on ? formatDate(c.ends_on) : 'em aberto'}</td>
                <td><Badge tone={statusTone(c.status)}>{CYCLE_STATUS_LABELS[c.status] ?? c.status}</Badge></td>
                {canEdit ? (
                  <td><div className="table-actions">
                    <button className="btn btn-ghost btn-icon btn-sm" title="Editar" onClick={() => openEditCycle(c)}><Edit3 size={15} /></button>
                    {c.status === 'active' ? <button className="btn btn-ghost btn-icon btn-sm" title="Concluir macrociclo" onClick={() => void setCycleStatus(c, 'completed')}><CheckCircle2 size={15} /></button> : <button className="btn btn-ghost btn-icon btn-sm" title="Reabrir macrociclo" onClick={() => void setCycleStatus(c, 'active')}><RotateCcw size={15} /></button>}
                    {c.status !== 'cancelled' ? <button className="btn btn-ghost btn-icon btn-sm" title="Cancelar macrociclo" onClick={() => void setCycleStatus(c, 'cancelled')}><Ban size={15} /></button> : null}
                    <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setCycleDelete(c)}><Trash2 size={15} color="var(--color-error)" /></button>
                  </div></td>
                ) : null}
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>

      <Modal open={cycleOpen} onClose={() => { if (!cycleBusy) setCycleOpen(false); }} title={cycleEditing ? 'Editar macrociclo' : 'Novo macrociclo'} description="Define o período maior e o objetivo do aluno. Mesociclos e microciclos ficam dentro das versões dos treinos." footer={<><Button variant="secondary" onClick={() => setCycleOpen(false)} disabled={cycleBusy}>Cancelar</Button><Button loading={cycleBusy} onClick={() => void saveCycle()}>{cycleEditing ? 'Salvar alterações' : 'Criar macrociclo'}</Button></>}>
        <div className="stack">
          {cycleError ? <Notice tone="error">{cycleError}</Notice> : null}
          <div className="form-grid">
            <Field label="Aluno" required><Select value={cycleForm.student_id} onChange={(e) => setCycleForm((p) => ({ ...p, student_id: e.target.value }))}><option value="">Selecione…</option>{students.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
            <Field label="Status"><Select value={cycleForm.status} onChange={(e) => setCycleForm((p) => ({ ...p, status: e.target.value }))}>{Object.entries(CYCLE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Nome do macrociclo" required className="span-2"><Input value={cycleForm.name} onChange={(e) => setCycleForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Ciclo de 12 semanas — Hipertrofia" /></Field>
            <Field label="Objetivo" className="span-2"><Input value={cycleForm.objective} onChange={(e) => setCycleForm((p) => ({ ...p, objective: e.target.value }))} placeholder="Ex.: Hipertrofia, força, recomposição…" /></Field>
            <Field label="Início"><Input type="date" value={cycleForm.starts_on} onChange={(e) => setCycleForm((p) => ({ ...p, starts_on: e.target.value }))} /></Field>
            <Field label="Término (opcional)"><Input type="date" value={cycleForm.ends_on} onChange={(e) => setCycleForm((p) => ({ ...p, ends_on: e.target.value }))} /></Field>
            <Field label="Notas" className="span-2"><Input value={cycleForm.notes} onChange={(e) => setCycleForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Orientações e observações do ciclo" /></Field>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={Boolean(cycleDelete)} onClose={() => setCycleDelete(null)} onConfirm={confirmDeleteCycle} loading={cycleDeleteBusy} title="Excluir macrociclo" confirmLabel="Excluir definitivamente" message={<>O macrociclo <strong>{cycleDelete?.name}</strong> de <strong>{cycleDelete?.student?.full_name ?? 'aluno'}</strong> será excluído permanentemente. Sessões e treinos não são afetados.</>} />
    </div>
  );
}
