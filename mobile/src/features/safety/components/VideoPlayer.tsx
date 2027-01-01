import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewProps } from 'react-native-webview';
import { AlertCircle, Film, Play, RotateCcw } from 'lucide-react-native';
import type { SafetyVideo } from '../safetyTypes';
import { buildVideoHtml, isHttpUrl } from '../safetyVideoSource';
import { cacheVideo } from '../videoCache';
import { useSafetyTheme } from '../useSafetyTheme';

// react-native-webview 14 declares `WebView<P = undefined> extends Component<WebViewProps & P>`.
// With TypeScript 6, `WebViewProps & undefined` collapses to `undefined`, so the
// component rejects every prop. Re-type it with the real prop shape.
const RNWebView = WebView as unknown as React.ComponentType<
  WebViewProps & React.RefAttributes<WebView>
>;

type Props = {
  video: SafetyVideo;
  /** وقتی true باشد ویدیو زیر کاور بارگذاری و پخش می‌شود. */
  playing: boolean;
  onPlay: () => void;
  /** خطای پخش؛ والد می‌تواند لینک تازه بگیرد. */
  onPlaybackError: () => void;
  /** تلاش دوبارهٔ دستی. */
  onRetry: () => void;
  /** والد در حال گرفتن لینک تازه است. */
  retrying?: boolean;
};

type SurfaceProps = {
  url: string;
  poster: string;
  title: string;
  webRef: React.RefObject<WebView | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onPlaying: () => void;
  onError: () => void;
};

/**
 * پلیر اختصاصی ۱۶:۹.
 *
 * در حالت اولیه فقط عکس کاور و دکمهٔ پلی دیده می‌شود. با کلیک، ویدیو با تگ <video> و
 * کنترل‌های استاندارد (پلی/پاز، صدا، تمام‌صفحه) زیر کاور بارگذاری می‌شود و با شروع پخش،
 * کاور محو می‌گردد. از iframe آمادهٔ آپارات استفاده نمی‌شود، پس تبلیغ و ویدیوی پیشنهادی
 * نامرتبطی در کار نیست.
 */
export function VideoPlayer({ video, playing, onPlay, onPlaybackError, onRetry, retrying = false }: Props) {
  const { ui } = useSafetyTheme();
  const url = isHttpUrl(video.videoUrl ?? '') ? (video.videoUrl as string).trim() : '';
  const poster = isHttpUrl(video.poster ?? '') ? (video.poster as string).trim() : '';

  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [posterReady, setPosterReady] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [coverVisible, setCoverVisible] = useState(true);
  const fade = useRef(new Animated.Value(1)).current;
  const webRef = useRef<WebView>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // با تغییر ویدیو، لینک یا وضعیت پخش، پلیر به حالت اولیه برمی‌گردد.
  useEffect(() => {
    setStarted(false);
    setFailed(false);
    setCoverVisible(true);
    fade.setValue(1);
  }, [video.id, url, playing, fade]);

  useEffect(() => {
    if (!started) return;
    Animated.timing(fade, { toValue: 0, duration: 260, useNativeDriver: true }).start(({ finished }) => {
      if (finished) setCoverVisible(false);
    });
  }, [started, fade]);

  useEffect(() => {
    setPosterReady(false);
    setPosterFailed(false);
  }, [poster]);

  // پس از شروع پخش، ویدیو در حافظهٔ گوشی کش می‌شود تا تماشای مجدد بدون اینترنت انجام شود.
  useEffect(() => {
    if (!playing || !url) return;
    void cacheVideo(url);
  }, [playing, url]);

  const handlePlaying = () => setStarted(true);
  const handleError = () => {
    setFailed(true);
    onPlaybackError();
  };

  // اگر پخش خودکار شروع نشد، کاربر با لمس دوبارهٔ دکمه پخش را از سر می‌گیرد.
  const resume = () => {
    if (Platform.OS === 'web') {
      void videoRef.current?.play();
      return;
    }
    webRef.current?.injectJavaScript("var v = document.querySelector('video'); if (v) { v.play(); } true;");
  };

  if (!url) {
    return (
      <View style={[styles.frame, styles.message, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
        <Film size={26} color={ui.muted} />
        <Text style={[styles.messageTitle, { color: ui.text }]}>لینک پخش این ویدیو در دسترس نیست.</Text>
      </View>
    );
  }

  if (failed) {
    return (
      <View style={[styles.frame, styles.message, { backgroundColor: ui.dangerSoft, borderColor: ui.border }]}>
        <AlertCircle size={26} color={ui.danger} />
        <Text style={[styles.messageTitle, { color: ui.danger }]}>پخش ویدیو ممکن نشد.</Text>
        <Text style={[styles.messageHint, { color: ui.danger }]}>
          {retrying ? 'در حال دریافت لینک تازه از آپارات…' : 'ممکن است لینک ویدیو منقضی شده باشد.'}
        </Text>
        <Pressable
          onPress={onRetry}
          disabled={retrying}
          accessibilityRole="button"
          accessibilityLabel="تلاش دوباره برای پخش ویدیو"
          accessibilityState={{ disabled: retrying, busy: retrying }}
          style={[styles.retry, { borderColor: ui.danger, opacity: retrying ? 0.6 : 1 }]}
        >
          {retrying ? <ActivityIndicator size="small" color={ui.danger} /> : <RotateCcw size={14} color={ui.danger} />}
          <Text style={[styles.retryText, { color: ui.danger }]}>{retrying ? 'در حال تلاش…' : 'تلاش دوباره'}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.frame}>
      {playing ? (
        <VideoSurface
          url={url}
          poster={poster}
          title={video.title}
          webRef={webRef}
          videoRef={videoRef}
          onPlaying={handlePlaying}
          onError={handleError}
        />
      ) : null}

      {coverVisible ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
          {poster && !posterFailed ? (
            <Image
              source={{ uri: poster }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              accessible={false}
              onLoadEnd={() => setPosterReady(true)}
              onError={() => setPosterFailed(true)}
            />
          ) : null}
          {!posterReady || posterFailed ? (
            <View style={[StyleSheet.absoluteFill, styles.posterFallback]}>
              {posterFailed || !poster ? (
                <Film size={30} color="rgba(255,255,255,0.55)" />
              ) : (
                <ActivityIndicator color="#FFFFFF" />
              )}
            </View>
          ) : null}
          <View style={styles.scrim} />
          <View style={styles.center}>
            {playing ? (
              <Pressable
                onPress={resume}
                accessibilityRole="button"
                accessibilityLabel="ادامهٔ پخش ویدیو"
                style={[styles.playButton, { backgroundColor: ui.accent }]}
              >
                <ActivityIndicator color="#04140E" />
              </Pressable>
            ) : (
              <Pressable
                onPress={onPlay}
                accessibilityRole="button"
                accessibilityLabel={`پخش ویدیو: ${video.title}`}
                style={({ pressed }) => [
                  styles.playButton,
                  { backgroundColor: ui.accent },
                  pressed && styles.playButtonPressed,
                ]}
              >
                <Play size={34} color="#04140E" fill="#04140E" style={styles.playIcon} />
              </Pressable>
            )}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

function VideoSurface({ url, poster, title, webRef, videoRef, onPlaying, onError }: SurfaceProps) {
  if (Platform.OS === 'web') {
    return React.createElement('video', {
      key: url,
      ref: videoRef,
      src: url,
      poster: poster || undefined,
      title,
      controls: true,
      autoPlay: true,
      playsInline: true,
      preload: 'auto',
      referrerPolicy: 'no-referrer',
      style: { width: '100%', height: '100%', objectFit: 'contain', backgroundColor: '#000' },
      onPlaying,
      onError,
    });
  }

  return (
    <RNWebView
      key={url}
      ref={webRef}
      source={{ html: buildVideoHtml(url, poster) }}
      style={styles.webview}
      allowsFullscreenVideo
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      onMessage={(event) => {
        if (event.nativeEvent.data === 'playing') onPlaying();
        else if (event.nativeEvent.data === 'error') onError();
      }}
      onError={onError}
    />
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  webview: { flex: 1, backgroundColor: '#000' },
  posterFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#0b1118' },
  scrim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.28)' },
  center: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  playButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.92)',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  playButtonPressed: { transform: [{ scale: 0.94 }], opacity: 0.9 },
  playIcon: { marginLeft: 3 },
  message: { alignItems: 'center', justifyContent: 'center', gap: 6, padding: 16, borderWidth: 1 },
  messageTitle: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  messageHint: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
  retry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 6,
  },
  retryText: { fontSize: 12, fontWeight: '700' },
});
