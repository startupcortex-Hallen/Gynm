'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Apple, Copy, Edit3, ImagePlus, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { FOOD_UNITS, formatGrams, formatKcal } from '@vetor/core';
import type { Food, FoodCategory } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, Field, Input, Modal, Notice, PageHeader, Select, Tabs, formatSupabaseError, statusTone } from '@/components/ui';
import { DataTable, useDebouncedValue, type Column } from '@/components/data-table';
import { publicMediaUrl, supabase, uploadMedia } from '@/lib/supabase';

const EMPTY_FORM = { name: '', category_id: '', reference_portion: '100', reference_unit: 'g', calories_kcal: '', protein_g: '', carbs_g: '', fat_g: '', fiber_g: '', source_name: '', source_url: '', photo_path: '' };

export default function FoodsPage() {
  const { user, canManageNutrition, isOwner } = useAuth(); const { toast } = useToast();
  const [foods, setFoods] = useState<Food[]>([]); const [categories, setCategories] = useState<FoodCategory[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(''); const q = useDebouncedValue(search); const [category, setCategory] = useState('all'); const [tab, setTab] = useState<'active' | 'archived' | 'all'>('active');
  const [modalOpen, setModalOpen] = useState(false); const [editing, setEditing] = useState<Food | null>(null); const [form, setForm] = useState(EMPTY_FORM); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [catRes, foodRes] = await Promise.all([
        supabase.from('food_categories').select('id, name, slug, description, sort_order').order('sort_order'),
        supabase.from('foods').select('*, category:food_categories!foods_category_id_fkey(name)').order('name'),
      ]);
      if (catRes.error) throw catRes.error; if (foodRes.error) throw foodRes.error;
      setCategories((catRes.data ?? []) as FoodCategory[]);
      setFoods(((foodRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({ ...(row as unknown as Food), category_name: (row.category as { name?: string } | null)?.name ?? null })));
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return foods.filter((f) => {
      if (tab === 'active' && f.status !== 'active') return false;
      if (tab === 'archived' && f.status !== 'archived') return false;
      if (category !== 'all' && f.category_id !== category) return false;
      return !t || `${f.name} ${f.category_name ?? ''} ${f.source_name ?? ''}`.toLowerCase().includes(t);
    });
  }, [foods, q, category, tab]);

  const openCreate = () => { setEditing(null); setForm({ ...EMPTY_FORM, source_name: 'TACO 4ª edição (2011)' }); setFile(null); setFormError(null); setModalOpen(true); };
  const openEdit = (food: Food) => {
    setEditing(food);
    setForm({ name: food.name, category_id: food.category_id ?? '', reference_portion: String(food.reference_portion), reference_unit: food.reference_unit, calories_kcal: String(food.calories_kcal), protein_g: String(food.protein_g), carbs_g: String(food.carbs_g), fat_g: String(food.fat_g), fiber_g: food.fiber_g == null ? '' : String(food.fiber_g), source_name: food.source_name ?? '', source_url: food.source_url ?? '', photo_path: food.photo_path ?? '' });
    setFile(null); setFormError(null); setModalOpen(true);
  };

  const num = (value: string) => { const n = Number(value.replace(',', '.')); return value.trim() !== '' && Number.isFinite(n) ? n : null; };

  const save = async () => {
    setFormError(null);
    const name = form.name.trim();
    const rp = num(form.reference_portion); const kcal = num(form.calories_kcal); const protein = num(form.protein_g); const carbs = num(form.carbs_g); const fat = num(form.fat_g); const fiber = num(form.fiber_g);
    if (name.length < 2) { setFormError('Informe o nome do alimento.'); return; }
    if (!rp || rp <= 0) { setFormError('Informe uma porção de referência maior que zero.'); return; }
    if (kcal == null || kcal < 0 || protein == null || protein < 0 || carbs == null || carbs < 0 || fat == null || fat < 0) { setFormError('Informe valores nutricionais válidos (zero ou positivos).'); return; }
    if (fiber != null && fiber < 0) { setFormError('A fibra não pode ser negativa.'); return; }
    if (form.source_name.trim().length < 2) { setFormError('Informe a fonte dos valores nutricionais (ex.: TACO, rótulo do fabricante). Não cadastramos valores sem procedência.'); return; }
    setBusy(true);
    try {
      let photoPath = form.photo_path || null;
      if (file) photoPath = await uploadMedia('nutrition-media', file, 'foods');
      const payload = {
        name, category_id: form.category_id || null, reference_portion: rp, reference_unit: form.reference_unit,
        calories_kcal: kcal, protein_g: protein, carbs_g: carbs, fat_g: fat, fiber_g: fiber,
        source_name: form.source_name.trim(), source_url: form.source_url.trim() || null, photo_path: photoPath,
      };
      if (editing) {
        const { error } = await supabase.from('foods').update(payload).eq('id', editing.id); if (error) throw error;
        toast('Alimento atualizado.', 'success');
      } else {
        const { error } = await supabase.from('foods').insert({ ...payload, created_by: user?.id ?? null }); if (error) throw error;
        toast('Alimento cadastrado na biblioteca.', 'success');
      }
      setModalOpen(false); await load();
    } catch (e) { setFormError(formatSupabaseError(e)); } finally { setBusy(false); }
  };

  const toggleArchive = async (food: Food) => {
    try {
      const archived = food.status !== 'archived';
      const { error } = await supabase.from('foods').update({ status: archived ? 'archived' : 'active', archived_at: archived ? new Date().toISOString() : null }).eq('id', food.id);
      if (error) throw error; toast(archived ? 'Alimento arquivado. Ele não aparece em novos planos, mas o histórico é preservado.' : 'Alimento reativado.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const duplicate = async (food: Food) => {
    try {
      const { error } = await supabase.from('foods').insert({
        name: `${food.name} (cópia)`, category_id: food.category_id, photo_path: food.photo_path, reference_portion: food.reference_portion, reference_unit: food.reference_unit,
        calories_kcal: food.calories_kcal, protein_g: food.protein_g, carbs_g: food.carbs_g, fat_g: food.fat_g, fiber_g: food.fiber_g, source_name: food.source_name, source_url: food.source_url, status: 'active', is_seed: false,
      });
      if (error) throw error; toast('Alimento duplicado.', 'success'); await load();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const columns: Column<Food>[] = [
    { key: 'name', label: 'Alimento', sortValue: (r) => r.name, render: (r) => { const url = publicMediaUrl('nutrition-media', r.photo_path); return <div className="cell-media">{url ? <img src={url} alt={`Foto de ${r.name}`} style={{ width: 42, height: 42, borderRadius: 12, objectFit: 'cover' }} /> : <span className="avatar" style={{ borderRadius: 12, background: 'var(--color-surface-variant)', color: 'var(--color-text-secondary)' }}><Apple size={17} /></span>}<div><div className="cell-title">{r.name}</div><div className="cell-sub">{r.source_name || 'Fonte não informada'}</div></div></div>; } },
    { key: 'category', label: 'Categoria', sortValue: (r) => r.category_name ?? '', render: (r) => <span className="small secondary">{r.category_name ?? '—'}</span> },
    { key: 'portion', label: 'Porção de referência', sortValue: (r) => r.reference_portion, render: (r) => <span className="small mono">{r.reference_portion} {r.reference_unit}</span> },
    { key: 'kcal', label: 'Energia', sortValue: (r) => r.calories_kcal, render: (r) => <div><div className="small strong">{formatKcal(r.calories_kcal)}</div><div className="tiny muted">P {formatGrams(r.protein_g)} · C {formatGrams(r.carbs_g)} · G {formatGrams(r.fat_g)}</div></div> },
    { key: 'status', label: 'Status', render: (r) => <Badge tone={statusTone(r.status ?? 'active')}>{r.status === 'archived' ? 'Arquivado' : 'Ativo'}</Badge> },
    { key: 'actions', label: 'Ações', align: 'right', render: (r) => (
      <div className="table-actions">
        {canManageNutrition ? <><button className="btn btn-ghost btn-icon btn-sm" title="Editar alimento" onClick={() => openEdit(r)}><Edit3 size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" title="Duplicar" onClick={() => void duplicate(r)}><Copy size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" title={r.status === 'archived' ? 'Reativar' : 'Arquivar'} onClick={() => void toggleArchive(r)}>{r.status === 'archived' ? <RotateCcw size={15} /> : <Archive size={15} />}</button></> : null}
      </div>
    ) },
  ];

  const previewUrl = file ? URL.createObjectURL(file) : publicMediaUrl('nutrition-media', form.photo_path);
  const locked = !canManageNutrition;

  return (
    <div className="stack">
      <PageHeader title="Biblioteca de alimentos" subtitle="Cadastre alimentos com foto, porção de referência, valores nutricionais e fonte. Os valores são calculados conforme a quantidade usada em cada refeição." actions={<><Button variant="secondary" icon={RefreshCw} onClick={() => void load()} loading={loading}>Atualizar</Button>{!locked ? <Button icon={Plus} onClick={openCreate}>Novo alimento</Button> : null}</>} />
      {!canManageNutrition ? <Notice tone="warning">{isOwner ? 'A biblioteca de alimentos é mantida pela equipe de nutrição. Como proprietária, você pode consultar; cadastro e edição exigem nutricionista com registro CRN verificado.' : 'Sua verificação profissional (CRN) ainda não foi aprovada. A biblioteca fica disponível para consulta; cadastro e edição são liberados após a verificação.'}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="table-card">
        <div className="table-toolbar">
          <div className="search-box"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar alimento por nome, categoria ou fonte…" /></div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} selectSize="sm" aria-label="Filtrar por categoria">
            <option value="all">Todas as categorias</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div style={{ padding: '10px 16px 12px' }}><Tabs value={tab} onChange={setTab} tabs={[{ id: 'active', label: 'Ativos', count: foods.filter((f) => f.status === 'active').length }, { id: 'archived', label: 'Arquivados', count: foods.filter((f) => f.status === 'archived').length }, { id: 'all', label: 'Todos', count: foods.length }]} /></div>
        <DataTable rows={filtered} columns={columns} loading={loading} emptyIcon={Apple} emptyTitle="Nenhum alimento encontrado" emptyDescription="Cadastre alimentos com valores reais e fotografia própria para reutilizar nas dietas e modelos de refeição." emptyAction={!locked ? <Button icon={Plus} onClick={openCreate}>Cadastrar alimento</Button> : undefined} pageSize={12} />
      </div>

      <Modal open={modalOpen} onClose={() => { if (!busy) setModalOpen(false); }} title={editing ? 'Editar alimento' : 'Novo alimento'} description="Os valores valem para a porção de referência informada. Nos planos, a quantidade digitada é proporcional a essa porção." size="lg" footer={<><Button variant="secondary" onClick={() => setModalOpen(false)} disabled={busy}>Cancelar</Button><Button loading={busy} onClick={() => void save()}>{editing ? 'Salvar alterações' : 'Cadastrar alimento'}</Button></>}>
        <div className="stack">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <div className="form-grid">
            <div className="span-2">
              <Field label="Fotografia do alimento" hint="JPG, PNG ou WebP até 10 MB. A foto aparece no construtor e no aplicativo do aluno.">
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  {previewUrl ? <img src={previewUrl} alt="Prévia do alimento" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 16, border: '1px solid var(--color-border)' }} /> : <div style={{ width: 96, height: 96, borderRadius: 16, border: '1px dashed var(--color-border)', display: 'grid', placeItems: 'center', color: 'var(--color-text-muted)' }}><ImagePlus size={24} /></div>}
                  <div className="stack" style={{ gap: 6 }}>
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Selecionar foto do alimento" />
                    {form.photo_path || file ? <Button variant="ghost" size="sm" onClick={() => { setFile(null); setForm((p) => ({ ...p, photo_path: '' })); }}>Remover foto</Button> : <span className="tiny muted">Sem foto, o app usa um marcador neutro da categoria — nunca uma foto genérica repetida.</span>}
                  </div>
                </div>
              </Field>
            </div>
            <Field label="Nome do alimento" required className="span-2"><Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Peito de frango grelhado" /></Field>
            <Field label="Categoria"><Select value={form.category_id} onChange={(e) => setForm((p) => ({ ...p, category_id: e.target.value }))}><option value="">Sem categoria</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            <Field label="Porção de referência" required hint="Ex.: 100 g, 100 ml, 1 unidade."><div className="row" style={{ flexWrap: 'nowrap' }}><Input inputMode="decimal" value={form.reference_portion} onChange={(e) => setForm((p) => ({ ...p, reference_portion: e.target.value }))} /><Select value={form.reference_unit} onChange={(e) => setForm((p) => ({ ...p, reference_unit: e.target.value }))}>{FOOD_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</Select></div></Field>
            <Field label="Calorias (kcal)" required><Input inputMode="decimal" value={form.calories_kcal} onChange={(e) => setForm((p) => ({ ...p, calories_kcal: e.target.value }))} /></Field>
            <Field label="Proteínas (g)" required><Input inputMode="decimal" value={form.protein_g} onChange={(e) => setForm((p) => ({ ...p, protein_g: e.target.value }))} /></Field>
            <Field label="Carboidratos (g)" required><Input inputMode="decimal" value={form.carbs_g} onChange={(e) => setForm((p) => ({ ...p, carbs_g: e.target.value }))} /></Field>
            <Field label="Gorduras (g)" required><Input inputMode="decimal" value={form.fat_g} onChange={(e) => setForm((p) => ({ ...p, fat_g: e.target.value }))} /></Field>
            <Field label="Fibras (g)" hint="Opcional."><Input inputMode="decimal" value={form.fiber_g} onChange={(e) => setForm((p) => ({ ...p, fiber_g: e.target.value }))} /></Field>
            <Field label="Fonte dos valores" required hint="Ex.: TACO 4ª ed. (2011), rótulo do fabricante."><Input value={form.source_name} onChange={(e) => setForm((p) => ({ ...p, source_name: e.target.value }))} /></Field>
            <Field label="Link da fonte (opcional)"><Input value={form.source_url} onChange={(e) => setForm((p) => ({ ...p, source_url: e.target.value }))} placeholder="https://…" /></Field>
          </div>
        </div>
      </Modal>
    </div>
  );
}
