import './HomeScreen.css';

function PlayerProfile({ nickname = 'Guest', avatarUrl, onClick }) {
  const displayName = typeof nickname === 'string' && nickname.trim() ? nickname.trim() : 'Guest';

  return (
    <button
      type="button"
      className="home-profile"
      onClick={onClick}
      aria-label={`Edit player profile: ${displayName}`}
      title="Edit player profile"
    >
      <span className="home-profile__avatar" aria-hidden="true">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" draggable={false} />
        ) : (
          <svg viewBox="0 0 40 40" focusable="false">
            <circle cx="20" cy="14" r="7" />
            <path d="M7.5 34c.8-7.1 5.4-11.2 12.5-11.2S31.7 26.9 32.5 34v1.5h-25z" />
          </svg>
        )}
      </span>
      <span className="home-profile__name">{displayName}</span>
    </button>
  );
}

export default function HomeScreen({ onPlayWithFriends, onEditProfile, playerProfile }) {
  return (
    <main className="home-screen" aria-label="UMO home">
      <PlayerProfile
        nickname={playerProfile?.nickname}
        avatarUrl={playerProfile?.avatarUrl}
        onClick={onEditProfile}
      />
      <button
        type="button"
        className="home-settings"
        aria-label="Settings unavailable"
        aria-disabled="true"
        title="Settings are not available yet"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M19.14 12.94a7.9 7.9 0 0 0 .06-.94 7.9 7.9 0 0 0-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.3 7.3 0 0 0-1.63-.94l-.36-2.54A.49.49 0 0 0 13.89 2h-3.78a.49.49 0 0 0-.49.42L9.26 4.96a7.3 7.3 0 0 0-1.63.94l-2.39-.96a.5.5 0 0 0-.61.22L2.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58a7.9 7.9 0 0 0-.06.94 7.9 7.9 0 0 0 .06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .61.22l2.39-.96c.5.39 1.05.71 1.63.94l.36 2.54c.04.24.25.42.49.42h3.78c.24 0 .45-.18.49-.42l.36-2.54a7.3 7.3 0 0 0 1.63-.94l2.39.96a.5.5 0 0 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z" />
        </svg>
      </button>
      <button
        type="button"
        className="home-play-card"
        onClick={onPlayWithFriends}
        aria-label="Play with friends. Choose a room."
      >
        <span className="home-play-card__shine" aria-hidden="true" />
        <span className="home-play-card__copy">
          <span className="home-play-card__eyebrow">UMO</span>
          <span className="home-play-card__title">Play with<br />friends</span>
          <span className="home-play-card__prompt">
            Choose a room
            <span className="home-play-card__prompt-arrow" aria-hidden="true">→</span>
          </span>
        </span>
        <span className="home-play-card__art" aria-hidden="true">
          <span className="home-play-card__playing-card home-play-card__playing-card--green">↺</span>
          <span className="home-play-card__playing-card home-play-card__playing-card--yellow">+2</span>
          <span className="home-play-card__playing-card home-play-card__playing-card--blue">★</span>
          <span className="home-play-card__playing-card home-play-card__playing-card--red">⊘</span>
        </span>
      </button>
    </main>
  );
}
