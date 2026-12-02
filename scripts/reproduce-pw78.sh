#!/usr/bin/env bash
# Practical Works 7–8: create 5 bookings, back them up, add 2 more, lose the
# working volume, restore the snapshot, and write one new booking.
# Optional: set PW_HOOK to a command that receives a stage name
# (after-five, after-seven, after-failure, after-five-restored, after-new-record).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
EVIDENCE="${PW_EVIDENCE:-$ROOT/evidence/pw78}"
mkdir -p "$EVIDENCE"
RUN_ID="$(date -u +%Y%m%dT%H%M%SZ)"
VOLUME="${PW_VOLUME:-booking-pw78}"
EMPTY_VOLUME="${PW_EMPTY_VOLUME:-booking-pw78-empty-${RUN_ID}}"
RESTORED_VOLUME="${PW_RESTORED_VOLUME:-booking-pw78-restored-${RUN_ID}}"

hook() {
  if [[ -n "${PW_HOOK:-}" ]]; then
    "$PW_HOOK" "$1"
  fi
}

echo "== Build image from source =="
docker build -t booking-saas:pw78 "$ROOT"

echo "== Start on a fresh volume ${VOLUME} =="
docker rm -f booking-saas >/dev/null 2>&1 || true
docker volume rm "$VOLUME" >/dev/null 2>&1 || true
"$ROOT/scripts/start.sh" "$VOLUME"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/show-bookings.js"

echo "== Create 5 records through the API (Tenant B) =="
node --disable-warning=ExperimentalWarning "$ROOT/scripts/pw78-create.js" before "$EVIDENCE/created-before.json"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/show-bookings.js" | tee "$EVIDENCE/list-after-5.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/api-snapshot.js" "$EVIDENCE/api-after-5.json"
hook after-five

echo "== Back up the working database to ./backups =="
backup_out="$("$ROOT/scripts/backup.sh")"
printf '%s\n' "$backup_out" | tee "$EVIDENCE/backup-output.txt"
BACKUP_FILE="$(printf '%s\n' "$backup_out" | sed -n 's/^BACKUP_FILE=//p' | head -1)"
cp "${BACKUP_FILE}.meta.json" "$EVIDENCE/snapshot.meta.json"
echo "Snapshot file kept outside the volume: ${BACKUP_FILE}"

echo "== Create 2 records after the snapshot =="
node --disable-warning=ExperimentalWarning "$ROOT/scripts/pw78-create.js" after "$EVIDENCE/created-after.json"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/show-bookings.js" | tee "$EVIDENCE/list-after-7.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/api-snapshot.js" "$EVIDENCE/api-after-7.json"
hook after-seven

echo "== Simulate loss of the working store =="
fail_out="$("$ROOT/scripts/simulate-failure.sh" "$EMPTY_VOLUME")"
printf '%s\n' "$fail_out" | tee "$EVIDENCE/failure-output.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/show-bookings.js" | tee "$EVIDENCE/list-after-failure.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/api-snapshot.js" "$EVIDENCE/api-after-failure.json"
hook after-failure
EMPTY_JSON="$EVIDENCE/api-after-failure.json" node --disable-warning=ExperimentalWarning -e '
const fs = require("fs");
const live = JSON.parse(fs.readFileSync(process.env.EMPTY_JSON, "utf8"));
const count = live.A.bookings.body.length + live.B.bookings.body.length;
if (count !== 0) {
  console.error("Expected the new volume to have zero bookings, found " + count);
  process.exit(1);
}
console.log("EMPTY_OK bookings=0");
'

echo "== Discard the detached working volume ${VOLUME} =="
docker volume rm "$VOLUME"
OLD_VOLUME_REMOVED="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
echo "OLD_VOLUME_REMOVED=${OLD_VOLUME_REMOVED}" | tee "$EVIDENCE/volume-removed.txt"
docker volume ls | tee "$EVIDENCE/volumes-after-discard.txt"

echo "== Restore the host backup onto a new volume =="
restore_out="$("$ROOT/scripts/restore.sh" "$BACKUP_FILE" "$RESTORED_VOLUME")"
printf '%s\n' "$restore_out" | tee "$EVIDENCE/restore-output.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/show-bookings.js" | tee "$EVIDENCE/list-after-restore.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/api-snapshot.js" "$EVIDENCE/api-after-restore.json"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/pw78-compare.js" \
  "$EVIDENCE/snapshot.meta.json" \
  "$EVIDENCE/api-after-restore.json" \
  "$EVIDENCE/created-after.json" \
  | tee "$EVIDENCE/compare.txt"
hook after-five-restored

echo "== Create one new record and read it back =="
node --disable-warning=ExperimentalWarning "$ROOT/scripts/pw78-create.js" recovered "$EVIDENCE/created-recovered.json"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/pw78-readback.js" \
  "$EVIDENCE/created-recovered.json" \
  "$EVIDENCE/readback.json"
RECOVERY_VERIFIED="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
echo "RECOVERY_VERIFIED=${RECOVERY_VERIFIED}"
export RECOVERY_VERIFIED OLD_VOLUME_REMOVED
node --disable-warning=ExperimentalWarning "$ROOT/scripts/show-bookings.js" | tee "$EVIDENCE/list-after-new.txt"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/api-snapshot.js" "$EVIDENCE/api-after-new.json"
node --disable-warning=ExperimentalWarning "$ROOT/scripts/pw78-timings.js" "$EVIDENCE"
hook after-new-record

echo "== PW7–8 experiment finished =="
echo "Evidence: ${EVIDENCE}/experiment.json"
