import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type AnimatedDiagramFrameProps = {
  variant: 'wind' | 'sweep';
  animated: boolean;
  /** Wind speed in m/s, used only by the wind variant. */
  windSpeed?: number;
  children: React.ReactNode;
};

const WIND_COLOR = '#0EA5E9';

function WindArrow({ opacity }: { opacity: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', opacity }}>
      <View style={{ width: 42, height: 2, backgroundColor: WIND_COLOR, borderRadius: 2 }} />
      <View
        style={{
          width: 0,
          height: 0,
          borderTopWidth: 4,
          borderBottomWidth: 4,
          borderLeftWidth: 7,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: WIND_COLOR,
        }}
      />
    </View>
  );
}

/**
 * Adds the animated layer of a diagram: drifting wind arrows (mechanical check)
 * or a vertical level sweep (pit cross-section). The overlay never captures
 * touches, so the screen below keeps scrolling normally.
 */
export function AnimatedDiagramFrame({
  variant,
  animated,
  windSpeed = 0,
  children,
}: AnimatedDiagramFrameProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animated) {
      progress.stopAnimation();
      progress.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: variant === 'wind' ? 1700 : 2800,
        easing: Easing.linear,
        // Native driver is not available on the web build.
        useNativeDriver: Platform.OS !== 'web',
      })
    );

    loop.start();

    return () => loop.stop();
  }, [animated, progress, variant]);

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-46, 96] });
  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(1, size.height - 26)],
  });

  const arrowCount = windSpeed > 0 ? Math.min(3, 1 + Math.floor(windSpeed / 12)) : 0;

  return (
    <View
      className="relative"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
    >
      {children}

      {animated && variant === 'wind' && arrowCount > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: 18, left: 6, transform: [{ translateX }] }}
        >
          {Array.from({ length: arrowCount }).map((_, index) => (
            <View key={index} style={{ marginBottom: 12 }}>
              <WindArrow opacity={0.85 - index * 0.15} />
            </View>
          ))}
        </Animated.View>
      ) : null}

      {animated && variant === 'sweep' && size.height > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: 26,
            opacity: 0.55,
            transform: [{ translateY }],
          }}
        >
          <LinearGradient
            colors={['transparent', '#38BDF8', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}