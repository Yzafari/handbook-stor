/**
 * Keeps app data in scoped/app-private storage on Android.
 *
 * `expo-file-system` ships a manifest that still declares
 * WRITE_EXTERNAL_STORAGE / READ_EXTERNAL_STORAGE (maxSdk 32). Nothing in this
 * app writes to public storage, so these permissions are removed during the
 * manifest merge. The plugin also strips legacy external-storage flags so the
 * app never opts out of scoped storage.
 */
const { withAndroidManifest } = require('expo/config-plugins');

const PERMISSIONS_TO_REMOVE = [
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.MANAGE_EXTERNAL_STORAGE',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_AUDIO',
];

const LEGACY_ATTRIBUTES = [
  'android:requestLegacyExternalStorage',
  'android:preserveLegacyExternalStorage',
];

module.exports = function withAndroidPrivateStorage(config) {
  return withAndroidManifest(config, (current) => {
    const manifest = current.modResults.manifest;

    if (!manifest.$) manifest.$ = {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const existing = Array.isArray(manifest['uses-permission']) ? manifest['uses-permission'] : [];
    const filtered = existing.filter(
      (entry) => !PERMISSIONS_TO_REMOVE.includes(entry?.$?.['android:name']),
    );
    // Add explicit remove markers so permissions declared by library manifests
    // (expo-file-system) are stripped by the Android manifest merger as well.
    for (const name of PERMISSIONS_TO_REMOVE) {
      filtered.push({
        $: {
          'android:name': name,
          'tools:node': 'remove',
        },
      });
    }
    manifest['uses-permission'] = filtered;

    const application = manifest.application?.[0];
    if (application?.$) {
      for (const attribute of LEGACY_ATTRIBUTES) {
        delete application.$[attribute];
      }
      application.$['android:requestLegacyExternalStorage'] = 'false';
    }

    return current;
  });
};
