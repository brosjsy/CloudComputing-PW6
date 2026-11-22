// Preconfigured tenants and in-memory data store.
// Two test tenants, two plans, synthetic data only.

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

// bookings[tenantId] = array of booking records
const bookings = {
  'tenant-a': [],
  'tenant-b': [],
};

let nextId = 1;

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function countBookingsToday(tenantId) {
  const key = todayKey();
  return bookings[tenantId].filter((b) => b.createdOn === key).length;
}

function createBooking(tenantId, { service, customer, slot }) {
  const now = new Date().toISOString();
  const record = {
    id: nextId++,
    tenantId,
    service,
    customer,
    slot,
    createdOn: todayKey(),
    createdAt: now,
    status: 'checked',
    history: [{ status: 'checked', at: now, note: 'Booking received and checked.' }],
    review: null,
  };
  bookings[tenantId].push(record);
  return record;
}

function listBookings(tenantId) {
  return bookings[tenantId];
}

function findBookingById(id) {
  for (const tenantId of Object.keys(bookings)) {
    const found = bookings[tenantId].find((b) => b.id === id);
    if (found) return found;
  }
  return null;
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
  return { record };
}

module.exports = {
  TENANTS,
  PLAN_LIMITS,
  STATUS_FLOW,
  STATUS_LABELS,
  countBookingsToday,
  createBooking,
  listBookings,
  findBookingById,
  advanceBooking,
  submitReview,
};
