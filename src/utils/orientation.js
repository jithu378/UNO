/**
 * Screen orientation and fullscreen utilities for UMO.
 * Fullscreen and orientation locks are only requested from an explicit user gesture.
 */

let fullscreenRequest = null;
let fullscreenUnavailable = false;
let orientationLockRequest = null;
let orientationLockUnavailable = false;
let orientationLockGeneration = 0;
let orientationLockDesired = false;
let orientationLockActive = false;
let orientationSupportLogged = false;

function hasUserActivation() {
  const activation = typeof navigator !== 'undefined' ? navigator.userActivation : null;
  return !activation || activation.isActive;
}

function getScreenOrientation() {
  if (typeof window === 'undefined' || !window.screen) return null;
  return window.screen.orientation ?? null;
}

function logFullscreenFailure(message, error) {
  if (!import.meta.env?.DEV) return;

  console.warn('[UMO Orientation] Fullscreen request was unavailable or rejected.', {
    message,
    name: error?.name ?? 'UnknownError',
    isStandalone: isStandalonePWA(),
    isFullscreen: isFullscreen(),
  });
}

function logOrientationFailure(error) {
  if (!import.meta.env?.DEV) return;

  console.warn('[UMO Orientation] Landscape lock was rejected.', {
    name: error?.name ?? 'UnknownError',
    message: error?.message ?? 'No error message provided',
    isStandalone: isStandalonePWA(),
    isFullscreen: isFullscreen(),
    isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
  });
}

/**
 * Checks whether the app is running as an installed standalone PWA.
 * @returns {boolean}
 */
export function isStandalonePWA() {
  if (typeof window === 'undefined') return false;
  const standaloneDisplay =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  return standaloneDisplay || window.navigator.standalone === true;
}

/**
 * Checks whether the document is currently in fullscreen mode.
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
 * Requests fullscreen only when invoked synchronously from a user gesture.
 * @param {{ userGesture?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export function requestFullscreen({ userGesture = false } = {}) {
  if (typeof document === 'undefined') return Promise.resolve(false);
  if (isFullscreen()) return Promise.resolve(true);

  if (!userGesture || !hasUserActivation()) {
    if (import.meta.env?.DEV) {
      console.info('[UMO Orientation] Fullscreen request skipped without an active user gesture.');
    }
    return Promise.resolve(false);
  }

  if (fullscreenRequest) return fullscreenRequest;
  if (fullscreenUnavailable) return Promise.resolve(false);

  const docEl = document.documentElement;
  const requestMethod =
    docEl.requestFullscreen ||
    docEl.webkitRequestFullscreen ||
    docEl.mozRequestFullScreen ||
    docEl.msRequestFullscreen;

  if (!requestMethod) {
    fullscreenUnavailable = true;
    logFullscreenFailure('Fullscreen API is not supported in this browser context.');
    return Promise.resolve(false);
  }

  let nativeRequest;
  try {
    nativeRequest = requestMethod.call(docEl);
  } catch (error) {
    fullscreenUnavailable = true;
    logFullscreenFailure('Fullscreen request threw synchronously.', error);
    return Promise.resolve(false);
  }

  const trackedRequest = Promise.resolve(nativeRequest).then(
    () => {
      if (import.meta.env?.DEV) {
        console.info('[UMO Orientation] Fullscreen enabled by user gesture.');
      }
      return true;
    },
    (error) => {
      fullscreenUnavailable = true;
      logFullscreenFailure('Browser rejected the user-initiated request.', error);
      return false;
    }
  ).finally(() => {
    if (fullscreenRequest === trackedRequest) fullscreenRequest = null;
  });

  fullscreenRequest = trackedRequest;
  return trackedRequest;
}

/**
 * Exits fullscreen if currently active.
 * @returns {Promise<boolean>}
 */
export function exitFullscreen() {
  if (typeof document === 'undefined' || !isFullscreen()) return Promise.resolve(false);

  const exitMethod =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.mozCancelFullScreen ||
    document.msExitFullscreen;

  if (!exitMethod) return Promise.resolve(false);

  let nativeExit;
  try {
    nativeExit = exitMethod.call(document);
  } catch (error) {
    logFullscreenFailure('Exiting fullscreen threw synchronously.', error);
    return Promise.resolve(false);
  }

  return Promise.resolve(nativeExit).then(
    () => true,
    (error) => {
      logFullscreenFailure('Browser rejected the fullscreen exit request.', error);
      return false;
    }
  );
}

/**
 * Attempts a landscape lock from an explicit user gesture.
 * Fullscreen is requested first in a normal browser tab; standalone PWAs rely on
 * their manifest orientation unless the user explicitly retries from the fallback.
 *
 * @param {{ userGesture?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export function requestLandscapeLock({ userGesture = false } = {}) {
  if (!userGesture || !hasUserActivation()) {
    if (import.meta.env?.DEV) {
      console.info('[UMO Orientation] Landscape lock skipped without an active user gesture.');
    }
    return Promise.resolve(false);
  }

  const screenOrientation = getScreenOrientation();
  if (!screenOrientation || typeof screenOrientation.lock !== 'function') {
    orientationLockUnavailable = true;
    if (!orientationSupportLogged && import.meta.env?.DEV) {
      console.info('[UMO Orientation] Screen Orientation lock API is not supported in this browser context.');
      orientationSupportLogged = true;
    }
    return Promise.resolve(false);
  }

  if (orientationLockUnavailable) return Promise.resolve(false);
  if (orientationLockActive) return Promise.resolve(true);
  if (orientationLockRequest) return orientationLockRequest;

  const requestId = ++orientationLockGeneration;
  orientationLockDesired = true;

  const attempt = async () => {
    let enteredFullscreenForRequest = false;
    if (!isStandalonePWA() && !isFullscreen()) {
      const fullscreenGranted = await requestFullscreen({ userGesture: true });
      enteredFullscreenForRequest = fullscreenGranted && isFullscreen();
    }

    if (!orientationLockDesired || requestId !== orientationLockGeneration) return false;

    try {
      await screenOrientation.lock('landscape');

      if (!orientationLockDesired || requestId !== orientationLockGeneration) {
        if (!orientationLockDesired) releaseOrientationLock();
        return false;
      }

      orientationLockActive = true;
      if (import.meta.env?.DEV) {
        console.info('[UMO Orientation] Landscape lock applied after user interaction.');
      }
      return true;
    } catch (error) {
      if (error?.name === 'AbortError') {
        if (requestId === orientationLockGeneration) orientationLockDesired = false;
        if (import.meta.env?.DEV) {
          console.info('[UMO Orientation] Landscape lock was cancelled by a newer orientation state.');
        }
        return false;
      }

      if (error?.name === 'NotSupportedError') {
        orientationLockUnavailable = true;
        orientationLockDesired = false;
      } else if (requestId === orientationLockGeneration) {
        orientationLockDesired = false;
      }

      logOrientationFailure(error);
      if (enteredFullscreenForRequest && requestId === orientationLockGeneration) {
        void exitFullscreen();
      }
      return false;
    }
  };

  const trackedRequest = attempt().finally(() => {
    if (orientationLockRequest === trackedRequest) orientationLockRequest = null;
  });

  orientationLockRequest = trackedRequest;
  return trackedRequest;
}

function releaseOrientationLock() {
  const screenOrientation = getScreenOrientation();
  if (!screenOrientation || typeof screenOrientation.unlock !== 'function') return;

  try {
    screenOrientation.unlock();
    orientationLockActive = false;
    if (import.meta.env?.DEV) {
      console.info('[UMO Orientation] Orientation lock released.');
    }
  } catch (error) {
    if (import.meta.env?.DEV) {
      console.warn('[UMO Orientation] Orientation unlock failed.', {
        name: error?.name ?? 'UnknownError',
        message: error?.message ?? 'No error message provided',
      });
    }
  }
}

/**
 * Releases any pending or active orientation lock.
 * @param {{ exitFs?: boolean }} [options]
 */
export function unlockOrientation({ exitFs = false } = {}) {
  orientationLockDesired = false;
  orientationLockGeneration += 1;

  if (orientationLockActive || orientationLockRequest) {
    releaseOrientationLock();
  }

  if (exitFs) void exitFullscreen();
}
