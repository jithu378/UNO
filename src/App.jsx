import { useState, useCallback } from 'react';
import SplashScreen from './screens/SplashScreen.jsx';
import LoadingScreen from './screens/LoadingScreen.jsx';
import DOBScreen from './screens/DOBScreen.jsx';
import MilestoneScreen from './screens/MilestoneScreen.jsx';
import { getDOB, isValidStoredDOB } from './utils/dobStorage.js';

/* ── Application screens in flow order ───────────────────── */
const SCREENS = {
  SPLASH:     'splash',
  LOADING:    'loading',
  DOB:        'dob',
  MILESTONE:  'milestone',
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
      setCurrentScreen(SCREENS.MILESTONE);
    } else {
      setCurrentScreen(SCREENS.DOB);
    }
  }, []);

  /* Navigate after DOB submission */
  const handleDOBComplete = useCallback(() => {
    setCurrentScreen(SCREENS.MILESTONE);
  }, []);

  return (
    <>
      {currentScreen === SCREENS.SPLASH && (
        <SplashScreen onComplete={handleSplashComplete} />
      )}
      {currentScreen === SCREENS.LOADING && (
        <LoadingScreen onComplete={handleLoadingComplete} />
      )}
      {currentScreen === SCREENS.DOB && (
        <DOBScreen onComplete={handleDOBComplete} />
      )}
      {currentScreen === SCREENS.MILESTONE && (
        <MilestoneScreen />
      )}
    </>
  );
}
