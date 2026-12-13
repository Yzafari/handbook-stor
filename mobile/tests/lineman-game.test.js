import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/**
 * Boots the bundled game page against a small DOM/canvas stub. This is the
 * only place the page's app-mode wiring (identity, per-account cache, save
 * bridge) is exercised without a device.
 */
const html = await readFile(new URL('../assets/lineman/gameLineman.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'the game page must contain its script');

const ACCOUNT = { name: 'علی رضایی', signedIn: true, userId: 'u1' };
const serverProfile = (overrides = {}) => ({
  level: 7,
  totalScore: 50,
  coins: 12,
  deathStreak: 0,
  inventory: ['outfit_default', 'helmet_red'],
  equipped: { helmet: 'helmet_red' },
  settings: { music: true, voice: false },
  updatedAt: Date.now(),
  ...overrides,
});

function createCanvasContext(texts) {
  return new Proxy({}, {
    get(target, property) {
      if (property === 'measureText') return (text) => ({ width: String(text).length * 8 });
      if (property === 'createLinearGradient' || property === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (property === 'fillText') return (text) => { texts.push(String(text)); };
      return property in target ? target[property] : () => {};
    },
    set(target, property, value) { target[property] = value; return true; },
  });
}

function createElement(id, context) {
  const listeners = {};
  const classes = new Set();
  const children = [];
  return {
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    className: '',
    readOnly: false,
    width: 0,
    height: 0,
    offsetHeight: 46,
    onclick: null,
    style: { width: '', setProperty() {} },
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (name, on) => { if (on === undefined ? classes.has(name) : !on) classes.delete(name); else classes.add(name); },
      contains: (name) => classes.has(name),
    },
    get childElementCount() { return children.length; },
    get children() { return children; },
    appendChild(child) { children.push(child); return child; },
    addEventListener(type, handler) { (listeners[type] ||= []).push(handler); },
    getBoundingClientRect: () => ({ width: 390, height: 760 }),
    getContext: () => context,
  };
}

function boot({ storage = new Map(), bridge = true } = {}) {
  const texts = [];
  const context = createCanvasContext(texts);
  const elements = new Map();
  const messages = [];
  const frames = [];
  const timers = [];
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, createElement(id, context));
    return elements.get(id);
  };
  const window = { devicePixelRatio: 2, addEventListener() {} };
  if (bridge) window.ReactNativeWebView = { postMessage: (raw) => messages.push(JSON.parse(raw)) };
  const scope = {
    window,
    console,
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    document: {
      getElementById: element,
      createElement: (tag) => createElement(tag, context),
      addEventListener() {},
      body: createElement('body', context),
      hidden: false,
    },
    performance: { now: () => 1000 },
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
    setInterval: () => 1,
  };
  new Function(...Object.keys(scope), script)(...Object.values(scope));
  return { window, messages, frames, timers, storage, texts, element, host: window.LinemanHost, game: window.Lineman };
}

test('the page boots inside the app, asks for its identity and renders a frame', () => {
  const page = boot();

  assert.deepEqual(page.messages[0], { type: 'ready' });
  assert.equal(page.element('login').classList.contains('show'), false, 'the app account is used, so the in-game login stays hidden');

  page.host.init(ACCOUNT);
  assert.deepEqual(page.messages.at(-1), { type: 'profile:load' });
  assert.equal(page.element('nameInput').value, 'علی رضایی');
  assert.equal(page.element('nameInput').readOnly, true);

  assert.doesNotThrow(() => page.frames.at(-1)(1016));
  assert.ok(page.texts.includes('علی رضایی'), 'the account name must be drawn on the character name tag');
});

test('the server copy is restored after signing in on a device with no local progress', () => {
  const page = boot();
  page.host.init(ACCOUNT);
  page.host.profile(serverProfile());

  assert.equal(page.game.profile.level, 7);
  assert.equal(page.game.profile.coins, 12);
  assert.equal(page.element('nameInput').value, 'علی رضایی');
  assert.match(page.element('startBtn').textContent, /ادامه بازی/);
  assert.deepEqual(JSON.parse(page.storage.get('lineman_profile_v1_u_u1')).equipped, { helmet: 'helmet_red' });
});

test('progress is saved through the app bridge, without a token, and only for the latest change', () => {
  const page = boot();
  page.host.init(ACCOUNT);
  page.host.profile(serverProfile());
  const before = page.messages.length;

  assert.equal(page.game.equipItem('helmet_red'), true);
  const save = page.messages.at(-1);
  assert.equal(save.type, 'profile:save');
  assert.equal('token' in save.data, false);
  assert.equal(save.data.level, 7);
  assert.equal(typeof save.seq, 'number');

  page.host.saved(save.data, save.seq);
  page.host.flush();
  assert.equal(page.messages.length, before + 1, 'nothing is left to send after the acknowledgement');

  page.host.syncFailed();
  page.host.flush();
  assert.equal(page.messages.length, before + 2, 'a failed save is sent again');
  assert.equal(page.messages.at(-1).type, 'profile:save');
});

test('an acknowledgement for an older change does not mark a newer change as saved', () => {
  const page = boot();
  page.host.init(ACCOUNT);

  page.game.equipItem('outfit_default');
  page.game.equipItem('outfit_default');
  const first = page.messages.at(-2);
  const latest = page.messages.at(-1);
  assert.ok(first.seq < latest.seq);

  page.host.saved(latest.data, first.seq);
  page.host.flush();
  assert.equal(page.messages.at(-1).seq, latest.seq, 'the newer change must still be sent');
});

test('a guest keeps progress on the device and never reaches the server', () => {
  const page = boot();
  page.host.init({ name: '', signedIn: false, userId: '' });

  assert.equal(page.messages.some((message) => message.type !== 'ready'), false);
  assert.equal(page.element('nameInput').readOnly, false);

  assert.equal(page.game.equipItem('outfit_default'), true);
  assert.equal(page.messages.some((message) => message.type === 'profile:save'), false);
  assert.ok(page.storage.has('lineman_profile_v1_guest'));
});

test('two accounts on one device never share progress', () => {
  const storage = new Map();
  const first = boot({ storage });
  first.host.init(ACCOUNT);
  first.host.profile(serverProfile());

  const second = boot({ storage });
  second.host.init({ name: 'سارا', signedIn: true, userId: 'u2' });

  assert.equal(second.game.profile.level, 1);
  assert.equal(second.element('nameInput').value, 'سارا');
  assert.equal(JSON.parse(storage.get('lineman_profile_v1_u_u1')).level, 7);
});

test('a load failure keeps the local copy instead of pushing it over newer server data', () => {
  const page = boot();
  page.host.init(ACCOUNT);
  page.host.profile(serverProfile({ level: 3, updatedAt: Date.now() - 60_000 }));
  assert.equal(page.game.profile.level, 3);

  const before = page.messages.length;
  page.host.loadFailed();
  assert.equal(page.game.profile.level, 3);
  assert.equal(page.messages.length, before, 'nothing is saved when the server copy is unknown');
});

test('a device whose copy is newer than the server pushes it', () => {
  const page = boot();
  page.host.init(ACCOUNT);
  page.host.profile(serverProfile({ level: 3, updatedAt: Date.now() - 60_000 }));
  page.game.equipItem('outfit_default');

  const before = page.messages.length;
  page.host.profile(serverProfile({ level: 3, updatedAt: Date.now() - 60_000 }));
  assert.equal(page.messages.at(-1).type, 'profile:save');
  assert.equal(page.messages.length, before + 1);
  assert.equal(page.game.profile.level, 3);
});

test('corrupted local storage cannot stop the game from starting', () => {
  const storage = new Map([['lineman_profile_v1', '{"settings":null,"inventory":"broken","equipped":[],"level":"x","name":5}']]);
  const page = boot({ storage, bridge: false });

  assert.deepEqual(page.game.profile.settings, { music: true, voice: true });
  assert.deepEqual(page.game.profile.inventory, ['outfit_default']);
  assert.equal(page.game.profile.level, 1);
  assert.doesNotThrow(() => page.frames.at(-1)(1016));
});

test('without the app bridge the page stays a local-only game', () => {
  const page = boot({ bridge: false });

  assert.equal(page.messages.length, 0);
  assert.equal(page.host.active, false);
  assert.equal(page.element('nameInput').readOnly, false);
  assert.equal(page.element('login').classList.contains('show'), false);
});
