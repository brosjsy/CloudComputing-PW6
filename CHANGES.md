# Implementation Changes — PW5 → PW6

Brief description of implementation decisions made while turning the PW5
design into a running system.

- **Storage**: implemented as an in-memory per-tenant store (`src/data.js`)
  rather than a database. The task scope only requires synthetic data and
  no payment integration, so this keeps the container simple with no native
  build dependencies, while still demonstrating per-tenant data separation
  cleanly. Data resets when the container restarts — acceptable since it's
  simulated test data, not information needing to persist.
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
- **Deployment**: single-stage `node:20-alpine` Dockerfile; no multi-stage
  build or separate database container was needed given the in-memory
  storage choice.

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
