import { useId } from 'react';
import './UsernameChangeEligibility.css';

const REQUIRED_COMPLETED_MATCHES = 10;

function getEligibilityLabel(status) {
  if (status === 'first-change-available') return 'First change available';
  if (status === 'both-requirements-satisfied') return 'Both requirements satisfied';
  return 'Change unavailable';
}

export default function UsernameChangeEligibility({ eligibility = null }) {
  const titleId = useId();
  const status = eligibility?.status;
  const completedMatches = Number.isInteger(eligibility?.completedMatches)
    && eligibility.completedMatches >= 0
    ? eligibility.completedMatches
    : null;
  const cooldownRemaining = typeof eligibility?.cooldownRemaining === 'string'
    ? eligibility.cooldownRemaining.trim()
    : '';

  return (
    <section className="username-change-eligibility" aria-labelledby={titleId}>
      <h3 id={titleId}>Change eligibility</h3>
      <div className="username-change-eligibility__status" aria-live="polite">
        <p className="username-change-eligibility__label">{getEligibilityLabel(status)}</p>
        {eligibility ? (
          <div className="username-change-eligibility__details">
            {cooldownRemaining && <p>Cooldown remaining: {cooldownRemaining}</p>}
            {completedMatches !== null && (
              <p>Completed matches: {completedMatches}/{REQUIRED_COMPLETED_MATCHES}</p>
            )}
          </div>
        ) : (
          <p>Username changes will become available when the account system is connected.</p>
        )}
      </div>

      <h4 className="username-change-eligibility__policy-title">Username change policy</h4>
      <ul className="username-change-eligibility__policy">
        <li><strong>Initial username:</strong> Free.</li>
        <li><strong>First username change:</strong> Free once after registration.</li>
        <li>
          <strong>Subsequent changes:</strong> Wait 30 days after the previous successful change
          and complete at least 10 matches. Both requirements must be met.
        </li>
        <li><strong>Previous username:</strong> Released immediately after a successful change.</li>
      </ul>
    </section>
  );
}
