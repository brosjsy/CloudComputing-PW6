#!/usr/bin/env bash
# Exit 0 when the booking API answers /api/health.
set -euo pipefail
CONTAINER="${CONTAINER_NAME:-booking-saas}"
for _ in $(seq 1 60); do
  if curl -sf http://127.0.0.1:3000/api/health >/dev/null; then
    exit 0
  fi
  sleep 0.5
done
echo "booking-saas did not become healthy on http://127.0.0.1:3000/api/health" >&2
docker logs "$CONTAINER" >&2 || true
exit 1
