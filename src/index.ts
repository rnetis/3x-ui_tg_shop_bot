// ================================================================
// src/index.ts  – Application bootstrap
// ================================================================
import 'dotenv/config';
import { logger } from './utils/logger';
import { testConnection } from './db/connection';
import { runMigrations } from './db/migrations';
import { createBot, startBot } from './bot';
import { initScheduler } from './services/scheduler';
import { panelApi } from './api/panel';
import { config } from './config';
import fs from 'fs';

async function bootstrap(): Promise<void> {
  logger.info('🚀 Starting VPN Telegram Bot...');
  logger.info(`   Mode: ${config.isProd ? 'production' : 'development'}`);
  logger.info(`   Node: ${process.version}`);

  // Ensure log directory exists
  if (!fs.existsSync(config.logging.dir)) {
    fs.mkdirSync(config.logging.dir, { recursive: true });
  }

  // ── Database ──────────────────────────────────────────────
  logger.info('📦 Connecting to database...');
  await testConnection();
  await runMigrations();

  // ── Panel API (optional warm-up) ──────────────────────────
  if (!config.panel.apiToken) {
    try {
      logger.info('🔌 Authenticating with 3X-UI panel...');
      await panelApi.login();
    } catch (err) {
      logger.warn('⚠️  Could not connect to panel at startup – will retry on demand', { err });
    }
  }

  // ── Seed initial owner accounts ───────────────────────────
  if (config.security.ownerIds.length > 0) {
    const { db } = await import('./db/connection');
    for (const ownerId of config.security.ownerIds) {
      await db('users')
        .where('telegram_id', ownerId.toString())
        .update({ role: 'owner' })
        .catch(() => { /* user may not exist yet */ });
    }
  }

  // ── Bot ───────────────────────────────────────────────────
  logger.info('🤖 Initializing bot...');
  const bot = await createBot();

  // ── Scheduler ─────────────────────────────────────────────
  logger.info('⏰ Starting background scheduler...');
  initScheduler(bot.api);

  // ── Start bot ─────────────────────────────────────────────
  await startBot(bot);

  logger.info('✅ Bot is up and running!');
  logger.info(`   Owners: ${config.security.ownerIds.join(', ')}`);
}

bootstrap().catch(err => {
  logger.error('💥 Fatal startup error', { err });
  process.exit(1);
});

process.on('SIGTERM', () => {
  logger.info('🛑 SIGTERM received – shutting down gracefully...');
  process.exit(0);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { reason });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { err });
  process.exit(1);
});
