import { Platform } from 'react-native';

/**
 * Local authentication adapter.
 *
 * Native: expo-local-authentication (biometric / device passcode). The module
 * is loaded lazily inside the native branch so web bundles never call it.
 *
 * Web: biometric hardware is not reachable through expo-local-authentication.
 * WebAuthn/passkey assertion is not wired without RP + credential enrolment,
 * so the web flow is explicitly degraded: the shared approval UI shows a
 * confirm modal and this module returns true only when the caller passed
 * `explicitConfirmation: true`. It never auto-approves.
 */

export type LocalAuthMethod = 'biometric' | 'explicit-confirm' | 'unavailable';

export type LocalAuthCapability = {
  platform: 'native' | 'web';
  available: boolean;
  degraded: boolean;
  method: LocalAuthMethod;
  reason?: string;
};

export type LocalAuthOptions = {
  explicitConfirmation?: boolean;
  reason?: string;
};

function loadNativeLocalAuth(): any | null {
  if (Platform.OS === 'web') return null;
  try {
    // Lazy require keeps the native-only module out of web execution paths.
    // eslint-disable-next-line global-require
    return require('expo-local-authentication');
  } catch {
    return null;
  }
}

function webHasWebAuthn(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof (window as any).PublicKeyCredential !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      Boolean((navigator as any).credentials)
    );
  } catch {
    return false;
  }
}

export async function getLocalAuthCapability(): Promise<LocalAuthCapability> {
  if (Platform.OS === 'web') {
    return {
      platform: 'web',
      available: false,
      degraded: true,
      method: 'explicit-confirm',
      reason: webHasWebAuthn() ? 'webauthn-not-enrolled' : 'webauthn-unavailable',
    };
  }
  const module = loadNativeLocalAuth();
  if (!module) {
    return { platform: 'native', available: false, degraded: true, method: 'explicit-confirm', reason: 'module-unavailable' };
  }
  try {
    const hasHardware = await module.hasHardwareAsync();
    const isEnrolled = await module.isEnrolledAsync();
    if (hasHardware && isEnrolled) {
      return { platform: 'native', available: true, degraded: false, method: 'biometric' };
    }
    return { platform: 'native', available: false, degraded: true, method: 'explicit-confirm', reason: 'biometric-not-enrolled' };
  } catch {
    return { platform: 'native', available: false, degraded: true, method: 'explicit-confirm', reason: 'biometric-unavailable' };
  }
}

export function isWebLocalAuthDegraded(): boolean {
  return Platform.OS === 'web';
}

/**
 * Returns true only after a successful local authentication, or after an
 * explicit user confirmation in the UI (`explicitConfirmation`). Never returns
 * true automatically on web or when biometric hardware is unavailable.
 */
export async function requireLocalAuth(
  reason: string = 'ورود را تأیید کنید',
  options: LocalAuthOptions = {},
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return options.explicitConfirmation === true;
  }
  const capability = await getLocalAuthCapability();
  if (capability.available) {
    const module = loadNativeLocalAuth();
    if (!module) return options.explicitConfirmation === true;
    try {
      const result = await module.authenticateAsync({
        promptMessage: reason || options.reason || 'ورود را تأیید کنید',
        disableDeviceFallback: false,
      });
      return Boolean(result?.success);
    } catch {
      return options.explicitConfirmation === true;
    }
  }
  // No hardware / not enrolled: require the explicit in-app confirmation.
  return options.explicitConfirmation === true;
}
