import { useEffect, useRef, useState } from 'react';
import { getProfileAvatarUrl } from '../data/profileAvatars.js';
import {
  ProfileAvatarPicker,
  ProfilePlayerId,
} from '../components/profile/ProfileControls.jsx';
import UsernameChangeEligibility from '../components/profile/UsernameChangeEligibility.jsx';
import {
  MAX_DISPLAY_NAME_LENGTH,
  MAX_USERNAME_LENGTH,
  MIN_USERNAME_LENGTH,
  normalizeUsername,
  validateUsername,
} from '../utils/playerProfileStorage.js';
import { validateProfileDraft } from '../utils/profileEditing.js';
import {
  USERNAME_AVAILABILITY_STATUS,
  createUsernameAvailabilityController,
} from '../utils/usernameAvailability.js';
import { getProfileUpdateErrors, savePlayerProfileChanges } from '../api/profile.js';
import { isSessionExpiredError } from '../api/session.js';
import { getLogoutErrorMessage, logoutCurrentDevice } from '../api/logout.js';
import {
  ACCOUNT_DELETION_STATUS,
  deletePlayerAccount,
  getAccountDeletionErrorMessage,
} from '../api/deleteAccount.js';
import {
  checkUsernameAvailability,
  getUsernameAvailabilityErrorMessage,
  getUsernameChangeEligibility,
  getUsernameUpdateErrors,
  saveUsernameChange,
} from '../api/usernames.js';
import './ProfileScreen.css';
import './EditProfileScreen.css';

function getAvailabilityFeedback(availability, currentUsername) {
  const username = availability?.username ?? '';

  switch (availability?.status) {
    case USERNAME_AVAILABILITY_STATUS.CHECKING:
      return `Checking @${username}…`;
    case USERNAME_AVAILABILITY_STATUS.AVAILABLE:
      return `@${username} is available.`;
    case USERNAME_AVAILABILITY_STATUS.UNAVAILABLE:
      return 'That username is already taken. Choose another one.';
    case 'invalid':
      return availability.message ?? 'Enter a valid username.';
    case USERNAME_AVAILABILITY_STATUS.ERROR:
      return availability.message ?? 'Availability could not be checked. Please try again.';
    case 'current':
      return 'This is already your username.';
    default:
      return currentUsername
        ? 'Enter a new username to check availability.'
        : 'Enter a username to check availability.';
  }
}

function getAvailabilityTone(status) {
  if (status === USERNAME_AVAILABILITY_STATUS.AVAILABLE) return 'success';
  if (status === USERNAME_AVAILABILITY_STATUS.UNAVAILABLE
    || status === USERNAME_AVAILABILITY_STATUS.ERROR
    || status === 'invalid') {
    return 'error';
  }
  return '';
}

export default function EditProfileScreen({
  profile,
  onSave,
  onCancel,
  onProfileUpdate,
  onLoggedOut,
  onSessionExpired,
  onAccountDeleted,
  onAccountDeletionUnverified,
}) {
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [selectedAvatarId, setSelectedAvatarId] = useState(profile?.avatarId ?? '');
  const [error, setError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [isConfirmingLogout, setIsConfirmingLogout] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const isLoggingOutRef = useRef(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const isDeletingRef = useRef(false);
  const deleteOpenButtonRef = useRef(null);
  const deleteInputRef = useRef(null);
  const wasConfirmingDeleteRef = useRef(false);
  const [currentUsername, setCurrentUsername] = useState(profile?.username ?? '');
  const [isChangingUsername, setIsChangingUsername] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [usernameFormError, setUsernameFormError] = useState('');
  const [usernameFeedback, setUsernameFeedback] = useState('');
  const [usernameAvailability, setUsernameAvailability] = useState({
    status: USERNAME_AVAILABILITY_STATUS.IDLE,
  });
  const [usernameEligibility, setUsernameEligibility] = useState(null);
  const [isUpdatingUsername, setIsUpdatingUsername] = useState(false);
  const isUpdatingUsernameRef = useRef(false);
  const availabilityControllerRef = useRef(null);

  useEffect(() => {
    setCurrentUsername(profile?.username ?? '');
  }, [profile?.username]);

  useEffect(() => {
    if (isConfirmingDelete) {
      deleteInputRef.current?.focus();
    } else if (wasConfirmingDeleteRef.current) {
      deleteOpenButtonRef.current?.focus();
    }
    wasConfirmingDeleteRef.current = isConfirmingDelete;
  }, [isConfirmingDelete]);

  useEffect(() => {
    const controller = createUsernameAvailabilityController({
      checkAvailability: checkUsernameAvailability,
      onStateChange: (result) => {
        if (result.status === USERNAME_AVAILABILITY_STATUS.ERROR
          && isSessionExpiredError(result.error)) {
          onSessionExpired?.();
          return;
        }

        setUsernameAvailability(
          result.status === USERNAME_AVAILABILITY_STATUS.ERROR
            ? { ...result, message: getUsernameAvailabilityErrorMessage(result.error) }
            : result,
        );
      },
    });

    availabilityControllerRef.current = controller;
    return () => {
      controller.dispose();
      availabilityControllerRef.current = null;
    };
  }, [onSessionExpired]);

  function handleDisplayNameChange(event) {
    const nextDisplayName = Array.from(event.target.value)
      .slice(0, MAX_DISPLAY_NAME_LENGTH)
      .join('');
    setDisplayName(nextDisplayName);
    setError(current => current?.field === 'displayName' || current?.field === 'form' ? null : current);
  }

  function handleAvatarSelect(avatarId) {
    setSelectedAvatarId(avatarId);
    setError(current => current?.field === 'avatar' || current?.field === 'form' ? null : current);
  }

  function handleOpenUsernameChange() {
    availabilityControllerRef.current?.cancel();
    setNewUsername('');
    setUsernameError('');
    setUsernameFormError('');
    setUsernameFeedback('');
    setUsernameEligibility(null);
    setUsernameAvailability({ status: USERNAME_AVAILABILITY_STATUS.IDLE });
    setIsChangingUsername(true);
  }

  function handleUsernameChange(event) {
    const nextUsername = normalizeUsername(event.target.value).slice(0, MAX_USERNAME_LENGTH);
    setNewUsername(nextUsername);
    setUsernameError('');
    setUsernameFormError('');
    setUsernameFeedback('');
    setUsernameEligibility(null);

    const controller = availabilityControllerRef.current;

    if (!nextUsername) {
      controller?.cancel();
      setUsernameAvailability({ status: USERNAME_AVAILABILITY_STATUS.IDLE });
      return;
    }

    const validation = validateUsername(nextUsername);
    if (!validation.valid) {
      controller?.cancel();
      setUsernameAvailability({ status: 'invalid', message: validation.error });
      return;
    }

    if (nextUsername === normalizeUsername(currentUsername)) {
      controller?.cancel();
      setUsernameAvailability({ status: 'current' });
      return;
    }

    controller?.schedule(nextUsername);
  }

  function handleUsernameCancel() {
    availabilityControllerRef.current?.cancel();
    setNewUsername('');
    setUsernameError('');
    setUsernameFormError('');
    setUsernameFeedback('');
    setUsernameEligibility(null);
    setUsernameAvailability({ status: USERNAME_AVAILABILITY_STATUS.IDLE });
    setIsChangingUsername(false);
  }

  async function handleUsernameConfirm() {
    if (isUpdatingUsernameRef.current || isSavingRef.current
      || isLoggingOutRef.current || isDeletingRef.current) {
      return;
    }

    const validation = validateUsername(newUsername);
    if (!validation.valid) {
      setUsernameError(validation.error);
      return;
    }

    if (validation.username === normalizeUsername(currentUsername)) {
      setUsernameError('Enter a username different from your current username.');
      return;
    }

    if (usernameAvailability.status === USERNAME_AVAILABILITY_STATUS.UNAVAILABLE) {
      setUsernameError('That username is already taken. Choose another one.');
      return;
    }

    const wasChangingUsername = Boolean(normalizeUsername(currentUsername));

    isUpdatingUsernameRef.current = true;
    setIsUpdatingUsername(true);
    availabilityControllerRef.current?.cancel();
    setUsernameError('');
    setUsernameFormError('');
    setUsernameFeedback('');
    setUsernameEligibility(null);

    try {
      const updated = await saveUsernameChange({
        username: validation.username,
        currentUsername,
      });

      setCurrentUsername(updated.username);
      setNewUsername('');
      setUsernameAvailability({ status: USERNAME_AVAILABILITY_STATUS.IDLE });
      setUsernameFeedback(
        wasChangingUsername
          ? 'Your username has been updated.'
          : 'Your username has been registered.',
      );
      onProfileUpdate?.(updated);
    } catch (usernameUpdateError) {
      console.error('Unable to update the UMO username.', usernameUpdateError);
      if (isSessionExpiredError(usernameUpdateError)) {
        onSessionExpired?.();
        return;
      }
      const fields = getUsernameUpdateErrors(usernameUpdateError);
      const eligibility = getUsernameChangeEligibility(usernameUpdateError);

      setUsernameError(fields.username ?? '');
      setUsernameFormError(fields.form ?? '');
      setUsernameEligibility(eligibility);

      if (usernameUpdateError?.code === 'USERNAME_TAKEN') {
        setUsernameAvailability({
          status: USERNAME_AVAILABILITY_STATUS.UNAVAILABLE,
          username: validation.username,
        });
      }
    } finally {
      isUpdatingUsernameRef.current = false;
      setIsUpdatingUsername(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (isSavingRef.current || isUpdatingUsernameRef.current
      || isLoggingOutRef.current || isDeletingRef.current) {
      return;
    }

    const validation = validateProfileDraft({
      displayName,
      avatarId: selectedAvatarId,
    });

    if (!validation.valid) {
      const field = validation.errors.displayName ? 'displayName' : 'avatar';
      setError({ field, message: validation.errors[field] });
      return;
    }

    isSavingRef.current = true;
    setIsSaving(true);
    setError(null);

    try {
      const updated = await savePlayerProfileChanges(validation.values);
      onSave(updated);
    } catch (updateError) {
      console.error('Unable to save the UMO player profile.', updateError);
      if (isSessionExpiredError(updateError)) {
        onSessionExpired?.();
        return;
      }
      const fields = getProfileUpdateErrors(updateError);
      const field = fields.displayName ? 'displayName' : fields.avatar ? 'avatar' : 'form';
      setError({ field, message: fields[field] });
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }

  const isBusy = isSaving || isUpdatingUsername || isLoggingOut || isDeleting;

  function handleOpenLogout() {
    if (isBusy) return;
    setLogoutError('');
    setIsConfirmingLogout(true);
  }

  function handleCancelLogout() {
    if (isLoggingOutRef.current) return;
    setLogoutError('');
    setIsConfirmingLogout(false);
  }

  async function handleLogout() {
    if (isLoggingOutRef.current || isSavingRef.current || isUpdatingUsernameRef.current
      || isDeletingRef.current) {
      return;
    }

    isLoggingOutRef.current = true;
    setIsLoggingOut(true);
    setLogoutError('');

    try {
      await logoutCurrentDevice();
      onLoggedOut?.();
    } catch (logoutRequestError) {
      console.error('Unable to log out of the UMO session.', logoutRequestError);
      if (isSessionExpiredError(logoutRequestError)) {
        onSessionExpired?.();
        return;
      }
      setLogoutError(getLogoutErrorMessage(logoutRequestError));
    } finally {
      isLoggingOutRef.current = false;
      setIsLoggingOut(false);
    }
  }

  function handleOpenDelete() {
    if (isBusy) return;
    setDeleteError('');
    setDeleteConfirmation('');
    setIsConfirmingDelete(true);
  }

  function handleCancelDelete() {
    if (isDeletingRef.current) return;
    setDeleteError('');
    setDeleteConfirmation('');
    setIsConfirmingDelete(false);
  }

  function handleDeleteConfirmationChange(event) {
    setDeleteConfirmation(event.target.value);
    if (deleteError) setDeleteError('');
  }

  async function handleDeleteAccount() {
    if (isDeletingRef.current || isSavingRef.current || isUpdatingUsernameRef.current
      || isLoggingOutRef.current) {
      return;
    }
    if (deleteConfirmation !== 'DELETE') return;

    isDeletingRef.current = true;
    setIsDeleting(true);
    setDeleteError('');

    try {
      const result = await deletePlayerAccount();

      if (result.status === ACCOUNT_DELETION_STATUS.DELETED) {
        onAccountDeleted?.();
        return;
      }

      // The session can no longer prove ownership, so local account data has
      // been cleared. Return to onboarding without claiming the account was
      // deleted.
      onAccountDeletionUnverified?.();
    } catch (deletionError) {
      console.error('Unable to delete the UMO player account.', deletionError);
      // Retryable failure: the account still exists, so keep every field and
      // confirmation value intact for a corrected retry.
      setDeleteError(getAccountDeletionErrorMessage(deletionError));
    } finally {
      isDeletingRef.current = false;
      setIsDeleting(false);
    }
  }

  const displayNameErrorId = error?.field === 'displayName' ? 'edit-profile-display-name-error' : undefined;
  const selectedAvatarUrl = getProfileAvatarUrl(selectedAvatarId);
  const availabilityFeedback = getAvailabilityFeedback(usernameAvailability, currentUsername);
  const availabilityTone = getAvailabilityTone(usernameAvailability.status);
  const hasAvailabilityError = usernameAvailability.status === 'invalid'
    || usernameAvailability.status === USERNAME_AVAILABILITY_STATUS.UNAVAILABLE;
  const hasUsername = Boolean(normalizeUsername(currentUsername));
  // Exact, case-sensitive match: "delete" or "Delete" must never unlock this.
  const deleteMatches = deleteConfirmation === 'DELETE';

  return (
    <main className="profile-screen edit-profile-screen" aria-labelledby="edit-profile-title">
      <div className="profile-screen__lighting" aria-hidden="true" />
      <button
        type="button"
        className="edit-profile-back"
        onClick={onCancel}
        disabled={isBusy}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m14.5 5-7 7 7 7M8 12h12" />
        </svg>
        <span>Back to Home</span>
      </button>
      <div className="profile-layout edit-profile-layout">
        <header className="profile-intro edit-profile-intro">
          <img
            src="/assets/umo-logo.png"
            alt="UMO"
            className="profile-intro__logo"
            draggable={false}
          />
          <h1 className="profile-intro__title" id="edit-profile-title">
            EDIT PLAYER PROFILE
          </h1>
          <p className="profile-intro__subtitle">
            Update your avatar or display name.
          </p>
          <div className="edit-profile-preview" aria-live="polite">
            <div className="edit-profile-preview__frame">
              {selectedAvatarUrl && (
                <img src={selectedAvatarUrl} alt="Selected player avatar" draggable={false} />
              )}
            </div>
            {displayName.trim() && <span className="edit-profile-preview__name">{displayName.trim()}</span>}
          </div>
        </header>

        <form
          className="profile-form edit-profile-form"
          onSubmit={handleSubmit}
          noValidate
          aria-busy={isBusy}
        >
          <ProfileAvatarPicker
            selectedAvatarId={selectedAvatarId}
            onSelect={handleAvatarSelect}
            heading="Choose an avatar"
            headingId="edit-profile-avatar-heading"
          />

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="edit-profile-display-name">
              Display Name
            </label>
            <input
              className={`profile-field__input${displayNameErrorId ? ' profile-field__input--invalid' : ''}`}
              id="edit-profile-display-name"
              type="text"
              name="displayName"
              autoComplete="nickname"
              placeholder="Enter your display name"
              value={displayName}
              onChange={handleDisplayNameChange}
              maxLength={MAX_DISPLAY_NAME_LENGTH * 2}
              required
              aria-invalid={Boolean(displayNameErrorId)}
              aria-describedby={displayNameErrorId}
            />
          </div>

          <div className="profile-field">
            <label className="profile-field__label" htmlFor="edit-profile-username">
              Username
            </label>
            <div className="edit-profile-username-row">
              <input
                className="profile-field__input profile-field__input--readonly"
                id="edit-profile-username"
                type="text"
                name="username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck="false"
                value={hasUsername ? `@${currentUsername}` : 'Not set'}
                readOnly
                aria-readonly="true"
              />
              <button
                type="button"
                className="edit-profile-username-change"
                onClick={handleOpenUsernameChange}
                aria-expanded={isChangingUsername}
                aria-controls="username-change-panel"
                disabled={isBusy}
              >
                {hasUsername ? 'CHANGE USERNAME' : 'SET USERNAME'}
              </button>
            </div>
          </div>

          {isChangingUsername && (
            <section
              className="username-change-panel"
              id="username-change-panel"
              aria-labelledby="username-change-title"
            >
              <div className="username-change-panel__heading">
                <h2 id="username-change-title">
                  {hasUsername ? 'Change username' : 'Register username'}
                </h2>
                {hasUsername ? (
                  <p>Current username: <strong>@{currentUsername}</strong></p>
                ) : (
                  <p>Choose a username for your player account.</p>
                )}
              </div>

              <div className="profile-field">
                <label className="profile-field__label" htmlFor="new-username">
                  {hasUsername ? 'New username' : 'Username'}
                </label>
                <div className={`username-change-input${usernameError || hasAvailabilityError ? ' username-change-input--invalid' : ''}`}>
                  <span aria-hidden="true">@</span>
                  <input
                    className={`profile-field__input${usernameError || hasAvailabilityError ? ' profile-field__input--invalid' : ''}`}
                    id="new-username"
                    type="text"
                    name="newUsername"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck="false"
                    placeholder={hasUsername ? 'Enter a new username' : 'Choose a username'}
                    value={newUsername}
                    onChange={handleUsernameChange}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleUsernameConfirm();
                      }
                    }}
                    minLength={MIN_USERNAME_LENGTH}
                    maxLength={MAX_USERNAME_LENGTH}
                    pattern="[A-Za-z0-9_]{3,16}"
                    aria-invalid={Boolean(usernameError || hasAvailabilityError)}
                    aria-describedby={`username-change-help username-change-feedback${usernameError ? ' username-change-error' : ''}${usernameFormError ? ' username-change-form-error' : ''}`}
                    disabled={isBusy}
                    required
                  />
                </div>
                <p className="username-change-help" id="username-change-help">
                  3-16 characters. Use letters, numbers, and underscores. Usernames are normalized to lowercase.
                </p>
                {usernameError && (
                  <p className="profile-error" id="username-change-error" role="alert">
                    {usernameError}
                  </p>
                )}
                <p
                  className={`username-change-feedback${availabilityTone ? ` username-change-feedback--${availabilityTone}` : ''}`}
                  id="username-change-feedback"
                  aria-live="polite"
                >
                  {availabilityFeedback}
                </p>
              </div>

              {hasUsername && <UsernameChangeEligibility eligibility={usernameEligibility} />}

              {usernameFormError && (
                <p className="profile-error" id="username-change-form-error" role="alert">
                  {usernameFormError}
                </p>
              )}

              {usernameFeedback && (
                <p className="username-change-success" aria-live="polite">
                  {usernameFeedback}
                </p>
              )}

              <div className="username-change-actions">
                <button
                  type="button"
                  className="profile-continue"
                  onClick={handleUsernameConfirm}
                  disabled={isBusy}
                >
                  {isUpdatingUsername
                    ? 'Saving…'
                    : hasUsername ? 'Confirm Change' : 'Set Username'}
                </button>
                <button
                  type="button"
                  className="edit-profile-cancel"
                  onClick={handleUsernameCancel}
                  disabled={isBusy}
                >
                  Cancel
                </button>
              </div>
            </section>
          )}

          <ProfilePlayerId
            playerId={profile?.playerId}
            labelId="edit-profile-player-id-label"
          />

          {error && (
            <p className="profile-error" id={displayNameErrorId} role="alert">
              {error.message}
            </p>
          )}

          <div className="edit-profile-actions">
            <button type="submit" className="profile-continue" disabled={isBusy}>
              {isSaving ? 'Saving…' : 'Save Changes'}
            </button>
            <button
              type="button"
              className="edit-profile-cancel"
              onClick={onCancel}
              disabled={isBusy}
            >
              Cancel
            </button>
          </div>

          <section className="edit-profile-session" aria-labelledby="edit-profile-session-title">
            <h2 className="edit-profile-session__title" id="edit-profile-session-title">
              Session
            </h2>

            {isConfirmingLogout ? (
              <div className="edit-profile-logout-confirm">
                <p>
                  Log out of this device? Your player account stays saved on the server,
                  but this device will return to player setup and you will need to create
                  a player profile again.
                </p>
                <div className="edit-profile-session__actions">
                  <button
                    type="button"
                    className="edit-profile-logout"
                    onClick={handleLogout}
                    disabled={isBusy}
                  >
                    {isLoggingOut ? 'Logging out…' : 'Log Out'}
                  </button>
                  <button
                    type="button"
                    className="edit-profile-cancel"
                    onClick={handleCancelLogout}
                    disabled={isBusy}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="edit-profile-logout"
                onClick={handleOpenLogout}
                disabled={isBusy}
              >
                Log Out of This Device
              </button>
            )}

            {logoutError && (
              <p className="profile-error" role="alert">
                {logoutError}
              </p>
            )}
          </section>

          <section
            className="edit-profile-danger"
            aria-labelledby="edit-profile-danger-title"
            aria-busy={isDeleting}
          >
            <h2 className="edit-profile-danger__title" id="edit-profile-danger-title">
              Danger Zone
            </h2>
            <p className="edit-profile-danger__warning" id="edit-profile-danger-warning">
              Deleting your account is permanent. Your player profile, date of birth,
              and every session on every device will be erased.
              {hasUsername ? (
                <> Your username <strong>@{currentUsername}</strong> is released
                  immediately and may be claimed by another player.</>
              ) : (
                ' Any username you set is released immediately and may be claimed by another player.'
              )}
              {' '}This cannot be undone.
            </p>

            {isConfirmingDelete ? (
              <div className="edit-profile-delete-confirm">
                <div className="profile-field">
                  <label className="profile-field__label" htmlFor="account-delete-confirmation">
                    Type DELETE to confirm
                  </label>
                  <input
                    ref={deleteInputRef}
                    className={`profile-field__input${deleteError ? ' profile-field__input--invalid' : ''}`}
                    id="account-delete-confirmation"
                    type="text"
                    name="deleteConfirmation"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck="false"
                    value={deleteConfirmation}
                    onChange={handleDeleteConfirmationChange}
                    onKeyDown={event => {
                      // Enter must not submit the surrounding profile form.
                      if (event.key === 'Enter') event.preventDefault();
                    }}
                    maxLength={12}
                    aria-invalid={Boolean(deleteError)}
                    aria-describedby={`edit-profile-delete-hint${deleteError ? ' edit-profile-delete-error' : ''}`}
                    disabled={isDeleting}
                  />
                  <p className="edit-profile-delete-hint" id="edit-profile-delete-hint">
                    Use capital letters. The final button unlocks only for an exact match.
                  </p>
                </div>

                {deleteError && (
                  <p className="profile-error" id="edit-profile-delete-error" role="alert">
                    {deleteError}
                  </p>
                )}

                <div className="edit-profile-delete-actions">
                  <button
                    type="button"
                    className="edit-profile-delete"
                    onClick={handleDeleteAccount}
                    disabled={!deleteMatches || isBusy}
                    aria-busy={isDeleting}
                    aria-describedby="edit-profile-danger-warning edit-profile-delete-hint"
                  >
                    {isDeleting ? 'Deleting account…' : 'Delete My Account Permanently'}
                  </button>
                  <button
                    type="button"
                    className="edit-profile-cancel"
                    onClick={handleCancelDelete}
                    disabled={isDeleting}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                ref={deleteOpenButtonRef}
                type="button"
                className="edit-profile-delete"
                onClick={handleOpenDelete}
                disabled={isBusy}
                aria-describedby="edit-profile-danger-warning"
              >
                Delete Account
              </button>
            )}
          </section>
        </form>
      </div>
    </main>
  );
}
