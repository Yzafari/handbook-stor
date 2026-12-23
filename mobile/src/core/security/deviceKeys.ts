import { Platform } from 'react-native';
import * as forge from 'node-forge';
import { getSecureItem, setSecureItem, deleteSecureItem } from './secureStorage';

const PRIVATE_KEY_KEY = 'handbook.device-private-key.v1';
const PUBLIC_KEY_KEY = 'handbook.device-public-key.v1';
const DEVICE_ID_KEY = 'handbook.device-id.v1';

const isWeb = () => Platform.OS === 'web';

function getSubtle(): SubtleCrypto | null {
  try {
    const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : null;
    return cryptoObj?.subtle ?? null;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function pemToDer(pem: string): Uint8Array {
  const base64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  return base64ToBytes(base64);
}

function derToPem(der: ArrayBuffer, label: 'PUBLIC KEY' | 'PRIVATE KEY'): string {
  const base64 = bytesToBase64(new Uint8Array(der));
  const lines = base64.match(/.{1,64}/g) ?? [base64];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

function generateKeyPairWithForge(): { privateKeyPem: string; publicKeyPem: string } {
  const keyPair = (forge.pki.rsa as any).generateKeyPair({ bits: 2048, e: 0x10001 });
  return {
    privateKeyPem: forge.pki.privateKeyToPem(keyPair.privateKey),
    publicKeyPem: forge.pki.publicKeyToPem(keyPair.publicKey),
  };
}

async function generateWebKeyPair(): Promise<{ privateKeyPem: string; publicKeyPem: string }> {
  const subtle = getSubtle();
  if (!subtle) return generateKeyPairWithForge();
  try {
    const pair = await subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    );
    const spki = await subtle.exportKey('spki', pair.publicKey);
    const pkcs8 = await subtle.exportKey('pkcs8', pair.privateKey);
    return {
      privateKeyPem: derToPem(pkcs8, 'PRIVATE KEY'),
      publicKeyPem: derToPem(spki, 'PUBLIC KEY'),
    };
  } catch {
    return generateKeyPairWithForge();
  }
}

async function generateKeyPair(): Promise<{ privateKeyPem: string; publicKeyPem: string }> {
  if (isWeb()) return generateWebKeyPair();
  return generateKeyPairWithForge();
}

async function signWithWebCrypto(privateKeyPem: string, data: string): Promise<string | null> {
  const subtle = getSubtle();
  if (!subtle || typeof TextEncoder === 'undefined') return null;
  try {
    const key = await subtle.importKey(
      'pkcs8',
      pemToDer(privateKeyPem) as unknown as BufferSource,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = await subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(data),
    );
    return bytesToBase64(new Uint8Array(signature));
  } catch {
    return null;
  }
}

function signWithForge(privateKeyPem: string, data: string): string {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const md = forge.md.sha256.create();
  md.update(data, 'utf8');
  const signature = (privateKey as any).sign(md);
  return forge.util.encode64(signature);
}

export async function getOrCreateDeviceKeyPair(): Promise<{ privateKeyPem: string; publicKeyPem: string }> {
  const existingPrivate = await getSecureItem(PRIVATE_KEY_KEY);
  const existingPublic = await getSecureItem(PUBLIC_KEY_KEY);
  if (existingPrivate && existingPublic) {
    return { privateKeyPem: existingPrivate, publicKeyPem: existingPublic };
  }
  const keyPair = await generateKeyPair();
  await setSecureItem(PRIVATE_KEY_KEY, keyPair.privateKeyPem);
  await setSecureItem(PUBLIC_KEY_KEY, keyPair.publicKeyPem);
  return keyPair;
}

export async function getPrivateKeyPem(): Promise<string | null> {
  return getSecureItem(PRIVATE_KEY_KEY);
}

export async function getPublicKeyPem(): Promise<string | null> {
  return getSecureItem(PUBLIC_KEY_KEY);
}

/**
 * Signs the challenge string with RSA-2048 SHA-256 PKCS#1 v1.5, matching the
 * backend `crypto.verify('sha256', Buffer.from(challenge), publicKey, sig)`.
 * Web uses WebCrypto when available and falls back to node-forge.
 */
export async function signChallenge(privateKeyPem: string, data: string): Promise<string> {
  if (isWeb()) {
    const webSignature = await signWithWebCrypto(privateKeyPem, data);
    if (webSignature) return webSignature;
  }
  return signWithForge(privateKeyPem, data);
}

export async function getDeviceId(): Promise<string | null> {
  return getSecureItem(DEVICE_ID_KEY);
}

export async function setDeviceId(deviceId: string): Promise<void> {
  await setSecureItem(DEVICE_ID_KEY, deviceId);
}

export async function clearDeviceKeys(): Promise<void> {
  await deleteSecureItem(PRIVATE_KEY_KEY);
  await deleteSecureItem(PUBLIC_KEY_KEY);
  await deleteSecureItem(DEVICE_ID_KEY);
}
