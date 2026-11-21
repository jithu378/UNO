import { useState, useCallback, useId } from 'react';
import Dropdown from '../components/ui/Dropdown.jsx';
import { validateDOB, daysInMonth, MONTHS } from '../utils/dobValidation.js';
import { saveDOB } from '../utils/dobStorage.js';
import './DOBScreen.css';

const currentYear = new Date().getFullYear();

/**
 * DOB Screen
 *
 * Collects date of birth using three separate selectors.
 * Validates the date client-side before saving and proceeding.
 */
export default function DOBScreen({ onComplete }) {
  const [day,   setDay]   = useState('');
  const [month, setMonth] = useState('');
  const [year,  setYear]  = useState('');
  const [error, setError] = useState('');
  const [isShaking, setIsShaking] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const formId = useId();

  /* Compute available days based on selected month/year */
  const availableDays = daysInMonth(Number(month), Number(year));

  /* Reset day if it exceeds the available days after month/year change */
  const handleMonthChange = useCallback((val) => {
    setMonth(val);
    setError('');
    const maxDay = daysInMonth(Number(val), Number(year));
    if (day && Number(day) > maxDay) setDay('');
  }, [day, year]);

  const handleYearChange = useCallback((val) => {
    setYear(val);
    setError('');
    const maxDay = daysInMonth(Number(month), Number(val));
    if (day && Number(day) > maxDay) setDay('');
  }, [day, month]);

  const triggerShake = useCallback(() => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);
  }, []);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    if (submitted) return;

    const result = validateDOB(Number(day), Number(month), Number(year));
    if (!result.valid) {
      setError(result.error);
      triggerShake();
      return;
    }

    if (!saveDOB(result.isoDate)) {
      setError('Your date of birth could not be saved on this device. Please check your browser storage and try again.');
      triggerShake();
      return;
    }

    setSubmitted(true);
    setError('');

    try {
      // A legacy account migration can fail after DOB is saved. Keep the date
      // cached, re-enable the form, and show a player-safe message so the
      // player can retry without re-entering it.
      await onComplete?.();
    } catch (error) {
      const message = typeof error?.message === 'string' && error.message
        ? error.message
        : 'Your profile could not be completed. Please try again.';
      setSubmitted(false);
      setError(message);
      triggerShake();
    }
  }, [day, month, year, submitted, triggerShake, onComplete]);

  /* Build year options: 1900 → current year (most recent first) */
  const yearOptions = [];
  for (let y = currentYear; y >= 1900; y--) {
    yearOptions.push({ value: y, label: String(y) });
  }

  /* Build day options */
  const dayOptions = Array.from({ length: availableDays }, (_, i) => ({
    value: i + 1,
    label: String(i + 1),
  }));

  return (
    <div className="dob-screen" aria-label="Date of Birth">
      {/* Background */}
      <div className="dob-bg" aria-hidden="true">
        <div className="dob-bg__radial" />
      </div>

      <div className="dob-container">
        {/* Header */}
        <div className="dob-header">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="dob-logo"
            draggable={false}
          />
          <h1 className="dob-title">Before we begin...</h1>
          <p className="dob-subtitle">
            Let&rsquo;s get to know you a little better.
            <br />
            When is your birthday?
          </p>
        </div>

        {/* Form */}
        <form
          id={formId}
          className={`dob-form${isShaking ? ' dob-form--shake' : ''}`}
          onSubmit={handleSubmit}
          noValidate
        >
          <div className="dob-fields">
            <Dropdown
              label="Day"
              value={day}
              onChange={val => { setDay(val); setError(''); }}
              options={dayOptions}
              placeholder="Day"
            />
            <Dropdown
              label="Month"
              value={month}
              onChange={handleMonthChange}
              options={MONTHS}
              placeholder="Month"
            />
            <Dropdown
              label="Year"
              value={year}
              onChange={handleYearChange}
              options={yearOptions}
              placeholder="Year"
              searchable={true}
            />
          </div>

          {/* Validation error */}
          {error && (
            <p className="dob-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="dob-submit"
            disabled={submitted}
            aria-label="Continue"
          >
            {submitted ? 'Saving…' : 'Continue'}
          </button>
        </form>

        {/* Privacy note */}
        <p className="dob-privacy">
          Your date of birth is saved with your player account and cached on this device.
          It is never shown to other players.
        </p>
      </div>
    </div>
  );
}
