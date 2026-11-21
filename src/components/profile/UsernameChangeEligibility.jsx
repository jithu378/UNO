import { useId } from 'react';
import './UsernameChangeEligibility.css';

function getEligibilityLabel(eligibility) {
  if (!eligibility) return 'Checked when you submit';
  if (eligibility.reason === 'cooldown') return 'Cooldown in effect';
  if (eligibility.reason === 'matches') return 'More matches required';
  return 'Change unavailable';
}

function formatEligibleAt(value) {
  if (typeof value !== 'string') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function UsernameChangeEligibility({ eligibility = null }) {
  const titleId = useId();
  const daysRemaining = Number.isInteger(eligibility?.daysRemaining)
    && eligibility.daysRemaining >= 0
    ? eligibility.daysRemaining
    : null;
  const matchesRemaining = Number.isInteger(eligibility?.matchesRemaining)
    && eligibility.matchesRemaining >= 0
    ? eligibility.matchesRemaining
    : null;
  const matchesSinceChange = Number.isInteger(eligibility?.matchesSinceChange)
    && eligibility.matchesSinceChange >= 0
    ? eligibility.matchesSinceChange
    : null;
  const eligibleAt = formatEligibleAt(eligibility?.eligibleAt);

  return (
    <section className="username-change-eligibility" aria-labelledby={titleId}>
      <h3 id={titleId}>Change eligibility</h3>
      <div className="username-change-eligibility__status" aria-live="polite">
        <p className="username-change-eligibility__label">{getEligibilityLabel(eligibility)}</p>
        {eligibility ? (
          <div className="username-change-eligibility__details">
            {daysRemaining !== null && (
              <p>Cooldown remaining: {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'}</p>
            )}
            {eligibleAt && <p>Eligible on: {eligibleAt}</p>}
            {matchesRemaining !== null && <p>Matches remaining: {matchesRemaining}</p>}
            {matchesSinceChange !== null && (
              <p>Matches since your last change: {matchesSinceChange}</p>
            )}
            {daysRemaining === null && !eligibleAt && matchesRemaining === null
              && matchesSinceChange === null && (
                <p>The server did not provide further details.</p>
              )}
          </div>
        ) : (
          <p>The UMO server checks eligibility when you confirm your new username.</p>
        )}
      </div>

      <h4 className="username-change-eligibility__policy-title">Username change policy</h4>
      <p className="username-change-eligibility__note">
        Eligibility is enforced by the UMO server. Any cooldown or match requirement shown
        here is returned directly by the server for your account.
      </p>
    </section>
  );
}
