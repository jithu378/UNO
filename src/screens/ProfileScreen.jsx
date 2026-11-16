import { useState } from 'react';
import { ProfileAvatarPicker, ProfilePlayerId } from '../components/profile/ProfileControls.jsx';
import {
  MAX_NICKNAME_LENGTH,
  savePlayerProfile,
  validateProfileNickname,
} from '../utils/playerProfileStorage.js';
import './ProfileScreen.css';

export default function ProfileScreen({ playerId, onComplete }) {
  const [nickname, setNickname] = useState('');
  const [selectedAvatarId, setSelectedAvatarId] = useState('');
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

    if (!playerId) {
      setError({ field: 'form', message: 'A Player ID could not be generated. Please reload and try again.' });
      return;
    }

    const result = savePlayerProfile({
      playerId,
      nickname: validation.nickname,
      avatarId: selectedAvatarId,
    });

    if (!result.success) {
      setError({ field: 'form', message: result.error });
      return;
    }

    onComplete(result.profile);
  }

  const nicknameErrorId = error?.field === 'nickname' ? 'profile-nickname-error' : undefined;

  return (
    <main className="profile-screen" aria-labelledby="profile-title">
      <div className="profile-screen__lighting" aria-hidden="true" />
      <div className="profile-layout">
        <header className="profile-intro">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="profile-intro__logo"
            draggable={false}
          />
          <h1 className="profile-intro__title" id="profile-title">
            CREATE YOUR PLAYER PROFILE
          </h1>
          <p className="profile-intro__subtitle">
            Choose an avatar and a nickname to make UMO yours.
          </p>
        </header>

        <form className="profile-form" onSubmit={handleSubmit} noValidate>
          <ProfileAvatarPicker
            selectedAvatarId={selectedAvatarId}
            onSelect={handleAvatarSelect}
          />

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="profile-nickname">
              Nickname
            </label>
            <input
              className={`profile-field__input${nicknameErrorId ? ' profile-field__input--invalid' : ''}`}
              id="profile-nickname"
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

          <ProfilePlayerId playerId={playerId} />

          {error && (
            <p className="profile-error" id={nicknameErrorId} role="alert">
              {error.message}
            </p>
          )}

          <button type="submit" className="profile-continue">
            Continue
          </button>
        </form>
      </div>
    </main>
  );
}
