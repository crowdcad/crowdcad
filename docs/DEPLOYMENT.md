# Deployment and Self-Hosting Guide

CrowdCAD supports two backends. Both are maintained in parallel and selected with `NEXT_PUBLIC_BACKEND` (`firebase` or `pocketbase`).

This guide compares them. Each setup guide covers everything through a running deployment:

- [`SETUP_FIREBASE.md`](SETUP_FIREBASE.md): managed cloud backend on Firebase and Google Cloud
- [`SETUP_POCKETBASE.md`](SETUP_POCKETBASE.md): self-hosted backend on the organization's own machine or LAN, run with Docker

Beginner-friendly versions of both guides, with separate Mac and Windows steps, are at [crowdcad.org/docs](https://crowdcad.org/docs).



`NEXT_PUBLIC_TAK_BASEMAPS` and `NEXT_PUBLIC_TAK_GEOCODER_URL` choose the basemaps and place search used for maps and aligning them. Both default to open OpenStreetMap-based services and accept `off`, which stops requests to outside map services. See `.env.example` and decision D55.

## Backend comparison

| | **Firebase** | **PocketBase** |
|---|---|---|
| Infrastructure | Managed by Google Cloud | Your machine or LAN, run with Docker |
| Cloud account | Firebase project required | None |
| Regulated data (HIPAA and similar) | Google offers a BAA for some Google Cloud products. Check Google's HIPAA covered-products list for every product your deployment uses. Compliance depends on your organization's setup and policies. | No managed BAA. If you run it on a cloud server, you need a BAA with that host. Compliance depends on your organization's setup and policies. |
| Operations | Google handles uptime, scaling and patching | Your organization handles the server, backups and updates |
| Cost | Usage-based cloud billing. Map image uploads need the Blaze plan. | Your own hardware, which can be $0 |
| Internet needed during an event | Yes | No, if all devices share the LAN |
| Good fit for | Organizations that want managed infrastructure and can sign a Google BAA for PHI | Organizations that want data to stay at the venue, no recurring cloud cost or no cloud account |

The choice depends on your infrastructure, compliance and operational needs. The app's features are the same on both backends.

## Repository and fork

Both backends start from a fork of [crowdcad/crowdcad](https://github.com/crowdcad/crowdcad) on GitHub. A fork keeps changes attributable, holds organization-specific configuration and receives future releases from `upstream`.

```bash
git clone https://github.com/YOUR_USERNAME/crowdcad.git
cd crowdcad
git remote add upstream https://github.com/crowdcad/crowdcad.git
```

**Prerequisites.** Git and Node.js 22 or newer. PocketBase also needs Docker Desktop.

## Updates

Releases are listed in [`CHANGELOG.md`](../CHANGELOG.md). The update of a fork:

```bash
git fetch upstream
git merge upstream/main
git push origin main
npm install
```

The rest depends on the backend:

- **PocketBase:** a rebuild of the containers and a new run of `setup-pocketbase.js` ([details](SETUP_POCKETBASE.md#updates))
- **Firebase:** a new deploy of `firestore.rules` and a rebuild of the app ([details](SETUP_FIREBASE.md#updates))

## Operational guidance for both backends

- **Access control.** Firebase enforces access with Firestore and Storage rules. PocketBase enforces it with the collection rules from `scripts/setup-pocketbase.js`. Rule tests come before real users.
- **Authentication.** Strong passwords for everyone, and MFA on admin accounts where the backend supports it.
- **Telemetry and logs.** `DISABLE_TELEMETRY=true` in production. Custom code needs a review for `console.log` or analytics calls that could capture PHI.
- **Backups.** Backups and point-in-time recovery on before the first real event, with a tested restore ([COMPLIANCE.md](COMPLIANCE.md#backups-and-recovery)). On Firebase with PHI, the BAA must cover them.
- **Event days.** No app updates or rule changes while an event is running ([COMPLIANCE.md](COMPLIANCE.md#before-and-during-an-event)).
- **Least privilege.** Narrow scopes for service accounts and admin roles.

## Post-deploy checks

- A sign-in, a new venue, a new event and a test call all work.
- The security rules or collection rules are active in production.
- The app opens on a second device on the team's network.

## Notes

- Each organization supplies its own backend. Firebase projects and PocketBase instances are never shared between organizations.
- Maintainer-hosted SaaS would require a separate BAA and an operational HIPAA program on the maintainer side, independent of which backend you self-host.
