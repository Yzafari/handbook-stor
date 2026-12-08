#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Usage: CONFIRM_RESTORE=YES ./scripts/restore.sh
# - Restores database from the most recent .dump file
# - Restores uploads from the most recent .tgz archive

set -Eeuo pipefail

if [[ "${CONFIRM_RESTORE:-}" != "YES" ]]; then
  echo 'Refusing to restore without CONFIRM_RESTORE=YES. Restore to an isolated database first.' >&2
  exit 2
fi

BACKUP_DIR=/var/backups/handbook

# --- Restore database ---
LATEST_DB=$(ls -1t "$BACKUP_DIR"/db-handbook-*.dump 2>/dev/null | head -1)
if [[ -z "$LATEST_DB" ]]; then
  echo "No database dump found in $BACKUP_DIR" >&2
  exit 2
fi
[[ -f "$LATEST_DB.sha256" ]] || { echo 'Database checksum file not found.' >&2; exit 2; }
(cd "$(dirname "$LATEST_DB")" && sha256sum --check "$(basename "$LATEST_DB").sha256")
pg_restore --exit-on-error --clean --if-exists --single-transaction --jobs=4 --no-owner --no-acl --dbname="$DATABASE_URL" "$LATEST_DB"
echo "Database restored from: $LATEST_DB"

# --- Restore uploads ---
LATEST_UPLOADS=$(ls -1t "$BACKUP_DIR"/uploads-*.tgz 2>/dev/null | head -1)
if [[ -n "$LATEST_UPLOADS" ]]; then
  tar xzf "$LATEST_UPLOADS" -C /app/uploads
  echo "Uploads restored from: $LATEST_UPLOADS"
else
  echo 'No uploads archive found; skipping upload restore.'
fi