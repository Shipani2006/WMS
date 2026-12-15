/**
 * Role codes - must match server/src/config/roles.js and the `roles` table.
 */
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  MD: 'md',
  HEAD: 'head',
  SUPERVISOR: 'supervisor',
  GODOWN: 'godown',
});

/** Label shown in the topbar under the user's name. */
export const ROLE_LABELS = Object.freeze({
  [ROLES.ADMIN]: 'Administrator',
  [ROLES.MD]: 'Managing director',
  [ROLES.HEAD]: 'Head office',
  [ROLES.SUPERVISOR]: 'Supervisor',
  [ROLES.GODOWN]: 'Godown person',
});

/** Where each role lands after sign-in, or when it opens a page it can't access. */
export const ROLE_HOME = Object.freeze({
  [ROLES.ADMIN]: '/dashboard',
  [ROLES.MD]: '/dashboard',
  [ROLES.HEAD]: '/dashboard',
  [ROLES.SUPERVISOR]: '/dashboard',
  [ROLES.GODOWN]: '/dashboard',
});

export function getHomePath(role) {
  return ROLE_HOME[role] || '/login';
}
