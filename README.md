# 🤖 VPN Telegram Bot

A production-ready Telegram bot for selling VPN/configuration subscriptions, integrated with the **3X-UI panel API**. Built with TypeScript, Grammy, PostgreSQL, and Docker.

---

## ✨ Feature Highlights

| Category | Features |
|---|---|
| **User Interface** | Full Persian (RTL) UI, inline keyboards, modern emoji design |
| **Purchase Flow** | Plan browsing → payment selection → receipt upload → auto-delivery |
| **User Panel** | View subscriptions, expiry dates, history, config download |
| **Admin Panel** | Orders, users, plans, payment methods, templates, stats |
| **Config Generation** | Auto UUID creation via 3X-UI API, VLESS/VMess/Trojan support |
| **Payment System** | Fully configurable methods (card, crypto, transfer, custom) |
| **Security** | Rate limiting, duplicate receipt guard, audit logs, input validation |
| **Reliability** | Background jobs: auto-expiry, expiry notifications, traffic sync |
| **Ops** | Docker Compose, structured logging, daily log rotation |

---

## 🏗️ Architecture

```
src/
├── index.ts               # Bootstrap / entry point
├── config/                # Env validation (Zod)
├── api/
│   └── panel.ts           # 3X-UI panel API client
├── bot/
│   ├── index.ts           # Bot factory + startup
│   ├── handlers/
│   │   ├── user.ts        # User-facing flows
│   │   └── admin.ts       # Admin panel flows
│   ├── keyboards/         # InlineKeyboard builders
│   └── middlewares/       # Auth, rate-limit, logging
├── db/
│   ├── connection.ts      # Knex + PostgreSQL
│   ├── migrations.ts      # Schema migrations
│   └── repositories/      # Data access layer
├── services/
│   ├── index.ts           # Business logic
│   └── scheduler.ts       # Background cron jobs
├── types/                 # Shared TypeScript types
└── utils/
    ├── logger.ts          # Winston + daily rotation
    └── persian.ts         # All Persian UI strings
```

---

## 🚀 Quick Start

### Prerequisites

- Docker & Docker Compose
- A Telegram bot token (from [@BotFather](https://t.me/BotFather))
- A running 3X-UI panel with API access
- Your Telegram user ID (for owner role)

### 1 — Clone and configure

```bash
git clone https://github.com/yourname/vpn-telegram-bot.git
cd vpn-telegram-bot
cp .env.example .env
nano .env        # Fill in all required values
```

### 2 — Run the setup script

```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
```

Or manually:

```bash
docker compose build
docker compose up -d
```

### 3 — Verify

```bash
docker compose logs -f bot
```

You should see:
```
✅ Database connection established
✅ All migrations complete
🤖 Initializing bot...
✅ Bot is up and running!
```

---

## ⚙️ Environment Variables

All variables are documented in `.env.example`. Key ones:

| Variable | Required | Description |
|---|---|---|
| `BOT_TOKEN` | ✅ | Telegram bot token from @BotFather |
| `DB_PASSWORD` | ✅ | PostgreSQL password |
| `PANEL_URL` | ✅ | Full URL to your 3X-UI panel |
| `PANEL_USERNAME` | ✅ | Panel admin username |
| `PANEL_PASSWORD` | ✅ | Panel admin password |
| `PANEL_API_TOKEN` | ⬜ | Bearer token (preferred over user/pass) |
| `OWNER_IDS` | ✅ | Comma-separated Telegram user IDs for owners |
| `ENCRYPTION_KEY` | ✅ | 64-char hex key for sensitive data |
| `LOG_LEVEL` | ⬜ | `info` (default), `debug`, `warn`, `error` |
| `BOT_USE_WEBHOOK` | ⬜ | `true` for webhook mode, `false` for polling |
| `BOT_WEBHOOK_URL` | ⬜ | Your HTTPS webhook URL (if webhook mode) |

---

## 📱 User Flow

```
/start
  └── Main Menu
        ├── 🛒 Buy VPN
        │     ├── Browse Plans
        │     ├── Select Plan → View Details
        │     ├── Confirm Plan
        │     ├── Select Payment Method
        │     ├── View Payment Instructions
        │     └── Upload Receipt → Order Created → Pending
        │
        ├── 👤 User Panel
        │     ├── My Subscriptions
        │     │     └── Subscription Detail → Get Config / Renew
        │     ├── Order History
        │     │     └── Order Detail
        │     └── Support
        │
        └── ⚙️ Admin Panel (admins only)
```

---

## 🔑 Admin Features

### Accessing Admin Panel

Admins can access via:
- The **Admin Panel** button (shown in main menu for admin users)
- The `/admin` command

### Making Someone an Admin

**As an owner** (via Telegram):
```
/setadmin 123456789
```

**Or set in `.env`** (owner-level access from start):
```
OWNER_IDS=123456789,987654321
```

### Review Pending Orders

1. Open Admin Panel → **📬 Pending Orders**
2. Select an order to view the receipt photo
3. Choose **✅ Approve** (with config template) or **❌ Reject** (with optional reason)
4. The user is automatically notified and receives their config

### Creating a Config Template

Templates define how VPN configurations are generated. They map to an inbound in your 3X-UI panel.

1. Admin Panel → **📋 Config Templates** → **➕ New Template**
2. Enter name, choose protocol (VLESS/VMess/Trojan/etc.)
3. Enter your 3X-UI **Inbound ID**
4. Paste the JSON template with placeholders:

```json
{
  "inboundId": 1,
  "settings": {
    "clients": [{
      "id": "{{UUID}}",
      "email": "{{EMAIL}}",
      "limitIp": 2,
      "totalGB": 0,
      "enable": true
    }]
  }
}
```

**Available placeholders:**
- `{{UUID}}` — Generated UUID for the client
- `{{EMAIL}}` — Auto-generated unique email (`user_123_timestamp`)
- `{{USER_ID}}` — Bot user ID
- `{{ORDER_ID}}` — Order number
- `{{PLAN_NAME}}` — Name of the purchased plan
- `{{TELEGRAM_ID}}` — User's Telegram ID

---

## 💳 Payment Methods

Payment methods are fully managed through the admin panel — no code changes needed.

1. Admin Panel → **💳 Payment Methods** → **➕ New Method**
2. Enter:
   - **Name**: e.g., "شماره کارت بانکی"
   - **Description**: The card number / wallet address shown to users
   - **Instructions**: Step-by-step payment guide

To disable a method temporarily, use the toggle button.

---

## 📦 Managing Plans

Plans are the subscription packages users can buy.

1. Admin Panel → **📦 Plans** → **➕ New Plan**
2. Configure:
   - Name, description
   - Price (in Tomans)
   - Duration (days)
   - Traffic limit (GB, 0 = unlimited)
   - Max simultaneous connections

---

## 🔒 Security Features

- **Rate limiting** — Max 20 requests per minute per user (configurable)
- **Duplicate receipt guard** — Each receipt file_id can only be used once
- **Input validation** — All wizard inputs are validated before saving
- **Audit logs** — All admin actions are logged to `audit_logs` table
- **Role-based access** — Owner > Admin > Support > User
- **Ban system** — Admins can ban users with a reason
- **Maintenance mode** — Temporarily disable bot for all non-owners

---

## ⏰ Background Jobs

| Job | Schedule | Description |
|---|---|---|
| Expire subscriptions | Every hour | Marks expired subs, deletes panel clients |
| Expiry notifications | Daily 10:00 | Notifies users about subs expiring in 3 days |
| Auto-reject stale orders | Every 6 hours | Rejects orders older than 48h without review |
| Traffic sync | Every 4 hours | Syncs usage stats from 3X-UI panel |

All intervals are configurable via the `settings` table.

---

## 🗄️ Database Schema

```
users              – Telegram users with roles and ban status
plans              – VPN subscription packages
payment_methods    – Configurable payment options
orders             – Purchase orders with receipt tracking
subscriptions      – Active VPN subscriptions
config_templates   – 3X-UI config templates with placeholders
audit_logs         – Admin action audit trail
settings           – Key-value bot configuration
used_receipts      – Deduplication table for receipts
rate_limit_store   – Rate limiting persistence
```

---

## 🛠️ Development

```bash
# Install dependencies
npm install

# Start development with hot reload
cp .env.example .env  # Fill in values
npm run dev

# Or with Docker (postgres only)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

---

## 📋 Owner Commands

| Command | Description |
|---|---|
| `/start` | Show main menu |
| `/admin` | Open admin panel |
| `/menu` | Shortcut to main menu |
| `/setadmin <tg_id>` | Promote user to admin |
| `/broadcast <message>` | Send message to all users |
| `/maintenance` | Toggle maintenance mode |

---

## 🔧 Operations

### View logs
```bash
docker compose logs -f bot
docker compose logs -f postgres
```

### Database backup
```bash
./scripts/backup.sh
# Backups saved to ./backups/
```

### Restore database
```bash
./scripts/restore.sh backups/vpnbot_20240101_120000.sql.gz
```

### Restart bot
```bash
docker compose restart bot
```

### Update to latest
```bash
git pull
docker compose build bot
docker compose up -d bot
```

---

## 📊 3X-UI API Integration

The bot integrates with 3X-UI via `src/api/panel.ts`. Supported operations:

- **Authentication** — Cookie-based login or Bearer token
- **List inbounds** — Get all configured inbounds
- **Add client** — Create new VPN client with UUID, traffic limits, expiry
- **Update client** — Modify existing client (enable/disable, traffic reset)
- **Delete client** — Remove client from inbound
- **Get client stats** — Fetch usage statistics
- **Config link generation** — Build `vless://` or `vmess://` links

---

## 📄 License

MIT — See [LICENSE](LICENSE) for details.
