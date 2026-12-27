import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { Card, EmptyState, Header, Screen, Skeleton } from '@/components/ui';
import { formatDateTime } from '@vetor/core';
import { supabase } from '@/lib/supabase';

interface Notification { id: string; type: string; title: string; body: string | null; read_at: string | null; created_at: string; }
export default function NotificationsScreen() {
  const { user } = useAuth(); const { tokens: t } = useTheme(); const router = useRouter();
  const [rows, setRows] = useState<Notification[]>([]); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { if (!user) return; const { data } = await supabase.from('notifications').select('id, type, title, body, read_at, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(60); setRows((data ?? []) as Notification[]); setLoading(false); }, [user]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const markRead = async (n: Notification) => { if (!n.read_at) { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id); setRows((prev) => prev.map((x) => x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)); } if (n.type === 'program_update') router.push('/(tabs)/treino'); };
  const markAll = async () => { if (!user) return; await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null); await load(); };
  return (
    <Screen>
      <Header title="Notificações" subtitle="Atualizações de treino, conquistas e desafios" onBack={() => router.back()} right={<Pressable onPress={() => void markAll()} hitSlop={8}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12.5, color: t.primary }}>Marcar lidas</Text></Pressable>} />
      {loading ? <View style={{ gap: 10 }}>{[1, 2, 3].map((i) => <Skeleton key={i} height={76} radius={18} />)}</View> : rows.length === 0 ? <Card><EmptyState icon="notifications-off-outline" title="Tudo em dia" description="Você não tem notificações no momento. Avisaremos sobre novas versões de treino, conquistas e desafios." /></Card> : (
        <View style={{ gap: 8 }}>{rows.map((n) => (
          <Pressable key={n.id} onPress={() => void markRead(n)} style={{ flexDirection: 'row', gap: 11, padding: 13, borderRadius: 18, backgroundColor: n.read_at ? t.cardBackground : t.primaryContainer, borderWidth: 1, borderColor: n.read_at ? t.cardBorder : t.primary }}>
            <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: n.read_at ? t.surfaceVariant : t.surfaceElevated, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={n.type === 'achievement' ? 'trophy-outline' : n.type === 'program_update' ? 'sparkles-outline' : n.type === 'challenge' ? 'flag-outline' : 'notifications-outline'} size={19} color={n.read_at ? t.primary : t.onPrimaryContainer} /></View>
            <View style={{ flex: 1, gap: 2 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: n.read_at ? t.textPrimary : t.onPrimaryContainer }}>{n.title}</Text>{n.body ? <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 13, lineHeight: 18, color: n.read_at ? t.textSecondary : t.onPrimaryContainer }}>{n.body}</Text> : null}<Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 11, color: n.read_at ? t.textMuted : t.onPrimaryContainer, opacity: 0.8 }}>{formatDateTime(n.created_at)}</Text></View>
            {!n.read_at ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.primary, marginTop: 5 }} /> : null}
          </Pressable>
        ))}</View>
      )}
    </Screen>
  );
}
