import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SAFETY_TITLES } from '../src/features/safety/safetyContent.ts';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

const screen = await read('../src/app/safety.tsx');
const accordion = await read('../src/features/safety/components/SafetyAccordion.tsx');
const player = await read('../src/features/safety/components/VideoPlayer.tsx');
const playlist = await read('../src/features/safety/components/VideoPlaylist.tsx');
const videoSection = await read('../src/features/safety/components/VideoSafetySection.tsx');
const sendTab = await read('../src/features/safety/components/SendSafetyMessageTab.tsx');
const infoPanel = await read('../src/features/safety/components/SafetyInfoPanel.tsx');
const config = await read('../src/features/safety/config.ts');
const hook = await read('../src/features/safety/useAparatVideos.ts');

test('the page stacks the video section, the send tab and the main accordion', () => {
  const video = screen.indexOf('<VideoSafetySection');
  const send = screen.indexOf('<SendSafetyMessageTab');
  const main = screen.indexOf('<SafetyAccordion');

  assert.ok(video > 0, 'the video section must be on the page');
  assert.ok(send > video, 'the send tab must sit below the video section');
  assert.ok(main > send, 'the main accordion must come last');
  assert.ok(screen.includes('title={SAFETY_TITLES.screen}'));
  // the main tab must stay closed on first render
  assert.doesNotMatch(screen, /<SafetyAccordion[^>]*defaultOpen/);
});

test('the exact section titles are used', () => {
  assert.equal(SAFETY_TITLES.screen, 'پیام‌ها و اصول ایمنی');
  assert.equal(SAFETY_TITLES.videoSection, 'فیلم‌ها و پیام‌های ایمنی در سایر نقاط کشور');
  assert.equal(SAFETY_TITLES.sendTab, 'همین الان، یک پیام ایمنی برای همکاران در سایر نقاط کشور بفرست');
  assert.ok(screen.includes('SAFETY_TITLES.screen'));
  assert.ok(videoSection.includes('SAFETY_TITLES.videoSection'));
  assert.ok(sendTab.includes('SAFETY_TITLES.sendTab'));
});

test('the accordion is closed by default and accessible', () => {
  assert.match(accordion, /defaultOpen = false/);
  assert.match(accordion, /accessibilityRole="button"/);
  assert.match(accordion, /aria-expanded=\{expanded\}/);
  assert.match(accordion, /aria-controls=\{panelId\}/);
  assert.match(accordion, /role="region"/);
});

test('the video section feeds the player from the Aparat channel and keeps likes and comments', () => {
  assert.ok(videoSection.includes('useAparatVideos'));
  assert.ok(videoSection.includes('<VideoPlayer'));
  assert.ok(videoSection.includes('<VideoPlaylist'));
  assert.ok(videoSection.includes('<LikeButton'));
  assert.ok(videoSection.includes('<CommentForm'));
  assert.ok(videoSection.includes('<CommentList'));
  assert.match(videoSection, /updateSelected\(previous\)/);
  // picking a video from the playlist loads and plays it in the same player
  assert.match(videoSection, /setSelectedId\(id\)/);
  assert.match(videoSection, /setPlaying\(true\)/);
});

test('the custom player shows the cover first and never uses an iframe', () => {
  assert.match(player, /aspectRatio: 16 \/ 9/);
  assert.ok(player.includes("createElement('video'"));
  assert.ok(player.includes('buildVideoHtml'));
  assert.ok(player.includes('<WebView'));
  assert.ok(player.includes('poster'));
  assert.ok(player.includes('پخش ویدیو'));
  assert.doesNotMatch(player, /<iframe/);
  assert.doesNotMatch(player, /createElement\('iframe'/);
});

test('the playlist lists the channel videos with cover and title', () => {
  assert.ok(playlist.includes('item.poster'));
  assert.ok(playlist.includes('item.title'));
  assert.ok(playlist.includes('onSelect(item.id)'));
});

test('the channel endpoint and the cache live in the config and the hook', () => {
  assert.match(config, /export const APARAT_CHANNEL/);
  assert.ok(config.includes('https://www.aparat.com/etc/api/videoByUser/username/DistributionNetwork_electric_ira'));
  assert.ok(hook.includes('createAparatService'));
  assert.ok(hook.includes('readLocal'));
});

test('the send tab is centered and collapsible', () => {
  assert.ok(sendTab.includes('<SafetyAccordion'));
  assert.match(sendTab, /alignSelf: 'center'/);
});

test('the main tab prints only its own content', () => {
  assert.ok(infoPanel.includes('buildSafetyPrintHtml'));
  assert.ok(infoPanel.includes('printSafetySheet'));
  assert.doesNotMatch(infoPanel, /printToolReport/);
});
