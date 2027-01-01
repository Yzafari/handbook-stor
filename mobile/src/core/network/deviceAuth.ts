import { Platform } from 'react-native';
import { api } from './api';
import { getOrCreateInstallationId } from '../security/installationId';
import { getOrCreateDeviceKeyPair, signChallenge, setDeviceId } from '../security/deviceKeys';

function unwrap<T>(payload: any): T {
  if (payload && typeof payload === 'object' && 'data' in payload) return payload.data as T;
  return payload as T;
}

function devicePlatformForRegister(): 'web' | 'ios' | 'android' {
  if (Platform.OS === 'web') return 'web';
  if (Platform.OS === 'ios') return 'ios';
  return 'android';
}

function devicePlatformForChallenge(): 'WEB' | 'MOBILE' {
  return Platform.OS === 'web' ? 'WEB' : 'MOBILE';
}

export async function registerDevice(identifier: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const { publicKeyPem } = await getOrCreateDeviceKeyPair();
  const response = await api.post('/auth/device/register', {
    identifier,
    installation_id: installationId,
    public_key: publicKeyPem,
    device_info: { platform: devicePlatformForRegister() },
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
    device_info: { platform: devicePlatformForRegister() },
  });
  return unwrap<any>(response.data);
}

export async function verifySecurityAnswer(identifier: string, answer: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const { publicKeyPem } = await getOrCreateDeviceKeyPair();
  const response = await api.post('/auth/login/security-answer', {
    identifier,
    answer,
    installation_id: installationId,
    public_key: publicKeyPem,
    device_info: { platform: devicePlatformForRegister() },
  });
  return unwrap<any>(response.data);
}

export async function issueChallenge(
  purpose: 'LOGIN' | 'DEVICE_REGISTER' | 'OTHER' | 'LOGIN_CLAIM' = 'LOGIN',
  pendingLoginId?: string,
): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const response = await api.post('/auth/login/challenge', {
    installation_id: installationId,
    purpose,
    pending_login_id: pendingLoginId,
    platform: devicePlatformForChallenge(),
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

/**
 * Approves a pending login from a trusted device using the existing
 * verify-challenge flow. The backend verifies the signature against this
 * trusted device's public key and marks the pending login APPROVED. The
 * approving device receives no session tokens; the new device claims its own
 * session with LOGIN_CLAIM after approval.
 */
export async function approvePendingLogin(
  pendingLoginId: string,
): Promise<{ approved: true; pendingLoginId: string; status: 'APPROVED' }> {
  const issued = await issueChallenge('LOGIN', pendingLoginId);
  const result = await signAndVerifyChallenge(
    String(issued.challenge_id || issued.challengeId),
    String(issued.challenge || issued.nonce),
    pendingLoginId,
  );
  const status = String(result?.status || '').toUpperCase();
  if (!result?.approved && status !== 'APPROVED') {
    throw new Error('پاسخ تأیید ورود از سرور معتبر نیست');
  }
  return { approved: true, pendingLoginId, status: 'APPROVED' };
}

/**
 * Initiating device claims its session after approval. The claim challenge is
 * signed with the device key that was registered in the pending login, and
 * can only be consumed once.
 */
export async function claimApprovedLogin(pendingLoginId: string): Promise<any> {
  const issued = await issueChallenge('LOGIN_CLAIM', pendingLoginId);
  return signAndVerifyChallenge(
    String(issued.challenge_id || issued.challengeId),
    String(issued.challenge || issued.nonce),
    pendingLoginId,
  );
}

export async function redeemRecoveryCode(identifier: string, recoveryCode: string): Promise<any> {
  const installationId = await getOrCreateInstallationId();
  const { publicKeyPem } = await getOrCreateDeviceKeyPair();
  const response = await api.post('/auth/recovery/redeem', {
    identifier,
    installation_id: installationId,
    recovery_code: recoveryCode,
    public_key: publicKeyPem,
    device_info: { platform: devicePlatformForRegister() },
  });
  const data = unwrap<any>(response.data);
  if (data?.device_id) await setDeviceId(String(data.device_id));
  return data;
}

export type PendingLoginStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED' | 'CONSUMED' | 'UNKNOWN';

export type PendingLoginSummary = {
  pendingLoginId: string;
  deviceName: string | null;
  deviceType: string | null;
  platform: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string | null;
  expiresAt: string | null;
  resolvedAt: string | null;
  status: PendingLoginStatusValue;
};

export function normalizePendingLoginRow(row: any): PendingLoginSummary | null {
  if (!row || typeof row !== 'object') return null;
  const id = row.pending_login_id ?? row.pendingLoginId ?? row.id;
  if (!id) return null;
  return {
    pendingLoginId: String(id),
    deviceName: row.device_name ?? row.deviceName ?? row.model ?? null,
    deviceType: row.device_type ?? row.deviceType ?? row.platform ?? null,
    platform: row.platform ?? row.device_type ?? row.deviceType ?? null,
    ipAddress: row.ip_address ?? row.ipAddress ?? null,
    userAgent: row.user_agent ?? row.userAgent ?? null,
    createdAt: row.created_at ?? row.createdAt ?? null,
    expiresAt: row.expires_at ?? row.expiresAt ?? null,
    resolvedAt: row.resolved_at ?? row.resolvedAt ?? null,
    status: String(row.status || 'PENDING').toUpperCase() as PendingLoginStatusValue,
  };
}

export async function listPendingLogins(): Promise<PendingLoginSummary[]> {
  const response = await api.get('/auth/pending-logins');
  const rows = unwrap<any>(response.data);
  if (!Array.isArray(rows)) return [];
  return rows.map(normalizePendingLoginRow).filter((item): item is PendingLoginSummary => item !== null);
}

export async function rejectPendingLogin(pendingLoginId: string): Promise<any> {
  const response = await api.post(`/auth/pending-logins/${encodeURIComponent(pendingLoginId)}/reject`);
  return unwrap<any>(response.data);
}

export async function getPendingLoginStatus(pendingLoginId: string): Promise<PendingLoginSummary> {
  const installationId = await getOrCreateInstallationId();
  const { privateKeyPem } = await getOrCreateDeviceKeyPair();
  const timestamp = String(Date.now());
  const proof = await signChallenge(
    privateKeyPem,
    `login-status:${pendingLoginId}:${installationId}:${timestamp}`,
  );
  const response = await api.get('/auth/login/status', {
    params: { pending_login_id: pendingLoginId, installation_id: installationId },
    headers: {
      'x-installation-id': installationId,
      'x-device-timestamp': timestamp,
      'x-device-signature': proof,
    },
  });
  const row = unwrap<any>(response.data) || {};
  const normalized = normalizePendingLoginRow({ pendingLoginId, ...row });
  if (!normalized) {
    return {
      pendingLoginId,
      deviceName: null,
      deviceType: null,
      platform: null,
      ipAddress: null,
      userAgent: null,
      createdAt: null,
      expiresAt: null,
      resolvedAt: null,
      status: 'UNKNOWN',
    };
  }
  return normalized;
}
