// Write a JSON snapshot of /api/health and both tenants' bookings.
const fs = require('fs');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const outPath = process.argv[2];

async function get(path, token) {
  const res = await fetch(base + path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const body = await res.json();
  return { status: res.status, body };
}

async function main() {
  const out = { at: new Date().toISOString() };
  out.health = await get('/api/health');
  out.A = {
    me: await get('/api/me', 'tok_A_f7e2c1'),
    bookings: await get('/api/bookings', 'tok_A_f7e2c1'),
  };
  out.B = {
    me: await get('/api/me', 'tok_B_9d4b83'),
    bookings: await get('/api/bookings', 'tok_B_9d4b83'),
  };
  const json = JSON.stringify(out, null, 2);
  if (outPath) fs.writeFileSync(outPath, json);
  else process.stdout.write(json + '\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
