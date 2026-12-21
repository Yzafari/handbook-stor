import React from 'react';
import { Redirect } from 'expo-router';

/**
 * App settings now live inside the single profile and settings screen.
 * The old route redirects there so existing links keep working.
 */
export default function SettingsScreen() {
  return <Redirect href="/profile" />;
}
