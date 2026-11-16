import { useEffect } from 'react';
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
 *    using the Screen Orientation API.
 * 2. In browsers where orientation.lock() is permitted and succeeds, the device automatically
 *    rotates to landscape without requiring manual player rotation.
 * 3. In environments where automatic locking is restricted or unsupported (e.g. mobile Safari,
 *    standard non-fullscreen mobile Chrome tabs), it renders <RotateDevice /> as a fallback.
 * 4. As soon as landscape orientation is detected (whether via auto-lock or manual turn),
 *    <RotateDevice /> immediately unmounts and gameplay children are displayed.
 * 5. Upon unmounting (exiting gameplay), releases the orientation lock via unlockOrientation()
 *    to restore normal orientation behavior across menus and other screens.
 */
export default function LandscapeGuard({ children }) {
  const { requiresRotation } = useOrientation();

  useEffect(() => {
    // Automatically request landscape lock upon entering gameplay
    requestLandscapeLock().catch(() => {
      // Graceful fallback; no crash
    });

    return () => {
      // Release orientation lock and restore normal orientation behavior
      unlockOrientation();
    };
  }, []);

  // Display rotate-device fallback if device is in portrait on mobile
  if (requiresRotation) {
    return <RotateDevice />;
  }

  return children;
}

