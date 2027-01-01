import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Calendar, Clock, Film, MessageSquare, RefreshCw, RotateCcw } from 'lucide-react-native';
type AparatVideo = {
  id: string;
  title: string;
  poster?: string;
  videoUrl?: string;
  duration?: number;
  date?: string;
};
import { fetchSafetyVideoFeed } from '../safetyVideoFeed';
import { cacheVideo } from '../videoCache';
import {
  getSafetyVideoLikeState,
  setSafetyVideoLike,
  listSafetyVideoComments,
  addSafetyVideoComment,
  type SafetyVideoComment,
} from '../safetyVideoApi';
import { SAFETY_TITLES } from '../safetyContent';
import { formatDuration, toFaDigits } from '../safetyText';
import type { CommentInput, SafetyComment, SafetyVideo } from '../safetyTypes';
import { useSafetyTheme } from '../useSafetyTheme';
import { CommentForm } from './CommentForm';
import { CommentList } from './CommentList';
import { LikeButton } from './LikeButton';
import { VideoPlayer } from './VideoPlayer';
import { VideoPlaylist } from './VideoPlaylist';

/** از این عرض به بالا، فهرست ویدیوها کنار پلیر قرار می‌گیرد. */
const WIDE_LAYOUT_MIN_WIDTH = 900;

function toSafetyVideo(video: AparatVideo): SafetyVideo {
  return {
    id: video.id,
    title: video.title,
    poster: video.poster,
    videoUrl: video.videoUrl,
    duration: video.duration,
    date: video.date,
    likes: 0,
    comments: [],
  };
}

/**
 * بخش «فیلم‌ها و پیام‌های ایمنی در سایر نقاط کشور»: پلیر اختصاصی، فهرست ویدیوهای کانال
 * آپارات، لایک و دیدگاه‌ها. لایک خوش‌بینانه به‌روزرسانی می‌شود و در صورت خطای سرویس به
 * وضعیت قبلی برمی‌گردد.
 */
export function VideoSafetySection() {
  const { ui, textAlign, rowDirection } = useSafetyTheme();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_LAYOUT_MIN_WIDTH;

  const [channelVideos, setChannelVideos] = useState<AparatVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const stale = false;

  const loadFeed = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const feed = await fetchSafetyVideoFeed();
      const mapped: AparatVideo[] = (feed?.videos || []).map((item) => ({
        id: item.id,
        title: item.title,
        poster: item.thumbnailUrl || '',
        videoUrl: item.videoUrl,
        duration: item.duration,
        date: item.publishedAt ? String(item.publishedAt) : undefined,
      }));
      setChannelVideos(mapped);
      if (mapped.length === 0) setError('هنوز ویدیویی در این کانال ثبت نشده است.');
    } catch {
      setError('دریافت فیلم‌های ایمنی انجام نشد.');
      setChannelVideos([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  const refresh = useCallback(() => loadFeed(true), [loadFeed]);

  const [videos, setVideos] = useState<SafetyVideo[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const refreshedFor = useRef('');

  const [comments, setComments] = useState<SafetyComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState('');
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');

  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState('');

  // لایک‌ها از سرور خوانده می‌شوند تا بین پلتفرم‌ها یکسان باشد.
  useEffect(() => {
    if (channelVideos.length === 0) {
      setVideos([]);
      return;
    }

    let active = true;
    const source = channelVideos.map(toSafetyVideo);
    Promise.all(
      source.map(async (video) => {
        try {
          const state = await getSafetyVideoLikeState(video.id);
          return { ...video, likes: state.count, likedByMe: state.liked };
        } catch {
          return video;
        }
      }),
    )
      .then((merged) => {
        if (active) setVideos(merged);
      })
      .catch(() => {
        if (active) setVideos(source);
      });

    return () => {
      active = false;
    };
  }, [channelVideos]);

  const selected = videos.find((video) => video.id === selectedId) ?? videos[0] ?? null;
  const selectedVideoId = selected?.id ?? '';

  // تماشای ویدیو را در حافظهٔ گوشی کش می‌کند تا تماشای مجدد بدون اینترنت انجام شود.
  useEffect(() => {
    if (selected?.videoUrl) void cacheVideo(selected.videoUrl);
  }, [selected?.videoUrl]);

  const loadComments = useCallback(() => {
    if (!selectedVideoId) {
      setComments([]);
      return;
    }
    setCommentsLoading(true);
    setCommentsError('');
    listSafetyVideoComments(selectedVideoId)
      .then((items) => setComments(items as any))
      .catch(() => setCommentsError('دریافت دیدگاه‌ها انجام نشد.'))
      .finally(() => setCommentsLoading(false));
  }, [selectedVideoId]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  useEffect(() => {
    if (!refreshing && retrying) setRetrying(false);
  }, [refreshing, retrying]);

  const updateSelected = (patch: Partial<SafetyVideo>) => {
    setVideos((current) => current.map((video) => (video.id === selectedVideoId ? { ...video, ...patch } : video)));
  };

  const selectVideo = (id: string) => {
    setLikeError('');
    setCommentError('');
    if (id !== selectedVideoId) {
      setSelectedId(id);
      refreshedFor.current = '';
    }
    setPlaying(true);
  };

  // لینک‌های مستقیم آپارات امضاشده‌اند؛ در صورت خطای پخش، فهرست از نو گرفته می‌شود.
  const handlePlaybackError = () => {
    if (!selected || retrying || refreshedFor.current === selected.id) return;
    refreshedFor.current = selected.id;
    setRetrying(true);
    refresh();
  };

  const handleRetry = () => {
    if (!selected || retrying) return;
    refreshedFor.current = '';
    setRetrying(true);
    refresh();
  };

  const toggleLike = async () => {
    if (!selected || likeBusy) return;

    const previous = { likes: selected.likes, likedByMe: selected.likedByMe };
    const nextLiked = !selected.likedByMe;
    updateSelected({
      likes: Math.max(0, selected.likes + (nextLiked ? 1 : -1)),
      likedByMe: nextLiked,
    });

    setLikeBusy(true);
    setLikeError('');
    try {
      const state = await setSafetyVideoLike(selected.id, nextLiked);
      updateSelected({ likes: state.count, likedByMe: state.liked });
    } catch {
      updateSelected(previous);
      setLikeError('ثبت پسندیدن انجام نشد؛ دوباره تلاش کنید.');
    } finally {
      setLikeBusy(false);
    }
  };

  const submitComment = async (input: CommentInput) => {
    if (!selectedVideoId) return false;

    setCommentSubmitting(true);
    setCommentError('');
    try {
      const comment = await addSafetyVideoComment(selectedVideoId, {
        authorName: input.authorName,
        text: input.text,
      });
      setComments((current) => [comment as any, ...current]);
      return true;
    } catch {
      setCommentError('ارسال دیدگاه انجام نشد؛ دوباره تلاش کنید.');
      return false;
    } finally {
      setCommentSubmitting(false);
    }
  };

  const notice = error
    ? 'ارتباط با آپارات برقرار نشد؛ آخرین فهرست ذخیره‌شده نمایش داده می‌شود.'
    : stale
      ? 'فهرست نمایش‌داده‌شده از حافظهٔ محلی است و ممکن است قدیمی باشد.'
      : '';

  return (
    <View style={styles.section}>
      <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
        <Film size={18} color={ui.accent} />
        <Text style={[styles.title, { color: ui.text, textAlign }]}>{SAFETY_TITLES.videoSection}</Text>
        <Pressable
          onPress={refresh}
          disabled={loading || refreshing}
          accessibilityRole="button"
          accessibilityLabel="دریافت دوبارهٔ ویدیوهای کانال"
          accessibilityState={{ disabled: loading || refreshing, busy: refreshing }}
          hitSlop={8}
          style={styles.refresh}
        >
          {refreshing ? <ActivityIndicator size="small" color={ui.accent} /> : <RefreshCw size={16} color={ui.muted} />}
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.state}>
          <ActivityIndicator color={ui.accent} />
          <Text style={[styles.stateText, { color: ui.muted }]}>در حال دریافت ویدیوهای کانال…</Text>
        </View>
      ) : !selected ? (
        <View style={styles.state}>
          <Text style={[styles.stateText, { color: error ? ui.danger : ui.muted }]}>
            {error || 'هنوز ویدیویی در این کانال ثبت نشده است.'}
          </Text>
          {error ? (
            <Pressable
              onPress={refresh}
              accessibilityRole="button"
              accessibilityLabel="تلاش دوباره برای دریافت ویدیوها"
              style={[styles.retry, { borderColor: ui.border }]}
            >
              <RotateCcw size={14} color={ui.blue} />
              <Text style={[styles.retryText, { color: ui.blue }]}>تلاش دوباره</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          {notice ? (
            <View style={[styles.notice, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
              <Text style={[styles.noticeText, { color: ui.muted, textAlign }]} accessibilityLiveRegion="polite">
                {notice}
              </Text>
              <Pressable
                onPress={refresh}
                disabled={refreshing}
                accessibilityRole="button"
                accessibilityLabel="دریافت دوبارهٔ ویدیوهای کانال"
                style={styles.noticeRetry}
              >
                <RotateCcw size={13} color={ui.blue} />
                <Text style={[styles.retryText, { color: ui.blue }]}>تلاش دوباره</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={[styles.body, wide && { flexDirection: rowDirection, alignItems: 'flex-start', gap: 14 }]}>
            <View
              style={[
                styles.card,
                { backgroundColor: ui.surface, borderColor: ui.border },
                wide && styles.mainWide,
              ]}
            >
              <Text style={[styles.videoTitle, { color: ui.text, textAlign }]}>{selected.title}</Text>
              <View style={[styles.meta, { flexDirection: rowDirection }]}>
                {selected.date ? (
                  <>
                    <Calendar size={13} color={ui.muted} />
                    <Text style={[styles.metaText, { color: ui.muted }]}>{selected.date}</Text>
                  </>
                ) : null}
                {selected.duration ? (
                  <>
                    <Clock size={13} color={ui.muted} />
                    <Text style={[styles.metaText, { color: ui.muted }]}>{formatDuration(selected.duration)}</Text>
                  </>
                ) : null}
              </View>

              <VideoPlayer
                video={selected}
                playing={playing}
                onPlay={() => setPlaying(true)}
                onPlaybackError={handlePlaybackError}
                onRetry={handleRetry}
                retrying={retrying}
              />

              <View style={[styles.likeRow, { flexDirection: rowDirection }]}>
                <LikeButton
                  liked={Boolean(selected.likedByMe)}
                  count={selected.likes}
                  busy={likeBusy}
                  onPress={() => {
                    void toggleLike();
                  }}
                />
                {likeError ? (
                  <Text style={[styles.error, { color: ui.danger, textAlign }]} accessibilityLiveRegion="polite">
                    {likeError}
                  </Text>
                ) : null}
              </View>

              <View style={[styles.divider, { backgroundColor: ui.border }]} />

              <View style={[styles.commentsTitleRow, { flexDirection: rowDirection }]}>
                <MessageSquare size={15} color={ui.muted} />
                <Text style={[styles.commentsTitle, { color: ui.text, textAlign }]}>
                  دیدگاه‌ها ({toFaDigits(comments.length)})
                </Text>
              </View>
              <CommentForm submitting={commentSubmitting} error={commentError} onSubmit={submitComment} />
              <CommentList comments={comments} loading={commentsLoading} error={commentsError} onRetry={loadComments} />
            </View>

            <View style={wide ? styles.playlistSide : styles.playlistBelow}>
              <VideoPlaylist videos={videos} selectedId={selected.id} onSelect={selectVideo} horizontal={!wide} />
            </View>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 14 },
  titleRow: { alignItems: 'center', gap: 8, marginBottom: 10 },
  title: { flex: 1, fontSize: 15, fontWeight: '800', lineHeight: 22 },
  refresh: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  state: { alignItems: 'center', gap: 8, paddingVertical: 22 },
  stateText: { fontSize: 12, lineHeight: 19, textAlign: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 10 },
  noticeText: { flex: 1, fontSize: 11, lineHeight: 17 },
  noticeRetry: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  body: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 13, gap: 9 },
  mainWide: { flex: 1 },
  playlistSide: { width: 300 },
  playlistBelow: { marginTop: 2 },
  videoTitle: { fontSize: 14, fontWeight: '800', lineHeight: 21 },
  meta: { alignItems: 'center', gap: 6 },
  metaText: { fontSize: 11, marginEnd: 8 },
  likeRow: { alignItems: 'center', gap: 10, marginTop: 2 },
  error: { flex: 1, fontSize: 11, lineHeight: 17 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 3 },
  commentsTitleRow: { alignItems: 'center', gap: 7 },
  commentsTitle: { fontSize: 13, fontWeight: '800' },
});
