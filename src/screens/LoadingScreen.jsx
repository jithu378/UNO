import { useEffect, useRef, useState, useCallback } from 'react';
import UMOShuffleCards from '../components/loading/UMOShuffleCards.jsx';
import LoadingBar from '../components/loading/LoadingBar.jsx';
import LoadingMessage from '../components/loading/LoadingMessage.jsx';
import './LoadingScreen.css';

const LOADING_MESSAGES = [
  'Shuffling the cards...',
  'Preparing your game...',
  'Getting everything ready...',
  'Almost ready. Let\'s play!',
];

/**
 * UMO Loading Screen
 *
 * Immersive gaming atmosphere featuring:
 * - Approved transparent UMO logo with warm golden/red ambient glow
 * - Custom UMO-inspired 4-color shuffle cards animation
 * - Polished progress bar with UMO color palette
 * - Smoothly transitioning loading messages
 * - Layered CSS gradients and ambient lighting
 */
export default function LoadingScreen({ onComplete, isReady = true, error = null, onRetry }) {
  const [phase, setPhase] = useState('entering'); // entering | active | exiting
  const [messageIndex, setMessageIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [animationFinished, setAnimationFinished] = useState(false);
  const timersRef = useRef([]);

  const addTimer = useCallback((fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    // Brief fade-in
    addTimer(() => setPhase('active'), 50);

    // Rotate loading messages at intervals
    LOADING_MESSAGES.forEach((_, i) => {
      if (i === 0) return;
      addTimer(() => setMessageIndex(i), i * 900);
    });

    // Smooth progress: ramp from 0 → 92 over ~2.8s, hold, then jump to 100
    let currentProgress = 0;
    const progressInterval = setInterval(() => {
      currentProgress += Math.random() * 8 + 3;
      if (currentProgress >= 92) {
        currentProgress = 92;
        clearInterval(progressInterval);
      }
      setProgress(Math.min(currentProgress, 92));
    }, 180);
    timersRef.current.push(progressInterval);

    // Complete the animation at ~3.2s, then wait for the session bootstrap.
    addTimer(() => {
      clearInterval(progressInterval);
      setProgress(100);
      setAnimationFinished(true);
    }, 3200);

    const activeTimers = timersRef.current;
    return () => {
      activeTimers.forEach(id => {
        clearTimeout(id);
        clearInterval(id);
      });
    };
  }, [addTimer]);

  useEffect(() => {
    if (!animationFinished || !isReady || error) return undefined;

    let completeTimer;
    const exitTimer = setTimeout(() => {
      setPhase('exiting');
      completeTimer = setTimeout(() => onComplete(), 500);
    }, 350);

    return () => {
      clearTimeout(exitTimer);
      if (completeTimer !== undefined) clearTimeout(completeTimer);
    };
  }, [animationFinished, isReady, error, onComplete]);

  return (
    <div className={`loading-screen loading-screen--${phase}`} aria-label="Loading UMO">
      {/* Deep red atmospheric background with layered gradients & gentle dynamic lighting */}
      <div className="loading-bg" aria-hidden="true">
        <div className="loading-bg__deep-base" />
        <div className="loading-bg__radial-core" />
        <div className="loading-bg__ambient-light" />
        <div className="loading-bg__vignette" />
      </div>

      {/* Main content centered */}
      <div className="loading-content">
        {/* Transparent UMO Logo with subtle red/golden glow */}
        <div className="loading-logo-wrapper">
          <div className="loading-logo__glow-halo" aria-hidden="true" />
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="loading-logo"
            draggable={false}
          />
        </div>

        {/* 4-Color UMO Shuffle Cards Animation */}
        <div className="loading-cards-section">
          <UMOShuffleCards />
        </div>

        {/* Footer with progress, or a retryable session error */}
        <div className="loading-footer">
          {error ? (
            <div className="loading-error" role="alert">
              <p className="loading-error__message">{error}</p>
              {onRetry && (
                <button type="button" className="loading-error__retry" onClick={onRetry}>
                  TRY AGAIN
                </button>
              )}
            </div>
          ) : (
            <>
              <LoadingMessage
                message={LOADING_MESSAGES[messageIndex]}
                key={messageIndex}
              />
              <LoadingBar progress={progress} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
