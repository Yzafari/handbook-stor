import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { MessageSquare, RotateCcw, User } from 'lucide-react-native';
import { formatRelativeTime } from '../safetyText';
import type { SafetyComment } from '../safetyTypes';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  /** دیدگاه‌ها، جدیدترین اول. */
  comments: SafetyComment[];
  loading: boolean;
  error: string;
  onRetry: () => void;
};

/** فهرست دیدگاه‌های ویدیو با حالت‌های loading، خطا و خالی. */
export function CommentList({ comments, loading, error, onRetry }: Props) {
  const { ui, textAlign, rowDirection } = useSafetyTheme();

  if (loading) {
    return (
      <View style={styles.state}>
        <ActivityIndicator color={ui.accent} />
        <Text style={[styles.stateText, { color: ui.muted }]}>در حال دریافت دیدگاه‌ها…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.state}>
        <Text style={[styles.stateText, { color: ui.danger }]}>{error}</Text>
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel="تلاش دوباره برای دریافت دیدگاه‌ها"
          style={[styles.retry, { borderColor: ui.border }]}
        >
          <RotateCcw size={14} color={ui.blue} />
          <Text style={[styles.retryText, { color: ui.blue }]}>تلاش دوباره</Text>
        </Pressable>
      </View>
    );
  }

  if (comments.length === 0) {
    return (
      <View style={styles.state}>
        <MessageSquare size={20} color={ui.muted} />
        <Text style={[styles.stateText, { color: ui.muted }]}>هنوز دیدگاهی ثبت نشده است. اولین نفر باشید.</Text>
      </View>
    );
  }

  return (
    <View>
      {comments.map((comment) => (
        <View key={comment.id} style={[styles.item, { borderTopColor: ui.border }]}>
          <View style={[styles.itemMeta, { flexDirection: rowDirection }]}>
            <User size={13} color={ui.muted} />
            <Text style={[styles.author, { color: ui.text, textAlign }]}>
              {comment.authorName || 'همکار ناشناس'}
            </Text>
            <Text style={[styles.time, { color: ui.muted }]}>{formatRelativeTime(comment.createdAt)}</Text>
          </View>
          <Text style={[styles.body, { color: ui.text, textAlign }]}>{comment.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'center', gap: 8, paddingVertical: 16 },
  stateText: { fontSize: 12, lineHeight: 19, textAlign: 'center' },
  retry: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: '700' },
  item: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 9, gap: 4 },
  itemMeta: { alignItems: 'center', gap: 6 },
  author: { flex: 1, fontSize: 12, fontWeight: '800' },
  time: { fontSize: 10.5 },
  body: { fontSize: 12, lineHeight: 19 },
});
