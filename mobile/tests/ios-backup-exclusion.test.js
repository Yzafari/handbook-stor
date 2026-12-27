import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('app.config registers the iOS backup exclusion plugin', () => {
  const config = fs.readFileSync(path.join(process.cwd(), 'app.config.js'), 'utf8');
  assert.match(config, /withIosBackupExclusion/);
});

test('iOS backup exclusion plugin targets pdf-cache', () => {
  const plugin = fs.readFileSync(path.join(process.cwd(), 'plugins', 'withIosBackupExclusion.js'), 'utf8');
  assert.match(plugin, /pdf-cache/);
  assert.match(plugin, /isExcludedFromBackup/);
});