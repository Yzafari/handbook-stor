import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVideoHtml, isHttpUrl } from '../src/features/safety/safetyVideoSource.ts';

test('only http(s) links are accepted', () => {
  assert.equal(isHttpUrl('https://example.com/a.mp4'), true);
  assert.equal(isHttpUrl('http://example.com/a.mp4'), true);
  assert.equal(isHttpUrl('ftp://example.com/a.mp4'), false);
  assert.equal(isHttpUrl('javascript:alert(1)'), false);
  assert.equal(isHttpUrl('file:///etc/passwd'), false);
});

test('the player html is a plain video with standard controls and no iframe', () => {
  const html = buildVideoHtml('https://example.com/a.mp4?x=1&y="2"', 'https://example.com/p.jpg');

  assert.match(html, /<video controls autoplay playsinline preload="auto"/);
  assert.ok(html.includes('src="https://example.com/a.mp4?x=1&amp;y=&quot;2&quot;"'));
  assert.ok(html.includes('poster="https://example.com/p.jpg"'));
  assert.ok(html.includes("postMessage('playing')"));
  assert.ok(html.includes("postMessage('error')"));
  assert.doesNotMatch(html, /<iframe/);
});

test('an unsafe poster is dropped', () => {
  const html = buildVideoHtml('https://example.com/a.mp4', 'javascript:alert(1)');
  assert.doesNotMatch(html, /poster=/);
});
