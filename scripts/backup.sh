#!/usr/bin/env bash
# Take a consistent SQLite snapshot and store it on the host, outside the
# Docker volume that holds the working database.
# Usage: ./scripts/backup.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONTAINER="${CONTAINER_NAME:-booking-saas}"
BACKUP_DIR="${ROOT}/backups"
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BASENAME="bookings-${STAMP}.db"
HOST_DB="${BACKUP_DIR}/${BASENAME}"
HOST_META="${HOST_DB}.meta.json"

docker exec "$CONTAINER" \
  node /app/scripts/sqlite-snapshot.js /tmp/bookings-snapshot.db /tmp/bookings-snapshot.meta.json \
  | tee /tmp/booking-snapshot-stdout.txt

docker cp "$CONTAINER":/tmp/bookings-snapshot.db "$HOST_DB"
docker cp "$CONTAINER":/tmp/bookings-snapshot.meta.json "$HOST_META"

# Record the host path in the sidecar. The timestamp stays the one written
# when VACUUM INTO finished inside the container.
HOST_META="$HOST_META" HOST_DB="$HOST_DB" node --disable-warning=ExperimentalWarning -e '
const fs = require("fs");
const meta = JSON.parse(fs.readFileSync(process.env.HOST_META, "utf8"));
meta.backupFile = process.env.HOST_DB;
meta.storedSeparatelyFrom = "docker volume mounted at /data";
fs.writeFileSync(process.env.HOST_META, JSON.stringify(meta, null, 2));
'

echo "BACKUP_FILE=${HOST_DB}"
