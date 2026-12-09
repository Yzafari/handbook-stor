import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

export function useRotatingIndex(count: number, intervalMs = 5000) {
  const [index, setIndex] = useState(0);
  const [restart, setRestart] = useState(0);
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [holding, setHolding] = useState(false);

  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setIndex((current) => (count > 0 ? Math.min(current, count - 1) : 0));
  }, [count]);

  useEffect(() => {
    if (count < 2 || !focused || !appActive || holding) return undefined;
    const id = setInterval(() => setIndex((current) => (current + 1) % count), intervalMs);
    return () => clearInterval(id);
  }, [count, intervalMs, focused, appActive, holding, restart]);

  const goTo = useCallback((next: number) => {
    if (count < 1) return;
    setIndex(((next % count) + count) % count);
    setRestart((value) => value + 1);
  }, [count]);

  return { index, goTo, setHolding };
}
