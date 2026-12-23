import * as LocalAuthentication from 'expo-local-authentication';

export async function requireLocalAuth(reason: string = 'Authenticate to sign in'): Promise<boolean> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) return true;
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, disableDeviceFallback: false });
    return result.success;
  } catch {
    return true;
  }
}