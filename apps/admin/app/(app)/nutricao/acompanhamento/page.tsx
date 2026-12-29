'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, RefreshCw, Users } from 'lucide-react';
import { formatDate, formatDateTime, initials } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Notice, PageHeader, formatSupabaseError } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { publicMediaUrl, supabase } from '@/lib/supabase';

interface LogRow {
  id: string; meal_date: string; completed_at: string; student_id: string;
  meal?: { name: string; day?: { label: string } | null } | null;
  student?: { full_name: string; avatar_path: string | null } | null;
}

export default function NutritionFollowUpPage() {
  const { isOwner, isNutritionist } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<LogRow[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const { data, error: e } = await supabase.from('diet_meal_logs')
        .select('id, meal_date, completed_at, student_id, meal:diet_meals!diet_meal_logs_meal_id_fkey(name, day:diet_days!diet_meals_day_id_fkey(label)), student:profiles!diet_meal_logs_student_id_fkey(full_name, avatar_path)')
        .order('completed_at', { ascending: false }).limit(300);
      if (e) throw e;
      setRows((data ?? []) as unknown as LogRow[]);
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => !t || `${r.student?.full_name ?? ''} ${r.meal?.name ?? ''} ${r.meal?.day?.label ?? ''}`.toLowerCase().includes(t)); }, [rows, q]);
  const today = new Date().toISOString().slice(0, 10);
  const studentCount = new Set(rows.map((r) => r.student_id)).size;
  const todayCount = rows.filter((r) => r.meal_date === today).length;

  const columns: Column<LogRow>[] = [
    { key: 'student', label: 'Aluno', sortValue: (r) => r.student?.full_name ?? '', render: (r) => { const url = publicMediaUrl('avatars', r.student?.avatar_path); return <div className="cell-media"><span className="avatar">{url ? <img src={url} alt="" /> : initials(r.student?.full_name)}</span><div className="cell-title">{r.student?.full_name ?? 'Aluno'}</div></div>; } },
    { key: 'meal', label: 'Refeição', sortValue: (r) => r.meal?.name ?? '', render: (r) => <div><div className="small strong">{r.meal?.name ?? 'Refeição'}</div><div className="tiny muted">{r.meal?.day?.label ?? '—'}</div></div> },
    { key: 'date', label: 'Data da refeição', sortValue: (r) => r.meal_date, render: (r) => <span className="small secondary">{formatDate(r.meal_date)}</span> },
    { key: 'at', label: 'Registrada em', sortValue: (r) => r.completed_at, render: (r) => <span className="small secondary">{formatDateTime(r.completed_at)}</span> },
    { key: 'status', label: 'Status', render: () => <Badge tone="success" icon={CheckCircle2}>Realizada</Badge> },
  ];

  if (!isOwner && !isNutritionist) return <div className="stack"><PageHeader title="Acompanhamento nutricional" /><Notice tone="warning">Apenas a proprietária e nutricionistas acessam o acompanhamento.</Notice></div>;

  return (
    <div className="stack">
      <PageHeader title="Acompanhamento nutricional" subtitle="Refeições marcadas como realizadas pelos alunos vinculados. O aluno registra apenas as próprias refeições; a prescrição continua exclusiva da nutricionista." actions={<Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid grid-3">
        <div className="stat-card"><div className="stat-top"><span>Refeições registradas</span><span className="stat-icon"><Activity size={17} /></span></div><div className="stat-value">{rows.length}</div><div className="stat-hint">Últimos 300 registros</div></div>
        <div className="stat-card"><div className="stat-top"><span>Alunos com registro</span><span className="stat-icon"><Users size={17} /></span></div><div className="stat-value">{studentCount}</div><div className="stat-hint">Alunos vinculados ativos</div></div>
        <div className="stat-card"><div className="stat-top"><span>Registros de hoje</span><span className="stat-icon"><CheckCircle2 size={17} /></span></div><div className="stat-value">{todayCount}</div><div className="stat-hint">{formatDate(today)}</div></div>
      </div>
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar aluno, refeição ou dia…" aria-label="Buscar registros de refeições" /></div></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Activity} emptyTitle="Nenhuma refeição registrada" emptyDescription="Quando o aluno marcar refeições como realizadas no aplicativo, o histórico aparece aqui." pageSize={12} />
      </div>
    </div>
  );
}
