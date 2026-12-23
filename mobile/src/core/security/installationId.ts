import * as Crypto from 'expo-crypto';
import { getSecureItem, setSecureItem, deleteSecureItem } from './secureStorage';

const KEY = 'handbook.installationId';

async function randomHex(byteCount: number): Promise<string> {
  try {
    const bytes = await Crypto.getRandomBytesAsync(byteCount);
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    const bytes = new Uint8Array(byteCount);
    const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : null;
    if (cryptoObj?.getRandomValues) {
      cryptoObj.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
}

export async function getOrCreateInstallationId(): Promise<string> {
  const existing = await getSecureItem(KEY);
  if (existing && existing.length >= 16) return existing;
  const id = await randomHex(32);
  await setSecureItem(KEY, id);
  return id;
}

export async function clearInstallationId(): Promise<void> {
  await deleteSecureItem(KEY);
}
