import { clearDOB, getDOB, parseDOB } from '../utils/dobStorage.js';
import './MilestoneScreen.css';

/**
 * Milestone Complete Screen
 *
 * Shown after onboarding completes — indicates Milestone 1 is done.
 * Does not introduce any unfinished game functionality.
 */
export default function MilestoneScreen() {
  const stored = getDOB();
  const dob = parseDOB(stored);

  const formattedDOB = dob
    ? dob.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  const handleReset = () => {
    clearDOB();
    window.location.reload();
  };

  return (
    <div className="milestone-screen" aria-label="Onboarding complete">
      {/* Background */}
      <div className="milestone-bg" aria-hidden="true">
        <div className="milestone-bg__radial" />
      </div>

      <div className="milestone-container">
        <img
          src="/assets/umo-logo.png"
          alt="UMO"
          className="milestone-logo"
          draggable={false}
        />

        <div className="milestone-badge" aria-hidden="true">✓</div>

        <h1 className="milestone-title">Onboarding Complete</h1>
        <p className="milestone-subtitle">
          Milestone 1 foundation is ready.
          <br />
          The UMO game experience starts here.
        </p>

        {formattedDOB && (
          <div className="milestone-dob">
            <span className="milestone-dob__label">Birthday saved</span>
            <span className="milestone-dob__value">{formattedDOB}</span>
          </div>
        )}

        <div className="milestone-info">
          <p>
            This screen is a temporary milestone placeholder.
            The full game home screen will be built in the next milestone.
          </p>
        </div>

        {/* Settings: allow DOB correction */}
        <button
          className="milestone-reset"
          onClick={handleReset}
          type="button"
        >
          Reset onboarding data
        </button>
      </div>
    </div>
  );
}
