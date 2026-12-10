/**
 * Minimal ZIP central-directory inspection. ExcelJS inflates the entire workbook
 * before any row/sheet limit runs, so a small "zip bomb" xlsx can exhaust memory.
 * Reading the declared sizes lets us reject it before parsing.
 */

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const EOCD_SIZE = 22;

export function inspectZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < EOCD_SIZE) return null;

  const searchFloor = Math.max(0, buffer.length - EOCD_SIZE - 0xffff);
  for (let offset = buffer.length - EOCD_SIZE; offset >= searchFloor; offset -= 1) {
    if (buffer.readUInt32LE(offset) !== EOCD_SIGNATURE) continue;

    const entryCount = buffer.readUInt16LE(offset + 10);
    const directorySize = buffer.readUInt32LE(offset + 12);
    const directoryOffset = buffer.readUInt32LE(offset + 16);
    if (directoryOffset + directorySize > buffer.length) return null;

    let cursor = directoryOffset;
    let totalCompressed = 0;
    let totalUncompressed = 0;
    let entries = 0;

    for (let index = 0; index < entryCount && cursor + 46 <= buffer.length; index += 1) {
      if (buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) return null;
      totalCompressed += buffer.readUInt32LE(cursor + 20);
      totalUncompressed += buffer.readUInt32LE(cursor + 24);
      const nameLength = buffer.readUInt16LE(cursor + 28);
      const extraLength = buffer.readUInt16LE(cursor + 30);
      const commentLength = buffer.readUInt16LE(cursor + 32);
      cursor += 46 + nameLength + extraLength + commentLength;
      entries += 1;
    }

    return { entries, totalCompressed, totalUncompressed };
  }

  return null;
}

export function exceedsZipLimits(stats, {
  maxEntries = 1000,
  maxUncompressedBytes = 64 * 1024 * 1024,
  maxRatio = 200,
} = {}) {
  if (!stats) return false;
  if (stats.entries > maxEntries) return true;
  if (stats.totalUncompressed > maxUncompressedBytes) return true;
  if (stats.totalCompressed > 0 && stats.totalUncompressed / stats.totalCompressed > maxRatio) return true;
  return false;
}