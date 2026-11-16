import { useEffect, useRef, useCallback } from 'react';
import { useOrientation } from '../../hooks/useOrientation.js';
import { requestLandscapeLock, unlockOrientation } from '../../utils/orientation.js';
import RotateDevice from './RotateDevice.jsx';

/**
 * LandscapeGuard wrapper component.
 *
 * Wrap gameplay screens or card tables with <LandscapeGuard>{children}</LandscapeGuard>.
 *
 * Behavior:
 * 1. Upon mounting (entering gameplay), automatically attempts to lock orientation to landscape
 *    using the Screen Orientation API (attempting fullscreen where permitted/needed).
 * 2. In browsers where orientation.lock() is permitted and succeeds, the device automatically
 *    rotates to landscape without requiring manual player rotation.
 * 3. In environments where automatic locking is restricted on initial mount (e.g. mobile Safari,
 *    or Android Chrome requiring a user gesture before fullscreen/lock), it renders <RotateDevice />.
 * 4. Tapping the RotateDevice overlay acts as a user gesture that re-triggers the landscape lock attempt.
 * 5. As soon as landscape orientation is detected (whether via auto-lock or manual turn),
 *    <RotateDevice /> immediately unmounts and gameplay children are displayed.
 * 6. Keeps orientation state reactive and responsive across resizing and device rotations.
 * 7. Upon unmounting (exiting gameplay), releases the orientation lock via unlockOrientation()
 *    to restore normal orientation behavior across menus and other screens.
 */
export default function LandscapeGuard({ children }) {
  const { requiresRotation, isLandscape } = useOrientation();
  const lockAttemptedRef = useRef(false);

  const attemptLock = useCallback(() => {
    requestLandscapeLock({ requestFs: true }).catch(() => {
      // Handled internally in requestLandscapeLock with dev diagnostics
    });
  }, []);

  useEffect(() => {
    // Automatically attempt landscape lock upon entering gameplay
    if (!lockAttemptedRef.current) {
      lockAttemptedRef.current = true;
      attemptLock();
    }

    return () => {
      // Release orientation lock and restore normal orientation behavior when leaving gameplay
      unlockOrientation({ exitFs: false });
    };
  }, [attemptLock]);

  // If orientation is already landscape, children are rendered.
  // If portrait on a handheld touch device, show the fallback prompt.
  // Passing onRetryUserGesture allows user interaction with the screen to trigger lock with an active user gesture.
  if (requiresRotation && !isLandscape) {
    return <RotateDevice onRetryUserGesture={attemptLock} />;
  }

  return children;
}


