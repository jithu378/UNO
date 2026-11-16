import { useId } from 'react';
import './SelectField.css';

/**
 * SelectField — a styled native select control.
 *
 * Uses native <select> for the best mobile keyboard/picker experience.
 * Custom styling is applied via CSS.
 */
export default function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
}) {
  const id = useId();

  return (
    <div className="select-field">
      <label className="select-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="select-field__wrapper">
        <select
          id={id}
          className="select-field__select"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
        >
          <option value="" disabled>
            {placeholder}
          </option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {/* Custom chevron */}
        <span className="select-field__arrow" aria-hidden="true">▾</span>
      </div>
    </div>
  );
}

