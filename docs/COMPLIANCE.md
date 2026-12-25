# Security settings and your risk assessment

CrowdCAD is software your organization runs on its own Firebase project or PocketBase server. Compliance with HIPAA and similar laws depends on the organization, not on the software alone, and there is no official HIPAA certification for software ([HHS doesn't endorse private ones](https://www.hhs.gov/hipaa/for-professionals/faq/2003/are-we-required-to-certify-our-organizations-compliance-with-the-standards/index.html)). CrowdCAD is provided as is, with a set of controls that support compliance. Your organization decides which ones it needs, in its own risk assessment, and is responsible for how it runs and uses them.

Most of these settings are off until an admin turns them on, because the right answer depends on how you work. A staffed, secured command post with a team map on the wall needs different settings from laptops carried around a public venue.

## The controls

| Control | Default | Where |
| --- | --- | --- |
| [Audit log](#audit-log) | Always on for signed-in accounts | Settings > Records |
| [Idle lock](#idle-lock-and-display-boards) | Off | Settings > Security |
| [Display boards](#idle-lock-and-display-boards) | No browser marked | Settings > Security, per browser |
| [Two-step sign-in](#two-step-sign-in) | Off | Settings > Security; each person in Profile > Security |
| [Password length](#passwords-and-confirmed-addresses) | 12 characters in the app. Firebase accepts 6 until the project has a policy | Firebase console > Authentication > Settings > Password policy |
| [Confirmed addresses](#passwords-and-confirmed-addresses) | Needed for what's shared by address. Accounts from before 1.10.0 keep their access until reviewed | Settings > People |
| Security headers and Content Security Policy | On; the policy blocks hosts it doesn't list | `CSP_ENFORCE=off` in `.env` only reports. Read when the app is built. See `security-headers.js` and see [SECURITY.md](../SECURITY.md) |
| No telemetry | Nothing is sent to CrowdCAD or analytics services | [SECURITY.md](../SECURITY.md#no-telemetry) |
| [Copies on dispatch computers](#what-stays-on-the-computer) | Kept while signed in, up to 7 days | Automatic, on https addresses |
| Lite mode | No account; data stays in that browser until deleted or exported | `/lite` |
| [Retention](#retention) | Off: ended events are kept until someone deletes them | Settings > Records |
| [Legal hold](#legal-hold) | No event held | An event's summary page |
| [Full event record](#full-event-record) | Available to the event's owner and admins | An event's summary page |
| [Backups and recovery](#backups-and-recovery) | Off until you turn them on in your backend | Google Cloud (Firebase) or PocketBase Settings > Backups |

## Audit log

Every signed-in account adds rows as it works: sign-in and sign-out, idle-lock unlocks, password and two-step changes, event create/end/delete/export, legal holds, retention deletions, sharing changes, admin grants and security setting changes. Rows hold who, what and when, never patient details. Nobody can edit or delete a row, admins included. Admins see the last 30 days in Settings > Records.

The log doesn't record who viewed what. For reads, turn on your backend's own logs: on Firebase, Cloud Audit Logs "Data Access" for Firestore (Google Cloud console > IAM & Admin > Audit Logs); on PocketBase, its request logs (Settings > Logs).

## Idle lock and display boards

With the idle lock on, a signed-in dispatch page covers itself after the minutes you set without any input, and asks for the password (and the two-step code, if the account has one) again. Data keeps updating underneath, so nothing is missed. Reloading the page or opening a new tab doesn't get around it. "Sign out instead" ends the session.

The password needs the server. When there's no connection:

- **With an offline PIN**, the lock comes on as usual and takes the PIN. Each person sets their own, per browser, in Profile > Security, after entering their password. It works only while the server can't be reached, and stops after 5 wrong tries until the next password unlock. It needs an https address.
- **Without one**, the lock waits until the connection is back, because nobody could unlock the board, and the status in the top bar says so. Someone who cuts the connection can therefore keep an unlocked screen from locking, so set PINs on dispatch computers, or keep them staffed.
- A screen that is already locked stays locked.

An unlock made with no connection may be missing from the audit log.

A **display board** is a browser an admin has marked, in Settings > Security, as a screen in a staffed, secured area, such as a team map on a command-post wall. The idle lock never covers it. The mark belongs to that browser only, and turning it on or off is recorded in the audit log.

If your organization is subject to HIPAA, note that its automatic-logoff specification (45 CFR 164.312(a)(2)(iii)) is "addressable" and names no time limit. Your risk assessment decides whether you need a lock and how long it waits. If you decide you don't, write down why, for example that dispatch positions are always staffed and in a secured area.

## What stays on the computer

So a board can open and reload with no connection, a dispatch computer keeps, in the browser:

| What | How long |
|---|---|
| The app's own files and the board's empty page (no event data) | Until replaced by a newer version |
| A copy of each event opened on it, patient details included | Until sign-out, the event's end, or 7 days |
| The venue's map images | Until no event copy is left on the computer |
| Street maps saved for a venue (public map data) | Until turned off in venue setup, or the browser's data is cleared |
| Changes not sent yet, and changes the server refused | Until sent or discarded, also across sign-outs |

Event copies are encrypted with a key the browser doesn't hand out. That keeps them out of a file search. **It doesn't protect a stolen or copied disk**, because the key is in the same browser profile, and unsent changes aren't encrypted. Use full-disk encryption and a screen lock on every dispatch computer, and sign out on shared ones.

Copies are only kept on https addresses. The status in the board's top bar shows whether a board is ready to work offline.

## Two-step sign-in

After their password, people enter a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and the like). The apps are free, and no email or text message is sent.

Choose who must use it in Settings > Security: **Off**, **Admins only**, or **Everyone** (admins and dispatchers). People are asked when they sign in on a new device or after signing out, not every time they open the app. Anyone can also add an app to their own account in Profile > Security, even when it isn't required.


The database enforces it, not just the app. On Firebase, the Firestore rules refuse a session that didn't sign in with its code. With "Admins only", an admin without it keeps dispatcher access but loses admin powers. On PocketBase, the server won't issue a session without the code, so the setting applies at each person's next sign-in. Someone already signed in without an app is asked to set one up the next time they open CrowdCAD, but the server doesn't refuse their session until it ends.

To prevent a lockout, an admin can only turn it on after using it themselves in that session: by setting up an app and confirming a code.

### Firebase setup

Authenticator apps need the project upgraded to Firebase Authentication with Identity Platform, then turned on once:

1. Firebase console > Authentication > Settings > Upgrade to Identity Platform. It has a free tier for email sign-in, but the project needs billing enabled. Check current pricing for your project before upgrading.
2. With a service account: `GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/enableTotp.js`
3. In the app: set up your own app in Profile > Security, then choose who must use it in Settings > Security.

Firebase only lets a verified email set up an app. The setup screen offers to send the verification link.

**Lost phone:** `node scripts/resetTwoStep.js <email>` removes that person's app and signs them out everywhere. They set up a new one on their next visit.

### PocketBase setup

Nothing to pay for and no email service. The CrowdCAD PocketBase image includes it, and so does the PocketBase binary run from the project root. Elsewhere, copy the `pb_hooks` folder next to PocketBase's `pb_data` folder.

1. Run `node scripts/setup-pocketbase.js` (the server stack in `deploy/server` does this itself).
2. In the app: set up your own app in Profile > Security, then choose who must use it in Settings > Security.

At setup, each person gets 10 recovery codes. Each works once in place of a code. After 5 wrong codes an account waits 5 minutes, then twice as long each time, up to an hour.

**Lost phone:** the person signs in with a recovery code. Without one, an admin opens Settings > People, picks the key icon next to their name and **Lost phone**. That removes their app and signs them out everywhere.

**Forgotten password:** in the same place, **Forgot password** makes a link that works once, for 30 minutes, to hand over in person or by a message you trust. They still need their code to sign in. Both actions ask for the admin's own password and are recorded in the audit log.

**The only admin is locked out:** a PocketBase superuser opens the `twoStep` collection in the admin UI and deletes the record whose id matches the admin's id in `users`. Have at least two admins so this doesn't come up.

**Backups:** authenticator keys are encrypted with `crowdcad-two-step.key`, a file in the data folder. PocketBase's own backups and a copy of the whole folder include it. If it's lost, everyone has to be reset as above. The key and the database together are enough to read the keys, so protect backups as you would the server.

**Server clock:** codes depend on the time, so keep the server's clock set automatically.

**Without the hook:** a PocketBase server that doesn't have `pb_hooks` sends codes by email, which needs SMTP (Settings > Mail settings in the PocketBase admin UI). It also can't tell apart two saves of an event made within the same few milliseconds, so one of them can be lost.

## Passwords and confirmed addresses

**Password length.** The app asks for 12 characters and refuses common passwords. On PocketBase the server enforces the same rule. On Firebase, anyone who goes around the app can still set 6 characters until the project has its own policy: Firebase console > Authentication > Settings > Password policy, with enforcement required and a minimum of 12. `scripts/setPasswordPolicy.js` does the same. It's needed once per project, before any patient data goes in. Existing passwords keep working.

**Existing accounts.** Anyone can sign up with an address that isn't theirs, so an event or venue shared with an address opens only for an account that confirmed it or that an admin approved. Accounts from before 1.10.0 keep their access without either. After an update from an older version, an admin goes through them in Settings > People (**Show only these**):

- **Approve**, for an account known to be that person's.
- **Stop shared access**, for any other. It opens nothing shared by address until the person confirms the address.
- Delete, for accounts nobody uses.

## Retention

An admin can turn on deleting ended events a set number of days after they end (1 to 3,650). Deleting an event takes everything kept for it: calls, teams, logs, clinic records and any optional feature's data. Events on legal hold are skipped. Each deletion leaves an audit row (`event.purge`) with the event's name and end date, so you can show what was deleted and when. The rows themselves are never deleted.

Deleting by hand works the same way: the event list's **Delete** removes everything kept for the event, and refuses an event on legal hold.

The purge runs on the server, with the backend's own credentials (on Firebase the Admin SDK, on PocketBase `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD`). An admin can check what's due and delete it from Settings > Records. To run it on a schedule, set `RECORDS_PURGE_KEY` on the server to a long random value, then have a scheduler send, once a day:

```
POST https://<your app>/api/records
x-records-key: <RECORDS_PURGE_KEY>
content-type: application/json

{"action":"purge"}
```

- **Firebase:** a Cloud Scheduler HTTP job with that method, header and body.
- **PocketBase:** a cron job on the server, for example `17 3 * * * curl -fsS -X POST -H "x-records-key: $RECORDS_PURGE_KEY" -H "content-type: application/json" -d '{"action":"purge"}' https://<your app>/api/records`.

Send `{"action":"purge","dryRun":true}` to get the list without deleting anything.

Retention covers the live database only. Backups and exports keep their own copies until they expire, so set their retention to match.

## Full download and clear

In Settings > Records an admin can:

- **Download all records:** one JSON file with every event's full record, the venues, roster, calendar, accounts (never passwords), settings and audit log. Venue maps are images, so the file has only their links. It isn't encrypted and holds patient details, so keep it somewhere safe.
- **Clear all data:** deletes every event with everything kept for it, the venues, the roster and the calendar, after showing how much that is and asking for the admin's password. Accounts, settings and the audit log stay, and so do events on legal hold. It runs on the server with the same credentials as the retention purge. On PocketBase uploaded venue maps go too; on Firebase delete them in the Cloud Storage console (`venue_maps/`). Backups keep their copies until they expire.

Both are recorded in the audit log (`records.export`, `records.clear`).

## Legal hold

The event's owner or an admin can place a legal hold from the event's summary page. While it's on, nobody can delete the event (the database rules refuse it, not just the app), and retention keeps it. Placing and releasing a hold are recorded in the audit log.

## Full event record

The event's owner or an admin can export an event's complete record as one JSON file from its summary page (**Full Record**). It holds the event with every call and its log, every team and its log, the clinic records, the event log and surge history, the event's audit rows, and any optional feature's data for it. Use it for record keeping and records requests. The CSV exports stay the everyday summaries. Each export is recorded in the audit log.

## Backups and recovery

CrowdCAD keeps no copy of your data, and a new Firebase project has no backups at all. Turn them on before the first real event, so a bad deploy, a mistaken delete or a broken migration can be undone.

**Firebase.** With the [gcloud CLI](https://cloud.google.com/sdk/docs/install) signed in to an account that owns the project:

```bash
# Recovery to any minute of the last 7 days, and no deleting the database by accident
gcloud firestore databases update --database="(default)" --project=YOUR_PROJECT --enable-pitr --delete-protection

# A daily backup kept 7 days, and a weekly one kept 14 weeks
gcloud firestore backups schedules create --database="(default)" --project=YOUR_PROJECT --recurrence=daily --retention=7d
gcloud firestore backups schedules create --database="(default)" --project=YOUR_PROJECT --recurrence=weekly --day-of-week=MON --retention=14w

# Check
gcloud firestore databases describe --database="(default)" --project=YOUR_PROJECT
gcloud firestore backups schedules list --database="(default)" --project=YOUR_PROJECT
```

- **Recovering.** To get data back, restore into a *new* database, check it, then copy back what you need. Never overwrite the live one. From a point in time: `gcloud firestore databases clone --source-database="projects/YOUR_PROJECT/databases/(default)" --snapshot-time=2026-01-01T12:00:00Z --destination-database=recovered`. From a backup: `gcloud firestore backups list`, then `gcloud firestore databases restore --source-backup=... --destination-database=recovered`.
- **Test a restore** once after setting this up, and again each year. Delete the test database afterwards, which needs its own delete protection off.
- **Cost.** Point-in-time recovery and backups are billed as storage. For a CrowdCAD-sized database that is usually cents a month.
- **Firestore backups hold only Firestore.** Uploaded venue maps live in Cloud Storage; turn on [object versioning](https://cloud.google.com/storage/docs/object-versioning) or soft delete for that bucket if you need them back too.

**PocketBase.** Settings > Backups, with S3-compatible storage and a daily schedule. Copy the backups somewhere off the server, and test a restore on a scratch instance.

**Retention and backups.** Backups keep deleted events until the backups expire: 14 weeks with the schedule above. If your retention period promises deletion sooner, shorten the backup retention to match, and say so in your risk assessment.

## Before and during an event

- **Don't deploy on event days.** Hold app updates, rules changes and backend upgrades while an event is running, and for an hour before it starts. Dispatchers' open tabs keep running the version they loaded.
- **Rules changes only add access while events run.** A rule that takes access away can refuse writes from a tab still on the older version.
- **Have a paper fallback.** Print the event's posting schedule and a blank call log. If the board is unreachable, log on paper and enter the calls afterwards.

## Deploying for regulated use

Compliance with HIPAA, FERPA and state privacy laws depends on how your organization sets up and runs CrowdCAD. If your organization has obligations like these, work through this list with whoever is responsible for them. It covers what CrowdCAD touches, not your whole program.

**Agreements**
- Sign a Business Associate Agreement (or your sector's equivalent) with your hosting provider before any patient data goes in. Your organization signs it as a legal entity, so it needs one first, not a volunteer's personal account.
- On Firebase, accept Google's BAA in the Google Cloud console: IAM & Admin > Privacy & Security, pick the project, then **Review and Accept** under "Google Cloud Platform HIPAA Business Associate Addendum". Google asks you to opt in once, in any one project in your account.
- Do it from a Google Cloud **organization** (a Google Workspace or Cloud Identity domain your organization owns), with the project inside it, not from a personal Gmail account. The organization owns the projects when people leave, and its organization policies let you block services the BAA doesn't cover. Setting one up needs a domain your organization controls.
- Check Google's current [list of covered services](https://cloud.google.com/security/compliance/hipaa) for each service you use. In late 2026 it listed Firestore, Cloud Storage, Identity Platform, Cloud Run, Cloud Run functions and Cloud Scheduler. It didn't list Firebase Hosting, or Firebase Authentication by name. So for patient data, run the app on Cloud Run rather than Firebase Hosting, and upgrade sign-in to Identity Platform (two-step sign-in already needs it). Google's guidance is to turn off, or not use for patient data, any service the BAA doesn't cover.
- On PocketBase, the agreement is with whoever runs the server and stores its disks and backups.

**Encryption**
- In transit: serve the app and PocketBase only over HTTPS. Firebase does this already. Put PocketBase behind a TLS reverse proxy.
- At rest: Google encrypts Firestore data at rest. PocketBase keeps its data in SQLite files under `pb_data`, which aren't encrypted by themselves, so put them on an encrypted disk.

**Backups**
- Turn on backups and point-in-time recovery before any real data goes in: see [Backups and recovery](#backups-and-recovery).
- Confirm the backups are covered by your hosting agreement, limit who can reach them, and test a restore.

**Logs**
- CrowdCAD's audit log records changes and exports. For who read what, turn on your backend's logs: Cloud Audit Logs "Data Access" for Firestore, or PocketBase's request logs with a retention you choose (Settings > Logs).

**Accounts**
- On Firebase, a password policy of 12 characters set on the project itself.
- Every account from before 1.10.0 reviewed in Settings > People.
- Both are covered in [Passwords and confirmed addresses](#passwords-and-confirmed-addresses).

**In the app**
- Two-step sign-in for admins, or everyone.
- The idle lock, with display boards marked.
- A retention period, and legal hold for events under a records request or litigation.
- Someone who reviews the audit log on a schedule.

**Risk analysis.** Write down, for your deployment:

| Question | Your answer |
| --- | --- |
| What patient or student data goes into CrowdCAD, and who can see it? | |
| Where is it stored, and under which agreement? | |
| Who has admin access to the app, the backend console and the backups? | |
| Which devices are used, and are they shared, locked and encrypted? | |
| Which settings above are on, and why are any left off? | |
| How long are events kept, and who places legal holds? | |
| How would you notice and respond to a lost device or a compromised account? | |

**Who does what**

| CrowdCAD (the software) | Your organization |
| --- | --- |
| Access rules in the database, enforced on the server | Choosing who gets accounts and admin rights, and removing them |
| Two-step sign-in, idle lock, audit log, retention, legal hold, full record export | Turning on the settings you need, and writing down why |
| No telemetry; Lite data stays in the browser | Hosting, agreements, encryption, backups and backend logs |
| Security fixes in new releases | Applying updates, training staff, handling incidents |

## What stays with your organization

- Choosing these settings, and writing down why.
- Running your Firebase project or PocketBase server: who can reach it, backups, updates, its own logs, and any agreements your organization needs with the hosting provider.
- Training staff, devices, and what happens to exports and printouts.
- Lite mode: data stays in the browser that created it until someone deletes or exports it. That browser's user is responsible for it.
