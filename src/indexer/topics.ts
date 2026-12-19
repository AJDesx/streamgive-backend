/**
 * Event topic names emitted by each watched contract. The handlers, the
 * dispatcher and the test helpers all take their topic strings from here, so a
 * typo such as `renew` for `renewed` fails to compile instead of silently
 * matching nothing.
 */

/** Topics emitted by the ngo-registry contract. */
export const NGO_REGISTRY_TOPICS = {
  register: 'register',
  approved: 'approved',
  renewed: 'renewed',
  revoked: 'revoked',
  metadata: 'metadata',
  catset: 'catset',
  cntrycode: 'cntrycode',
} as const;

/** Topics emitted by the donation-vault contract. */
export const DONATION_VAULT_TOPICS = {
  created: 'created',
  withdraw: 'withdraw',
  cancel: 'cancel',
  pause: 'pause',
  resume: 'resume',
  topup: 'topup',
  ratemod: 'ratemod',
  /** Alias of `pause` that the handler also accepts. */
  paused: 'paused',
  /** Alias of `resume` that the handler also accepts. */
  resumed: 'resumed',
} as const;

export type NgoRegistryTopic = (typeof NGO_REGISTRY_TOPICS)[keyof typeof NGO_REGISTRY_TOPICS];
export type DonationVaultTopic = (typeof DONATION_VAULT_TOPICS)[keyof typeof DONATION_VAULT_TOPICS];
