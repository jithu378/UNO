import './LoadingMessage.css';

/**
 * Loading message component.
 *
 * Receives the message text and animates it in/out.
 * Re-mounts with each key change to re-trigger the animation.
 */
export default function LoadingMessage({ message }) {
  return (
    <p className="loading-message" aria-live="polite" aria-atomic="true">
      {message}
    </p>
  );
}

