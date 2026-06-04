#!/usr/bin/env bash
# ================================================================
# scripts/restore.sh  – Database restore
# Usage: ./scripts/restore.sh backups/vpnbot_20240101_120000.sql.gz
# ================================================================
set -euo pipefail

BACKUP_FILE="${1:?Usage: $0 <backup_file.sql.gz>}"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "❌ File not found: $BACKUP_FILE"
  exit 1
fi

echo "⚠️  This will OVERWRITE the current database. Are you sure? (yes/no)"
read -r CONFIRM
[ "$CONFIRM" != "yes" ] && echo "Aborted." && exit 0

echo "🔄 Restoring from $BACKUP_FILE..."
gunzip -c "$BACKUP_FILE" | docker compose exec -T postgres psql \
  -U "${DB_USER:-vpnbot}" \
  "${DB_NAME:-vpnbot}"

echo "✅ Restore complete!"
