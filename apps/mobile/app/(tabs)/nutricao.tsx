import React, { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Badge, Button, Card, EmptyState, Header, IconButton, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { canUseFeature, formatDate, formatDateTime, formatGrams, formatKcal, formatQuantity, macroDistribution, sumNutrition, type NutritionTotals } from '@vetor/core';
import { mediaUrl } from '@/lib/supabase';
import { isoToday } from '@/lib/helpers';
import { useEntitlements } from '@/lib/use-entitlements';
import { loadMyDiet, loadMyDietLogs, setMealDone, type DietData, type DietItem, type DietLogEntry, type DietMeal } from '@/lib/nutrition';

type ToneKey = 'primary' | 'tertiary' | 'info' | 'secondary';

function mealPresentation(meal: Pick<DietMeal, 'name' | 'time_label'>): { icon: keyof typeof Ionicons.glyphMap; tone: ToneKey } {
  const key = `${meal.name} ${meal.time_label ?? ''}`.toLowerCase();
  if (/café|cafe|manhã|manha|desjejum/.test(key)) return { icon: 'cafe-outline', tone: 'tertiary' };
  if (/jantar|janta|ceia/.test(key)) return { icon: 'moon-outline', tone: 'info' };
  if (/almoço|almoco|refeição|refeicao/.test(key)) return { icon: 'restaurant-outline', tone: 'primary' };
  if (/pré|pre|pós|pos|treino|workout/.test(key)) return { icon: 'fitness-outline', tone: 'info' };
  if (/lanche|snack/.test(key)) return { icon: 'nutrition-outline', tone: 'secondary' };
  return { icon: 'restaurant-outline', tone: 'primary' };
}

function FoodThumb({ path, size = 48 }: { path: string | null; size?: number }) {
  const { tokens: t } = useTheme();
  const uri = mediaUrl('nutrition-media', path);
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 14, backgroundColor: t.surfaceVariant }} accessibilityLabel="Foto do alimento" />;
  return (
    <View style={{ width: size, height: size, borderRadius: 14, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="nutrition-outline" size={Math.round(size * 0.42)} color={t.textMuted} />
    </View>
  );
}

function ItemRow({ item }: { item: DietItem }) {
  const { tokens: t } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
      <FoodThumb path={item.photo_path} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{item.food_name}</Text>
        <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>
          {formatQuantity(item.quantity, item.unit)} · {formatKcal(item.calories_kcal)} · P {formatGrams(item.protein_g)} · C {formatGrams(item.carbs_g)} · G {formatGrams(item.fat_g)}
        </Text>
        {item.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>{item.notes}</Text> : null}
      </View>
    </View>
  );
}

function MacroBox({ label, value, tone }: { label: string; value: number; tone: ToneKey }) {
  const { tokens: t } = useTheme();
  const palette: Record<ToneKey, { bg: string; fg: string; border: string }> = {
    primary: { bg: t.primaryContainer, fg: t.onPrimaryContainer, border: t.primary },
    tertiary: { bg: t.tertiaryContainer, fg: t.onTertiaryContainer, border: t.tertiary },
    info: { bg: t.infoContainer, fg: t.onInfoContainer, border: t.info },
    secondary: { bg: t.secondaryContainer, fg: t.onSecondaryContainer, border: t.secondary },
  };
  const p = palette[tone];
  return (
    <View style={{ flex: 1, borderRadius: 16, backgroundColor: p.bg, borderWidth: 1, borderColor: p.border, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center', gap: 2 }}>
      <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 17, color: p.fg }}>{formatGrams(value, 0)}</Text>
      <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10, color: p.fg, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</Text>
    </View>
  );
}

export default function NutritionScreen() {
  const { user } = useAuth(); const { tokens: t, radius } = useTheme(); const router = useRouter();
  const { entitlements, loading: entitlementsLoading, refresh: refreshEntitlements } = useEntitlements();
  const [loading, setLoading] = useState(true); const [diet, setDiet] = useState<DietData | null>(null); const [logs, setLogs] = useState<DietLogEntry[]>([]);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null); const [savingMeal, setSavingMeal] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const today = isoToday();

  const load = useCallback(async (showSpinner = true) => {
    if (!user) return; if (showSpinner) setLoading(true);
    setError(null);
    const [dietResult, logResult] = await Promise.all([loadMyDiet(user.id), loadMyDietLogs(60)]);
    setDiet(dietResult); setLogs(logResult);
    const days = dietResult.days ?? [];
    if (days.length) {
      setSelectedDayId((prev) => {
        if (prev && days.some((d) => d.id === prev)) return prev;
        const weekday = new Date().getDay();
        return (days.find((d) => d.weekday === weekday) ?? days[0]).id;
      });
    } else setSelectedDayId(null);
    await refreshEntitlements().catch(() => undefined);
    setLoading(false);
  }, [user, refreshEntitlements]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const selectedDay = useMemo(() => diet?.days?.find((d) => d.id === selectedDayId) ?? diet?.days?.[0] ?? null, [diet, selectedDayId]);
  const totals: NutritionTotals = useMemo(() => selectedDay ? sumNutrition(selectedDay.meals.flatMap((m) => m.items)) : { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 }, [selectedDay]);
  const distribution = macroDistribution(totals);
  const doneLogByMeal = useMemo(() => new Set(logs.filter((l) => l.meal_date === today).map((l) => l.meal_id)), [logs, today]);

  const toggleMeal = async (meal: DietMeal) => {
    if (!user || !diet?.assignment || savingMeal) return;
    const done = doneLogByMeal.has(meal.id);
    setSavingMeal(meal.id); setError(null);
    const failure = await setMealDone({ userId: user.id, assignmentId: diet.assignment.id, mealId: meal.id, completed: !done });
    if (failure) setError('Não foi possível registrar a refeição agora. Verifique sua conexão e tente novamente.');
    else { const nextLogs = await loadMyDietLogs(60); setLogs(nextLogs); }
    setSavingMeal(null);
  };

  const featureAllowed = entitlements ? canUseFeature(entitlements, 'nutrition') : true;
  const locked = !entitlementsLoading && (Boolean(diet?.locked) || !featureAllowed);
  const nutritionist = diet?.nutritionist ?? null;
  const councilLine = nutritionist ? [nutritionist.council, nutritionist.professional_registration, nutritionist.registration_uf].filter(Boolean).join(' ') : '';
  const days = diet?.days ?? [];
  const hasPlan = Boolean(diet?.has_diet && diet?.plan && diet?.assignment);

  return (
    <Screen>
      <Header title="Nutrição" subtitle={hasPlan ? 'Sua dieta, refeições e acompanhamento' : 'Acompanhamento nutricional profissional'} right={<IconButton icon="refresh-outline" label="Atualizar dieta" onPress={() => void load(false)} />} />
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}

      {loading ? (
        <>
          <Skeleton height={132} radius={radius.lg} />
          <Skeleton height={56} radius={radius.lg} />
          <Skeleton height={110} radius={radius.lg} />
          <Skeleton height={260} radius={radius.lg} />
        </>
      ) : locked ? (
        <Card>
          <EmptyState icon="lock-closed-outline" title="Nutrição disponível em um plano" description={entitlements?.enforced ? 'Seu plano atual não inclui a área de Nutrição. Assine um plano com nutrição para ver sua dieta, fotos das refeições e registrar o que já comeu.' : 'A área de Nutrição está indisponível no momento. Fale com a administração ou veja os planos disponíveis.'} action={<Button title="Ver planos" icon="card-outline" onPress={() => router.push('/assinatura')} />} />
        </Card>
      ) : !hasPlan ? (
        <Card>
          <EmptyState icon="restaurant-outline" title="Nenhuma dieta publicada ainda" description="Quando sua nutricionista publicar seu plano alimentar, ele aparece aqui com fotos dos alimentos, porções, orientações e histórico de refeições realizadas." />
        </Card>
      ) : diet?.plan && diet.assignment ? (
        <>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 11 }}>
              <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="restaurant" size={23} color={t.onPrimaryContainer} /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 21, lineHeight: 25, color: t.textPrimary }}>{diet.plan.name}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>{diet.plan.objective || 'Plano alimentar personalizado'}</Text>
              </View>
              {diet.version ? <Badge label={`v${diet.version.version_no}`} tone="primary" /> : null}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Badge label={diet.plan.start_date ? `Início ${formatDate(diet.plan.start_date)}` : 'Início livre'} tone="info" />
              <Badge label={diet.plan.end_date ? `Até ${formatDate(diet.plan.end_date)}` : 'Sem data final'} tone="neutral" />
              {diet.assignment.status !== 'active' ? <Badge label={diet.assignment.status === 'paused' ? 'Dieta pausada' : 'Dieta concluída'} tone="warning" /> : null}
            </View>
            {diet.plan.description ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>{diet.plan.description}</Text> : null}
            <View style={{ borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <Avatar name={nutritionist?.full_name ?? 'Nutricionista'} path={nutritionist?.avatar_path ?? null} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>{nutritionist?.full_name ?? 'Equipe LIMOVE'}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textSecondary }}>{nutritionist ? 'Nutricionista responsável' : 'Prescrição da equipe'}{councilLine ? ` · ${councilLine}` : ''}</Text>
                {nutritionist?.specialty ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>{nutritionist.specialty}</Text> : null}
              </View>
              {nutritionist?.phone ? <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: t.surfaceVariant, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="call-outline" size={18} color={t.primary} /></View> : null}
            </View>
          </Card>

          {days.length === 0 ? (
            <Card><EmptyState icon="calendar-outline" title="Dieta sem dias cadastrados" description="A nutricionista ainda está montando os dias e refeições desta dieta." /></Card>
          ) : (
            <>
              <View style={{ gap: 8 }}>
                <SectionTitle title="Dias do plano" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
                  {days.map((day) => {
                    const active = day.id === selectedDay?.id;
                    return (
                      <Pressable key={day.id} onPress={() => setSelectedDayId(day.id)} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={`Ver ${day.label}`} style={{ paddingHorizontal: 15, paddingVertical: 10, borderRadius: 999, backgroundColor: active ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: active ? t.primary : t.border }}>
                        <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13, color: active ? t.onPrimary : t.textSecondary }}>{day.label}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {selectedDay ? (
                <>
                  <Card style={{ gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>Resumo de {selectedDay.label}</Text>
                        <Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 30, color: t.textPrimary, letterSpacing: -0.8 }}>{formatKcal(totals.calories_kcal)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <Badge label={`${distribution.protein}% P · ${distribution.carbs}% C · ${distribution.fat}% G`} tone="neutral" />
                        {totals.fiber_g > 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>Fibras {formatGrams(totals.fiber_g)}</Text> : null}
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <MacroBox label="Proteínas" value={totals.protein_g} tone="info" />
                      <MacroBox label="Carboidratos" value={totals.carbs_g} tone="tertiary" />
                      <MacroBox label="Gorduras" value={totals.fat_g} tone="primary" />
                    </View>
                    {selectedDay.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, lineHeight: 18 }}>{selectedDay.notes}</Text> : null}
                  </Card>

                  {selectedDay.meals.length === 0 ? <Card><EmptyState icon="restaurant-outline" title="Nenhuma refeição neste dia" description="Escolha outro dia ou aguarde a atualização da nutricionista." /></Card> : selectedDay.meals.map((meal) => {
                    const presentation = mealPresentation(meal);
                    const macroTotals = sumNutrition(meal.items);
                    const done = doneLogByMeal.has(meal.id);
                    const mealPhoto = mediaUrl('nutrition-media', meal.photo_path);
                    const palette: Record<ToneKey, { bg: string; fg: string; border: string }> = {
                      primary: { bg: t.primaryContainer, fg: t.onPrimaryContainer, border: t.primary },
                      tertiary: { bg: t.tertiaryContainer, fg: t.onTertiaryContainer, border: t.tertiary },
                      info: { bg: t.infoContainer, fg: t.onInfoContainer, border: t.info },
                      secondary: { bg: t.secondaryContainer, fg: t.onSecondaryContainer, border: t.secondary },
                    };
                    const tone = palette[presentation.tone];
                    return (
                      <Card key={meal.id} style={{ padding: 0, overflow: 'hidden' }}>
                        {mealPhoto ? <Image source={{ uri: mealPhoto }} style={{ width: '100%', height: 170 }} resizeMode="cover" accessibilityLabel={`Foto de ${meal.name}`} /> : null}
                        <View style={{ padding: 16, gap: 12 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: tone.bg, borderWidth: 1, borderColor: tone.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={presentation.icon} size={21} color={tone.fg} /></View>
                            <View style={{ flex: 1, gap: 2 }}>
                              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>{meal.name}</Text>
                              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{meal.time_label ? `${meal.time_label} · ` : ''}{formatKcal(macroTotals.calories_kcal)} · P {formatGrams(macroTotals.protein_g)} · C {formatGrams(macroTotals.carbs_g)} · G {formatGrams(macroTotals.fat_g)}</Text>
                            </View>
                            {done ? <Badge label="Realizada" tone="success" /> : null}
                          </View>

                          {meal.instructions ? (
                            <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 11, borderLeftWidth: 3, borderLeftColor: tone.border, gap: 3 }}>
                              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Orientação</Text>
                              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>{meal.instructions}</Text>
                            </View>
                          ) : null}

                          {meal.items.length === 0 ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textMuted }}>Nenhum alimento cadastrado nesta refeição.</Text> : (
                            <View style={{ gap: 12 }}>
                              {meal.items.map((item) => <ItemRow key={item.id} item={item} />)}
                            </View>
                          )}

                          {meal.notes ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted }}>Observação: {meal.notes}</Text> : null}

                          <Button title={done ? 'Realizada hoje — desmarcar' : 'Marcar refeição como realizada'} variant={done ? 'secondary' : 'primary'} icon={done ? 'checkmark-circle' : 'ellipse-outline'} loading={savingMeal === meal.id} onPress={() => void toggleMeal(meal)} full />
                        </View>
                      </Card>
                    );
                  })}
                </>
              ) : null}
            </>
          )}

          <View style={{ gap: 10 }}>
            <SectionTitle title="Histórico de refeições" />
            {logs.length === 0 ? (
              <Card><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Você ainda não marcou refeições como realizadas. Ao marcar, o registro aparece aqui e sua nutricionista acompanha a adesão.</Text></Card>
            ) : logs.slice(0, 12).map((log) => (
              <Card key={log.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 }}>
                <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: t.successContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={19} color={t.onSuccessContainer} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>{log.meal_name}</Text>
                  <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{log.day_label} · {formatDateTime(log.completed_at)}</Text>
                </View>
              </Card>
            ))}
          </View>

          <View style={{ backgroundColor: t.surfaceVariant, borderRadius: radius.md, padding: 12, flexDirection: 'row', gap: 9 }}>
            <Ionicons name="shield-checkmark-outline" size={18} color={t.primary} />
            <Text style={{ flex: 1, fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary }}>A dieta é prescrita pela nutricionista. Você pode marcar refeições como realizadas e consultar o histórico, mas não alterar o plano alimentar.</Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}
