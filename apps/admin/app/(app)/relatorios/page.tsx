'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, RefreshCw, TrendingUp } from 'lucide-react';
import { formatDuration, formatKg, formatNumber, initials } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, EmptyState, PageHeader, Select, formatSupabaseError } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface Session { id: string; student_id: string; started_at: string; status: string; active_seconds: number; assignment_id: string; }
interface Person { id: string; full_name: string; email: string | null; }
interface Row { student: Person; sessions: number; minutes: number; volume: number; last: string | null; cardio: number; }

export default function ReportsPage() {
  const { isOwner, can } = useAuth(); const { toast } = useToast(); const canView = isOwner || can('can_view_reports') || can('can_view_progress');
  const [people, setPeople] = useState<Person[]>([]); const [sessions, setSessions] = useState<Session[]>([]); const [volumeByStudent, setVolumeByStudent] = useState<Record<string, number>>({}); const [cardioByStudent, setCardioByStudent] = useState<Record<string, number>>({}); const [loading, setLoading] = useState(true); const [days, setDays] = useState('90');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const since = new Date(); since.setDate(since.getDate() - (Number(days) || 90));
      const sinceIso = since.toISOString();
      const [pRes, sRes, cRes] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email').order('full_name'),
        supabase.from('workout_sessions').select('id, student_id, started_at, status, active_seconds, assignment_id').gte('started_at', sinceIso).order('started_at', { ascending: false }),
        supabase.from('cardio_sessions').select('student_id, duration_sec').gte('performed_at', sinceIso),
      ]);
      const err = [pRes, sRes, cRes].find((r) => r.error)?.error; if (err) throw err;
      const sessionRows = (sRes.data ?? []) as Session[]; const completedIds = sessionRows.filter((s) => s.status === 'completed').map((s) => s.id);
      const vol: Record<string, number> = {};
      if (completedIds.length) {
        const { data: seRows, error: seErr } = await supabase.from('workout_session_exercises').select('id, session_id').in('session_id', completedIds);
        if (seErr) throw seErr;
        const seToSession = new Map((seRows ?? []).map((r) => [r.id as string, r.session_id as string]));
        const seIds = (seRows ?? []).map((r) => r.id as string);
        if (seIds.length) {
          const { data: setRows, error: setErr } = await supabase.from('workout_sets').select('session_exercise_id, load_kg, reps, completed, is_warmup').in('session_exercise_id', seIds);
          if (setErr) throw setErr;
          for (const set of setRows ?? []) {
            if (!set.completed || set.is_warmup) continue;
            const sid = seToSession.get(set.session_exercise_id as string); const student = sessionRows.find((s) => s.id === sid)?.student_id;
            if (student) vol[student] = (vol[student] ?? 0) + Number(set.load_kg ?? 0) * Number(set.reps ?? 0);
          }
        }
      }
      const cardio: Record<string, number> = {};
      for (const c of cRes.data ?? []) cardio[c.student_id as string] = (cardio[c.student_id as string] ?? 0) + Number(c.duration_sec ?? 0) / 60;
      setPeople((pRes.data ?? []) as Person[]); setSessions(sessionRows); setVolumeByStudent(vol); setCardioByStudent(cardio);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setLoading(false); }
  }, [days, toast]);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<Row[]>(() => people.filter((p) => sessions.some((s) => s.student_id === p.id) || Object.keys(volumeByStudent).includes(p.id)).map((student) => {
    const mine = sessions.filter((s) => s.student_id === student.id); const completed = mine.filter((s) => s.status === 'completed');
    return { student, sessions: completed.length, minutes: Math.round(completed.reduce((sum, s) => sum + (s.active_seconds ?? 0), 0) / 60), volume: volumeByStudent[student.id] ?? 0, last: completed[0]?.started_at ?? null, cardio: Math.round(cardioByStudent[student.id] ?? 0) };
  }).sort((a, b) => b.volume - a.volume), [people, sessions, volumeByStudent, cardioByStudent]);

  const totals = useMemo(() => ({ sessions: rows.reduce((s, r) => s + r.sessions, 0), volume: rows.reduce((s, r) => s + r.volume, 0), cardio: rows.reduce((s, r) => s + r.cardio, 0), students: rows.length }), [rows]);
  const exportCsv = () => {
    const header = ['Aluno', 'E-mail', 'Treinos concluídos', 'Minutos de musculação', 'Volume (kg)', 'Cardio (min)', 'Último treino'];
    const lines = [header, ...rows.map((r) => [r.student.full_name, r.student.email ?? '', r.sessions, r.minutes, r.volume, r.cardio, r.last ?? ''])].map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob(['\ufeff' + lines], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `vetor-relatorio-${days}dias.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const maxVolume = Math.max(1, ...rows.map((r) => r.volume));

  if (!canView) return <div className="stack"><PageHeader title="Relatórios" /><div className="card"><EmptyState icon={BarChart3} title="Acesso não autorizado" description="Você não tem permissão para visualizar relatórios." /></div></div>;

  return (
    <div className="stack">
      <PageHeader title="Relatórios" subtitle="Indicadores reais de execução, volume e cardio dos alunos visíveis para o seu perfil. Período e dados são calculados a partir do histórico registrado." actions={<><Select value={days} onChange={(e) => setDays(e.target.value)} style={{ width: 'auto' }} aria-label="Período"><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="180">Últimos 180 dias</option><option value="365">Último ano</option></Select><Button variant="secondary" icon={RefreshCw} loading={loading} onClick={() => void load()}>Atualizar</Button><Button icon={Download} onClick={exportCsv} disabled={!rows.length}>Exportar CSV</Button></>} />
      <div className="grid grid-4">
        <div className="stat-card"><div className="stat-top"><span>Alunos com atividade</span><span className="stat-icon"><BarChart3 size={17} /></span></div><div className="stat-value">{totals.students}</div><div className="stat-hint">No período selecionado</div></div>
        <div className="stat-card"><div className="stat-top"><span>Treinos concluídos</span><span className="stat-icon"><TrendingUp size={17} /></span></div><div className="stat-value">{totals.sessions}</div><div className="stat-hint">Sessões de musculação finalizadas</div></div>
        <div className="stat-card"><div className="stat-top"><span>Volume de trabalho</span><span className="stat-icon"><TrendingUp size={17} /></span></div><div className="stat-value">{formatKg(Math.round(totals.volume))}</div><div className="stat-hint">Carga × repetições das séries concluídas</div></div>
        <div className="stat-card"><div className="stat-top"><span>Cardio acumulado</span><span className="stat-icon"><TrendingUp size={17} /></span></div><div className="stat-value">{formatNumber(totals.cardio, 0)} min</div><div className="stat-hint">Sessões aeróbicas registradas</div></div>
      </div>
      <div className="card stack">
        <div className="card-header"><div><h2 className="card-title">Volume por aluno</h2><p className="small muted">Séries de trabalho concluídas, sem aquecimento.</p></div><Badge tone="primary">Dados reais</Badge></div>
        {loading ? <div className="loading-block"><RefreshCw className="spin" size={22} /></div> : rows.length === 0 ? <EmptyState icon={BarChart3} title="Sem dados no período" description="Quando os alunos concluírem sessões, os indicadores aparecerão aqui." /> : (
          <div className="stack" style={{ gap: 12 }}>
            {rows.map((r) => (
              <div key={r.student.id} className="stack" style={{ gap: 5 }}>
                <div className="row-between"><div className="cell-media"><span className="avatar" style={{ width: 30, height: 30, fontSize: 11 }}>{initials(r.student.full_name)}</span><div><span className="strong">{r.student.full_name}</span><span className="small muted"> · {r.sessions} treino{r.sessions === 1 ? '' : 's'} · {r.minutes} min · cardio {r.cardio} min</span></div></div><span className="small strong">{formatKg(Math.round(r.volume))}</span></div>
                <div className="progress-bar"><div className="progress-fill" style={{ width: `${Math.max(2, (r.volume / maxVolume) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="table-card">
        <div className="table-toolbar"><div className="strong">Detalhamento por aluno</div><span className="small muted">Período: últimos {days} dias</span></div>
        {rows.length === 0 ? <EmptyState icon={BarChart3} title="Nenhum registro" /> : <div className="table-scroll"><table className="table"><thead><tr><th>Aluno</th><th>Treinos</th><th>Tempo em treino</th><th>Volume</th><th>Cardio</th><th>Último treino</th></tr></thead><tbody>{rows.map((r) => <tr key={r.student.id}><td><div className="cell-title">{r.student.full_name}</div><div className="cell-sub">{r.student.email}</div></td><td className="strong">{r.sessions}</td><td>{formatDuration(r.minutes * 60)}</td><td>{formatKg(Math.round(r.volume))}</td><td>{r.cardio} min</td><td className="small secondary">{r.last ? new Date(r.last).toLocaleDateString('pt-BR') : '—'}</td></tr>)}</tbody></table></div>}
      </div>
    </div>
  );
}
