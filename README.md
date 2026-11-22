# Booking SaaS — Practical Work 6

A minimal multi-tenant appointment-booking service. Two independent customer
organisations ("tenants") use one shared running application and shared
storage, each restricted to its own data. Built for Cloud Computing PW5/PW6.

See [`PW5-design-brief.md`](PW5-design-brief.md) for the design (idea,
workflow, tenant diagram, plans/limits, acceptance checks) and
[`CHANGES.md`](CHANGES.md) for what changed during implementation.

## Idea recap

Small service businesses (hair studios, repair shops, tutors) lose bookings
to double-booked slots and manual phone/WhatsApp scheduling. This app lets
each business (tenant) publish services and take bookings through one shared
app, with a paid "Pro" plan allowing more bookings per day than the Free
plan.

## Tech stack

- Node.js 20 + Express
- In-memory per-tenant data store (synthetic data only, resets on restart —
  no payment integration, per PW6 scope)
- Plain HTML/JS front end for demoing both tenants side by side
- Dockerized

## Test tenants (preconfigured tokens)

| Tenant | Token | Plan | Daily booking limit |
|---|---|---|---|
| Tenant A — Glow Hair Studio | `tok_A_f7e2c1` | Free | 3 / day |
| Tenant B — FixIt Repair Shop | `tok_B_9d4b83` | Pro | 10 / day |

The server derives the tenant **only** from this bearer token — a client can
never pick its own tenant id. See `src/data.js` (`TENANTS`, `PLAN_LIMITS`)
and `src/server.js` (`identifyTenant` middleware).

## Build and run (Docker)

```powershell
docker build -t booking-saas-pw6 .
docker run --rm -p 3000:3000 --name booking-saas-pw6 booking-saas-pw6
```

Open http://localhost:3000 — the page shows both tenants' panels side by
side, each using its own token, plus a cross-tenant access check panel.

To stop: `docker stop booking-saas-pw6`

## Job-tracking log (per booking)

Every booking carries a status and a timestamped history log, shown in the
UI as a timeline when you click a booking row:

`checked` → `working_on_it` → `completed` → `finished` → `ready_for_pickup`
→ `confirmed_by_customer` (the last step requires a star rating + review
comment from the customer, and can only be reached once the booking is
`ready_for_pickup`).

## API

All endpoints except `/api/health` and `/api/status-flow` require
`Authorization: Bearer <token>`.

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | liveness check |
| GET | `/api/status-flow` | the ordered list of lifecycle statuses and their labels |
| GET | `/api/me` | caller's tenant, plan, daily limit, bookings used today |
| GET | `/api/bookings` | list the caller's own bookings |
| POST | `/api/bookings` | create a booking for the caller's tenant (enforces daily plan limit) |
| GET | `/api/bookings/:id` | fetch one booking, with full status history, **only if it belongs to the caller's tenant** |
| POST | `/api/bookings/:id/advance` | move the booking to the next stage (business side); 409 once at `ready_for_pickup` |
| POST | `/api/bookings/:id/review` | customer confirms totally solved with `{ rating, comment }`; only valid at `ready_for_pickup` |

### Requests as each tenant (curl)

```bash
# As Tenant A (Free plan)
curl -s http://localhost:3000/api/me -H "Authorization: Bearer tok_A_f7e2c1"
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Authorization: Bearer tok_A_f7e2c1" -H "Content-Type: application/json" \
  -d '{"service":"Haircut","customer":"Jane Doe","slot":"2026-11-23T10:00"}'

# As Tenant B (Pro plan)
curl -s http://localhost:3000/api/me -H "Authorization: Bearer tok_B_9d4b83"
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Authorization: Bearer tok_B_9d4b83" -H "Content-Type: application/json" \
  -d '{"service":"Phone screen repair","customer":"John Smith","slot":"2026-11-23T14:00"}'

# Tenant A trying to read a booking that belongs to Tenant B -> rejected
curl -s -i http://localhost:3000/api/bookings/1 -H "Authorization: Bearer tok_A_f7e2c1"
```

## Test data initialisation

No separate seeding step is needed — the two tenants and their plans are
preconfigured in `src/data.js` at startup. Each tenant starts with zero
bookings; bookings accumulate in memory for the life of the container.

## Acceptance checks

See [`evidence/test-results.md`](evidence/test-results.md) for the full
request/response evidence and screenshots for:

1. **Normal use** — A and B each complete the booking workflow on their own data.
2. **Tenant isolation** — B creates a booking; A's credentials requesting that booking are rejected; B's booking stays intact.
3. **Plan limit** — A (Free, limit 3) is blocked on its 4th booking of the day with the count unchanged; B (Pro, limit 10) succeeds well past 3.
