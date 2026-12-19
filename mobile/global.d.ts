declare const __DEV__: boolean;

// global.css is imported as a side effect in app/_layout.tsx. expo-env.d.ts is
// generated and gitignored, so declare the module here for a clean CI checkout.
declare module '*.css';
