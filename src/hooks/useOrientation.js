import { useState, useEffect } from 'react';

/**
 * Helper to determine current orientation and mobile device characteristics
 */
function getOrientationState() {
  if (typeof window === 'undefined') {
    return {
      isLandscape: true,
      isPortrait: false,
      isMobile: false,
      requiresRotation: false,
    };
  }

  // Check screen orientation API or viewport aspect ratio
  const mql = window.matchMedia('(orientation: landscape)');
  const isLandscape = mql.matches;
  const isPortrait = !isLandscape;

  // Detect mobile / touch device
  // Note: Coarse pointer or max-width checks ensure desktop windows resized narrow
  // or desktops with landscape monitors don't prompt unless genuinely on a handheld mobile device.
  const hasTouch =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches;

  // On handheld mobile devices in portrait, the viewport width is typically <= 1024px
  const isMobile = hasTouch && Math.min(window.innerWidth, window.innerHeight) <= 1024;

  // Rotation is required when on a mobile/touch device held in portrait
  const requiresRotation = isMobile && isPortrait;

  return {
    isLandscape,
    isPortrait,
    isMobile,
    requiresRotation,
  };
}

/**
 * Custom React hook for tracking device orientation changes.
 * Reactive to window resize, orientationchange, and matchMedia listeners.
 *
 * @returns {{ isLandscape: boolean, isPortrait: boolean, isMobile: boolean, requiresRotation: boolean }}
 */
export function useOrientation() {
  const [orientation, setOrientation] = useState(getOrientationState);

  useEffect(() => {
    function handleOrientationChange() {
      setOrientation(getOrientationState());
    }

    // Media query listener
    const mql = window.matchMedia('(orientation: landscape)');
    const screenOrientation = window.screen?.orientation;
    if (mql.addEventListener) {
      mql.addEventListener('change', handleOrientationChange);
    } else if (mql.addListener) {
      mql.addListener(handleOrientationChange);
    }

    // Screen orientation event listener
    if (typeof screenOrientation?.addEventListener === 'function') {
      screenOrientation.addEventListener('change', handleOrientationChange);
    }

    // Window events
    window.addEventListener('resize', handleOrientationChange);
    window.addEventListener('orientationchange', handleOrientationChange);

    // Initial check in case layout settled
    handleOrientationChange();

    return () => {
      if (mql.removeEventListener) {
        mql.removeEventListener('change', handleOrientationChange);
      } else if (mql.removeListener) {
        mql.removeListener(handleOrientationChange);
      }

      if (typeof screenOrientation?.removeEventListener === 'function') {
        screenOrientation.removeEventListener('change', handleOrientationChange);
      }

      window.removeEventListener('resize', handleOrientationChange);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, []);

  return orientation;
}
