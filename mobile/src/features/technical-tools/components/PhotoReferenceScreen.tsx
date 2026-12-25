import React, { useRef, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import {
  Dimensions,
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { ArrowRight, Image as ImageIcon, Minus, Plus, X } from 'lucide-react-native';
import { ToolPdfButton } from './ToolPdfButton';
import { useToolPdf } from '../hooks/useToolPdf';
import { useTheme } from '../../../core/theme/ThemeContext';

type PhotoReferenceScreenProps = {
  title: string;
  source: ImageSourcePropType;
  /** File name inside assets/photos/tools, shown so the image is easy to replace. */
  fileName: string;
};

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

function distanceBetween(touches: readonly any[]) {
  const [a, b] = touches;
  const dx = a.pageX - b.pageX;
  const dy = a.pageY - b.pageY;
  return Math.hypot(dx, dy);
}

/**
 * Information-only tool: the whole content is one reference image. Bundled
 * assets know their own size, so the frame keeps the real aspect ratio
 * instead of cropping the photo. A full-screen zoom viewer is available.
 */
export function PhotoReferenceScreen({ title, source, fileName }: PhotoReferenceScreenProps) {
  const router = useRouter();
  const { isDark } = useTheme();
  const { printing, printPdf } = useToolPdf('');

  const size = Image.resolveAssetSource(source);
  const aspectRatio = size && size.width > 0 && size.height > 0 ? size.width / size.height : 0.75;

  const [zoomVisible, setZoomVisible] = useState(false);
  const [scale, setScale] = useState(1);
  const [translateX, setTranslateX] = useState(0);
  const [translateY, setTranslateY] = useState(0);

  const scaleRef = useRef(1);
  const txRef = useRef(0);
  const tyRef = useRef(0);
  const pinchStartDistance = useRef(0);
  const pinchStartScale = useRef(1);
  const panStart = useRef({ x: 0, y: 0 });
  const lastTap = useRef(0);

  const applyScale = (next: number) => {
    const clamped = Math.min(4, Math.max(1, next));
    setScale(clamped);
    scaleRef.current = clamped;
    if (clamped === 1) {
      setTranslateX(0);
      setTranslateY(0);
      txRef.current = 0;
      tyRef.current = 0;
    }
  };

  const resetZoom = () => applyScale(1);

  const openZoom = () => {
    resetZoom();
    setZoomVisible(true);
  };

  const closeZoom = () => {
    setZoomVisible(false);
    resetZoom();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches || [];
        if (touches.length === 2) {
          pinchStartDistance.current = distanceBetween(touches);
          pinchStartScale.current = scaleRef.current;
        } else if (touches.length === 1) {
          panStart.current = { x: txRef.current, y: tyRef.current };
          const now = Date.now();
          if (now - lastTap.current < 300) {
            if (scaleRef.current > 1) {
              resetZoom();
            } else {
              applyScale(2);
            }
            lastTap.current = 0;
          } else {
            lastTap.current = now;
          }
        }
      },
      onPanResponderMove: (evt, gesture) => {
        const touches = evt.nativeEvent.touches || [];
        if (touches.length === 2 && pinchStartDistance.current > 0) {
          const dist = distanceBetween(touches);
          const newScale = pinchStartScale.current * (dist / pinchStartDistance.current);
          applyScale(newScale);
        } else if (touches.length === 1 && scaleRef.current > 1) {
          const nx = panStart.current.x + gesture.dx;
          const ny = panStart.current.y + gesture.dy;
          setTranslateX(nx);
          setTranslateY(ny);
          txRef.current = nx;
          tyRef.current = ny;
        }
      },
      onPanResponderRelease: (_evt, gesture) => {
        pinchStartDistance.current = 0;
        if (scaleRef.current <= 1 && Math.abs(gesture.dy) > 120) {
          closeZoom();
        }
      },
    })
  ).current;

  const exportPdf = async () => {
    let dataUri: string | null = null;
    try {
      const asset = Asset.fromModule(source as number);
      await asset.downloadAsync();
      const uri = asset.localUri ?? asset.uri;
      if (uri) {
        const base64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        dataUri = `data:image/png;base64,${base64}`;
      }
    } catch {
      dataUri = null;
    }

    await printPdf({
      title,
      subtitle: 'تصویر مرجع ابزار',
      sections: [],
      images: dataUri ? [{ dataUri, caption: `فایل تصویر: assets/photos/tools/${fileName}` }] : [],
      notes: dataUri ? [] : [`فایل تصویر: assets/photos/tools/${fileName}`],
    });
  };

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <View className="flex-row items-center justify-between border-b border-gray-200 bg-white px-4 py-3 dark:border-gray-800 dark:bg-gray-900">
        <TouchableOpacity
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="بازگشت"
          onPress={() => router.back()}
          className="h-10 w-10 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800"
        >
          <ArrowRight size={20} color={isDark ? '#E5E7EB' : '#111827'} />
        </TouchableOpacity>

        <Text className="text-xl font-bold text-gray-900 dark:text-white">{title}</Text>

        <ToolPdfButton busy={printing} onPress={() => void exportPdf()} />
      </View>

      <ScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-5 pb-10">
        <View className="items-center gap-2">
          <ImageIcon size={18} color={isDark ? '#93C5FD' : '#1D4ED8'} />
          <Text className="text-right text-sm leading-6 text-gray-500 dark:text-gray-400">
            تصویر مرجع این بخش
          </Text>
        </View>

        <Pressable
          onPress={openZoom}
          accessibilityRole="imagebutton"
          accessibilityLabel="بزرگ‌نمایی تصویر"
          className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
        >
          <Image
            source={source}
            resizeMode="contain"
            accessibilityRole="image"
            accessibilityLabel={title}
            style={{ width: '100%', aspectRatio }}
          />
        </Pressable>

        <Text className="text-center text-xs leading-6 text-gray-400 dark:text-gray-500">
          برای بزرگ‌نمایی روی تصویر ضربه بزنید
        </Text>

        <Text className="text-right text-[10px] leading-6 text-gray-400 dark:text-gray-500">
          {`فایل تصویر: assets/photos/tools/${fileName}`}
        </Text>
      </ScrollView>

      <Modal visible={zoomVisible} transparent animationType="fade" onRequestClose={closeZoom}>
        <View className="flex-1 bg-black/95">
          <TouchableOpacity
            activeOpacity={1}
            onPress={closeZoom}
            className="absolute right-4 top-12 z-10 h-10 w-10 items-center justify-center rounded-full bg-white/20"
            accessibilityRole="button"
            accessibilityLabel="بستن"
          >
            <X size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <View className="flex-1 items-center justify-center" {...panResponder.panHandlers}>
            <View style={{ transform: [{ scale }, { translateX }, { translateY }] }}>
              <Image
                source={source}
                resizeMode="contain"
                style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT * 0.8 }}
              />
            </View>
          </View>

          <View className="absolute bottom-10 left-0 right-0 flex-row items-center justify-center gap-4">
            <TouchableOpacity
              onPress={() => applyScale(scale - 0.5)}
              className="h-11 w-11 items-center justify-center rounded-full bg-white/20"
              accessibilityRole="button"
              accessibilityLabel="کوچک‌نمایی"
            >
              <Minus size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={resetZoom}
              className="rounded-full bg-white/20 px-4 py-2"
              accessibilityRole="button"
              accessibilityLabel="بازنشانی زوم"
            >
              <Text className="text-sm font-bold text-white">{Math.round(scale * 100)}%</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => applyScale(scale + 0.5)}
              className="h-11 w-11 items-center justify-center rounded-full bg-white/20"
              accessibilityRole="button"
              accessibilityLabel="بزرگ‌نمایی"
            >
              <Plus size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default PhotoReferenceScreen;
