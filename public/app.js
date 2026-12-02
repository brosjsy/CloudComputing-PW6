const TENANTS = [
  { key: 'a', label: 'Glow Hair Studio', sub: 'Tenant A', avatar: '💇', token: 'tok_A_f7e2c1', cls: 'tenant-a', service: 'Haircut', customer: 'Jane Doe', slot: '2026-12-04T10:00' },
  { key: 'b', label: 'FixIt Repair Shop', sub: 'Tenant B', avatar: '🔧', token: 'tok_B_9d4b83', cls: 'tenant-b', service: 'Phone screen repair', customer: 'John Smith', slot: '2026-12-04T14:00' },
];

const STATUS_BADGE_LABEL = {
  checked: '🔍 Checked',
  working_on_it: '🔧 Working On It',
  completed: '✅ Completed',
  finished: '🏁 Finished',
  ready_for_pickup: '📦 Ready To Pick Up',
  confirmed_by_customer: '⭐ Confirmed — Solved',
};

let expanded = {}; // { a: bookingId|null, b: bookingId|null }

function tenantByKey(key) {
  return TENANTS.find((t) => t.key === key);
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function renderPanel(t) {
  const el = document.getElementById(`panel-${t.key}`);
  el.innerHTML = `
    <div class="tenant-head">
      <div class="avatar">${t.avatar}</div>
      <div>
        <h2>${t.label} <span id="plan-pill-${t.key}" class="plan-pill"></span></h2>
        <div style="font-size:0.8rem;color:var(--muted)">${t.sub}</div>
      </div>
    </div>
    <div id="me-${t.key}" class="me-line"></div>
    <label>Service<input id="service-${t.key}" value="${esc(t.service)}" /></label>
    <label>Customer<input id="customer-${t.key}" value="${esc(t.customer)}" /></label>
    <label>Slot<input id="slot-${t.key}" value="${esc(t.slot)}" /></label>
    <button onclick="createBooking('${t.key}')">+ Create booking</button>
    <button class="secondary" onclick="refresh('${t.key}')">Refresh list</button>
    <div id="status-${t.key}" class="status"></div>
    <table>
      <thead><tr><th>ID</th><th>Service</th><th>Customer</th><th>Slot</th><th>Status</th></tr></thead>
      <tbody id="rows-${t.key}"></tbody>
    </table>
    <div id="detail-${t.key}"></div>
  `;
}

async function loadMe(key, storedCount) {
  const t = tenantByKey(key);
  const res = await fetch('/api/me', { headers: { Authorization: `Bearer ${t.token}` } });
  const data = await res.json();
  const stored = storedCount === undefined ? '' : ` · Bookings stored: ${storedCount}`;
  document.getElementById(`me-${key}`).textContent =
    `Daily limit: ${data.dailyBookingLimit} · Used today: ${data.usedToday}${stored}`;
  document.getElementById(`plan-pill-${key}`).textContent = data.plan.toUpperCase();
}

async function refresh(key) {
  const t = tenantByKey(key);
  const res = await fetch('/api/bookings', { headers: { Authorization: `Bearer ${t.token}` } });
  const rows = await res.json();
  document.getElementById(`rows-${key}`).innerHTML = rows
    .map(
      (b) => `<tr class="booking-row" onclick="toggleDetail('${key}', ${b.id})">
        <td>#${b.id}</td><td>${esc(b.service)}</td><td>${esc(b.customer)}</td><td>${esc(b.slot)}</td>
        <td><span class="badge badge-${b.status}">${STATUS_BADGE_LABEL[b.status]}</span></td>
      </tr>`
    )
    .join('');
  await loadMe(key, rows.length);
  if (expanded[key]) await renderDetail(key, expanded[key]);
}

async function createBooking(key) {
  const t = tenantByKey(key);
  const body = {
    service: document.getElementById(`service-${key}`).value,
    customer: document.getElementById(`customer-${key}`).value,
    slot: document.getElementById(`slot-${key}`).value,
  };
  const res = await fetch('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  const statusEl = document.getElementById(`status-${key}`);
  if (res.ok) {
    statusEl.className = 'status ok';
    statusEl.textContent = `Created booking #${data.id} (HTTP ${res.status})`;
  } else {
    statusEl.className = 'status err';
    statusEl.textContent = `Rejected: ${data.error} (HTTP ${res.status})`;
  }
  await refresh(key);
}

async function fetchBooking(key, id) {
  const t = tenantByKey(key);
  const res = await fetch(`/api/bookings/${id}`, { headers: { Authorization: `Bearer ${t.token}` } });
  return res.ok ? res.json() : null;
}

async function toggleDetail(key, id) {
  if (expanded[key] === id) {
    expanded[key] = null;
    document.getElementById(`detail-${key}`).innerHTML = '';
    return;
  }
  expanded[key] = id;
  await renderDetail(key, id);
}

function fmtTime(iso) {
  return new Date(iso).toLocaleString();
}

async function renderDetail(key, id) {
  const el = document.getElementById(`detail-${key}`);
  const b = await fetchBooking(key, id);
  if (!b) { el.innerHTML = ''; return; }

  const timeline = b.history
    .map((h) => `<li><div><b>${STATUS_BADGE_LABEL[h.status]}</b></div>
      <div class="ts">${fmtTime(h.at)}</div>
      ${h.note ? `<div>${esc(h.note)}</div>` : ''}</li>`)
    .join('');

  const canAdvance = b.status !== 'ready_for_pickup' && b.status !== 'confirmed_by_customer';
  const canReview = b.status === 'ready_for_pickup';

  el.innerHTML = `
    <div class="detail">
      <h3>📋 Job log — booking #${b.id}</h3>
      <ul class="timeline">${timeline}</ul>
      ${canAdvance ? `<button onclick="advanceBooking('${key}', ${b.id})">Advance to next stage →</button>` : ''}
      ${canReview ? `
        <div style="margin-top:0.8rem;border-top:1px solid var(--border);padding-top:0.8rem;">
          <b>Customer: confirm totally solved</b>
          <label>Rating
            <select id="rating-${key}-${b.id}">
              <option value="5">★★★★★ (5)</option>
              <option value="4">★★★★☆ (4)</option>
              <option value="3">★★★☆☆ (3)</option>
              <option value="2">★★☆☆☆ (2)</option>
              <option value="1">★☆☆☆☆ (1)</option>
            </select>
          </label>
          <label>Review comment
            <textarea id="comment-${key}-${b.id}" rows="2">Great job, totally solved my issue!</textarea>
          </label>
          <button onclick="submitReview('${key}', ${b.id})">✅ Confirm solved & submit review</button>
        </div>` : ''}
      ${b.review ? `
        <div class="review-box">
          <div class="stars">${'★'.repeat(b.review.rating)}${'☆'.repeat(5 - b.review.rating)}</div>
          <div>"${esc(b.review.comment)}"</div>
          <div class="ts">${fmtTime(b.review.at)}</div>
        </div>` : ''}
    </div>
  `;
}

async function advanceBooking(key, id) {
  const t = tenantByKey(key);
  await fetch(`/api/bookings/${id}/advance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
    body: JSON.stringify({}),
  });
  await refresh(key);
}

async function submitReview(key, id) {
  const t = tenantByKey(key);
  const rating = Number(document.getElementById(`rating-${key}-${id}`).value);
  const comment = document.getElementById(`comment-${key}-${id}`).value;
  await fetch(`/api/bookings/${id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t.token}` },
    body: JSON.stringify({ rating, comment }),
  });
  await refresh(key);
}

async function crossCheck(action) {
  const id = document.getElementById('cross-id').value;
  const tokenA = tenantByKey('a').token;
  const headers = { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' };
  let res;
  if (action === 'advance') {
    res = await fetch(`/api/bookings/${id}/advance`, {
      method: 'POST', headers, body: JSON.stringify({ note: 'unauthorized' }),
    });
  } else if (action === 'review') {
    res = await fetch(`/api/bookings/${id}/review`, {
      method: 'POST', headers, body: JSON.stringify({ rating: 5, comment: 'unauthorized' }),
    });
  } else {
    res = await fetch(`/api/bookings/${id}`, { headers: { Authorization: `Bearer ${tokenA}` } });
  }
  const data = await res.json();
  const el = document.getElementById('cross-status');
  const verb = action === 'advance' ? 'advance' : action === 'review' ? 'review' : 'read';
  if (res.ok) {
    el.className = 'status err';
    el.textContent = `UNEXPECTED: Tenant A could ${verb} booking #${id}: ${JSON.stringify(data)}`;
  } else {
    el.className = 'status ok';
    el.textContent = `Correctly rejected ${verb} (HTTP ${res.status}): ${JSON.stringify(data)}`;
  }
}

async function loadStorage() {
  const res = await fetch('/api/health');
  const data = await res.json();
  const el = document.getElementById('storage-line');
  if (!el) return;
  el.textContent = `Storage: SQLite file ${data.dataFile} · persistent across restarts · bookings in the file right now: ${data.bookings}`;
}

TENANTS.forEach(renderPanel);
TENANTS.forEach((t) => refresh(t.key));
loadStorage();
