import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const home = await readFile(new URL('../src/app/index.tsx', import.meta.url), 'utf8');

test('the game button opens an existing screen instead of an unmatched route', async () => {
  // A cast hid the missing route from the type checker when the button did nothing.
  assert.match(home, /router\.push\('\/game'\)/);
  assert.doesNotMatch(home, /router\.push\('\/game' as Href\)/);

  const screen = await readFile(new URL('../src/app/game.tsx', import.meta.url), 'utf8');
  assert.ok(screen.includes('ErrorBoundary'), 'the game screen must sit inside an error boundary');
  assert.ok(screen.includes('LinemanGame'));
});

test('the game button never sits on top of the calculator button', () => {
  assert.match(home, /fab: \{ position: 'absolute', \.\.\.\(isRTL \? \{ left: 18 \} : \{ right: 18 \}\)/);
  assert.match(home, /gameFab: \{ position: 'absolute', \.\.\.\(isRTL \? \{ right: 18 \} : \{ left: 18 \}\)/);
});
