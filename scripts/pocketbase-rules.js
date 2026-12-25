/**
 * Conditions the PocketBase access rules share: scripts/setup-pocketbase.js and what extension packs add to it.
 */

// Signed in with a normal account (`users`): a record of any other auth collection would otherwise
// pass `@request.auth.id != ""` too.
const AUTH_RULE = '(@request.auth.id != "" && @request.auth.collectionName = "users")';

// Member roles (src/lib/roles.ts, Settings > Roles). Admins may do
// everything. Anyone else's `role` is 'supervisor', 'dispatcher' or
// 'responder'; '' is an account from before roles and counts as a dispatcher.
// What each role may do is in the settings record `rolepermissions`
// (value.<role>.<permission>), which setup-pocketbase.js makes with the defaults and
// the app always writes in full. Mirrors firestore.rules' roleMay().
const ROLE_PERMISSIONS_ID = 'rolepermissions';
const ROLE_CONDITIONS = {
  supervisor: "@request.auth.role = 'supervisor'",
  dispatcher: "(@request.auth.role = '' || @request.auth.role = 'dispatcher')",
  responder: "@request.auth.role = 'responder'",
};
// One alias for every role: each alias joins every settings record again, and joins multiply.
const MAY = (permission) =>
  `(@request.auth.isAdmin = true || (@collection.settings:rp.id ?= '${ROLE_PERMISSIONS_ID}' && (` +
  Object.entries(ROLE_CONDITIONS)
    .map(([role, is]) => `(${is} && @collection.settings:rp.value.${role}.${permission} ?= true)`)
    .join(' || ') +
  ')))';

/**
 * The requester's address is known to be theirs: they confirmed it by email (`verified`), an admin approved it
 * (`approvedEmail` holds the approved address), or the account is from before this was checked ('before', set once by
 * scripts/setup-pocketbase.js). Anyone can sign up with any address, so what's shared by address needs this too.
 * Mirrors firestore.rules' emailTrusted().
 */
const EMAIL_TRUSTED =
  '(@request.auth.verified = true || @request.auth.approvedEmail = "before" || ' +
  '(@request.auth.approvedEmail != "" && @request.auth.approvedEmail = @request.auth.email:lower))';

/** How many addresses of a `sharedWith` list the rules read. In step with MAX_SHARED in src/lib/sharing.ts. */
const MAX_SHARED = 100;

/**
 * The requester's address is on a `sharedWith` list, and known to be theirs. Each entry is compared whole: `sharedWith ~ email` also matches
 * part of an address, which let ann@x.org open what was shared with joann@x.org. The app writes the list in lower case.
 * `field` is the list, `op` is '=' or, through @collection, '?='.
 */
const sharedWithRequester = (field = 'sharedWith', op = '=') =>
  `(@request.auth.email != "" && ${EMAIL_TRUSTED} && (${Array.from({ length: MAX_SHARED }, (_, i) => `${field}.${i} ${op} @request.auth.email:lower`).join(' || ')}))`;

module.exports = { AUTH_RULE, EMAIL_TRUSTED, MAY, MAX_SHARED, ROLE_PERMISSIONS_ID, sharedWithRequester };
