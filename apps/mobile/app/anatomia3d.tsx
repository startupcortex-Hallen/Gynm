import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Badge, Button, Card, EmptyState, Header, Screen } from '@/components/ui';

interface ViewerMessage { source?: string; type?: string; message?: string; label?: string; category?: string; key?: string; }
type ViewerStatus = 'loading' | 'ready' | 'error';

export default function Anatomy3DScreen() {
  const { tokens: t, space } = useTheme(); const router = useRouter();
  const params = useLocalSearchParams<{ slug?: string; keys?: string; name?: string; side?: string; url?: string }>();
  const [pageLoaded, setPageLoaded] = useState(false);
  const [status, setStatus] = useState<ViewerStatus>('loading');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ label: string; category: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRef = useRef<ViewerStatus>('loading');
  const applyStatus = useCallback((next: ViewerStatus) => { statusRef.current = next; setStatus(next); }, []);

  const base = (params.url || process.env.EXPO_PUBLIC_ANATOMY_URL || '').trim();
  const target = useMemo(() => {
    if (!base) return '';
    const separator = base.includes('?') ? '&' : '?';
    const query = new URLSearchParams({ embedded: '1' });
    if (params.keys) query.set('highlight', params.keys);
    if (params.slug) query.set('slug', params.slug);
    if (params.name) query.set('name', params.name);
    if (params.side && params.side !== 'both') query.set('side', params.side);
    return `${base}${separator}${query.toString()}`;
  }, [base, params.keys, params.slug, params.name, params.side]);

  const clearWatchdog = useCallback(() => { if (watchdog.current) { clearTimeout(watchdog.current); watchdog.current = null; } }, []);
  useEffect(() => clearWatchdog, [clearWatchdog]);

  const fail = useCallback((detail?: string | null) => {
    clearWatchdog(); applyStatus('error'); setErrorDetail(detail ?? null);
  }, [applyStatus, clearWatchdog]);

  const retry = useCallback(() => {
    clearWatchdog(); applyStatus('loading'); setErrorDetail(null); setPageLoaded(false); setSelected(null); setReloadKey((k) => k + 1);
  }, [applyStatus, clearWatchdog]);

  const handleViewerData = useCallback((data: ViewerMessage) => {
    if (!data || data.source !== 'vetor-anatomy') return;
    if (data.type === 'ready') { clearWatchdog(); applyStatus('ready'); setErrorDetail(null); }
    else if (data.type === 'error') fail(data.message);
    else if (data.type === 'select' && data.label) setSelected({ label: data.label, category: data.category ?? '' });
  }, [applyStatus, clearWatchdog, fail]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    try { handleViewerData(JSON.parse(event.nativeEvent.data) as ViewerMessage); } catch { /* mensagem de outra origem */ }
  }, [handleViewerData]);

  // Na web o visualizador roda em um <iframe> e conversa por window.postMessage.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onWindowMessage = (event: MessageEvent) => {
      try { handleViewerData(typeof event.data === 'string' ? JSON.parse(event.data) as ViewerMessage : event.data as ViewerMessage); } catch { /* outra origem */ }
    };
    window.addEventListener('message', onWindowMessage);
    return () => window.removeEventListener('message', onWindowMessage);
  }, [handleViewerData]);

  const onPageLoaded = useCallback(() => {
    setPageLoaded(true);
    clearWatchdog();
    watchdog.current = setTimeout(() => {
      if (statusRef.current !== 'loading') return;
      applyStatus('error');
      setErrorDetail('O modelo 3D demorou mais do que o esperado para carregar. Verifique a conexão e tente novamente.');
    }, 35000);
  }, [applyStatus, clearWatchdog]);

  const sideLabel = params.side === 'left' ? ' · lado esquerdo' : params.side === 'right' ? ' · lado direito' : '';
  const banner = params.name
    ? `${params.name}${sideLabel} em destaque · ${selected ? `Selecionado: ${selected.label}` : 'toque em uma estrutura'}`
    : (selected ? `Selecionado: ${selected.label}` : null);
  const showViewer = Boolean(target) && status !== 'error';

  return (
    <Screen scroll={!showViewer} edges={['top', 'bottom']} style={showViewer ? { flex: 1, gap: space.sm, paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.sm } : undefined}>
      <Header title="Anatomia 3D" subtitle="Gire 360° e toque nas estruturas" onBack={() => router.back()} right={<Button title="Mapa 2D" variant="secondary" small onPress={() => router.replace('/anatomia')} />} />
      {banner ? <AlertBanner tone="info">{banner}</AlertBanner> : null}

      {!target ? (
        <Card style={{ gap: 10 }}>
          <EmptyState icon="cube-outline" title="Visualizador 3D não configurado" description="Defina EXPO_PUBLIC_ANATOMY_URL no app (ou publique apps/anatomy-viewer e aponte a variável para a URL pública). No emulador Android, use http://localhost:5174 com “adb reverse tcp:5174 tcp:5174”." action={<Button title="Abrir mapa 2D" variant="secondary" onPress={() => router.replace('/anatomia')} />} />
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center' }}>Modelos anatômicos: BodyParts3D © DBCLS (CC BY 4.0); órgãos femininos: Human Reference Atlas / HuBMAP (CC BY 4.0); corpo feminino: MakeHuman (CC0); modificados por open-anatomy-3d (CC BY 4.0).</Text>
        </Card>
      ) : status === 'error' ? (
        <Card style={{ gap: 10 }}>
          <EmptyState icon="cube-outline" title="Não foi possível carregar o 3D" description={errorDetail ?? 'Verifique a conexão com o servidor do visualizador e tente novamente. O mapa 2D continua disponível com todos os grupos musculares.'} action={<View style={{ flexDirection: 'row', gap: 8 }}><Button title="Tentar novamente" icon="refresh" onPress={retry} /><Button title="Abrir mapa 2D" variant="secondary" onPress={() => router.replace('/anatomia')} /></View>} />
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center' }}>No emulador Android, confirme o servidor do visualizador e o comando “adb reverse tcp:5174 tcp:5174”. Em aparelho físico ou produção, use uma URL HTTPS pública.</Text>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11.5, color: t.textMuted, textAlign: 'center' }}>Modelos anatômicos: BodyParts3D © DBCLS (CC BY 4.0); órgãos femininos: Human Reference Atlas / HuBMAP (CC BY 4.0); corpo feminino: MakeHuman (CC0); modificados por open-anatomy-3d (CC BY 4.0).</Text>
        </Card>
      ) : (
        <>
          <View style={{ flex: 1, minHeight: 340, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: t.border, backgroundColor: '#0B0F0A' }}>
            {!pageLoaded ? <View style={{ position: 'absolute', zIndex: 2, top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0B0F0A' }}><ActivityIndicator size="large" color={t.primary} /><Text style={{ fontFamily: FONT_NAMES.medium, color: t.textSecondary, marginTop: 8 }}>Abrindo o visualizador 3D…</Text></View> : null}
            {Platform.OS === 'web' ? (
              React.createElement('iframe', {
                key: reloadKey,
                src: target,
                title: 'Anatomia 3D',
                onLoad: onPageLoaded,
                allow: 'fullscreen; accelerometer; gyroscope',
                style: { flex: 1, width: '100%', height: '100%', border: 'none', backgroundColor: '#0B0F0A' },
              } as Record<string, unknown>)
            ) : (
              <WebView
                key={reloadKey}
                source={{ uri: target }}
                onMessage={onMessage}
                onLoadStart={() => setPageLoaded(false)}
                onLoadEnd={onPageLoaded}
                onError={(event) => fail(event.nativeEvent.description || 'Falha ao abrir o servidor do visualizador 3D.')}
                onHttpError={(event) => fail(`O servidor do visualizador respondeu HTTP ${event.nativeEvent.statusCode}.`)}
                style={{ flex: 1, backgroundColor: '#0B0F0A' }}
                allowsInlineMediaPlayback javaScriptEnabled domStorageEnabled originWhitelist={['*']} mixedContentMode="always"
                androidLayerType="hardware" scrollEnabled={false} overScrollMode="never" bounces={false} setSupportMultipleWindows={false}
                renderError={() => <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}><Text style={{ color: t.textPrimary, fontFamily: FONT_NAMES.bold, fontSize: 15, textAlign: 'center' }}>Não foi possível abrir o visualizador 3D.</Text></View>}
              />
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Recarregar" variant="secondary" small icon="refresh" onPress={retry} />
              <Button title="Mapa 2D" variant="secondary" small onPress={() => router.replace('/anatomia')} />
            </View>
            {status === 'ready' ? <Badge label="Modelo carregado" tone="success" /> : <Badge label="Carregando modelo" tone="neutral" />}
          </View>
          <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 11, color: t.textMuted }} numberOfLines={1}>Arraste para girar · − / + zoom · toque para identificar e destacar</Text>
        </>
      )}
    </Screen>
  );
}
