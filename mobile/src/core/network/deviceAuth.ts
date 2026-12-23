import { api } from './api';
import { getOrCreateInstallationId } from '../security/installationId';
import { getOrCreateDeviceKeyPair, getPublicKeyPem, signChallenge, setDeviceId } from '../security/deviceKeys';

function unwrap<T>(payload: any): T {
  if (payload && typeof payload === 'object' && 'data' in payload) return payload.data as T;
  return payload as T;
}

export async function registerDevice(identifier: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const { publicKeyPem } = await getOrCreateDeviceKeyPair();
  const response = await api.post('/auth/device/register', {
    identifier,
    installation_id: installationId,
    public_key: publicKeyPem,
    device_info: { platform: 'android' },
  });
  const data = unwrap<any>(response.data);
  if (data?.device_id) await setDeviceId(String(data.device_id));
  return data;
}

export async function initLogin(identifier: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const { publicKeyPem } = await getOrCreateDeviceKeyPair();
  const response = await api.post('/auth/login/init', {
    identifier,
    installation_id: installationId,
    public_key: publicKeyPem,
    device_info: { platform: 'android' },
  });
  return unwrap<any>(response.data);
}

export async function issueChallenge(purpose: 'LOGIN' | 'DEVICE_REGISTER' | 'OTHER' = 'LOGIN', pendingLoginId?: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const response = await api.post('/auth/login/challenge', {
    installation_id: installationId,
    purpose,
    pending_login_id: pendingLoginId,
    platform: 'MOBILE',
  });
  return unwrap<any>(response.data);
}

export async function verifyChallenge(challengeId: string, nonce: string, signature: string, pendingLoginId?: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const response = await api.post('/auth/login/verify-challenge', {
    installation_id: installationId,
    challenge_id: challengeId,
    challenge: nonce,
    signature,
    pending_login_id: pendingLoginId,
  });
  return unwrap<any>(response.data);
}

export async function signAndVerifyChallenge(challengeId: string, nonce: string, pendingLoginId?: string): Promise<any> {
  const { privateKeyPem } = await getOrCreateDeviceKeyPair();
  const signature = await signChallenge(privateKeyPem, nonce);
  return verifyChallenge(challengeId, nonce, signature, pendingLoginId);
}

export async function redeemRecoveryCode(identifier: string, recoveryCode: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const { publicKeyPem } = await getOrCreateDeviceKeyPair();
  const response = await api.post('/auth/recovery/redeem', {
    identifier,
    installation_id: installationId,
    recovery_code: recoveryCode,
    public_key: publicKeyPem,
    device_info: { platform: 'android' },
  });
  const data = unwrap<any>(response.data);
  if (data?.device_id) await setDeviceId(String(data.device_id));
  return data;
}