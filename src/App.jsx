import { useState, useCallback } from 'react';
import SplashScreen from './screens/SplashScreen.jsx';
import LoadingScreen from './screens/LoadingScreen.jsx';
import DOBScreen from './screens/DOBScreen.jsx';
import ProfileScreen from './screens/ProfileScreen.jsx';
import ProfileSettingsScreen from './screens/ProfileSettingsScreen.jsx';
import EditProfileScreen from './screens/EditProfileScreen.jsx';
import HomeScreen from './screens/HomeScreen.jsx';
import FriendsScreen from './screens/FriendsScreen.jsx';
import FriendsHubScreen from './screens/FriendsHubScreen.jsx';
import LandscapeGuard from './components/ui/LandscapeGuard.jsx';
import { getDOB, isValidStoredDOB } from './utils/dobStorage.js';
import { getProfileAvatarUrl } from './data/profileAvatars.js';
import {
  clearCachedPlayerProfile,
  getPlayerProfile,
} from './utils/playerProfileStorage.js';
import {
  PROFILE_RESTORATION_STATUS,
  restorePlayerProfile,
} from './api/profileRestoration.js';
import { logoutCurrentDevice } from './api/logout.js';

/* ── Application screens in flow order ───────────────────── */
const SCREENS = {
  SPLASH:   'splash',
  LOADING:  'loading',
  DOB:      'dob',
  PROFILE:  'profile',
  PROFILE_SETTINGS: 'profile-settings',
  EDIT_PROFILE: 'edit-profile',
  HOME:     'home',
  FRIENDS:  'friends',
  PLAY_WITH_FRIENDS: 'play-with-friends',
};

function addAvatarUrl(profile) {
  return {
    ...profile,
    avatarUrl: getProfileAvatarUrl(profile.avatarId),
  };
}

function getStartupErrorMessage(error) {
  switch (error?.code) {
    case 'REQUEST_TIMEOUT':
      return 'The server took too long to respond. Please check your connection and try again.';
    case 'NETWORK_ERROR':
      return 'The UMO server could not be reached. Check your connection and try again.';
    case 'ACCOUNT_ALREADY_EXISTS':
      return 'This browser session is already linked to a player account. Try again to load it.';
    case 'SESSION_REQUIRED':
    case 'SESSION_INVALID':
      return 'Your game session could not be verified. Reload the app and try again.';
    case 'VALIDATION_ERROR':
      return 'Your player details could not be accepted. Check your date of birth and try again.';
    default:
      return 'Your player profile could not be loaded. Please try again.';
  }
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState(SCREENS.SPLASH);
  const [playerProfile, setPlayerProfile] = useState(null);
  const [profileEntryAction, setProfileEntryAction] = useState(null);
  const [startupStatus, setStartupStatus] = useState('idle');
  const [startupError, setStartupError] = useState(null);
  const [startupResult, setStartupResult] = useState(null);

  /* Establish the session, then restore the server player while loading */
  const startStartup = useCallback(() => {
    setStartupStatus('loading');
    setStartupError(null);
    setStartupResult(null);

    restorePlayerProfile()
      .then((result) => {
        setStartupResult(result);
        setStartupStatus('ready');
      })
      .catch((error) => {
        console.error('Unable to restore the UMO player profile.', error);
        setStartupStatus('error');
        setStartupError(error);
      });
  }, []);

  /* Navigate after splash completes */
  const handleSplashComplete = useCallback(() => {
    startStartup();
    setCurrentScreen(SCREENS.LOADING);
  }, [startStartup]);

  const openProfileCreation = useCallback(() => {
    setCurrentScreen(SCREENS.PROFILE);
  }, []);

  /* Continue only after the server confirmed the account or onboarding applies */
  const handleLoadingComplete = useCallback(() => {
    if (startupStatus !== 'ready' || !startupResult) return;

    const profile = startupResult.profile;
    if (profile) setPlayerProfile(addAvatarUrl(profile));

    // A server-confirmed DOB takes precedence over any local cache, which may
    // be stale or missing on a new device.
    const stored = startupResult.dob ?? getDOB();
    if (!stored || !isValidStoredDOB(stored)) {
      setCurrentScreen(SCREENS.DOB);
      return;
    }

    if (profile) {
      setCurrentScreen(SCREENS.HOME);
    } else {
      openProfileCreation();
    }
  }, [openProfileCreation, startupResult, startupStatus]);

  /* Continue only with the server-confirmed profile from startup */
  const handleDOBComplete = useCallback(async () => {
    // A valid legacy profile could not be migrated until DOB was collected.
    // Retry now that the date is cached; registration will not run without it.
    if (startupResult?.status === PROFILE_RESTORATION_STATUS.LEGACY_DOB_REQUIRED) {
      let result;
      try {
        result = await restorePlayerProfile();
      } catch (error) {
        console.error('Unable to complete the legacy UMO account migration.', error);
        throw new Error(getStartupErrorMessage(error));
      }

      setStartupResult(result);
      if (result.profile) {
        setPlayerProfile(addAvatarUrl(result.profile));
        setCurrentScreen(SCREENS.HOME);
        return;
      }

      openProfileCreation();
      return;
    }

    const profile = startupResult?.profile;
    if (profile) {
      setPlayerProfile(addAvatarUrl(profile));
      setCurrentScreen(SCREENS.HOME);
      return;
    }

    openProfileCreation();
  }, [openProfileCreation, startupResult]);

  const openProfileSettings = useCallback(() => {
    if (!playerProfile) {
      const profile = getPlayerProfile();
      if (!profile) {
        openProfileCreation();
        return;
      }

      setPlayerProfile(addAvatarUrl(profile));
    }

    setCurrentScreen(SCREENS.PROFILE_SETTINGS);
  }, [openProfileCreation, playerProfile]);

  const openEditProfile = useCallback(() => {
    setProfileEntryAction(null);
    setCurrentScreen(SCREENS.EDIT_PROFILE);
  }, []);

  const openUsernameChange = useCallback(() => {
    setProfileEntryAction('username');
    setCurrentScreen(SCREENS.EDIT_PROFILE);
  }, []);

  const openAccountDeletion = useCallback(() => {
    setProfileEntryAction('delete-account');
    setCurrentScreen(SCREENS.EDIT_PROFILE);
  }, []);

  const returnToProfileSettings = useCallback(() => {
    setProfileEntryAction(null);
    setCurrentScreen(SCREENS.PROFILE_SETTINGS);
  }, []);

  const handleProfileUpdated = useCallback((profile) => {
    setPlayerProfile(addAvatarUrl(profile));
  }, []);

  const handleProfileEditComplete = useCallback((profile) => {
    setPlayerProfile(addAvatarUrl(profile));
    setProfileEntryAction(null);
    setCurrentScreen(SCREENS.PROFILE_SETTINGS);
  }, []);

  const handleProfileCreationComplete = useCallback((profile) => {
    setPlayerProfile(addAvatarUrl(profile));
    setProfileEntryAction(null);
    setCurrentScreen(SCREENS.HOME);
  }, []);

  /* Drop every authenticated view and return to the existing onboarding flow.
     Date of birth and unrelated local preferences are intentionally preserved. */
  const returnToOnboarding = useCallback(() => {
    setPlayerProfile(null);
    setProfileEntryAction(null);
    setStartupResult(null);
    setStartupStatus('idle');
    setStartupError(null);
    setCurrentScreen(SCREENS.PROFILE);
  }, []);

  /* A confirmed deletion removes the account itself, including its date of
     birth. Reset every startup value so stale state cannot restore the deleted
     player, then restart onboarding at the date-of-birth step. */
  const enterPostDeletionOnboarding = useCallback(() => {
    setPlayerProfile(null);
    setProfileEntryAction(null);
    setStartupResult(null);
    setStartupStatus('idle');
    setStartupError(null);
    setCurrentScreen(SCREENS.DOB);
  }, []);

  const handleAccountDeleted = useCallback(() => {
    enterPostDeletionOnboarding();
  }, [enterPostDeletionOnboarding]);

  /* A terminal 401/403 means deletion was not confirmed. Local account data has
     already been cleared, so return to onboarding without claiming success. */
  const handleAccountDeletionUnverified = useCallback(() => {
    enterPostDeletionOnboarding();
  }, [enterPostDeletionOnboarding]);

  const handleSessionExpired = useCallback(() => {
    // The session is already unusable, so clear the stale profile immediately.
    clearCachedPlayerProfile();

    // Best effort: revoke the broken session so a fresh anonymous session can
    // be created when the player starts onboarding again.
    logoutCurrentDevice().catch(error => {
      console.error('Unable to revoke the expired UMO session.', error);
    });

    returnToOnboarding();
  }, [returnToOnboarding]);

  const openFriends = useCallback(() => {
    setCurrentScreen(SCREENS.FRIENDS);
  }, []);

  const openPlayWithFriends = useCallback(() => {
    setCurrentScreen(SCREENS.PLAY_WITH_FRIENDS);
  }, []);

  const returnHome = useCallback(() => {
    setCurrentScreen(SCREENS.HOME);
  }, []);

  return (
    <LandscapeGuard>
      {currentScreen === SCREENS.SPLASH && (
        <SplashScreen onComplete={handleSplashComplete} />
      )}
      {currentScreen === SCREENS.LOADING && (
        <LoadingScreen
          onComplete={handleLoadingComplete}
          isReady={startupStatus === 'ready'}
          error={startupStatus === 'error' ? getStartupErrorMessage(startupError) : null}
          onRetry={startStartup}
        />
      )}
      {currentScreen === SCREENS.DOB && (
        <DOBScreen onComplete={handleDOBComplete} />
      )}
      {currentScreen === SCREENS.PROFILE && (
        <ProfileScreen onComplete={handleProfileCreationComplete} />
      )}
      {currentScreen === SCREENS.PROFILE_SETTINGS && (
        <ProfileSettingsScreen
          profile={playerProfile}
          onBack={returnHome}
          onEditProfile={openEditProfile}
          onChangeUsername={openUsernameChange}
          onDeleteAccount={openAccountDeletion}
        />
      )}
      {currentScreen === SCREENS.EDIT_PROFILE && (
        <EditProfileScreen
          profile={playerProfile}
          initialAction={profileEntryAction}
          onSave={handleProfileEditComplete}
          onProfileUpdate={handleProfileUpdated}
          onCancel={returnToProfileSettings}
          onSessionExpired={handleSessionExpired}
          onAccountDeleted={handleAccountDeleted}
          onAccountDeletionUnverified={handleAccountDeletionUnverified}
        />
      )}
      {currentScreen === SCREENS.HOME && (
        /* The real game home screen will mount here once implemented.
           Per AGENTS.md § 5, no placeholder content or dummy interfaces are rendered. */
        <HomeScreen
          onPlayWithFriends={openPlayWithFriends}
          onFriends={openFriends}
          onEditProfile={openProfileSettings}
          playerProfile={playerProfile}
        />
      )}
      {currentScreen === SCREENS.FRIENDS && <FriendsHubScreen onBack={returnHome} />}
      {currentScreen === SCREENS.PLAY_WITH_FRIENDS && <FriendsScreen onBack={returnHome} />}
    </LandscapeGuard>
  );
}
