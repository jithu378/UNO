import { useState } from 'react';
import { PROFILE_AVATARS } from '../data/profileAvatars.js';
import { MAX_NICKNAME_LENGTH, savePlayerProfile } from '../utils/playerProfileStorage.js';
import './ProfileScreen.css';

export default function ProfileScreen({ playerId, onComplete }) {
  const [nickname, setNickname] = useState('');
  const [selectedAvatarId, setSelectedAvatarId] = useState('');
  const [error, setError] = useState(null);
  const [copyStatus, setCopyStatus] = useState('');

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

  function handleSubmit(event) {
    event.preventDefault();

    const trimmedNickname = nickname.trim();
    const nicknameLength = Array.from(trimmedNickname).length;

    if (!trimmedNickname) {
      setError({ field: 'nickname', message: 'Enter a nickname to continue.' });
      return;
    }

    if (nicknameLength > MAX_NICKNAME_LENGTH) {
      setError({ field: 'nickname', message: `Use ${MAX_NICKNAME_LENGTH} characters or fewer.` });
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
      nickname: trimmedNickname,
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
          <section className="profile-avatar-section" aria-labelledby="profile-avatar-heading">
            <h2 className="profile-section-heading" id="profile-avatar-heading">
              Choose an avatar
            </h2>
            <div className="profile-avatar-grid" role="group" aria-labelledby="profile-avatar-heading">
              {PROFILE_AVATARS.map(avatar => (
                <button
                  type="button"
                  className={`profile-avatar${selectedAvatarId === avatar.id ? ' profile-avatar--selected' : ''}`}
                  key={avatar.id}
                  aria-label={`Select ${avatar.label}`}
                  aria-pressed={selectedAvatarId === avatar.id}
                  onClick={() => handleAvatarSelect(avatar.id)}
                >
                  <img src={avatar.src} alt="" draggable={false} />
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

          <div className="profile-field">
            <span className="profile-field__label" id="profile-player-id-label">
              Player ID
            </span>
            <div className="profile-id">
              <output className="profile-id__value" aria-labelledby="profile-player-id-label">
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
