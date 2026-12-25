#!/bin/bash
# Backup script for FleetCore PostgreSQL database and /app/uploads volume
# Usage: ./scripts/backup.sh
# Optional encryption: set BACKUP_ENCRYPTION_KEY to encrypt archives with AES-256-CBC.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [ -f "$PROJECT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$PROJECT_DIR/.env"
  set +a
fi

BACKUP_DIR="${BACKUP_DIR:-$PROJECT_DIR/backups}"
TIMESTAMP="$(date +"%Y%m%d_%H%M%S")"
SQL_FILENAME="fleetcore_backup_${TIMESTAMP}.sql.gz"
UPLOADS_FILENAME="fleetcore_uploads_${TIMESTAMP}.tar.gz"
CONTAINER_NAME="${DB_CONTAINER_NAME:-fleetcore_db}"
APP_CONTAINER_NAME="${APP_CONTAINER_NAME:-fleetcore_app}"

mkdir -p "$BACKUP_DIR"
STAGING_DIR="$(mktemp -d "${BACKUP_DIR}/.staging.XXXXXX")"
cleanup() {
  rm -rf "$STAGING_DIR"
}
trap cleanup EXIT

echo "Checking database container ($CONTAINER_NAME)..."
DB_USER_IN_CONTAINER="$(docker exec "$CONTAINER_NAME" sh -c 'printf %s "${POSTGRES_USER:-}"')"
DB_NAME_IN_CONTAINER="$(docker exec "$CONTAINER_NAME" sh -c 'printf %s "${POSTGRES_DB:-}"')"
DB_USER_EFFECTIVE="${DB_USER_IN_CONTAINER:-${POSTGRES_USER:-}}"
DB_NAME_EFFECTIVE="${DB_NAME_IN_CONTAINER:-${POSTGRES_DB:-}}"

if [ -z "$DB_USER_EFFECTIVE" ] || [ -z "$DB_NAME_EFFECTIVE" ]; then
  echo "Error: cannot resolve POSTGRES_USER or POSTGRES_DB from container or .env." >&2
  exit 1
fi

echo "Dumping PostgreSQL database '$DB_NAME_EFFECTIVE'..."
docker exec "$CONTAINER_NAME" sh -e -c "pg_dump -U \"$DB_USER_EFFECTIVE\" -d \"$DB_NAME_EFFECTIVE\" -c" \
  | gzip -c > "$STAGING_DIR/$SQL_FILENAME"

echo "Verifying database archive integrity..."
gzip -t "$STAGING_DIR/$SQL_FILENAME"
UNCOMPRESSED_BYTES="$(gzip -dc "$STAGING_DIR/$SQL_FILENAME" | wc -c | tr -d ' ')"
if [ "${UNCOMPRESSED_BYTES:-0}" -le 0 ]; then
  echo "Error: decompressed SQL backup is empty (0 bytes)." >&2
  exit 1
fi

echo "Archiving uploaded files from $APP_CONTAINER_NAME:/app/uploads..."
docker exec "$APP_CONTAINER_NAME" sh -e -c 'mkdir -p /app/uploads && tar czf - -C /app/uploads .' \
  > "$STAGING_DIR/$UPLOADS_FILENAME"

echo "Verifying uploads archive integrity..."
gzip -t "$STAGING_DIR/$UPLOADS_FILENAME"
tar -tzf "$STAGING_DIR/$UPLOADS_FILENAME" >/dev/null

publish_file() {
  local source_file="$1"
  local base_name
  base_name="$(basename "$source_file")"

  if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    local enc_staging="${source_file}.enc"
    openssl enc -aes-256-cbc -pbkdf2 -salt \
      -in "$source_file" \
      -out "$enc_staging" \
      -pass env:BACKUP_ENCRYPTION_KEY
    openssl enc -d -aes-256-cbc -pbkdf2 \
      -in "$enc_staging" \
      -pass env:BACKUP_ENCRYPTION_KEY \
      | gzip -t
    mv -f "$enc_staging" "$BACKUP_DIR/${base_name}.enc"
    echo "Encrypted backup published to: $BACKUP_DIR/${base_name}.enc"
  else
    mv -f "$source_file" "$BACKUP_DIR/$base_name"
    echo "Backup published to: $BACKUP_DIR/$base_name"
  fi
}

publish_file "$STAGING_DIR/$SQL_FILENAME"
publish_file "$STAGING_DIR/$UPLOADS_FILENAME"

echo "Backup completed successfully!"
if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  echo "Tip: set BACKUP_ENCRYPTION_KEY to encrypt backup archives."
fi
