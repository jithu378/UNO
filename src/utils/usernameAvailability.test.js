import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  USERNAME_AVAILABILITY_STATUS,
  createUsernameAvailabilityController,
} from './usernameAvailability.js';

function createTimers() {
  let nextId = 1;
  const pending = new Map();

  return {
    setTimer(callback, delay) {
      const id = nextId;
      nextId += 1;
      pending.set(id, { callback, delay });
      return id;
    },
    clearTimer(id) {
      pending.delete(id);
    },
    runNext() {
      const entry = pending.entries().next();
      assert.equal(entry.done, false, 'expected a pending timer');
      const [id, { callback }] = entry.value;
      pending.delete(id);
      callback();
    },
    get size() {
      return pending.size;
    },
  };
}

async function flushPromises() {
  await new Promise(resolve => setImmediate(resolve));
}

test('debounces availability checks to the most recent username', async () => {
  const timers = createTimers();
  const calls = [];
  const states = [];
  const controller = createUsernameAvailabilityController({
    checkAvailability: async (username) => {
      calls.push(username);
      return { username, available: true };
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onStateChange: state => states.push(state),
  });

  controller.schedule('alice');
  controller.schedule('bob');

  assert.equal(timers.size, 1);
  assert.deepEqual(calls, []);
  assert.equal(states.at(-1).username, 'bob');
  assert.equal(states.at(-1).status, USERNAME_AVAILABILITY_STATUS.CHECKING);

  timers.runNext();
  await flushPromises();

  assert.deepEqual(calls, ['bob']);
  assert.deepEqual(states.at(-1), {
    status: USERNAME_AVAILABILITY_STATUS.AVAILABLE,
    username: 'bob',
    available: true,
  });

  controller.dispose();
});

test('stale availability responses never replace newer results', async () => {
  const timers = createTimers();
  const resolvers = new Map();
  const states = [];
  const controller = createUsernameAvailabilityController({
    checkAvailability: username => new Promise((resolve) => {
      resolvers.set(username, resolve);
    }),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onStateChange: state => states.push(state),
  });

  controller.schedule('alice');
  timers.runNext();
  controller.schedule('bob');
  timers.runNext();
  await flushPromises();

  assert.deepEqual([...resolvers.keys()], ['alice', 'bob']);

  resolvers.get('bob')({ username: 'bob', available: true });
  await flushPromises();
  assert.equal(states.at(-1).username, 'bob');
  assert.equal(states.at(-1).status, USERNAME_AVAILABILITY_STATUS.AVAILABLE);

  // The older request settles last and must be ignored.
  resolvers.get('alice')({ username: 'alice', available: false });
  await flushPromises();
  assert.equal(states.at(-1).username, 'bob');
  assert.equal(states.at(-1).available, true);

  controller.dispose();
});

test('empty usernames go idle and never request availability', () => {
  const timers = createTimers();
  const calls = [];
  const states = [];
  const controller = createUsernameAvailabilityController({
    checkAvailability: async (username) => {
      calls.push(username);
      return { username, available: true };
    },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onStateChange: state => states.push(state),
  });

  controller.schedule('');

  assert.equal(timers.size, 0);
  assert.deepEqual(calls, []);
  assert.equal(states.at(-1).status, USERNAME_AVAILABILITY_STATUS.IDLE);

  controller.dispose();
});

test('dispose cancels a pending check and ignores an in-flight result', async () => {
  const timers = createTimers();
  let resolveCheck;
  const states = [];
  const controller = createUsernameAvailabilityController({
    checkAvailability: () => new Promise((resolve) => {
      resolveCheck = resolve;
    }),
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onStateChange: state => states.push(state),
  });

  controller.schedule('alice');
  assert.equal(timers.size, 1);
  timers.runNext();
  await flushPromises();
  controller.dispose();
  assert.equal(timers.size, 0);

  const stateCount = states.length;
  resolveCheck({ username: 'alice', available: true });
  await flushPromises();
  assert.equal(states.length, stateCount);
});
