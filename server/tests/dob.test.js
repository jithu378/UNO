import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DOB_UTC_OFFSET_HOURS,
  MIN_DOB_YEAR,
  parseDateOnly,
  toUtcDateString,
  validateDateOfBirth,
} from '../src/utils/dob.js';

test('parseDateOnly accepts real calendar dates only', () => {
  assert.deepEqual(parseDateOnly('1998-02-28'), { year: 1998, month: 2, day: 28 });
  assert.deepEqual(parseDateOnly('2000-02-29'), { year: 2000, month: 2, day: 29 });

  for (const value of [
    '2026-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-10',
    '2026-01-00',
    '26-01-01',
    '2026-1-01',
    '2000/01/01',
    'not-a-date',
    '',
    null,
    undefined,
    20260101,
  ]) {
    assert.equal(parseDateOnly(value), null, `expected ${String(value)} to be rejected`);
  }
});

test('validateDateOfBirth enforces the minimum year and rejects far-future dates', () => {
  const now = new Date('2026-06-01T12:00:00.000Z');

  assert.equal(validateDateOfBirth('1900-01-01', { now }).valid, true);
  assert.equal(validateDateOfBirth(`${MIN_DOB_YEAR - 1}-12-31`, { now }).valid, false);
  assert.equal(validateDateOfBirth('2099-01-01', { now }).valid, false);
  assert.equal(validateDateOfBirth('2026-06-01', { now }).valid, true);
});

test('date-of-birth comparison follows the furthest-ahead timezone, not the server timezone', () => {
  // At 00:30 UTC, UTC+14 is still 14:30 on the same UTC date.
  const earlyUtc = new Date('2026-06-01T00:30:00.000Z');
  assert.equal(validateDateOfBirth('2026-06-01', { now: earlyUtc }).valid, true);
  assert.equal(validateDateOfBirth('2026-06-02', { now: earlyUtc }).valid, false);

  // At 12:00 UTC, UTC+14 has already crossed into the next calendar day.
  const lateUtc = new Date('2026-06-01T12:00:00.000Z');
  assert.equal(validateDateOfBirth('2026-06-02', { now: lateUtc }).valid, true);
  assert.equal(validateDateOfBirth('2026-06-03', { now: lateUtc }).valid, false);

  // The allowance is exactly the UTC+14 offset in hours.
  assert.equal(MAX_DOB_UTC_OFFSET_HOURS, 14);
});

test('toUtcDateString never shifts a date-only value', () => {
  assert.equal(toUtcDateString(new Date('1999-12-31T23:59:59.999Z')), '1999-12-31');
  assert.equal(toUtcDateString(new Date('2000-01-01T00:00:00.000Z')), '2000-01-01');
});
