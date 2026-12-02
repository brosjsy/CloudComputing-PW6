// GET the booking created in a pw78-create.js output file and compare it.
const fs = require('fs');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const created = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const outPath = process.argv[3];
const item = created[created.length - 1];

async function main() {
  const id = item.response.id;
  const res = await fetch(`${base}/api/bookings/${id}`, {
    headers: { Authorization: 'Bearer tok_B_9d4b83' },
  });
  const data = await res.json();
  const out = { status: res.status, response: data };
  if (outPath) fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  if (res.status !== 200) {
    console.error(`READBACK HTTP ${res.status}`);
    process.exit(1);
  }
  if (data.service !== item.request.service || data.customer !== item.request.customer || data.slot !== item.request.slot) {
    console.error('READBACK MISMATCH');
    console.error(JSON.stringify({ expected: item.request, actual: data }, null, 2));
    process.exit(1);
  }
  console.log(`Read back #${data.id} ${data.service} / ${data.customer} slot=${data.slot} -> HTTP ${res.status} MATCH`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
