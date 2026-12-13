/**
 * Whitelist for the Lineman game profile.
 *
 * The game sends its own level, score, coins and inventory, so nothing from the
 * client is trusted: numbers are coerced to bounded integers, unknown inventory
 * ids and equip slots are dropped, and the client clock may not run into the
 * future. Kept free of imports so it can be unit tested on its own.
 */

const DEFAULT_ITEM = 'outfit_default';
const ITEM_ID = /^[a-z0-9_]{1,48}$/;
const EQUIP_SLOTS = ['outfit', 'glove', 'helmet'];
const MAX_INVENTORY = 200;
const MAX_LEVEL = 1000;
const MAX_AMOUNT = 1_000_000_000;
// The game orders the local and server copies by `updatedAt`, so a client clock
// that runs ahead must not be able to win every conflict forever.
const MAX_CLOCK_SKEW_MS = 60_000;

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function boundedInt(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(number)));
}

function cleanInventory(value) {
  const items = [DEFAULT_ITEM];
  const seen = new Set(items);
  if (!Array.isArray(value)) return items;
  for (const item of value) {
    if (items.length >= MAX_INVENTORY) break;
    if (typeof item !== 'string' || !ITEM_ID.test(item) || seen.has(item)) continue;
    seen.add(item);
    items.push(item);
  }
  return items;
}

function cleanEquipped(value, inventory) {
  const equipped = {};
  if (!isPlainObject(value)) return equipped;
  for (const slot of EQUIP_SLOTS) {
    const item = value[slot];
    if (typeof item === 'string' && inventory.includes(item)) equipped[slot] = item;
  }
  return equipped;
}

/**
 * Returns the storable profile, or `null` when `input` is not an object so the
 * caller can reject the request instead of overwriting progress with defaults.
 */
export function sanitizeLinemanProfile(input, now = Date.now()) {
  if (!isPlainObject(input)) return null;
  const inventory = cleanInventory(input.inventory);
  const settings = isPlainObject(input.settings) ? input.settings : {};
  return {
    level: boundedInt(input.level, 1, MAX_LEVEL, 1),
    totalScore: boundedInt(input.totalScore, 0, MAX_AMOUNT, 0),
    coins: boundedInt(input.coins, 0, MAX_AMOUNT, 0),
    deathStreak: boundedInt(input.deathStreak, 0, 2, 0),
    inventory,
    equipped: cleanEquipped(input.equipped, inventory),
    settings: { music: settings.music === true, voice: settings.voice === true },
    updatedAt: boundedInt(input.updatedAt, 0, now + MAX_CLOCK_SKEW_MS, now),
  };
}
