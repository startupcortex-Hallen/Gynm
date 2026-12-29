import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Header, Input, Screen } from '@/components/ui';
import { canUseFeature, formatDateTime, initials } from '@vetor/core';
import { supabase } from '@/lib/supabase';
import { useEntitlements } from '@/lib/use-entitlements';

interface Post { id: string; content: string; visibility: string; moderation_status: string; created_at: string; author_id: string; author?: { full_name: string } | null; likes?: Array<{ user_id: string }>; comments?: Array<{ id: string }>; achievement_id?: string | null; }
export default function CommunityScreen() {
  const { user, profile } = useAuth(); const { tokens: t, radius } = useTheme(); const router = useRouter();
  const { entitlements, loading: entitlementsLoading } = useEntitlements();
  const [posts, setPosts] = useState<Post[]>([]); const [enabled, setEnabled] = useState(true); const [content, setContent] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    const [pRes, sRes] = await Promise.all([supabase.from('posts').select('id, content, visibility, moderation_status, created_at, author_id, achievement_id, author:profiles!posts_author_id_fkey(full_name), likes:post_likes(user_id), comments:post_comments(id)').order('created_at', { ascending: false }).limit(60), supabase.from('app_settings').select('value').eq('key', 'community_enabled').maybeSingle()]);
    if (!pRes.error) setPosts((pRes.data ?? []) as unknown as Post[]); else setError('Não foi possível carregar a comunidade.'); if (sRes.data) setEnabled(Boolean(sRes.data.value)); setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const publish = async () => { if (!user) return; if (content.trim().length < 2) { setError('Escreva algo para publicar.'); return; } setBusy(true); setError(null); const { error: e } = await supabase.from('posts').insert({ author_id: user.id, content: content.trim(), visibility: 'public' }); setBusy(false); if (e) { setError('Não foi possível publicar agora.'); return; } setContent(''); await load(); };
  const toggleLike = async (post: Post) => { if (!user) return; const liked = (post.likes ?? []).some((l) => l.user_id === user.id); if (liked) await supabase.from('post_likes').delete().eq('post_id', post.id).eq('user_id', user.id); else await supabase.from('post_likes').insert({ post_id: post.id, user_id: user.id }); await load(); };
  const report = (post: Post) => Alert.alert('Denunciar publicação', 'Escolha o motivo:', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Conteúdo inadequado', onPress: async () => { if (!user) return; await supabase.from('reports').insert({ reporter_id: user.id, target_type: 'post', target_id: post.id, reason: 'Conteúdo inadequado' }); Alert.alert('Denúncia enviada', 'Nossa equipe irá analisar.'); } }, { text: 'Spam ou assédio', onPress: async () => { if (!user) return; await supabase.from('reports').insert({ reporter_id: user.id, target_type: 'post', target_id: post.id, reason: 'Spam ou assédio' }); Alert.alert('Denúncia enviada', 'Nossa equipe irá analisar.'); } }]);
  const block = (post: Post) => Alert.alert('Bloquear usuário', 'As publicações desta pessoa não aparecerão mais para você.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Bloquear', style: 'destructive', onPress: async () => { if (!user || post.author_id === user.id) return; await supabase.from('blocked_users').upsert({ blocker_id: user.id, blocked_id: post.author_id }); await load(); } }]);
  const locked = !entitlementsLoading && Boolean(entitlements) && !canUseFeature(entitlements, 'community');
  if (locked) {
    return (
      <Screen>
        <Header title="Comunidade" subtitle="Compartilhe conquistas e mantenha a motivação" onBack={() => router.back()} right={<View />} />
        <Card><EmptyState icon="lock-closed-outline" title="Comunidade disponível em planos" description="O feed, curtidas e comentários estão disponíveis em um plano que inclui a Comunidade." action={<Button title="Ver planos" icon="card-outline" onPress={() => router.push('/assinatura')} />} /></Card>
      </Screen>
    );
  }
  return (
    <Screen>
      <Header title="Comunidade" subtitle="Compartilhe conquistas e mantenha a motivação" onBack={() => router.back()} right={<View />} />
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
      {!enabled ? <AlertBanner tone="warning">A comunidade está temporariamente desativada pela administração. Seus treinos e sua evolução continuam funcionando normalmente.</AlertBanner> : (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, color: t.onPrimaryContainer }}>{initials(profile?.full_name)}</Text></View><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 14, color: t.textPrimary }}>Compartilhe algo com a comunidade</Text></View>
          <Input value={content} onChangeText={setContent} placeholder="Como foi seu treino hoje?" multiline maxLength={3000} style={{ minHeight: 82, textAlignVertical: 'top' }} />
          <Button title="Publicar" icon="send-outline" onPress={() => void publish()} loading={busy} disabled={!enabled} full />
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Não compartilhe dados pessoais, medidas ou orientações médicas. Publicações são identificadas com seu nome.</Text>
        </Card>
      )}
      {!loading && posts.length === 0 ? <Card><EmptyState icon="people-outline" title="Ainda não há publicações" description="Seja a primeira pessoa a compartilhar uma conquista ou experiência de treino." /></Card> : null}
      {posts.map((p) => { const liked = (p.likes ?? []).some((l) => l.user_id === user?.id); const mine = p.author_id === user?.id; return (
        <Card key={p.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 12, color: t.onPrimaryContainer }}>{initials(p.author?.full_name)}</Text></View><View style={{ flex: 1 }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14, color: t.textPrimary }}>{p.author?.full_name ?? 'Aluno'}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>{formatDateTime(p.created_at)}{p.visibility === 'private' ? ' · somente você' : ''}</Text></View>{!mine ? <Pressable onPress={() => report(p)} accessibilityLabel="Denunciar publicação" hitSlop={8}><Ionicons name="flag-outline" size={17} color={t.textMuted} /></Pressable> : <Pressable onPress={async () => { Alert.alert('Publicação', 'O que deseja fazer?', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: async () => { await supabase.from('posts').delete().eq('id', p.id); await load(); } }]); }} accessibilityLabel="Opções da publicação" hitSlop={8}><Ionicons name="ellipsis-horizontal" size={18} color={t.textMuted} /></Pressable>}</View>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14.5, lineHeight: 21, color: t.textPrimary }}>{p.content}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: t.divider, paddingTop: 10 }}>
            <Pressable onPress={() => void toggleLike(p)} accessibilityRole="button" accessibilityLabel={liked ? 'Remover curtida' : 'Curtir'} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34 }}><Ionicons name={liked ? 'heart' : 'heart-outline'} size={19} color={liked ? t.error : t.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: liked ? t.error : t.textSecondary }}>{p.likes?.length ?? 0}</Text></Pressable>
            <Pressable onPress={() => router.push({ pathname: '/post/[id]', params: { id: p.id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34 }}><Ionicons name="chatbubble-outline" size={18} color={t.textSecondary} /><Text style={{ fontFamily: FONT_NAMES.semibold, fontSize: 13, color: t.textSecondary }}>{p.comments?.length ?? 0} comentários</Text></Pressable>
            {!mine ? <Pressable onPress={() => block(p)} hitSlop={8}><Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 12, color: t.textMuted }}>Bloquear</Text></Pressable> : <Badge label="Sua publicação" tone="neutral" />}
          </View>
        </Card>
      ); })}
    </Screen>
  );
}
