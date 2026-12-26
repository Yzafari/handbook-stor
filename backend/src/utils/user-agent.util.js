// Small User-Agent parser. The project has no UA library, so this keeps the
// device info dependency-free and covers the common mobile and desktop agents.

function version(text) {
  return text ? text.replace(/_/g, '.') : null;
}

function detectOs(ua) {
  let match = /iPhone OS ([\d_]+)/i.exec(ua) || /CPU OS ([\d_]+)/i.exec(ua);
  if (match && /iPhone|iPad|iPod/i.test(ua)) {
    return { name: 'iOS', version: version(match[1]) };
  }
  match = /Android[ /]([\d.]+)/i.exec(ua);
  if (match) return { name: 'Android', version: match[1] };
  match = /Windows NT ([\d.]+)/i.exec(ua);
  if (match) {
    const nt = match[1];
    const label = nt === '10.0' ? '10/11' : nt === '6.3' ? '8.1' : nt === '6.2' ? '8' : nt === '6.1' ? '7' : nt;
    return { name: 'Windows', version: label };
  }
  match = /Mac OS X ([\d_.]+)/i.exec(ua);
  if (match) return { name: 'macOS', version: version(match[1]) };
  if (/CrOS/i.test(ua)) return { name: 'ChromeOS', version: null };
  if (/Linux/i.test(ua)) return { name: 'Linux', version: null };
  return null;
}

function detectBrowser(ua) {
  const checks = [
    [/Edg(?:A|iOS)?\/([\d.]+)/i, 'Edge'],
    [/OPR\/([\d.]+)/i, 'Opera'],
    [/SamsungBrowser\/([\d.]+)/i, 'Samsung Internet'],
    [/CriOS\/([\d.]+)/i, 'Chrome'],
    [/Chrome\/([\d.]+)/i, 'Chrome'],
    [/FxiOS\/([\d.]+)/i, 'Firefox'],
    [/Firefox\/([\d.]+)/i, 'Firefox'],
    [/Version\/([\d.]+).*Safari/i, 'Safari'],
    [/Safari\/([\d.]+)/i, 'Safari'],
  ];
  for (const [pattern, name] of checks) {
    const match = pattern.exec(ua);
    if (match) {
      const major = /^(\d+)/.exec(match[1])?.[1] ?? match[1];
      return { name, version: major };
    }
  }
  return null;
}

function detectModel(ua, platformKind) {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/iPod/i.test(ua)) return 'iPod';
  const android = /Android[^;)]*;\s*([^;)]+?)(?:\s+Build\/|\))/i.exec(ua);
  if (android) {
    const model = android[1].trim().replace(/\s*wv$/i, '').trim();
    if (model && !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(model) && model.toLowerCase() !== 'k') {
      return model.slice(0, 80);
    }
  }
  if (platformKind === 'unknown' || platformKind === 'desktop') return null;
  return null;
}

/**
 * Extract device details from a raw User-Agent header.
 * `platform` is one of mobile, tablet, desktop, unknown.
 */
export function parseUserAgent(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent.trim() : '';
  if (!ua) {
    return { deviceModel: null, platform: 'unknown', os: null, browser: null };
  }

  let platform = 'unknown';
  if (/iPad/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) platform = 'tablet';
  else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) platform = 'mobile';
  else if (/Windows NT|Macintosh|Mac OS X|X11|Linux|CrOS/i.test(ua)) platform = 'desktop';

  const osInfo = detectOs(ua);
  const browserInfo = detectBrowser(ua);
  const deviceModel = detectModel(ua, platform);

  return {
    deviceModel,
    platform,
    os: osInfo ? [osInfo.name, osInfo.version].filter(Boolean).join(' ') : null,
    browser: browserInfo ? [browserInfo.name, browserInfo.version].filter(Boolean).join(' ') : null,
  };
}

/** Human-readable label for the admin panel. */
export function buildReadableDevice({ deviceModel, os, browser, platform } = {}) {
  const parts = [deviceModel, os, browser].filter(Boolean);
  if (parts.length) return parts.join(' - ');
  if (platform && platform !== 'unknown') return platform;
  return 'Unknown device';
}
