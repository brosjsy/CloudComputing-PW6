// Print both tenants' plan usage and bookings. Reads the running API.
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const tenants = [
  ['A', 'tok_A_f7e2c1'],
  ['B', 'tok_B_9d4b83'],
];

async function main() {
  const healthRes = await fetch(`${base}/api/health`);
  const health = await healthRes.json();
  console.log(`health HTTP ${healthRes.status} storage=${health.storage} file=${health.dataFile} bookings=${health.bookings}`);
  for (const [name, token] of tenants) {
    const headers = { Authorization: `Bearer ${token}` };
    const meRes = await fetch(`${base}/api/me`, { headers });
    const me = await meRes.json();
    const listRes = await fetch(`${base}/api/bookings`, { headers });
    const list = await listRes.json();
    console.log(`Tenant ${name} (${me.tenantId}) plan=${me.plan} usedToday=${me.usedToday}/${me.dailyBookingLimit} stored=${list.length}`);
    if (!list.length) console.log('  (no bookings)');
    for (const booking of list) {
      console.log(`  #${booking.id}  ${booking.status.padEnd(24)} ${booking.service} — ${booking.customer} — ${booking.slot}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
