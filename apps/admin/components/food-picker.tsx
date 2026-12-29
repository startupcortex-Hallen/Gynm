'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Apple, Search } from 'lucide-react';
import type { Food, FoodCategory } from '@vetor/core';
import { FOOD_UNITS, formatGrams, formatKcal, nutritionForQuantity } from '@vetor/core';
import { Badge, Button, Field, Input, Modal, Select } from './ui';
import { publicMediaUrl } from '@/lib/supabase';

export function FoodPickerModal({
  open, onClose, foods, categories, onPick, title = 'Adicionar alimento à refeição',
}: {
  open: boolean; onClose: () => void; foods: Food[]; categories: FoodCategory[];
  onPick: (food: Food, quantity: number, unit: string) => Promise<void> | void; title?: string;
}) {
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('all'); const [selected, setSelected] = useState<Food | null>(null);
  const [quantity, setQuantity] = useState('100'); const [unit, setUnit] = useState('g'); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (open) { setSearch(''); setCategory('all'); setSelected(null); setQuantity('100'); setUnit('g'); setError(null); } }, [open]);

  const filtered = useMemo(() => {
    const t = search.trim().toLowerCase();
    return foods.filter((f) => (category === 'all' || f.category_id === category) && (!t || `${f.name} ${f.category_name ?? ''}`.toLowerCase().includes(t)));
  }, [foods, search, category]);

  const selectFood = (food: Food) => { setSelected(food); setQuantity(String(food.reference_portion)); setUnit(food.reference_unit); setError(null); };
  const qtyNumber = Number(quantity.replace(',', '.'));
  const preview = selected && Number.isFinite(qtyNumber) && qtyNumber > 0 ? nutritionForQuantity(selected, qtyNumber) : null;

  const confirm = async () => {
    if (!selected) return;
    if (!Number.isFinite(qtyNumber) || qtyNumber <= 0) { setError('Informe uma quantidade maior que zero.'); return; }
    setBusy(true); setError(null);
    try { await onPick(selected, qtyNumber, unit || selected.reference_unit); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível adicionar o alimento.'); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={() => { if (!busy) onClose(); }} title={title} description="Pesquise na biblioteca de alimentos. O cálculo usa a quantidade digitada em relação à porção de referência do alimento." size="xl"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button><Button loading={busy} disabled={!selected} onClick={() => void confirm()}>{selected ? `Adicionar ${selected.name}` : 'Selecione um alimento'}</Button></>}>
      <div className="stack">
        {error ? <div className="alert alert-error">{error}</div> : null}
        {selected ? (
          <div className="card-subtle stack" style={{ gap: 10 }}>
            <div className="row-between">
              <div className="row">
                {publicMediaUrl('nutrition-media', selected.photo_path) ? <img src={publicMediaUrl('nutrition-media', selected.photo_path) as string} alt="" style={{ width: 56, height: 56, borderRadius: 14, objectFit: 'cover' }} /> : <span className="avatar" style={{ width: 56, height: 56, borderRadius: 14 }}><Apple size={20} /></span>}
                <div><div className="strong">{selected.name}</div><div className="small muted">Porção de referência: {selected.reference_portion} {selected.reference_unit} · {formatKcal(selected.calories_kcal)}</div></div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>Trocar alimento</Button>
            </div>
            <div className="form-grid-3">
              <Field label="Quantidade" required><Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoFocus /></Field>
              <Field label="Unidade"><Select value={unit} onChange={(e) => setUnit(e.target.value)}>{Array.from(new Set([...FOOD_UNITS.map((u) => u.value), selected.reference_unit, unit])).map((u) => <option key={u} value={u}>{u}</option>)}</Select></Field>
              <Field label="Valores calculados">{preview ? <div className="small"><strong>{formatKcal(preview.calories_kcal)}</strong><div className="muted">P {formatGrams(preview.protein_g)} · C {formatGrams(preview.carbs_g)} · G {formatGrams(preview.fat_g)}</div></div> : <span className="small muted">—</span>}</Field>
            </div>
            <p className="tiny muted">A quantidade é interpretada na mesma unidade da porção de referência ({selected.reference_unit}). Ex.: referência 100 g → 150 g = 1,5× os valores.</p>
          </div>
        ) : (
          <>
            <div className="row">
              <div className="search-box grow"><Search size={16} /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar alimento por nome…" autoFocus /></div>
              <Select value={category} onChange={(e) => setCategory(e.target.value)} selectSize="sm" aria-label="Categoria"><option value="all">Todas as categorias</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            </div>
            {filtered.length === 0 ? <div className="empty-state"><div className="empty-icon"><Apple size={22} /></div><div className="empty-title">Nenhum alimento encontrado</div><p className="empty-desc">Cadastre o alimento na Biblioteca de alimentos para usá-lo nas dietas.</p></div> : (
              <div className="check-list" style={{ maxHeight: 380 }}>
                {filtered.map((food) => {
                  const url = publicMediaUrl('nutrition-media', food.photo_path);
                  return (
                    <button key={food.id} type="button" className="check-item" style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => selectFood(food)}>
                      {url ? <img src={url} alt="" style={{ width: 42, height: 42, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }} /> : <span className="avatar" style={{ width: 42, height: 42, borderRadius: 12 }}><Apple size={16} /></span>}
                      <span className="grow"><strong>{food.name}</strong><span className="small muted"> · {food.reference_portion} {food.reference_unit} · {formatKcal(food.calories_kcal)} · P {formatGrams(food.protein_g)} · C {formatGrams(food.carbs_g)} · G {formatGrams(food.fat_g)}</span></span>
                      <Badge tone="neutral">{food.category_name ?? 'Sem categoria'}</Badge>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
