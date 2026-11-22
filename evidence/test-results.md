# PW6 Test Results — Acceptance Checks

Run against the **containerized** app (`docker build -t booking-saas-pw6 .` /
`docker run --rm -p 3000:3000 --name booking-saas-pw6 booking-saas-pw6`),
accessed at `http://localhost:3000`. Full raw request/response log:
[`requests.log`](requests.log). Screenshots: [`screenshots/`](screenshots).

## Check 1 — Normal use

**Starting conditions:** fresh container, both tenants at 0 bookings today.

**Action:** Tenant A (token `tok_A_f7e2c1`) creates a booking. Tenant B
(token `tok_B_9d4b83`) creates a booking.

**Expected result:** both succeed (201 Created) and each tenant's booking
list shows only its own record.

**Actual result:** ✅ PASS
- Tenant A → `201 Created`, booking `#1` (`Haircut, Jane Doe`), appears in A's own list.
- Tenant B → `201 Created`, booking `#2` (`Phone screen repair, John Smith`), appears in B's own list.
- Each tenant's `GET /api/bookings` returned only its own single record.

Screenshot: [`screenshots/01-tenant-a-at-limit.jpg`](screenshots/01-tenant-a-at-limit.jpg) /
[`screenshots/02-tenant-b-pro-usage.jpg`](screenshots/02-tenant-b-pro-usage.jpg) show
each tenant's own booking list (later in the run, after further checks below).

## Check 2 — Tenant isolation

**Starting conditions:** Tenant B owns booking `#2`.

**Action:** Tenant A, authenticated with **its own token**, requests
`GET /api/bookings/2` (Tenant B's booking).

**Expected result:** rejected, Tenant B's record is not exposed and remains
unchanged.

**Actual result:** ✅ PASS
- `GET /api/bookings/2` with Tenant A's token → `404 Not Found`,
  `{"error":"booking not found"}` (no data about B's booking disclosed).
- `GET /api/bookings/2` with Tenant B's own token → `200 OK`, same record
  as originally created, unchanged.

Screenshot (via UI's built-in cross-tenant check panel, same result through
the API): [`screenshots/03-cross-tenant-rejected.jpg`](screenshots/03-cross-tenant-rejected.jpg) —
shows "Correctly rejected (HTTP 404): {"error":"booking not found"}".

## Check 3 — Plan limit

**Starting conditions:** Tenant A (Free plan, daily limit 3) has 1 booking
today. Tenant B (Pro plan, daily limit 10) has 1 booking today.

**Action:** Tenant A creates 2 more bookings (reaching 3/3), then attempts a
4th. Tenant B creates 5 more bookings (reaching 6, past A's limit of 3).

**Expected result:** Tenant A's 4th attempt fails with the count unchanged
at 3; Tenant B succeeds past 3 since its limit is higher.

**Actual result:** ✅ PASS
- Tenant A booking #2 of the day → `201 Created`.
- Tenant A booking #3 of the day → `201 Created` (now at limit, 3/3).
- Tenant A booking #4 of the day → `429 Too Many Requests`,
  `{"error":"daily booking limit reached for your plan","plan":"free","dailyBookingLimit":3,"usedToday":3}`.
- `GET /api/me` for Tenant A afterward confirms `usedToday: 3` (unchanged
  by the rejected attempt).
- Tenant B created 5 further bookings (bookings #5–#9, i.e. its 2nd through
  6th of the day) — all `201 Created`.
- `GET /api/me` for Tenant B afterward confirms `usedToday: 6`, `plan: pro`,
  `dailyBookingLimit: 10` — exceeding Tenant A's limit of 3 as expected.

Screenshot: [`screenshots/01-tenant-a-at-limit.jpg`](screenshots/01-tenant-a-at-limit.jpg)
shows Tenant A's panel at "Used today: 3" with the 4th attempt blocked;
[`screenshots/02-tenant-b-pro-usage.jpg`](screenshots/02-tenant-b-pro-usage.jpg)
shows Tenant B's panel at "Used today: 6" with 6 bookings listed.

## Summary

| Check | Result |
|---|---|
| Normal use | PASS |
| Tenant isolation | PASS |
| Plan limit | PASS |

## Follow-up: job-tracking log & review workflow

Exercised the full booking lifecycle end-to-end against the same
containerized app (Tenant A, booking #1, "Haircut" for Sasha Lee):

1. Created → status `checked`.
2. `POST /api/bookings/1/advance` ×4 → `working_on_it` → `completed` →
   `finished` → `ready_for_pickup`, each appended to `history` with a note.
3. A 5th `advance` call correctly returned `409 Conflict`
   (`"booking already at ready_for_pickup; awaiting customer review"`) —
   confirms the customer step can't be skipped or auto-advanced past.
4. `POST /api/bookings/1/review` with `{"rating":5,"comment":"Totally
   solved, looks great!"}` → status became `confirmed_by_customer`, and the
   review was stored and appended to history.

Screenshots: [`screenshots/04-redesigned-header-tenant-a.jpg`](screenshots/04-redesigned-header-tenant-a.jpg),
[`screenshots/05-status-badges-list.jpg`](screenshots/05-status-badges-list.jpg) (colour-coded
status badges in the list), [`screenshots/06-job-log-timeline.jpg`](screenshots/06-job-log-timeline.jpg)
(expanded timeline with per-stage timestamps and notes), and
[`screenshots/07-review-confirmed-solved.jpg`](screenshots/07-review-confirmed-solved.jpg)
(customer's 5-star review comment rendered on the confirmed booking).
