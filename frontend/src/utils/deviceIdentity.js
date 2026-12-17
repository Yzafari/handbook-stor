const ID_KEY = 'handbook.browserInstallationId';
const DB_NAME = 'handbook-device';
const STORE = 'keys';

function randomId() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function getBrowserInstallationId() {
  let id = localStorage.getItem(ID_KEY);
  if (!id || id.length < 16) {
    id = randomId();
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getOrCreateDeviceKeyPair() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const getReq = store.get('deviceKey');
    getReq.onsuccess = async () => {
      if (getReq.result) {
        resolve(getReq.result);
        return;
      }
      const pair = await crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign', 'verify'],
      );
      const exported = await crypto.subtle.exportKey('spki', pair.publicKey);
      const publicKeyB64 = btoa(String.fromCharCode(...new Uint8Array(exported)));
      const record = { privateKey: pair.privateKey, publicKey: publicKeyB64 };
      store.put(record, 'deviceKey');
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function signChallenge(privateKey, data) {
  const enc = new TextEncoder().encode(data);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, enc);
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
