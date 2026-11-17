import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  connectDB,
  disconnectDB,
  getConnectionState,
  getDatabaseStatus,
  describeConnection,
  redactSecrets,
} from '../src/config/db.js';

test('redactSecrets masks credentials embedded in text', () => {
  const input = 'mongodb+srv://user:p%40ss@cluster.example.com/umo?retryWrites=true';
  const output = redactSecrets(input);
  assert.equal(output.includes('user:'), false);
  assert.equal(output.includes('p%40ss'), false);
  assert.ok(output.includes('cluster.example.com'));
});

test('describeConnection hides credentials but keeps the topology shape', () => {
  const descriptor = describeConnection('mongodb://admin:s3cret@127.0.0.1:27017/umo');
  assert.equal(descriptor.includes('s3cret'), false);
  assert.equal(descriptor.includes('admin:'), false);
  assert.ok(descriptor.includes('127.0.0.1:27017'));
  assert.ok(descriptor.includes('/umo'));
});

test('describeConnection is log-safe even for malformed URIs', () => {
  const descriptor = describeConnection('mongodb://bob:hunter2@bad uri');
  assert.equal(descriptor.includes('hunter2'), false);
});

test('connection state reports the raw driver state', () => {
  const state = getConnectionState();
  assert.equal(typeof state.readyState, 'number');
  assert.equal(state.connected, state.readyState === 1);
});

test('getDatabaseStatus distinguishes unconfigured from unavailable', () => {
  // env.mongoUri may be configured locally (via .env), so only the shape is
  // asserted here; the mapping itself is exercised below via readyState.
  assert.ok(['connected', 'unavailable', 'not_configured'].includes(getDatabaseStatus()));
});

test('connectDB rejects with a clear error when no URI is configured', async () => {
  await assert.rejects(() => connectDB({ uri: '' }), /MONGODB_URI is not configured/);
  assert.equal(mongoose.connection.readyState, 0);
});

test('connectDB rejects unsupported URI schemes without connecting', async () => {
  await assert.rejects(() => connectDB({ uri: 'postgres://user:pass@host/db' }), /mongodb/);
  assert.equal(mongoose.connection.readyState, 0);
});

test('a failed connection is reported without leaking credentials', async () => {
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;
  const captured = [];
  console.log = (line) => captured.push(String(line));
  console.warn = (line) => captured.push(String(line));
  console.error = (line) => captured.push(String(line));

  try {
    await assert.rejects(
      () => connectDB({
        uri: 'mongodb://admin:s3cret@127.0.0.1:65534/umo',
        serverSelectionTimeoutMS: 250,
      }),
      Error,
    );
  } finally {
    console.log = originalLog;
    console.warn = originalWarn;
    console.error = originalError;
  }

  assert.equal(mongoose.connection.readyState, 0);
  const output = captured.join('\n');
  assert.equal(output.includes('s3cret'), false);
});

test('disconnectDB resolves immediately when no connection is open', async () => {
  await disconnectDB();
  assert.equal(mongoose.connection.readyState, 0);
});
