> This document reflects CrowdCAD 1.6.0 plus the unreleased map zones work (checked 2026-09-29). The PocketBase schema and API surface can change independently of the app, so verify against a live `/api/collections/{name}` response if anything looks stale.

# CrowdCAD Interface Control Document (ICD): PocketBase Backend

## 1. Overview

CrowdCAD is a dispatch and event-staffing web application (Next.js) used to plan events, staff venues and run live dispatch during an event (tracking calls, team status, equipment and post assignments).

CrowdCAD supports two interchangeable backends, selected at build/runtime via the `NEXT_PUBLIC_BACKEND` environment variable: **Firebase** (default) and **PocketBase** (self-hosted, e.g. for LAN/offline deployments). This document describes only the **PocketBase** backend (`NEXT_PUBLIC_BACKEND=pocketbase`), currently pinned to **PocketBase v0.37.1** (see `Dockerfile.pocketbase`).

This document is written to be integration-agnostic: it describes the raw PocketBase data interface (collections, fields, REST/SSE access) so that any external system (CrowdCAD's own frontend, a TAK integration or anything else) can read and write CrowdCAD data correctly.

## 2. Accessing the Data

### 2.1 Base URL

All access goes through a single PocketBase server, e.g. `http://<host>:8090`. The app reads this from `NEXT_PUBLIC_POCKETBASE_URL`.

### 2.2 REST endpoints

PocketBase exposes a standard REST API per collection at `/api/collections/{collectionName}/records`:

| Operation | Method & path |
|---|---|
| List/search | `GET /api/collections/{collection}/records?filter=...&sort=...&page=...&perPage=...` |
| View one | `GET /api/collections/{collection}/records/{id}` |
| Create | `POST /api/collections/{collection}/records` (JSON or multipart body) |
| Update | `PATCH /api/collections/{collection}/records/{id}` (partial: only sent fields change) |
| Delete | `DELETE /api/collections/{collection}/records/{id}` |
| Download a file field | `GET /api/files/{collection}/{recordId}/{filename}` |

`filter` uses PocketBase's own query-expression syntax (e.g. `filter=(userId='abc123' && status='active')`). Values interpolated into filters should be escaped (the app does this via the SDK's `pb.filter()` helper) to avoid filter-injection.

Only fields declared on a collection are accepted or returned. Unknown fields sent in a create or update body are silently dropped (see §4 notes on `events`).

### 2.3 Authentication

The built-in `users` collection is a PocketBase **auth collection**:

- `POST /api/collections/users/auth-with-password` with `{ identity, password }` → returns `{ token, record }`. The token is a JWT sent as `Authorization: Bearer {token}` on subsequent requests.
- `POST /api/collections/users/records` to sign up (`email`, `password`, `passwordConfirm`).
- `POST /api/collections/users/request-password-reset`, `/confirm-password-reset` for password recovery.
- `POST /api/collections/users/auth-refresh` to renew a token using the current one.

Access rules differ per collection and per operation (set by `scripts/setup-pocketbase.js`, which mirrors `firestore.rules` so both backends enforce the same guarantees):

- **`venues`**: list/view are for the owner, accounts whose whole address is in `sharedWith`, everyone for an org-wide venue (`isOrgVenue = true`), and admins. Create requires `@request.body.userId = @request.auth.id` (a record can only be created with yourself as owner). Update/delete require `userId = @request.auth.id || @request.auth.isAdmin = true`, so only the owner or an admin may edit or delete a venue.
- **`events`**: list/view are for the owner, accounts whose whole address is in `sharedWith`, everyone for an org-designated event, and admins, and need a role that may view events. Create is self-owned, same as `venues`. Update allows the owner or an admin unrestricted writes; a user in `sharedWith` or on an org-designated event (`isOrgEvent = true`) may also update a record, but only if the request leaves `userId`, `sharedWith`, `isOrgEvent`, `ended` and `endedAt` untouched. These "protected fields" (who owns/can see/can end the event) can only be changed by the owner or an admin. Delete requires owner or admin. PocketBase stamps `savedAt` on every save. An update may send the `savedAt` it was made from as `basedOn`, and is refused (404) if the record has been saved since. Send it in a `POST /api/batch` request: only there are the check and the save one step. An update without `basedOn` isn't checked and can overwrite someone else's change to the same field.
- **`dispatchLogs`**: list/view/update/delete all require `userId = @request.auth.id || @request.auth.isAdmin = true`. **Unlike `venues`/`events`, reading another user's dispatch logs is also blocked.** Create is self-owned.
- **`_storage`**: list/view/create need an account whose role may view events (Settings > Roles). Create names the uploader in `owner`, which can't be changed afterwards. Update/delete are the `owner`'s or an admin's; files from before `owner` existed are an admin's. The file itself is served to anyone who has its address.
- **`settings`**: list/view use the open rule; create/update/delete additionally require `@request.auth.isAdmin = true`.
- **`users`**: see §3.1's note on the built-in auth collection's own rules, which are tighter than the open rule used above.

`userId`/`sharedWith` are still not relation fields and carry no database-level referential integrity (§5), but as of this schema they **are** enforced as access-control predicates by PocketBase itself on `venues`, `events` and `dispatchLogs`. Earlier versions of this document described access control as application-layer only. The `fix/venue-owner-only-edit`, `fix/org-event-dispatch-access` and `fix/org-event-dispatch-write-access` fixes moved it into PocketBase for `venues`, `events` and `dispatchLogs`.

### 2.4 Realtime (SSE) subscriptions

PocketBase pushes live changes over a single Server-Sent-Events stream at `GET /api/realtime`:

1. Open an `EventSource` connection to `{baseURL}/api/realtime`. The server sends a `PB_CONNECT` event containing a `clientId`.
2. `POST /api/realtime` with `{ clientId, subscriptions: [...] }` (and the same `Authorization` bearer header used for REST) to (re)declare which topics that client wants. Topics are strings like:
   - `"{collection}/*"`: all records in a collection (create/update/delete)
   - `"{collection}/{recordId}"`: a single record
3. Subsequent matching changes arrive as SSE messages named after the collection, with a JSON payload `{ action: "create"|"update"|"delete", record: {...} }`.

The official PocketBase JS SDK (used by CrowdCAD) wraps this as `pb.collection(name).subscribe(topic, callback)` / `.unsubscribe(topic)` and manages the connect/reconnect handshake automatically.

## 3. Collections

CrowdCAD's PocketBase instance has the custom collections below plus PocketBase's **built-in `users` auth collection**. Their fields are declared in `scripts/pocketbase-schema.js`, and `src/lib/backendParity.test.ts` fails when these tables and that file differ. Firestore holds the same collections and fields. There are no separate "units", "calls" or "assignments" collections. Those concepts live as JSON-typed fields nested inside `events` (documented as sub-shapes in §3.7, since they're integral to the event data model).

### 3.1 `users` (built-in auth collection)

Only fields actually read/written by the app are listed; PocketBase auth collections also carry internal system columns (password hash, token key, verification state, etc.) not exposed here.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char, system) | Primary key, auto-generated. | No | `"a1b2c3d4e5f6g7h"` |
| `email` | email (system) | Login identity. | No | `"medic@example.org"` |
| `name` | text | Display name. | Yes | `"Jordan Lee"` |
| `phone` | text | Contact phone number. | Yes | `"+1-555-0100"` |
| `isAdmin` | bool | Grants access to CrowdCAD's Profile → Admin section (manage other admins, org settings). Added via `scripts/setAdminPocketbase.js`; not present by default until the setup script runs. | Yes (defaults false) | `true` |
| `approvedEmail` | text | The address an admin approved for this account, or `before` on accounts from before addresses were checked. What's shared by address opens only for an approved or confirmed one. Only an admin sets it. | Yes | `"medic@example.org"` |
| `role` | text | Member role: `supervisor`, `dispatcher` or `responder` (`src/lib/roles.ts`). Empty on accounts from before roles, which count as dispatchers. Only an admin changes it. | Yes | `"dispatcher"` |
| `dispatchVocabularyPresetId` | text | The dispatcher's chosen dispatch-language preset (see `src/hooks/useDispatchVocabulary.ts`). | Yes | `"ems-standard"` |

### 3.2 `venues`

Reusable venue templates: layout, posts and equipment, independent of any specific event.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"m3n4o5p6q7r8s9t"` |
| `name` | text | Venue name. | No (required) | `"Downtown Stadium"` |
| `userId` | text | `id` of the `users` record that owns/created the venue. A plain text copy of the id (no PocketBase relation field). | Yes | `"a1b2c3d4e5f6g7h"` |
| `equipment` | json (`Equipment[]`) | Venue's default equipment inventory. See §3.7. | Yes | `[{"id":"eq1","name":"AED #1","status":"Available"}]` |
| `layers` | json (`Layer[]`) | Named map layers, each with its own posts and zones. See §3.7. | Yes | `[{"id":"l1","name":"Main Map","posts":[...],"zones":[...]}]` |
| `posts` | json (`Post[]`) | Flat list of posts when the venue has no layers. See §3.7. | Yes | `[{"name":"Gate A","x":12.5,"y":40.0}]` |
| `mapUrl` | text | URL/path to the venue's base map image. | Yes | `"/files/maps/stadium.png"` |
| `sharedWith` | json (`string[]`) | Email addresses of other users granted access to this venue. | Yes | `["helper@example.org"]` |
| `isOrgVenue` | bool | If true, visible to every user on this instance (set by an admin) in addition to the owner and sharedWith list. | Yes (defaults false) | `false` |
| `setupSteps` | json (`string[]`) | Venue setup steps done by the last save, so editing shows them ticked. | Yes | `["basics", "map"]` |
| `offlineMaps` | bool | Dispatch computers offer to keep this venue's street maps for offline use. | Yes (defaults false) | `true` |
| `vehiclesEnabled` | bool | Vehicles are set up for this venue (events at it can turn on a Vehicles tab). | Yes (defaults false) | `true` |
| `vehicles` | json (`Vehicle[]`) | The venue's vehicles. See §3.7. | Yes | `[{"id":"v1","name":"Cart 1","location":"Gate A"}]` |
| `defaultHospitals` | json (`DefaultHospital[]`) | Hospitals picked in venue setup: `id`, `name`, `lat?`, `lng?`. | Yes | `[{"id":"h1","name":"General"}]` |
| `description` | text (≤2000) | The venue's description, shown on its overview. | Yes | `"Enter from the north side"` |
| `address` | text (≤300) | Street address. | Yes | `"1 Stadium Way"` |
| `contactInfo` | text (≤500) | Who to reach about the venue in general. | Yes | `"Front office 555-0100"` |
| `leads` | json (`VenueLead[]`) | The venue's leads: `name`, `phone?`, `email?`, `rosterId?` (set when picked from the roster). | Yes | `[{"name":"Jane Doe","phone":"555-0101"}]` |

### 3.3 `events`

The central planning/dispatch record for a single event: a snapshot of the venue plus staffing, calls and assignments as the event runs.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"e1f2g3h4i5j6k7l"` |
| `name` | text | Event name. | Yes | `"Summer Festival 2026"` |
| `date` | text | Event date, stored as an ISO 8601 string (see §5). Stored as plain text (no PocketBase `date` field type). | Yes | `"2026-08-15T00:00:00.000Z"` |
| `userId` | text | `id` of the owning `users` record (plain text with no relation). | Yes | `"a1b2c3d4e5f6g7h"` |
| `venue` | json (`Venue`) | Snapshot of the venue used for this event (copied from `venues` at event-create time, then edited independently). See §3.2/§3.7. | Yes | `{"id":"m3n4o5...","name":"Downtown Stadium",...}` |
| `sharedWith` | json (`string[]`) | Email addresses with access to this event. | Yes | `["helper@example.org"]` |
| `postingTimes` | json (`string[]`) | Labels for the shift/posting time slots used to build the schedule grid. | Yes | `["06:00","08:00","10:00"]` |
| `staff` | json (`Staff[]`) | Field teams ("units") working the event. See §3.7. | Yes | `[{"team":"Team 1","status":"Available",...}]` |
| `supervisor` | json (`Supervisor[]`) | Supervisory units. See §3.7. | Yes | `[{"team":"Supervisor 1","status":"Available",...}]` |
| `calls` | json (`Call[]`) | Incidents/calls logged during the event. See §3.7. | Yes | `[{"id":"c1","order":1,"status":"Active",...}]` |
| `dispatchZones` | json (`DispatchZone[]`) | Dispatch zones, one per dispatch-zone-flagged `venue.layers[].zones` entry. Each gets its own "{name} Calls" tab in the dispatch view. See §3.7. | Yes | `[{"id":"z1","name":"Zone 2"}]` |
| `eventLog` | json (`TeamLogEntry[]`) | Notes typed into the dispatch board's Log view while it had a note box (it is a search now, so nothing new is written; earlier notes still show), each `{timestamp, message}` with `message` as "HHMM - text" like a team's log. The Log view itself is built from every team, supervisor, call and MCI log plus these (src/lib/eventLog.ts). | Yes | `[{"timestamp":1766000000000,"message":"1405 - Gate B closed"}]` |
| `status` | text | Event lifecycle state. `"draft"`, `"scheduled"` (set up ahead of its day and not launched yet) or `"active"`. | Yes | `"active"` |
| `eventPosts` | json (`Post[]`) | Posts as configured for this specific event (may diverge from the venue template). See §3.7. | Yes | `[{"name":"Gate A","x":12.5,"y":40.0}]` |
| `eventEquipment` | json (`EventEquipment[]`) | Equipment inventory for this event. See §3.7. | Yes | `[{"id":"eq1","name":"AED #1","status":"Available","locationId":"Gate A"}]` |
| `vehiclesEnabled` | bool | Vehicles are on for this event: the dispatch board shows a Vehicles tab. | Yes (defaults false) | `true` |
| `eventVehicles` | json (`Vehicle[]`) | This event's vehicles (copied from the venue's at event setup, then edited independently). See §3.7. | Yes | `[{"id":"v1","name":"Cart 1","location":"Team 2"}]` |
| `pendingAssignments` | json (`{ [team]: { post, time } }`) | Assignments queued but not yet committed to `postAssignments`, keyed by team name. | Yes | `{"Team 1":{"post":"Gate A","time":"08:00"}}` |
| `postAssignments` | json (`{ [time]: { [post]: team } }`) | Committed post assignment grid: for each posting time, which team covers which post. See §3.7. | Yes | `{"08:00":{"Gate A":"Team 1"}}` |
| `interactionSessions` | json (`InteractionSession[]`) | Client-side usage-tracking sessions (mouse/keystroke activity timestamps) for the dispatch UI. See §3.7. | Yes | `[{"sessionId":"s1","eventId":"e1f2...","startTime":1755000000000,"mouseClicks":[],"keyStrokes":[]}]` |
| `isOrgEvent` | bool | If true, visible to every user on this instance (set by an admin or the event owner) in addition to the owner and sharedWith list. Also one of the "protected fields" a shared/org-event member cannot change via a direct write. See §2.3. | Yes (defaults false) | `false` |
| `ended` | bool | Whether the event has been ended (manually or automatically after its designated End Time plus one hour with no further dispatch activity). Once true, the dispatch board rejects further writes. A protected field. See §2.3. | Yes (defaults false) | `true` |
| `endedAt` | number | Epoch ms when the event was ended; unset while active. A protected field. See §2.3. | Yes | `1757280000000` |
| `attendance` | number | How many people attended, typed on the summary page; reports show calls per 1,000 attendees. | Yes | `42000` |
| `clinics` | json (`Clinic[]`) | The event's clinics, one per clinic post of its venue. See §3.7. | Yes | `[{"id":"c1","name":"Main Clinic"}]` |
| `createdAt` | text | When the event was created, ISO 8601. | Yes | `"2026-11-01T18:00:00.000Z"` |
| `scheduleStart`, `scheduleEnd` | number | The event's start and end, epoch ms. | Yes | `1765990000000` |
| `callTime` | text (≤5) | When staff should arrive, `HH:MM` on the event's day. | Yes | `"07:30"` |
| `defaultHospitals` | json (`DefaultHospital[]`) | Hospitals picked in event setup before they moved to the venue. Still read when set. | Yes | `[{"id":"h1","name":"General"}]` |
| `mapMode` | text | Unset or `"standard"`, or `"tak"` for the optional live-tracking module. A protected field. | Yes | `"standard"` |
| `legalHold` | bool | While true, the event can't be deleted, by hand or by the retention purge. A protected field. | Yes (defaults false) | `false` |
| `legalHoldAt` | number | When the hold was placed, epoch ms. A protected field. | Yes | `1766000000000` |
| `legalHoldBy` | text | Email of whoever placed the hold. A protected field. | Yes | `"admin@example.org"` |
| `surgeLimitPercent` | json (number) | Percent of teams on calls at which the surge display turns red. 70 when unset. | Yes | `65` |
| `pendingTransportSurgeThreshold` | json (number) | Patients pending transport at which a surge alert fires. 3 when unset. | Yes | `4` |
| `unassignedCallSurgeSeconds` | json (number) | Seconds a call may wait without a team before a surge alert fires. 120 when unset. | Yes | `90` |
| `manualSurgeActive` | bool | A dispatcher has declared a surge. | Yes (defaults false) | `false` |
| `manualSurgeStartedAt` | json (number) | When that surge started, epoch ms. Cleared when it ends. | Yes | `1766000000000` |
| `surgeLog` | json (`SurgePeriod[]`) | Past and current declared surges: `startedAt`, `endedAt?` (epoch ms). | Yes | `[{"startedAt":1766000000000}]` |
| `savedAt` | autodate | PocketBase only. Stamped on every save; the version an update names as `basedOn` (§2.3). | No | `"2026-12-24 18:00:00.000Z"` |

### 3.4 `dispatchLogs`

Append-style log of dispatch-page activity for an event.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"d1e2f3g4h5i6j7k"` |
| `eventId` | text | `id` of the related `events` record (plain text with no relation). | Yes | `"e1f2g3h4i5j6k7l"` |
| `userId` | text | `id` of the `users` record that created the log entry (plain text with no relation). Used by the app's own query for a user's dispatch logs (Profile → Security) and by the `dispatchLogs` access rule (§2.3). | Yes | `"a1b2c3d4e5f6g7h"` |
| `data` | json | Log payload; shape is caller-defined and not further constrained by the schema. | Yes | `{"type":"call-created","callId":"c1"}` |

### 3.5 `_storage`

Generic file store used by the app's storage adapter (e.g. venue map images), keyed by an application-defined logical path rather than by collection semantics.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"f1g2h3i4j5k6l7m"` |
| `path` | text | Logical path the app looks the file up by (app-level convention, e.g. `"maps/stadium.png"`). Intended to be unique per path, though uniqueness is enforced by the app's find-or-create logic rather than a documented DB constraint. | No (required) | `"maps/stadium.png"` |
| `file` | file | The uploaded binary. Served at `/api/files/_storage/{id}/{filename}`. | Yes | `"stadium_a1b2.png"` |
| `owner` | text | The `users` id of the account that uploaded it. Empty on files from before this field. | Yes | `"a1b2c3d4e5f6g7h"` |

### 3.6 `settings`

Small key/value store for org-wide configuration (currently used for the certifications list offered when adding staff).

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"s1t2u3v4w5x6y7z"` |
| `key` | text | Setting name. Observed value: `"certifications"`. | No (required) | `"certifications"` |
| `list` | json (`string[]`) | Value for the setting. For `"certifications"`, the list of certification labels offered in the UI. | Yes | `["CPR","EMT-B","EMT-P","RN","MD/DO"]` |
| `value` | json | Value of a setting that isn't a list, such as the security settings or the role permissions. | Yes | `{"deleteEndedAfterDays":365}` |


### 3.6.1 `roster`

The organization's staff roster (the Roster page, `src/lib/roster.ts`; Firestore: `roster/{personId}`). Only admins write. A role with "See the whole roster" reads every entry, and anyone else reads the entry with their own email.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"r1s2t3u4v5w6x7y"` |
| `name` | text (≤80) | The person's name, matched (case-insensitive) against team member names. | No (required) | `"Jane Doe"` |
| `licensure` | text (≤40) | Licensure or certification. | Yes | `"EMT"` |
| `eventsStaffed` | number | Events staffed. Goes up once per event the person is on when the event is saved; admins can edit it. | Yes | `4` |
| `staffedEventIds` | json (`string[]`) | Events already counted in `eventsStaffed` (the latest 200). | Yes | `["e1f2g3h4i5j6k7l"]` |
| `region` | text (≤80) | City or region. | Yes | `"Berkeley"` |
| `email` | text (≤120) | Contact email. | Yes | `"jane@example.org"` |
| `phone` | text (≤40) | Contact phone. | Yes | `"555-0100"` |
| `notes` | text (≤1000) | No longer written: notes are in `rosterNotes`. Older entries may still have it. | Yes | `"Bilingual (Spanish)"` |
| `updatedAt` | number | Epoch ms of the last edit. | Yes | `1764000000000` |
| `role` | text (≤20) | The person's member role, set on their account too when they have one. | Yes | `"dispatcher"` |

### 3.6.2 `rosterNotes`

Free-text notes about a person on the roster, apart from the roster because only admins read them. `id` is the `roster` record's id.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | The person's `roster` id. | No | `"r1s2t3u4v5w6x7y"` |
| `notes` | text (≤1000) | The notes. | Yes | `"Bilingual (Spanish)"` |

### 3.6.3 `calendar`

One small entry per event (`src/lib/calendar.ts`), so everyone signed in sees what is on without reading the event itself. Only admins write. `id` is the event's id.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | The event's id. | No | `"e1f2g3h4i5j6k7l"` |
| `eventId` | text | The event's id again. | Yes | `"e1f2g3h4i5j6k7l"` |
| `name` | text (≤200) | Event name. | Yes | `"Summer Festival 2026"` |
| `day` | text (≤10) | `YYYY-MM-DD`. | Yes | `"2026-08-15"` |
| `venueId` | text | The venue's id. | Yes | `"m3n4o5p6q7r8s9t"` |
| `venueName` | text (≤200) | The venue's name. | Yes | `"Downtown Stadium"` |
| `status` | text (≤20) | Where the event is in its run. | Yes | `"scheduled"` |
| `scheduleStart`, `scheduleEnd` | number | The event's start and end, epoch ms. | Yes | `1765990000000` |
| `callTime` | text (≤5) | When staff should arrive, `HH:MM`. | Yes | `"07:30"` |
| `updatedAt` | number | Epoch ms of the last change. | Yes | `1764000000000` |

### 3.6.4 `audit`

The audit log (`src/lib/services/audit.ts`). An account adds rows only as itself, admins read them all, an event's owner reads the rows about that event, and no one edits or deletes one.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"u1v2w3x4y5z6a7b"` |
| `t` | number | When, epoch ms. | No (required) | `1766000000000` |
| `uid` | text | `id` of the account that did it. | No (required) | `"a1b2c3d4e5f6g7h"` |
| `actor` | text | That account's email. | Yes | `"jane@example.org"` |
| `action` | text (≤64) | What was done. | No (required) | `"event.end"` |
| `target` | text (≤200) | What it was done to: an event name, an email, a setting key. | Yes | `"Summer Festival 2026"` |
| `eventId` | text | The event it is about. | Yes | `"e1f2g3h4i5j6k7l"` |
| `detail` | text (≤500) | A short note. Never patient details. | Yes | `"role: responder to dispatcher"` |

### 3.6.5 `dispatchVocabularyPresets`

Dispatch language presets people made (`src/lib/dispatchVocabulary`). Everyone signed in reads them; the creator or an admin changes one.

| Field | Type | Description | Nullable | Example |
|---|---|---|---|---|
| `id` | text (15-char) | Primary key. | No | `"p1q2r3s4t5u6v7w"` |
| `name` | text (≤200) | The preset's name. | Yes | `"Our terms"` |
| `terms` | json (`Record<string, string>`) | Every term, not only the changed ones. | Yes | `{"Call":"Job"}` |
| `createdBy` | text | `id` of the account that made it. | Yes | `"a1b2c3d4e5f6g7h"` |
| `createdByName` | text (≤200) | That account's name. | Yes | `"Jane Doe"` |
| `basedOn` | text | The preset it was copied from. | Yes | `"ems-standard"` |
| `createdAt` | number | Epoch ms. | Yes | `1764000000000` |

### 3.7 Embedded JSON sub-shapes (nested inside `venues` and `events`)

PocketBase stores these as opaque `json` fields with no server-side schema; the TypeScript contracts in `src/app/types.ts` are the only thing enforcing the shapes below.

**`Post`**: a location on a venue map. Either a bare string (a legacy/simple post name) or an object:
| Field | Type | Description |
|---|---|---|
| `name` | string | Post name. |
| `x`, `y` | number \| null | Position as a percentage of map width/height. On a geo layer, null when the post is outside the image. |
| `lat`, `lng` | number \| null (optional) | Real coordinates. On a geo layer (an aligned image or a drawn area) they are the post's position; on an image-only layer they are provenance from a GIS import, and rendering uses `x`/`y`. |
| `isClinic` | bool (optional) | Marks this post as a clinic. |
| `clinicId` | string (optional) | Stable id, generated once when `isClinic` first becomes true. Survives the post being renamed later; used to match this post against `events.clinics` entries. |

**`Layer`**: `id`, `name`, `mapUrl?`, `posts: Post[]`, `zones?: Zone[]`, `geoBounds?` (present when the layer's `mapUrl` was georeferenced via a GIS import), and the real-world map fields below. A layer is a **geo layer** when its image has a current alignment or it has a drawn area (`src/lib/geo/layers.ts`); geo layers show on a live map in venue setup and dispatch.
| Field | Type | Description |
|---|---|---|
| `alignment` | object (optional) | The image's real-world alignment: `mapUrl` (the image it was made for; it applies only while equal to the layer's), `naturalWidth`, `naturalHeight`, `controlPoints[]` (`x`, `y` in image percent, `lat`, `lon`), `origin` (`lat`, `lon`), `transform` (`a`..`f`: local meters east/north to image percent), `residualM` (estimated error in meters, null with 3 points), `ownerUid`, `updatedAt`. Set in venue setup's Map alignment step, or from `geoBounds` for a GIS import. |
| `takAlignment` | object (optional) | The same shape, written while alignment was a TAK-only step. Read when `alignment` is absent; not written any more. |
| `area` | `{ polygon: {lat,lng}[] }` (optional) | A drawn area of interest for a layer with no image: the layer is the live map centered on it. Three or more points. |

**`Clinic`**: `id` (matches a clinic-flagged `Post.clinicId`), `name` (kept in sync with that post's current name). `events.clinics: Clinic[]` is populated additively from the event's `venue.posts` (see `src/lib/clinics.ts`'s `syncClinicsFromVenue`).

**`Zone`**: a polygon area drawn on a venue map layer (e.g. "Zone 2"):
| Field | Type | Description |
|---|---|---|
| `id` | string | Stable id, generated once when the zone is drawn and kept through renames, recolors and edits. |
| `name` | string | Zone name. |
| `color` | string | Hex color used to render the polygon, e.g. `"#3b82f6"`. |
| `points` | `{x,y}[]` | Polygon vertices, in order, each a percentage of map width/height (same coordinate system as `Post.x`/`Post.y`). Empty for a zone drawn on a drawn-area layer. |
| `coords` | `{lat,lng}[]` (optional) | The same polygon in real coordinates, on a geo layer. Zone membership on a geo layer is tested in coordinates. |
| `isDispatchZone` | bool (optional) | Marks this zone as a dispatch zone with its own "{name} Calls" tab in the dispatch view. |

**`DispatchZone`**: `id` (matches a dispatch-zone-flagged `Zone.id`), `name` (kept in sync with that zone's current name). `events.dispatchZones: DispatchZone[]` is populated additively from the event's `venue.layers[].zones` (see `src/lib/zones.ts`'s `syncDispatchZonesFromVenue`). A call is routed into a dispatch zone's tab purely by geometry: whether `call.location` names a post whose coordinates fall inside that zone's polygon (`src/lib/zones.ts`'s `findZonesForPost`/`getCallZoneIds`). `Call` has no `zoneId` field.

**`Equipment`** (venue-level): `id`, `name`, `status` (free-text status string), `assignedTeam?`, `location?`.

**`EventEquipment`** = `Equipment` + `locationId?`, `defaultLocation?`, `notes?`.

**`Vehicle`**: `id`, `name`, `location?` (a post name, or the name of the unit crewing it). Equipment on a vehicle has the vehicle's `name` as its `location` (and, on an event, its `defaultLocation`), so it is shown wherever the vehicle is (`src/lib/vehicles.ts`).

Equipment custody (optional, on event equipment; written by `src/lib/equipmentCustody.ts`, absent on older data and derived from `status`/`assignedTeam`/`location` when missing):
- `phase?`: `'staged' | 'retrieving' | 'carried' | 'with_care_team' | 'returning' | 'in_clinic'`.
- `holder?`: `{ kind: 'post' | 'team' | 'clinic', name }`, who or what has it. `location` mirrors `holder.name`; `assignedTeam` is the unit fetching it (`retrieving`) or the holding unit.
- `custodyLog?`: `{ t, phase, holder, team?, by: 'status' | 'dispatcher' | 'tracking' }[]`, the last 50 changes, oldest first.

**`Staff`** (a field team / "unit"):
| Field | Type | Description |
|---|---|---|
| `team` | string | Team name/identifier. |
| `location` | string | Current location/post. |
| `status` | string | Free-text status (e.g. availability). |
| `members` | string[] | Member names. |
| `log?` | `{timestamp:number, message:string}[]` | Activity log for this team. |
| `originalPost?` | string | Post the team was originally assigned before any reassignment. |
| `statusSince?` | number | Epoch ms when the team entered its current `status`/`location`; drives the team timer. Stamped by the dispatch page on every status or location change (absent on events that predate it, in which case the timer falls back to the logs). |

**`Supervisor`**: same shape as `Staff` but with a single `member: string` instead of `members: string[]`.

**`Call`** (an incident):
| Field | Type | Description |
|---|---|---|
| `id` | string | Call identifier (generated by the app, separate from PocketBase record ids). |
| `order` | number | Display/creation order. |
| `status` | string | Free-text call status. |
| `location` | string | Where the call is. |
| `assignedTeam` | string[] | Team(s) responding. |
| `chiefComplaint` | string | Reason for the call. |
| `source?`, `age?`, `gender?` | string | Optional patient/context details. |
| `priority?`, `duplicate?`, `clinic?`, `pin?` | bool | Flags. `pin?` pins the call to the top of its list (below `priority?` calls); cleared automatically once the call resolves and never logged. |
| `duplicateOf?`, `clinicId?` | string | Reference ids (plain strings with no relation). |
| `log?` | `{timestamp:number, message:string}[]` | Call activity log. |
| `notes?` | string | Free text. |
| `detachedTeams?` | `{team:string, reason:string}[]` | Teams detached from the call and why. |
| `equipmentTeams?`, `equipment?` | string[] | Related equipment/teams. |
| `outcome?` | `"Discharged" \| "AMA" \| "Rolled from Clinic" \| "Transported" \| "Pending Transport"` | Clinic disposition. |
| `transportUnit?` | string | Ambulance/transport unit number, captured when `outcome` is set to `"Transported"`. |
| `complaintCategory?` | string | Reporting category set in the summary's review (`src/lib/complaintCategories.ts` ids). Unset, the category is worked out from `chiefComplaint` and `notes`. |

**`postAssignments`**: `{ [time: string]: { [post: string]: string /* team */ } }`. The committed schedule grid.

**`pendingAssignments`**: `{ [team: string]: { post: string; time: string } }`. Assignments staged but not yet placed into `postAssignments`.

**`InteractionSession`**: `sessionId`, `eventId`, `startTime` (epoch ms), `endTime?` (epoch ms), `mouseClicks: {timestamp:number}[]`, `keyStrokes: {timestamp:number}[]`.


## 4. Fields in the app's TypeScript types that PocketBase doesn't have

`src/app/types.ts`'s `Event` also declares `postingStart`/`postingEnd`, `startTime`/`endTime` and `start`/`end`. They are read from old Firebase events made before `scheduleStart` and `scheduleEnd`, and nothing writes them. PocketBase silently drops them. Every other field of `Event` and `Venue` is saved on both backends.

## 5. Notes

- **Timestamp format**: `events.savedAt` is the only PocketBase `autodate` field, and there are no `date` fields. `events.date` is a plain `text` field populated by the frontend with `new Date(...).toISOString()`, which is ISO 8601 in UTC, e.g. `"2026-08-15T00:00:00.000Z"`. Timestamps inside JSON sub-objects (`Call.log[].timestamp`, `Staff.log[].timestamp`, `InteractionSession.startTime/endTime`, `MouseClickLog.timestamp`, `KeyStrokeLog.timestamp`) are JS epoch milliseconds (numbers). The format depends on where the value originates.
- **No `created`/`updated` fields**: the custom collections don't define PocketBase's usual `created`/`updated` pair. `events` has `savedAt` (§3.3), and `roster` and `calendar` have an `updatedAt` the app writes.
- **ID conventions**: every collection's primary key (`id`) is a 15-character lowercase alphanumeric string (`^[a-z0-9]{15}$`), auto-generated by PocketBase. Cross-references between collections (`events.userId`, `venues.userId`, `dispatchLogs.eventId`, `Call.duplicateOf`, `Call.clinicId`) are stored as plain text copies of the referenced id. None of them are PocketBase `relation` fields, so referential integrity (e.g. cascading delete, existence checks) is not enforced by the database.
- **No soft deletes**: `deleteDocument` issues a real PocketBase `DELETE`; there is no `deleted`/`isDeleted` flag or tombstone record in any collection. Deletion is permanent.
- **Access control is enforced by PocketBase itself for most collections**: as detailed in §2.3, `venues`/`events`/`dispatchLogs` restrict create/update/delete (and, for `dispatchLogs`, list/view too) to the owning user or an admin, with `events` additionally allowing a `sharedWith`/`isOrgEvent` member to write non-protected fields. `_storage` files are replaced and deleted only by whoever uploaded them or an admin. `sharedWith` is matched against whole addresses, and only its first 100 entries are read. An integration talking to the API directly should expect writes outside these rules to fail with `403` or `404`.
- **JSON fields are schemaless in PocketBase**: all `json`-typed fields (venue/staff/calls/equipment/etc.) are validated only by the frontend's TypeScript types in `src/app/types.ts`. A non-CrowdCAD client can write any JSON shape into them without the server rejecting it.
