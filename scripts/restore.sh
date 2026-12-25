#!/bin/bash
# Restore script for FleetCore Database and optional uploads archive
# Usage: ./scripts/restore.sh [--yes] <path_to_sql_backup> [path_to_uploads_archive]
# Encrypted backups (*.enc) require BACKUP_ENCRYPTION_KEY.

set -euo pipefail

AUTO_CONFIRM=0
POSITIONAL=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    -y|--yes)
      AUTO_CONFIRM=1
      shift
      ;;
    *)
      POSITIONAL+=("$1")
      shift
      ;;
  esac
done

BACKUP_FILE="${POSITIONAL[0]:-}"
UPLOADS_FILE="${POSITIONAL[1]:-}"
CONTAINER_NAME="${DB_CONTAINER_NAME:-fleetcore_db}"
APP_CONTAINER_NAME="${APP_CONTAINER_NAME:-fleetcore_app}"

if [ -z "$BACKUP_FILE" ]; then
  echo "Error: No SQL backup file provided." >&2
  echo "Usage: ./scripts/restore.sh [--yes] <path_to_sql_backup> [path_to_uploads_archive]" >&2
  exit 1
fi

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Error: File $BACKUP_FILE does not exist." >&2
  exit 1
fi

if [ -n "$UPLOADS_FILE" ] && [ ! -f "$UPLOADS_FILE" ]; then
  echo "Error: Uploads archive $UPLOADS_FILE does not exist." >&2
  exit 1
fi

stream_archive() {
  local file_path="$1"
  if [[ "$file_path" == *.enc ]]; then
    if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
      echo "Error: BACKUP_ENCRYPTION_KEY is required to restore encrypted backups." >&2
      exit 1
    fi
    openssl enc -d -aes-256-cbc -pbkdf2 \
      -in "$file_path" \
      -pass env:BACKUP_ENCRYPTION_KEY \
      | gunzip -c
  else
    gunzip -c "$file_path"
  fi
}

echo "Verifying SQL backup integrity..."
if [ "$(stream_archive "$BACKUP_FILE" | wc -c | tr -d ' ')" -le 0 ]; then
  echo "Error: SQL backup archive is empty or corrupted." >&2
  exit 1
fi

if [ -n "$UPLOADS_FILE" ]; then
  echo "Verifying uploads archive integrity..."
  stream_archive "$UPLOADS_FILE" | tar -tf - >/dev/null
fi

if [ "$AUTO_CONFIRM" -ne 1 ]; then
  echo "WARNING: This will drop and overwrite the current database."
  read -p "Are you sure you want to proceed? (y/N) " -n 1 -r
  echo
  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "Restore cancelled."
    exit 1
  fi
fi

echo "Starting database restore..."
DB_USER_IN_CONTAINER="$(docker exec "$CONTAINER_NAME" sh -c 'printf %s "${POSTGRES_USER:-}"')"
DB_NAME_IN_CONTAINER="$(docker exec "$CONTAINER_NAME" sh -c 'printf %s "${POSTGRES_DB:-}"')"
if [ -z "$DB_USER_IN_CONTAINER" ] || [ -z "$DB_NAME_IN_CONTAINER" ]; then
  echo "Error: POSTGRES_USER / POSTGRES_DB not set in container $CONTAINER_NAME." >&2
  exit 1
fi

stream_archive "$BACKUP_FILE" \
  | docker exec -i "$CONTAINER_NAME" psql -v ON_ERROR_STOP=1 -U "$DB_USER_IN_CONTAINER" -d "$DB_NAME_IN_CONTAINER"

if [ -n "$UPLOADS_FILE" ]; then
  echo "Restoring uploads to $APP_CONTAINER_NAME:/app/uploads..."
  stream_archive "$UPLOADS_FILE" \
    | docker exec -i "$APP_CONTAINER_NAME" sh -e -c 'mkdir -p /app/uploads && tar xf - -C /app/uploads'
fi

echo "Restore completed successfully!"
