import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useSubscriptionStatus } from '../../features/subscription/SubscriptionStatusContext';
import {
  SUBSCRIPTION_REQUIRED_MESSAGE,
  isPublicAuthPath,
  isRestrictedAllowedPath,
  normalizePath,
} from './accessState';

function SplashScreen() {
  return (
    <View style={styles.splash}>
      <ActivityIndicator size="large" color="#18D68C" />
      <Text style={styles.splashText}>هندبوک توزیع</Text>
    </View>
  );
}

/**
 * Global route guard for the 4-state access machine:
 * - loading: splash only, no main screen mounts
 * - UNAUTHENTICATED: only /login, /signup and auth helper routes
 * - TRIAL_ACTIVE / PLAN_ACTIVE: full app; auth routes redirect home
 * - EXPIRED_LIMITED: only restricted shell, market, subscription and account support
 */
export function AccessGuard({ children }: React.PropsWithChildren) {
  const { accessState } = useSubscriptionStatus();
  const pathname = usePathname();
  const router = useRouter();
  const lastAlertRef = useRef<string | null>(null);
  const path = normalizePath(pathname);

  useEffect(() => {
    if (accessState === 'loading') return;

    if (accessState === 'UNAUTHENTICATED') {
      if (!isPublicAuthPath(path)) router.replace('/login');
      return;
    }

    if (accessState === 'EXPIRED_LIMITED') {
      if (isRestrictedAllowedPath(path)) return;
      if (lastAlertRef.current !== path) {
        lastAlertRef.current = path;
        Alert.alert('نیاز به اشتراک', SUBSCRIPTION_REQUIRED_MESSAGE);
      }
      router.replace('/restricted/marketplace' as Href);
      return;
    }

    // TRIAL_ACTIVE / PLAN_ACTIVE
    if (isPublicAuthPath(path) || path === '/restricted' || path.startsWith('/restricted/')) {
      router.replace('/');
    }
  }, [accessState, path, router]);

  useEffect(() => {
    if (path !== '/login') lastAlertRef.current = null;
  }, [path]);

  if (accessState === 'loading') return <SplashScreen />;

  if (accessState === 'UNAUTHENTICATED') {
    return isPublicAuthPath(path) ? <>{children}</> : null;
  }

  if (accessState === 'EXPIRED_LIMITED') {
    return isRestrictedAllowedPath(path) ? <>{children}</> : null;
  }

  if (isPublicAuthPath(path) || path === '/restricted' || path.startsWith('/restricted/')) {
    return null;
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: '#06152B' },
  splashText: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
});
