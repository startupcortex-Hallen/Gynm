import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Field, Header, IconButton, Input, Screen, SectionTitle, Skeleton } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { formatDate, formatDateTime, formatTrainingCode, isoToday, uuid } from '@/lib/helpers';

interface CodeRow { id: string; assignment_id: string; program_id: string; program_name: string; student_id: string | null; student_name: string | null; code_prefix: string; note: string | null; status: string; max_redemptions: number; redemption_count: number; expires_at: string | null; revoked_at: string | null; created_at: string; created_by: string | null; recipient_name?: string | null; recipient_phone?: string | null; }
interface PendingRow { id: string; program_id: string; program_version_id: string; student_id: string | null; status: string; start_date: string | null; end_date: string | null; assigned_at: string; program: { name: string } | null; student: { full_name: string; email: string | null; phone: string | null } | null; }
interface ProgramOption { id: string; name: string; current_version_id: string | null; versions: Array<{ id: string; version_no: number; status: string; duration_weeks: number }>; }
interface Person { id: string; full_name: string; email: string | null; phone: string | null; }
interface Generated { code: string; program: string; expiresAt: string | null; studentName: string | null; recipientName: string; recipientPhone: string; }

const CODE_STATUS: Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' | 'error' }> = {
  ativo: { label: 'Ativo', tone: 'success' }, resgatado: { label: 'Resgatado', tone: 'info' }, expirado: { label: 'Expirado', tone: 'warning' }, revogado: { label: 'Revogado', tone: 'neutral' }, cancelado: { label: 'Cancelado', tone: 'neutral' },
};

function errMsg(e: unknown, fallback: string): string {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return e instanceof Error ? e.message : fallback;
}

function ModalShell({ visible, title, subtitle, onClose, children, footer }: { visible: boolean; title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }) {
  const { tokens: t, radius, space } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: t.background, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '92%', borderWidth: 1, borderColor: t.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: t.divider }}>
            <View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>{title}</Text>{subtitle ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, lineHeight: 18, color: t.textSecondary, marginTop: 2 }}>{subtitle}</Text> : null}</View>
            <IconButton icon="close" label="Fechar" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>{children}</ScrollView>
          {footer ? <View style={{ padding: space.lg, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.divider }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

export default function CodesScreen() {
  const { user, permissions } = useAuth(); const { tokens: t, space, radius } = useTheme();
  const canManage = permissions?.can_manage_codes === true;
  const [loading, setLoading] = useState(true); const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [codes, setCodes] = useState<CodeRow[]>([]); const [pending, setPending] = useState<PendingRow[]>([]); const [programs, setPrograms] = useState<ProgramOption[]>([]); const [students, setStudents] = useState<Person[]>([]);

  const [createOpen, setCreateOpen] = useState(false); const [bound, setBound] = useState<PendingRow | null>(null);
  const [programId, setProgramId] = useState(''); const [versionId, setVersionId] = useState(''); const [studentId, setStudentId] = useState('');
  const [recipientName, setRecipientName] = useState(''); const [recipientPhone, setRecipientPhone] = useState('');
  const [expiryDays, setExpiryDays] = useState('30'); const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [generated, setGenerated] = useState<Generated | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; confirmLabel: string; action: () => void } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(async () => {
    if (!user) return; setError(null);
    try {
      const [codesRes, pendingRes, programsRes, studentsRes] = await Promise.all([
        canManage ? supabase.rpc('admin_list_training_codes') : Promise.resolve({ data: [], error: null }),
        supabase.from('training_assignments').select('id, program_id, program_version_id, student_id, status, start_date, end_date, assigned_at, program:workout_programs!training_assignments_program_id_fkey(name), student:profiles!training_assignments_student_id_fkey(full_name, email, phone)').eq('status', 'pending').order('assigned_at', { ascending: false }),
        supabase.from('workout_programs').select('id, name, current_version_id, versions:workout_program_versions!workout_program_versions_program_id_fkey(id, version_no, status, duration_weeks)').neq('status', 'archived').order('name'),
        supabase.from('coach_students').select('student_id, student:profiles!coach_students_student_id_fkey(id, full_name, email, phone)').eq('coach_id', user.id),
      ]);
      if (codesRes.error) throw codesRes.error; if (pendingRes.error) throw pendingRes.error; if (programsRes.error) throw programsRes.error; if (studentsRes.error) throw studentsRes.error;
      setCodes((codesRes.data ?? []) as CodeRow[]);
      setPending((pendingRes.data ?? []) as unknown as PendingRow[]);
      setPrograms((programsRes.data ?? []) as unknown as ProgramOption[]);
      setStudents(((studentsRes.data ?? []) as unknown as Array<{ student: Person | null }>).map((r) => r.student).filter((p): p is Person => Boolean(p)));
    } catch (e) { setError(errMsg(e, 'Não foi possível carregar os códigos.')); }
    finally { setLoading(false); }
  }, [user, canManage]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const eligiblePrograms = useMemo(() => programs.filter((p) => (p.versions ?? []).some((v) => v.status === 'published')), [programs]);
  const selectedProgram = useMemo(() => eligiblePrograms.find((p) => p.id === programId), [eligiblePrograms, programId]);
  const publishedVersions = useMemo(() => (selectedProgram?.versions ?? []).filter((v) => v.status === 'published').sort((a, b) => b.version_no - a.version_no), [selectedProgram]);

  const resetForm = () => { setProgramId(''); setVersionId(''); setStudentId(''); setRecipientName(''); setRecipientPhone(''); setExpiryDays('30'); setNote(''); setFormError(null); };

  const openNew = () => { setBound(null); resetForm(); setCreateOpen(true); };

  const openForPending = (row: PendingRow) => {
    setBound(row); setFormError(null); setProgramId(row.program_id); setVersionId(row.program_version_id); setStudentId(row.student_id ?? '');
    setRecipientName(row.student?.full_name ?? ''); setRecipientPhone(row.student?.phone ?? ''); setExpiryDays('30'); setNote(''); setCreateOpen(true);
  };

  const chooseProgram = (pid: string) => {
    const p = eligiblePrograms.find((x) => x.id === pid); const v = p?.versions.filter((x) => x.status === 'published').sort((a, b) => b.version_no - a.version_no)[0];
    setProgramId(pid); setVersionId(v?.id ?? '');
  };
  const chooseStudent = (sid: string) => {
    setStudentId(sid); const s = students.find((x) => x.id === sid);
    if (s) { setRecipientName(s.full_name ?? ''); setRecipientPhone(s.phone ?? ''); } else if (!bound) { setRecipientName(''); setRecipientPhone(''); }
  };

  const generate = async () => {
    setFormError(null); setBusy(true);
    try {
      const name = recipientName.trim(); const phone = recipientPhone.trim(); const digits = phone.replace(/\D/g, '');
      if (name.length < 3) throw new Error('Informe o nome do aluno que vai receber o código.');
      if (digits.length < 10 || digits.length > 13) throw new Error('Informe o número do aluno com DDD (ex.: 11 99999-9999).');
      let assignmentId = bound?.id ?? ''; let programName = bound?.program?.name ?? ''; let studentName = bound?.student?.full_name ?? null;
      if (!assignmentId) {
        if (!programId || !versionId) throw new Error('Selecione um treino com versão publicada.');
        const newId = uuid();
        const { error: ae } = await supabase.from('training_assignments').insert({ id: newId, program_id: programId, program_version_id: versionId, student_id: studentId || null, created_by: user?.id ?? null, status: 'pending', update_policy: 'confirm', start_date: isoToday(), end_date: null, notes: note.trim() || null });
        if (ae) throw ae;
        assignmentId = newId; programName = eligiblePrograms.find((p) => p.id === programId)?.name ?? 'Treino'; studentName = students.find((s) => s.id === studentId)?.full_name ?? null;
      }
      const days = Number(expiryDays); let expiresAt: string | null = null;
      if (Number.isFinite(days) && days > 0) { const d = new Date(); d.setDate(d.getDate() + Math.min(365, Math.floor(days))); expiresAt = d.toISOString(); }
      const noteText = note.trim() || null;
      let result = await supabase.rpc('create_training_code', { p_assignment_id: assignmentId, p_expires_at: expiresAt, p_note: noteText, p_recipient_name: name, p_recipient_phone: phone });
      if (result.error && /could not find the function|schema cache/i.test(result.error.message)) result = await supabase.rpc('create_training_code', { p_assignment_id: assignmentId, p_expires_at: expiresAt, p_note: [noteText, `Destinatário: ${name} · ${phone}`].filter(Boolean).join(' · ') });
      if (result.error) throw result.error;
      const raw = result.data as unknown; const row = (Array.isArray(raw) ? raw[0] : raw) as { code_id?: string; code?: string; expires_at?: string | null } | null;
      if (!row?.code) throw new Error('O servidor não retornou o código gerado.');
      setCreateOpen(false);
      setGenerated({ code: row.code, program: programName, expiresAt: row.expires_at ?? expiresAt, studentName, recipientName: name, recipientPhone: phone });
      await load();
    } catch (e) { setFormError(errMsg(e, 'Não foi possível gerar o código.')); }
    finally { setBusy(false); }
  };

  const revokeCode = (row: CodeRow) => setConfirm({ title: 'Revogar código', message: `O código final ${row.code_prefix} do treino "${row.program_name}" deixará de funcionar. O aluno não conseguirá mais resgatá-lo.`, confirmLabel: 'Revogar', action: () => { setConfirm(null); setActionBusy(true); void (async () => { try { const { error: e } = await supabase.rpc('revoke_training_code', { p_code_id: row.id }); if (e) throw e; setNotice({ tone: 'success', text: 'Código revogado. Não poderá mais ser resgatado.' }); await load(); } catch (e) { setNotice({ tone: 'error', text: errMsg(e, 'Não foi possível revogar o código.') }); } finally { setActionBusy(false); } })(); } });

  const cancelPending = (row: PendingRow) => setConfirm({ title: 'Cancelar atribuição pendente', message: `A atribuição do treino "${row.program?.name ?? 'Treino'}" aguardando resgate será cancelada e os códigos vinculados a ela serão revogados.`, confirmLabel: 'Cancelar atribuição', action: () => { setConfirm(null); setActionBusy(true); void (async () => { try { const { error: e } = await supabase.rpc('revoke_training_assignment', { p_assignment_id: row.id, p_reason: 'Atribuição pendente cancelada antes do resgate.' }); if (e) throw e; setNotice({ tone: 'success', text: 'Atribuição pendente cancelada e códigos revogados.' }); await load(); } catch (e) { setNotice({ tone: 'error', text: errMsg(e, 'Não foi possível cancelar a atribuição.') }); } finally { setActionBusy(false); } })(); } });

  const deliveryMessage = generated ? `Olá, ${generated.recipientName || 'aluno'}! Seu treino "${generated.program}" está pronto no app LIMOVE.\n\n1) Entre ou crie sua conta com e-mail e senha.\n2) Abra "Tenho um código de treino" e informe:\nNome: ${generated.recipientName}\nNúmero: ${generated.recipientPhone}\nCódigo: ${formatTrainingCode(generated.code)}\n\nO treino fica salvo no seu celular para usar offline na academia.${generated.expiresAt ? `\nCódigo válido até ${formatDateTime(generated.expiresAt)}.` : ''}` : '';

  const shareMessage = async () => {
    if (!generated) return;
    const message = deliveryMessage;
    try {
      if (Platform.OS === 'web') {
        const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { share?: (d: { title?: string; text?: string }) => Promise<void>; clipboard?: { writeText: (s: string) => Promise<void> } }) : null;
        if (nav?.share) { await nav.share({ title: 'Código de treino LIMOVE', text: message }); return; }
        if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(message); setNotice({ tone: 'success', text: 'Mensagem copiada para a área de transferência.' }); return; }
        setNotice({ tone: 'info', text: 'Copie o código e envie ao aluno.' }); return;
      }
      await Share.share({ message });
    } catch {
      try { const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { clipboard?: { writeText: (s: string) => Promise<void> } }) : null; await nav?.clipboard?.writeText(message); setNotice({ tone: 'success', text: 'Mensagem copiada para a área de transferência.' }); } catch { setNotice({ tone: 'info', text: 'Copie o código e envie ao aluno.' }); }
    }
  };

  const activeCount = codes.filter((c) => c.status === 'ativo').length; const redeemedCount = codes.filter((c) => c.status === 'resgatado').length;

  return (
    <Screen>
      <Header title="Códigos de acesso" subtitle="Gere o treino, entregue o código e o aluno resgata no app" right={<IconButton icon="refresh-outline" label="Atualizar códigos" onPress={() => void load()} />} />
      {!canManage ? <AlertBanner tone="warning">Você não tem permissão para gerar ou revogar códigos. Fale com a proprietária para liberar a permissão "Gerenciar códigos".</AlertBanner> : null}
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
      {notice ? <AlertBanner tone={notice.tone}>{notice.text}</AlertBanner> : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="ticket-outline" size={20} color={t.primary} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{loading ? '—' : activeCount}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Ativos</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="checkmark-circle-outline" size={20} color={t.success} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{loading ? '—' : redeemedCount}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Resgatados</Text></Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}><Ionicons name="time-outline" size={20} color={t.warning} /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 24, color: t.textPrimary }}>{loading ? '—' : pending.length}</Text><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 10.5, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 }}>Pendentes</Text></Card>
      </View>

      {canManage ? <Button title="Atribuir e gerar código" icon="key-outline" full onPress={openNew} disabled={eligiblePrograms.length === 0} /> : null}
      {canManage && eligiblePrograms.length === 0 && !loading ? <AlertBanner tone="info">Nenhum treino com versão publicada disponível. Crie ou publique uma versão em Treinos antes de gerar códigos.</AlertBanner> : null}

      {pending.length > 0 ? (
        <>
          <SectionTitle title="Aguardando resgate" />
          {pending.map((a) => (
            <Card key={a.id} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }} numberOfLines={1}>{a.program?.name ?? 'Treino'}</Text>
                  <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }}>{a.student ? `Vinculado a ${a.student.full_name} (${a.student.email ?? 'sem e-mail'})` : 'Liberado para o primeiro aluno que resgatar'}</Text>
                  <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11.5, color: t.textMuted, marginTop: 2 }}>Criado em {formatDateTime(a.assigned_at)}{a.end_date ? ` · válido até ${formatDate(a.end_date)}` : ''}</Text>
                </View>
                <Badge label="Aguardando resgate" tone="warning" />
              </View>
              {canManage ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Gerar código" icon="key-outline" small onPress={() => openForPending(a)} />
                  <Button title="Cancelar" icon="ban-outline" small variant="ghost" disabled={actionBusy} onPress={() => cancelPending(a)} />
                </View>
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle title="Códigos gerados" />
      {loading ? <><Skeleton height={92} radius={radius.lg} /><Skeleton height={92} radius={radius.lg} /></> : codes.length === 0 ? (
        <Card><EmptyState icon="key-outline" title="Nenhum código gerado" description={canManage ? 'Selecione um treino publicado, informe nome e número do aluno e entregue o código. Por segurança o código completo aparece apenas uma vez.' : 'Quando você gerar códigos de acesso, eles aparecem aqui.'} action={canManage && eligiblePrograms.length > 0 ? <Button title="Gerar primeiro código" icon="key-outline" small onPress={openNew} /> : undefined} /></Card>
      ) : codes.map((c) => {
        const st = CODE_STATUS[c.status] ?? { label: c.status, tone: 'neutral' as const };
        const isActive = c.status === 'ativo';
        return (
          <Card key={c.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }} numberOfLines={1}>{c.program_name}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, marginTop: 2 }} numberOfLines={1}>{c.student_name || c.recipient_name || 'Qualquer aluno (a definir no resgate)'}{c.recipient_phone ? ` · ${c.recipient_phone}` : ''}</Text>
              </View>
              <Badge label={st.label} tone={st.tone} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.surfaceVariant, borderRadius: radius.sm, paddingHorizontal: 9, paddingVertical: 4, borderWidth: 1, borderColor: t.border }}><Ionicons name="key-outline" size={13} color={t.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.textPrimary }}>Final {c.code_prefix}</Text></View>
              <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11.5, color: t.textMuted }}>Criado em {formatDateTime(c.created_at)}{c.expires_at ? ` · expira em ${formatDate(c.expires_at)}` : ' · sem validade'}</Text>
            </View>
            {c.note ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>Nota: {c.note}</Text> : null}
            {canManage && isActive ? <Button title="Revogar código" icon="ban-outline" variant="ghost" small disabled={actionBusy} onPress={() => revokeCode(c)} /> : null}
          </Card>
        );
      })}

      <ModalShell visible={createOpen} title={bound ? 'Gerar código para atribuição' : 'Atribuir e gerar código'} subtitle="O código completo é exibido apenas uma vez. O servidor guarda somente um hash." onClose={() => { if (!busy) setCreateOpen(false); }}
        footer={<View style={{ gap: 8 }}>{formError ? <AlertBanner tone="error">{formError}</AlertBanner> : null}<Button title="Gerar código" icon="key-outline" full loading={busy} disabled={busy} onPress={() => void generate()} /></View>}>
        {!bound ? (
          <>
            <Field label="Treino publicado" hint={eligiblePrograms.length === 0 ? 'Publique uma versão do treino antes.' : 'Somente treinos com versão publicada podem ser atribuídos.'}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {eligiblePrograms.map((p) => (
                  <Pressable key={p.id} onPress={() => chooseProgram(p.id)} accessibilityRole="button" accessibilityState={{ selected: programId === p.id }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: programId === p.id ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: programId === p.id ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: programId === p.id ? t.onPrimary : t.textPrimary }}>{p.name}</Text></Pressable>
                ))}
              </View>
            </Field>
            {publishedVersions.length > 1 ? (
              <Field label="Versão publicada">
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {publishedVersions.map((v) => <Pressable key={v.id} onPress={() => setVersionId(v.id)} accessibilityRole="button" accessibilityState={{ selected: versionId === v.id }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: versionId === v.id ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: versionId === v.id ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: versionId === v.id ? t.onPrimary : t.textPrimary }}>v{v.version_no} · {v.duration_weeks} sem.</Text></Pressable>)}
                </View>
              </Field>
            ) : null}
            <Field label="Vincular ao aluno (opcional)" hint="Se escolher um aluno vinculado, ele será o único a resgatar o código. Sem aluno, vale para o primeiro que resgatar.">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Pressable onPress={() => chooseStudent('')} accessibilityRole="button" accessibilityState={{ selected: studentId === '' }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: studentId === '' ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: studentId === '' ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: studentId === '' ? t.onPrimary : t.textPrimary }}>Qualquer aluno</Text></Pressable>
                {students.map((s) => <Pressable key={s.id} onPress={() => chooseStudent(s.id)} accessibilityRole="button" accessibilityState={{ selected: studentId === s.id }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: studentId === s.id ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: studentId === s.id ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: studentId === s.id ? t.onPrimary : t.textPrimary }}>{s.full_name}</Text></Pressable>)}
              </View>
            </Field>
          </>
        ) : <AlertBanner tone="info">{`Atribuição pendente do treino "${bound.program?.name ?? 'Treino'}"${bound.student ? ` vinculada a ${bound.student.full_name}` : ''}. O código gerado libera exatamente esta atribuição.`}</AlertBanner>}
        <Field label="Nome do aluno que vai receber o código"><Input value={recipientName} onChangeText={setRecipientName} placeholder="Nome e sobrenome" autoCapitalize="words" /></Field>
        <Field label="Número do aluno (com DDD)" hint="O aluno precisará informar o mesmo nome e número ao resgatar."><Input value={recipientPhone} onChangeText={setRecipientPhone} placeholder="Ex.: 11 99999-9999" keyboardType="phone-pad" /></Field>
        <Field label="Validade do código">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[['7', '7 dias'], ['15', '15 dias'], ['30', '30 dias'], ['90', '90 dias'], ['0', 'Sem validade']].map(([value, label]) => (
              <Pressable key={value} onPress={() => setExpiryDays(value)} accessibilityRole="button" accessibilityState={{ selected: expiryDays === value }} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: expiryDays === value ? t.primary : t.surfaceVariant, borderWidth: 1, borderColor: expiryDays === value ? t.primary : t.border }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: expiryDays === value ? t.onPrimary : t.textPrimary }}>{label}</Text></Pressable>
            ))}
          </View>
        </Field>
        <Field label="Nota interna (opcional)"><Input value={note} onChangeText={setNote} placeholder="Ex.: aluno iniciando na próxima segunda" /></Field>
      </ModalShell>

      <ModalShell visible={generated !== null} title="Código gerado" subtitle="Copie ou compartilhe a mensagem de entrega com o aluno agora. Por segurança, o código completo não será exibido novamente." onClose={() => setGenerated(null)}
        footer={<View style={{ gap: 8 }}><Button title="Compartilhar mensagem de entrega" icon="share-outline" full onPress={() => void shareMessage()} /><Button title="Concluir" variant="secondary" full onPress={() => setGenerated(null)} /></View>}>
        {generated ? (
          <>
            <Card variant="variant" style={{ alignItems: 'center', gap: 6 }}>
              <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 11, letterSpacing: 1, color: t.textMuted, textTransform: 'uppercase' }}>Código de acesso</Text>
              <Text selectable style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 27, letterSpacing: 1.5, color: t.textPrimary, textAlign: 'center' }}>{formatTrainingCode(generated.code)}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, textAlign: 'center' }}>Treino: {generated.program}</Text>
              {generated.expiresAt ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>Válido até {formatDateTime(generated.expiresAt)}</Text> : <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>Sem data de validade</Text>}
            </Card>
            <AlertBanner tone="info">O aluno deve entrar no app LIMOVE com e-mail e senha, abrir "Tenho um código de treino" e informar nome, número e este código.</AlertBanner>
          </>
        ) : null}
      </ModalShell>

      {confirm ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setConfirm(null)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: space.xl }}>
            <View style={{ backgroundColor: t.background, borderRadius: radius.xl, borderWidth: 1, borderColor: t.border, padding: space.lg, gap: 10 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>{confirm.title}</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>{confirm.message}</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Button title="Voltar" variant="secondary" small style={{ flex: 1 }} onPress={() => setConfirm(null)} />
                <Button title={confirm.confirmLabel} variant="danger" small style={{ flex: 1 }} onPress={confirm.action} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}
