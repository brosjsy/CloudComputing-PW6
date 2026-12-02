// Create the PW7–8 synthetic bookings for one phase: before, after, or recovered.
const fs = require('fs');
const path = require('path');
const phase = process.argv[2];
const outPath = process.argv[3];
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const catalog = require('./pw78-records.json');

function bodiesFor(name) {
  if (name === 'before') return catalog.before;
  if (name === 'after') return catalog.after;
  if (name === 'recovered') return [catalog.recoveredNew];
  throw new Error('phase must be before, after, or recovered');
}

async function main() {
  const saved = [];
  for (const body of bodiesFor(phase)) {
    const res = await fetch(`${base}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok_B_9d4b83',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    const entry = { phase, status: res.status, request: body, response: data };
    saved.push(entry);
    if (res.status !== 201) {
      console.error(`CREATE FAILED HTTP ${res.status} ${JSON.stringify(data)}`);
      process.exitCode = 1;
      break;
    }
    console.log(`Created #${data.id} ${data.service} / ${data.customer} slot=${data.slot} -> HTTP ${res.status}`);
  }
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(saved, null, 2));
  }
  if (process.exitCode) process.exit(process.exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
