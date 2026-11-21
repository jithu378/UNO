/**
 * Startup profile restoration and legacy profile migration.
 *
 * The server is the identity authority: a local profile is only displayed after
 * `GET /players/me` confirms the session-linked account. A valid legacy local
 * profile (created before accounts existed) is preserved by registering its
 * display name, username and avatar — never its old client-generated player ID.
 */

import { apiClient } from './client.js';
import { ensureSession } from './session.js';
import { registerPlayer, toPlayerProfile } from './players.js';
import { PROFILE_AVATARS } from '../data/profileAvatars.js';
import { getDOB, isValidStoredDOB, saveDOB } from '../utils/dobStorage.js';
import {
  clearCachedPlayerProfile,
  getPlayerProfile,
  isPlayerProfileAccountLinked,
  saveRegisteredPlayerProfile,
  validateDisplayName,
  validateUsername,
} from '../utils/playerProfileStorage.js';

export const PROFILE_RESTORATION_STATUS = Object.freeze({
  AUTHENTICATED: 'authenticated',
  MIGRATED: 'migrated',
  ONBOARDING: 'onboarding',
  // A valid legacy profile exists, but registration now requires DOB and the
  // local cache does not contain one.
  LEGACY_DOB_REQUIRED: 'legacy-dob-required',
});

const AVATAR_IDS = new Set(PROFILE_AVATARS.map(avatar => avatar.id));

let inFlightRestoration = null;

/**
 * A legacy profile can only be migrated when every profile field is already
 * valid server input. The old player ID and creation time are deliberately
 * excluded. DOB is handled separately because it is now mandatory.
 */
function getLegacyProfileFields(profile) {
  if (!profile || typeof profile !== 'object') return null;

  const displayName = validateDisplayName(profile.displayName);
  const username = validateUsername(profile.username);
  if (!displayName.valid || !username.valid) return null;
  if (typeof profile.avatarId !== 'string' || !AVATAR_IDS.has(profile.avatarId)) return null;

  return {
    displayName: displayName.displayName,
    username: username.username,
    avatarId: profile.avatarId,
  };
}

async function fetchServerProfile({ client, ensureSessionImpl }) {
  try {
    const { data, meta } = await client.get('/players/me');
    return toPlayerProfile({ data, meta });
  } catch (error) {
    if (error?.code !== 'SESSION_REQUIRED') throw error;

    // The session expired between bootstrap and the profile request. Bootstrap
    // once more and retry exactly once; a second failure is reported.
    await ensureSessionImpl();
    const { data, meta } = await client.get('/players/me');
    return toPlayerProfile({ data, meta });
  }
}

function cacheProfile(profile, saveProfile) {
  const cached = saveProfile(profile);
  if (!cached?.success) {
    // The cache is a convenience copy, not an identity authority. The server
    // profile is still valid, so startup continues with the server data.
    console.error('Unable to cache the restored UMO player profile.', cached?.error);
    return profile;
  }
  return cached.profile;
}

/**
 * Restores the player linked to this browser session, or migrates a valid
 * legacy local profile into a real account.
 *
 * Concurrent startup calls (including React StrictMode) share one in-flight
 * operation. It is cleared when it settles, so a failed restore can be retried
 * without caching the failure.
 */
export function restorePlayerProfile({
  client = apiClient,
  ensureSessionImpl = ensureSession,
  registerPlayerImpl = registerPlayer,
  getLocalProfile = getPlayerProfile,
  getLocalDOB = getDOB,
  saveLocalDOB = saveDOB,
  isAccountLinked = isPlayerProfileAccountLinked,
  clearProfile = clearCachedPlayerProfile,
  saveProfile = saveRegisteredPlayerProfile,
} = {}) {
  if (inFlightRestoration) return inFlightRestoration;

  const request = (async () => {
    await ensureSessionImpl();

    let serverProfile = null;
    try {
      serverProfile = await fetchServerProfile({ client, ensureSessionImpl });
    } catch (error) {
      // An anonymous session simply has no account yet; every other failure
      // (network, timeout, invalid session, unexpected response) is real.
      if (error?.code !== 'ACCOUNT_REQUIRED') throw error;
    }

    if (serverProfile) {
      // The server is authoritative. When it has a date of birth it replaces
      // any stale local value; when it does not, the existing local cache is
      // left untouched rather than being cleared or invented.
      if (typeof serverProfile.dob === 'string' && serverProfile.dob) {
        if (!saveLocalDOB(serverProfile.dob)) {
          console.error('Unable to cache the server-confirmed UMO date of birth.');
        }
      }

      return {
        status: PROFILE_RESTORATION_STATUS.AUTHENTICATED,
        profile: cacheProfile(serverProfile, saveProfile),
        // Kept outside the cached profile shape so DOB is only ever stored in
        // its dedicated cache or the authenticated account response.
        dob: typeof serverProfile.dob === 'string' ? serverProfile.dob : null,
      };
    }

    const localProfile = getLocalProfile();

    // The cached profile belonged to a server account whose session is no
    // longer available. It is stale data, not a legacy profile: clear it and
    // let the player onboard explicitly. Never register a second account
    // automatically from a cache.
    if (isAccountLinked()) {
      if (!clearProfile()) {
        console.error('Unable to clear the stale UMO player profile after session expiry.');
      }
      return { status: PROFILE_RESTORATION_STATUS.ONBOARDING, profile: null, dob: null };
    }

    const legacyFields = getLegacyProfileFields(localProfile);
    if (!legacyFields) {
      return { status: PROFILE_RESTORATION_STATUS.ONBOARDING, profile: null, dob: null };
    }

    const localDOB = getLocalDOB();
    if (!isValidStoredDOB(localDOB)) {
      // Registration now requires DOB. Keep the legacy profile in place and
      // let the app collect a date before attempting the migration; never
      // register with an invented or missing value.
      return {
        status: PROFILE_RESTORATION_STATUS.LEGACY_DOB_REQUIRED,
        profile: null,
        dob: null,
      };
    }

    try {
      const registered = await registerPlayerImpl({
        ...legacyFields,
        dob: localDOB,
        client,
        ensureSessionImpl,
      });
      return {
        status: PROFILE_RESTORATION_STATUS.MIGRATED,
        profile: cacheProfile(registered, saveProfile),
        // The registration response is a public payload and never echoes DOB.
        // The local cache already holds the value that was sent.
        dob: null,
      };
    } catch (error) {
      // The session was bound by another tab between the GET and the POST.
      // Do not register again; surface the condition so the startup retry can
      // load the account through GET /players/me.
      if (error?.code === 'ACCOUNT_ALREADY_EXISTS') throw error;

      // A different account owns the legacy username. The local cache stays
      // untouched until the player finishes onboarding with a new username.
      if (error?.code === 'USERNAME_TAKEN') {
        console.warn('The legacy local username is no longer available.', {
          requestId: error.requestId ?? null,
        });
        return { status: PROFILE_RESTORATION_STATUS.ONBOARDING, profile: null, dob: null };
      }

      throw error;
    }
  })().finally(() => {
    if (inFlightRestoration === request) inFlightRestoration = null;
  });

  inFlightRestoration = request;
  return request;
}
