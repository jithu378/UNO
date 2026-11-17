import { useRef, useState } from 'react';
import { getProfileAvatarUrl } from '../data/profileAvatars.js';
import {
  ProfileAvatarPicker,
  ProfilePlayerId,
} from '../components/profile/ProfileControls.jsx';
import UsernameChangeEligibility from '../components/profile/UsernameChangeEligibility.jsx';
import {
  MAX_DISPLAY_NAME_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
  normalizeUsername,
  savePlayerProfile,
  validateDisplayName,
  validateUsername,
} from '../utils/playerProfileStorage.js';
import './ProfileScreen.css';
import './EditProfileScreen.css';

export default function EditProfileScreen({ profile, onSave, onCancel, usernameEligibility = null }) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [selectedAvatarId, setSelectedAvatarId] = useState(profile?.avatarId ?? '');
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [isChangingUsername, setIsChangingUsername] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [usernameFeedback, setUsernameFeedback] = useState(
    'Username availability cannot be checked until the account system is connected.'
  );

  function handleDisplayNameChange(event) {
    const nextDisplayName = Array.from(event.target.value)
      .slice(0, MAX_DISPLAY_NAME_LENGTH)
      .join('');
    setDisplayName(nextDisplayName);
    setError(current => current?.field === 'displayName' || current?.field === 'form' ? null : current);
  }

  function handleAvatarSelect(avatarId) {
    setSelectedAvatarId(avatarId);
    setError(current => current?.field === 'avatar' || current?.field === 'form' ? null : current);
  }

  function handleOpenUsernameChange() {
    setNewUsername('');
    setUsernameError('');
    setUsernameFeedback('Username availability cannot be checked until the account system is connected.');
    setIsChangingUsername(true);
  }

  function handleUsernameChange(event) {
    setNewUsername(normalizeUsername(event.target.value).slice(0, MAX_USERNAME_LENGTH));
    setUsernameError('');
    setUsernameFeedback('Username availability cannot be checked until the account system is connected.');
  }

  function handleUsernameConfirm() {
    const validation = validateUsername(newUsername);
    if (!validation.valid) {
      setUsernameError(validation.error);
      return;
    }

    if (validation.username === normalizeUsername(profile?.username ?? '')) {
      setUsernameError('Enter a username different from your current username.');
      return;
    }

    setNewUsername(validation.username);
    setUsernameError('');
    setUsernameFeedback('No change was made. Username changes require the account system.');
  }

  function handleUsernameCancel() {
    setNewUsername('');
    setUsernameError('');
    setUsernameFeedback('Username availability cannot be checked until the account system is connected.');
    setIsChangingUsername(false);
  }

  function handleSubmit(event) {
    event.preventDefault();

    if (isSavingRef.current) return;

    const validation = validateDisplayName(displayName);
    if (!validation.valid) {
      setError({ field: 'displayName', message: validation.error });
      return;
    }

    if (!getProfileAvatarUrl(selectedAvatarId)) {
      setError({ field: 'avatar', message: 'Choose an avatar to continue.' });
      return;
    }

    if (!profile?.playerId || typeof profile?.username !== 'string') {
      setError({ field: 'form', message: 'Your saved profile could not be loaded. Return home and try again.' });
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);

    let result;
    try {
      result = savePlayerProfile({
        displayName: validation.displayName,
        avatarId: selectedAvatarId,
      });
    } catch (saveError) {
      console.error('Unable to save the UMO player profile.', saveError);
      result = { success: false, error: 'Your profile could not be saved on this device. Please try again.' };
    }

    isSavingRef.current = false;
    setIsSaving(false);

    if (!result.success) {
      setError({ field: 'form', message: result.error });
      return;
    }

    onSave(result.profile);
  }

  const displayNameErrorId = error?.field === 'displayName' ? 'edit-profile-display-name-error' : undefined;
  const selectedAvatarUrl = getProfileAvatarUrl(selectedAvatarId);

  return (
    <main className="profile-screen edit-profile-screen" aria-labelledby="edit-profile-title">
      <div className="profile-screen__lighting" aria-hidden="true" />
      <button type="button" className="edit-profile-back" onClick={onCancel}>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m14.5 5-7 7 7 7M8 12h12" />
        </svg>
        <span>Back to Home</span>
      </button>
      <div className="profile-layout edit-profile-layout">
        <header className="profile-intro edit-profile-intro">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="profile-intro__logo"
            draggable={false}
          />
          <h1 className="profile-intro__title" id="edit-profile-title">
            EDIT PLAYER PROFILE
          </h1>
          <p className="profile-intro__subtitle">
            Update your avatar or display name.
          </p>
          <div className="edit-profile-preview" aria-live="polite">
            <div className="edit-profile-preview__frame">
              {selectedAvatarUrl && (
                <img src={selectedAvatarUrl} alt="Selected player avatar" draggable={false} />
              )}
            </div>
            {displayName.trim() && <span className="edit-profile-preview__name">{displayName.trim()}</span>}
          </div>
        </header>

        <form className="profile-form edit-profile-form" onSubmit={handleSubmit} noValidate>
          <ProfileAvatarPicker
            selectedAvatarId={selectedAvatarId}
            onSelect={handleAvatarSelect}
            heading="Choose an avatar"
            headingId="edit-profile-avatar-heading"
          />

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="edit-profile-display-name">
              Display Name
            </label>
            <input
              className={`profile-field__input${displayNameErrorId ? ' profile-field__input--invalid' : ''}`}
              id="edit-profile-display-name"
              type="text"
              name="displayName"
              autoComplete="nickname"
              placeholder="Enter your display name"
              value={displayName}
              onChange={handleDisplayNameChange}
              maxLength={MAX_DISPLAY_NAME_LENGTH * 2}
              required
              aria-invalid={Boolean(displayNameErrorId)}
              aria-describedby={displayNameErrorId}
            />
          </div>

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="edit-profile-username">
              Username
            </label>
            <div className="edit-profile-username-row">
              <input
                className="profile-field__input profile-field__input--readonly"
                id="edit-profile-username"
                type="text"
                name="username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck="false"
                value={profile?.username ? `@${profile.username}` : 'Not set'}
                readOnly
                aria-readonly="true"
              />
              <button
                type="button"
                className="edit-profile-username-change"
                onClick={handleOpenUsernameChange}
                aria-expanded={isChangingUsername}
                aria-controls="username-change-panel"
              >
                CHANGE USERNAME
              </button>
            </div>
          </div>

          {isChangingUsername && (
            <section
              className="username-change-panel"
              id="username-change-panel"
              aria-labelledby="username-change-title"
            >
              <div className="username-change-panel__heading">
                <h2 id="username-change-title">Change username</h2>
                <p>Current username: <strong>{profile?.username ? `@${profile.username}` : 'Not set'}</strong></p>
              </div>

              <div className="profile-field">
                <label className="profile-field__label" htmlFor="new-username">
                  New username
                </label>
                <div className={`username-change-input${usernameError ? ' username-change-input--invalid' : ''}`}>
                  <span aria-hidden="true">@</span>
                  <input
                    className={`profile-field__input${usernameError ? ' profile-field__input--invalid' : ''}`}
                    id="new-username"
                    type="text"
                    name="newUsername"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck="false"
                    placeholder="Enter a new username"
                    value={newUsername}
                    onChange={handleUsernameChange}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleUsernameConfirm();
                      }
                    }}
                    minLength={MIN_USERNAME_LENGTH}
                    maxLength={MAX_USERNAME_LENGTH}
                    pattern="[A-Za-z0-9_]{3,16}"
                    aria-invalid={Boolean(usernameError)}
                    aria-describedby={`username-change-help username-change-feedback${usernameError ? ' username-change-error' : ''}`}
                    required
                  />
                </div>
                <p className="username-change-help" id="username-change-help">
                  3-16 characters. Use letters, numbers, and underscores. Usernames are normalized to lowercase.
                </p>
                {usernameError && (
                  <p className="profile-error" id="username-change-error" role="alert">
                    {usernameError}
                  </p>
                )}
                <p className="username-change-feedback" id="username-change-feedback" aria-live="polite">
                  {usernameFeedback}
                </p>
              </div>

              <UsernameChangeEligibility eligibility={usernameEligibility} />

              <div className="username-change-actions">
                <button type="button" className="profile-continue" onClick={handleUsernameConfirm}>
                  Confirm Change
                </button>
                <button type="button" className="edit-profile-cancel" onClick={handleUsernameCancel}>
                  Cancel
                </button>
              </div>
            </section>
          )}

          <ProfilePlayerId
            playerId={profile?.playerId}
            labelId="edit-profile-player-id-label"
          />

          {error && (
            <p className="profile-error" id={displayNameErrorId} role="alert">
              {error.message}
            </p>
          )}

          <div className="edit-profile-actions">
            <button type="submit" className="profile-continue" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save Changes'}
            </button>
            <button type="button" className="edit-profile-cancel" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
