import { useState, useCallback } from 'react';
import SplashScreen from './screens/SplashScreen.jsx';
import LoadingScreen from './screens/LoadingScreen.jsx';
import DOBScreen from './screens/DOBScreen.jsx';
import HomeScreen from './screens/HomeScreen.jsx';
import FriendsScreen from './screens/FriendsScreen.jsx';
import LandscapeGuard from './components/ui/LandscapeGuard.jsx';
import { getDOB, isValidStoredDOB } from './utils/dobStorage.js';

/* ── Application screens in flow order ───────────────────── */
const SCREENS = {
  SPLASH:   'splash',
  LOADING:  'loading',
  DOB:      'dob',
  HOME:     'home',
  FRIENDS:  'friends',
};

export default function App() {
  const [currentScreen, setCurrentScreen] = useState(SCREENS.SPLASH);

  /* Navigate after splash completes */
  const handleSplashComplete = useCallback(() => {
    setCurrentScreen(SCREENS.LOADING);
  }, []);

  /* Navigate after loading completes — check for stored DOB */
  const handleLoadingComplete = useCallback(() => {
    const stored = getDOB();
    if (stored && isValidStoredDOB(stored)) {
      // User has already completed DOB onboarding on this device
      setCurrentScreen(SCREENS.HOME);
    } else {
      setCurrentScreen(SCREENS.DOB);
    }
  }, []);

  /* Navigate after DOB submission */
  const handleDOBComplete = useCallback(() => {
    // Valid DOB has been saved; proceed to the next stage in flow
    setCurrentScreen(SCREENS.HOME);
  }, []);

  const openFriends = useCallback(() => {
    setCurrentScreen(SCREENS.FRIENDS);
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
      {currentScreen === SCREENS.HOME && (
        /* The real game home screen will mount here once implemented.
           Per AGENTS.md § 5, no placeholder content or dummy interfaces are rendered. */
        <HomeScreen onPlayWithFriends={openFriends} />
      )}
      {currentScreen === SCREENS.FRIENDS && <FriendsScreen onBack={returnHome} />}
    </LandscapeGuard>
  );
}
