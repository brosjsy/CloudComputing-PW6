# Implementation Changes — PW5 → PW6

Brief description of implementation decisions made while turning the PW5
design into a running system.

- **Storage**: first implemented as an in-memory per-tenant store
  (`src/data.js`) rather than a database. The PW6 scope only required
  synthetic data and no payment integration, so this kept the container
  simple, while still demonstrating per-tenant data separation. Data reset
  when the container restarted. **Superseded for Practical Works 7–8** by
  the SQLite section below: a restart no longer clears bookings or the
  daily allowance. An empty Docker volume (or a new UTC day) is what resets
  them.
- **Tenant identification**: a bearer token maps 1:1 to a tenant record
  (`TENANTS` in `src/data.js`); the `identifyTenant` middleware in
  `src/server.js` is the single place that resolves a request's tenant. No
  endpoint accepts a client-supplied tenant id — this is what prevents the
  cross-tenant request in Check 2 from working even if attempted.
- **Plan limits**: enforced server-side per request, inside the same
  transaction that creates a booking (`POST /api/bookings` in
  `src/server.js`), by counting the tenant's own bookings created "today"
  before allowing a new one. A blocked request never touches the store, so
  the count cannot drift past the limit.
- **UI**: a very small static page (`public/index.html` + `public/app.js`)
  was added beyond the bare API so both tenants' state and the cross-tenant
  check could be demonstrated and screenshotted side by side in one view,
  rather than only via curl output.
- **Deployment**: single-stage Dockerfile; no separate database container.
  PW6 used `node:20-alpine` with the in-memory store. PW7–8 uses
  `node:22-alpine` so the app can keep the SQLite file on a Docker volume
  (see below).

## Follow-up: job-tracking log, status workflow and visual redesign

- **Booking lifecycle**: each booking now carries a `status` and an
  append-only `history` log (`src/data.js` — `STATUS_FLOW`,
  `advanceBooking`, `submitReview`). Stages: `checked` → `working_on_it` →
  `completed` → `finished` → `ready_for_pickup` → `confirmed_by_customer`.
  The last stage is intentionally not reachable from a plain "advance" call
  — it requires the customer's rating + comment via `POST
  /api/bookings/:id/review`, and is only accepted once the booking is
  `ready_for_pickup`, so a business can't fake a customer confirmation.
- **Tenant scoping carried through**: `advanceBooking` / `submitReview`
  both re-check `record.tenantId === tenantId` before mutating, the same
  isolation guarantee as the original `GET /api/bookings/:id`.
- **UI redesign**: gradient header, per-tenant accent colors and avatar
  emoji, colour-coded status badges, and a click-to-expand timeline panel
  per booking showing the full log plus the star-rating review once
  submitted (`public/index.html`, `public/app.js`).

## Update for Practical Works 7–8 (persistent storage, backup, restore)

- **Why it changed**: PW6 kept bookings in process memory, so a restart wiped them and there was nothing durable to back up. PW7–8 require a working data store that can be lost and restored. The tenant tokens, plan limits, status flow and review step are unchanged.
- **Store**: Node's built-in `node:sqlite` (`DatabaseSync`) writes `/data/bookings.db` inside the container (`DATA_PATH`). The file lives on a Docker named volume, not in the image. `journal_mode=WAL` and `synchronous=FULL` are set so a committed booking is durable before the API returns 201.
- **Same isolation and limit rules**: every row stores `tenant_id`. Lists, reads, advances and reviews still reject another tenant with 404 and do not modify the row. The daily allowance check and the insert run in one `BEGIN IMMEDIATE` transaction, so a 429 leaves the row count unchanged.
- **Allowance and restarts**: the Free (3) and Pro (10) UTC-day limits are now counted from the SQLite file. Restarting the container keeps today's count. Clearing the volume, or restoring an older snapshot, changes the count because the rows themselves changed. This differs from the PW5 note that a restart reset the in-memory allowance.
- **Backup**: `scripts/backup.sh` runs `scripts/sqlite-snapshot.js` in the container. That script takes a consistent copy with `VACUUM INTO`, then the shell `docker cp`s the file to `./backups/` on the host. The host directory is not the Docker volume, so the copy remains if the volume is deleted. A `.meta.json` file next to the backup records the snapshot timestamp and the rows in that file.
- **Failure and restore**: `scripts/simulate-failure.sh` stops the container and starts it on a new, empty volume. `scripts/restore.sh` copies a backup file into a volume (removing any leftover `-wal`/`-shm` files first) and starts the app on that volume. `scripts/reproduce-pw78.sh` runs the full PW7–8 experiment.
- **Image**: the Dockerfile is `node:22-alpine` because `node:sqlite` is included in Node 22. There is still one application container and no separate database server.
