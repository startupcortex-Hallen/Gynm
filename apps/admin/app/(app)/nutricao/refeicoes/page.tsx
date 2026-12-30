'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Copy, Edit3, ImagePlus, Plus, RefreshCw, RotateCcw, Trash2, Utensils } from 'lucide-react';
import { FOOD_UNITS, formatGrams, formatKcal, nutritionForQuantity, sumNutrition } from '@vetor/core';
import type { Food } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Notice, PageHeader, Select, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { publicMediaUrl, supabase, uploadMedia } from '@/lib/supabase';

interface TemplateItem { id: string; template_id: string; position: number; food_id: string; quantity: number; unit: string; photo_path: string | null; notes: string | null; food?: Food | null; }
interface MealTemplate { id: string; name: string; description: string | null; time_label: string | null; photo_path: string | null; notes: string | null; status: string; created_by: string | null; created_at: string; items: TemplateItem[]; }

function templateTotals(template: MealTemplate) {
  return sumNutrition(template.items.map((item) => item.food ? nutritionForQuantity(item.food, Number(item.quantity)) : { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }));
}

export default function MealTemplatesPage() {
  const { user, canManageNutrition, isOwner, isNutritionist, nutritionistProfile } = useAuth(); const { toast } = useToast();
  const [rows, setRows] = useState<MealTemplate[]>([]); const [foods, setFoods] = useState<Food[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search);
  const [modalOpen, setModalOpen] = useState(false); const [editing, setEditing] = useState<MealTemplate | null>(null);
  const [form, setForm] = useState({ name: '', time_label: '', description: '', notes: '', photo_path: '' }); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null);
  const [itemFoodId, setItemFoodId] = useState(''); const [itemQuantity, setItemQuantity] = useState('100'); const [itemUnit, setItemUnit] = useState('g'); const [itemBusy, setItemBusy] = useState(false); const [foodFilter, setFoodFilter] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MealTemplate | null>(null); const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [tplRes, foodRes] = await Promise.all([
        supabase.from('meal_templates').select('*, items:meal_template_items(*, food:foods!meal_template_items_food_id_fkey(*))').order('name'),
        supabase.from('foods').select('*').eq('status', 'active').order('name'),
      ]);
      if (tplRes.error) throw tplRes.error; if (foodRes.error) throw foodRes.error;
      const list = ((tplRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({ ...(row as unknown as MealTemplate), items: [...(((row.items as TemplateItem[] | null) ?? []))].sort((a, b) => a.position - b.position) }));
      setRows(list); setFoods((foodRes.data ?? []) as Food[]);
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => { const t = q.trim().toLowerCase(); return rows.filter((r) => !t || `${r.name} ${r.description ?? ''} ${r.time_label ?? ''}`.toLowerCase().includes(t)); }, [rows, q]);

  const openCreate = () => { setEditing(null); setForm({ name: '', time_label: '', description: '', notes: '', photo_path: '' }); setFile(null); setFormError(null); setItemFoodId(''); setFoodFilter(''); setModalOpen(true); };
  const openEdit = (tpl: MealTemplate) => { setEditing(tpl); setForm({ name: tpl.name, time_label: tpl.time_label ?? '', description: tpl.description ?? '', notes: tpl.notes ?? '', photo_path: tpl.photo_path ?? '' }); setFile(null); setFormError(null); setItemFoodId(''); setFoodFilter(''); setModalOpen(true); };

  const refreshEditing = async (id: string) => {
    const { data } = await supabase.from('meal_templates').select('*, items:meal_template_items(*, food:foods!meal_template_items_food_id_fkey(*))').eq('id', id).maybeSingle();
    if (data) { const row = data as unknown as MealTemplate; const next = { ...row, items: [...(row.items ?? [])].sort((a, b) => a.position - b.position) }; setEditing(next); setRows((prev) => prev.map((r) => r.id === id ? next : r)); }
  };

  const saveFields = async () => {
    setFormError(null);
    if (form.name.trim().length < 2) { setFormError('Informe o nome do modelo de refeição.'); return; }
    setBusy(true);
    try {
      let photoPath = form.photo_path || null;
      if (file) photoPath = await uploadMedia('nutrition-media', file, 'meals');
      const payload = { name: form.name.trim(), time_label: form.time_label.trim() || null, description: form.description.trim() || null, notes: form.notes.trim() || null, photo_path: photoPath };
      if (editing) {
        const { error } = await supabase.from('meal_templates').update(payload).eq('id', editing.id); if (error) throw error;
        await refreshEditing(editing.id); toast('Modelo atualizado.', 'success');
      } else {
        const { data, error } = await supabase.from('meal_templates').insert({ ...payload, created_by: user?.id ?? null }).select('id').single(); if (error) throw error;
        toast('Modelo criado. Adicione os alimentos que desejar.', 'success'); setEditing({ id: data.id as string, name: payload.name, description: payload.description, time_label: payload.time_label, photo_path: photoPath, notes: payload.notes, status: 'active', created_by: user?.id ?? null, created_at: new Date().toISOString(), items: [] }); setFile(null);
        await load(); await refreshEditing(data.id as string);
      }
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const addItem = async () => {
    if (!editing || !itemFoodId) { toast('Escolha um alimento.', 'error'); return; }
    const food = foods.find((f) => f.id === itemFoodId); if (!food) return;
    const qty = Number(itemQuantity.replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0) { toast('Informe uma quantidade maior que zero.', 'error'); return; }
    setItemBusy(true);
    try {
      const { error } = await supabase.from('meal_template_items').insert({ template_id: editing.id, food_id: food.id, quantity: qty, unit: itemUnit || food.reference_unit, position: editing.items.length });
      if (error) throw error; await refreshEditing(editing.id); setItemFoodId(''); setFoodFilter(''); setItemQuantity('100');
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setItemBusy(false); }
  };

  const updateItem = async (item: TemplateItem, patch: { quantity?: number; unit?: string }) => {
    try { const { error } = await supabase.from('meal_template_items').update(patch).eq('id', item.id); if (error) throw error; await refreshEditing(item.template_id); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const removeItem = async (item: TemplateItem) => { try { const { error } = await supabase.from('meal_template_items').delete().eq('id', item.id); if (error) throw error; await refreshEditing(item.template_id); } catch (e) { toast(formatSupabaseError(e), 'error'); } };

  const duplicate = async (tpl: MealTemplate) => {
    try {
      const { data, error } = await supabase.from('meal_templates').insert({ name: `${tpl.name} (cópia)`, description: tpl.description, time_label: tpl.time_label, photo_path: tpl.photo_path, notes: tpl.notes, created_by: user?.id ?? null }).select('id').single();
      if (error) throw error;
      if (tpl.items.length) { const { error: ie } = await supabase.from('meal_template_items').insert(tpl.items.map((item, index) => ({ template_id: data.id, food_id: item.food_id, quantity: item.quantity, unit: item.unit, photo_path: item.photo_path, notes: item.notes, position: index }))); if (ie) throw ie; }
      toast('Modelo de refeição duplicado.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const toggleArchive = async (tpl: MealTemplate) => {
    try { const archived = tpl.status !== 'archived'; const { error } = await supabase.from('meal_templates').update({ status: archived ? 'archived' : 'active', archived_at: archived ? new Date().toISOString() : null }).eq('id', tpl.id); if (error) throw error; toast(archived ? 'Modelo arquivado.' : 'Modelo reativado.', 'success'); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const remove = async () => {
    if (!deleteTarget) return; setDeleteBusy(true);
    try { const { error } = await supabase.from('meal_templates').delete().eq('id', deleteTarget.id); if (error) throw error; toast('Modelo excluído.', 'success'); setDeleteTarget(null); await load(); } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setDeleteBusy(false); }
  };

  const columns: Column<MealTemplate>[] = [
    { key: 'name', label: 'Modelo de refeição', sortValue: (r) => r.name, render: (r) => { const url = publicMediaUrl('nutrition-media', r.photo_path); return <div className="cell-media">{url ? <img src={url} alt="" style={{ width: 44, height: 44, borderRadius: 12, objectFit: 'cover' }} /> : <span className="avatar" style={{ borderRadius: 12 }}><Utensils size={17} /></span>}<div><div className="cell-title">{r.name}</div><div className="cell-sub">{r.time_label ? `${r.time_label} · ` : ''}{r.description || `${r.items.length} alimento${r.items.length === 1 ? '' : 's'}`}</div></div></div>; } },
    { key: 'items', label: 'Alimentos', sortValue: (r) => r.items.length, render: (r) => <Badge tone={r.items.length ? 'info' : 'neutral'}>{r.items.length} item{r.items.length === 1 ? '' : 'ns'}</Badge> },
    { key: 'totals', label: 'Resumo nutricional', render: (r) => { const t = templateTotals(r); return <div><div className="small strong">{formatKcal(t.calories_kcal)}</div><div className="tiny muted">P {formatGrams(t.protein_g)} · C {formatGrams(t.carbs_g)} · G {formatGrams(t.fat_g)}</div></div>; } },
    { key: 'status', label: 'Status', render: (r) => <Badge tone={statusTone(r.status)}>{r.status === 'archived' ? 'Arquivado' : 'Ativo'}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        {canManageNutrition ? <>
          <button className="btn btn-ghost btn-icon btn-sm" title="Editar modelo e alimentos" onClick={() => openEdit(r)}><Edit3 size={15} /></button>
          <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => void duplicate(r)}><Copy size={15} /></button>
          <button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'archived' ? 'Reativar' : 'Arquivar'} onClick={() => void toggleArchive(r)}>{r.status === 'archived' ? <RotateCcw size={15} /> : <Archive size={15} />}</button>
          {r.created_by === user?.id ? <button className="btn btn-ghost btn-icon btn-sm" title="Excluir" onClick={() => setDeleteTarget(r)}><Trash2 size={15} /></button> : null}
        </> : null}
      </div>
    ) },
  ];

  const filteredFoods = useMemo(() => { const t = foodFilter.trim().toLowerCase(); return foods.filter((f) => !t || f.name.toLowerCase().includes(t)).slice(0, 40); }, [foods, foodFilter]);
  const previewUrl = file ? URL.createObjectURL(file) : publicMediaUrl('nutrition-media', form.photo_path);
  const editTotals = editing ? templateTotals(editing) : null;

  return (
    <div className="stack">
      <PageHeader title="Modelos de refeições" subtitle="Monte refeições reutilizáveis (café da manhã, pré-treino, almoço…) com alimentos e quantidades para aplicar rapidamente em qualquer dieta." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{canManageNutrition ? <Button icon={Plus} onClick={openCreate}>Novo modelo</Button> : null}</>} />
      {isNutritionist && !isOwner && nutritionistProfile?.verification_status !== 'verified' ? <Notice tone="warning">A criação de modelos de refeição é liberada após a verificação do seu registro profissional.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar"><div className="search-box"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar modelo de refeição…" aria-label="Buscar modelos" /></div></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Utensils} emptyTitle="Nenhum modelo de refeição" emptyDescription="Crie modelos para não reconstruir refeições repetidas em cada plano alimentar." emptyAction={canManageNutrition ? <Button icon={Plus} onClick={openCreate}>Criar modelo</Button> : undefined} pageSize={10} />
      </div>

      <Modal open={modalOpen} onClose={() => { if (!busy && !itemBusy) setModalOpen(false); }} title={editing ? 'Editar modelo de refeição' : 'Novo modelo de refeição'} description="O modelo é uma biblioteca da equipe de nutrição; ao usá-lo em uma dieta, os alimentos são copiados para o plano." size="xl"
        footer={<><Button variant="secondary" onClick={() => setModalOpen(false)} disabled={busy}>Fechar</Button><Button loading={busy} onClick={() => void saveFields()}>{editing ? 'Salvar dados do modelo' : 'Criar modelo'}</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div className="form-grid">
            <Field label="Fotografia do prato" className="span-2" hint="Opcional. Aparece no topo da refeição no aplicativo do aluno.">
              <div className="row" style={{ alignItems: 'flex-start' }}>
                {previewUrl ? <img src={previewUrl} alt="Prévia da refeição" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 16, border: '1px solid var(--color-border)' }} /> : <div style={{ width: 88, height: 88, borderRadius: 16, border: '1px dashed var(--color-border)', display: 'grid', placeItems: 'center', color: 'var(--color-text-muted)' }}><ImagePlus size={22} /></div>}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Selecionar foto do prato" />
              </div>
            </Field>
            <Field label="Nome" required><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Café da manhã proteico" /></Field>
            <Field label="Horário sugerido"><Input value={form.time_label} onChange={(e) => setForm((p) => ({ ...p, time_label: e.target.value }))} placeholder="Ex.: 07:00" /></Field>
            <Field label="Descrição" className="span-2"><Input value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Resumo curto exibido ao aluno" /></Field>
            <Field label="Orientações" className="span-2"><textarea className="textarea" rows={2} value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Modo de preparo, substituições, observações…" /></Field>
          </div>

          {editing ? (
            <div className="card stack">
              <div className="row-between"><h3 className="card-title">Alimentos do modelo</h3>{editTotals ? <Badge tone="primary">{formatKcal(editTotals.calories_kcal)} · P {formatGrams(editTotals.protein_g)} · C {formatGrams(editTotals.carbs_g)} · G {formatGrams(editTotals.fat_g)}</Badge> : null}</div>
              {editing.items.length === 0 ? <Notice tone="info">Nenhum alimento ainda. Pesquise e adicione abaixo.</Notice> : (
                <div className="table-scroll"><table className="table"><thead><tr><th>Alimento</th><th>Quantidade</th><th>Unidade</th><th>Valores calculados</th><th /></tr></thead><tbody>
                  {editing.items.map((item) => {
                    const values = item.food ? nutritionForQuantity(item.food, Number(item.quantity)) : null;
                    return (
                      <tr key={item.id}>
                        <td><strong>{item.food?.name ?? 'Alimento'}</strong></td>
                        <td><Input key={`${item.id}-qty`} inputSize="sm" inputMode="decimal" defaultValue={String(item.quantity)} style={{ width: 90 }} onBlur={(e) => { const v = Number(e.target.value.replace(',', '.')); if (Number.isFinite(v) && v > 0 && v !== Number(item.quantity)) void updateItem(item, { quantity: v }); }} aria-label={`Quantidade de ${item.food?.name ?? 'alimento'}`} /></td>
                        <td><Select key={`${item.id}-unit`} selectSize="sm" defaultValue={item.unit} onChange={(e) => void updateItem(item, { unit: e.target.value })} aria-label={`Unidade de ${item.food?.name ?? 'alimento'}`}>{Array.from(new Set([...FOOD_UNITS.map((u) => u.value), item.unit])).map((u) => <option key={u} value={u}>{u}</option>)}</Select></td>
                        <td className="small secondary">{values ? `${formatKcal(values.calories_kcal)} · P ${formatGrams(values.protein_g)} · C ${formatGrams(values.carbs_g)} · G ${formatGrams(values.fat_g)}` : '—'}</td>
                        <td style={{ textAlign: 'right' }}><button className="btn btn-ghost btn-icon btn-sm" title="Remover alimento" onClick={() => void removeItem(item)}><Trash2 size={14} /></button></td>
                      </tr>
                    );
                  })}
                </tbody></table></div>
              )}
              <div className="card-subtle stack" style={{ gap: 10 }}>
                <div className="small strong">Adicionar alimento da biblioteca</div>
                <div className="form-grid">
                  <Field label="Pesquisar alimento"><Input inputSize="sm" value={foodFilter} onChange={(e) => setFoodFilter(e.target.value)} placeholder="Ex.: arroz, frango…" /></Field>
                  <Field label="Alimento"><Select selectSize="sm" value={itemFoodId} onChange={(e) => { setItemFoodId(e.target.value); const f = foods.find((x) => x.id === e.target.value); if (f) { setItemUnit(f.reference_unit); setItemQuantity(String(f.reference_portion)); } }}><option value="">Selecione…</option>{filteredFoods.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.reference_portion} {f.reference_unit})</option>)}</Select></Field>
                  <Field label="Quantidade"><Input inputSize="sm" inputMode="decimal" value={itemQuantity} onChange={(e) => setItemQuantity(e.target.value)} /></Field>
                  <Field label="Unidade"><Select selectSize="sm" value={itemUnit} onChange={(e) => setItemUnit(e.target.value)}>{FOOD_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</Select></Field>
                </div>
                <div><Button size="sm" icon={Plus} loading={itemBusy} onClick={() => void addItem()} disabled={!itemFoodId}>Adicionar alimento</Button></div>
              </div>
            </div>
          ) : <Notice tone="info">Salve o modelo primeiro para adicionar alimentos e calcular o resumo nutricional.</Notice>}
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} loading={deleteBusy} title="Excluir modelo de refeição" confirmLabel="Excluir modelo" message={<span>Excluir <strong>{deleteTarget?.name}</strong>? Dietas já montadas não são alteradas; apenas o modelo deixa de ficar disponível.</span>} />
    </div>
  );
}
