# PW6 acceptance results

Fresh run: 29 November 2026. Restarted booking-saas-pw6 through Docker Desktop, then ran `node acceptance-local.cjs` against http://127.0.0.1:3000. Exit code: 0.

Raw request and response evidence: [acceptance-local-results.json](../acceptance-local-results.json).

| Check | Expected | Actual |
| --- | --- | --- |
| Normal use from empty storage | Both tenants create, read, advance four stages and review their own booking | PASS: both reached confirmed_by_customer |
| Tenant isolation | A cannot read or change B booking; B record remains intact | PASS: read, advance and review returned 404; B read returned 200 and matched original record |
| Plan limit | A fourth booking rejected, count stays 3; B fourth succeeds | PASS: A 429 and count 3; B 201 and count 4 |
| List isolation | Each list contains only its tenant records | PASS |

Syntax checks passed for server.js, data.js and app.js.

To reproduce, restart the demo container to clear synthetic in-memory records, then run `node acceptance-local.cjs`. The test overwrites the JSON evidence and leaves synthetic bookings in the running app.

The existing Docker image was used. A fresh source build remains unverified because this command environment cannot access Docker's named pipe.

## Screenshots from the earlier demonstration

These existing screenshots document the earlier UI demonstration; the fresh 29 November run is recorded in the JSON evidence above.

### Free plan limit
![Tenant A at its Free plan limit](screenshots/01-tenant-a-at-limit.jpg)

### Pro plan allowance
![Tenant B using its higher Pro allowance](screenshots/02-tenant-b-pro-usage.jpg)

### Tenant isolation
![Cross-tenant request rejected](screenshots/03-cross-tenant-rejected.jpg)

### Booking history
![Timestamped job history](screenshots/06-job-log-timeline.jpg)

### Completed workflow
![Customer review and confirmed booking](screenshots/07-review-confirmed-solved.jpg)
