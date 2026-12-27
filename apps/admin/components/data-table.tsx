'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Inbox, type LucideIcon } from 'lucide-react';
import { Button, EmptyState, Skeleton } from './ui';

export interface Column<T> {
  key: string;
  label: string;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  align?: 'left' | 'right' | 'center';
  width?: string;
  hideOnMobile?: boolean;
}

export function DataTable<T>({
  rows, columns, loading = false, emptyTitle = 'Nenhum registro encontrado', emptyDescription, emptyIcon = Inbox, emptyAction,
  pageSize = 10, getRowKey, initialSort, onRowClick,
}: {
  rows: T[]; columns: Column<T>[]; loading?: boolean; emptyTitle?: string; emptyDescription?: string; emptyIcon?: LucideIcon; emptyAction?: React.ReactNode;
  pageSize?: number; getRowKey?: (row: T) => string; initialSort?: { key: string; direction: 'asc' | 'desc' }; onRowClick?: (row: T) => void;
}) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(initialSort ?? null);

  useEffect(() => { setPage(1); }, [rows.length, rows]);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((c) => c.key === sort.key);
    if (!column?.sortValue) return rows;
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = column.sortValue!(a);
      const bv = column.sortValue!(b);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor;
      return String(av).localeCompare(String(bv), 'pt-BR', { numeric: true, sensitivity: 'base' }) * factor;
    });
  }, [rows, sort, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (column: Column<T>) => {
    if (!column.sortValue) return;
    setSort((prev) => prev?.key === column.key ? { key: column.key, direction: prev.direction === 'asc' ? 'desc' : 'asc' } : { key: column.key, direction: 'asc' });
  };

  if (loading) {
    return (
      <div className="table-card">
        <div style={{ padding: 16, display: 'grid', gap: 10 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="row" style={{ gap: 16 }}><Skeleton height={20} width="28%" /><Skeleton height={20} width="18%" /><Skeleton height={20} width="18%" /><Skeleton height={20} width="16%" style={{ marginLeft: 'auto' }} /></div>
          ))}
        </div>
      </div>
    );
  }

  if (!rows.length) {
    return <div className="table-card"><EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} action={emptyAction} /></div>;
  }

  return (
    <div className="table-card">
      <div className="table-scroll">
        <table className="table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} style={{ width: column.width, textAlign: column.align ?? 'left' }}>
                  {column.sortValue ? (
                    <button type="button" onClick={() => toggleSort(column)}>
                      {column.label}
                      {sort?.key === column.key ? (sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} style={{ opacity: 0.45 }} />}
                    </button>
                  ) : column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, index) => {
              const key = getRowKey ? getRowKey(row) : String((row as { id?: string }).id ?? index);
              return (
                <tr key={key} onClick={onRowClick ? () => onRowClick(row) : undefined} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                  {columns.map((column) => (
                    <td key={column.key} style={{ textAlign: column.align ?? 'left' }}>{column.render(row)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>Mostrando {pageRows.length} de {sorted.length} {sorted.length === 1 ? 'registro' : 'registros'}</span>
        {totalPages > 1 ? (
          <div className="row" style={{ gap: 6 }}>
            <Button variant="secondary" size="sm" icon={ChevronLeft} disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Anterior</Button>
            <span className="small strong" style={{ padding: '0 6px' }}>{safePage} / {totalPages}</span>
            <Button variant="secondary" size="sm" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>Próxima <ChevronRight size={14} /></Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function confirmAction(message: string): boolean {
  return typeof window !== 'undefined' ? window.confirm(message) : false;
}
