#!/usr/bin/env bash
# ================================================================
# scripts/backup.sh  – Database backup
# ================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DATE=$(date +%Y%m%d_%H%M%S)
FILENAME="${BACKUP_DIR}/vpnbot_${DATE}.sql.gz"

mkdir -p "$BACKUP_DIR"

echo "🗄️  Creating database backup..."
docker compose exec -T postgres pg_dump \
  -U "${DB_USER:-vpnbot}" \
  "${DB_NAME:-vpnbot}" | gzip > "$FILENAME"

echo "✅ Backup saved: $FILENAME"

# Remove backups older than 30 days
find "$BACKUP_DIR" -name "*.sql.gz" -mtime +30 -delete
echo "🧹 Old backups cleaned up"
