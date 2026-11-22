import { ProfilePlayerId } from '../components/profile/ProfileControls.jsx';
import './ProfileScreen.css';
import './ProfileSettingsScreen.css';

function NavigationIndicator() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M5 12h13m-5-5 5 5-5 5" />
    </svg>
  );
}

export default function ProfileSettingsScreen({
  profile,
  onBack,
  onEditProfile,
  onChangeUsername,
  onDeleteAccount,
}) {
  return (
    <main className="profile-screen profile-settings-screen" aria-labelledby="profile-settings-title">
      <div className="profile-screen__lighting" aria-hidden="true" />
      <button
        type="button"
        className="profile-settings-back"
        onClick={onBack}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m14.5 5-7 7 7 7M8 12h12" />
        </svg>
        <span>Back to Home</span>
      </button>

      <div className="profile-layout profile-settings-layout">
        <header className="profile-intro profile-settings-intro">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="profile-intro__logo"
            draggable={false}
          />
          <h1 className="profile-intro__title" id="profile-settings-title">
            PROFILE SETTINGS
          </h1>
          <p className="profile-intro__subtitle">
            Manage your player account.
          </p>
        </header>

        <section className="profile-form profile-settings-panel" aria-label="Player profile">
          <div className="profile-settings-summary">
            <div className="profile-settings-summary__avatar">
              <img
                src={profile?.avatarUrl}
                alt={`${profile?.displayName ?? 'Player'} avatar`}
                draggable={false}
              />
            </div>
            <div className="profile-settings-summary__identity">
              <h2>{profile?.displayName}</h2>
              <p>{profile?.username ? `@${profile.username}` : 'Username not set'}</p>
            </div>
          </div>

          <ProfilePlayerId
            playerId={profile?.playerId}
            labelId="profile-settings-player-id-label"
          />

          <nav className="profile-settings-nav" aria-label="Profile settings">
            <button
              type="button"
              className="profile-settings-card"
              onClick={onEditProfile}
            >
              <span className="profile-settings-card__copy">
                <strong>Edit Profile</strong>
                <span>Update your avatar and display name.</span>
              </span>
              <NavigationIndicator />
            </button>

            <button
              type="button"
              className="profile-settings-card"
              onClick={onChangeUsername}
            >
              <span className="profile-settings-card__copy">
                <strong>Change Username</strong>
                <span>Manage your UMO username.</span>
              </span>
              <NavigationIndicator />
            </button>

            <button
              type="button"
              className="profile-settings-card profile-settings-card--danger"
              onClick={onDeleteAccount}
            >
              <span className="profile-settings-card__copy">
                <strong>Delete Account</strong>
                <span>Permanently delete your UMO account.</span>
              </span>
              <NavigationIndicator />
            </button>
          </nav>
        </section>
      </div>
    </main>
  );
}
