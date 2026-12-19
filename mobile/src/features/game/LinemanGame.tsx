import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View, type AppStateStatus } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { Asset } from 'expo-asset';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react-native';
import { useAuth } from '../../core/auth/AuthContext';
import { useDesignTokens } from '../../core/theme/useDesignTokens';
import { buildHostConfig, hostCall, parseHostMessage } from './linemanBridge';
import { fetchLinemanProfile, saveLinemanProfile } from './linemanProfile';

// react-native-webview 14 declares `WebView<P = undefined> extends Component<WebViewProps & P>`.
// With TypeScript 6, `WebViewProps & undefined` collapses to `undefined`, so the
// component rejects every prop. Re-type it with the real prop shape.
const RNWebView = WebView as unknown as React.ComponentType<
  WebViewProps & React.RefAttributes<WebView>
>;

const GAME_ASSET = require('../../../assets/lineman/gameLineman.html');
const STAGE_COLOR = '#05070f';

type SaveJob = { data: unknown; seq: number };

/** Only the bundled game page may load; the game never navigates anywhere else. */
const isGameUrl = (url: string) => url.startsWith('file://') || url === 'about:blank';

/**
 * Hosts the Lineman game page in a WebView.
 *
 * The page is bundled with the app, so the game opens without a network call.
 * The game never receives a token and never calls the API itself: it posts
 * `ready` / `profile:load` / `profile:save` messages and this component talks to
 * the backend through the app's own API client, which keeps auth, refresh and
 * error handling identical to every other screen.
 */
export function LinemanGame() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { isRTL, rowDirection } = useDesignTokens();
  const webRef = useRef<WebView>(null);
  const userRef = useRef(user);
  userRef.current = user;
  const savingRef = useRef(false);
  const queuedRef = useRef<SaveJob | null>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const inject = useCallback((script: string) => {
    try { webRef.current?.injectJavaScript(script); } catch { /* the page is already gone */ }
  }, []);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setLoading(true);
    setUri(null);
    Asset.fromModule(GAME_ASSET).downloadAsync()
      .then((asset) => { if (active) setUri(asset.localUri ?? asset.uri); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  // Leaving the app must not lose progress that is still waiting for a retry.
  useEffect(() => {
    const flush = () => inject(hostCall('flush'));
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => { if (state !== 'active') flush(); });
    return () => subscription.remove();
  }, [inject]);

  // The account may only become known after the page has loaded (session restore).
  useEffect(() => {
    if (uri) inject(hostCall('init', buildHostConfig(user)));
  }, [uri, user, inject]);

  // Saves go out one at a time and in order; a newer copy replaces a queued one.
  const persist = useCallback(async (job: SaveJob) => {
    queuedRef.current = job;
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      while (queuedRef.current) {
        const current = queuedRef.current;
        queuedRef.current = null;
        try { inject(hostCall('saved', await saveLinemanProfile(current.data), current.seq)); }
        catch { inject(hostCall('syncFailed')); }
      }
    } finally {
      savingRef.current = false;
    }
  }, [inject]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    const message = parseHostMessage(event.nativeEvent.data);
    if (!message) return;
    const config = buildHostConfig(userRef.current);
    if (message.type === 'ready') { inject(hostCall('init', config)); return; }
    if (!config.signedIn) return; // Guests keep their progress on this device only.
    if (message.type === 'profile:load') {
      void fetchLinemanProfile()
        .then((profile) => inject(hostCall('profile', profile)))
        .catch(() => inject(hostCall('loadFailed')));
      return;
    }
    void persist({ data: message.data, seq: message.seq });
  }, [inject, persist]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const goBack = useCallback(() => { if (router.canGoBack()) router.back(); else router.replace('/'); }, [router]);
  const BackIcon = isRTL ? ChevronRight : ChevronLeft;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={[styles.header, { flexDirection: rowDirection }]}>
        <Pressable onPress={goBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="بازگشت" hitSlop={8}>
          <BackIcon size={22} color="#dbe7ff" />
        </Pressable>
        <Text style={styles.title}>سیم‌بان ⚡</Text>
        <View style={styles.backButton} />
      </View>

      <View style={styles.stage}>
        {failed ? (
          <View style={styles.fallback}>
            <Text style={styles.fallbackTitle}>بازی اجرا نشد</Text>
            <Text style={styles.fallbackText}>نمایش بازی با مشکل روبه‌رو شد. بقیه‌ی بخش‌های برنامه مثل همیشه کار می‌کنند.</Text>
            <Pressable onPress={retry} style={styles.retryButton} accessibilityRole="button" accessibilityLabel="تلاش دوباره">
              <RotateCcw size={18} color="#20180a" />
              <Text style={styles.retryText}>تلاش دوباره</Text>
            </Pressable>
          </View>
        ) : uri ? (
          <>
            <RNWebView
              key={attempt}
              ref={webRef}
              source={{ uri }}
              style={styles.web}
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              allowFileAccess
              allowFileAccessFromFileURLs={false}
              allowUniversalAccessFromFileURLs={false}
              mixedContentMode="never"
              setSupportMultipleWindows={false}
              mediaPlaybackRequiresUserAction
              cacheEnabled={false}
              scrollEnabled={false}
              bounces={false}
              overScrollMode="never"
              onMessage={handleMessage}
              onLoadEnd={() => setLoading(false)}
              onError={() => setFailed(true)}
              onRenderProcessGone={() => setFailed(true)}
              onContentProcessDidTerminate={() => setFailed(true)}
              onShouldStartLoadWithRequest={(request) => isGameUrl(request.url)}
            />
            {loading ? <View style={styles.loading}><ActivityIndicator color="#ffd76a" /></View> : null}
          </>
        ) : (
          <View style={styles.loading}><ActivityIndicator color="#ffd76a" /></View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STAGE_COLOR },
  header: { height: 46, alignItems: 'center', paddingHorizontal: 6, backgroundColor: '#0a1228', borderBottomWidth: 1, borderBottomColor: 'rgba(120,170,255,0.2)' },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', color: '#ffe9a8', fontSize: 16, fontWeight: '800' },
  stage: { flex: 1 },
  web: { flex: 1, backgroundColor: STAGE_COLOR },
  loading: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: STAGE_COLOR },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  fallbackTitle: { color: '#ffe9a8', fontSize: 18, fontWeight: '800' },
  fallbackText: { color: '#c4d4f4', fontSize: 14, lineHeight: 22, textAlign: 'center' },
  retryButton: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 14, backgroundColor: '#ffb020' },
  retryText: { color: '#20180a', fontSize: 15, fontWeight: '800' },
});
