import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../src/models/session.model.js';

function findIndex(keyName) {
  return Session.schema.indexes().find(([keys]) => Object.hasOwn(keys, keyName));
}

test('session collection and field definitions match the approved model', () => {
  assert.equal(Session.schema.get('collection'), 'sessions');

  const tokenHash = Session.schema.path('tokenHash');
  assert.equal(tokenHash.options.required, true);
  assert.equal(tokenHash.options.unique, true);
  assert.equal(tokenHash.options.select, false);

  const playerObjectId = Session.schema.path('playerObjectId');
  assert.equal(playerObjectId.options.ref, 'Player');
  assert.equal(playerObjectId.options.default, null);
  assert.equal(playerObjectId.options.index, true);

  const createdAt = Session.schema.path('createdAt');
  assert.equal(createdAt.options.immutable, true);

  assert.equal(Session.schema.path('expiresAt').options.default, null);
  assert.ok(Session.schema.path('lastUsedAt'));
});

test('session indexes cover lookup, player grouping, and anonymous TTL cleanup', () => {
  const tokenHashIndex = findIndex('tokenHash');
  assert.ok(tokenHashIndex, 'tokenHash index is missing');
  assert.equal(tokenHashIndex[1].unique, true);

  const playerIndex = findIndex('playerObjectId');
  assert.ok(playerIndex, 'playerObjectId index is missing');

  const ttlIndex = findIndex('expiresAt');
  assert.ok(ttlIndex, 'expiresAt TTL index is missing');
  assert.equal(ttlIndex[1].expireAfterSeconds, 0);
});

test('new sessions default to anonymous, non-expiring in code, with timestamps', () => {
  const session = new Session({ tokenHash: 'a'.repeat(64) });

  assert.equal(session.playerObjectId, null);
  assert.equal(session.expiresAt, null);
  assert.ok(session.createdAt instanceof Date);
  assert.ok(session.lastUsedAt instanceof Date);
});

test('session JSON never exposes the token hash', () => {
  const session = new Session({ tokenHash: 'a'.repeat(64) });
  const json = session.toJSON();

  assert.equal(Object.hasOwn(json, 'tokenHash'), false);
  assert.equal(JSON.stringify(json).includes('a'.repeat(64)), false);
});
