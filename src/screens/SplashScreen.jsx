import { useEffect, useRef, useState } from 'react';
import './SplashScreen.css';

/**
 * JB Devs Splash Screen
 *
 * Shows the JB Devs logo on a pure-white background.
 * Fades in, holds briefly, then fades out before calling onComplete.
 */
export default function SplashScreen({ onComplete }) {
  const [phase, setPhase] = useState('entering'); // entering | holding | exiting
  const timerRef = useRef(null);

  useEffect(() => {
    // After fade-in animation completes (~700ms), hold briefly
    timerRef.current = setTimeout(() => {
      setPhase('holding');

      timerRef.current = setTimeout(() => {
        setPhase('exiting');

        // After fade-out completes, notify parent
        timerRef.current = setTimeout(() => {
          onComplete();
        }, 500);
      }, 1200); // hold duration
    }, 700); // fade-in duration

    return () => clearTimeout(timerRef.current);
  }, [onComplete]);

  return (
    <div className={`splash-screen splash-screen--${phase}`} aria-label="JB Devs">
      <div className="splash-logo-wrapper">
        <img
          src="/assets/jbdevs-logo.png"
          alt="JB Devs"
          className="splash-logo"
          draggable={false}
        />
      </div>
    </div>
  );
}
