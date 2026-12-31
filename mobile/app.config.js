const appJson = require('./app.json');
const withPdfCacheBackupExclusion = require('./plugins/withPdfCacheBackupExclusion');
const withIosBackupExclusion = require('./plugins/withIosBackupExclusion');
const withAndroidPrivateStorage = require('./plugins/withAndroidPrivateStorage');

/**
 * Android blocks cleartext HTTP by default (usesCleartextTraffic=false).
 *
 * A release build pointed at an on-premise / data-centre server that has no TLS
 * certificate cannot reach the API at all, and the app only shows generic
 * network errors. So allow cleartext only when the configured endpoint itself
 * is http://; an HTTPS endpoint keeps the secure default.
 */
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim();
const isDev = process.env.NODE_ENV !== 'production';
const usesCleartextTraffic = /^http:\/\//i.test(apiUrl) || isDev;

module.exports = () => {
  const { plugins = [], ...config } = appJson.expo;

  return {
    ...config,
    plugins: [
      ...plugins.map(plugin => {
        if (Array.isArray(plugin) && plugin[0] === 'expo-build-properties') {
          return [
            plugin[0],
            {
              ...(plugin[1] ?? {}),
              android: { ...(plugin[1]?.android ?? {}), usesCleartextTraffic },
              ios: { ...(plugin[1]?.ios ?? {}), deploymentTarget: '16.4' },
            },
          ];
        }
        return plugin;
      }),
      withPdfCacheBackupExclusion,
      withIosBackupExclusion,
      withAndroidPrivateStorage,
      // رفع بلاکر iOS: ثبت plugin expo-location تا NSLocationWhenInUseUsageDescription تولید شود.
      // فقط دسترسی foreground لازم است؛ permissionهای پس‌زمینه/حرکت غیرفعال شدند.
      [
        'expo-location',
        {
          locationWhenInUsePermission: 'برای ارسال موقعیت مکانی در گفتگوی همکاران و پروژه‌ها، برنامه به موقعیت شما نیاز دارد.',
          locationAlwaysAndWhenInUsePermission: false,
          locationAlwaysPermission: false,
          motionUsagePermission: false,
          locationFullAccuracyPermission: false,
        },
      ],
    ],
  };
};
