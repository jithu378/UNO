export const USERNAME_AVAILABILITY_DEBOUNCE_MS = 400;

export const USERNAME_AVAILABILITY_STATUS = Object.freeze({
  IDLE: 'idle',
  CHECKING: 'checking',
  AVAILABLE: 'available',
  UNAVAILABLE: 'unavailable',
  ERROR: 'error',
});

/**
 * Debounces advisory username availability checks and discards stale results.
 *
 * A response is only delivered when it belongs to the most recently scheduled
 * username. Every new schedule invalidates both the pending timer and any
 * earlier in-flight request, so a slow response can never replace newer
 * feedback. The backend remains authoritative for the actual username write.
 */
export function createUsernameAvailabilityController({
  checkAvailability,
  debounceMs = USERNAME_AVAILABILITY_DEBOUNCE_MS,
  setTimer = (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimer = timerId => globalThis.clearTimeout(timerId),
  onStateChange = () => {},
} = {}) {
  if (typeof checkAvailability !== 'function') {
    throw new TypeError('createUsernameAvailabilityController requires a checkAvailability function.');
  }

  let timerId = null;
  let requestToken = 0;
  let disposed = false;

  function notify(state) {
    if (!disposed) onStateChange(state);
  }

  function clearPendingTimer() {
    if (timerId === null) return;
    clearTimer(timerId);
    timerId = null;
  }

  function cancel() {
    requestToken += 1;
    clearPendingTimer();
  }

  function schedule(username) {
    cancel();

    if (typeof username !== 'string' || !username) {
      notify({ status: USERNAME_AVAILABILITY_STATUS.IDLE, username: '' });
      return;
    }

    const token = requestToken;
    notify({ status: USERNAME_AVAILABILITY_STATUS.CHECKING, username });

    timerId = setTimer(() => {
      timerId = null;

      Promise.resolve()
        .then(() => checkAvailability(username))
        .then((result) => {
          if (disposed || token !== requestToken) return;

          notify({
            status: result?.available
              ? USERNAME_AVAILABILITY_STATUS.AVAILABLE
              : USERNAME_AVAILABILITY_STATUS.UNAVAILABLE,
            username: result?.username ?? username,
            available: Boolean(result?.available),
          });
        })
        .catch((error) => {
          if (disposed || token !== requestToken) return;
          notify({ status: USERNAME_AVAILABILITY_STATUS.ERROR, username, error });
        });
    }, debounceMs);
  }

  function dispose() {
    disposed = true;
    cancel();
  }

  return Object.freeze({ schedule, cancel, dispose });
}
