import { useState, useCallback } from 'react';
import SplashScreen from './screens/SplashScreen.jsx';
import LoadingScreen from './screens/LoadingScreen.jsx';
import DOBScreen from './screens/DOBScreen.jsx';
import ProfileScreen from './screens/ProfileScreen.jsx';
import EditProfileScreen from './screens/EditProfileScreen.jsx';
import HomeScreen from './screens/HomeScreen.jsx';
import FriendsScreen from './screens/FriendsScreen.jsx';
import FriendsHubScreen from './screens/FriendsHubScreen.jsx';
import LandscapeGuard from './components/ui/LandscapeGuard.jsx';
import { getDOB, isValidStoredDOB } from './utils/dobStorage.js';
import { getProfileAvatarUrl } from './data/profileAvatars.js';
import { getPlayerProfile } from './utils/playerProfileStorage.js';
import { ensureSession } from './api/session.js';

/* ── Application screens in flow order ───────────────────── */
const SCREENS = {
  SPLASH:   'splash',
  LOADING:  'loading',
  DOB:      'dob',
  PROFILE:  'profile',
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

function getSessionErrorMessage(error) {
  if (error?.code === 'REQUEST_TIMEOUT') {
    return 'The server took too long to respond. Please check your connection and try again.';
  }
  if (error?.code === 'NETWORK_ERROR') {
    return 'The UMO server could not be reached. Check your connection and try again.';
  }
  return error?.message || 'Your game session could not be started. Please try again.';
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState(SCREENS.SPLASH);
  const [playerProfile, setPlayerProfile] = useState(null);
  const [sessionStatus, setSessionStatus] = useState('idle');
  const [sessionError, setSessionError] = useState(null);

  /* Establish the server session while the startup loading screen is visible */
  const startSessionBootstrap = useCallback(() => {
    setSessionStatus('loading');
    setSessionError(null);

    ensureSession()
      .then(() => {
        setSessionStatus('ready');
      })
      .catch((error) => {
        setSessionStatus('error');
        setSessionError(error);
      });
  }, []);

  /* Navigate after splash completes */
  const handleSplashComplete = useCallback(() => {
    startSessionBootstrap();
    setCurrentScreen(SCREENS.LOADING);
  }, [startSessionBootstrap]);

  const openProfileCreation = useCallback(() => {
    setCurrentScreen(SCREENS.PROFILE);
  }, []);

  /* Navigate after loading completes — require a server session, valid DOB and player profile */
  const handleLoadingComplete = useCallback(() => {
    if (sessionStatus !== 'ready') return;

    const stored = getDOB();
    const profile = getPlayerProfile();
    if (!stored || !isValidStoredDOB(stored)) {
      setCurrentScreen(SCREENS.DOB);
      return;
    }

    if (profile) {
      setPlayerProfile(addAvatarUrl(profile));
      setCurrentScreen(SCREENS.HOME);
    } else {
      openProfileCreation();
    }
  }, [openProfileCreation, sessionStatus]);

  /* Continue to profile creation unless a valid profile is already saved */
  const handleDOBComplete = useCallback(() => {
    const profile = getPlayerProfile();
    if (profile) {
      setPlayerProfile(addAvatarUrl(profile));
      setCurrentScreen(SCREENS.HOME);
      return;
    }

    openProfileCreation();
  }, [openProfileCreation]);

  const openEditProfile = useCallback(() => {
    const profile = getPlayerProfile();
    if (!profile) {
      openProfileCreation();
      return;
    }

    setPlayerProfile(addAvatarUrl(profile));
    setCurrentScreen(SCREENS.EDIT_PROFILE);
  }, [openProfileCreation]);

  const handleProfileEditComplete = useCallback((profile) => {
    setPlayerProfile(addAvatarUrl(profile));
    setCurrentScreen(SCREENS.HOME);
  }, []);

  const handleProfileCreationComplete = useCallback((profile) => {
    setPlayerProfile(addAvatarUrl(profile));
    setCurrentScreen(SCREENS.HOME);
  }, []);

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
          isReady={sessionStatus === 'ready'}
          error={sessionStatus === 'error' ? getSessionErrorMessage(sessionError) : null}
          onRetry={startSessionBootstrap}
        />
      )}
      {currentScreen === SCREENS.DOB && (
        <DOBScreen onComplete={handleDOBComplete} />
      )}
      {currentScreen === SCREENS.PROFILE && (
        <ProfileScreen onComplete={handleProfileCreationComplete} />
      )}
      {currentScreen === SCREENS.EDIT_PROFILE && (
        <EditProfileScreen
          profile={playerProfile}
          onSave={handleProfileEditComplete}
          onCancel={returnHome}
        />
      )}
      {currentScreen === SCREENS.HOME && (
        /* The real game home screen will mount here once implemented.
           Per AGENTS.md § 5, no placeholder content or dummy interfaces are rendered. */
        <HomeScreen
          onPlayWithFriends={openPlayWithFriends}
          onFriends={openFriends}
          onEditProfile={openEditProfile}
          playerProfile={playerProfile}
        />
      )}
      {currentScreen === SCREENS.FRIENDS && <FriendsHubScreen onBack={returnHome} />}
      {currentScreen === SCREENS.PLAY_WITH_FRIENDS && <FriendsScreen onBack={returnHome} />}
    </LandscapeGuard>
  );
}
