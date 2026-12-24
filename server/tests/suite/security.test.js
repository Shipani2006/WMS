/**
 * The pieces that guard the application: errors, the response envelope,
 * the stored-secret box and the sign-in limiter.
 *
 * No database and no running server. No real credential is used anywhere
 * here: every password below is a throwaway string made up in this file.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../../src/utils/AppError.js';
import { sendError, sendSuccess } from '../../src/utils/response.js';
import { encrypt, decrypt } from '../../src/utils/secretBox.js';
import { lockedMinutes, recordFailure, recordSuccess } from '../../src/utils/loginLimiter.js';

/** A stand-in for Express's res, recording what the helpers send. */
const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

// ----------------------------------------------------------- AppError -----

for (const [message, status] of [
  ['Not found.', 404],
  ['Bad input.', 400],
  ['Not signed in.', 401],
  ['Not allowed.', 403],
  ['Already exists.', 409],
  ['Too many requests.', 429],
  ['Something broke.', 500],
  ['Busy.', 503],
]) {
  test(`AppError carries "${message}" as ${status}`, () => {
    const error = new AppError(message, status);
    assert.equal(error.message, message);
    assert.equal(error.statusCode ?? error.status, status);
    assert.ok(error instanceof Error);
  });
}

test('AppError is marked operational, so it is not a crash', () => {
  assert.equal(new AppError('x', 400).isOperational, true);
});

test('AppError defaults to 500', () => {
  const error = new AppError('x');
  assert.equal(error.statusCode ?? error.status, 500);
});

test('AppError keeps a stack trace', () => {
  assert.ok(typeof new AppError('x', 400).stack === 'string');
});

test('AppError is catchable as an Error', () => {
  assert.throws(() => { throw new AppError('x', 400); }, Error);
});

// ----------------------------------------------------------- envelope -----

test('sendSuccess uses { success, message, data }', () => {
  const res = fakeRes();
  sendSuccess(res, { data: { id: 1 }, message: 'Saved.' });
  assert.equal(res.body.success, true);
  assert.equal(res.body.message, 'Saved.');
  assert.deepEqual(res.body.data, { id: 1 });
});

test('sendError uses { success, message }', () => {
  const res = fakeRes();
  sendError(res, { message: 'Not found.', status: 404 });
  assert.equal(res.body.success, false);
  assert.equal(res.body.message, 'Not found.');
});

test('sendError sets the status code', () => {
  const res = fakeRes();
  sendError(res, { message: 'Nope.', status: 403 });
  assert.equal(res.statusCode, 403);
});

for (const status of [200, 201, 400, 401, 403, 404, 409, 500]) {
  test(`the envelope survives status ${status}`, () => {
    const res = fakeRes();
    if (status < 400) sendSuccess(res, { message: 'ok', status });
    else sendError(res, { message: 'no', status });
    assert.equal(typeof res.body.success, 'boolean');
    assert.equal(typeof res.body.message, 'string');
  });
}

for (const payload of [null, undefined, 0, '', [], {}, { a: 1 }, [1, 2, 3], 'text', false]) {
  test(`sendSuccess carries ${JSON.stringify(payload)} unchanged`, () => {
    const res = fakeRes();
    sendSuccess(res, { data: payload, message: 'ok' });
    assert.deepEqual(res.body.data, payload === undefined ? null : payload);
  });
}

// ---------------------------------------------------------- secretBox -----

for (const secret of [
  'short',
  'a longer stored secret with spaces',
  '{"json":"value"}',
  'unicode: தமிழ் 中文 émoji 🎉',
  'x'.repeat(500),
  '1234567890',
  'line\nbreak\there',
  '!@#$%^&*()_+-=[]{}|;:,.<>?',
]) {
  test(`secretBox round-trips ${JSON.stringify(secret.slice(0, 24))}`, () => {
    assert.equal(decrypt(encrypt(secret)), secret);
  });
}

test('secretBox does not store the plain text', () => {
  const plain = 'the-value-that-must-not-appear';
  assert.ok(!encrypt(plain).includes(plain));
});

test('secretBox gives a different box each time (fresh nonce)', () => {
  assert.notEqual(encrypt('same'), encrypt('same'));
});

test('secretBox refuses a tampered box, reading it as empty', () => {
  const box = encrypt('value');
  const flipped = box.slice(0, -2) + (box.endsWith('aa') ? 'bb' : 'aa');
  assert.equal(decrypt(flipped), '');
});

test('secretBox reads an empty box as empty', () => {
  assert.equal(decrypt(''), '');
});

test('secretBox reads rubbish as empty', () => {
  assert.equal(decrypt('not-a-box'), '');
});

test('secretBox reads a truncated box as empty', () => {
  assert.equal(decrypt(encrypt('value').slice(0, 10)), '');
});

test('secretBox reads null as empty', () => {
  assert.equal(decrypt(null), '');
});

// ------------------------------------------------------- loginLimiter -----

const freshUser = () => `test-user-${Math.random().toString(36).slice(2)}`;

test('a new account is not locked', () => {
  assert.equal(lockedMinutes(freshUser()), 0);
});

for (const attempts of [1, 2, 3, 4]) {
  test(`${attempts} wrong password(s) does not lock the account`, () => {
    const user = freshUser();
    for (let i = 0; i < attempts; i += 1) recordFailure(user);
    assert.equal(lockedMinutes(user), 0);
  });
}

test('the fifth wrong password locks the account', () => {
  const user = freshUser();
  for (let i = 0; i < 5; i += 1) recordFailure(user);
  assert.ok(lockedMinutes(user) > 0);
});

test('the lock is about fifteen minutes', () => {
  const user = freshUser();
  for (let i = 0; i < 5; i += 1) recordFailure(user);
  assert.ok(lockedMinutes(user) <= 15 && lockedMinutes(user) >= 14);
});

test('locking one account leaves another alone', () => {
  const locked = freshUser();
  const other = freshUser();
  for (let i = 0; i < 5; i += 1) recordFailure(locked);
  assert.ok(lockedMinutes(locked) > 0);
  assert.equal(lockedMinutes(other), 0);
});

test('a successful sign-in clears the failures', () => {
  const user = freshUser();
  for (let i = 0; i < 4; i += 1) recordFailure(user);
  recordSuccess(user);
  for (let i = 0; i < 4; i += 1) recordFailure(user);
  assert.equal(lockedMinutes(user), 0, 'the count restarted after the success');
});

test('a successful sign-in unlocks a locked account', () => {
  const user = freshUser();
  for (let i = 0; i < 5; i += 1) recordFailure(user);
  recordSuccess(user);
  assert.equal(lockedMinutes(user), 0);
});

test('more failures past the limit keep the account locked', () => {
  const user = freshUser();
  for (let i = 0; i < 20; i += 1) recordFailure(user);
  assert.ok(lockedMinutes(user) > 0);
});

test('the limiter treats usernames as distinct strings', () => {
  const user = freshUser();
  for (let i = 0; i < 5; i += 1) recordFailure(user);
  assert.equal(lockedMinutes(`${user}x`), 0);
});
