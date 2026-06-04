#!/usr/bin/env bash
# scripts/deploy.sh  – Production deployment helper
# Usage: ./scripts/deploy.sh [command]
#   deploy.sh up        → Build & start
#   deploy.sh restart   → Restart bot only
#   deploy.sh logs      → Follow bot logs
#   deploy.sh update    → Pull, rebuild, restart
#   deploy.sh backup    → Backup database
#   deploy.sh migrate   → Run migrations only

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR"

COMPOSE="docker compose"
BOT_SERVICE="bot"
DB_SERVICE="postgres"

# Colors
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'
log() { echo -e "${GREEN}[deploy]${NC} $*"; }
warn() { echo -e "${YELLOW}[warn]${NC} $*"; }
error() { echo -e "${RED}[error]${NC} $*" >&2; exit 1; }

# Check .env
[ -f .env ] || error ".env file not found! Copy .env.example → .env and fill values."

case "${1:-up}" in
  up)
    log "Building and starting services..."
    $COMPOSE up --build -d
    log "Waiting for health checks..."
    sleep 5
    $COMPOSE ps
    log "✅ Services started"
    ;;

  restart)
    log "Restarting bot service..."
    $COMPOSE restart "$BOT_SERVICE"
    log "✅ Bot restarted"
    ;;

  stop)
    log "Stopping all services..."
    $COMPOSE down
    ;;

  logs)
    $COMPOSE logs -f --tail=100 "$BOT_SERVICE"
    ;;

  update)
    log "Pulling latest code..."
    git pull --rebase origin main

    log "Rebuilding bot image..."
    $COMPOSE build --no-cache "$BOT_SERVICE"

    log "Restarting bot..."
    $COMPOSE up -d --no-deps "$BOT_SERVICE"
    log "✅ Update complete"
    ;;

  migrate)
    log "Running database migrations inside container..."
    $COMPOSE exec "$BOT_SERVICE" node dist/db/migrations.js
    log "✅ Migrations complete"
    ;;

  backup)
    TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    BACKUP_FILE="backup_${TIMESTAMP}.sql"
    log "Backing up database to $BACKUP_FILE..."
    $COMPOSE exec -T "$DB_SERVICE" pg_dump -U "${DB_USER:-vpnbot}" "${DB_NAME:-vpnbot}" > "$BACKUP_FILE"
    gzip "$BACKUP_FILE"
    log "✅ Backup saved: ${BACKUP_FILE}.gz"
    ;;

  restore)
    BACKUP_FILE="${2:-}"
    [ -z "$BACKUP_FILE" ] && error "Usage: $0 restore <backup_file.sql.gz>"
    warn "This will OVERWRITE the database. Press Ctrl+C to cancel..."
    sleep 3
    log "Restoring from $BACKUP_FILE..."
    zcat "$BACKUP_FILE" | $COMPOSE exec -T "$DB_SERVICE" \
      psql -U "${DB_USER:-vpnbot}" "${DB_NAME:-vpnbot}"
    log "✅ Restore complete"
    ;;

  shell)
    log "Opening shell in bot container..."
    $COMPOSE exec "$BOT_SERVICE" sh
    ;;

  status)
    $COMPOSE ps
    ;;

  *)
    echo "Usage: $0 {up|restart|stop|logs|update|migrate|backup|restore|shell|status}"
    exit 1
    ;;
esac
