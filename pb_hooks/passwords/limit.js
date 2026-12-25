/**
 * Slows down password guessing (../passwords.pb.js). Wrong passwords are counted for an account from one network
 * address: after 10, that address waits 5 minutes for that account, then twice as long each time, up to an hour. The
 * right password clears the count. Someone else's guessing can't lock an account out, since they come from another
 * address. Kept in memory: a restart clears it.
 *
 * The address is right only when PocketBase is told which proxy to believe (Settings > trusted proxy;
 * scripts/setup-pocketbase.js does it for the bundled server). Otherwise everyone behind the proxy
 * counts as one address.
 */
const TRIES = 10;
const FIRST_WAIT = 5 * 60000;
const LONGEST_WAIT = 60 * 60000;
const FORGET_AFTER = 24 * 60 * 60000;
const MOST_KEPT = 20000;
const STORE = 'crowdcad-password-tries';

const keyOf = (e, account) => `${e.realIP()}|${String(account).trim().toLowerCase().slice(0, 200)}`;

/** Changes the counts all at once, so guesses sent together are each counted. */
function change(fn) {
  $app.store().setFunc(STORE, (saved) => {
    const all = JSON.parse(saved || '{}');
    fn(all);
    return JSON.stringify(all);
  });
}

function forgetOld(all, now) {
  const keys = Object.keys(all);
  if (keys.length < MOST_KEPT) return;
  for (const key of keys) if (now - all[key].at > FORGET_AFTER) delete all[key];
  // Still full: the oldest go, never one that is waiting.
  const rest = Object.keys(all).filter((key) => all[key].until <= now).sort((a, b) => all[a].at - all[b].at);
  for (const key of rest.slice(0, Math.max(0, Object.keys(all).length - MOST_KEPT / 2))) delete all[key];
}

/**
 * Counts a try before the password is looked at. Answers how many minutes are left to wait (0: go ahead), and whether
 * this try is the one that starts a wait if it's wrong.
 */
function start(e, account) {
  const key = keyOf(e, account);
  const now = Date.now();
  let minutes = 0;
  let last = false;
  change((all) => {
    forgetOld(all, now);
    const seen = all[key] && now - all[key].at < FORGET_AFTER ? all[key] : { n: 0, until: 0 };
    if (seen.until > now) {
      minutes = Math.ceil((seen.until - now) / 60000);
      return;
    }
    const n = seen.n + 1;
    last = n % TRIES === 0;
    const wait = last ? Math.min(FIRST_WAIT * Math.pow(2, n / TRIES - 1), LONGEST_WAIT) : 0;
    all[key] = { n, at: now, until: now + wait };
  });
  return { minutes, last };
}

function clear(e, account) {
  const key = keyOf(e, account);
  change((all) => {
    delete all[key];
  });
}

const message = (minutes) => `Too many wrong passwords. Wait ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`;

module.exports = { clear, message, start };
