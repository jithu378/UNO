import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidStoredDOB, parseDOB } from './dobStorage.js';

function toUtcDateString(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

test('stored DOB validation accepts only real, non-future date-only values', () => {
  assert.equal(isValidStoredDOB('1998-02-28'), true);
  assert.equal(isValidStoredDOB('2000-02-29'), true);

  for (const value of [
    null,
    undefined,
    '',
    '1998-2-28',
    '28-02-1998',
    '1998-02-30',
    '1998-13-01',
    'not-a-date',
    '2999-01-01',
  ]) {
    assert.equal(isValidStoredDOB(value), false, `expected ${String(value)} to be invalid`);
  }
});

test('the current UTC date is accepted regardless of the device timezone', () => {
  assert.equal(isValidStoredDOB(toUtcDateString(new Date())), true);
});

test('parsing a date-only value does not shift the calendar day', () => {
  const date = parseDOB('1998-02-28');

  assert.ok(date instanceof Date);
  assert.equal(date.getFullYear(), 1998);
  assert.equal(date.getMonth(), 1);
  assert.equal(date.getDate(), 28);
  assert.equal(parseDOB('1998-02-30'), null);
});
