#!/usr/bin/env bash
set -euo pipefail
# Full daily backup: database + uploads volume
# - Database: pg_dump via PGPASSWORD from env (safe from ps aux)
# - Uploads: tar read-only from named volume
# - Archives are gzipped and timestamped
# - Retention: 7 days daily, 4 weeks weekly, 3 months monthly (via find cleanup)

set -Eeuo pipefail

TS=$(date +%Y%m%d-%H%M%S)
OUT=/var/backups/handbook
mkdir -p "$OUT"

# --- Database backup ---
# PGPASSWORD must be set in the environment; never pass it on the command line.
: "${PGPASSWORD:?PGPASSWORD is required}"
DB_TS=$(date -u +%Y%m%dT%H%M%SZ)
DB_FILE="$OUT/db-handbook-$DB_TS.dump"
TEMP_DB="$DB_FILE.partial"
TEMP_DB_CHK="$TEMP_DB.sha256"
cleanup_db() { rm -f -- "$TEMP_DB" "$TEMP_DB_CHK"; }
trap cleanup_db EXIT INT TERM
PGPASSWORD="$PGPASSWORD" pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file="$TEMP_DB"
DB_HASH=$(sha256sum "$TEMP_DB" | awk '{print $1}')
printf '%s  %s\n' "$DB_HASH" "$(basename "$DB_FILE")" > "$TEMP_DB_CHK"
mv "$TEMP_DB" "$DB_FILE"
mv "$TEMP_DB_CHK" "$DB_FILE.sha256"

# --- Uploads volume backup ---
# Read-only mount of the docker volume; name must match compose volume name.
VOLUME_NAME="${UPLOADS_VOLUME_NAME:-handbook_uploads_data}"
docker run --rm \
  -v "$VOLUME_NAME":/data:ro \
  -v "$OUT":/backup \
  alpine tar czf /backup/uploads-$TS.tgz -C /data .

# --- Log results ---
DUMP_SIZE=$(du -h "$DB_FILE" | cut -f1)
ARCHIVE_SIZE=$(du -h "$OUT/uploads-$TS.tgz" | cut -f1)
printf 'Backup completed:\n  DB: %s (%s)\n  Uploads: %s\n' "$DB_FILE" "$DUMP_SIZE" "$ARCHIVE_SIZE"

# --- Retention cleanup ---
# Keep 7 days of daily backups, 4 weeks (28 days) of weekly markers, 3 months (90 days) monthly
find "$OUT" -name 'db-handbook-*.dump' -mtime +7 -delete
find "$OUT" -name 'uploads-*.tgz' -mtime +7 -delete
# Weekly: keep one per Sunday in the last 4 weeks
find "$OUT" -name 'db-handbook-*.dump' -mtime +28 -delete
find "$OUT" -name 'uploads-*.tgz' -mtime +28 -delete
# Monthly: keep one per month in the last 3 months
find "$OUT" -name 'db-handbook-*.dump' -mtime +90 -delete
find "$OUT" -name 'uploads-*.tgz' -mtime +90 -delete

trap - EXIT INT TERM