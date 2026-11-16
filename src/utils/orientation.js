/**
 * Screen orientation utilities and locks for UMO
 */

/**
 * Attempts to lock screen orientation to landscape automatically using the Screen Orientation API.
 * Safely handles unsupported browsers, document focus issues, fullscreen requirements,
 * or user gesture permissions without throwing unhandled exceptions.
 *
 * @returns {Promise<boolean>} Whether the automatic landscape lock succeeded.
 */
export async function requestLandscapeLock() {
  if (
    typeof window === 'undefined' ||
    !window.screen ||
    !window.screen.orientation ||
    typeof window.screen.orientation.lock !== 'function'
  ) {
    return false;
  }

  try {
    // Some browsers support type 'landscape', 'landscape-primary', or 'landscape-secondary'
    await window.screen.orientation.lock('landscape');
    return true;
  } catch {
    // Gracefully handle NotSupportedError, SecurityError (e.g. requires fullscreen or user gesture), etc.
    return false;
  }
}

/**
 * Releases the orientation lock and restores normal device orientation behavior.
 */
export function unlockOrientation() {
  if (
    typeof window !== 'undefined' &&
    window.screen &&
    window.screen.orientation &&
    typeof window.screen.orientation.unlock === 'function'
  ) {
    try {
      window.screen.orientation.unlock();
    } catch {
      // Ignore cleanup error
    }
  }
}

