import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectZip, exceedsZipLimits } from '../src/modules/market/market.excel.zip-guard.js';

// Builds a minimal ZIP containing `entries` central-directory records with the
// given declared compressed/uncompressed sizes.
function buildZip(entries) {
  const central = [];
  let cdSize = 0;
  for (const entry of entries) {
    const header = Buffer.alloc(46 + entry.name.length);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt32LE(entry.compressed, 20);
    header.writeUInt32LE(entry.uncompressed, 24);
    header.writeUInt16LE(entry.name.length, 28);
    header.write(entry.name, 46);
    central.push(header);
    cdSize += header.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(0, 16);
  return Buffer.concat([cd, eocd]);
}

test('inspectZip reads declared sizes from the central directory', () => {
  const stats = inspectZip(buildZip([
    { name: 'a.xml', compressed: 100, uncompressed: 1_000 },
    { name: 'b.xml', compressed: 200, uncompressed: 2_000 },
  ]));

  assert.deepEqual(stats, { entries: 2, totalCompressed: 300, totalUncompressed: 3_000 });
});

test('inspectZip ignores non-ZIP input', () => {
  assert.equal(inspectZip(Buffer.from('not a zip file at all')), null);
});

test('exceedsZipLimits rejects oversized, highly-compressed and many-entry archives', () => {
  assert.equal(exceedsZipLimits({ entries: 2, totalCompressed: 300, totalUncompressed: 3000 }), false);
  assert.equal(exceedsZipLimits({ entries: 2, totalCompressed: 100, totalUncompressed: 101 * 1024 * 1024 }), true);
  assert.equal(exceedsZipLimits({ entries: 2, totalCompressed: 10, totalUncompressed: 100_000 }), true);
  assert.equal(exceedsZipLimits({ entries: 5000, totalCompressed: 10, totalUncompressed: 10 }), true);
  assert.equal(exceedsZipLimits(null), false);
});