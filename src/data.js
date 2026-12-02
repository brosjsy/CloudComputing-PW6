// Tenants, plans, and the persistent booking store.
// Practical Work 6 identified the tenant from a bearer token and enforced
// plan limits. Practical Works 7–8 store those same records in SQLite so
// they survive a restart and can be backed up.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const TENANTS = {
  'tok_A_f7e2c1': {
    tenantId: 'tenant-a',
    name: 'Glow Hair Studio (Tenant A)',
    avatar: '💇',
    accent: '#4f46e5',
    plan: 'free',
  },
  'tok_B_9d4b83': {
    tenantId: 'tenant-b',
    name: 'FixIt Repair Shop (Tenant B)',
    avatar: '🔧',
    accent: '#059669',
    plan: 'pro',
  },
};

// Booking lifecycle. The last step ("confirmed_by_customer") can only be
// reached through the review endpoint, never through a plain advance, since
// it requires the customer's comment.
const STATUS_FLOW = [
  'checked',
  'working_on_it',
  'completed',
  'finished',
  'ready_for_pickup',
  'confirmed_by_customer',
];

const STATUS_LABELS = {
  checked: 'Checked',
  working_on_it: 'Working On It',
  completed: 'Completed',
  finished: 'Finished',
  ready_for_pickup: 'Ready To Pick Up',
  confirmed_by_customer: 'Confirmed — Solved',
};

function nextStatus(current) {
  const idx = STATUS_FLOW.indexOf(current);
  // Can't auto-advance onto the last ("confirmed_by_customer") step.
  if (idx === -1 || idx >= STATUS_FLOW.length - 2) return null;
  return STATUS_FLOW[idx + 1];
}

const PLAN_LIMITS = {
  free: { dailyBookingLimit: 3, label: 'Free' },
  pro: { dailyBookingLimit: 10, label: 'Pro' },
};

const DATA_PATH = process.env.DATA_PATH || path.join(__dirname, '..', 'data', 'bookings.db');
fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });

const db = new DatabaseSync(DATA_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA synchronous = FULL');
db.exec('PRAGMA busy_timeout = 5000');
db.exec(`
  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id TEXT NOT NULL,
    service TEXT NOT NULL,
    customer TEXT NOT NULL,
    slot TEXT NOT NULL,
    created_on TEXT NOT NULL,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL,
    history_json TEXT NOT NULL,
    review_json TEXT
  )
`);
db.exec('CREATE INDEX IF NOT EXISTS idx_bookings_tenant_created ON bookings (tenant_id, created_on)');

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function rowToRecord(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    tenantId: row.tenant_id,
    service: row.service,
    customer: row.customer,
    slot: row.slot,
    createdOn: row.created_on,
    createdAt: row.created_at,
    status: row.status,
    history: JSON.parse(row.history_json),
    review: row.review_json ? JSON.parse(row.review_json) : null,
  };
}

function countBookingsToday(tenantId) {
  const row = db.prepare(
    'SELECT COUNT(*) AS n FROM bookings WHERE tenant_id = ? AND created_on = ?'
  ).get(tenantId, todayKey());
  return Number(row.n);
}

function countAllBookings() {
  return Number(db.prepare('SELECT COUNT(*) AS n FROM bookings').get().n);
}

function insertBooking(tenantId, { service, customer, slot }) {
  const now = new Date().toISOString();
  const history = [{ status: 'checked', at: now, note: 'Booking received and checked.' }];
  const info = db.prepare(`
    INSERT INTO bookings (
      tenant_id, service, customer, slot, created_on, created_at, status, history_json, review_json
    ) VALUES (?, ?, ?, ?, ?, ?, 'checked', ?, NULL)
  `).run(tenantId, service, customer, slot, todayKey(), now, JSON.stringify(history));
  return findBookingById(Number(info.lastInsertRowid));
}

// Check the daily allowance and insert in one transaction so a rejected
// request cannot change the stored count.
function tryCreateBooking(tenantId, dailyBookingLimit, fields) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const usedToday = countBookingsToday(tenantId);
    if (usedToday >= dailyBookingLimit) {
      db.exec('ROLLBACK');
      return { error: 'limit', usedToday, dailyBookingLimit };
    }
    const record = insertBooking(tenantId, fields);
    db.exec('COMMIT');
    return { record };
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_) { /* already closed */ }
    throw err;
  }
}

function listBookings(tenantId) {
  return db.prepare(
    'SELECT * FROM bookings WHERE tenant_id = ? ORDER BY id'
  ).all(tenantId).map(rowToRecord);
}

function findBookingById(id) {
  return rowToRecord(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));
}

function saveMutable(record) {
  db.prepare(
    'UPDATE bookings SET status = ?, history_json = ?, review_json = ? WHERE id = ?'
  ).run(
    record.status,
    JSON.stringify(record.history),
    record.review ? JSON.stringify(record.review) : null,
    record.id
  );
}

// Advances a booking to the next lifecycle step (business-side action).
// Returns { error } if the booking isn't found, isn't owned by tenantId, or
// is already at the step before the customer-confirmed review step.
function advanceBooking(id, tenantId, note) {
  const record = findBookingById(id);
  if (!record || record.tenantId !== tenantId) return { error: 'not_found' };

  const next = nextStatus(record.status);
  if (!next) return { error: 'no_further_auto_step' };

  record.status = next;
  record.history.push({
    status: next,
    at: new Date().toISOString(),
    note: note || null,
  });
  saveMutable(record);
  return { record };
}

// Customer confirms the work is totally solved, with a rating + comment.
// Only allowed once the booking has reached "ready_for_pickup".
function submitReview(id, tenantId, { rating, comment }) {
  const record = findBookingById(id);
  if (!record || record.tenantId !== tenantId) return { error: 'not_found' };
  if (record.status !== 'ready_for_pickup') return { error: 'not_ready_for_review' };

  record.status = 'confirmed_by_customer';
  record.review = { rating, comment, at: new Date().toISOString() };
  record.history.push({
    status: 'confirmed_by_customer',
    at: record.review.at,
    note: comment,
  });
  saveMutable(record);
  return { record };
}

module.exports = {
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
};
