import { useRef, useState } from 'react';
import { PROFILE_AVATARS, getProfileAvatarUrl } from '../data/profileAvatars.js';
import { ProfileAvatarPicker } from '../components/profile/ProfileControls.jsx';
import {
  MAX_DISPLAY_NAME_LENGTH,
  MAX_USERNAME_LENGTH,
  saveRegisteredPlayerProfile,
  validateDisplayName,
  validateUsername,
} from '../utils/playerProfileStorage.js';
import { getRegistrationErrors, registerPlayer } from '../api/players.js';
import { getDOB, isValidStoredDOB } from '../utils/dobStorage.js';
import './ProfileScreen.css';
import './ProfileCreationScreen.css';

export default function ProfileScreen({ onComplete }) {
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [selectedAvatarId, setSelectedAvatarId] = useState(PROFILE_AVATARS[0]?.id ?? '');
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const selectedAvatar = PROFILE_AVATARS.find(avatar => avatar.id === selectedAvatarId);
  const selectedAvatarUrl = getProfileAvatarUrl(selectedAvatarId);

  async function handleSubmit(event) {
    event.preventDefault();

    if (isSavingRef.current) return;

    const displayNameValidation = validateDisplayName(displayName);
    const usernameValidation = validateUsername(username);
    const nextErrors = {};
    if (!displayNameValidation.valid) nextErrors.displayName = displayNameValidation.error;
    if (!usernameValidation.valid) nextErrors.username = usernameValidation.error;
    if (!PROFILE_AVATARS.some(avatar => avatar.id === selectedAvatarId)) nextErrors.avatar = 'Choose an avatar to continue.';

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);
    setErrors({});

    try {
      // The DOB screen runs first, so a valid date is normally cached here.
      // It is sent with registration so the server account owns it; the local
      // copy remains only a cache.
      const storedDOB = getDOB();
      const serverProfile = await registerPlayer({
        displayName: displayNameValidation.displayName,
        username: usernameValidation.username,
        avatarId: selectedAvatarId,
        dob: isValidStoredDOB(storedDOB) ? storedDOB : undefined,
      });

      const cached = saveRegisteredPlayerProfile(serverProfile);
      if (!cached.success) {
        // Registration already succeeded on the server; the cache is not an
        // identity authority, so do not trap the player on the form.
        console.error('Unable to cache the registered UMO player profile.', cached.error);
      }

      onComplete(cached.success ? cached.profile : serverProfile);
    } catch (error) {
      console.error('Unable to register the UMO player profile.', error);
      setErrors(getRegistrationErrors(error));
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }

  function handleDisplayNameChange(event) {
    const nextDisplayName = Array.from(event.target.value)
      .slice(0, MAX_DISPLAY_NAME_LENGTH)
      .join('');
    setDisplayName(nextDisplayName);
    setErrors(current => ({ ...current, displayName: undefined, form: undefined }));
  }

  function handleUsernameChange(event) {
    setUsername(event.target.value);
    setErrors(current => ({ ...current, username: undefined, form: undefined }));
  }

  function handleAvatarSelect(avatarId) {
    setSelectedAvatarId(avatarId);
    setErrors(current => ({ ...current, avatar: undefined, form: undefined }));
  }

  return (
    <main className="profile-screen profile-creation-screen" aria-labelledby="profile-title">
      <div className="profile-screen__lighting" aria-hidden="true" />
      <div className="profile-layout profile-creation-layout">
        <header className="profile-intro profile-creation-intro">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="profile-intro__logo"
            draggable={false}
          />
          <h1 className="profile-intro__title" id="profile-title">
            CREATE PLAYER PROFILE
          </h1>
          <p className="profile-intro__subtitle">
            Choose your character and create your player identity.
          </p>
          <div className="profile-creation-preview" aria-live="polite">
            <div className="profile-creation-preview__frame">
              {selectedAvatarUrl && (
                <img
                  src={selectedAvatarUrl}
                  alt={`${selectedAvatar?.label ?? 'Player avatar'} preview`}
                  draggable={false}
                />
              )}
            </div>
            <span className="profile-creation-preview__name">
              {displayName.trim() || 'Display name preview'}
            </span>
          </div>
        </header>

        <form className="profile-form profile-creation-form" onSubmit={handleSubmit} noValidate>
          <ProfileAvatarPicker
            selectedAvatarId={selectedAvatarId}
            onSelect={handleAvatarSelect}
            heading="Choose an avatar"
            headingId="profile-avatar-heading"
          />

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="profile-display-name">
              Display Name
            </label>
            <input
              className={`profile-field__input${errors.displayName ? ' profile-field__input--invalid' : ''}`}
              id="profile-display-name"
              type="text"
              name="displayName"
              autoComplete="nickname"
              placeholder="Enter your display name"
              value={displayName}
              onChange={handleDisplayNameChange}
              maxLength={MAX_DISPLAY_NAME_LENGTH * 2}
              required
              aria-invalid={Boolean(errors.displayName)}
              aria-describedby={errors.displayName ? 'profile-display-name-error' : undefined}
            />
            {errors.displayName && <p className="profile-error" id="profile-display-name-error" role="alert">{errors.displayName}</p>}
          </div>

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="profile-username">
              Username
            </label>
            <input
              className={`profile-field__input${errors.username ? ' profile-field__input--invalid' : ''}`}
              id="profile-username"
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck="false"
              placeholder="Choose a username"
              value={username}
              onChange={handleUsernameChange}
              minLength={3}
              maxLength={MAX_USERNAME_LENGTH}
              pattern="[A-Za-z0-9_]{3,16}"
              title="Use 3 to 16 letters, numbers, or underscores."
              aria-invalid={Boolean(errors.username)}
              aria-describedby={errors.username ? 'profile-username-error' : 'profile-username-help'}
              required
            />
            <span className="profile-creation-field__help" id="profile-username-help">
              3-16 characters. Use letters, numbers, and underscores.
            </span>
            {errors.username && <p className="profile-error" id="profile-username-error" role="alert">{errors.username}</p>}
          </div>

          {(errors.avatar || errors.form) && <p className="profile-error" role="alert">{errors.avatar || errors.form}</p>}

          <button type="submit" className="profile-continue" disabled={isSaving}>
            {isSaving ? 'CREATING PROFILE…' : 'CREATE PROFILE'}
          </button>
        </form>
      </div>
    </main>
  );
}
