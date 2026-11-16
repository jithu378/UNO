import { useState } from 'react';
import { getProfileAvatarUrl } from '../data/profileAvatars.js';
import { ProfileAvatarPicker, ProfilePlayerId } from '../components/profile/ProfileControls.jsx';
import {
  MAX_NICKNAME_LENGTH,
  savePlayerProfile,
  validateProfileNickname,
} from '../utils/playerProfileStorage.js';
import './ProfileScreen.css';
import './EditProfileScreen.css';

export default function EditProfileScreen({ profile, onSave, onCancel }) {
  const [nickname, setNickname] = useState(profile?.nickname ?? '');
  const [selectedAvatarId, setSelectedAvatarId] = useState(profile?.avatarId ?? '');
  const [error, setError] = useState(null);

  function handleNicknameChange(event) {
    const nextNickname = Array.from(event.target.value)
      .slice(0, MAX_NICKNAME_LENGTH)
      .join('');
    setNickname(nextNickname);
    setError(current => current?.field === 'nickname' || current?.field === 'form' ? null : current);
  }

  function handleAvatarSelect(avatarId) {
    setSelectedAvatarId(avatarId);
    setError(current => current?.field === 'avatar' || current?.field === 'form' ? null : current);
  }

  function handleSubmit(event) {
    event.preventDefault();

    const validation = validateProfileNickname(nickname);
    if (!validation.valid) {
      setError({ field: 'nickname', message: validation.error });
      return;
    }

    if (!selectedAvatarId) {
      setError({ field: 'avatar', message: 'Choose an avatar to continue.' });
      return;
    }

    if (!profile?.playerId) {
      setError({ field: 'form', message: 'Your saved profile could not be loaded. Return home and try again.' });
      return;
    }

    const result = savePlayerProfile({
      playerId: profile.playerId,
      nickname: validation.nickname,
      avatarId: selectedAvatarId,
    });

    if (!result.success) {
      setError({ field: 'form', message: result.error });
      return;
    }

    onSave(result.profile);
  }

  const nicknameErrorId = error?.field === 'nickname' ? 'edit-profile-nickname-error' : undefined;
  const selectedAvatarUrl = getProfileAvatarUrl(selectedAvatarId);

  return (
    <main className="profile-screen edit-profile-screen" aria-labelledby="edit-profile-title">
      <div className="profile-screen__lighting" aria-hidden="true" />
      <div className="profile-layout edit-profile-layout">
        <header className="profile-intro edit-profile-intro">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="profile-intro__logo"
            draggable={false}
          />
          <button type="button" className="edit-profile-back" onClick={onCancel}>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="m14.5 5-7 7 7 7M8 12h12" />
            </svg>
            <span>Back to Home</span>
          </button>
          <h1 className="profile-intro__title" id="edit-profile-title">
            EDIT PLAYER PROFILE
          </h1>
          <p className="profile-intro__subtitle">
            Update your avatar or nickname.
          </p>
          <div className="edit-profile-preview" aria-live="polite">
            <div className="edit-profile-preview__frame">
              {selectedAvatarUrl && (
                <img src={selectedAvatarUrl} alt="Selected player avatar" draggable={false} />
              )}
            </div>
            {nickname.trim() && <span className="edit-profile-preview__name">{nickname.trim()}</span>}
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
            <label className="profile-field__label" htmlFor="edit-profile-nickname">
              Nickname
            </label>
            <input
              className={`profile-field__input${nicknameErrorId ? ' profile-field__input--invalid' : ''}`}
              id="edit-profile-nickname"
              type="text"
              name="nickname"
              autoComplete="nickname"
              placeholder="Enter your nickname"
              value={nickname}
              onChange={handleNicknameChange}
              maxLength={MAX_NICKNAME_LENGTH * 2}
              required
              aria-invalid={Boolean(nicknameErrorId)}
              aria-describedby={nicknameErrorId}
            />
          </div>

          <ProfilePlayerId
            playerId={profile?.playerId}
            labelId="edit-profile-player-id-label"
          />

          {error && (
            <p className="profile-error" id={nicknameErrorId} role="alert">
              {error.message}
            </p>
          )}

          <div className="edit-profile-actions">
            <button type="submit" className="profile-continue">
              Save Changes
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
