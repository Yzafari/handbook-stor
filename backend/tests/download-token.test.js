import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_ACCESS_SECRET = 'unit-test-secret-unit-test-secret-1234';
const { signDownloadToken, verifyDownloadToken } = await import('../src/utils/download-token.js');
const { signAccessToken, verifyAccessToken } = await import('../src/utils/jwt.util.js');

test('download token round-trips', () => {
  const t = signDownloadToken({ sub: 'u1', purpose: 'document-content', docId: 'd1' });
  assert.equal(verifyDownloadToken(t).docId, 'd1');
});
test('download token is NOT accepted as an access token', () => {
  const t = signDownloadToken({ sub: 'u1', purpose: 'document-content', docId: 'd1' });
  assert.throws(() => verifyAccessToken(t));
});
test('access token is NOT accepted as a download token', () => {
  const t = signAccessToken({ sub: 'u1', role: 'USER', tokenVersion: 0 });
  assert.throws(() => verifyDownloadToken(t));
});
test('even a token signed with the access secret is rejected when it carries purpose', () => {
  const t = jwt.sign({ sub: 'u1', purpose: 'document-content' }, process.env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: '60s' });
  assert.throws(() => verifyAccessToken(t));
});
