import React from 'react';
import { FlatList, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Film, Play } from 'lucide-react-native';
import { isHttpUrl } from '../safetyVideoSource';
import { formatDuration, toFaDigits } from '../safetyText';
import type { SafetyVideo } from '../safetyTypes';
import { useSafetyTheme } from '../useSafetyTheme';

type Props = {
  videos: SafetyVideo[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** افقی زیر پلیر (موبایل) یا ستونی کنار پلیر (صفحهٔ عریض). */
  horizontal: boolean;
};

/** فهرست ویدیوهای کانال با کاور و عنوان؛ انتخاب هر ویدیو آن را در پلیر پخش می‌کند. */
export function VideoPlaylist({ videos, selectedId, onSelect, horizontal }: Props) {
  const { ui, textAlign, rowDirection, isRTL } = useSafetyTheme();

  const teaserSrc = (url: string) => `${url}#t=0,6`;
  const teaserHtml = (url: string) =>
    `<!DOCTYPE html><html><body style="margin:0;background:#000"><video src="${teaserSrc(url)}" muted autoplay playsinline style="width:100%;height:100%;object-fit:cover"></video></body></html>`;

  const renderItem = ({ item }: { item: SafetyVideo }) => {
    const active = item.id === selectedId;

    return (
      <Pressable
        onPress={() => onSelect(item.id)}
        accessibilityRole="button"
        accessibilityLabel={`پخش ویدیو: ${item.title}`}
        accessibilityState={{ selected: active }}
        aria-pressed={active}
        style={({ pressed }) => [
          styles.item,
          horizontal ? styles.itemHorizontal : styles.itemVertical,
          {
            flexDirection: rowDirection,
            backgroundColor: active ? ui.accentSoft : ui.surfaceAlt,
            borderColor: active ? ui.accent : ui.border,
          },
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={styles.thumbWrap}>
          {item.poster ? (
            <Image source={{ uri: item.poster }} style={styles.thumb} resizeMode="cover" accessible={false} />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <Film size={18} color="rgba(255,255,255,0.55)" />
            </View>
          )}
          {active && isHttpUrl(item.videoUrl ?? '') ? (
            Platform.OS === 'web' ? (
              React.createElement('video', {
                src: teaserSrc(item.videoUrl as string),
                muted: true,
                autoPlay: true,
                playsInline: true,
                style: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover' },
              })
            ) : (
              <WebView
                source={{ html: teaserHtml(item.videoUrl as string) }}
                style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0.85 }}
                scrollEnabled={false}
              />
            )
          ) : null}
          {item.duration ? (
            <View style={styles.duration}>
              <Text style={styles.durationText}>{formatDuration(item.duration)}</Text>
            </View>
          ) : null}
          {active ? (
            <View style={[styles.activeBadge, { backgroundColor: ui.accent }]}>
              <Play size={10} color="#04140E" fill="#04140E" />
              <Text style={styles.activeText}>در حال پخش</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.title, { color: ui.text, textAlign }]} numberOfLines={2}>
          {item.title}
        </Text>
      </Pressable>
    );
  };

  return (
    <View>
      <Text style={[styles.heading, { color: ui.text, textAlign }]}>
        ویدیوهای کانال ({toFaDigits(videos.length)})
      </Text>
      <FlatList
        data={videos}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        horizontal={horizontal}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        initialNumToRender={6}
        contentContainerStyle={horizontal ? styles.horizontalContent : styles.verticalContent}
        style={horizontal ? { direction: isRTL ? 'rtl' : 'ltr' } : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 13, fontWeight: '800', marginBottom: 8 },
  horizontalContent: { gap: 9, paddingVertical: 2 },
  verticalContent: { gap: 8 },
  item: { alignItems: 'center', gap: 9, borderWidth: 1, borderRadius: 12, padding: 7 },
  itemHorizontal: { width: 168 },
  itemVertical: { width: '100%' },
  thumbWrap: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: '#0b1118' },
  thumb: { width: '100%', height: '100%' },
  thumbPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  duration: { position: 'absolute', bottom: 5, left: 5, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.7)' },
  durationText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  activeBadge: { position: 'absolute', top: 5, right: 5, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  activeText: { color: '#04140E', fontSize: 9.5, fontWeight: '800' },
  title: { flex: 1, fontSize: 11.5, fontWeight: '700', lineHeight: 17 },
});
