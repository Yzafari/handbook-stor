import crypto from 'node:crypto';

function pepper() {
  return process.env.SECURITY_ANSWER_PEPPER || process.env.RECOVERY_CODE_PEPPER || process.env.JWT_ACCESS_SECRET || 'security-answer-pepper';
}

// Normalize so small typing differences (case, extra spaces) still match.
export function normalizeSecurityAnswer(answer) {
  return String(answer ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function hashSecurityAnswer(answer) {
  return crypto.createHmac('sha256', pepper()).update(normalizeSecurityAnswer(answer)).digest('hex');
}

export function verifySecurityAnswerHash(answer, storedHash) {
  if (!storedHash) return false;
  const candidate = Buffer.from(hashSecurityAnswer(answer), 'hex');
  const expected = Buffer.from(String(storedHash), 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}
