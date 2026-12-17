import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

const KEY = 'handbook.installationId';

export async function getOrCreateInstallationId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY);
  if (existing && existing.length >= 16) return existing;
  const bytes = await Crypto.getRandomBytesAsync(32);
  const id = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY, id);
  return id;
}
