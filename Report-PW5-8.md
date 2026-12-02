# Booking SaaS — Practical Works 5, 6, 7 and 8

Joseph Olawoyin · ITMO Cloud Computing · 2 December 2026

This is the combined report for the booking service.

- GitHub markdown: [Report-PW5-8.md](Report-PW5-8.md)
- PDF: [Report-PW5-8.pdf](Report-PW5-8.pdf)
- HTML: [Booking-SaaS-Report.html](Booking-SaaS-Report.html)

The Practical Work 5 brief below is the file [PW5-design-brief.md](PW5-design-brief.md), copied unchanged. Implementation notes, including the later move from memory to SQLite, are in [CHANGES.md](CHANGES.md). How to build, run, and repeat the checks is in [README.md](README.md).

## Practical Work 5 — design brief

I wrote this brief before the service was built. It is included here in full and has not been edited for the later practical works.

# Practical Work 5 - Booking SaaS design brief

## Idea

Booking SaaS is a shared service for small organisations such as hair studios and repair shops. It gives each business its own booking list and a way to track work through completion. It replaces scattered paper or messaging records with a common workflow. A customer could pay for a Pro plan to create more bookings per day.

## Workflow and records

A business authenticates with its test bearer token, creates a booking with a service, customer and slot, and reads its own booking list. It can open a booking, advance it through the work stages, and record a customer rating and comment once the work is ready for pickup. The application stores the tenant ID, booking ID, service, customer, slot, creation date, status, timestamped history and review in memory. Data resets on restart; synthetic data is used throughout.

## Shared architecture and isolation

```mermaid
flowchart TD
    A["Tenant A: hair studio"] -->|"A token"| App["Shared booking application"]
    B["Tenant B: repair shop"] -->|"B token"| App
    App --> Store["Shared in-memory storage: records tagged by tenant"]
```

The server verifies each token against its configured test tokens and derives the tenant and plan from the match. It never accepts a client-selected tenant ID for authorization. Every booking is associated with its creating tenant; lists are scoped by that tenant, and reads, status changes and reviews check ownership. Requests for another tenant's booking return 404 without disclosing the record.

## Plans and allowance

| Plan | Customer | Booking creations per UTC day |
| --- | --- | ---: |
| Free | Tenant A | 3 |
| Pro | Tenant B | 10 |

Each successful booking creation consumes one allowance for the current UTC day, regardless of the appointment slot. Before creation, the server counts the tenant's bookings created that day. At the limit it returns HTTP 429 with the plan, limit and current usage, and does not add a booking. The allowance resets when the in-memory application restarts as well as at a new UTC day. Payment processing is outside this prototype.

## Acceptance checks

| Check | Starting conditions | Action | Expected result |
| --- | --- | --- | --- |
| Normal use | Fresh application, both tenants below quota | Each tenant creates, views and advances its own booking, then records a review when ready | Both workflows succeed and each list contains only that tenant's records. |
| Tenant isolation | B has created a booking | A requests and attempts to change B's booking; B reads it again | A receives 404, B can still read the unchanged booking. |
| Plan limit | Fresh application, A is Free and B is Pro | A creates three bookings and attempts a fourth; B creates four | A's fourth returns 429 and its count remains three; B's fourth succeeds. |

## Implementation changes

The implementation uses in-memory storage for a local demonstration and adds a status history and review step to the initial booking workflow. These features remain scoped to the authenticated tenant.

The diagram in the brief is repeated here as a picture so it is visible in the PDF as well as on GitHub.

![Both tenants, the shared application, and shared storage](evidence/pw5/architecture.png)

*The Practical Work 5 diagram: Tenant A and Tenant B reach one application with their own tokens. Records sit in one store and are tagged by tenant.*

The brief still says the prototype keeps data in memory and that a restart clears the allowance. That was the design I started from. Practical Works 7 and 8 needed a file that can be backed up, so the running service now uses SQLite. I did not change the brief to hide that. The change is described in CHANGES.md and in the Practical Work 7 section below.

## Practical Work 6 — build and demonstrate

### What is running

The service is a Node.js and Express application in one Docker image, `booking-saas:pw78`, built from the Dockerfile in this repository. The image is `node:22-alpine`. Bookings are rows in a SQLite file at `/data/bookings.db` on a named Docker volume. The web page is served by the same process.

Two test tenants are configured in code:

| Tenant | Token | Plan | Bookings per UTC day |
| --- | --- | --- | ---: |
| Glow Hair Studio (A) | `tok_A_f7e2c1` | Free | 3 |
| FixIt Repair Shop (B) | `tok_B_9d4b83` | Pro | 10 |

Every data request must send `Authorization: Bearer <token>`. The server looks the token up and ignores any tenant id the client might try to send. Lists are filtered by the tenant on the row. A read, advance, or review of another tenant's id returns HTTP 404 and does not change the row. The daily limit is checked in the same database transaction as the insert. A rejected create does not add a row.

The allowance is counted from the rows in the file. Restarting the container no longer resets it. A new volume, or a restored older snapshot, changes the count because the rows themselves changed.

### Build and the three checks

I built the image from source and started it with Docker Compose on a new volume. `GET /api/health` reported `storage: sqlite` and `bookings: 0`. I then ran `node acceptance-local.cjs`. It exited 0.

| Check | Expected | Actual |
| --- | --- | --- |
| Normal use | From an empty store, A and B each create a booking, read it, advance it four times, and submit a review. Each list contains only that tenant's rows. | Pass. Both bookings reached `confirmed_by_customer`. |
| Tenant isolation | A reads and tries to change B's booking. Those calls are rejected. B's booking is unchanged. | Pass. GET, advance, and review returned 404. The script then read B's booking and the body was equal to the body from before those calls. |
| Plan limit | A's fourth create of the day fails and the count stays 3. B's fourth create succeeds. | Pass. A received HTTP 429 with `usedToday: 3`. B's fourth create returned HTTP 201 and `usedToday` was 4. |

![The image builds from the Dockerfile](evidence/pw6/terminal-build.jpg)

*Docker Compose build of `booking-saas:pw78` from this source. The build finished and tagged the image.*

![The page is served by the container and names the SQLite file](evidence/pw6/02-header-storage.jpg)

*The web UI on the container. The header shows the SQLite path `/data/bookings.db` and the number of bookings in the file.*

![Both tenant panels after the acceptance script](evidence/pw6/01-both-tenants.jpg)

*Both panels after the scripted checks. Tenant A is at the Free limit. Tenant B is on Pro and has more than three bookings.*

### Normal use

Tenant A's first booking was created, moved through Checked, Working On It, Completed, Finished and Ready To Pick Up, and then confirmed with a rating and the comment "Synthetic test". Tenant B's first booking went through the same steps. The screenshots are from Chromium opened against the container.

![Tenant A's confirmed booking and job log](evidence/pw6/05-tenant-a-confirmed-timeline.jpg)

*Tenant A, booking 1, after the full workflow. The list contains only Tenant A's three bookings.*

![The saved customer review](evidence/pw6/06-tenant-a-review.jpg)

*The review stored on that booking: five stars and "Synthetic test".*

![The acceptance script's pass line](evidence/pw6/terminal-acceptance.jpg)

*`node acceptance-local.cjs` against the container. Exit code 0.*

### Plan limit

The script created three bookings for Tenant A. The fourth `POST /api/bookings` returned 429 and `usedToday` stayed 3. Tenant B's fourth create returned 201 and `usedToday` was 4. B's ids are 2, 5, 6 and 7 because A's bookings used the other ids. The check is the count, not the id.

![Tenant A is blocked and still has 3 bookings](evidence/pw6/07-tenant-a-plan-limit.jpg)

*The web form for Tenant A. Daily limit 3, used today 3, bookings stored 3. The next create is rejected with HTTP 429.*

![Tenant B's four bookings](evidence/pw6/04-tenant-b-list.jpg)

*Tenant B after the script: used today 4 of 10, four bookings stored. The fourth one succeeded.*

![curl shows 429 for A and usedToday 4 for B](evidence/pw6/terminal-limit-isolation.jpg)

*The same container, after the script. Another create for A is still HTTP 429 and `usedToday` is still 3. B's `/api/me` shows `usedToday` 4.*

After the script had finished I used the web form, still on this container, to create one more booking as Tenant B. That is not part of the 33 scripted requests. It shows the form itself accepts a booking for B once A is already blocked.

![Tenant B creates another booking from the form](evidence/pw6/12-tenant-b-create-succeeds.jpg)

*HTTP 201 for "Extra Pro booking". Used today becomes 5. The Free limit of 3 does not apply to B.*

### Tenant isolation

B's workflow booking is id 2. The script called GET, advance, and review on id 2 with A's token. All three returned 404 and the error `booking not found`. It then read id 2 with B's token. That body was the same as the read taken before the rejected calls.

![A cannot fetch booking 2](evidence/pw6/08-cross-tenant-fetch-rejected.jpg)

![A cannot advance booking 2](evidence/pw6/09-cross-tenant-advance-rejected.jpg)

![A cannot review booking 2](evidence/pw6/10-cross-tenant-review-rejected.jpg)

*Three calls with Tenant A's token against Tenant B's booking. Each is HTTP 404. The body is only `booking not found`.*

![Booking 2 is still confirmed for Tenant B](evidence/pw6/11-tenant-b-record-intact.jpg)

*Tenant B's booking 2 after those rejected calls. The status is still Confirmed — Solved, and the review is still "Synthetic test".*

The terminal screenshot above also shows B's read of booking 2: HTTP 200, status `confirmed_by_customer`, review "Synthetic test", and the history still running from `checked` through `confirmed_by_customer`.

### The requests

The script recorded 33 calls. This is every one of them. The bodies are in [acceptance-local-results.json](acceptance-local-results.json).

| # | Tenant | Method | Path | HTTP |
| ---: | --- | --- | --- | ---: |
| 1 | A | GET | `/me` | 200 |
| 2 | B | GET | `/me` | 200 |
| 3 | A | GET | `/bookings` | 200 |
| 4 | B | GET | `/bookings` | 200 |
| 5 | A | POST | `/bookings` | 201 |
| 6 | B | POST | `/bookings` | 201 |
| 7 | A | GET | `/bookings/1` | 200 |
| 8 | A | POST | `/bookings/1/advance` | 200 |
| 9 | A | POST | `/bookings/1/advance` | 200 |
| 10 | A | POST | `/bookings/1/advance` | 200 |
| 11 | A | POST | `/bookings/1/advance` | 200 |
| 12 | A | POST | `/bookings/1/review` | 200 |
| 13 | B | GET | `/bookings/2` | 200 |
| 14 | B | POST | `/bookings/2/advance` | 200 |
| 15 | B | POST | `/bookings/2/advance` | 200 |
| 16 | B | POST | `/bookings/2/advance` | 200 |
| 17 | B | POST | `/bookings/2/advance` | 200 |
| 18 | B | POST | `/bookings/2/review` | 200 |
| 19 | B | GET | `/bookings/2` | 200 |
| 20 | A | GET | `/bookings/2` | 404 |
| 21 | A | POST | `/bookings/2/advance` | 404 |
| 22 | A | POST | `/bookings/2/review` | 404 |
| 23 | B | GET | `/bookings/2` | 200 |
| 24 | A | POST | `/bookings` | 201 |
| 25 | A | POST | `/bookings` | 201 |
| 26 | A | POST | `/bookings` | 429 |
| 27 | A | GET | `/me` | 200 |
| 28 | B | POST | `/bookings` | 201 |
| 29 | B | POST | `/bookings` | 201 |
| 30 | B | POST | `/bookings` | 201 |
| 31 | B | GET | `/me` | 200 |
| 32 | A | GET | `/bookings` | 200 |
| 33 | B | GET | `/bookings` | 200 |

These are the responses that decide the limit and the isolation check.

### Tenant A, fourth create, HTTP 429

```json
{
  "method": "POST",
  "path": "/bookings",
  "tenant": "A",
  "body": {
    "service": "Synthetic service 4",
    "customer": "Test customer",
    "slot": "2026-12-10T10:00"
  },
  "status": 429,
  "response": {
    "error": "daily booking limit reached for your plan",
    "plan": "free",
    "dailyBookingLimit": 3,
    "usedToday": 3
  }
}
```

### Tenant A, read of booking 2, HTTP 404

```json
{
  "method": "GET",
  "path": "/bookings/2",
  "tenant": "A",
  "status": 404,
  "response": {
    "error": "booking not found"
  }
}
```

### Tenant A, advance of booking 2, HTTP 404

```json
{
  "method": "POST",
  "path": "/bookings/2/advance",
  "tenant": "A",
  "body": {
    "note": "unauthorized"
  },
  "status": 404,
  "response": {
    "error": "booking not found"
  }
}
```

### Tenant A, review of booking 2, HTTP 404

```json
{
  "method": "POST",
  "path": "/bookings/2/review",
  "tenant": "A",
  "body": {
    "rating": 5,
    "comment": "unauthorized"
  },
  "status": 404,
  "response": {
    "error": "booking not found"
  }
}
```

### Tenant A usage after the rejected create

```json
{
  "method": "GET",
  "path": "/me",
  "tenant": "A",
  "status": 200,
  "response": {
    "tenantId": "tenant-a",
    "name": "Glow Hair Studio (Tenant A)",
    "plan": "free",
    "dailyBookingLimit": 3,
    "usedToday": 3
  }
}
```

### Tenant B usage after the fourth successful create

```json
{
  "method": "GET",
  "path": "/me",
  "tenant": "B",
  "status": 200,
  "response": {
    "tenantId": "tenant-b",
    "name": "FixIt Repair Shop (Tenant B)",
    "plan": "pro",
    "dailyBookingLimit": 10,
    "usedToday": 4
  }
}
```

### Tenant B reads booking 2 after the rejected calls

```json
{
  "method": "GET",
  "path": "/bookings/2",
  "tenant": "B",
  "status": 200,
  "response": {
    "id": 2,
    "tenantId": "tenant-b",
    "status": "confirmed_by_customer",
    "review": {
      "rating": 5,
      "comment": "Synthetic test",
      "at": "2026-12-02T15:07:34.047Z"
    },
    "history": [
      "checked",
      "working_on_it",
      "completed",
      "finished",
      "ready_for_pickup",
      "confirmed_by_customer"
    ]
  }
}
```


### Restart does not wipe the file

I restarted the same container before the extra web-form booking. Health still reported 7 bookings (A's 3 plus B's 4), and the lists were the same. The volume was `booking-saas_booking-data`, mounted at `/data`.

![Restart keeps the SQLite file](evidence/pw6/terminal-restart-persists.jpg)

*Health before and after `docker restart booking-saas`. The booking count stays 7.*

## Practical Work 7 — backup

### Where the data is

The only user data is the SQLite database `/data/bookings.db` on the container's volume. There is no separate file store. The backup has to copy that database, and it has to copy it to somewhere that is not the volume.

`scripts/backup.sh` runs `scripts/sqlite-snapshot.js` inside the container. That script runs `VACUUM INTO`, which writes a consistent single-file copy, then the shell `docker cp`s the file to `./backups/` on the host. A `.meta.json` file next to it records the snapshot time and the rows in the file.

### The run

I ran `scripts/reproduce-pw78.sh` on 2 December 2026. It builds the image, starts a new volume `booking-pw78`, and creates five bookings as Tenant B (the Pro plan, so the daily limit of 10 is not in the way). The names are fixed in `scripts/pw78-records.json`.

| Id | Service | Customer | Slot |
| ---: | --- | --- | --- |
| 1 | Phone screen repair | John Smith | 2026-12-04T09:00 |
| 2 | Battery replacement | Maria Lopez | 2026-12-04T10:30 |
| 3 | Laptop keyboard | Alex Kim | 2026-12-04T12:00 |
| 4 | Charging port | Sam Patel | 2026-12-04T14:00 |
| 5 | Water damage diagnostic | Riley Chen | 2026-12-04T16:00 |

![Five bookings before the backup](evidence/pw78/after-five-tenant-b.jpg)

*Tenant B in the browser: used today 5, five bookings stored. Tenant A's panel on the same page was empty.*

![Tenant A does not see Tenant B's five bookings](evidence/pw78/after-five-tenant-a.jpg)

The backup command printed:

- `SNAPSHOT_TIMESTAMP=2026-12-02T15:09:05.153Z`
- `RECORD_COUNT=5`
- `BACKUP_FILE=/workspace/backups/bookings-20261202T150905Z.db`

That timestamp is when `VACUUM INTO` finished. The file is the snapshot. It is under `./backups/` on the host, not on the Docker volume.

After the snapshot I created two more bookings:

| Id | Service | Customer | Slot | Created at |
| ---: | --- | --- | --- | --- |
| 6 | Camera lens | Noah Brown | 2026-12-05T09:00 | 2026-12-02T15:09:05.250Z |
| 7 | Speaker repair | Emma Davis | 2026-12-05T11:00 | 2026-12-02T15:09:05.260Z |

The application then showed seven bookings.

![Seven bookings after the two extra creates](evidence/pw78/after-seven-tenant-b.jpg)

*Used today 7. Rows 6 and 7 are the ones that were not in the snapshot.*

![The terminal at seven bookings, including the snapshot timestamp](evidence/pw78/terminal-after-seven.jpg)

*The script's own output: five creates, the snapshot timestamp, then Camera lens and Speaker repair, then a list of seven.*

## Practical Work 8 — recover after a failure

### The failure

The script recorded the start time, stopped the container, and started it again on a new empty volume `booking-pw78-empty-20261202T150901Z`. It did not mount `booking-pw78`.

`FAILURE_START=2026-12-02T15:09:07.283Z`

Health reported `bookings: 0`. Both tenant lists were empty.

![Tenant B's list is empty on the new volume](evidence/pw78/after-failure-tenant-b.jpg)

*Used today 0, bookings stored 0. The seven rows are not available to the running service.*

![The failure timestamp and the empty lists](evidence/pw78/terminal-after-failure.jpg)

*The container is mounted on the empty volume. Both tenants have no bookings.*

After that check, the script deleted the old volume `booking-pw78` (`OLD_VOLUME_REMOVED=2026-12-02T15:09:09.978Z`). The only copy of the five rows left was `./backups/bookings-20261202T150905Z.db`.

### The restore

`scripts/restore.sh` copied that host file into a new volume, `booking-pw78-restored-20261202T150901Z`, deleted any `-wal` and `-shm` files so SQLite could not replay a different history, and started the container on that volume.

The API returned the five original rows. A field-by-field compare against the snapshot sidecar matched: same ids, services, customers, slots, creation times, status, history, and review. Camera lens and Speaker repair were absent. Tenant A was still empty.

![The five original bookings after restore](evidence/pw78/after-five-restored-tenant-b.jpg)

*The restored page. Five bookings, the same names and slots as before the backup. Camera lens and Speaker repair are not there.*

![The compare: five kept, two absent, then a new booking](evidence/pw78/terminal-after-new-record.jpg)

*The script prints `MATCH_OK restored=5 post_backup_absent=2`, names the two missing rows, creates Watch battery, reads it back with HTTP 200, and prints the timings.*

I then created one new booking and read it back:

| | |
| --- | --- |
| Create | HTTP 201 |
| Read back | HTTP 200, same service, customer, and slot |
| Id | 6 |
| Service | Watch battery |
| Customer | Chris Nguyen |
| Slot | 2026-12-05T15:00 |

![The restored service accepts Watch battery and shows it as booking 6](evidence/pw78/after-new-record-tenant-b-open.jpg)

*Six rows: the five from the snapshot, plus Watch battery. The job log is a new "Checked" entry at 15:09:13Z. It is not the lost Camera lens row.*

The new row received id 6 because the restored database's counter stopped at 5. The lost Camera lens row had also been id 6, but that row is not in the restored file. The new id 6 has a different service, customer, slot, and creation time (`2026-12-02T15:09:13.145Z` on the read-back). Speaker repair, which had been id 7, is gone and was not recreated.

### Timings

| Measurement | Value |
| --- | --- |
| Snapshot timestamp | 2026-12-02T15:09:05.153Z |
| Failure start | 2026-12-02T15:09:07.283Z |
| Read and write verified | 2026-12-02T15:09:13.145Z |
| Recovery time | **5.862 seconds** |
| Potential data-loss window | **2.13 seconds** |
| Records actually lost | **2** (Camera lens / Noah Brown, Speaker repair / Emma Davis) |

Recovery time is measured from `FAILURE_START`, which the script prints before it removes the container, until the new Watch battery booking has been created and the following GET has returned that same booking. Inside that interval the script also showed the empty lists, deleted the old volume, restored the snapshot, checked the five rows, and took the empty-state and restored-state screenshots.

The data-loss window is the snapshot timestamp subtracted from `FAILURE_START`. The two lost bookings were created about 100 milliseconds after the snapshot and about 2 seconds before the failure. They were committed on the working volume and were never in the backup file.

The numbers are stored in [evidence/pw78/experiment.json](evidence/pw78/experiment.json). The full script output is [evidence/pw78/run.log](evidence/pw78/run.log).

### Recovery time objective and recovery point objective

I set the objectives for this small single-container service as follows.

| Objective | Target | Measured | Met? |
| --- | --- | --- | --- |
| RTO, maximum time to restore service | 5 minutes | 5.862 seconds | Yes |
| RPO, maximum age of the restored data | 15 minutes | 2.13 seconds | Yes |

The RTO is the time I am willing to spend bringing the booking service back to a state where a tenant can read existing bookings and create a new one. Five minutes is enough for this prototype: stop the container, point it at a restored SQLite file, start it, and check a read and a write. The script did that in 5.862 seconds. Doing the same commands by hand and looking at the page would take longer than the script, and it would still fit in five minutes.

The RPO is the maximum period of bookings I am willing to lose, measured backward from the failure. Fifteen minutes means a backup has to exist that is no older than fifteen minutes. In this run the snapshot was 2.13 seconds old, so the target was met.

Meeting the RPO does not mean no rows were lost. It means the gap is inside the target. The two bookings created after the snapshot are the loss inside that gap. They are supposed to be missing, because they were never copied into `./backups/`.

### Why exactly five rows came back

The restored file is the snapshot taken when the database held exactly those five committed rows. `VACUUM INTO` copies the database as it is at that moment. It does not keep receiving later inserts. Camera lens and Speaker repair were inserted after that copy, on the working volume. The failure threw that volume away. Restore copies the snapshot onto a new volume and removes leftover WAL files, so the server opens the five-row file and has no way to replay the two later commits. A restore of a database file replaces the store. It does not merge it with writes that happened after the snapshot.

That is also why a sixth, new booking could be created afterwards. The recovered application is a normal writable database. The new row is proof that reads and writes both work. It is not one of the two lost rows.

### What backup frequency changes

The data-loss window is the time from the last successful snapshot to the failure. Every booking committed in that window is absent after a restore. In this run the window was only 2.13 seconds, and it already contained two bookings, because I created them immediately after the backup.

If I took a backup more often, that window would be shorter, and usually fewer bookings would fall inside it. A backup after every commit would make the window almost zero, at the cost of a copy on every create. If I took a backup only once a day, a failure just before the next backup could drop a whole day of bookings. The 15-minute RPO is a promise to run the backup at least that often. The script in this repository does not run on a timer. The objective is met only if someone, or a scheduler, runs `scripts/backup.sh` at least every 15 minutes.

## Files for the marker

| What | Where |
| --- | --- |
| Design brief, unchanged | `PW5-design-brief.md` |
| What changed in the build | `CHANGES.md` |
| How to run the checks and the experiment | `README.md` |
| PW6 requests and responses | `acceptance-local-results.json` |
| PW6 screenshots | `evidence/pw6/` |
| PW7–8 timings and API snapshots | `evidence/pw78/experiment.json` |
| PW7–8 screenshots and the script log | `evidence/pw78/` |
| The snapshot used for the restore | `backups/bookings-20261202T150905Z.db` |
