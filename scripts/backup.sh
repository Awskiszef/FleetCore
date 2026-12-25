#!/bin/bash
# Backup script for FleetCore Database and uploads
# Usage: ./backup.sh
# Optional encryption: set BACKUP_ENCRYPTION_KEY to encrypt archives with AES-256-CBC.

set -euo pipefail

BACKUP_DIR="$(pwd)/backups"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
SQL_FILENAME="fleetcore_backup_${TIMESTAMP}.sql.gz"
UPLOADS_FILENAME="fleetcore_uploads_${TIMESTAMP}.tar.gz"
CONTAINER_NAME="fleetcore_db"
APP_CONTAINER_NAME="fleetcore_app"

mkdir -p "$BACKUP_DIR"

echo "Starting backup of FleetCore database..."

docker exec "$CONTAINER_NAME" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c' \
  | gzip > "$BACKUP_DIR/$SQL_FILENAME"

if [ ! -s "$BACKUP_DIR/$SQL_FILENAME" ]; then
  echo "Error: database backup file is empty."
  rm -f "$BACKUP_DIR/$SQL_FILENAME"
  exit 1
fi

echo "Starting backup of uploaded files..."
docker exec "$APP_CONTAINER_NAME" tar czf - -C /app/uploads . \
  > "$BACKUP_DIR/$UPLOADS_FILENAME"

encrypt_file() {
  local source_file="$1"
  if [ -n "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    openssl enc -aes-256-cbc -pbkdf2 -salt \
      -in "$source_file" \
      -out "${source_file}.enc" \
      -pass env:BACKUP_ENCRYPTION_KEY
    rm -f "$source_file"
    echo "Encrypted backup saved to: ${source_file}.enc"
  else
    echo "File saved to: $source_file"
  fi
}

encrypt_file "$BACKUP_DIR/$SQL_FILENAME"
encrypt_file "$BACKUP_DIR/$UPLOADS_FILENAME"

echo "Backup completed successfully!"
if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  echo "Tip: set BACKUP_ENCRYPTION_KEY to encrypt backup archives."
fi
