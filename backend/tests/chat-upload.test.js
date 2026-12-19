import 'dotenv/config';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';

const tempUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-upload-'));
process.env.UPLOAD_DIR = tempUploads;

const {
  uploadChatAttachment,
  saveChatAttachment,
  sanitizeFileName,
} = await import('../src/modules/chat/chat.upload.js');

const app = express();
app.post('/upload', uploadChatAttachment, async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ code: 'FILE_REQUIRED' });
    const attachment = await saveChatAttachment(req.file);
    return res.status(201).json({ data: attachment });
  } catch (error) {
    return next(error);
  }
});
app.use((error, req, res, next) => {
  res.status(error.status || 500).json({ code: error.code || 'ERROR', message: error.message });
});

const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tempUploads, { recursive: true, force: true });
});

function upload(buffer, filename, type) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type }), filename);
  return fetch(`${base}/upload`, { method: 'POST', body: form });
}

test('sanitizeFileName strips paths and control characters', () => {
  assert.equal(sanitizeFileName('../../etc/passwd.pdf'), 'passwd.pdf');
  assert.equal(sanitizeFileName('..\\..\\evil\u0000.pdf'), 'evil.pdf');
  assert.equal(sanitizeFileName('', 'fallback.pdf'), 'fallback.pdf');
});

test('file larger than 2MB is rejected with 413', async () => {
  const large = Buffer.alloc(2 * 1024 * 1024 + 10, 1);
  const response = await upload(large, 'big.pdf', 'application/pdf');
  assert.equal(response.status, 413);
  const body = await response.json();
  assert.equal(body.code, 'UPLOAD_ERROR');
});

test('MIME and extension must match', async () => {
  const pdf = Buffer.from('%PDF-1.4\nhello');
  const wrongExt = await upload(pdf, 'report.png', 'application/pdf');
  assert.equal(wrongExt.status, 415);

  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ff0000' } })
    .png()
    .toBuffer();
  const wrongMime = await upload(png, 'photo.pdf', 'image/png');
  assert.equal(wrongMime.status, 415);

  const unsupported = await upload(Buffer.from('MZ'), 'tool.exe', 'application/octet-stream');
  assert.equal(unsupported.status, 415);
});

test('PDF content must match its signature and is stored unchanged', async () => {
  const fake = await upload(Buffer.from('not a pdf'), 'fake.pdf', 'application/pdf');
  assert.equal(fake.status, 415);
  assert.equal((await fake.json()).code, 'UNSUPPORTED_FILE_TYPE');

  const pdf = Buffer.from('%PDF-1.4\noriginal pdf bytes\n');
  const response = await upload(pdf, 'report.pdf', 'application/pdf');
  assert.equal(response.status, 201);
  const { data } = await response.json();
  assert.match(data.url, /^\/uploads\/chat\/chat-[0-9a-f-]+\.pdf$/);
  assert.equal(data.mimeType, 'application/pdf');
  assert.equal(data.name, 'report.pdf');
  const stored = fs.readFileSync(path.join(tempUploads, 'chat', path.basename(data.url)));
  assert.deepEqual(stored, pdf);
});

test('images are converted server-side to JPEG and downsampled to at most 1600px', async () => {
  const png = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#00ff00' } })
    .png()
    .toBuffer();
  const response = await upload(png, 'photo.png', 'image/png');
  assert.equal(response.status, 201);
  const { data } = await response.json();
  assert.equal(data.mimeType, 'image/jpeg');
  assert.match(data.url, /^\/uploads\/chat\/chat-[0-9a-f-]+\.jpg$/);
  assert.equal(data.width, 1600);
  assert.equal(data.height, 800);
  const stored = fs.readFileSync(path.join(tempUploads, 'chat', path.basename(data.url)));
  assert.equal(stored[0], 0xff);
  assert.equal(stored[1], 0xd8);
});
