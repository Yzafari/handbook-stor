const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');
// The Lineman game ships as an HTML file inside the app bundle.
config.resolver.assetExts.push('html');

// NativeWind's Babel preset emits `react-native-css-interop/jsx-runtime` imports.
// npm installs react-native-css-interop inside nativewind/node_modules (it is a
// dependency of nativewind, not a direct dependency), so Metro cannot find it
// from the project root. Point Metro at the copy that ships with nativewind.
const cssInteropDir = path.dirname(
  require.resolve('react-native-css-interop/package.json', {
    paths: [path.dirname(require.resolve('nativewind/package.json'))],
  })
);
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  'react-native-css-interop': cssInteropDir,
};

module.exports = withNativeWind(config, { input: './global.css' });
