# Host-side backups

`scripts/backup.sh` writes SQLite snapshots here. This directory is on the host. It is not the Docker volume mounted at `/data` in the container, so these files are still here after that volume is deleted.

Each run adds:

- `bookings-<UTC timestamp>.db` — the snapshot file
- `bookings-<UTC timestamp>.db.meta.json` — the snapshot timestamp and the rows it contains

Restore one of them with:

```bash
./scripts/restore.sh backups/bookings-<UTC timestamp>.db
```
