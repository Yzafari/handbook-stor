const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');
// The Lineman game ships as an HTML file inside the app bundle.
config.resolver.assetExts.push('html');
module.exports = withNativeWind(config, { input: './global.css' });
