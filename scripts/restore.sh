#!/usr/bin/env bash
# Copy a host-side backup into a Docker volume and start the app on it.
# Usage: ./scripts/restore.sh <backup-file.db> [volume-name]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup-file.db> [volume-name]" >&2
  exit 1
fi
BACKUP="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
if [[ ! -f "$BACKUP" ]]; then
  echo "Backup not found: $1" >&2
  exit 1
fi
VOLUME="${2:-booking-data-restored}"
CONTAINER="${CONTAINER_NAME:-booking-saas}"
IMAGE="${IMAGE_NAME:-booking-saas:pw78}"
BASENAME="$(basename "$BACKUP")"

docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker volume create "$VOLUME" >/dev/null

# Replace whatever is in the volume with the snapshot file only.
# Drop WAL sidecars so SQLite cannot replay a different history over it.
docker run --rm \
  --entrypoint /bin/sh \
  -v "${VOLUME}:/data" \
  -v "$(dirname "$BACKUP"):/backup:ro" \
  "$IMAGE" \
  -c "rm -f /data/bookings.db /data/bookings.db-wal /data/bookings.db-shm && cp /backup/${BASENAME} /data/bookings.db && chmod 644 /data/bookings.db"

echo "RESTORE_COPIED=$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
echo "RESTORED_VOLUME=${VOLUME}"
echo "RESTORED_FROM=${BACKUP}"

docker run -d --name "$CONTAINER" \
  -p 3000:3000 \
  -e DATA_PATH=/data/bookings.db \
  -e NODE_OPTIONS=--disable-warning=ExperimentalWarning \
  -v "${VOLUME}:/data" \
  "$IMAGE" >/dev/null

"$ROOT/scripts/wait-healthy.sh"
echo "RESTORE_READY=$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
