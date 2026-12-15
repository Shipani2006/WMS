/**
 * Role codes. They must match the `roles.code` values inserted by database/seed.js
 * and the role list in client/src/config/roles.js.
 */
export const ROLES = Object.freeze({
  ADMIN: 'admin', // Administrator - full access
  MD: 'md', // Managing Director - view only: Agent workflow and Success rate
  HEAD: 'head', // WMS Head office - all godowns, corrections and approvals
  SUPERVISOR: 'supervisor', // WMS godown supervisor
  GODOWN: 'godown', // WMS godown person - weighbridge entry
});

export const ROLE_NAMES = Object.freeze({
  [ROLES.ADMIN]: 'Administrator',
  [ROLES.MD]: 'Managing Director',
  [ROLES.HEAD]: 'Head Office',
  [ROLES.SUPERVISOR]: 'Supervisor',
  [ROLES.GODOWN]: 'Godown Person',
});
