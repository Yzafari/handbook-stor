import jwt from 'jsonwebtoken';
import { createHmac } from 'node:crypto';

const AUDIENCE = 'document-content';

// کلید جدا از access token؛ توکن دانلود با این کلید هرگز به‌عنوان access token معتبر نیست.
function signingKey() {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not set');
  return createHmac('sha256', secret).update('handbook:document-download-token:v1').digest();
}

export function signDownloadToken(claims, expiresIn = '60s') {
  return jwt.sign(claims, signingKey(), { algorithm: 'HS256', expiresIn, audience: AUDIENCE });
}

export function verifyDownloadToken(token) {
  return jwt.verify(token, signingKey(), { algorithms: ['HS256'], audience: AUDIENCE });
}
