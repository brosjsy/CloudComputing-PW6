# PW6 acceptance results

Container run: 2 December 2026. The image `booking-saas:pw78` was built from this source with Docker Compose, started on a new empty volume, and checked with `node acceptance-local.cjs` against http://127.0.0.1:3000. Exit code: 0.

The full request and response log is [acceptance-results.json](pw6/acceptance-results.json) (same bytes as [acceptance-local-results.json](../acceptance-local-results.json) at the repository root).

| Check | Expected | Actual |
| --- | --- | --- |
| Normal use from an empty store | Both tenants create, read, advance four stages, and review their own booking | PASS. Both reached `confirmed_by_customer`. |
| Tenant isolation | A cannot read or change B's booking. B's record stays intact | PASS. Read, advance, and review returned 404. B's following read returned 200 and matched the record from before those calls. |
| Plan limit | A's fourth booking of the day is rejected and the count stays 3. B's fourth succeeds | PASS. A received 429 with `usedToday` 3. B received 201 and `usedToday` was 4. |
| List isolation | Each list contains only that tenant's rows | PASS. |

Screenshots of this container, taken in Chromium and in a terminal against the same running service:

### Build from source
![Docker Compose build of the image](pw6/terminal-build.jpg)

### Acceptance script
![Acceptance script passed](pw6/terminal-acceptance.jpg)

### Normal use
![Tenant A workflow and review](pw6/05-tenant-a-confirmed-timeline.jpg)

![Customer review on Tenant A's booking](pw6/06-tenant-a-review.jpg)

### Plan limit
![Tenant A blocked at 3 bookings](pw6/07-tenant-a-plan-limit.jpg)

![Tenant B has 4 bookings under the Pro allowance](pw6/04-tenant-b-list.jpg)

![Tenant B can still create a booking](pw6/12-tenant-b-create-succeeds.jpg)

The scripted check stopped when B's fourth booking succeeded (`usedToday` 4). The last screenshot is an extra create from the web form on that same container, after the script had finished, showing the Pro plan is not blocked at 3.

### Tenant isolation
![Fetch of B's booking with A's token is rejected](pw6/08-cross-tenant-fetch-rejected.jpg)

![Advance of B's booking with A's token is rejected](pw6/09-cross-tenant-advance-rejected.jpg)

![Review of B's booking with A's token is rejected](pw6/10-cross-tenant-review-rejected.jpg)

![Tenant B's booking is still confirmed](pw6/11-tenant-b-record-intact.jpg)

![curl: 429, 404, and B's record still confirmed](pw6/terminal-limit-isolation.jpg)

### Persistence across a restart
![Bookings remain after docker restart](pw6/terminal-restart-persists.jpg)

To reproduce, remove the volume, start the container, and run the script:

```bash
docker compose down -v
docker compose up -d --build
node acceptance-local.cjs
```

The script refuses to run unless both tenants have zero bookings today.
