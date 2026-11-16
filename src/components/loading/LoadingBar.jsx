import './LoadingBar.css';

/**
 * LoadingBar Component
 *
 * Polished UMO loading bar with rounded pill design, smooth animated progress,
 * rich multi-stop gradient (red -> gold -> green -> blue), subtle inner depth,
 * and glowing leading edge.
 */
export default function LoadingBar({ progress }) {
  const clampedProgress = Math.min(100, Math.max(0, progress));

  return (
    <div
      className="loading-bar-container"
      role="progressbar"
      aria-valuenow={Math.round(clampedProgress)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Loading UMO"
    >
      <div className="loading-bar-track">
        <div
          className="loading-bar-fill"
          style={{ width: `${clampedProgress}%` }}
        >
          {/* Subtle glow spark on the leading edge */}
          <div className="loading-bar-fill__glow-edge" />
        </div>
      </div>
    </div>
  );
}
