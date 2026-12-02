#!/usr/bin/env bash
# Build the image if it is missing, and run it with a Docker named volume.
# Usage: ./scripts/start.sh [volume-name]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VOLUME="${1:-booking-data}"
IMAGE="${IMAGE_NAME:-booking-saas:pw78}"
CONTAINER="${CONTAINER_NAME:-booking-saas}"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  docker build -t "$IMAGE" "$ROOT"
fi

docker volume create "$VOLUME" >/dev/null
docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" \
  -p 3000:3000 \
  -e DATA_PATH=/data/bookings.db \
  -e NODE_OPTIONS=--disable-warning=ExperimentalWarning \
  -v "${VOLUME}:/data" \
  "$IMAGE" >/dev/null
"$ROOT/scripts/wait-healthy.sh"
echo "STARTED volume=${VOLUME} image=${IMAGE} url=http://127.0.0.1:3000"
