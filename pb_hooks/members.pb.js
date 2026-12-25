/**
 * Admins see members' email addresses. PocketBase hides an account's email from everyone but itself unless the
 * account chose to show it, so Settings > People would list "(no email on record)" and an admin couldn't tell whose
 * role, password or authenticator app they were changing. Which accounts an admin may read is still up to the users
 * collection's rules (scripts/setup-pocketbase.js).
 */
onRecordEnrich((e) => {
  const who = e.requestInfo ? e.requestInfo.auth : null;
  if (who && who.collection().name === 'users' && who.getBool('isAdmin')) e.record.ignoreEmailVisibility(true);
  e.next();
}, 'users');
