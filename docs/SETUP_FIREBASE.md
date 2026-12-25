# Firebase Setup for CrowdCAD

This guide covers CrowdCAD on the Firebase backend, for local development and production. Firebase is the managed cloud option.

**Other guides**

- [PocketBase setup](SETUP_POCKETBASE.md): the self-hosted option
- [Backend comparison](DEPLOYMENT.md): both options side by side
- [crowdcad.org/docs/firebase-setup](https://crowdcad.org/docs/firebase-setup): a beginner version of this guide, with separate Mac and Windows instructions

**Regulated data.** Google offers a BAA for some Google Cloud products. Its covered-products list shows which ones. Compliance depends on the organization's setup and policies. [COMPLIANCE.md](COMPLIANCE.md) covers the settings that support it.

**Source files**

- `src/app/firebase.ts`: runtime initialization
- `firestore.rules`: access control

**Keys.** Firebase web config values, the API key included, are public by design and ship in the client bundle. Security comes from the Firestore and Storage rules. Service account keys are private and never belong in version control or client code.

## Prerequisites

- Git
- Node.js 22 or newer with npm (current LTS recommended)
- Firebase CLI: `npm install -g firebase-tools`
- A Google account

**Windows PowerShell.** Globally installed npm commands are `.ps1` scripts. The message that running scripts is disabled goes away after one run of `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## 1. Repository

The starting point is a fork of [crowdcad/crowdcad](https://github.com/crowdcad/crowdcad) on GitHub. The `upstream` remote is the source of future releases.

```bash
git clone https://github.com/YOUR_USERNAME/crowdcad.git
cd crowdcad
git remote add upstream https://github.com/crowdcad/crowdcad.git
npm install
```

## 2. Firebase project

The project is created in the [Firebase Console](https://console.firebase.google.com/). It has five parts:

1. **Project.** The project ID is needed later. Google Analytics is optional.

2. **Authentication.** **Build > Authentication > Get started**, with the **Email/Password** provider enabled. CrowdCAD uses email and password sign-in only.

3. **Firestore.** **Build > Firestore Database > Create database**, in **production mode**. The location is permanent. The real rules arrive in step 4.

4. **Storage (optional).** Only venue map images use Cloud Storage. A default bucket requires the Blaze (pay-as-you-go) plan. Without a bucket, map uploads fail and everything else works.

5. **Web app.** **Project settings > General > Your apps**, with a Web app added. Its `firebaseConfig` values are needed in step 3. Firebase Hosting isn't needed here.

## 3. Environment variables

The settings live in `.env.local`, which starts as a copy of the example file:

```bash
cp .env.example .env.local
```

Values from the web app in step 2:

```env
NEXT_PUBLIC_BACKEND=firebase
NEXT_PUBLIC_FIREBASE_API_KEY=AIza...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project-id.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890
NEXT_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef123456
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=G-XXXXXXX
DISABLE_TELEMETRY=true
```

- **Required values.** `apiKey`, `projectId`, `authDomain` and `storageBucket`. The `storageBucket` value is needed even without Storage.
- **Bucket names.** Buckets created since late 2024 use `PROJECT_ID.firebasestorage.app`. Older projects use `PROJECT_ID.appspot.com`.
- **Optional value.** `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`.
- **Telemetry.** `DISABLE_TELEMETRY=true` is recommended for any deployment that may handle PHI.

## 4. Security rules and indexes

A production-mode database denies all reads and writes until rules are deployed.

```bash
firebase login
firebase deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
```

The command deploys `firestore.rules` and `firestore.indexes.json` from the repository root. Index builds take a few minutes. A release that changes either file needs a new deploy.

**Storage rules.** A project with a Storage bucket also needs rules for it, under **Storage > Rules** in the console. Uploads go to `venue_maps/`. A minimal rule set:

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /venue_maps/{file} {
      allow read: if request.auth != null;
      allow write: if request.auth != null
        && request.resource.size < 20 * 1024 * 1024
        && request.resource.contentType.matches('image/.*');
    }
  }
}
```

## 5. App start

**Development**

```bash
npm run dev
```

**Events**

```bash
npm run build
npm start
```

The app is at `http://localhost:3000`. User accounts come from its sign-up screen.

**Other devices.** `npm start` listens on all interfaces, so devices on the same network reach the app at `http://<host LAN IP>:3000`.

## 6. First admin

The admin role covers the certification list and admin management in **Profile > Admin**. It is a boolean `isAdmin` field on the user's `users/{uid}` document. Users can't set it on themselves, so a service account sets the first one.

1. **Service account key.** **Project settings > Service accounts > Generate new private key**, in the console. The JSON file belongs outside the repository.

2. **Account.** The future admin signs in to the app once.

3. **Script.**

   ```bash
   # macOS / Linux
   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json node scripts/setAdmin.js you@example.com
   ```

   ```powershell
   # Windows PowerShell
   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\service-account.json"
   node scripts/setAdmin.js you@example.com
   ```

From the next sign-in, that admin manages everyone else's admin access in **Profile > Admin > Manage Admins**.

**Key removal.** A key that is no longer needed should be deleted under **Service accounts** in the Google Cloud console.

## Forgot-password emails

The sign-in screen's "Forgot password?" link uses Firebase Auth's `sendPasswordResetEmail`. Firebase sends the email itself, with no SMTP setup.

**Authorized domains.** The app's domain must be listed under **Authentication > Settings > Authorized domains**. `localhost` and the project's `firebaseapp.com` and `web.app` domains are listed by default.

## Password policy

The app asks for 12 characters and refuses common passwords. Firebase itself accepts 6 characters from anyone who goes around the app, until the project has a policy. A project with real patient information needs one before any goes in.

**Console.** **Authentication > Settings > Password policy**, with enforcement required and a minimum length of 12.

**Script.** The same setting, with the service account key from step 6:

```bash
node scripts/setPasswordPolicy.js
```

Existing passwords keep working.

## Confirmed addresses

An event or venue shared with an address opens only for an account known to own that address:

- The person confirmed it with the emailed link, in **Profile > Security**.
- An admin approved it, in **Settings > People**.
- The account is from before this check. It keeps its access, and **Settings > People** lists it for review.

**Review.** A project with real patient information needs every account from before 1.10.0 checked there, after the update. **Approve** is for an account known to be that person's, and **Stop shared access** for any other.

Access by role isn't affected.

## Server credentials

**Sign Out Everywhere** and deleting a person's sign-in account run on the server with the Admin SDK. Without credentials there, the app says so, and the account has to be deleted in the Firebase console under **Authentication**.

## Updates

**Order.** The new version of the app first, then its rules. A new account made in the old app is refused under the new rules.

```bash
git fetch upstream
git merge upstream/main
git push origin main
npm install
firebase deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
npm run build
npm start
```

Release-specific steps are in [`CHANGELOG.md`](../CHANGELOG.md).

## Emulator Suite

The Emulator Suite runs Auth, Firestore and Storage locally for rules development and the E2E tests. Ports are set in `firebase.json`.

```bash
firebase emulators:start --only firestore,auth,storage
```

The app connects to the emulators when `NEXT_PUBLIC_USE_FIREBASE_EMULATOR=true` and `NEXT_PUBLIC_USE_FIRESTORE_EMULATOR=true` are set. The `test:e2e:serve` script in `package.json` is a working example.

## Firebase Hosting

Firebase Hosting serves Next.js through its web frameworks integration, which requires the Blaze plan.

`firebase.json` in this repository contains rules and emulator settings only. `firebase.json.template` has the `hosting` block that belongs in it.

```bash
firebase experiments:enable webframeworks
npm run build
firebase deploy --only hosting,firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
```

**Other hosts.** Any Node host that runs `npm run build` and `npm start`, or the `Dockerfile`, also works.

**Domain.** The deployed domain belongs under Authorized domains.


**CI deploys.** The `NEXT_PUBLIC_FIREBASE_*` values and a deploy credential are CI secrets. Workload Identity Federation or a least-privilege service account is safer than a long-lived `firebase login:ci` token.

## Compliance

- **BAA.** Firestore or Storage with PHI needs a signed Google BAA for the project before any real data goes in. Every third-party integration needs the same coverage.
- **Third parties.** No PHI goes to analytics, crash reporting or other services without a BAA.
- **Passwords.** The [password policy](#password-policy) is set on the project, not only in the app.
- **Accounts.** Accounts from before 1.10.0 are [reviewed](#confirmed-addresses) in **Settings > People**.
- **Security settings.** The idle lock, display boards and two-step sign-in are in **Profile > Admin > Security**. Two-step sign-in on Firebase needs the project upgraded to Identity Platform and one run of `scripts/enableTotp.js`. Details are in [COMPLIANCE.md](COMPLIANCE.md).

## Production checklist

- Signed Google BAA if processing PHI
- Password policy of 12 characters on the project
- Accounts from before 1.10.0 reviewed in Settings > People
- `firestore.rules` deployed and tested, and Storage rules set if Storage is enabled
- MFA on admin Google accounts, and service accounts scoped to least privilege
- `DISABLE_TELEMETRY=true`
- Firestore point-in-time recovery, delete protection and a backup schedule turned on, and a restore tested ([COMPLIANCE.md](COMPLIANCE.md#backups-and-recovery))
- Documented incident response and breach notification plans

## Troubleshooting

- **`Missing or insufficient permissions` in the browser console.** The rules from step 4 aren't deployed to this project, or `--project` didn't match `NEXT_PUBLIC_FIREBASE_PROJECT_ID`.
- **`auth/operation-not-allowed` on sign-up.** The Email/Password provider isn't enabled.
- **`auth/unauthorized-domain`.** The domain or IP address in use isn't under Authorized domains.
- **`Missing required Firebase env vars` in the terminal or browser.** `.env.local` lacks one of the required values, or the server started before the file was saved. A restart picks up the file. `NEXT_PUBLIC_*` values are read at build time, so production also needs a new `npm run build`.
- **Unexpected rule behavior.** The Emulator Suite reproduces it, and the Emulator UI (`http://localhost:4000`) shows how each rule was evaluated.
