/**
 * Screen orientation and fullscreen utilities for UMO
 */

/**
 * Checks whether the app is currently running in standalone PWA mode.
 * @returns {boolean}
 */
export function isStandalonePWA() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true
  );
}

/**
 * Checks if the document is currently in fullscreen mode.
 * @returns {boolean}
 */
export function isFullscreen() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement
  );
}

/**
 * Requests fullscreen on the root document element.
 * Safe against environments where requestFullscreen is not supported or rejected.
 *
 * @returns {Promise<boolean>}
 */
export async function requestFullscreen() {
  if (typeof document === 'undefined') return false;
  if (isFullscreen()) return true;

  const docEl = document.documentElement;
  const requestMethod =
    docEl.requestFullscreen ||
    docEl.webkitRequestFullscreen ||
    docEl.mozRequestFullScreen ||
    docEl.msRequestFullscreen;

  if (!requestMethod) {
    if (import.meta.env?.DEV) {
      console.warn('[UMO Orientation] Fullscreen API is not supported on this platform/browser.');
    }
    return false;
  }

  try {
    await requestMethod.call(docEl);
    return true;
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn('[UMO Orientation] requestFullscreen was rejected or blocked:', err);
    }
    return false;
  }
}

/**
 * Exits fullscreen if currently active.
 *
 * @returns {Promise<boolean>}
 */
export async function exitFullscreen() {
  if (typeof document === 'undefined' || !isFullscreen()) return false;

  const exitMethod =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.mozCancelFullScreen ||
    document.msExitFullscreen;

  if (!exitMethod) return false;

  try {
    await exitMethod.call(document);
    return true;
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn('[UMO Orientation] exitFullscreen failed:', err);
    }
    return false;
  }
}

/**
 * Attempts to lock screen orientation to landscape automatically using the Screen Orientation API.
 * Handles fullscreen requirements (especially in standard Android Chrome tabs),
 * standalone PWA contexts, transient user gestures, and rejection errors.
 *
 * @param {Object} [options]
 * @param {boolean} [options.requestFs=true] Whether to attempt entering fullscreen if not already in fullscreen
 * @returns {Promise<boolean>} Whether the automatic landscape lock succeeded.
 */
export async function requestLandscapeLock(options = {}) {
  const { requestFs = true } = options;

  if (
    typeof window === 'undefined' ||
    !window.screen ||
    !window.screen.orientation ||
    typeof window.screen.orientation.lock !== 'function'
  ) {
    if (import.meta.env?.DEV) {
      console.info('[UMO Orientation] screen.orientation.lock is not supported in this browser context.');
    }
    return false;
  }

  // In Android Chrome outside of standalone mode, screen.orientation.lock() requires the document to be in fullscreen.
  // In standalone mode or when requested, attempt to enter fullscreen first if not already active.
  if (requestFs && !isFullscreen()) {
    await requestFullscreen();
  }

  try {
    // Attempt standard orientation lock
    await window.screen.orientation.lock('landscape');
    if (import.meta.env?.DEV) {
      console.info('[UMO Orientation] Landscape orientation lock successfully applied.');
    }
    return true;
  } catch (err) {
    if (import.meta.env?.DEV) {
      console.warn('[UMO Orientation] screen.orientation.lock("landscape") rejected:', {
        name: err.name,
        message: err.message,
        isFullscreen: isFullscreen(),
        isStandalone: isStandalonePWA(),
      });
    }
    return false;
  }
}

/**
 * Releases the orientation lock and restores normal device orientation behavior.
 * Also optionally exits fullscreen if it was entered for gameplay.
 *
 * @param {Object} [options]
 * @param {boolean} [options.exitFs=false] Whether to exit fullscreen upon unlocking
 */
export function unlockOrientation(options = {}) {
  const { exitFs = false } = options;

  if (
    typeof window !== 'undefined' &&
    window.screen &&
    window.screen.orientation &&
    typeof window.screen.orientation.unlock === 'function'
  ) {
    try {
      window.screen.orientation.unlock();
      if (import.meta.env?.DEV) {
        console.info('[UMO Orientation] Orientation lock released.');
      }
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.warn('[UMO Orientation] screen.orientation.unlock() error:', err);
      }
    }
  }

  if (exitFs) {
    exitFullscreen().catch(() => {});
  }
}


