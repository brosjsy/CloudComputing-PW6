// Consistent SQLite snapshot of the booking database.
// Usage inside the container:
//   node scripts/sqlite-snapshot.js /tmp/bookings-snapshot.db /tmp/bookings-snapshot.meta.json
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const dest = process.argv[2];
const metaPath = process.argv[3];
if (!dest || !metaPath) {
  console.error('Usage: node scripts/sqlite-snapshot.js <dest.db> <dest.meta.json>');
  process.exit(1);
}
if (!/^[/A-Za-z0-9._-]+$/.test(dest) || !/^[/A-Za-z0-9._-]+$/.test(metaPath)) {
  console.error('Refusing snapshot path with unexpected characters');
  process.exit(1);
}

const source = process.env.DATA_PATH || '/data/bookings.db';
fs.rmSync(dest, { force: true });

const live = new DatabaseSync(source);
try {
  live.exec('PRAGMA wal_checkpoint(FULL)');
} catch (_) {
  // Checkpoint is best-effort. VACUUM INTO still reads a consistent snapshot.
}

let copied = false;
let lastError = null;
for (let attempt = 1; attempt <= 10; attempt += 1) {
  try {
    live.exec(`VACUUM INTO '${dest}'`);
    copied = true;
    break;
  } catch (err) {
    lastError = err;
    const message = String(err && err.message);
    if (!/busy|locked/i.test(message)) throw err;
    const until = Date.now() + 200;
    while (Date.now() < until) { /* wait for the writer */ }
  }
}
if (!copied) {
  console.error(lastError);
  process.exit(1);
}
const snapshotTimestamp = new Date().toISOString();
live.close();

const snap = new DatabaseSync(dest, { readOnly: true });
const rows = snap.prepare('SELECT * FROM bookings ORDER BY id').all();
snap.close();

function record(row) {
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

const meta = {
  snapshotTimestamp,
  source,
  recordCount: rows.length,
  records: rows.map(record),
};
fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
console.log(`SNAPSHOT_TIMESTAMP=${snapshotTimestamp}`);
console.log(`RECORD_COUNT=${rows.length}`);
