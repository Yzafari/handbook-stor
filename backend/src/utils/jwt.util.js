import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL = '30m';
const ALGORITHM = 'HS256';

function getAccessSecret() {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not set');
  return secret;
}

// Password-reset tokens use their own derived key, so an access token can
// never be accepted as a reset token and the other way round.
function getPasswordResetSecret() {
  return crypto
    .createHmac('sha256', getAccessSecret())
    .update('password-reset-token-v1')
    .digest('hex');
}

export function signAccessToken(payload) {
  return jwt.sign(payload, getAccessSecret(), {
    algorithm: ALGORITHM,
    expiresIn: ACCESS_TOKEN_TTL,
  });
}

export function verifyAccessToken(token) {
  const decoded = jwt.verify(token, getAccessSecret(), { algorithms: [ALGORITHM] });
  // دفاع دوم: توکن‌های هدف‌دار (purpose/aud) هرگز access token نیستند.
  if (decoded.aud || decoded.purpose) throw new jwt.JsonWebTokenError('not an access token');
  return decoded;
}

/**
 * Fingerprint of the current password hash for a reset link. The raw hash is
 * never put in the JWT; only this keyed digest is. It changes when the password
 * changes, so reset links issued for an older password stop working.
 */
export function passwordResetFingerprint(passwordHash) {
  if (typeof passwordHash !== 'string' || !passwordHash) return '';
  return crypto
    .createHmac('sha256', getPasswordResetSecret())
    .update(passwordHash)
    .digest('hex');
}

/** Timing-safe comparison for two hex/text fingerprints of equal length. */
export function safeEqualText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Issue a one-time password-reset token. It carries the user's current
 * tokenVersion and the password-hash fingerprint. A successful reset, a new
 * login or a password change all make the token stop working.
 */
export function signPasswordResetToken(payload, expiresIn = PASSWORD_RESET_TTL) {
  return jwt.sign({ ...payload, purpose: 'password_reset' }, getPasswordResetSecret(), {
    algorithm: ALGORITHM,
    expiresIn,
    audience: 'password-reset',
  });
}

export function verifyPasswordResetToken(token) {
  const decoded = jwt.verify(token, getPasswordResetSecret(), {
    algorithms: [ALGORITHM],
    audience: 'password-reset',
  });
  if (decoded.purpose !== 'password_reset' || typeof decoded.sub !== 'string' || !decoded.sub) {
    throw new jwt.JsonWebTokenError('invalid password reset token');
  }
  return decoded;
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateRefreshToken() {
  const token = crypto.randomBytes(32).toString('hex');
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  };
}
