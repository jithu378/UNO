import { useState } from 'react';
import { PROFILE_AVATARS } from '../../data/profileAvatars.js';

export function ProfileAvatarPicker({
  selectedAvatarId,
  onSelect,
  heading = 'Choose an avatar',
  headingId = 'profile-avatar-heading',
}) {
  return (
    <section className="profile-avatar-section" aria-labelledby={headingId}>
      <h2 className="profile-section-heading" id={headingId}>
        {heading}
      </h2>
      <div className="profile-avatar-grid" role="group" aria-labelledby={headingId}>
        {PROFILE_AVATARS.map(avatar => (
          <button
            type="button"
            className={`profile-avatar${selectedAvatarId === avatar.id ? ' profile-avatar--selected' : ''}`}
            key={avatar.id}
            aria-label={`Select ${avatar.label}`}
            aria-pressed={selectedAvatarId === avatar.id}
            onClick={() => onSelect(avatar.id)}
          >
            <span className="profile-avatar__image-frame" aria-hidden="true">
              <img src={avatar.src} alt="" draggable={false} />
            </span>
            {selectedAvatarId === avatar.id && (
              <span className="profile-avatar__check" aria-hidden="true">
                <svg viewBox="0 0 20 20" focusable="false">
                  <path d="m4 10 4 4 8-8" />
                </svg>
              </span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

export function ProfilePlayerId({ playerId, labelId = 'profile-player-id-label' }) {
  const [copyStatus, setCopyStatus] = useState('');

  async function handleCopyPlayerId() {
    if (!globalThis.navigator?.clipboard?.writeText) {
      setCopyStatus('Clipboard access is unavailable in this browser.');
      return;
    }

    try {
      await globalThis.navigator.clipboard.writeText(playerId);
      setCopyStatus('Player ID copied.');
    } catch (copyError) {
      console.error('Unable to copy the UMO player ID.', copyError);
      setCopyStatus('Could not copy the Player ID. You can select and copy it manually.');
    }
  }

  return (
    <div className="profile-field">
      <span className="profile-field__label" id={labelId}>
        Player ID
      </span>
      <div className="profile-id">
        <output className="profile-id__value" aria-labelledby={labelId}>
          {playerId}
        </output>
        <button
          type="button"
          className="profile-id__copy"
          onClick={handleCopyPlayerId}
          aria-label="Copy Player ID"
          title="Copy Player ID"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <rect x="8" y="8" width="12" height="13" rx="2" />
            <path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h2" />
          </svg>
          <span>Copy</span>
        </button>
      </div>
      <span className="profile-id__status" aria-live="polite">
        {copyStatus}
      </span>
    </div>
  );
}
