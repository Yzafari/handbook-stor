import prisma from '../config/database.js';
import crypto from 'node:crypto';
import { AppError } from '../utils/response.util.js';
import { signAccessToken, generateRefreshToken, hashToken } from '../utils/jwt.util.js';
import { logEvent } from './audit.service.js';
import logger from '../utils/logger.util.js';
import redis from '../config/redis.js';
import { newTrialFields } from './subscription-status.service.js';
import { applySessionPolicy } from './session-policy.service.js';
import { recordLoginAttempt } from './loginAttempt.service.js';
import { hashSecurityAnswer, verifySecurityAnswerHash } from '../utils/securityAnswer.util.js';

const SECURITY_ANSWER_MAX_ATTEMPTS = Number(process.env.SECURITY_ANSWER_MAX_ATTEMPTS || 5);
const SECURITY_ANSWER_LOCK_MS = 15 * 60 * 1000;

const PENDING_TTL_MS = 5 * 60 * 1000;
const STATUS_PROOF_TTL_MS = 5 * 60 * 1000;
const ACTIVATION_MAX_ATTEMPTS = Number(process.env.ACTIVATION_MAX_ATTEMPTS || 5);
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const PUSH_COOLDOWN_MS = 30 * 1000;
const lastPushAt = new Map();

// Safe, public metadata for a pending login. Never include installation id,
// public key, nonces, challenge hashes, tokens, or private data.
export function toSafePendingLogin(p) {
  return {
    pending_login_id: p.id,
    pendingLoginId: p.id,
    device_name: p.model || null,
    deviceName: p.model || null,
    device_type: p.platform || null,
    deviceType: p.platform || null,
    platform: p.platform || null,
    ip_address: p.ipAddress || null,
    ipAddress: p.ipAddress || null,
    user_agent: p.userAgent || null,
    userAgent: p.userAgent || null,
    status: p.status,
    created_at: p.createdAt || null,
    createdAt: p.createdAt || null,
    expires_at: p.expiresAt || null,
    expiresAt: p.expiresAt || null,
    resolved_at: p.resolvedAt || null,
    resolvedAt: p.resolvedAt || null,
  };
}

async function emitPendingLoginEvent(userId, event, payload) {
  if (!userId) return;
  try {
    const { publishToUser } = await import('./realtime.service.js');
    publishToUser(userId, event, payload);
  } catch {
    // Realtime is best effort; web polling still delivers the same state.
  }
}

async function hasConsumedClaim(pendingLoginId) {
  try {
    if (!prisma.deviceChallenge?.findFirst) return false;
    const claimed = await prisma.deviceChallenge.findFirst({
      where: { pendingLoginId, purpose: 'LOGIN_CLAIM', verifiedAt: { not: null } },
      select: { id: true },
    });
    return Boolean(claimed);
  } catch {
    return false;
  }
}

async function ensurePendingDevice(pending) {
  if (!pending || !prisma.device?.findUnique) return;
  const platform = (pending.platform || 'android').toLowerCase();
  const platValue = platform === 'web' ? 'WEB' : 'MOBILE';
  try {
    const existing = await prisma.device.findUnique({
      where: {
        userId_platform_installationId: {
          userId: pending.userId,
          platform: platValue,
          installationId: pending.installationId,
        },
      },
    });
    const now = new Date();
    if (existing) {
      if (!existing.isActive || !existing.publicKey) {
        await prisma.device.update({
          where: { id: existing.id },
          data: {
            status: 'ACTIVE',
            isTrusted: true,
            isActive: true,
            publicKey: pending.publicKey || existing.publicKey || null,
            lastSeenAt: now,
            lastActivityAt: now,
          },
        });
      }
      return;
    }
    if (!pending.publicKey) return;
    await prisma.device.create({
      data: {
        userId: pending.userId,
        platform: platValue,
        installationId: pending.installationId,
        status: 'ACTIVE',
        isTrusted: true,
        isActive: true,
        publicKey: pending.publicKey,
        ipAddress: pending.ipAddress,
        userAgent: pending.userAgent,
        lastSeenAt: now,
        lastActivityAt: now,
        deviceModel: pending.model,
        os: pending.osVersion,
        appVersion: pending.appVersion,
      },
    });
  } catch {
    // Best effort: claim still verifies against the device row when present.
  }
}

function getPushCooldownModel() {
  return prisma.pushCooldown || prisma.pushDedup || prisma.authPushCooldown || prisma.loginPushCooldown || prisma.pushCooldownEntry || null;
}

export async function acquirePushCooldown(userId) {
  const key = `push:cooldown:${userId}`;
  // Prefer Redis for cluster-safe cooldown.
  try {
    if (redis && typeof redis.set === 'function' && (redis.isReady || redis.isOpen)) {
      const res = await redis.set(key, '1', { NX: true, PX: PUSH_COOLDOWN_MS });
      if (res === 'OK' || res === true) return true;
      return false;
    }
  } catch (e) {
    // fall through to DB
  }
  const model = getPushCooldownModel();
  if (model) {
    try {
      const now = new Date();
      const existing = await model.findUnique({ where: { key } });
      if (existing && existing.expiresAt && new Date(existing.expiresAt) > now) {
        return false;
      }
      await model.upsert({
        where: { key },
        create: { key, expiresAt: new Date(now.getTime() + PUSH_COOLDOWN_MS) },
        update: { expiresAt: new Date(now.getTime() + PUSH_COOLDOWN_MS) },
      });
      return true;
    } catch (e) {
      // fall through
    }
  }
  // Last-resort process-local fallback.
  const now = Date.now();
  const last = lastPushAt.get(userId) || 0;
  if (now - last < PUSH_COOLDOWN_MS) return false;
  lastPushAt.set(userId, now);
  return true;
}

function getIp(req) {
  return req?.ip || null;
}
function getUa(req) {
  return req?.headers?.['user-agent'] || null;
}
function getAcceptLanguage(req) {
  return req?.headers?.['accept-language'] || null;
}

function validatePublicKey(publicKey) {
  if (publicKey == null) return null;
  const key = String(publicKey).trim();
  if (!key) return null;
  let parsed;
  try {
    if (key.includes('BEGIN')) {
      parsed = crypto.createPublicKey(key);
    } else {
      parsed = crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
    }
  } catch {
    throw new AppError(400, 'INVALID_PUBLIC_KEY', 'کلید عمومی نامعتبر است');
  }
  const type = parsed?.asymmetricKeyType;
  if (type !== 'rsa') {
    throw new AppError(400, 'INVALID_PUBLIC_KEY', 'فقط کلید RSA پشتیبانی می‌شود');
  }
  const details = parsed.export({ format: 'jwk' });
  // modulus length check via key size
  const modulus = parsed.export({ type: 'spki', format: 'der' });
  if (!modulus || modulus.length < 256) {
    throw new AppError(400, 'WEAK_PUBLIC_KEY', 'کلید عمومی ضعیف است');
  }
  return key;
}

// No account is created automatically here: unknown identifiers get the same
// generic answer and a login attempt row, so spam cannot fill the database.
async function findUserByIdentifier(identifier) {
  if (!identifier) return null;
  return prisma.user.findUnique({ where: { identifier } });
}

export async function deviceRegister(body = {}, req = null) {
  const identifier = body.identifier;
  if (!identifier) throw new AppError(400, 'VALIDATION_ERROR', 'identifier الزامی است');
  const installationId = body.installation_id || body.installationId;
  if (!installationId) throw new AppError(400, 'VALIDATION_ERROR', 'installation_id الزامی است');
  const publicKey = validatePublicKey(body.public_key || body.publicKey || null);
  const deviceInfo = body.device_info || body.deviceInfo || {};
  const user = await findUserByIdentifier(identifier);
  const userInfo = { identifier, phoneNumber: user?.phoneNumber || null, userId: user?.id || null };
  if (!user || user.isActive === false) {
    await recordLoginAttempt({ ...userInfo, action: 'LOGIN_INIT', outcome: 'FAILED', reason: 'UNKNOWN_ACCOUNT', req, installationId });
    return { requires_activation_code: true };
  }

  const trustedDevices = await prisma.device.findMany({
    where: { userId: user.id, isTrusted: true, isActive: true },
  });

  if (trustedDevices.length === 0) {
    await recordLoginAttempt({ ...userInfo, action: 'LOGIN_INIT', outcome: 'FAILED', reason: 'NO_TRUSTED_DEVICE', req, installationId });
    // A user-defined security question lets the owner confirm a new device.
    if (user.securityQuestion && user.securityAnswerHash) {
      return { requires_security_answer: true, security_question: user.securityQuestion };
    }
    return { requires_activation_code: true };
  }

    const pending = await prisma.pendingLogin.create({
      data: {
        userId: user.id,
        installationId,
        publicKey,
        platform: deviceInfo.platform || null,
        model: deviceInfo.model || null,
        osVersion: deviceInfo.os_version || deviceInfo.osVersion || null,
        appVersion: deviceInfo.app_version || deviceInfo.appVersion || null,
        ipAddress: getIp(req),
        userAgent: getUa(req),
        status: 'PENDING',
        expiresAt: new Date(Date.now() + PENDING_TTL_MS),
      },
    });
    await prisma.adminNotification.create({
      data: {
        pendingLoginId: pending.id,
        type: 'LoginRequest',
        payload: {
          userId: user.id,
          installationId,
          ipAddress: getIp(req),
          userAgent: getUa(req),
          model: deviceInfo.model || null,
        },
      },
    });
    // Push notification to trusted devices (best effort), with cooldown.
    try {
      const cooldownOk = await acquirePushCooldown(user.id);
      if (cooldownOk) {
        const trustedWithTokens = await prisma.device.findMany({
          where: { userId: user.id, isTrusted: true, isActive: true, fcmToken: { not: null } },
          select: { fcmToken: true },
        });
        const tokens = trustedWithTokens.map((d) => d.fcmToken).filter(Boolean);
        if (tokens.length) {
          const { sendFcmBatch } = await import('./fcm.service.js');
          const result = await sendFcmBatch({
            tokens,
            title: 'درخواست ورود جدید',
            body: `IP: ${getIp(req) || '-'}`,
            data: { pendingLoginId: pending.id, type: 'LoginRequest' },
          });
          if (result?.configured === false) {
            logger.warn('FCM not configured; pending login created without push', { reason: result.reason, pendingLoginId: pending.id });
          } else {
            const okCount = (result?.results || []).filter((r) => r.success).length;
            const failCount = (result?.results || []).filter((r) => !r.success).length;
            logger.info('Push dispatch for pending login', { pendingLoginId: pending.id, okCount, failCount });
            for (const r of result?.results || []) {
              if (!r.success) logger.warn('FCM dispatch failure', { token: r.token?.slice(0, 8), errorCode: r.errorCode, kind: r.kind });
            }
          }
        }
      }
    } catch (e) {
      logger.warn('Push dispatch failed (best effort)', { message: e?.message });
    }
    await logEvent({ userId: user.id, action: 'PENDING_LOGIN_CREATED', req });
    await recordLoginAttempt({ ...userInfo, action: 'LOGIN_INIT', outcome: 'PENDING', req, installationId });
    await emitPendingLoginEvent(user.id, 'pending-login:created', toSafePendingLogin(pending));
    return { status: 'pending', pending_login_id: pending.id };
}

export async function activate(body = {}, req = null) {
  const identifier = body.identifier;
  const installationId = body.installation_id || body.installationId;
  const code = body.code;
  if (!identifier || !installationId || !code) {
    throw new AppError(400, 'VALIDATION_ERROR', 'identifier, installation_id و code الزامی هستند');
  }
  const user = await prisma.user.findUnique({ where: { identifier } });
  const ac = await prisma.activationCode.findUnique({ where: { code } });
  const userInfo = { identifier, phoneNumber: user?.phoneNumber || null, userId: user?.id || null };
  if (!user) {
    await recordLoginAttempt({ ...userInfo, action: 'ACTIVATION_FAILED', outcome: 'FAILED', reason: 'UNKNOWN_ACCOUNT', req, installationId });
    throw new AppError(400, 'INVALID_CODE', 'کد فعال‌سازی نامعتبر است');
  }
  if (!ac) {
    await recordLoginAttempt({ ...userInfo, action: 'ACTIVATION_FAILED', outcome: 'FAILED', reason: 'INVALID_CODE', req, installationId });
    throw new AppError(400, 'INVALID_CODE', 'کد فعال‌سازی نامعتبر است');
  }
  const maxAttempts = ac.maxAttempts || ACTIVATION_MAX_ATTEMPTS;
  const attempts = ac.attempts || 0;
  if (ac.status === 'LOCKED' || attempts >= maxAttempts) {
    if (ac.status !== 'LOCKED') {
      await prisma.activationCode.update({ where: { id: ac.id }, data: { status: 'LOCKED', lockedAt: new Date() } });
    }
    throw new AppError(423, 'CODE_LOCKED', 'کد فعال‌سازی قفل شده است');
  }
  if (ac.status !== 'ACTIVE' || ac.usedAt) {
    throw new AppError(400, 'CODE_USED', 'کد فعال‌سازی قبلاً استفاده شده است');
  }
  if (ac.expiresAt < new Date()) {
    await prisma.activationCode.update({ where: { id: ac.id }, data: { status: 'EXPIRED' } });
    throw new AppError(400, 'CODE_EXPIRED', 'کد فعال‌سازی منقضی شده است');
  }
  // The code must be issued for this account: either bound to its user id or
  // to its identifier. Unbound codes are rejected.
  if (!ac.userId && !ac.identifier) {
    await recordLoginAttempt({ ...userInfo, action: 'ACTIVATION_FAILED', outcome: 'FAILED', reason: 'UNBOUND_CODE', req, installationId });
    throw new AppError(400, 'INVALID_CODE', 'کد فعال‌سازی نامعتبر است');
  }
  if (ac.userId && ac.userId !== user.id) {
    await prisma.activationCode.update({ where: { id: ac.id }, data: { attempts: { increment: 1 } } });
    const fresh = await prisma.activationCode.findUnique({ where: { id: ac.id } });
    if ((fresh?.attempts || 0) >= maxAttempts) {
      await prisma.activationCode.update({ where: { id: ac.id }, data: { status: 'LOCKED', lockedAt: new Date() } });
    }
    await recordLoginAttempt({ ...userInfo, action: 'ACTIVATION_FAILED', outcome: 'FAILED', reason: 'CODE_ACCOUNT_MISMATCH', req, installationId });
    throw new AppError(400, 'INVALID_CODE', 'کد فعال‌سازی نامعتبر است');
  }
  if (ac.identifier && ac.identifier !== identifier) {
    await recordLoginAttempt({ ...userInfo, action: 'ACTIVATION_FAILED', outcome: 'FAILED', reason: 'CODE_IDENTIFIER_MISMATCH', req, installationId });
    throw new AppError(400, 'INVALID_CODE', 'کد فعال‌سازی نامعتبر است');
  }

  await prisma.activationCode.update({
    where: { id: ac.id },
    data: { status: 'USED', usedAt: new Date(), userId: user.id, identifier: ac.identifier || identifier, attempts },
  });

  // upsert device as trusted
  const deviceInfo = body.device_info || body.deviceInfo || {};
  const platform = (deviceInfo.platform || 'android').toLowerCase();
  const platEnum = platform === 'web' ? 'WEB' : 'MOBILE';
  const platValue = platEnum;

  let device = await prisma.device.findUnique({
    where: { userId_platform_installationId: { userId: user.id, platform: platValue, installationId } },
  });
  if (device) {
    device = await prisma.device.update({
      where: { id: device.id },
      data: {
        status: 'ACTIVE',
        isTrusted: true,
        isActive: true,
        revokedAt: null,
        publicKey: validatePublicKey(body.public_key || body.publicKey || device.publicKey),
        ipAddress: getIp(req),
        userAgent: getUa(req),
        acceptLanguage: getAcceptLanguage(req),
        lastSeenAt: new Date(),
        lastActivityAt: new Date(),
      },
    });
  } else {
    device = await prisma.device.create({
      data: {
        userId: user.id,
        platform: platValue,
        installationId,
        status: 'ACTIVE',
        isTrusted: true,
        isActive: true,
        publicKey: validatePublicKey(body.public_key || body.publicKey || null),
        ipAddress: getIp(req),
        userAgent: getUa(req),
        acceptLanguage: getAcceptLanguage(req),
        lastSeenAt: new Date(),
        lastActivityAt: new Date(),
        deviceModel: deviceInfo.model || null,
        os: deviceInfo.os_version || deviceInfo.osVersion || null,
        appVersion: deviceInfo.app_version || deviceInfo.appVersion || null,
      },
    });
  }

  // issue tokens
  const { token: refreshToken, tokenHash, expiresAt } = generateRefreshToken();
  await applySessionPolicy(prisma, { userId: user.id, platform: platValue });
  const session = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      deviceId: device.id,
      tokenHash,
      platform: platValue === 'WEB' ? 'WEB' : 'MOBILE',
      status: 'ACTIVE',
      expiresAt,
      ip: getIp(req),
      userAgent: getUa(req),
    },
  });

  const accessToken = signAccessToken({
    user_id: user.id,
    device_id: device.id,
    session_id: null,
    sid: session?.id,
    sub: user.id,
    role: user.role,
  });

  // Generate single-use recovery codes (best effort) for trusted-device loss.
  let recoveryCodes = [];
  if (prisma.recoveryCode) {
    try {
      for (let i = 0; i < 8; i += 1) {
        const plain = crypto.randomBytes(10).toString('hex').toUpperCase();
        const pepper = process.env.RECOVERY_CODE_PEPPER || process.env.JWT_ACCESS_SECRET || 'recovery-pepper';
        const hash = crypto.createHmac('sha256', pepper).update(plain).digest('hex');
        await prisma.recoveryCode.create({ data: { userId: user.id, codeHash: hash, expiresAt: null } });
        recoveryCodes.push(plain);
      }
    } catch (e) {
      logger.warn('Recovery code generation failed', { message: e?.message });
      recoveryCodes = [];
    }
  }

  await logEvent({ userId: user.id, action: 'DEVICE_ACTIVATED', req });
  return { access_token: accessToken, refresh_token: refreshToken, device_id: device.id, recovery_codes: recoveryCodes };
}

export async function loginInit(body = {}, req = null) {
  return deviceRegister(body, req);
}

// Passwordless login on a new device confirmed by the user's own security
// question. A correct answer marks the new device trusted and creates an
// already-approved pending login; the device still claims its session with
// the LOGIN_CLAIM challenge signed by its key.
export async function verifySecurityAnswer(body = {}, req = null) {
  const identifier = body.identifier;
  const installationId = body.installation_id || body.installationId;
  const answer = body.answer ?? body.security_answer ?? body.securityAnswer;
  if (!identifier || !installationId || !answer) {
    throw new AppError(400, 'VALIDATION_ERROR', 'identifier، installation_id و answer الزامی هستند');
  }
  const publicKey = validatePublicKey(body.public_key || body.publicKey || null);
  const user = await findUserByIdentifier(identifier);
  const userInfo = { identifier, phoneNumber: user?.phoneNumber || null, userId: user?.id || null };

  const fail = async (reason) => {
    await recordLoginAttempt({ ...userInfo, action: 'SECURITY_ANSWER_FAILED', outcome: 'FAILED', reason, req, installationId });
    throw new AppError(400, 'INVALID_SECURITY_ANSWER', 'پاسخ سوال امنیتی نادرست است');
  };

  if (!user || user.isActive === false || !user.securityAnswerHash) {
    return fail('NO_SECURITY_QUESTION');
  }
  const now = new Date();
  if (user.securityAnswerLockedUntil && user.securityAnswerLockedUntil > now) {
    return fail('LOCKED');
  }
  if (user.securityAnswerLockedUntil && user.securityAnswerLockedUntil <= now) {
    await prisma.user.update({
      where: { id: user.id },
      data: { securityAnswerAttempts: 0, securityAnswerLockedUntil: null },
    });
  }

  if (!verifySecurityAnswerHash(answer, user.securityAnswerHash)) {
    const nextAttempts = (user.securityAnswerAttempts || 0) + 1;
    const update = { securityAnswerAttempts: nextAttempts };
    if (nextAttempts >= SECURITY_ANSWER_MAX_ATTEMPTS) {
      update.securityAnswerLockedUntil = new Date(Date.now() + SECURITY_ANSWER_LOCK_MS);
    }
    await prisma.user.update({ where: { id: user.id }, data: update });
    return fail('WRONG_ANSWER');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { securityAnswerAttempts: 0, securityAnswerLockedUntil: null },
  });

  const deviceInfo = body.device_info || body.deviceInfo || {};
  const pending = await prisma.pendingLogin.create({
    data: {
      userId: user.id,
      installationId,
      publicKey,
      platform: deviceInfo.platform || null,
      model: deviceInfo.model || null,
      osVersion: deviceInfo.os_version || deviceInfo.osVersion || null,
      appVersion: deviceInfo.app_version || deviceInfo.appVersion || null,
      ipAddress: getIp(req),
      userAgent: getUa(req),
      status: 'APPROVED',
      expiresAt: new Date(Date.now() + PENDING_TTL_MS),
      resolvedAt: new Date(),
    },
  });
  await ensurePendingDevice(pending);
  await logEvent({ userId: user.id, action: 'SECURITY_ANSWER_VERIFIED', req });
  await recordLoginAttempt({ ...userInfo, action: 'SECURITY_ANSWER_VERIFIED', outcome: 'SUCCESS', req, installationId });
  return {
    status: 'APPROVED',
    approved: true,
    pending_login_id: pending.id,
    pendingLoginId: pending.id,
    expires_at: pending.expiresAt,
    expiresAt: pending.expiresAt,
  };
}

export async function listPendingLogins(userId) {
  if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'احراز هویت لازم است');
  const now = new Date();
  try {
    if (prisma.pendingLogin?.updateMany) {
      await prisma.pendingLogin.updateMany({
        where: { userId, status: 'PENDING', expiresAt: { lte: now } },
        data: { status: 'EXPIRED', resolvedAt: now },
      });
    }
  } catch {
    // Listing still returns only active rows even if expiry cleanup fails.
  }
  const rows = await prisma.pendingLogin.findMany({
    where: { userId, status: 'PENDING', expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
  });
  return (Array.isArray(rows) ? rows : []).map(toSafePendingLogin);
}

function verifyStatusProof(pending, options = {}) {
  const installationId = options.installationId;
  const timestamp = options.timestamp;
  const signature = options.signature;
  if (!installationId || !timestamp || !signature) return false;
  if (!pending.publicKey) return false;
  if (!pending.installationId || pending.installationId !== installationId) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > STATUS_PROOF_TTL_MS) return false;
  const message = `login-status:${pending.id}:${installationId}:${timestamp}`;
  try {
    let key = pending.publicKey;
    if (typeof key === 'string' && !key.includes('BEGIN')) {
      key = crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
    }
    return crypto.verify(
      'sha256',
      Buffer.from(message),
      key,
      Buffer.from(String(signature), 'base64'),
    );
  } catch {
    return false;
  }
}

export async function getPendingLoginStatus(pendingLoginId, options = {}) {
  const id = typeof pendingLoginId === 'string' ? pendingLoginId.trim() : '';
  if (!id) throw new AppError(400, 'VALIDATION_ERROR', 'pending_login_id الزامی است');
  const installationId = options.installationId || null;
  const userId = options.userId || null;
  const timestamp = options.timestamp || null;
  const signature = options.signature || null;
  if (!installationId && !userId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'installation_id الزامی است');
  }
  // An unauthenticated caller must prove possession of the initiating device
  // key. A guessed pending_login_id plus installation_id is not enough.
  if (!userId && !(installationId && timestamp && signature)) {
    throw new AppError(401, 'UNAUTHORIZED', 'احراز هویت لازم است');
  }
  const pending = await prisma.pendingLogin.findUnique({ where: { id } });
  if (!pending) throw new AppError(404, 'NOT_FOUND', 'درخواست ورود یافت نشد');
  if (userId) {
    if (pending.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'درخواست ورود یافت نشد');
    }
  } else if (!verifyStatusProof(pending, { installationId, timestamp, signature })) {
    throw new AppError(401, 'UNAUTHORIZED', 'احراز هویت لازم است');
  }

  let status = String(pending.status || 'PENDING').toUpperCase();
  const now = new Date();
  if (status === 'PENDING' && pending.expiresAt && new Date(pending.expiresAt) <= now) {
    try {
      await prisma.pendingLogin.update({ where: { id: pending.id }, data: { status: 'EXPIRED', resolvedAt: now } });
    } catch {
      // Report the derived status even if the write fails.
    }
    status = 'EXPIRED';
  }
  if (status === 'APPROVED') {
    if (await hasConsumedClaim(pending.id)) status = 'CONSUMED';
  }

  const safe = toSafePendingLogin(pending);
  safe.status = status;
  return safe;
}

export async function approvePendingLogin(id, req = null) {
  const pending = await prisma.pendingLogin.findUnique({ where: { id } });
  if (!pending) throw new AppError(404, 'NOT_FOUND', 'درخواست یافت نشد');
  const actorUserId = req?.user?.id || null;
  if (actorUserId && pending.userId !== actorUserId) {
    throw new AppError(404, 'NOT_FOUND', 'درخواست یافت نشد');
  }
  if (pending.status !== 'PENDING') throw new AppError(400, 'INVALID_STATUS', 'وضعیت نامعتبر است');
  if (pending.expiresAt < new Date()) {
    try {
      await prisma.pendingLogin.update({ where: { id }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
    } catch {}
    await emitPendingLoginEvent(pending.userId, 'pending-login:resolved', { pending_login_id: pending.id, status: 'EXPIRED' });
    throw new AppError(400, 'EXPIRED', 'درخواست منقضی شده است');
  }

  // Approval only marks the pending login APPROVED and makes the initiating
  // device able to claim its own session. The approving device never receives
  // session tokens for the new device.
  const updated = await prisma.pendingLogin.updateMany({
    where: { id, status: 'PENDING' },
    data: { status: 'APPROVED', resolvedAt: new Date() },
  });
  if (!updated || updated.count !== 1) {
    throw new AppError(400, 'INVALID_STATUS', 'وضعیت نامعتبر است');
  }
  const approvedPending = await prisma.pendingLogin.findUnique({ where: { id } });
  await ensurePendingDevice(approvedPending || pending);

  await logEvent({ userId: pending.userId, action: 'PENDING_LOGIN_APPROVED', req });
  await emitPendingLoginEvent(pending.userId, 'pending-login:resolved', { pending_login_id: id, status: 'APPROVED' });
  return {
    success: true,
    approved: true,
    pending_login_id: pending.id,
    pendingLoginId: pending.id,
    status: 'APPROVED',
  };
}

export async function rejectPendingLogin(id, actor = null) {
  const pending = await prisma.pendingLogin.findUnique({ where: { id } });
  if (!pending) throw new AppError(404, 'NOT_FOUND', 'درخواست یافت نشد');
  const actorUserId = typeof actor === 'string' ? actor : (actor?.user?.id || null);
  if (actorUserId && pending.userId !== actorUserId) {
    throw new AppError(404, 'NOT_FOUND', 'درخواست یافت نشد');
  }
  if (pending.status !== 'PENDING') throw new AppError(400, 'INVALID_STATUS', 'وضعیت نامعتبر است');
  if (pending.expiresAt < new Date()) {
    try {
      await prisma.pendingLogin.update({ where: { id }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
    } catch {}
    await emitPendingLoginEvent(pending.userId, 'pending-login:resolved', { pending_login_id: id, status: 'EXPIRED' });
    throw new AppError(400, 'EXPIRED', 'درخواست منقضی شده است');
  }
  await prisma.pendingLogin.update({ where: { id }, data: { status: 'REJECTED', resolvedAt: new Date() } });
  // Log the rejection with the account identifier and phone for the admin panel.
  try {
    const user = await prisma.user.findUnique({
      where: { id: pending.userId },
      select: { identifier: true, phoneNumber: true },
    });
    await recordLoginAttempt({
      identifier: user?.identifier || null,
      phoneNumber: user?.phoneNumber || null,
      userId: pending.userId,
      action: 'LOGIN_REJECTED',
      outcome: 'REJECTED',
      reason: 'REJECTED_BY_TRUSTED_DEVICE',
      installationId: pending.installationId,
    });
  } catch { /* logging must not break rejection */ }
  await logEvent({ userId: pending.userId, action: 'PENDING_LOGIN_REJECTED' });
  await emitPendingLoginEvent(pending.userId, 'pending-login:resolved', { pending_login_id: id, status: 'REJECTED' });
  return { success: true, pending_login_id: pending.id, status: 'REJECTED' };
}

export async function issueChallenge(body = {}, req = null) {
  const installationId = body.installation_id || body.installationId;
  const pendingLoginId = body.pending_login_id || body.pendingLoginId || null;
  const platformRaw = body.platform || body.device_platform || body.devicePlatform;
  if (!installationId) throw new AppError(400, 'VALIDATION_ERROR', 'installation_id الزامی است');

  const purposeRaw = body.purpose || body.challenge_purpose || body.challengePurpose || body.type || null;
  let purpose = purposeRaw ? String(purposeRaw).toUpperCase() : null;
  if (!purpose) {
    const path = String(req?.path || req?.originalUrl || req?.url || '').toLowerCase();
    if (path.includes('/login/')) purpose = 'LOGIN';
    else if (path.includes('/device/')) purpose = 'DEVICE_REGISTER';
    else purpose = 'OTHER';
  }
  if (purpose === 'LOGIN_CHALLENGE' || purpose === 'SIGN_IN') purpose = 'LOGIN';
  if (purpose === 'DEVICE' || purpose === 'REGISTER_DEVICE') purpose = 'DEVICE_REGISTER';

  const device = await prisma.device.findFirst({ where: { installationId, isActive: true } });
  if (!device || !device.publicKey) throw new AppError(401, 'UNAUTHORIZED', 'دستگاه نامعتبر است');
  if (platformRaw) {
    const p = String(platformRaw).toUpperCase();
    if (p !== device.platform) throw new AppError(400, 'INVALID_PLATFORM', 'پلتفرم نامعتبر است');
  }

  if (purpose === 'LOGIN' || purpose === 'LOGIN_CLAIM') {
    if (!pendingLoginId) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'pending_login_id الزامی است');
    }
  }
  if (pendingLoginId) {
    const pl = await prisma.pendingLogin.findUnique({ where: { id: pendingLoginId } });
    if (!pl || pl.userId !== device.userId) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
    }
    const isClaim = purpose === 'LOGIN_CLAIM';
    if (isClaim) {
      // The initiating device may claim the session only after approval and
      // only once. The claim challenge is bound to the initiating installation.
      if (pl.status !== 'APPROVED') {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
      }
      if (pl.installationId && pl.installationId !== installationId) {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر است');
      }
      if (await hasConsumedClaim(pl.id)) {
        throw new AppError(409, 'CONSUMED', 'درخواست ورود قبلاً تکمیل شده است');
      }
    } else {
      if (pl.status !== 'PENDING' || pl.expiresAt < new Date()) {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
      }
      // The initiating device signs for itself; any other device must be a
      // trusted active device of the same user (approval from a known device).
      if (pl.installationId && pl.installationId !== installationId && !device.isTrusted) {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر است');
      }
    }
  }

  // Server generates a cryptographically random single-use challenge.
  const challenge = crypto.randomBytes(32).toString('hex');
  const challengeHash = crypto.createHash('sha256').update(challenge).digest('hex');
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);

  const rec = await prisma.deviceChallenge.create({
    data: {
      userId: device.userId,
      platform: device.platform,
      installationId,
      purpose,
      otpHash: challengeHash,
      expiresAt,
      pendingLoginId: purpose === 'LOGIN' ? pendingLoginId : (pendingLoginId || null),
      attempts: 0,
      maxAttempts: 5,
    },
  });

  await logEvent({ userId: device.userId, action: 'CHALLENGE_ISSUED', req });
  return {
    challenge_id: rec.id,
    challengeId: rec.id,
    challenge,
    nonce: challenge,
    expires_at: expiresAt,
    expiresAt,
  };
}

// Aliases for compatibility.
export const requestChallenge = issueChallenge;
export const createChallenge = issueChallenge;
export const issueDeviceChallenge = issueChallenge;
export const checkPushCooldown = acquirePushCooldown;
export const tryPushCooldown = acquirePushCooldown;

export async function verifyChallenge(body = {}, req = null) {
  const installationId = body.installation_id || body.installationId;
  const signature = body.signature;
  const pendingLoginId = body.pending_login_id || body.pendingLoginId || null;
  const challengeId = body.challenge_id || body.challengeId || body.challengeID || body.id || null;
  const challenge = body.challenge || body.nonce || null;

  if (!installationId || !signature) {
    throw new AppError(400, 'VALIDATION_ERROR', 'installation_id و signature الزامی هستند');
  }
  if (!challengeId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'challenge_id الزامی است');
  }

  const device = await prisma.device.findFirst({ where: { installationId, isActive: true } });
  if (!device || !device.publicKey) throw new AppError(401, 'UNAUTHORIZED', 'دستگاه نامعتبر است');

  let ch = null;
  if (prisma.deviceChallenge) {
    ch = await prisma.deviceChallenge.findUnique({ where: { id: challengeId } });
  }
  if (!ch) throw new AppError(400, 'INVALID_CHALLENGE', 'چالش نامعتبر یا ناشناخته است');
  if (ch.userId !== device.userId || ch.platform !== device.platform || ch.installationId !== installationId) {
    throw new AppError(400, 'UNBOUND_CHALLENGE', 'چالش به این دستگاه بسته نیست');
  }
  if (ch.verifiedAt) throw new AppError(409, 'REPLAY_DETECTED', 'چالش قبلاً استفاده شده است');
  if (ch.expiresAt < new Date()) throw new AppError(400, 'CHALLENGE_EXPIRED', 'چالش منقضی شده است');
  const max = ch.maxAttempts || 5;
  if ((ch.attempts || 0) >= max) throw new AppError(423, 'CHALLENGE_LOCKED', 'چالش قفل شده است');

  const purpose = String(ch.purpose || body.purpose || body.challenge_purpose || body.challengePurpose || '').toUpperCase() || (ch.pendingLoginId ? 'LOGIN' : 'OTHER');
  const isLogin = purpose === 'LOGIN' || String(req?.path || req?.originalUrl || '').toLowerCase().includes('login') || Boolean(body.login);

  const isClaim = purpose === 'LOGIN_CLAIM';
  if (isLogin || isClaim || ch.pendingLoginId || pendingLoginId) {
    const plId = pendingLoginId || ch.pendingLoginId;
    if (!plId) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'pending_login_id الزامی است');
    }
    if (ch.pendingLoginId && pendingLoginId && ch.pendingLoginId !== pendingLoginId) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر است');
    }
    if (isLogin && !ch.pendingLoginId) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'چالش به درخواست ورود بسته نیست');
    }
    const pl = await prisma.pendingLogin.findUnique({ where: { id: plId } });
    if (!pl || pl.userId !== device.userId) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
    }
    if (isClaim) {
      if (ch.purpose !== 'LOGIN_CLAIM' || pl.status !== 'APPROVED') {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
      }
      if (pl.installationId && pl.installationId !== installationId) {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر است');
      }
    } else {
      if (pl.status !== 'PENDING' || pl.expiresAt < new Date()) {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
      }
      if (pl.installationId && pl.installationId !== installationId && !device.isTrusted) {
        throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر است');
      }
    }
  }

  // Verify the challenge value matches the stored hash. If client omitted the
  // nonce, fall back to the challenge id itself (server-issued token).
  const challengeValue = challenge || challengeId;
  const challengeHash = crypto.createHash('sha256').update(String(challengeValue)).digest('hex');
  if (challengeHash !== ch.otpHash) {
    if (challenge) {
      await prisma.deviceChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } }).catch(() => {});
      const fresh = await prisma.deviceChallenge.findUnique({ where: { id: ch.id } });
      if ((fresh?.attempts || 0) >= (fresh?.maxAttempts || 5)) {
        await prisma.deviceChallenge.update({ where: { id: ch.id }, data: { expiresAt: new Date(0) } }).catch(() => {});
      }
      throw new AppError(400, 'INVALID_CHALLENGE', 'چالش نامعتبر است');
    }
    throw new AppError(400, 'INVALID_CHALLENGE', 'چالش نامعتبر است');
  }

  const ts = body.timestamp || body.ts;
  if (ts) {
    const t = new Date(ts);
    if (!Number.isNaN(t.getTime())) {
      const age = Date.now() - t.getTime();
      if (age > CHALLENGE_TTL_MS || age < -60 * 1000) {
        throw new AppError(400, 'STALE_CHALLENGE', 'چالش منقضی شده است');
      }
    }
  }

  let valid = false;
  const messageToVerify = challenge || challengeId;
  try {
    let key = device.publicKey;
    if (typeof key === 'string' && !key.includes('BEGIN')) {
      try {
        key = crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
      } catch {
        // keep original; may be PEM-like or unsupported
      }
    }
    valid = crypto.verify('sha256', Buffer.from(messageToVerify), key, Buffer.from(signature, 'base64'));
  } catch (e) {
    valid = false;
  }
  if (!valid) {
    await prisma.deviceChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } }).catch(() => {});
    const fresh = await prisma.deviceChallenge.findUnique({ where: { id: ch.id } });
    if ((fresh?.attempts || 0) >= (fresh?.maxAttempts || 5)) {
      await prisma.deviceChallenge.update({ where: { id: ch.id }, data: { expiresAt: new Date(0) } }).catch(() => {});
    }
    try {
      const failedUser = await prisma.user.findUnique({
        where: { id: device.userId },
        select: { identifier: true, phoneNumber: true },
      });
      await recordLoginAttempt({
        identifier: failedUser?.identifier || null,
        phoneNumber: failedUser?.phoneNumber || null,
        userId: device.userId,
        action: 'LOGIN_FAILED',
        outcome: 'FAILED',
        reason: 'INVALID_SIGNATURE',
        installationId,
        req,
      });
    } catch { /* logging must not break verification */ }
    throw new AppError(401, 'UNAUTHORIZED', 'امضای نامعتبر است');
  }

  const consumed = await prisma.deviceChallenge.updateMany({
    where: { id: ch.id, verifiedAt: null },
    data: { verifiedAt: new Date() },
  });
  if (!consumed || consumed.count !== 1) {
    throw new AppError(409, 'REPLAY_DETECTED', 'چالش قبلاً استفاده شده است');
  }

  const user = await prisma.user.findUnique({ where: { id: device.userId } });

  if (ch.pendingLoginId && !isClaim) {
    // Approval came from a trusted device. It only marks the pending login
    // APPROVED; the approving device receives no session tokens for the new
    // device. The initiating device claims its own session with LOGIN_CLAIM.
    const approved = await prisma.pendingLogin.updateMany({
      where: { id: ch.pendingLoginId, status: 'PENDING' },
      data: { status: 'APPROVED', resolvedAt: new Date() },
    });
    if (!approved || approved.count !== 1) {
      throw new AppError(400, 'INVALID_PENDING_LOGIN', 'درخواست ورود نامعتبر یا منقضی است');
    }
    const pending = await prisma.pendingLogin.findUnique({ where: { id: ch.pendingLoginId } }).catch(() => null);
    if (pending) await ensurePendingDevice(pending);
    await emitPendingLoginEvent(user.id, 'pending-login:resolved', { pending_login_id: ch.pendingLoginId, status: 'APPROVED' });
    await logEvent({ userId: user.id, action: 'PENDING_LOGIN_APPROVED', req });
    await logEvent({ userId: user.id, action: 'CHALLENGE_VERIFIED', req });
    return {
      approved: true,
      status: 'APPROVED',
      pending_login_id: ch.pendingLoginId,
      pendingLoginId: ch.pendingLoginId,
    };
  }

  if (isClaim) {
    // Persist the final CONSUMED status atomically so only one claim can win,
    // even if two claim challenges raced. The initiating device gets its own
    // session only after this transition succeeds.
    const claimed = await prisma.pendingLogin.updateMany({
      where: { id: ch.pendingLoginId, status: 'APPROVED' },
      data: { status: 'CONSUMED' },
    });
    if (!claimed || claimed.count !== 1) {
      throw new AppError(409, 'CONSUMED', 'درخواست ورود قبلاً تکمیل شده است');
    }
    await emitPendingLoginEvent(user.id, 'pending-login:resolved', { pending_login_id: ch.pendingLoginId, status: 'CONSUMED' });
  }

  const { token: refreshToken, tokenHash, expiresAt } = generateRefreshToken();
  const sessionPlatform = device.platform === 'WEB' ? 'WEB' : 'MOBILE';
  await applySessionPolicy(prisma, { userId: user.id, platform: sessionPlatform });
  const session = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      deviceId: device.id,
      tokenHash,
      platform: sessionPlatform,
      status: 'ACTIVE',
      expiresAt,
      ip: req?.ip ?? null,
      userAgent: req?.headers?.['user-agent'] ?? null,
    },
  });
  const accessToken = signAccessToken({
    user_id: user.id,
    device_id: device.id,
    session_id: null,
    sid: session?.id,
    sub: user.id,
    role: user.role,
  });
  await logEvent({ userId: user.id, action: 'CHALLENGE_VERIFIED', req });
  return { access_token: accessToken, refresh_token: refreshToken, device_id: device.id };
}

// Recovery flow: redeem a single-use recovery code to regain access.
export async function redeemRecoveryCode(body = {}, req = null) {
  const identifier = body.identifier;
  const installationId = body.installation_id || body.installationId;
  const recoveryCode = body.recovery_code || body.recoveryCode || body.code;
  if (!identifier || !installationId || !recoveryCode) {
    throw new AppError(400, 'VALIDATION_ERROR', 'identifier, installation_id و recovery_code الزامی هستند');
  }
  const user = await prisma.user.findUnique({ where: { identifier } });
  if (!user) {
    // Same generic error as a wrong code so the response never reveals whether
    // the account exists.
    await recordLoginAttempt({ identifier, action: 'RECOVERY_FAILED', outcome: 'FAILED', reason: 'UNKNOWN_ACCOUNT', req, installationId });
    throw new AppError(400, 'INVALID_RECOVERY_CODE', 'کد بازیابی نامعتبر است');
  }

  if (!prisma.recoveryCode) throw new AppError(503, 'NOT_AVAILABLE', 'بازیابی در دسترس نیست');

  const pepper = process.env.RECOVERY_CODE_PEPPER || process.env.JWT_ACCESS_SECRET || 'recovery-pepper';
  const codeHash = crypto.createHmac('sha256', pepper).update(String(recoveryCode)).digest('hex');
  const rc = await prisma.recoveryCode.findUnique({ where: { codeHash } });
  if (!rc || rc.userId !== user.id) {
    await recordLoginAttempt({ identifier, phoneNumber: user.phoneNumber || null, userId: user.id, action: 'RECOVERY_FAILED', outcome: 'FAILED', reason: 'INVALID_RECOVERY_CODE', req, installationId });
    throw new AppError(400, 'INVALID_RECOVERY_CODE', 'کد بازیابی نامعتبر است');
  }
  const max = rc.maxAttempts || 5;
  if (rc.lockedAt || (rc.attempts || 0) >= max) {
    if (!rc.lockedAt) await prisma.recoveryCode.update({ where: { id: rc.id }, data: { lockedAt: new Date() } });
    throw new AppError(423, 'RECOVERY_CODE_LOCKED', 'کد بازیابی قفل شده است');
  }
  if (rc.usedAt) throw new AppError(400, 'RECOVERY_CODE_USED', 'کد بازیابی قبلاً استفاده شده است');
  if (rc.expiresAt && new Date(rc.expiresAt) < new Date()) {
    throw new AppError(400, 'RECOVERY_CODE_EXPIRED', 'کد بازیابی منقضی شده است');
  }

  const consumed = await prisma.recoveryCode.updateMany({ where: { id: rc.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!consumed || consumed.count !== 1) throw new AppError(409, 'RECOVERY_CODE_USED', 'کد بازیابی قبلاً استفاده شده است');

  // Activate device as trusted.
  const deviceInfo = body.device_info || body.deviceInfo || {};
  const platform = (deviceInfo.platform || 'android').toLowerCase();
  const platEnum = platform === 'web' ? 'WEB' : 'MOBILE';
  const platValue = platEnum;

  let device = await prisma.device.findUnique({
    where: { userId_platform_installationId: { userId: user.id, platform: platValue, installationId } },
  });
  if (device) {
    device = await prisma.device.update({
      where: { id: device.id },
      data: { status: 'ACTIVE', isTrusted: true, isActive: true, revokedAt: null, lastSeenAt: new Date(), lastActivityAt: new Date() },
    });
  } else {
    device = await prisma.device.create({
      data: {
        userId: user.id,
        platform: platValue,
        installationId,
        status: 'ACTIVE',
        isTrusted: true,
        isActive: true,
        lastSeenAt: new Date(),
        lastActivityAt: new Date(),
      },
    });
  }

  const { token: refreshToken, tokenHash, expiresAt } = generateRefreshToken();
  await applySessionPolicy(prisma, { userId: user.id, platform: platValue });
  const session = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      deviceId: device.id,
      tokenHash,
      platform: platValue === 'WEB' ? 'WEB' : 'MOBILE',
      status: 'ACTIVE',
      expiresAt,
      ip: getIp(req),
      userAgent: getUa(req),
    },
  });
  const accessToken = signAccessToken({
    user_id: user.id,
    device_id: device.id,
    session_id: null,
    sid: session?.id,
    sub: user.id,
    role: user.role,
  });
  await logEvent({ userId: user.id, action: 'RECOVERY_CODE_REDEEMED', req });
  return { access_token: accessToken, refresh_token: refreshToken, device_id: device.id };
}

// Aliases for recovery.
export const recoverWithCode = redeemRecoveryCode;
export const recoveryRedeem = redeemRecoveryCode;
export const useRecoveryCode = redeemRecoveryCode;
