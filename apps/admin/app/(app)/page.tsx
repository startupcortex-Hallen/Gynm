'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Activity, ArrowRight, BarChart3, CalendarCheck2, CheckCircle2, ClipboardList, Dumbbell, KeyRound, Plus, RefreshCw, TrendingUp, Users } from 'lucide-react';
import { formatDate, formatDuration, formatRelativeDays, initials } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, EmptyState, PageHeader, Skeleton, statusTone } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface SessionRow { id: string; started_at: string; status: string; day_title: string | null; student_id: string; active_seconds: number; }
interface AssignmentRow { id: string; status: string; student_id: string | null; program_id: string; program_version_id: string; update_policy: string; pending_version_id: string | null; start_date: string | null; end_date: string | null; program?: { name: string } | null; }
interface ScheduledDayRow { id: string; scheduled_date: string; title: string | null; label: string | null; microcycle?: { version_id: string } | null; }
interface UpcomingItem { dayId: string; dateISO: string; title: string; studentId: string; studentName: string; programName: string; }

function isoDate(date: Date): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }

function startOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = (d.getDay() + 6) % 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d;
}

function ActivityChart({ data }: { data: Array<{ label: string; value: number }> }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const width = 560; const height = 190; const padX = 28; const padY = 20;
  const innerW = width - padX * 2; const innerH = height - padY * 2 - 14;
  const points = data.map((d, i) => ({ x: padX + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW), y: padY + innerH - (d.value / max) * innerH, ...d }));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const area = `${line} L ${points[points.length - 1]?.x ?? padX} ${padY + innerH} L ${points[0]?.x ?? padX} ${padY + innerH} Z`;
  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label="Treinos concluídos nas últimas 8 semanas">
        {[0, 0.5, 1].map((r) => <line key={r} x1={padX} x2={width - padX} y1={padY + innerH * r} y2={padY + innerH * r} className="chart-grid" />)}
        <path d={area} fill="var(--color-primary)" opacity="0.12" />
        <path d={line} className="chart-line" stroke="var(--color-primary)" />
        {points.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r="5" className="chart-dot" fill="var(--color-primary)" />
            <text x={p.x} y={height - 4} textAnchor="middle" className="chart-axis-label">{p.label}</text>
            {p.value > 0 ? <text x={p.x} y={p.y - 10} textAnchor="middle" className="chart-axis-label" style={{ fontWeight: 800, fill: 'var(--color-text-primary)' }}>{p.value}</text> : null}
          </g>
        ))}
      </svg>
    </div>
  );
}

export default function DashboardPage() {
  const { profile, isOwner, can, user } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ students: 0, coaches: 0, exercises: 0, equipment: 0, activeAssignments: 0, sessionsWeek: 0, completedTotal: 0, pendingCodes: 0, posts: 0 });
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [programs, setPrograms] = useState<Record<string, string>>({});
  const [studentList, setStudentList] = useState<Array<{ id: string; full_name: string; status: string }>>([]);
  const [upcoming, setUpcoming] = useState<UpcomingItem[]>([]);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const weekStartDate = startOfWeek(new Date());
      weekStartDate.setDate(weekStartDate.getDate() - 49);
      const today = isoDate(new Date());
      const [profilesRes, rolesRes, exercisesRes, equipmentRes, assignmentsRes, sessionsRes, postsRes, programsRes, daysRes] = await Promise.all([
        supabase.from('profiles').select('id, full_name, status, created_at').order('created_at', { ascending: false }),
        supabase.from('user_roles').select('user_id, role'),
        supabase.from('exercises').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('equipment').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('training_assignments').select('id, status, student_id, program_id, program_version_id, update_policy, pending_version_id, start_date, end_date, program:workout_programs!training_assignments_program_id_fkey(name)').order('assigned_at', { ascending: false }),
        supabase.from('workout_sessions').select('id, started_at, status, day_title, student_id, active_seconds').gte('started_at', weekStartDate.toISOString()).order('started_at', { ascending: false }),
        supabase.from('posts').select('id', { count: 'exact', head: true }),
        supabase.from('workout_programs').select('id, name'),
        supabase.from('workout_program_days').select('id, scheduled_date, title, label, microcycle:training_microcycles!workout_program_days_microcycle_id_fkey(version_id)').not('scheduled_date', 'is', null).gte('scheduled_date', today).order('scheduled_date', { ascending: true }).limit(80),
      ]);
      const firstError = [profilesRes, exercisesRes, equipmentRes, assignmentsRes, sessionsRes].find((r) => r.error)?.error;
      if (firstError) throw firstError;
      const profiles = (profilesRes.data ?? []) as Array<{ id: string; full_name: string; status: string }>;
      const myRoles = (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>;
      const roleMap = new Map(myRoles.map((r) => [r.user_id, r.role]));
      const ownerView = isOwner;
      const visibleStudents = profiles.filter((p) => ownerView ? roleMap.get(p.id) === 'student' : p.id !== user?.id);
      const coachIds = new Set(myRoles.filter((r) => r.role === 'coach').map((r) => r.user_id));
      const allAssignments = (assignmentsRes.data ?? []) as unknown as AssignmentRow[];
      const allSessions = (sessionsRes.data ?? []) as SessionRow[];
      const currentWeekStart = startOfWeek(new Date()).getTime();
      const peopleMap = Object.fromEntries(profiles.map((p) => [p.id, p.full_name]));
      const programMap = Object.fromEntries(((programsRes.data ?? []) as Array<{ id: string; name: string }>).map((p) => [p.id, p.name]));

      // Próximos treinos: dias com data futura pertencentes a planejamentos ativos/pausados visíveis.
      const activeByVersion = new Map<string, AssignmentRow>();
      for (const a of allAssignments) if ((a.status === 'active' || a.status === 'paused') && a.student_id && !activeByVersion.has(a.program_version_id)) activeByVersion.set(a.program_version_id, a);
      const upcomingItems: UpcomingItem[] = [];
      for (const day of ((daysRes.data ?? []) as unknown as ScheduledDayRow[])) {
        const versionId = day.microcycle?.version_id; if (!versionId) continue;
        const assignment = activeByVersion.get(versionId); if (!assignment?.student_id) continue;
        upcomingItems.push({ dayId: day.id, dateISO: day.scheduled_date, title: day.title ?? `Treino ${day.label ?? ''}`.trim(), studentId: assignment.student_id, studentName: peopleMap[assignment.student_id] ?? 'Aluno', programName: assignment.program?.name ?? programMap[assignment.program_id] ?? 'Treino' });
      }
      upcomingItems.sort((a, b) => a.dateISO.localeCompare(b.dateISO));

      setStats({
        students: visibleStudents.length,
        coaches: coachIds.size,
        exercises: exercisesRes.count ?? 0,
        equipment: equipmentRes.count ?? 0,
        activeAssignments: allAssignments.filter((a) => a.status === 'active').length,
        sessionsWeek: allSessions.filter((s) => s.status === 'completed' && new Date(s.started_at).getTime() >= currentWeekStart).length,
        completedTotal: allSessions.filter((s) => s.status === 'completed').length,
        pendingCodes: allAssignments.filter((a) => a.status === 'pending').length,
        posts: postsRes.count ?? 0,
      });
      setSessions(allSessions);
      setAssignments(allAssignments);
      setPeople(peopleMap);
      setPrograms(programMap);
      setStudentList(visibleStudents.map((p) => ({ id: p.id, full_name: p.full_name, status: p.status })));
      setUpcoming(upcomingItems);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Não foi possível carregar os indicadores.', 'error');
    } finally { setLoading(false); setRefreshing(false); }
  }, [isOwner, user, toast]);

  useEffect(() => { void load(); }, [load]);

  const chart = useMemo(() => {
    const base = startOfWeek(new Date());
    return Array.from({ length: 8 }, (_, i) => {
      const start = new Date(base); start.setDate(base.getDate() - (7 - i) * 7);
      const end = new Date(start); end.setDate(start.getDate() + 7);
      const value = sessions.filter((s) => s.status === 'completed' && new Date(s.started_at) >= start && new Date(s.started_at) < end).length;
      return { label: start.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), value };
    });
  }, [sessions]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  const firstName = (profile?.full_name ?? '').split(' ')[0] || 'bem-vinda';
  const recent = sessions.slice(0, 6);
  const pendingUpdates = assignments.filter((a) => a.pending_version_id).length;
  const pendingAssignments = assignments.filter((a) => a.status === 'pending');
  const activeStudents = studentList.filter((s) => s.status === 'active');
  const studentsWithTraining = new Set(assignments.filter((a) => a.status === 'active' && a.student_id).map((a) => a.student_id));
  const studentsWithoutTraining = activeStudents.filter((s) => !studentsWithTraining.has(s.id));
  const sessionsInProgress = sessions.filter((s) => s.status === 'in_progress' || s.status === 'paused').length;
  const nextScheduled = upcoming[0] ?? null;

  return (
    <div className="stack">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        subtitle={isOwner ? 'Uma visão real do seu aplicativo particular de treinos. Os indicadores abaixo refletem apenas dados registrados no sistema.' : 'Acompanhe os alunos e recursos autorizados pela proprietária.'}
        actions={<Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => void load(true)}>Atualizar</Button>}
      />

      <section className="feature-panel">
        <div className="row-between" style={{ position: 'relative', zIndex: 1, alignItems: 'flex-end' }}>
          <div style={{ maxWidth: 620 }}>
            <span className="badge" style={{ background: 'color-mix(in srgb, var(--color-on-gradient) 14%, transparent)', color: 'inherit', borderColor: 'color-mix(in srgb, var(--color-on-gradient) 22%, transparent)' }}>
              <Activity size={12} /> Semana atual
            </span>
            <h2 style={{ fontSize: 'clamp(24px, 3vw, 34px)', marginTop: 12 }}>{stats.sessionsWeek} {stats.sessionsWeek === 1 ? 'treino concluído' : 'treinos concluídos'} nesta semana</h2>
            <p style={{ marginTop: 8 }}>{stats.activeAssignments} planejamento{stats.activeAssignments === 1 ? '' : 's'} ativo{stats.activeAssignments === 1 ? '' : 's'} · {stats.students} aluno{stats.students === 1 ? '' : 's'} · {upcoming.length} próximo{upcoming.length === 1 ? '' : 's'} treino{upcoming.length === 1 ? '' : 's'} programado{upcoming.length === 1 ? '' : 's'} · {stats.pendingCodes} aguardando resgate</p>
          </div>
          <div className="row">
            {can('can_manage_codes') || isOwner ? <Link href="/codigos" className="btn btn-secondary" style={{ background: 'color-mix(in srgb, var(--color-on-gradient) 14%, transparent)', color: 'inherit', borderColor: 'color-mix(in srgb, var(--color-on-gradient) 24%, transparent)' }}><KeyRound size={16} /> Códigos</Link> : null}
            {(isOwner || can('can_create_programs')) ? <Link href="/treinos?novo=1" className="btn" style={{ background: 'var(--color-surface-elevated)', color: 'var(--color-text-primary)' }}><Plus size={16} /> Novo treino</Link> : null}
          </div>
        </div>
      </section>

      <div className="grid grid-4">
        {loading ? Array.from({ length: 4 }).map((_, i) => <div key={i} className="stat-card"><Skeleton width="55%" /><Skeleton height={34} width="42%" /><Skeleton width="70%" /></div>) : (
          <>
            <div className="stat-card"><div className="stat-top"><span>Alunos vinculados</span><span className="stat-icon"><Users size={17} /></span></div><div className="stat-value">{stats.students}</div><div className="stat-hint">{activeStudents.length} ativo{activeStudents.length === 1 ? '' : 's'} · {studentsWithoutTraining.length} sem treino ativo</div></div>
            <div className="stat-card"><div className="stat-top"><span>Treinos em andamento</span><span className="stat-icon"><ClipboardList size={17} /></span></div><div className="stat-value">{stats.activeAssignments}</div><div className="stat-hint">{sessionsInProgress} sessão{sessionsInProgress === 1 ? '' : 'ões'} em execução · {stats.pendingCodes} aguardando resgate</div></div>
            <div className="stat-card"><div className="stat-top"><span>Próximos treinos programados</span><span className="stat-icon"><CalendarCheck2 size={17} /></span></div><div className="stat-value">{upcoming.length}</div><div className="stat-hint">{nextScheduled ? `Próximo em ${formatDate(nextScheduled.dateISO, { weekday: 'short', day: '2-digit', month: 'short' })}` : 'Defina datas no construtor de treinos'}</div></div>
            <div className="stat-card"><div className="stat-top"><span>Concluídos (8 semanas)</span><span className="stat-icon"><CheckCircle2 size={17} /></span></div><div className="stat-value">{stats.completedTotal}</div><div className="stat-hint">{stats.sessionsWeek} nesta semana · {pendingUpdates} atualização{pendingUpdates === 1 ? '' : 'ões'} aguardando confirmação</div></div>
          </>
        )}
      </div>
      <div className="row" style={{ gap: 14, color: 'var(--color-text-muted)', fontSize: 12.5 }}>
        <span><Dumbbell size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />Biblioteca: {stats.exercises} exercícios ativos · {stats.equipment} aparelhos ativos</span>
        {studentsWithoutTraining.length > 0 && (isOwner || can('can_manage_students') || can('can_create_programs')) ? (
          <span>Sem treino ativo: {studentsWithoutTraining.slice(0, 6).map((s) => s.full_name.split(' ')[0]).join(', ')}{studentsWithoutTraining.length > 6 ? ` +${studentsWithoutTraining.length - 6}` : ''}</span>
        ) : null}
      </div>

      <div className="split">
        <div className="card">
          <div className="card-header">
            <div><h2 className="card-title">Ritmo de treinos concluídos</h2><p className="small muted">Últimas 8 semanas · todos os alunos visíveis</p></div>
            <Badge tone="primary" icon={TrendingUp}>Dados reais</Badge>
          </div>
          {loading ? <Skeleton height={190} /> : <ActivityChart data={chart} />}
        </div>
        <div className="card">
          <div className="card-header"><div><h2 className="card-title">Atalhos úteis</h2><p className="small muted">Ações conforme suas permissões</p></div></div>
          <div className="stack" style={{ gap: 8 }}>
            {isOwner ? <Link href="/aparelhos" className="nav-item" style={{ border: '1px solid var(--color-border)' }}><Activity size={18} /><span className="grow">Gerenciar aparelhos</span><ArrowRight size={14} /></Link> : null}
            {(isOwner || can('can_create_programs')) ? <Link href="/modelos" className="nav-item" style={{ border: '1px solid var(--color-border)' }}><ClipboardList size={18} /><span className="grow">Editar modelos de treino</span><ArrowRight size={14} /></Link> : null}
            {(isOwner || can('can_manage_students')) ? <Link href="/alunos" className="nav-item" style={{ border: '1px solid var(--color-border)' }}><Users size={18} /><span className="grow">Gerenciar alunos</span><ArrowRight size={14} /></Link> : null}
            {(isOwner || can('can_view_reports')) ? <Link href="/relatorios" className="nav-item" style={{ border: '1px solid var(--color-border)' }}><BarChart3 size={18} /><span className="grow">Ver relatórios</span><ArrowRight size={14} /></Link> : null}
            <Link href="/aparencia" className="nav-item" style={{ border: '1px solid var(--color-border)' }}><CalendarCheck2 size={18} /><span className="grow">Personalizar aparência</span><ArrowRight size={14} /></Link>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div><h2 className="card-title">Próximos treinos programados</h2><p className="small muted">Datas futuras definidas no construtor para os alunos visíveis</p></div>
          {(isOwner || can('can_create_programs') || can('can_edit_programs')) ? <Link href="/treinos" className="btn btn-ghost btn-sm">Abrir treinos <ArrowRight size={14} /></Link> : null}
        </div>
        {loading ? <div className="stack"><Skeleton height={44} /><Skeleton height={44} /></div> : upcoming.length === 0 ? (
          <EmptyState icon={CalendarCheck2} title="Nenhum treino futuro com data definida" description="Abra um treino no construtor, defina a data dos dias e publique. Os treinos agendados dos alunos aparecerão aqui." />
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Data</th><th>Aluno</th><th>Treino</th><th>Dia</th></tr></thead>
              <tbody>
                {upcoming.slice(0, 8).map((item) => (
                  <tr key={item.dayId}>
                    <td><Badge tone="primary" icon={CalendarCheck2}>{formatDate(item.dateISO, { weekday: 'short', day: '2-digit', month: 'short' })}</Badge></td>
                    <td><Link href={`/alunos/${item.studentId}`} className="strong" style={{ color: 'var(--color-text-primary)' }}>{item.studentName}</Link></td>
                    <td>{item.programName}</td>
                    <td className="secondary">{item.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div><h2 className="card-title">Atividades recentes</h2><p className="small muted">Últimos registros de execução dos alunos</p></div>
          {(isOwner || can('can_view_progress')) ? <Link href="/relatorios" className="btn btn-ghost btn-sm">Ver relatórios <ArrowRight size={14} /></Link> : null}
        </div>
        {loading ? <div className="stack"><Skeleton height={44} /><Skeleton height={44} /><Skeleton height={44} /></div> : recent.length === 0 ? (
          <EmptyState icon={CalendarCheck2} title="Nenhuma sessão registrada ainda" description="Quando um aluno iniciar um treino distribuído por código, as sessões aparecerão aqui." />
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>Aluno</th><th>Treino</th><th>Quando</th><th>Duração</th><th>Status</th></tr></thead>
              <tbody>
                {recent.map((s) => (
                  <tr key={s.id}>
                    <td><div className="cell-media"><span className="avatar">{initials(people[s.student_id])}</span><span className="cell-title">{people[s.student_id] ?? 'Aluno'}</span></div></td>
                    <td>{s.day_title ?? 'Sessão de treino'}</td>
                    <td className="secondary">{formatRelativeDays(s.started_at)}</td>
                    <td>{formatDuration(s.active_seconds)}</td>
                    <td><Badge tone={statusTone(s.status)}>{s.status === 'completed' ? 'Concluída' : s.status === 'in_progress' ? 'Em andamento' : 'Pausada'}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
