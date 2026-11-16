import { useState, useRef, useEffect, useId, useCallback, useMemo } from 'react';
import './Dropdown.css';

/**
 * Reusable Global Custom Dropdown Component
 *
 * @param {Object} props
 * @param {string} [props.label] - Accessible label above or for the dropdown
 * @param {string|number} [props.value] - Currently selected value
 * @param {function} props.onChange - Selection change callback (newVal) => void
 * @param {Array<{value: string|number, label: string|number, disabled?: boolean}>} props.options - List of options
 * @param {string} [props.placeholder='Select an option'] - Placeholder text
 * @param {boolean} [props.disabled=false] - Disables interaction
 * @param {boolean} [props.searchable=false] - Enables search/filter input within menu
 * @param {string} [props.className=''] - Additional custom CSS class
 * @param {string} [props.ariaLabel] - Explicit aria-label override
 * @param {string} [props.id] - Optional custom id
 */
export default function Dropdown({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Select an option',
  disabled = false,
  searchable = false,
  className = '',
  ariaLabel,
  id: customId,
}) {
  const generatedId = useId();
  const dropdownId = customId || generatedId;
  const listboxId = `${dropdownId}-listbox`;
  const labelId = label ? `${dropdownId}-label` : undefined;

  const [isOpen, setIsOpen] = useState(false);
  const [placement, setPlacement] = useState('bottom'); // 'bottom' | 'top'
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const listRef = useRef(null);
  const searchInputRef = useRef(null);

  // Normalize options to ensure consistent structure
  const normalizedOptions = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'object' && opt !== null) {
        return {
          value: opt.value,
          label: opt.label !== undefined ? String(opt.label) : String(opt.value),
          disabled: Boolean(opt.disabled),
        };
      }
      return {
        value: opt,
        label: String(opt),
        disabled: false,
      };
    });
  }, [options]);

  // Filter options if searchable
  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) {
      return normalizedOptions;
    }
    const query = searchQuery.toLowerCase().trim();
    return normalizedOptions.filter((opt) =>
      opt.label.toLowerCase().includes(query)
    );
  }, [normalizedOptions, searchable, searchQuery]);

  // Current selected option
  const selectedOption = useMemo(() => {
    return normalizedOptions.find((opt) => String(opt.value) === String(value));
  }, [normalizedOptions, value]);

  // Check positioning to avoid overflowing viewport vertically and horizontally
  const updatePlacement = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const dropdownHeight = 270; // estimated max height of menu
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
      setPlacement('top');
    } else {
      setPlacement('bottom');
    }
  }, []);

  // Handle open / toggle
  const toggleDropdown = useCallback(() => {
    if (disabled) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        updatePlacement();
      }
      return next;
    });
  }, [disabled, updatePlacement]);

  const closeDropdown = useCallback(() => {
    setIsOpen(false);
    setSearchQuery('');
    setFocusedIndex(-1);
  }, []);

  // Click outside listener
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        closeDropdown();
      }
    }

    function handleWindowResize() {
      updatePlacement();
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('scroll', handleWindowResize, true);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('scroll', handleWindowResize, true);
    };
  }, [isOpen, closeDropdown, updatePlacement]);

  // Focus management & Auto-scroll selected item into view on open
  useEffect(() => {
    if (isOpen) {
      // If searchable, focus search input
      if (searchable && searchInputRef.current) {
        searchInputRef.current.focus();
      }

      // Find index of currently selected option in filtered list
      const selIdx = filteredOptions.findIndex(
        (opt) => String(opt.value) === String(value)
      );
      setFocusedIndex(selIdx >= 0 ? selIdx : 0);

      // Scroll into view
      if (listRef.current) {
        const selectedEl = listRef.current.querySelector(
          '.umo-dropdown__option--selected'
        );
        if (selectedEl) {
          selectedEl.scrollIntoView({ block: 'nearest' });
        }
      }
    }
  }, [isOpen, searchable, filteredOptions, value]);

  // Keep focused option visible during keyboard navigation
  useEffect(() => {
    if (isOpen && focusedIndex >= 0 && listRef.current) {
      const items = listRef.current.querySelectorAll('.umo-dropdown__option');
      if (items[focusedIndex]) {
        items[focusedIndex].scrollIntoView({ block: 'nearest' });
      }
    }
  }, [isOpen, focusedIndex]);

  // Option selection
  const handleSelect = useCallback(
    (opt) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeDropdown();
      if (triggerRef.current) {
        triggerRef.current.focus();
      }
    },
    [onChange, closeDropdown]
  );

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;

      if (!isOpen) {
        if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          setIsOpen(true);
          updatePlacement();
        }
        return;
      }

      switch (e.key) {
        case 'Escape':
          e.preventDefault();
          closeDropdown();
          if (triggerRef.current) triggerRef.current.focus();
          break;

        case 'Tab':
          closeDropdown();
          break;

        case 'ArrowDown': {
          e.preventDefault();
          setFocusedIndex((prev) => {
            const next = prev + 1;
            return next < filteredOptions.length ? next : 0;
          });
          break;
        }

        case 'ArrowUp': {
          e.preventDefault();
          setFocusedIndex((prev) => {
            const next = prev - 1;
            return next >= 0 ? next : filteredOptions.length - 1;
          });
          break;
        }

        case 'Home':
          e.preventDefault();
          setFocusedIndex(0);
          break;

        case 'End':
          e.preventDefault();
          setFocusedIndex(filteredOptions.length - 1);
          break;

        case 'Enter':
        case ' ':
          // If currently inside search input, let space type
          if (e.key === ' ' && e.target === searchInputRef.current) {
            return;
          }
          e.preventDefault();
          if (
            focusedIndex >= 0 &&
            focusedIndex < filteredOptions.length &&
            !filteredOptions[focusedIndex].disabled
          ) {
            handleSelect(filteredOptions[focusedIndex]);
          }
          break;

        default:
          break;
      }
    },
    [disabled, isOpen, updatePlacement, closeDropdown, filteredOptions, focusedIndex, handleSelect]
  );

  return (
    <div
      ref={containerRef}
      className={`umo-dropdown ${isOpen ? 'umo-dropdown--open' : ''} ${
        disabled ? 'umo-dropdown--disabled' : ''
      } ${className}`.trim()}
      onKeyDown={handleKeyDown}
    >
      {label && (
        <span
          id={labelId}
          className="umo-dropdown__label"
          onClick={() => {
            if (!disabled && triggerRef.current) {
              triggerRef.current.focus();
              toggleDropdown();
            }
          }}
        >
          {label}
        </span>
      )}

      {/* Trigger Button */}
      <button
        ref={triggerRef}
        type="button"
        id={dropdownId}
        className="umo-dropdown__trigger"
        onClick={toggleDropdown}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-labelledby={labelId}
        aria-label={ariaLabel || label || placeholder}
        aria-controls={isOpen ? listboxId : undefined}
      >
        <span
          className={`umo-dropdown__value ${
            !selectedOption ? 'umo-dropdown__placeholder' : ''
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        {/* Custom Chevron Indicator */}
        <span className="umo-dropdown__arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </button>

      {/* Menu / Options Panel */}
      {isOpen && (
        <div
          ref={menuRef}
          className={`umo-dropdown__menu umo-dropdown__menu--${placement}`}
          style={{
            // Guard against horizontal clipping near narrow screen edges
            left: 0,
            right: 0,
          }}
        >
          {searchable && (
            <div className="umo-dropdown__search-wrapper">
              <input
                ref={searchInputRef}
                type="text"
                className="umo-dropdown__search-input"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setFocusedIndex(0);
                }}
                onClick={(e) => e.stopPropagation()}
                aria-label="Filter options"
              />
            </div>
          )}

          <ul
            ref={listRef}
            id={listboxId}
            className="umo-dropdown__list"
            role="listbox"
            tabIndex={-1}
            aria-label={ariaLabel || label || placeholder}
          >
            {filteredOptions.length === 0 ? (
              <li className="umo-dropdown__empty" role="presentation">
                No matching options
              </li>
            ) : (
              filteredOptions.map((opt, index) => {
                const isSelected = String(opt.value) === String(value);
                const isFocused = index === focusedIndex;

                return (
                  <li
                    key={String(opt.value)}
                    id={`${dropdownId}-opt-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled}
                    className={`umo-dropdown__option ${
                      isSelected ? 'umo-dropdown__option--selected' : ''
                    } ${isFocused ? 'umo-dropdown__option--focused' : ''} ${
                      opt.disabled ? 'umo-dropdown__option--disabled' : ''
                    }`}
                    onClick={() => handleSelect(opt)}
                    onMouseEnter={() => setFocusedIndex(index)}
                  >
                    <span className="umo-dropdown__option-label">
                      {opt.label}
                    </span>

                    {isSelected && (
                      <span
                        className="umo-dropdown__check-icon"
                        aria-hidden="true"
                      >
                        <svg viewBox="0 0 24 24">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      </span>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
