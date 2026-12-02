# Booking SaaS — Practical Works 5–8

**Report (start here):**

- [Report-PW5-8.md](Report-PW5-8.md) — combined report, renders on GitHub
- [Report-PW5-8.pdf](Report-PW5-8.pdf) — the same report as a PDF
- [Booking-SaaS-Report.html](Booking-SaaS-Report.html) — the same report as HTML

The Practical Work 5 design brief is [PW5-design-brief.md](PW5-design-brief.md). It is unchanged. What changed while building the service is in [CHANGES.md](CHANGES.md).

A minimal multi-tenant appointment-booking service. Two customer organisations share one running application. Each one can use only its own bookings. Tenant A is on the Free plan (3 bookings per UTC day). Tenant B is on the Pro plan (10 bookings per UTC day). Bookings are stored in a SQLite file on a Docker volume so they can be backed up and restored (Practical Works 7–8).

## Test tenants

| Tenant | Token | Plan | Daily booking limit |
|---|---|---|---|
| Tenant A — Glow Hair Studio | `tok_A_f7e2c1` | Free | 3 / UTC day |
| Tenant B — FixIt Repair Shop | `tok_B_9d4b83` | Pro | 10 / UTC day |

The server derives the tenant only from the bearer token. A client cannot send its own tenant id. The tokens and plan limits are in `src/data.js`. The check is `identifyTenant` in `src/server.js`.

## Build and run

From the repository root, on a machine with Docker.

### Docker Compose

```bash
docker compose build
docker compose up -d
```

`docker compose build` builds the image from this source (`booking-saas:pw78`). The service listens on http://localhost:3000 and stores `bookings.db` on the named volume `booking-data`.

Open http://localhost:3000 . The page shows Tenant A and Tenant B side by side. Each panel sends its own token. The bottom panel tries Tenant A's token against a booking id that belongs to Tenant B.

```bash
docker compose ps
docker compose logs -f booking
docker compose stop
```

`docker compose stop` keeps the volume, so bookings are still there on the next `docker compose up -d`.

### docker build and docker run

```bash
docker build -t booking-saas:pw78 .
docker volume create booking-data
docker rm -f booking-saas >/dev/null 2>&1 || true
docker run -d --name booking-saas -p 3000:3000 \
  -e DATA_PATH=/data/bookings.db \
  -v booking-data:/data \
  booking-saas:pw78
```

`./scripts/start.sh [volume-name]` does the same run (and builds the image first if it is missing).

To stop the container started this way: `docker stop booking-saas`.

The shell scripts use Bash. The assignment runs on a Linux VM or a local Docker host. On Windows, use WSL or Git Bash for `./scripts/*.sh`. `docker build`, `docker compose`, and `curl` are the same commands in PowerShell.

## Test data

No separate seed command. Both tenants, their tokens, and their plans are created in code when the process starts. A new volume has an empty `bookings` table.

Data is persistent. Restarting the container does **not** clear bookings, and it does **not** reset the daily allowance. To start again from zero bookings:

```bash
docker compose down -v
docker compose up -d
```

If you used `./scripts/start.sh` instead of Compose, remove that volume and start again:

```bash
docker rm -f booking-saas
docker volume rm booking-data
./scripts/start.sh booking-data
```

## Requests as each tenant

Every route except `/api/health` and `/api/status-flow` needs `Authorization: Bearer <token>`.

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | liveness, storage file, current booking count |
| GET | `/api/status-flow` | ordered lifecycle statuses |
| GET | `/api/me` | caller's tenant, plan, daily limit, bookings used today |
| GET | `/api/bookings` | list the caller's own bookings |
| POST | `/api/bookings` | create a booking (enforces the daily plan limit) |
| GET | `/api/bookings/:id` | one booking, only if it belongs to the caller |
| POST | `/api/bookings/:id/advance` | next stage, until `ready_for_pickup` |
| POST | `/api/bookings/:id/review` | customer rating and comment, only at `ready_for_pickup` |

```bash
# Tenant A (Free)
curl -s http://localhost:3000/api/me -H "Authorization: Bearer tok_A_f7e2c1"
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Authorization: Bearer tok_A_f7e2c1" -H "Content-Type: application/json" \
  -d '{"service":"Haircut","customer":"Jane Doe","slot":"2026-12-04T10:00"}'

# Tenant B (Pro)
curl -s http://localhost:3000/api/me -H "Authorization: Bearer tok_B_9d4b83"
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Authorization: Bearer tok_B_9d4b83" -H "Content-Type: application/json" \
  -d '{"service":"Phone screen repair","customer":"John Smith","slot":"2026-12-04T14:00"}'

# Tenant A requesting the id that Tenant B just received -> HTTP 404
# Replace 2 with the id from Tenant B's create response.
curl -s -i http://localhost:3000/api/bookings/2 -H "Authorization: Bearer tok_A_f7e2c1"
```

Status order for a booking: `checked` → `working_on_it` → `completed` → `finished` → `ready_for_pickup` → `confirmed_by_customer`. The last step is only `POST /api/bookings/:id/review` with a numeric `rating` and a `comment`.

## Practical Work 6 acceptance checks

Run these against a **fresh volume** (zero bookings today). The script creates the bookings itself.

```bash
docker compose down -v
docker compose up -d --build
# wait until this prints {"ok":true,...}
curl -s http://localhost:3000/api/health
node acceptance-local.cjs
```

`acceptance-local.cjs` exits 0 only if all three checks pass. It writes every request and response to `acceptance-local-results.json`.

| Check | Expected |
|---|---|
| Normal use | A and B each create a booking, read it, advance four stages, and submit a review. Both reach `confirmed_by_customer`. Each list contains only that tenant's rows. |
| Tenant isolation | A `GET`, `advance`, and `review` of B's booking return 404. B then reads the same booking and the body is unchanged. |
| Plan limit | A's 4th booking of the day returns 429 and `usedToday` stays 3. B's 4th booking returns 201 and `usedToday` is 4. |

Saved results and screenshots from the submitted run: [evidence/test-results.md](evidence/test-results.md).

## Practical Works 7–8 backup and recovery

The working store is the SQLite file `/data/bookings.db` on the container's volume. `./scripts/backup.sh` copies a consistent snapshot to `./backups/` on the host. That directory is not the volume. Deleting the volume does not delete `./backups/`.

The submitted run is `./scripts/reproduce-pw78.sh`. It:

1. Builds the image from source and starts on a new volume `booking-pw78`.
2. Creates **5** Tenant B bookings (Pro plan, so the daily limit of 10 is not in the way). The names are in `scripts/pw78-records.json`.
3. Runs `./scripts/backup.sh` and records `SNAPSHOT_TIMESTAMP`.
4. Creates **2** more bookings and shows **7**.
5. Records `FAILURE_START`, stops the app, and starts it on a **new empty volume**.
6. Shows that the API lists are empty, then deletes the old working volume.
7. Runs `./scripts/restore.sh` with the host backup and a new volume.
8. Checks that the **5** snapshot rows match field for field, and that the **2** later rows are absent.
9. Creates **Watch battery / Chris Nguyen** and reads that booking back.
10. Writes timings to `evidence/pw78/experiment.json`.

Run it yourself:

```bash
./scripts/reproduce-pw78.sh
```

To do the same steps by hand:

```bash
docker build -t booking-saas:pw78 .
docker rm -f booking-saas >/dev/null 2>&1 || true
docker volume rm booking-pw78 >/dev/null 2>&1 || true
./scripts/start.sh booking-pw78

node scripts/pw78-create.js before /tmp/pw78-before.json
node scripts/show-bookings.js

./scripts/backup.sh
# Read SNAPSHOT_TIMESTAMP and BACKUP_FILE from the output.

node scripts/pw78-create.js after /tmp/pw78-after.json
node scripts/show-bookings.js          # 7 bookings

./scripts/simulate-failure.sh booking-pw78-empty
node scripts/show-bookings.js          # 0 bookings
docker volume rm booking-pw78

./scripts/restore.sh backups/bookings-<timestamp>.db booking-pw78-restored
node scripts/show-bookings.js          # the original 5
node scripts/api-snapshot.js /tmp/live.json
node scripts/pw78-compare.js backups/bookings-<timestamp>.db.meta.json /tmp/live.json /tmp/pw78-after.json

node scripts/pw78-create.js recovered /tmp/pw78-new.json
node scripts/pw78-readback.js /tmp/pw78-new.json /tmp/pw78-read.json
```

`./scripts/backup.sh` prints `BACKUP_FILE=...`. Pass that path to `./scripts/restore.sh`. The compare script checks the restored Tenant B rows against the `.meta.json` written next to the backup.

Recovery time in the submitted run is the time from `FAILURE_START` (printed by `simulate-failure.sh` before the container is removed) until the new booking has been created and read back. The data-loss window is from the snapshot timestamp until `FAILURE_START`. The two bookings created after the snapshot are the lost records.
