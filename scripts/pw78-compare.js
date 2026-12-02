// Compare the restored Tenant B list with the backup sidecar.
const fs = require('fs');

function shape(record) {
  return {
    id: record.id,
    tenantId: record.tenantId,
    service: record.service,
    customer: record.customer,
    slot: record.slot,
    createdOn: record.createdOn,
    createdAt: record.createdAt,
    status: record.status,
    history: record.history,
    review: record.review,
  };
}

const meta = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const live = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const restored = live.B.bookings.body.map(shape);
const snapshot = meta.records.map(shape);
const lost = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));

if (live.A.bookings.body.length !== 0) {
  console.error('Tenant A should still have no bookings');
  process.exit(1);
}
if (JSON.stringify(snapshot) !== JSON.stringify(restored)) {
  console.error('RESTORED RECORDS DO NOT MATCH THE SNAPSHOT');
  console.error(JSON.stringify({ snapshot, restored }, null, 2));
  process.exit(1);
}
for (const entry of lost) {
  const name = entry.request.service;
  if (restored.some((record) => record.service === name)) {
    console.error(`Post-backup record is still present: ${name}`);
    process.exit(1);
  }
}
console.log(`MATCH_OK restored=${restored.length} post_backup_absent=${lost.length}`);
for (const record of restored) {
  console.log(`  kept #${record.id} ${record.service} / ${record.customer}`);
}
for (const entry of lost) {
  console.log(`  absent #${entry.response.id} ${entry.request.service} / ${entry.request.customer}`);
}
