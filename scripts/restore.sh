#!/bin/bash
# Restore script for FleetCore Database
# Usage: ./restore.sh <path_to_backup_file>
# Encrypted backups (*.enc) require BACKUP_ENCRYPTION_KEY.

set -euo pipefail

if [ -z "${1:-}" ]; then
  echo "Error: No backup file provided."
  echo "Usage: ./restore.sh <path_to_backup_file>"
  exit 1
fi

BACKUP_FILE="$1"
CONTAINER_NAME="fleetcore_db"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Error: File $BACKUP_FILE does not exist."
  exit 1
fi

echo "WARNING: This will drop and overwrite the current database."
read -p "Are you sure you want to proceed? (y/N) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  echo "Restore cancelled."
  exit 1
fi

echo "Starting restore process..."

PSQL_CMD='psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

if [[ "$BACKUP_FILE" == *.enc ]]; then
  if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
    echo "Error: BACKUP_ENCRYPTION_KEY is required to restore encrypted backups."
    exit 1
  fi
  openssl enc -d -aes-256-cbc -pbkdf2 \
    -in "$BACKUP_FILE" \
    -pass env:BACKUP_ENCRYPTION_KEY \
    | gunzip -c \
    | docker exec -i "$CONTAINER_NAME" sh -c "$PSQL_CMD"
else
  gunzip -c "$BACKUP_FILE" \
    | docker exec -i "$CONTAINER_NAME" sh -c "$PSQL_CMD"
fi

echo "Restore completed successfully!"
