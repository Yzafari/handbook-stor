import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/**
 * Shared secure-storage adapter.
 *
 * Native: expo-secure-store (Keychain / Keystore), never touched on web.
 * Web: IndexedDB is preferred. localStorage is only a fallback when IndexedDB
 * is unavailable, and an in-memory map is the last resort (for example during
 * static export). Web storage is NOT hardware-backed: data on the same origin
 * is readable by browser scripts. It is used only for device key material and
 * the installation id needed by the passwordless flow.
 */

const isWeb = Platform.OS === 'web';
const DB_NAME = 'handbook-secure-storage';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const memoryFallback = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let activeBackend: 'secure-store' | 'indexeddb' | 'localstorage' | 'memory' = isWeb ? 'memory' : 'secure-store';

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function openWebDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function webGet(key: string): Promise<string | null> {
  if (hasIndexedDb()) {
    const db = await openWebDb();
    if (db) {
      const value = await new Promise<string | null>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(key);
          req.onsuccess = () => {
            activeBackend = 'indexeddb';
            resolve(typeof req.result === 'string' ? req.result : null);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (value !== null) return value;
      // IndexedDB worked but the key is missing; still check the legacy
      // localStorage fallback before giving up.
    }
  }
  const storage = getLocalStorage();
  if (storage) {
    try {
      const value = storage.getItem(key);
      if (value !== null) {
        activeBackend = 'localstorage';
        return value;
      }
    } catch {
      // Ignore blocked storage.
    }
  }
  return memoryFallback.get(key) ?? null;
}

async function webSet(key: string, value: string): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openWebDb();
    if (db) {
      const ok = await new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
      if (ok) {
        activeBackend = 'indexeddb';
        memoryFallback.delete(key);
        return;
      }
    }
  }
  const storage = getLocalStorage();
  if (storage) {
    try {
      storage.setItem(key, value);
      activeBackend = 'localstorage';
      return;
    } catch {
      // Ignore quota / blocked storage and fall through to memory.
    }
  }
  memoryFallback.set(key, value);
  activeBackend = 'memory';
}

async function webDelete(key: string): Promise<void> {
  if (hasIndexedDb()) {
    const db = await openWebDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }
  const storage = getLocalStorage();
  if (storage) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore blocked storage.
    }
  }
  memoryFallback.delete(key);
}

export async function getSecureItem(key: string): Promise<string | null> {
  if (isWeb) return webGet(key);
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function setSecureItem(key: string, value: string): Promise<void> {
  if (isWeb) {
    await webSet(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function deleteSecureItem(key: string): Promise<void> {
  if (isWeb) {
    await webDelete(key);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Key may not exist.
  }
}

/** Which storage is currently backing secrets. Useful for diagnostics/UI. */
export function getSecureStorageBackend(): 'secure-store' | 'indexeddb' | 'localstorage' | 'memory' {
  return isWeb ? activeBackend : 'secure-store';
}
