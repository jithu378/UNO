import { useState, useCallback, useRef } from 'react';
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
import { generatePlayerId, getPlayerProfile } from './utils/playerProfileStorage.js';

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

export default function App() {
  const [currentScreen, setCurrentScreen] = useState(SCREENS.SPLASH);
  const [playerProfile, setPlayerProfile] = useState(null);
  const [profileDraftId, setProfileDraftId] = useState('');
  const profileDraftIdRef = useRef('');

  /* Navigate after splash completes */
  const handleSplashComplete = useCallback(() => {
    setCurrentScreen(SCREENS.LOADING);
  }, []);

  const openProfileCreation = useCallback(() => {
    if (!profileDraftIdRef.current) {
      profileDraftIdRef.current = generatePlayerId();
    }

    setProfileDraftId(profileDraftIdRef.current);
    setCurrentScreen(SCREENS.PROFILE);
  }, []);

  /* Navigate after loading completes — require valid DOB and player profile */
  const handleLoadingComplete = useCallback(() => {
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
  }, [openProfileCreation]);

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

  const handleProfileComplete = useCallback((profile) => {
    setPlayerProfile(addAvatarUrl(profile));
    setCurrentScreen(SCREENS.HOME);
  }, []);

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
        <LoadingScreen onComplete={handleLoadingComplete} />
      )}
      {currentScreen === SCREENS.DOB && (
        <DOBScreen onComplete={handleDOBComplete} />
      )}
      {currentScreen === SCREENS.PROFILE && (
        <ProfileScreen playerId={profileDraftId} onComplete={handleProfileComplete} />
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
