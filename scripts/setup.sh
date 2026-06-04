#!/usr/bin/env bash
# ================================================================
# scripts/setup.sh  – First-time setup script
# ================================================================
set -euo pipefail

BOLD='\033[1m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${BOLD}🤖 VPN Telegram Bot – Setup${NC}"
echo "================================"

# Check prerequisites
echo -e "\n${BOLD}Checking prerequisites...${NC}"

command -v docker >/dev/null 2>&1 || { echo -e "${RED}❌ Docker not found. Please install Docker.${NC}"; exit 1; }
echo -e "${GREEN}✅ Docker found: $(docker --version)${NC}"

command -v docker-compose >/dev/null 2>&1 || command -v docker compose >/dev/null 2>&1 || \
  { echo -e "${RED}❌ Docker Compose not found.${NC}"; exit 1; }
echo -e "${GREEN}✅ Docker Compose found${NC}"

# Create .env if not present
if [ ! -f .env ]; then
  echo -e "\n${BOLD}Creating .env from template...${NC}"
  cp .env.example .env
  echo -e "${YELLOW}⚠️  Please edit .env and fill in your values before continuing.${NC}"
  echo -e "   Required: BOT_TOKEN, DB_PASSWORD, PANEL_URL, PANEL_USERNAME, PANEL_PASSWORD, OWNER_IDS"
  echo ""
  read -p "Press Enter after editing .env to continue..."
fi

# Validate required vars
source .env
MISSING=0
for VAR in BOT_TOKEN DB_PASSWORD PANEL_URL PANEL_USERNAME PANEL_PASSWORD OWNER_IDS; do
  if [ -z "${!VAR:-}" ]; then
    echo -e "${RED}❌ Missing required variable: $VAR${NC}"
    MISSING=1
  fi
done
[ $MISSING -eq 1 ] && exit 1

echo -e "\n${BOLD}Building Docker image...${NC}"
docker compose build

echo -e "\n${BOLD}Starting services...${NC}"
docker compose up -d postgres

echo -e "\n${YELLOW}⏳ Waiting for PostgreSQL to be ready...${NC}"
sleep 5

echo -e "\n${BOLD}Starting bot...${NC}"
docker compose up -d bot

echo -e "\n${GREEN}${BOLD}✅ Setup complete!${NC}"
echo ""
echo "Useful commands:"
echo "  docker compose logs -f bot       # View bot logs"
echo "  docker compose logs -f postgres  # View database logs"
echo "  docker compose down              # Stop all services"
echo "  docker compose restart bot       # Restart bot"
echo ""
