import './HomeScreen.css';

function PlayerProfile({ displayName: savedDisplayName = 'Guest', avatarUrl, onClick }) {
  const displayName = typeof savedDisplayName === 'string' && savedDisplayName.trim() ? savedDisplayName.trim() : 'Guest';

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

export default function HomeScreen({ onPlayWithFriends, onFriends, onEditProfile, playerProfile }) {
  return (
    <main className="home-screen" aria-label="UMO home">
      <div className="home-screen__symbols" aria-hidden="true">
        <span className="home-screen__symbol home-screen__symbol--skip">⊘</span>
        <span className="home-screen__symbol home-screen__symbol--reverse">↻</span>
        <span className="home-screen__symbol home-screen__symbol--draw">+2</span>
        <span className="home-screen__symbol home-screen__symbol--wild">✦</span>
        <span className="home-screen__symbol home-screen__symbol--reverse-far">↻</span>
        <span className="home-screen__symbol home-screen__symbol--draw-far">+2</span>
      </div>
      <PlayerProfile
        displayName={playerProfile?.displayName}
        avatarUrl={playerProfile?.avatarUrl}
        onClick={onEditProfile}
      />
      <button
        type="button"
        className="home-settings"
        aria-label="Settings unavailable"
        aria-disabled="true"
        title="Settings are not available yet"
        disabled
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
          <img
            src="/assets/umo-logo.png"
            className="home-play-card__logo"
            alt=""
            draggable={false}
          />
          <span className="home-play-card__title">Play with<br />friends</span>
          <span className="home-play-card__prompt">
            Choose a room
            <span className="home-play-card__prompt-arrow" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <path d="M5 12h13m-5-5 5 5-5 5" />
              </svg>
            </span>
          </span>
        </span>
        <span className="home-play-card__art" aria-hidden="true">
          <span className="home-play-card__art-glow" />
          <span className="home-play-card__playing-card home-play-card__playing-card--green">
            <span className="home-play-card__card-symbol">↻</span>
          </span>
          <span className="home-play-card__playing-card home-play-card__playing-card--yellow">
            <span className="home-play-card__card-symbol">+2</span>
          </span>
          <span className="home-play-card__playing-card home-play-card__playing-card--blue">
            <span className="home-play-card__card-symbol">✦</span>
          </span>
          <span className="home-play-card__playing-card home-play-card__playing-card--red">
            <span className="home-play-card__card-symbol">⊘</span>
          </span>
        </span>
      </button>
      <button
        type="button"
        className="home-friends-button"
        onClick={onFriends}
        aria-label="Friends"
      >
        <span className="home-friends-button__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <circle cx="9" cy="8" r="3" />
            <path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19z" />
            <path d="M16 5.2a2.8 2.8 0 0 1 0 5.5M16.4 13h.3a4.3 4.3 0 0 1 4.3 4.3V19h-4" />
          </svg>
        </span>
        <span>Friends</span>
      </button>
    </main>
  );
}
