import Dropdown from '../ui/Dropdown.jsx';

/**
 * SelectField — adapter for the global reusable Dropdown component
 * to preserve compatibility across existing usages.
 */
export default function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  searchable,
  className,
}) {
  return (
    <Dropdown
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      disabled={disabled}
      searchable={searchable}
      className={className}
    />
  );
}


