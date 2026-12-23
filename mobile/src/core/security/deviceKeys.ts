import * as SecureStore from 'expo-secure-store';
import * as forge from 'node-forge';

const PRIVATE_KEY_KEY = 'handbook.device-private-key.v1';
const PUBLIC_KEY_KEY = 'handbook.device-public-key.v1';
const DEVICE_ID_KEY = 'handbook.device-id.v1';

export async function getOrCreateDeviceKeyPair(): Promise<{ privateKeyPem: string; publicKeyPem: string }> {
  const existingPrivate = await SecureStore.getItemAsync(PRIVATE_KEY_KEY);
  const existingPublic = await SecureStore.getItemAsync(PUBLIC_KEY_KEY);
  if (existingPrivate && existingPublic) {
    return { privateKeyPem: existingPrivate, publicKeyPem: existingPublic };
  }
  const keyPair = (forge.pki.rsa as any).generateKeyPair({ bits: 2048, e: 0x10001 });
  const privateKeyPem = forge.pki.privateKeyToPem(keyPair.privateKey);
  const publicKeyPem = forge.pki.publicKeyToPem(keyPair.publicKey);
  await SecureStore.setItemAsync(PRIVATE_KEY_KEY, privateKeyPem, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  await SecureStore.setItemAsync(PUBLIC_KEY_KEY, publicKeyPem, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  return { privateKeyPem, publicKeyPem };
}

export async function getPrivateKeyPem(): Promise<string | null> {
  return SecureStore.getItemAsync(PRIVATE_KEY_KEY);
}

export async function getPublicKeyPem(): Promise<string | null> {
  return SecureStore.getItemAsync(PUBLIC_KEY_KEY);
}

export async function signChallenge(privateKeyPem: string, data: string): Promise<string> {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const md = forge.md.sha256.create();
  md.update(data, 'utf8');
  const signature = (privateKey as any).sign(md);
  return forge.util.encode64(signature);
}

export async function getDeviceId(): Promise<string | null> {
  return SecureStore.getItemAsync(DEVICE_ID_KEY);
}

export async function setDeviceId(deviceId: string): Promise<void> {
  await SecureStore.setItemAsync(DEVICE_ID_KEY, deviceId, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function clearDeviceKeys(): Promise<void> {
  await SecureStore.deleteItemAsync(PRIVATE_KEY_KEY);
  await SecureStore.deleteItemAsync(PUBLIC_KEY_KEY);
  await SecureStore.deleteItemAsync(DEVICE_ID_KEY);
}