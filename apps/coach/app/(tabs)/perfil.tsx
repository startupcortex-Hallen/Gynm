import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Badge, Button, Card, Header, IconButton, Screen, SectionTitle } from '@/components/ui';
import { councilLabel, formatDate } from '@/lib/helpers';
import { PERMISSION_LABELS } from '@vetor/core';

const VERIFICATION: Record<string, { label: string; tone: 'success' | 'warning' | 'error' | 'neutral' }> = {
  verified: { label: 'Verificado', tone: 'success' }, pending: { label: 'Aguardando verificação', tone: 'warning' }, rejected: { label: 'Recusado', tone: 'error' }, suspended: { label: 'Suspenso', tone: 'error' },
};
const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  can_manage_students: 'Editar dados cadastrais básicos dos alunos vinculados',
  can_create_programs: 'Criar novos planejamentos de treino',
  can_edit_programs: 'Editar e publicar treinos criados por você',
  can_manage_codes: 'Gerar e revogar códigos de acesso e atribuições',
  can_view_progress: 'Ver avaliações, fases, metas e fotos dos alunos vinculados',
  can_manage_catalog: 'Gerenciar catálogo de exercícios e equipamentos',
  can_manage_community: 'Moderar a comunidade',
  can_view_reports: 'Consultar relatórios',
  can_manage_content: 'Gerenciar conteúdos',
  can_manage_challenges: 'Gerenciar desafios',
};

export default function ProfileScreen() {
  const { user, profile, permissions, coachProfile, canPrescribeTraining, signOut, refresh } = useAuth();
  const { tokens: t, space, radius } = useTheme(); const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false); const [busy, setBusy] = useState(false);

  const verification = coachProfile ? VERIFICATION[coachProfile.verification_status] ?? { label: coachProfile.verification_status, tone: 'neutral' as const } : null;
  const roleLabel = 'Personal trainer';

  const doSignOut = async () => {
    if (busy) return; setBusy(true);
    try { await signOut(); setConfirmOpen(false); router.replace('/login'); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <Header title="Perfil" subtitle={roleLabel} right={<IconButton icon="refresh-outline" label="Atualizar perfil" onPress={() => void refresh()} />} />

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={profile?.display_name || profile?.full_name} path={profile?.avatar_path} size={62} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 19, color: t.textPrimary }} numberOfLines={2}>{profile?.display_name || profile?.full_name || 'Personal trainer'}</Text>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }} numberOfLines={1}>{profile?.email ?? user?.email ?? ''}</Text>
            {profile?.phone ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textMuted, marginTop: 2 }}>{profile.phone}{profile.city ? ` · ${profile.city}` : ''}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Badge label="Personal trainer" tone="primary" />
          <Badge label={profile?.status === 'active' ? 'Conta ativa' : 'Conta inativa'} tone={profile?.status === 'active' ? 'success' : 'neutral'} />
          {canPrescribeTraining ? <Badge label="Pode prescrever treinos" tone="success" /> : <Badge label="Prescrição bloqueada" tone="warning" />}
        </View>
      </Card>

      <SectionTitle title="Registro profissional (CREF)" />
      <Card style={{ gap: 10 }}>
        {!coachProfile ? (
          <AlertBanner tone="warning">Registro CREF não cadastrado. A proprietária precisa cadastrar seu CREF e verificar o registro no painel de gestão para liberar a prescrição de treinos.</AlertBanner>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="ribbon-outline" size={22} color={t.onPrimaryContainer} /></View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 15, color: t.textPrimary }}>{councilLabel(coachProfile.council, coachProfile.professional_registration, coachProfile.registration_uf)}</Text>
                <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary }}>{coachProfile.council}{coachProfile.verified_at ? ` · verificado em ${formatDate(coachProfile.verified_at)}` : ''}</Text>
              </View>
              {verification ? <Badge label={verification.label} tone={verification.tone} /> : null}
            </View>
            {coachProfile.specialty ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Especialidade: {coachProfile.specialty}</Text> : null}
            {coachProfile.bio ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 19, color: t.textSecondary }}>{coachProfile.bio}</Text> : null}
            {coachProfile.verification_status === 'verified' ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, lineHeight: 17, color: t.textMuted }}>Os dados do registro são protegidos. Alterações no CREF só podem ser feitas pela proprietária.</Text> : <AlertBanner tone={coachProfile.verification_status === 'pending' ? 'warning' : 'error'}>{coachProfile.verification_status === 'pending' ? 'Seu registro aguarda verificação da proprietária. A publicação de treinos será liberada após a verificação.' : 'Regularize seu registro CREF com a proprietária.'}</AlertBanner>}
          </>
        )}
      </Card>

      <SectionTitle title="Permissões da conta" />
      <Card style={{ gap: 10 }}>
        {permissions ? Object.entries(PERMISSION_LABELS).map(([key, label]) => {
          const allowed = Boolean((permissions as unknown as Record<string, unknown>)[key]);
          return (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <Ionicons name={allowed ? 'checkmark-circle' : 'close-circle-outline'} size={19} color={allowed ? t.success : t.textMuted} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13.5, color: allowed ? t.textPrimary : t.textMuted }}>{label}</Text>
                {PERMISSION_DESCRIPTIONS[key] ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>{PERMISSION_DESCRIPTIONS[key]}</Text> : null}
              </View>
            </View>
          );
        }) : <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, color: t.textSecondary }}>Nenhuma permissão adicional registrada.</Text>}
        <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, lineHeight: 17, color: t.textMuted }}>As permissões são definidas pela proprietária no painel de gestão.</Text>
      </Card>

      <SectionTitle title="Aplicativo" />
      <Card style={{ gap: 10 }}>
        <Button title="Aparência e acessibilidade" icon="color-palette-outline" variant="secondary" full onPress={() => router.push('/aparencia')} />
        <Button title="Sair da conta" icon="log-out-outline" variant="danger" full onPress={() => setConfirmOpen(true)} />
      </Card>
      <Text style={{ textAlign: 'center', fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>LIMOVE Personal · v1.0.0</Text>

      {confirmOpen ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: space.xl }}>
            <View style={{ backgroundColor: t.background, borderRadius: radius.xl, borderWidth: 1, borderColor: t.border, padding: space.lg, gap: 10 }}>
              <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 18, color: t.textPrimary }}>Sair da conta</Text>
              <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13.5, lineHeight: 20, color: t.textSecondary }}>Você precisará entrar novamente com e-mail e senha para acessar o painel do personal.</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                <Button title="Voltar" variant="secondary" small style={{ flex: 1 }} onPress={() => setConfirmOpen(false)} />
                <Button title="Sair" variant="danger" small loading={busy} style={{ flex: 1 }} onPress={() => void doSignOut()} />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </Screen>
  );
}
