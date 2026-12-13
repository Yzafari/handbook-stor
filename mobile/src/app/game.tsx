import React from 'react';
import { ErrorBoundary } from '../core/components/ErrorBoundary';
import { LinemanGame } from '../features/game/LinemanGame';

/**
 * The game runs in its own WebView and the screen sits inside an error
 * boundary, so a failure inside the game can never take the rest of the app down.
 */
export default function GameScreen() {
  return (
    <ErrorBoundary resetKey="lineman">
      <LinemanGame />
    </ErrorBoundary>
  );
}
