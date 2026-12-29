import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Header, Input, Screen } from '@/components/ui';
import { formatDateTime, initials } from '@vetor/core';
import { supabase } from '@/lib/supabase';

interface Comment { id: string; author_id: string; content: string; created_at: string; author?: { full_name: string } | null; }
export default function PostScreen() {
  const params = useLocalSearchParams<{ id: string; title?: string; body?: string; subtitle?: string }>(); const router = useRouter(); const { user } = useAuth(); const { tokens: t } = useTheme();
  const isContent = params.id === 'conteudo';
  const [post, setPost] = useState<{ id: string; content: string; author_id: string; created_at: string; author?: { full_name: string } | null } | null>(null); const [comments, setComments] = useState<Comment[]>([]); const [text, setText] = useState(''); const [loading, setLoading] = useState(!isContent); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (isContent || !params.id) return; setLoading(true);
    const [pRes, cRes] = await Promise.all([supabase.from('posts').select('id, content, author_id, created_at, author:profiles!posts_author_id_fkey(full_name)').eq('id', params.id).maybeSingle(), supabase.from('post_comments').select('id, author_id, content, created_at, author:profiles!post_comments_author_id_fkey(full_name)').eq('post_id', params.id).order('created_at')]);
    if (pRes.error || !pRes.data) setError('Publicação não encontrada.'); else { setPost(pRes.data as any); setComments((cRes.data ?? []) as unknown as Comment[]); } setLoading(false);
  }, [isContent, params.id]);
  useEffect(() => { void load(); }, [load]);
  const send = async () => { if (!user || !post || text.trim().length < 1) return; setBusy(true); const { error: e } = await supabase.from('post_comments').insert({ post_id: post.id, author_id: user.id, content: text.trim() }); setBusy(false); if (e) setError('Não foi possível comentar agora.'); else { setText(''); await load(); } };
  if (isContent) return (
    <Screen><Header title="Conteúdo" subtitle={params.subtitle || 'LIMOVE'} onBack={() => router.back()} right={<View />} /><Card style={{ gap: 10 }}><Badge label="LEITURA" tone="primary" /><Text style={{ fontFamily: FONT_NAMES.displayExtra, fontSize: 25, lineHeight: 31, color: t.textPrimary }}>{params.title}</Text>{params.subtitle ? <Text style={{ fontFamily: FONT_NAMES.medium, fontSize: 14, color: t.textSecondary }}>{params.subtitle}</Text> : null}<Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 15.5, lineHeight: 25, color: t.textPrimary, marginTop: 4 }}>{params.body}</Text></Card><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>Conteúdo educativo do LIMOVE. Não substitui orientação profissional individualizada.</Text></Screen>
  );
  return (
    <Screen>
      <Header title="Publicação" subtitle="Comunidade LIMOVE" onBack={() => router.back()} right={<View />} />
      {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}{loading ? <ActivityIndicator color={t.primary} style={{ marginTop: 40 }} /> : !post ? <EmptyState icon="chatbubble-outline" title="Publicação indisponível" description="Ela pode ter sido removida ou moderada." /> : (
        <>
          <Card style={{ gap: 10 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: FONT_NAMES.bold, color: t.onPrimaryContainer }}>{initials(post.author?.full_name)}</Text></View><View><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.textPrimary }}>{post.author?.full_name ?? 'Aluno'}</Text><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12, color: t.textMuted }}>{formatDateTime(post.created_at)}</Text></View></View><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 15, lineHeight: 22, color: t.textPrimary }}>{post.content}</Text></Card>
          <Text style={{ fontFamily: FONT_NAMES.displayBold, fontSize: 17, color: t.textPrimary }}>Comentários ({comments.length})</Text>
          {comments.length === 0 ? <Card><EmptyState icon="chatbubbles-outline" title="Seja o primeiro a comentar" description="Mantenha o respeito e não compartilhe dados pessoais ou orientações médicas." /></Card> : comments.map((c) => (
            <Card key={c.id} style={{ gap: 5, padding: 13 }}><View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 13.5, color: t.textPrimary }}>{c.author?.full_name ?? 'Aluno'}</Text><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted }}>{formatDateTime(c.created_at)}</Text>{c.author_id === user?.id ? <Pressable onPress={async () => { await supabase.from('post_comments').delete().eq('id', c.id); await load(); }} accessibilityLabel="Excluir comentário" hitSlop={6}><Ionicons name="trash-outline" size={15} color={t.textMuted} /></Pressable> : null}</View></View><Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 14, lineHeight: 20, color: t.textSecondary }}>{c.content}</Text></Card>
          ))}
          <Card style={{ gap: 8 }}><Input value={text} onChangeText={setText} placeholder="Escreva um comentário…" multiline maxLength={1500} style={{ minHeight: 72, textAlignVertical: 'top' }} /><Button title="Comentar" icon="send-outline" onPress={() => void send()} loading={busy} disabled={!text.trim()} full /></Card>
        </>
      )}
    </Screen>
  );
}
