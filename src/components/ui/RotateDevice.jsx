import { useEffect } from 'react';
import { requestLandscapeLock, unlockOrientation } from '../../utils/orientation.js';
import './RotateDevice.css';

/**
 * RotateDevice screen / overlay
 * Displayed when gameplay is opened or running in portrait orientation on a mobile device.
 * Automatically prompts the user to rotate their phone sideways.
 *
 * @param {Object} props
 * @param {string} [props.className] - Optional custom CSS class
 */
export default function RotateDevice({ className = '' }) {
  // Attempt orientation lock upon mounting / display
  useEffect(() => {
    requestLandscapeLock();

    return () => {
      unlockOrientation();
    };
  }, []);

  return (
    <div
      className={`umo-rotate-device ${className}`.trim()}
      role="alert"
      aria-live="assertive"
      aria-label="Rotate device to landscape"
    >
      <div className="umo-rotate-device__bg" aria-hidden="true" />

      <div className="umo-rotate-device__container">
        {/* Approved UMO Logo */}
        <img
          src="/assets/umo-logo.png"
          alt="UMO"
          className="umo-rotate-device__logo"
          draggable={false}
        />

        {/* Animated Phone Rotation Illustration */}
        <div className="umo-rotate-device__illustration" aria-hidden="true">
          <svg
            className="umo-rotate-device__icon"
            viewBox="0 0 100 100"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Phone outline */}
            <rect
              x="26"
              y="12"
              width="48"
              height="76"
              rx="10"
              stroke="currentColor"
              strokeWidth="4"
              fill="rgba(255, 255, 255, 0.06)"
            />
            {/* Speaker bar */}
            <line
              x1="44"
              y1="20"
              x2="56"
              y2="20"
              stroke="rgba(255, 255, 255, 0.6)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Screen area */}
            <rect
              x="32"
              y="28"
              width="36"
              height="46"
              rx="4"
              fill="rgba(192, 57, 43, 0.25)"
              stroke="rgba(255, 255, 255, 0.15)"
              strokeWidth="1.5"
            />
            {/* Mini UMO card icon in screen */}
            <rect
              x="42"
              y="42"
              width="16"
              height="20"
              rx="2.5"
              fill="var(--color-gold)"
            />
            {/* Home indicator */}
            <line
              x1="45"
              y1="82"
              x2="55"
              y2="82"
              stroke="rgba(255, 255, 255, 0.6)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Messaging */}
        <h2 className="umo-rotate-device__title">Rotate your device</h2>
        <p className="umo-rotate-device__text">
          Turn your phone sideways to enjoy the game.
        </p>
      </div>
    </div>
  );
}
