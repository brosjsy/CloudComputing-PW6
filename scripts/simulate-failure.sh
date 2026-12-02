#!/usr/bin/env bash
# Stop the application and start it on a new, empty Docker volume.
# The previous volume is not mounted, so its records are unavailable.
# Usage: ./scripts/simulate-failure.sh [empty-volume-name]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONTAINER="${CONTAINER_NAME:-booking-saas}"
IMAGE="${IMAGE_NAME:-booking-saas:pw78}"
VOLUME="${1:-booking-data-empty-$(date -u +%Y%m%dT%H%M%SZ)}"

FAILURE_START="$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
echo "FAILURE_START=${FAILURE_START}"
echo "EMPTY_VOLUME=${VOLUME}"

docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker volume create "$VOLUME" >/dev/null
docker run -d --name "$CONTAINER" \
  -p 3000:3000 \
  -e DATA_PATH=/data/bookings.db \
  -e NODE_OPTIONS=--disable-warning=ExperimentalWarning \
  -v "${VOLUME}:/data" \
  "$IMAGE" >/dev/null

"$ROOT/scripts/wait-healthy.sh"
echo "FAILURE_READY=$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)"
echo "The running container is mounted on ${VOLUME}, which started empty."
