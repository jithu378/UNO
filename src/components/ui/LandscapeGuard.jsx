import { useEffect, useCallback } from 'react';
import { useOrientation } from '../../hooks/useOrientation.js';
import { requestLandscapeLock, unlockOrientation } from '../../utils/orientation.js';
import RotateDevice from './RotateDevice.jsx';

/**
 * LandscapeGuard wrapper component.
 *
 * Shows a portrait fallback on handheld screens without hiding the mounted app,
 * so onboarding and navigation state remain intact while the device is rotated.
 */
export default function LandscapeGuard({ children }) {
  const { requiresRotation, isLandscape } = useOrientation();

  const requestLandscape = useCallback(() => {
    void requestLandscapeLock({ userGesture: true });
  }, []);

  useEffect(() => {
    return () => unlockOrientation();
  }, []);

  return (
    <>
      {children}
      {requiresRotation && !isLandscape && (
        <RotateDevice onRequestLandscape={requestLandscape} />
      )}
    </>
  );
}


