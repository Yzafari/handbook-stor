/**
 * Message contract between the Lineman game page (running inside a WebView)
 * and the app. Pure helpers only, so they can be unit tested without React Native.
 */

export type LinemanHostUser = { id: string; name: string } | null;

export type LinemanHostConfig = { name: string; signedIn: boolean; userId: string };

export type LinemanHostMessage =
  | { type: 'ready' }
  | { type: 'profile:load' }
  | { type: 'profile:save'; data: unknown; seq: number };

/** Identity the game page uses: the account name goes on the character. */
export function buildHostConfig(user: LinemanHostUser): LinemanHostConfig {
  return { name: user?.name?.trim() ?? '', signedIn: Boolean(user?.id), userId: user?.id ?? '' };
}

/** Parses a `postMessage` payload from the page; anything unexpected is ignored. */
export function parseHostMessage(raw: string): LinemanHostMessage | null {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const message = parsed as Record<string, unknown>;
  if (message.type === 'ready' || message.type === 'profile:load') return { type: message.type };
  if (message.type === 'profile:save' && Number.isInteger(message.seq)) {
    return { type: 'profile:save', data: message.data, seq: message.seq as number };
  }
  return null;
}

/** JavaScript that calls one method on the page's `window.LinemanHost`. */
export function hostCall(method: 'init' | 'profile' | 'loadFailed' | 'saved' | 'syncFailed' | 'flush', ...args: unknown[]): string {
  return `window.LinemanHost&&window.LinemanHost.${method}(${args.map((arg) => JSON.stringify(arg ?? null)).join(',')});true;`;
}
