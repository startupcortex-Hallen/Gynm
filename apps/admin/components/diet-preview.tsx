'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Apple, Clock, Flame, Info, Utensils } from 'lucide-react';
import { formatDate, formatGrams, formatKcal, formatQuantity } from '@vetor/core';
import { Badge, Button, Modal } from './ui';
import { publicMediaUrl } from '@/lib/supabase';
import { dayTotals, mealTotals, weekdayLabel, type DietDayRow, type DietPlanDetail } from '@/lib/nutrition';

function FoodThumb({ path, alt }: { path: string | null; alt: string }) {
  const url = publicMediaUrl('nutrition-media', path);
  if (url) return <img src={url} alt={alt} style={{ width: 52, height: 52, borderRadius: 14, objectFit: 'cover', flexShrink: 0 }} />;
  return <span className="avatar" style={{ width: 52, height: 52, borderRadius: 14, flexShrink: 0 }}><Apple size={18} /></span>;
}

export function DietPreviewModal({ open, onClose, plan, days, nutritionistName }: { open: boolean; onClose: () => void; plan: DietPlanDetail | null; days: DietDayRow[]; nutritionistName?: string | null }) {
  const [dayId, setDayId] = useState<string>('');
  useEffect(() => { if (open) setDayId(days[0]?.id ?? ''); }, [open, days]);
  const day = useMemo(() => days.find((d) => d.id === dayId) ?? days[0] ?? null, [days, dayId]);
  const totals = day ? dayTotals(day) : null;

  return (
    <Modal open={open} onClose={onClose} title="Prévia — visão do aluno" description="É assim que a dieta publicada aparece no aplicativo, com fotos, quantidades, orientações e resumo nutricional." size="xl" footer={<Button variant="secondary" onClick={onClose}>Fechar prévia</Button>}>
      {!plan ? null : (
        <div className="stack">
          <div className="card-subtle stack" style={{ gap: 6 }}>
            <div className="row-between">
              <div><div className="strong" style={{ fontSize: 18 }}>{plan.name}</div><div className="small secondary">{plan.objective || 'Plano alimentar personalizado'}</div></div>
              <Badge tone="primary">v{plan.current_version_id ? 'publicada' : 'rascunho'} · prévia</Badge>
            </div>
            <div className="small muted">Nutricionista: {nutritionistName || plan.nutritionist?.full_name || 'Equipe LIMOVE'}{plan.nutritionist?.full_name && nutritionistName !== plan.nutritionist.full_name ? '' : ''}</div>
            <div className="small muted">Período: {plan.start_date ? formatDate(plan.start_date) : 'início livre'}{plan.end_date ? ` até ${formatDate(plan.end_date)}` : ''}</div>
            {plan.description ? <p className="small secondary" style={{ whiteSpace: 'pre-line' }}>{plan.description}</p> : null}
          </div>

          {days.length === 0 ? <div className="empty-state"><div className="empty-icon"><Utensils size={22} /></div><div className="empty-title">Nenhum dia montado</div><p className="empty-desc">Adicione dias, refeições e alimentos para visualizar a dieta como o aluno.</p></div> : (
            <>
              <div className="filter-pills">
                {days.map((d) => <button key={d.id} type="button" className={`pill ${day?.id === d.id ? 'active' : ''}`} onClick={() => setDayId(d.id)}>{d.label}</button>)}
              </div>
              {day ? (
                <>
                  <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <Badge tone="neutral">{weekdayLabel(day.weekday)}</Badge>
                    {totals ? <span className="small secondary"><Flame size={13} style={{ display: 'inline', verticalAlign: -2 }} /> {formatKcal(totals.calories_kcal)} · Proteínas {formatGrams(totals.protein_g)} · Carboidratos {formatGrams(totals.carbs_g)} · Gorduras {formatGrams(totals.fat_g)}</span> : null}
                  </div>
                  {day.notes ? <div className="alert alert-info"><Info size={16} /><div>{day.notes}</div></div> : null}
                  {day.meals.length === 0 ? <div className="alert alert-warning">Nenhuma refeição neste dia.</div> : day.meals.map((meal) => {
                    const mt = mealTotals(meal); const mealPhoto = publicMediaUrl('nutrition-media', meal.photo_path);
                    return (
                      <div key={meal.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                        {mealPhoto ? <img src={mealPhoto} alt={`Foto de ${meal.name}`} style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }} /> : null}
                        <div className="stack" style={{ padding: 16, gap: 12 }}>
                          <div className="row-between">
                            <div><div className="strong" style={{ fontSize: 16 }}>{meal.name}</div><div className="small muted">{meal.time_label ? <><Clock size={12} style={{ display: 'inline', verticalAlign: -1 }} /> {meal.time_label} · </> : null}{formatKcal(mt.calories_kcal)}</div></div>
                            <Badge tone="neutral">P {formatGrams(mt.protein_g)} · C {formatGrams(mt.carbs_g)} · G {formatGrams(mt.fat_g)}</Badge>
                          </div>
                          {meal.instructions ? <p className="small secondary" style={{ whiteSpace: 'pre-line' }}>{meal.instructions}</p> : null}
                          <div className="stack" style={{ gap: 8 }}>
                            {meal.items.map((item) => (
                              <div key={item.id} className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'nowrap' }}>
                                <FoodThumb path={item.photo_path} alt={item.food_name} />
                                <div className="grow">
                                  <div className="small strong">{item.food_name}</div>
                                  <div className="tiny muted">{formatQuantity(item.quantity, item.unit)} · {formatKcal(item.calories_kcal)} · P {formatGrams(item.protein_g)} · C {formatGrams(item.carbs_g)} · G {formatGrams(item.fat_g)}</div>
                                  {item.notes ? <div className="tiny secondary">{item.notes}</div> : null}
                                </div>
                              </div>
                            ))}
                          </div>
                          {meal.notes ? <div className="small muted">{meal.notes}</div> : null}
                        </div>
                      </div>
                    );
                  })}
                </>
              ) : null}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
