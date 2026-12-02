const express = require('express');
const path = require('path');
const {
  TENANTS,
  PLAN_LIMITS,
  STATUS_FLOW,
  STATUS_LABELS,
  DATA_PATH,
  countBookingsToday,
  countAllBookings,
  tryCreateBooking,
  listBookings,
  findBookingById,
  advanceBooking,
  submitReview,
} = require('./data');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// --- Tenant identification middleware ---
// Every data-touching request must carry a bearer token. The token maps to
// exactly one tenant; the server never trusts a tenant id supplied by the
// client itself.
function identifyTenant(req, res, next) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer (.+)$/);
  const token = match ? match[1] : null;
  const tenant = token ? TENANTS[token] : null;

  if (!tenant) {
    return res.status(401).json({ error: 'missing or invalid token' });
  }
  req.tenant = tenant;
  next();
}

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    storage: 'sqlite',
    persistent: true,
    dataFile: DATA_PATH,
    bookings: countAllBookings(),
  });
});

app.get('/api/status-flow', (req, res) => {
  res.json({ flow: STATUS_FLOW, labels: STATUS_LABELS });
});

app.get('/api/me', identifyTenant, (req, res) => {
  const plan = PLAN_LIMITS[req.tenant.plan];
  res.json({
    tenantId: req.tenant.tenantId,
    name: req.tenant.name,
    plan: req.tenant.plan,
    dailyBookingLimit: plan.dailyBookingLimit,
    usedToday: countBookingsToday(req.tenant.tenantId),
  });
});

// List bookings belonging ONLY to the caller's tenant.
app.get('/api/bookings', identifyTenant, (req, res) => {
  res.json(listBookings(req.tenant.tenantId));
});

// Create a booking for the caller's tenant, enforcing the plan's daily limit.
app.post('/api/bookings', identifyTenant, (req, res) => {
  const { service, customer, slot } = req.body || {};
  if (!service || !customer || !slot) {
    return res.status(400).json({ error: 'service, customer and slot are required' });
  }

  const plan = PLAN_LIMITS[req.tenant.plan];
  const result = tryCreateBooking(req.tenant.tenantId, plan.dailyBookingLimit, {
    service,
    customer,
    slot,
  });

  if (result.error === 'limit') {
    return res.status(429).json({
      error: 'daily booking limit reached for your plan',
      plan: req.tenant.plan,
      dailyBookingLimit: plan.dailyBookingLimit,
      usedToday: result.usedToday,
    });
  }

  res.status(201).json(result.record);
});

// Fetch a single booking by id, scoped to the caller's tenant.
// A tenant requesting another tenant's booking id gets a 404 — the record
// is never disclosed, and nothing about tenant B's data is exposed or changed.
app.get('/api/bookings/:id', identifyTenant, (req, res) => {
  const id = Number(req.params.id);
  const record = findBookingById(id);

  if (!record || record.tenantId !== req.tenant.tenantId) {
    return res.status(404).json({ error: 'booking not found' });
  }
  res.json(record);
});

// Business-side: move a booking to the next lifecycle step
// (checked -> working_on_it -> completed -> finished -> ready_for_pickup).
app.post('/api/bookings/:id/advance', identifyTenant, (req, res) => {
  const id = Number(req.params.id);
  const { note } = req.body || {};
  const result = advanceBooking(id, req.tenant.tenantId, note);

  if (result.error === 'not_found') {
    return res.status(404).json({ error: 'booking not found' });
  }
  if (result.error === 'no_further_auto_step') {
    return res.status(409).json({ error: 'booking already at ready_for_pickup; awaiting customer review' });
  }
  res.json(result.record);
});

// Customer-side: confirm the work is totally solved, with a star rating and
// a review comment. Only valid once the booking is ready_for_pickup.
app.post('/api/bookings/:id/review', identifyTenant, (req, res) => {
  const id = Number(req.params.id);
  const { rating, comment } = req.body || {};

  if (!comment || typeof rating !== 'number') {
    return res.status(400).json({ error: 'rating (number) and comment (string) are required' });
  }

  const result = submitReview(id, req.tenant.tenantId, { rating, comment });

  if (result.error === 'not_found') {
    return res.status(404).json({ error: 'booking not found' });
  }
  if (result.error === 'not_ready_for_review') {
    return res.status(409).json({ error: 'booking is not ready_for_pickup yet' });
  }
  res.json(result.record);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Booking SaaS listening on port ${PORT}`);
  console.log(`SQLite data file: ${DATA_PATH} (${countAllBookings()} bookings)`);
});
