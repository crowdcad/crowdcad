# PocketBase Setup for CrowdCAD

This guide covers CrowdCAD on the PocketBase backend, for local development or a self-hosted LAN deployment. All data stays on a machine the organization controls, with no cloud account.

**Other guides**

- [Firebase setup](SETUP_FIREBASE.md): the managed cloud option
- [Backend comparison](DEPLOYMENT.md): both options side by side
- [crowdcad.org/docs/pocketbase-setup](https://crowdcad.org/docs/pocketbase-setup): a beginner version of this guide, with separate Mac and Windows instructions

**Source files**

- `src/lib/services/pocketbase/client.ts` and `PocketbaseAuthService.ts`: runtime client and auth adapter
- `docker-compose.yml`, `Dockerfile` and `Dockerfile.pocketbase`: the Docker setup used below
- `scripts/setup-pocketbase.js`: collections and access rules
- `scripts/setAdminPocketbase.js`: the first admin

`.env.local` and superuser credentials stay out of version control.

## Prerequisites

- **Git**
- **Node.js 22 or newer**, with npm. The current LTS release is recommended. The setup scripts need Node on the host, even when the app itself runs in Docker.
- **Docker Desktop** for Windows, macOS or Linux.

**Windows.** Docker Desktop is also available through `winget install -e --id Docker.DockerDesktop`. It depends on WSL2 and usually needs a restart after the first install.

**Terminals.** The commands below work in PowerShell on Windows, and in bash or zsh on macOS and Linux. Git Bash on Windows rewrites arguments that start with `/`, which breaks the `docker exec` command in step 5. The prefix `MSYS_NO_PATHCONV=1` prevents that.

**Processors.** The PocketBase image matches the host CPU (`amd64` or `arm64`), so Apple Silicon Macs run it natively. `PB_VERSION` in `Dockerfile.pocketbase` pins the version (currently 0.37.1).

## Setup

### 1. Repository

The starting point is a fork of [crowdcad/crowdcad](https://github.com/crowdcad/crowdcad) on GitHub. The `upstream` remote is the source of future releases.

```bash
git clone https://github.com/YOUR_USERNAME/crowdcad.git
cd crowdcad
git remote add upstream https://github.com/crowdcad/crowdcad.git
```

Each checkout has its own `.env.local` and `.pb-data/`. A PocketBase setup next to an existing Firebase checkout needs a separate directory.

### 2. Environment variables

The settings live in `.env.local`, which starts as a copy of the example file:

```bash
cp .env.example .env.local
```

Required values:

```env
NEXT_PUBLIC_BACKEND=pocketbase
NEXT_PUBLIC_POCKETBASE_URL=http://127.0.0.1:8090
PB_URL=http://127.0.0.1:8090
PB_ADMIN_EMAIL=admin@example.com
PB_ADMIN_PASSWORD=YourPassword123
```

| Variable | Read by | Purpose |
|---|---|---|
| `NEXT_PUBLIC_BACKEND` | App (build time) | Selects the PocketBase service implementations |
| `NEXT_PUBLIC_POCKETBASE_URL` | App (build time) | PocketBase URL the browser connects to |
| `PB_URL` | Scripts only | PocketBase URL the provisioning scripts use from the host |
| `PB_ADMIN_EMAIL` / `PB_ADMIN_PASSWORD` | Scripts only | Superuser credentials for provisioning |

**Rebuilds.** `NEXT_PUBLIC_*` values are part of the client bundle. A change to them takes effect after the `web` image is rebuilt.

**Password characters.** `$`, `#` and spaces don't work in `PB_ADMIN_PASSWORD`. Docker Compose treats `$` as a variable when it reads the file.

### 3. Node dependencies

```bash
npm install
```

The setup scripts read `.env.local` through `dotenv`. Without `node_modules` they stop with `PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD must be set`.

### 4. Containers

```bash
docker compose --env-file .env.local up -d --build
```

Two services result:

- `web`: a production build of the app on port 3000
- `pocketbase`: PocketBase on port 8090, with its data in `./.pb-data`

The first build takes several minutes.

### 5. PocketBase superuser

```bash
docker exec pocketbase /pb/pocketbase superuser upsert admin@example.com 'YourPassword123'
```

The email and password match `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD` from step 2.

This step happens once. The account is stored in `.pb-data/` and survives restarts.

### 6. Collections and access rules

```bash
node scripts/setup-pocketbase.js
```

The script provides:

- The `venues`, `events`, `dispatchLogs`, `_storage` and `settings` collections
- An `isAdmin` field on the built-in `users` collection
- Access rules that mirror `firestore.rules`. Only a record's owner or an admin can edit or delete a venue, or end an event.

Sign-up fails with "Failed to create record" until this step is complete.

**Repeat runs.** The script is safe to run again. Each run reapplies its rules, so edits made in the PocketBase admin UI are reverted. The rule constants at the top of the script are the place for different rules.

### 7. App access

| Address | Purpose |
|---|---|
| `http://localhost:3000` | CrowdCAD |
| `http://localhost:8090/_/` | PocketBase admin UI |

User accounts come from the app's sign-up screen. Passwords need at least 12 characters, and common ones are refused.

### 8. First admin

```bash
node scripts/setAdminPocketbase.js you@example.com
```

The email is the one from the account in step 7. The script reads `PB_URL`, `PB_ADMIN_EMAIL` and `PB_ADMIN_PASSWORD` from `.env.local`.

This step happens once. From the next sign-in, that admin manages everyone else's admin access in **Profile > Admin > Manage Admins**.

## Access from other devices

`NEXT_PUBLIC_POCKETBASE_URL` is the address each browser uses for PocketBase, so `127.0.0.1` only works on the host itself. Access over the LAN has these parts:

1. **Host address.** The host's LAN IP address, for example `192.168.1.20`. A DHCP reservation keeps it the same.
2. **Setting.** `NEXT_PUBLIC_POCKETBASE_URL=http://192.168.1.20:8090` in `.env.local`. `PB_URL` can stay on `127.0.0.1`, since the scripts run on the host.
3. **Rebuild.** `docker compose --env-file .env.local up -d --build`
4. **Firewall.** Inbound connections allowed on ports 3000 and 8090.
5. **Address for other devices.** `http://192.168.1.20:3000`

## Single-server setup

`deploy/server` runs CrowdCAD on one server, such as a VPS or a computer at the venue.

**Requirements**

- Docker with the Compose plugin
- A domain that already points at the server

**Setup**

The settings file is `deploy/server/.env`, a completed copy of `deploy/server/.env.example`. The start command, from the same folder:

```bash
docker compose --profile proxy up -d --build
```

**What each start provides**

- PocketBase's superuser, the collections and rules, and the first CrowdCAD admin (`CROWDCAD_ADMIN_EMAIL`). The same command is also the update.
- PocketBase on the app's own site at `/pb`, so the same images work on any domain.
- An HTTPS certificate from the bundled Caddy (`--profile proxy`), when `CROWDCAD_SITE` is a domain that points at the server.

**Existing reverse proxy.** The setup works without the proxy profile. The routes are in `deploy/server/Caddyfile`.

**PocketBase admin screens.** The site doesn't serve them. They are on the server's loopback port, `127.0.0.1:8790`, through an SSH tunnel.

**Monitoring.** `/health` and `/version` for the app, and `/pb/api/health` for PocketBase.

## Stops and restarts

```bash
docker compose down
docker compose --env-file .env.local up -d
```

Collections, records and the superuser stay in `.pb-data/`. Steps 5 to 8 don't need repeating.

## Updates

```bash
git fetch upstream
git merge upstream/main
git push origin main
npm install
docker compose --env-file .env.local up -d --build
node scripts/setup-pocketbase.js
```

The last command applies any new collections, fields or rules in the release. Release-specific steps are in [`CHANGELOG.md`](../CHANGELOG.md).

## Backups

All PocketBase data lives in `.pb-data/`. A copy of that directory, made while the stack is stopped (`docker compose down`), is a full backup.

Scheduled backups are available in the PocketBase admin UI under **Settings > Backups**.

## Email (optional)

CrowdCAD works without email. An admin can make a password reset link in **Settings > People** (the key icon next to a name), and two-step sign-in uses an authenticator app.

With email on, people reset their own forgotten passwords and confirm their addresses.

**Location.** **Settings > Email** in the app, for admins.

**Requirements.** A sender address, and a key from the mail service:

| Service | Key |
|---|---|
| Gmail or Google Workspace | An app password, which needs 2-Step Verification on the Google account |
| Brevo | An SMTP key, from the SMTP page of the Brevo account |
| Resend | An API key, and a sender address on a domain verified with Resend |
| Another mail server | Its address, port, username and password |

**Test message.** Saving sends one to the admin first. The settings are kept only if the mail service accepts it.

**App address.** The links in the emails open the address the admin is using at that moment. After a move to a new address, the settings need saving again. Links to `localhost` or a local network address work only there.

**Key storage.** The key is in the PocketBase data folder and its backups. The app never shows it again.

## Confirmed addresses

An event or venue shared with an address opens only for an account known to own that address:

- The person confirmed it with the emailed link, in **Profile > Security**.
- An admin approved it, in **Settings > People**.
- The account is from before this check. It keeps its access, and **Settings > People** lists it for review.

Access by role isn't affected.

## Password guessing limit

After 10 wrong passwords for an account from one network address, that address waits 5 minutes for that account, then twice as long each time, up to an hour.

**Reverse proxies.** The limit needs the visitor's address in `X-Forwarded-For`. The bundled Caddy sends it. In `deploy/server/.env`, `CROWDCAD_TRUST_PROXY` controls whether PocketBase believes that header:

- `auto`, the default: only when PocketBase is published to this computer alone.
- `on`: behind another proxy that sets the header itself.
- `off`: never.

`on` is unsafe where people can reach PocketBase without the proxy, because anyone could then make up an address.

## Setup without Docker

**PocketBase.** The program for each platform is at [pocketbase.io/docs](https://pocketbase.io/docs). It belongs in the project root:

```bash
./pocketbase superuser upsert admin@example.com 'YourPassword123'
./pocketbase serve --http=0.0.0.0:8090
```

**App.** A second terminal runs the app, with the `.env.local` from step 2. Access from other devices needs the LAN IP address in `NEXT_PUBLIC_POCKETBASE_URL`.

```bash
npm install
node scripts/setup-pocketbase.js
npm run build
npm start
```

**Development.** `npm run dev` replaces `build` and `start`.

## Troubleshooting

- **`docker: command not found`, or no connection to the Docker daemon.** Docker Desktop isn't installed, or its engine isn't running yet.
- **`PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD must be set`.** The Node dependencies from step 3 are missing, or the script ran outside the project root.
- **"Failed to create record" on sign-up.** The collections from step 6 are missing.
- **Password rejected on sign-up.** New passwords need at least 12 characters, and common ones are refused. The message on the page says which.
- **Other devices load the page but can't sign in.** `NEXT_PUBLIC_POCKETBASE_URL` still points at `127.0.0.1`, or the `web` image wasn't rebuilt after the change. Details are in [Access from other devices](#access-from-other-devices).
- **`docker exec ... /pb/pocketbase` fails in Git Bash.** Git Bash rewrote the `/pb/...` path. The command works in PowerShell, or with the prefix `MSYS_NO_PATHCONV=1`.
