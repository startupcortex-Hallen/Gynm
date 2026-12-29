'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Apple, ArrowLeft, CalendarDays, Clock, Copy, Edit3, Eye, History, ImagePlus, Info, Plus, RefreshCw, Rocket, Save, Trash2, Utensils } from 'lucide-react';
import { FOOD_UNITS, formatDate, formatDateTime, formatGrams, formatKcal, formatQuantity, sumNutrition, type Food, type FoodCategory } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Badge, Button, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, formatSupabaseError, statusTone } from '@/components/ui';
import { publicMediaUrl, supabase, uploadMedia } from '@/lib/supabase';
import { FoodPickerModal } from './food-picker';
import { DietPreviewModal } from './diet-preview';
import { WEEKDAYS, dayTotals, mealTotals, weekdayLabel, type DietDayRow, type DietItemRow, type DietMealRow, type DietPlanDetail, type DietVersionRow, type MealTemplateRow } from '@/lib/nutrition';

const EMPTY_MEAL_FORM = { name: '', time_label: '', instructions: '', notes: '', photo_path: '' };

export function DietBuilder({ planId }: { planId: string }) {
  const { user, isOwner, canManageNutrition, nutritionistProfile } = useAuth();
  const { toast } = useToast();
  const [plan, setPlan] = useState<DietPlanDetail | null>(null);
  const [versions, setVersions] = useState<DietVersionRow[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [days, setDays] = useState<DietDayRow[]>([]);
  const [loading, setLoading] = useState(true); const [versionLoading, setVersionLoading] = useState(false); const [error, setError] = useState<string | null>(null);
  const [foods, setFoods] = useState<Food[]>([]); const [categories, setCategories] = useState<FoodCategory[]>([]); const [templates, setTemplates] = useState<MealTemplateRow[]>([]);
  const [meta, setMeta] = useState({ name: '', objective: '', description: '', start_date: '', end_date: '', version_notes: '' });
  const [savingMeta, setSavingMeta] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false); const [publishSummary, setPublishSummary] = useState(''); const [publishBusy, setPublishBusy] = useState(false);
  const [foodPickerMeal, setFoodPickerMeal] = useState<string | null>(null);
  const [mealModal, setMealModal] = useState<{ mode: 'create' | 'edit'; dayId: string; meal?: DietMealRow; templateId?: string } | null>(null);
  const [mealForm, setMealForm] = useState(EMPTY_MEAL_FORM); const [mealFile, setMealFile] = useState<File | null>(null); const [mealBusy, setMealBusy] = useState(false); const [mealError, setMealError] = useState<string | null>(null);
  const [itemModal, setItemModal] = useState<{ mealId: string; item: DietItemRow } | null>(null);
  const [itemForm, setItemForm] = useState({ quantity: '', unit: 'g', notes: '' }); const [itemBusy, setItemBusy] = useState(false);
  const [dayModal, setDayModal] = useState<{ day?: DietDayRow } | null>(null);
  const [dayForm, setDayForm] = useState({ label: '', weekday: '', notes: '' }); const [dayBusy, setDayBusy] = useState(false);
  const [versionBusy, setVersionBusy] = useState(false);
  const autoDraftTried = useRef(false);

  const activeVersion = useMemo(() => versions.find((v) => v.id === activeVersionId) ?? null, [versions, activeVersionId]);
  const canEdit = canManageNutrition && Boolean(plan) && activeVersion?.status === 'draft';
  const canPrescribe = canManageNutrition && (isOwner || nutritionistProfile?.verification_status === 'verified');

  const loadVersion = useCallback(async (versionId: string, notes?: string | null) => {
    setVersionLoading(true);
    try {
      const { data: dayRows, error: de } = await supabase.from('diet_days').select('*').eq('version_id', versionId).order('position');
      if (de) throw de;
      const dayIds = ((dayRows ?? []) as Array<{ id: string }>).map((d) => d.id);
      let meals: DietMealRow[] = [];
      if (dayIds.length) { const { data, error: me } = await supabase.from('diet_meals').select('*').in('day_id', dayIds).order('position'); if (me) throw me; meals = (data ?? []) as DietMealRow[]; }
      const mealIds = meals.map((m) => m.id);
      let items: DietItemRow[] = [];
      if (mealIds.length) { const { data, error: ie } = await supabase.from('diet_meal_items').select('*').in('meal_id', mealIds).order('position'); if (ie) throw ie; items = (data ?? []) as DietItemRow[]; }
      const itemsByMeal = new Map<string, DietItemRow[]>();
      for (const item of items) { const list = itemsByMeal.get(item.meal_id) ?? []; list.push(item); itemsByMeal.set(item.meal_id, list); }
      const mealsByDay = new Map<string, DietMealRow[]>();
      for (const meal of meals) { const list = mealsByDay.get(meal.day_id) ?? []; list.push({ ...meal, items: (itemsByMeal.get(meal.id) ?? []).sort((a, b) => a.position - b.position) }); mealsByDay.set(meal.day_id, list); }
      setDays(((dayRows ?? []) as Array<Omit<DietDayRow, 'meals'>>).map((day) => ({ ...day, meals: (mealsByDay.get(day.id) ?? []).sort((a, b) => a.position - b.position) })));
      if (notes !== undefined) setMeta((prev) => ({ ...prev, version_notes: notes ?? '' }));
    } catch (e) { toast(formatSupabaseError(e), 'error'); setDays([]); } finally { setVersionLoading(false); }
  }, [toast]);

  const loadAll = useCallback(async (preferVersionId?: string) => {
    setLoading(true); setError(null);
    try {
      const [planRes, versionsRes] = await Promise.all([
        supabase.from('diet_plans').select('*, student:profiles!diet_plans_student_id_fkey(id, full_name, email, birth_date, biological_sex, height_cm, city), nutritionist:profiles!diet_plans_nutritionist_id_fkey(full_name)').eq('id', planId).maybeSingle(),
        supabase.from('diet_plan_versions').select('*').eq('plan_id', planId).order('version_no', { ascending: false }),
      ]);
      if (planRes.error) throw planRes.error; if (versionsRes.error) throw versionsRes.error;
      if (!planRes.data) { setPlan(null); setError('Plano alimentar não encontrado ou sem permissão de acesso.'); return; }
      const p = planRes.data as unknown as DietPlanDetail; const vs = (versionsRes.data ?? []) as DietVersionRow[];
      setPlan(p); setVersions(vs);
      setMeta({ name: p.name, objective: p.objective ?? '', description: p.description ?? '', start_date: p.start_date ?? '', end_date: p.end_date ?? '', version_notes: '' });
      const chosen = (preferVersionId ? vs.find((v) => v.id === preferVersionId) : null) ?? vs.find((v) => v.status === 'draft') ?? vs[0] ?? null;
      setActiveVersionId(chosen?.id ?? null);
      if (chosen) await loadVersion(chosen.id, chosen.notes); else setDays([]);
    } catch (e) { setError(formatSupabaseError(e)); } finally { setLoading(false); }
  }, [planId, loadVersion]);

  const loadReference = useCallback(async () => {
    const [foodRes, catRes] = await Promise.all([
      supabase.from('foods').select('*, category:food_categories!foods_category_id_fkey(name)').eq('status', 'active').order('name'),
      supabase.from('food_categories').select('id, name, slug, sort_order').order('sort_order'),
    ]);
    setFoods(((foodRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({ ...(row as unknown as Food), category_name: (row.category as { name?: string } | null)?.name ?? null })));
    setCategories((catRes.data ?? []) as FoodCategory[]);
    const tplRes = await supabase.from('meal_templates').select('*, items:meal_template_items(*, food:foods!meal_template_items_food_id_fkey(*))').eq('status', 'active').order('name');
    setTemplates((tplRes.data ?? []) as unknown as MealTemplateRow[]);
  }, []);

  useEffect(() => { void loadAll(); void loadReference(); }, [loadAll, loadReference]);

  useEffect(() => {
    if (loading || !plan || versions.length > 0 || !canPrescribe || plan.status === 'archived' || autoDraftTried.current) return;
    autoDraftTried.current = true;
    (async () => {
      try {
        const { data, error: e } = await supabase.from('diet_plan_versions').insert({ plan_id: plan.id, version_no: 1, status: 'draft', created_by: user?.id ?? null }).select('id').single();
        if (e) throw e; await loadAll(data.id as string);
      } catch (err) { toast(formatSupabaseError(err), 'error'); }
    })();
  }, [loading, plan, versions.length, canPrescribe, user, loadAll, toast]);

  const reload = useCallback(async () => { if (activeVersionId) await loadVersion(activeVersionId, activeVersion?.notes); }, [activeVersionId, activeVersion, loadVersion]);

  const copyMealContent = async (meal: DietMealRow, targetDayId: string, position: number) => {
    const { data: newMeal, error: me } = await supabase.from('diet_meals').insert({ day_id: targetDayId, position, name: meal.name, time_label: meal.time_label, instructions: meal.instructions, photo_path: meal.photo_path, notes: meal.notes }).select('id').single();
    if (me) throw me;
    if (meal.items.length) {
      const { error: ie } = await supabase.from('diet_meal_items').insert(meal.items.map((item, index) => ({
        meal_id: newMeal.id as string, position: index, food_id: item.food_id, food_name: item.food_name, quantity: item.quantity, unit: item.unit, reference_portion: item.reference_portion,
        calories_kcal: item.calories_kcal, protein_g: item.protein_g, carbs_g: item.carbs_g, fat_g: item.fat_g, fiber_g: item.fiber_g, photo_path: item.photo_path, notes: item.notes,
      })));
      if (ie) throw ie;
    }
  };

  const copyVersionContent = async (sourceVersionId: string, targetVersionId: string) => {
    const { data: sourceDays, error: de } = await supabase.from('diet_days').select('*').eq('version_id', sourceVersionId).order('position'); if (de) throw de;
    const sourceDayIds = ((sourceDays ?? []) as Array<{ id: string }>).map((d) => d.id);
    let sourceMeals: DietMealRow[] = [];
    if (sourceDayIds.length) { const { data, error } = await supabase.from('diet_meals').select('*').in('day_id', sourceDayIds).order('position'); if (error) throw error; sourceMeals = (data ?? []) as DietMealRow[]; }
    const mealIds = sourceMeals.map((m) => m.id);
    let sourceItems: DietItemRow[] = [];
    if (mealIds.length) { const { data, error } = await supabase.from('diet_meal_items').select('*').in('meal_id', mealIds).order('position'); if (error) throw error; sourceItems = (data ?? []) as DietItemRow[]; }
    const itemsByMeal = new Map<string, DietItemRow[]>();
    for (const item of sourceItems) { const list = itemsByMeal.get(item.meal_id) ?? []; list.push(item); itemsByMeal.set(item.meal_id, list); }
    for (const day of (sourceDays ?? []) as Array<Record<string, unknown>>) {
      const { data: newDay, error: nde } = await supabase.from('diet_days').insert({ version_id: targetVersionId, position: day.position, label: day.label, weekday: day.weekday, notes: day.notes }).select('id').single(); if (nde) throw nde;
      for (const meal of sourceMeals.filter((m) => m.day_id === day.id).sort((a, b) => a.position - b.position)) {
        const { data: newMeal, error: nme } = await supabase.from('diet_meals').insert({ day_id: newDay.id as string, position: meal.position, name: meal.name, time_label: meal.time_label, instructions: meal.instructions, photo_path: meal.photo_path, notes: meal.notes }).select('id').single(); if (nme) throw nme;
        const items = (itemsByMeal.get(meal.id) ?? []).sort((a, b) => a.position - b.position);
        if (items.length) {
          const { error: iie } = await supabase.from('diet_meal_items').insert(items.map((item, index) => ({
            meal_id: newMeal.id as string, position: index, food_id: item.food_id, food_name: item.food_name, quantity: item.quantity, unit: item.unit, reference_portion: item.reference_portion,
            calories_kcal: item.calories_kcal, protein_g: item.protein_g, carbs_g: item.carbs_g, fat_g: item.fat_g, fiber_g: item.fiber_g, photo_path: item.photo_path, notes: item.notes,
          })));
          if (iie) throw iie;
        }
      }
    }
  };

  const createDraftFrom = async (source: DietVersionRow | null) => {
    if (!plan) return; setVersionBusy(true);
    try {
      const nextNo = Math.max(0, ...versions.map((v) => v.version_no)) + 1;
      const { data, error: e } = await supabase.from('diet_plan_versions').insert({ plan_id: plan.id, version_no: nextNo, status: 'draft', based_on_version_id: source?.id ?? null, created_by: user?.id ?? null }).select('id').single();
      if (e) throw e;
      if (source) await copyVersionContent(source.id, data.id as string);
      toast(`Versão ${nextNo} criada como rascunho. Edite com tranquilidade: a versão publicada continua valendo até você publicar.`, 'success');
      autoDraftTried.current = true;
      await loadAll(data.id as string);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setVersionBusy(false); }
  };

  const selectVersion = async (version: DietVersionRow) => {
    setActiveVersionId(version.id);
    await loadVersion(version.id, version.notes);
  };

  const saveMeta = async () => {
    if (!plan || !activeVersion || !canEdit) return;
    if (meta.name.trim().length < 2) { toast('Informe o nome do plano alimentar.', 'error'); return; }
    if (meta.start_date && meta.end_date && meta.end_date < meta.start_date) { toast('A data final deve ser posterior à data inicial.', 'error'); return; }
    setSavingMeta(true);
    try {
      const { error: pe } = await supabase.from('diet_plans').update({ name: meta.name.trim(), objective: meta.objective.trim() || null, description: meta.description.trim() || null, start_date: meta.start_date || null, end_date: meta.end_date || null }).eq('id', plan.id);
      if (pe) throw pe;
      const { error: ve } = await supabase.from('diet_plan_versions').update({ notes: meta.version_notes.trim() || null }).eq('id', activeVersion.id);
      if (ve) throw ve;
      toast('Rascunho salvo.', 'success'); await loadAll(activeVersion.id);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setSavingMeta(false); }
  };

  const openDayModal = (day?: DietDayRow) => {
    setDayModal({ day });
    setDayForm(day ? { label: day.label, weekday: day.weekday == null ? '' : String(day.weekday), notes: day.notes ?? '' } : { label: `Dia ${days.length + 1}`, weekday: '', notes: '' });
  };
  const saveDay = async () => {
    if (!activeVersionId) return;
    if (dayForm.label.trim().length < 1) { toast('Informe um nome para o dia.', 'error'); return; }
    setDayBusy(true);
    try {
      const payload = { label: dayForm.label.trim(), weekday: dayForm.weekday === '' ? null : Number(dayForm.weekday), notes: dayForm.notes.trim() || null };
      if (dayModal?.day) { const { error } = await supabase.from('diet_days').update(payload).eq('id', dayModal.day.id); if (error) throw error; }
      else { const { error } = await supabase.from('diet_days').insert({ ...payload, version_id: activeVersionId, position: days.length }); if (error) throw error; }
      toast(dayModal?.day ? 'Dia atualizado.' : 'Dia adicionado.', 'success'); setDayModal(null); await reload();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setDayBusy(false); }
  };
  const duplicateDay = async (day: DietDayRow) => {
    if (!activeVersionId) return;
    try {
      const { data, error } = await supabase.from('diet_days').insert({ version_id: activeVersionId, position: days.length, label: `${day.label} (cópia)`, weekday: day.weekday, notes: day.notes }).select('id').single();
      if (error) throw error;
      for (let i = 0; i < day.meals.length; i += 1) await copyMealContent(day.meals[i], data.id as string, i);
      toast('Dia duplicado com refeições e alimentos.', 'success'); await reload();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const removeDay = async (day: DietDayRow) => {
    if (!window.confirm(`Excluir o dia “${day.label}” e todas as suas refeições?`)) return;
    try { const { error } = await supabase.from('diet_days').delete().eq('id', day.id); if (error) throw error; toast('Dia removido.', 'success'); await reload(); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const openMealModal = (dayId: string, meal?: DietMealRow) => {
    setMealModal({ mode: meal ? 'edit' : 'create', dayId, meal });
    setMealForm(meal ? { name: meal.name, time_label: meal.time_label ?? '', instructions: meal.instructions ?? '', notes: meal.notes ?? '', photo_path: meal.photo_path ?? '' } : { ...EMPTY_MEAL_FORM });
    setMealFile(null); setMealError(null);
  };
  const applyTemplate = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    setMealModal((prev) => prev ? { ...prev, templateId: templateId || undefined } : prev);
    if (tpl) setMealForm({ name: tpl.name, time_label: tpl.time_label ?? '', instructions: tpl.description ?? '', notes: tpl.notes ?? '', photo_path: tpl.photo_path ?? '' });
  };
  const saveMeal = async () => {
    if (!mealModal || !plan) return;
    if (mealForm.name.trim().length < 2) { setMealError('Informe o nome da refeição.'); return; }
    setMealBusy(true); setMealError(null);
    try {
      let photoPath = mealForm.photo_path || null;
      if (mealFile) photoPath = await uploadMedia('nutrition-media', mealFile, `${plan.id}/meals`);
      const payload = { name: mealForm.name.trim(), time_label: mealForm.time_label.trim() || null, instructions: mealForm.instructions.trim() || null, notes: mealForm.notes.trim() || null, photo_path: photoPath };
      if (mealModal.mode === 'edit' && mealModal.meal) {
        const { error } = await supabase.from('diet_meals').update(payload).eq('id', mealModal.meal.id); if (error) throw error;
        toast('Refeição atualizada.', 'success');
      } else {
        const day = days.find((d) => d.id === mealModal.dayId);
        const { data, error } = await supabase.from('diet_meals').insert({ ...payload, day_id: mealModal.dayId, position: day?.meals.length ?? 0 }).select('id').single(); if (error) throw error;
        const tpl = templates.find((t) => t.id === mealModal.templateId);
        if (tpl?.items?.length) {
          const { error: ie } = await supabase.from('diet_meal_items').insert(tpl.items.map((item, index) => ({ meal_id: data.id as string, position: index, food_id: item.food_id, quantity: item.quantity, unit: item.unit, notes: item.notes, photo_path: item.photo_path })));
          if (ie) throw ie;
        }
        toast(tpl ? 'Refeição criada a partir do modelo.' : 'Refeição adicionada.', 'success');
      }
      setMealModal(null); await reload();
    } catch (e) { setMealError(formatSupabaseError(e)); } finally { setMealBusy(false); }
  };
  const duplicateMeal = async (meal: DietMealRow) => {
    const day = days.find((d) => d.id === meal.day_id); if (!day) return;
    try { await copyMealContent(meal, day.id, day.meals.length); toast('Refeição duplicada.', 'success'); await reload(); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const removeMeal = async (meal: DietMealRow) => {
    if (!window.confirm(`Excluir a refeição “${meal.name}” e seus alimentos?`)) return;
    try { const { error } = await supabase.from('diet_meals').delete().eq('id', meal.id); if (error) throw error; toast('Refeição removida.', 'success'); await reload(); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const pickFood = async (food: Food, quantity: number, unit: string) => {
    if (!foodPickerMeal) return;
    const meal = days.flatMap((d) => d.meals).find((m) => m.id === foodPickerMeal);
    const { error } = await supabase.from('diet_meal_items').insert({ meal_id: foodPickerMeal, position: meal?.items.length ?? 0, food_id: food.id, quantity, unit });
    if (error) throw new Error(formatSupabaseError(error));
    toast(`${food.name} adicionado.`, 'success'); await reload();
  };

  const openItemModal = (item: DietItemRow) => { setItemModal({ mealId: item.meal_id, item }); setItemForm({ quantity: String(item.quantity), unit: item.unit, notes: item.notes ?? '' }); };
  const saveItem = async () => {
    if (!itemModal) return;
    const qty = Number(itemForm.quantity.replace(',', '.'));
    if (!Number.isFinite(qty) || qty <= 0) { toast('Informe uma quantidade maior que zero.', 'error'); return; }
    setItemBusy(true);
    try {
      const { error } = await supabase.from('diet_meal_items').update({ quantity: qty, unit: itemForm.unit, notes: itemForm.notes.trim() || null }).eq('id', itemModal.item.id);
      if (error) throw error;
      toast('Alimento atualizado. Os valores nutricionais foram recalculados.', 'success'); setItemModal(null); await reload();
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setItemBusy(false); }
  };
  const duplicateItem = async (item: DietItemRow) => {
    const meal = days.flatMap((d) => d.meals).find((m) => m.id === item.meal_id);
    try {
      const { error } = await supabase.from('diet_meal_items').insert({
        meal_id: item.meal_id, position: meal?.items.length ?? 0, food_id: item.food_id, food_name: item.food_name, quantity: item.quantity, unit: item.unit, reference_portion: item.reference_portion,
        calories_kcal: item.calories_kcal, protein_g: item.protein_g, carbs_g: item.carbs_g, fat_g: item.fat_g, fiber_g: item.fiber_g, photo_path: item.photo_path, notes: item.notes,
      });
      if (error) throw error; toast('Alimento duplicado.', 'success'); await reload();
    } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };
  const removeItem = async (item: DietItemRow) => {
    if (!window.confirm(`Remover “${item.food_name}” desta refeição?`)) return;
    try { const { error } = await supabase.from('diet_meal_items').delete().eq('id', item.id); if (error) throw error; await reload(); } catch (e) { toast(formatSupabaseError(e), 'error'); }
  };

  const publish = async () => {
    if (!plan || !activeVersion || !canEdit) return;
    setPublishBusy(true);
    try {
      const { error } = await supabase.from('diet_plan_versions').update({ status: 'published', change_summary: publishSummary.trim() || null }).eq('id', activeVersion.id);
      if (error) throw error;
      toast('Dieta publicada. O aluno já recebe a nova versão no aplicativo e uma notificação.', 'success');
      setPublishOpen(false); setPublishSummary('');
      await loadAll(activeVersion.id);
    } catch (e) { toast(formatSupabaseError(e), 'error'); } finally { setPublishBusy(false); }
  };

  if (loading) return <div className="loading-block" style={{ minHeight: '40vh' }}><RefreshCw className="spin" size={24} /><span>Carregando plano alimentar…</span></div>;
  if (error || !plan) {
    return (
      <div className="stack">
        <Link href="/nutricao/planos" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }}><ArrowLeft size={14} /> Voltar aos planos</Link>
        <div className="card"><EmptyState icon={Apple} title="Plano alimentar indisponível" description={error ?? 'O plano não existe ou você não tem permissão para acessá-lo.'} /></div>
      </div>
    );
  }

  const allItems = days.flatMap((day) => day.meals.flatMap((meal) => meal.items));
  const planTotals = sumNutrition(allItems);
  const activeVersionLabel = activeVersion ? `v${activeVersion.version_no}` : 'sem versão';
  const mealPhotoPreview = mealFile ? URL.createObjectURL(mealFile) : publicMediaUrl('nutrition-media', mealForm.photo_path);

  return (
    <div className="stack">
      <div className="row" style={{ gap: 8 }}>
        <Link href="/nutricao/planos" className="btn btn-ghost btn-sm"><ArrowLeft size={14} /> Planos alimentares</Link>
        <span className="small muted">/</span>
        <span className="small secondary truncate">{plan.name}</span>
      </div>
      <PageHeader
        title={plan.name}
        subtitle={`${plan.student?.full_name ?? 'Aluno'}${plan.student?.email ? ` · ${plan.student.email}` : ''} · ${activeVersionLabel} · ${plan.status === 'published' ? 'publicado' : plan.status === 'archived' ? 'arquivado' : 'rascunho'}`}
        actions={(
          <>
            <Button variant="secondary" icon={RefreshCw} onClick={() => void loadAll(activeVersionId ?? undefined)} loading={loading}>Atualizar</Button>
            <Button variant="secondary" icon={Eye} onClick={() => setPreviewOpen(true)} disabled={!activeVersion}>Ver como aluno</Button>
            {activeVersion && activeVersion.status !== 'draft' && canPrescribe ? <Button variant="secondary" icon={Copy} loading={versionBusy} onClick={() => void createDraftFrom(activeVersion)}>Nova versão (rascunho)</Button> : null}
            {canEdit ? <Button variant="secondary" icon={Save} loading={savingMeta} onClick={() => void saveMeta()}>Salvar rascunho</Button> : null}
            {canEdit ? <Button icon={Rocket} onClick={() => { setPublishSummary(''); setPublishOpen(true); }}>Publicar dieta</Button> : null}
          </>
        )}
      />

      {!canPrescribe ? <Notice tone="warning">Sua verificação profissional ainda não foi aprovada pela proprietária. O plano está em modo somente leitura e você não pode editar nem publicar dietas.</Notice> : null}
      {plan.status === 'archived' ? <Notice tone="warning">Este plano está arquivado. Reative-o na lista de planos para voltar a publicar novas versões.</Notice> : null}
      {activeVersion?.status === 'draft' && canEdit ? <Notice tone="info">Editando o rascunho {activeVersionLabel}. Cada alteração é gravada no banco imediatamente; o aluno continua vendo a última versão publicada até você clicar em “Publicar dieta”.</Notice> : null}
      {activeVersion && activeVersion.status !== 'draft' ? <Notice tone="info">Você está vendo a versão {activeVersion.version_no} {activeVersion.status === 'published' ? 'publicada' : 'anterior (substituída)'} em modo somente leitura. Para alterar sem mexer no histórico, crie uma nova versão em rascunho.</Notice> : null}
      {!activeVersion ? <Notice tone="info">Este plano ainda não tem versão. Clique em “Nova versão (rascunho)” para começar a montar os dias e refeições.</Notice> : null}

      <div className="builder-layout">
        <div className="stack">
          {versionLoading ? <div className="loading-block"><RefreshCw className="spin" size={18} /><span>Carregando conteúdo da versão…</span></div> : null}
          {days.length === 0 && !versionLoading ? (
            <div className="card">
              <EmptyState icon={CalendarDays} title="Nenhum dia montado" description={activeVersion ? (canEdit ? 'Comece adicionando os dias do plano (ex.: Dia 1, Segunda, Treino, Descanso) e depois as refeições de cada dia.' : 'Esta versão ainda não tem dias nem refeições.') : 'Crie um rascunho de versão para montar a dieta.'} action={canEdit ? <Button icon={Plus} onClick={() => openDayModal()}>Adicionar primeiro dia</Button> : undefined} />
            </div>
          ) : null}

          {!versionLoading && days.map((day) => {
            const totals = dayTotals(day);
            return (
              <section key={day.id} className="day-card">
                <div className="day-head">
                  <div className="stack" style={{ gap: 4 }}>
                    <div className="row" style={{ gap: 8 }}><strong style={{ fontSize: 16 }}>{day.label}</strong><Badge tone="neutral">{weekdayLabel(day.weekday)}</Badge></div>
                    {day.notes ? <div className="small secondary">{day.notes}</div> : null}
                    <div className="small muted">{formatKcal(totals.calories_kcal)} · Proteínas {formatGrams(totals.protein_g)} · Carboidratos {formatGrams(totals.carbs_g)} · Gorduras {formatGrams(totals.fat_g)}</div>
                  </div>
                  {canEdit ? (
                    <div className="table-actions">
                      <button className="btn btn-ghost btn-icon btn-sm" title="Editar dia" onClick={() => openDayModal(day)}><Edit3 size={15} /></button>
                      <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar dia (refeições e alimentos)" onClick={() => void duplicateDay(day)}><Copy size={15} /></button>
                      <button className="btn btn-ghost btn-icon btn-sm" title="Excluir dia" onClick={() => void removeDay(day)}><Trash2 size={15} /></button>
                    </div>
                  ) : null}
                </div>
                <div className="day-body stack">
                  {day.meals.length === 0 ? <div className="card-subtle small muted">Nenhuma refeição neste dia. {canEdit ? 'Adicione a primeira refeição abaixo.' : ''}</div> : null}
                  {day.meals.map((meal) => {
                    const mt = mealTotals(meal);
                    const mealPhoto = publicMediaUrl('nutrition-media', meal.photo_path);
                    return (
                      <div key={meal.id} className="block-card">
                        <div className="block-head">
                          <div className="row" style={{ gap: 10 }}>
                            {mealPhoto ? <img src={mealPhoto} alt="" style={{ width: 46, height: 46, borderRadius: 12, objectFit: 'cover' }} /> : <span className="avatar" style={{ width: 46, height: 46, borderRadius: 12 }}><Utensils size={17} /></span>}
                            <div>
                              <div className="strong">{meal.name}</div>
                              <div className="tiny muted">{meal.time_label ? <><Clock size={11} style={{ display: 'inline', verticalAlign: -1 }} /> {meal.time_label} · </> : null}{formatKcal(mt.calories_kcal)} · P {formatGrams(mt.protein_g)} · C {formatGrams(mt.carbs_g)} · G {formatGrams(mt.fat_g)}</div>
                            </div>
                          </div>
                          {canEdit ? (
                            <div className="table-actions">
                              <Button variant="secondary" size="sm" icon={Plus} onClick={() => setFoodPickerMeal(meal.id)}>Alimento</Button>
                              <button className="btn btn-ghost btn-icon btn-sm" title="Editar refeição, foto e orientações" onClick={() => openMealModal(day.id, meal)}><Edit3 size={15} /></button>
                              <button className="btn btn-ghost btn-icon btn-sm" title="Duplicar refeição" onClick={() => void duplicateMeal(meal)}><Copy size={15} /></button>
                              <button className="btn btn-ghost btn-icon btn-sm" title="Excluir refeição" onClick={() => void removeMeal(meal)}><Trash2 size={15} /></button>
                            </div>
                          ) : null}
                        </div>
                        {meal.instructions ? <p className="small secondary" style={{ whiteSpace: 'pre-line', margin: '10px 0 0' }}>{meal.instructions}</p> : null}
                        {meal.items.length === 0 ? <div className="card-subtle small muted" style={{ marginTop: 10 }}>Nenhum alimento nesta refeição.</div> : (
                          <div className="table-scroll" style={{ marginTop: 10 }}>
                            <table className="table">
                              <thead><tr><th>Alimento</th><th>Quantidade</th><th>Energia</th><th>Macronutrientes</th><th /></tr></thead>
                              <tbody>
                                {meal.items.map((item) => {
                                  const itemPhoto = publicMediaUrl('nutrition-media', item.photo_path);
                                  return (
                                    <tr key={item.id}>
                                      <td><div className="cell-media">{itemPhoto ? <img src={itemPhoto} alt="" style={{ width: 38, height: 38, borderRadius: 10, objectFit: 'cover' }} /> : <span className="avatar" style={{ width: 38, height: 38, borderRadius: 10 }}><Apple size={15} /></span>}<div><div className="cell-title">{item.food_name}</div>{item.notes ? <div className="cell-sub">{item.notes}</div> : null}</div></div></td>
                                      <td><span className="small mono">{formatQuantity(item.quantity, item.unit)}</span><div className="tiny muted">ref. {item.reference_portion} {item.unit}</div></td>
                                      <td className="small strong">{formatKcal(item.calories_kcal)}</td>
                                      <td className="tiny muted">P {formatGrams(item.protein_g)} · C {formatGrams(item.carbs_g)} · G {formatGrams(item.fat_g)}{item.fiber_g != null ? ` · Fibra ${formatGrams(item.fiber_g)}` : ''}</td>
                                      <td style={{ textAlign: 'right' }}>{canEdit ? <div className="table-actions" style={{ justifyContent: 'flex-end' }}><button className="btn btn-ghost btn-icon btn-sm" title="Editar quantidade" onClick={() => openItemModal(item)}><Edit3 size={14} /></button><button className="btn btn-ghost btn-icon btn-sm" title="Duplicar alimento" onClick={() => void duplicateItem(item)}><Copy size={14} /></button><button className="btn btn-ghost btn-icon btn-sm" title="Remover alimento" onClick={() => void removeItem(item)}><Trash2 size={14} /></button></div> : null}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {meal.notes ? <div className="small muted" style={{ marginTop: 8 }}>Observação: {meal.notes}</div> : null}
                      </div>
                    );
                  })}
                  {canEdit ? (
                    <div className="row">
                      <Button variant="secondary" icon={Plus} onClick={() => openMealModal(day.id)}>Adicionar refeição</Button>
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}

          {canEdit && days.length > 0 ? <div><Button variant="secondary" icon={Plus} onClick={() => openDayModal()}>Adicionar dia</Button></div> : null}
        </div>

        <aside className="builder-sticky stack">
          <div className="card stack">
            <div className="row-between"><h2 className="card-title">Aluno</h2><Badge tone="primary">{plan.student?.full_name?.split(' ')[0] ?? 'Aluno'}</Badge></div>
            <div className="builder-meta-row"><span className="secondary">Nome</span><strong>{plan.student?.full_name ?? '—'}</strong></div>
            <div className="builder-meta-row"><span className="secondary">E-mail</span><span className="small">{plan.student?.email ?? '—'}</span></div>
            <div className="builder-meta-row"><span className="secondary">Nutricionista</span><span className="small">{plan.nutritionist?.full_name ?? 'Equipe LIMOVE'}</span></div>
            <div className="builder-meta-row"><span className="secondary">Total da versão</span><strong>{formatKcal(planTotals.calories_kcal)}</strong></div>
            <div className="small muted">P {formatGrams(planTotals.protein_g)} · C {formatGrams(planTotals.carbs_g)} · G {formatGrams(planTotals.fat_g)} · {days.length} dia{days.length === 1 ? '' : 's'} · {days.reduce((sum, d) => sum + d.meals.length, 0)} refeição(ões)</div>
          </div>

          <div className="card stack">
            <div className="row-between"><h2 className="card-title">Dados do plano</h2>{!canEdit ? <Badge tone="neutral">Somente leitura</Badge> : null}</div>
            <Field label="Nome do plano"><Input value={meta.name} disabled={!canEdit} onChange={(e) => setMeta((p) => ({ ...p, name: e.target.value }))} /></Field>
            <Field label="Objetivo alimentar"><Input value={meta.objective} disabled={!canEdit} onChange={(e) => setMeta((p) => ({ ...p, objective: e.target.value }))} /></Field>
            <div className="form-grid">
              <Field label="Início"><Input type="date" value={meta.start_date} disabled={!canEdit} onChange={(e) => setMeta((p) => ({ ...p, start_date: e.target.value }))} /></Field>
              <Field label="Fim"><Input type="date" value={meta.end_date} disabled={!canEdit} onChange={(e) => setMeta((p) => ({ ...p, end_date: e.target.value }))} /></Field>
            </div>
            <Field label="Descrição / orientações gerais"><textarea className="textarea" rows={3} disabled={!canEdit} value={meta.description} onChange={(e) => setMeta((p) => ({ ...p, description: e.target.value }))} /></Field>
            <Field label="Notas internas da versão" hint="Não aparecem para o aluno."><textarea className="textarea" rows={2} disabled={!canEdit} value={meta.version_notes} onChange={(e) => setMeta((p) => ({ ...p, version_notes: e.target.value }))} /></Field>
            {canEdit ? <div><Button variant="secondary" icon={Save} loading={savingMeta} onClick={() => void saveMeta()}>Salvar rascunho</Button></div> : null}
          </div>

          <div className="card stack">
            <div className="row"><History size={18} color="var(--color-primary)" /><h2 className="card-title">Histórico de versões</h2></div>
            {versions.length === 0 ? <div className="small muted">Nenhuma versão criada ainda.</div> : (
              <div className="timeline">
                {versions.map((v) => (
                  <div key={v.id} className="timeline-item">
                    <div className="row-between" style={{ gap: 8 }}>
                      <div className="row" style={{ gap: 6 }}><strong>Versão {v.version_no}</strong><Badge tone={statusTone(v.status)}>{v.status === 'published' ? 'Publicada' : v.status === 'draft' ? 'Rascunho' : 'Substituída'}</Badge>{v.id === activeVersionId ? <Badge tone="info">Em exibição</Badge> : null}</div>
                    </div>
                    <div className="tiny muted">{v.published_at ? `Publicada em ${formatDateTime(v.published_at)}` : `Criada em ${formatDate(v.created_at)}`}</div>
                    {v.change_summary ? <div className="small secondary">{v.change_summary}</div> : null}
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      <Button variant="secondary" size="sm" icon={Eye} onClick={() => void selectVersion(v)}>Ver</Button>
                      {canPrescribe ? <Button variant="ghost" size="sm" icon={Copy} loading={versionBusy} onClick={() => void createDraftFrom(v)}>Nova versão a partir desta</Button> : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      <FoodPickerModal open={Boolean(foodPickerMeal)} onClose={() => setFoodPickerMeal(null)} foods={foods} categories={categories} onPick={pickFood} />
      <DietPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} plan={plan} days={days} nutritionistName={plan.nutritionist?.full_name ?? null} />
      {publishModal()}
      {mealModalElement()}
      {itemModalElement()}
      {dayModalElement()}
    </div>
  );

  function publishModal() {
    return (
      <Modal open={publishOpen} onClose={() => { if (!publishBusy) setPublishOpen(false); }} title={`Publicar versão ${activeVersion?.version_no ?? ''}`} description="Ao publicar, a versão atual é substituída, o aluno recebe uma notificação e a dieta aparece imediatamente no aplicativo." footer={<><Button variant="secondary" onClick={() => setPublishOpen(false)} disabled={publishBusy}>Cancelar</Button><Button icon={Rocket} loading={publishBusy} onClick={() => void publish()}>Publicar para o aluno</Button></>}>
        <div className="stack">
          <Notice tone="warning">A versão publicada fica somente leitura e continua no histórico. Para mudanças futuras, crie uma nova versão em rascunho.</Notice>
          <Field label="Resumo da mudança (opcional, aparece para o aluno)"><textarea className="textarea" rows={3} value={publishSummary} onChange={(e) => setPublishSummary(e.target.value)} placeholder="Ex.: Ajuste de carboidratos no almoço e inclusão de lanche da tarde." /></Field>
          <div className="small muted">{days.length} dia(s), {days.reduce((sum, d) => sum + d.meals.length, 0)} refeição(ões), {allItems.length} item(ns) · {formatKcal(planTotals.calories_kcal)} no total.</div>
        </div>
      </Modal>
    );
  }

  function mealModalElement() {
    const isEdit = mealModal?.mode === 'edit';
    return (
      <Modal open={Boolean(mealModal)} onClose={() => { if (!mealBusy) setMealModal(null); }} title={isEdit ? 'Editar refeição' : 'Nova refeição'} description="Cada refeição tem apresentação própria: nome, horário, fotografia do prato e orientações." size="lg"
        footer={<><Button variant="secondary" onClick={() => setMealModal(null)} disabled={mealBusy}>Cancelar</Button><Button loading={mealBusy} onClick={() => void saveMeal()}>{isEdit ? 'Salvar refeição' : 'Adicionar refeição'}</Button></>}>
        <div className="stack">
          {mealError ? <Notice tone="error">{mealError}</Notice> : null}
          {!isEdit && templates.length > 0 ? <Field label="Usar um modelo de refeição (opcional)" hint="Copia nome, orientações, foto e alimentos do modelo para esta refeição."><Select value={mealModal?.templateId ?? ''} onChange={(e) => applyTemplate(e.target.value)}><option value="">Montar do zero</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.time_label ? ` · ${t.time_label}` : ''}</option>)}</Select></Field> : null}
          <Field label="Fotografia do prato" hint="JPG, PNG ou WebP até 10 MB. É a imagem exibida no topo da refeição no aplicativo.">
            <div className="row" style={{ alignItems: 'flex-start' }}>
              {mealPhotoPreview ? <img src={mealPhotoPreview} alt="Prévia da refeição" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 16, border: '1px solid var(--color-border)' }} /> : <div style={{ width: 88, height: 88, borderRadius: 16, border: '1px dashed var(--color-border)', display: 'grid', placeItems: 'center', color: 'var(--color-text-muted)' }}><ImagePlus size={22} /></div>}
              <div className="stack" style={{ gap: 6 }}>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setMealFile(e.target.files?.[0] ?? null)} aria-label="Selecionar foto do prato" />
                {mealForm.photo_path || mealFile ? <Button variant="ghost" size="sm" onClick={() => { setMealFile(null); setMealForm((p) => ({ ...p, photo_path: '' })); }}>Remover foto</Button> : <span className="tiny muted">Sem foto própria, o aluno vê as fotos reais dos alimentos cadastrados.</span>}
              </div>
            </div>
          </Field>
          <div className="form-grid">
            <Field label="Nome da refeição" required><Input value={mealForm.name} onChange={(e) => setMealForm((p) => ({ ...p, name: e.target.value }))} placeholder="Ex.: Café da manhã" /></Field>
            <Field label="Horário"><Input value={mealForm.time_label} onChange={(e) => setMealForm((p) => ({ ...p, time_label: e.target.value }))} placeholder="Ex.: 07:30" /></Field>
            <Field label="Orientações para o aluno" className="span-2"><textarea className="textarea" rows={3} value={mealForm.instructions} onChange={(e) => setMealForm((p) => ({ ...p, instructions: e.target.value }))} placeholder="Modo de preparo, substituições permitidas, hidratação…" /></Field>
            <Field label="Observações adicionais" className="span-2"><Input value={mealForm.notes} onChange={(e) => setMealForm((p) => ({ ...p, notes: e.target.value }))} /></Field>
          </div>
          {!isEdit && mealModal?.templateId ? <Notice tone="info">Os alimentos do modelo serão copiados ao adicionar a refeição.</Notice> : null}
        </div>
      </Modal>
    );
  }

  function itemModalElement() {
    return (
      <Modal open={Boolean(itemModal)} onClose={() => { if (!itemBusy) setItemModal(null); }} title={`Editar ${itemModal?.item.food_name ?? 'alimento'}`} description={`Porção de referência: ${itemModal?.item.reference_portion ?? ''} ${itemModal?.item.unit ?? ''}. O cálculo é proporcional à quantidade informada.`} footer={<><Button variant="secondary" onClick={() => setItemModal(null)} disabled={itemBusy}>Cancelar</Button><Button loading={itemBusy} onClick={() => void saveItem()}>Salvar e recalcular</Button></>}>
        <div className="form-grid">
          <Field label="Quantidade" required><Input inputMode="decimal" value={itemForm.quantity} onChange={(e) => setItemForm((p) => ({ ...p, quantity: e.target.value }))} autoFocus /></Field>
          <Field label="Unidade"><Select value={itemForm.unit} onChange={(e) => setItemForm((p) => ({ ...p, unit: e.target.value }))}>{Array.from(new Set([...FOOD_UNITS.map((u) => u.value), itemForm.unit, itemModal?.item.unit ?? 'g'])).map((u) => <option key={u} value={u}>{u}</option>)}</Select></Field>
          <Field label="Observação" className="span-2"><Input value={itemForm.notes} onChange={(e) => setItemForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Ex.: sem açúcar, cozido, medida caseira…" /></Field>
          {itemModal ? <div className="span-2 small muted">Valores atuais: {formatKcal(itemModal.item.calories_kcal)} · P {formatGrams(itemModal.item.protein_g)} · C {formatGrams(itemModal.item.carbs_g)} · G {formatGrams(itemModal.item.fat_g)}</div> : null}
        </div>
      </Modal>
    );
  }

  function dayModalElement() {
    return (
      <Modal open={Boolean(dayModal)} onClose={() => { if (!dayBusy) setDayModal(null); }} title={dayModal?.day ? 'Editar dia' : 'Novo dia'} description="Organize o plano por dias (ex.: Dia 1, Segunda-feira, Dia de treino)." footer={<><Button variant="secondary" onClick={() => setDayModal(null)} disabled={dayBusy}>Cancelar</Button><Button loading={dayBusy} onClick={() => void saveDay()}>{dayModal?.day ? 'Salvar dia' : 'Adicionar dia'}</Button></>}>
        <div className="form-grid">
          <Field label="Nome do dia" required className="span-2"><Input value={dayForm.label} onChange={(e) => setDayForm((p) => ({ ...p, label: e.target.value }))} placeholder="Ex.: Dia 1 ou Segunda-feira" autoFocus /></Field>
          <Field label="Dia da semana (opcional)" className="span-2"><Select value={dayForm.weekday} onChange={(e) => setDayForm((p) => ({ ...p, weekday: e.target.value }))}>{WEEKDAYS.map((w) => <option key={w.value ?? 'free'} value={w.value ?? ''}>{w.label}</option>)}</Select></Field>
          <Field label="Observações do dia" className="span-2"><Input value={dayForm.notes} onChange={(e) => setDayForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Opcional" /></Field>
        </div>
      </Modal>
    );
  }
}
