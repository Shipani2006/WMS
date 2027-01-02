/**
 * Auth HTTP handlers: validate input, call the service, send the response.
 */
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import * as authService from './auth.service.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { forgetUser } from '../../middleware/auth.js';
import { lockedMinutes, recordFailure, recordSuccess, startAttempt } from '../../utils/loginLimiter.js';

export async function login(req, res) {
  const username = typeof req.body?.username === 'string' ? req.body.username : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username.trim() || !password) {
    throw new AppError('Enter your username and password.', 400);
  }

  // No real username is this long: refuse it without keeping it in the wrong-password memory.
  if (username.length > 150 || password.length > 1000) throw new AppError('Username or password is wrong.', 401);

  const ip = req.ip || 'unknown';
  // the database ignores accents and case when it looks a user up, so the lockout must too
  const key = username.trim().normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const wait = lockedMinutes(ip, key);
  if (wait) {
    throw new AppError(`Too many wrong passwords. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`, 429);
  }

  let result;
  const finished = startAttempt(ip, key);
  try {
    result = await authService.login(username, password);
    finished();
    recordSuccess(ip, key);
  } catch (error) {
    if (error.statusCode === 401) recordFailure(ip, key);
    finished();
    if (error.statusCode === 401 || error.statusCode === 403) {
      await recordAudit({ req, user: {}, module: 'auth', action: 'sign_in_failed', summary: 'Failed sign-in',
        // Only a real account's username is kept: a mistyped password typed into the username box must not be stored.
        recordType: 'users', recordLabel: (await authService.knownUsername(username)) || '(unknown username)',
        newValues: { reason: error.message } });
    }
    throw error;
  }
  await recordAudit({ req, user: result.user, module: 'auth', action: 'sign_in', summary: 'Signed in',
    recordType: 'users', recordId: typeof result.user.id === 'number' ? result.user.id : null, recordLabel: result.user.name });
  return sendSuccess(res, { message: 'Signed in.', data: result });
}

export async function me(req, res) {
  const user = await authService.getUserById(req.user.id);
  return sendSuccess(res, { message: 'Signed-in user.', data: { user } });
}

export async function logout(req, res) {
  await authService.revokeTokens(req.user.id);
  forgetUser(req.user.id);
  return sendSuccess(res, { message: 'Signed out.' });
}

export async function changePassword(req, res) {
  // the current password is a guessable secret too: too many wrong tries lock this for a while
  const ip = req.ip || 'unknown'; const key = `pw:${req.user.id}`;
  const wait = lockedMinutes(ip, key);
  if (wait) throw new AppError(`Too many wrong passwords. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`, 429);
  try {
    await authService.changePassword(req.user.id, req.body?.currentPassword, req.body?.newPassword);
  } catch (error) {
    if (error.message === 'Your current password is wrong.') recordFailure(ip, key);
    throw error;
  }
  recordSuccess(ip, key);
  await authService.revokeTokens(req.user.id);
  forgetUser(req.user.id);
  await recordAudit({ req, module: 'auth', action: 'password_changed', summary: 'Changed own password', recordType: 'users', recordId: typeof req.user.id === 'number' ? req.user.id : null, recordLabel: req.user.username });
  return sendSuccess(res, { message: 'Password changed. Sign in again with the new password.' });
}
