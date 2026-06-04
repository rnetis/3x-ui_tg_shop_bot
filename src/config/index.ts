// ================================================================
// src/config/index.ts  – Validated environment configuration
// ================================================================
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  // Telegram
  BOT_TOKEN: z.string().min(20),
  BOT_WEBHOOK_URL: z.string().url().optional(),
  BOT_WEBHOOK_SECRET: z.string().optional(),
  BOT_USE_WEBHOOK: z.string().transform(v => v === 'true').default('false'),

  // Database
  DB_HOST: z.string().default('localhost'),
  DB_PORT: z.string().transform(Number).default('5432'),
  DB_NAME: z.string().default('vpnbot'),
  DB_USER: z.string().default('vpnbot'),
  DB_PASSWORD: z.string(),
  DB_POOL_MIN: z.string().transform(Number).default('2'),
  DB_POOL_MAX: z.string().transform(Number).default('10'),

  // 3X-UI Panel
  PANEL_URL: z.string().url(),
  PANEL_USERNAME: z.string(),
  PANEL_PASSWORD: z.string(),
  PANEL_API_TOKEN: z.string().optional(),

  // Admins
  OWNER_IDS: z.string().default(''),

  // Security
  ENCRYPTION_KEY: z.string().default('0000000000000000000000000000000000000000000000000000000000000000'),

  // Rate Limiting
  RATE_LIMIT_POINTS: z.string().transform(Number).default('20'),
  RATE_LIMIT_DURATION: z.string().transform(Number).default('60'),
  RATE_LIMIT_BLOCK_DURATION: z.string().transform(Number).default('120'),

  // Logging
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  LOG_DIR: z.string().default('./logs'),

  // Misc
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  TZ: z.string().default('Asia/Tehran'),
});

function parseConfig() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error('❌ Invalid environment configuration:');
    console.error(result.error.format());
    process.exit(1);
  }
  return result.data;
}

const env = parseConfig();

export const config = {
  bot: {
    token: env.BOT_TOKEN,
    webhookUrl: env.BOT_WEBHOOK_URL,
    webhookSecret: env.BOT_WEBHOOK_SECRET,
    useWebhook: env.BOT_USE_WEBHOOK,
  },
  db: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    pool: { min: env.DB_POOL_MIN, max: env.DB_POOL_MAX },
  },
  panel: {
    url: env.PANEL_URL.replace(/\/$/, ''),
    username: env.PANEL_USERNAME,
    password: env.PANEL_PASSWORD,
    apiToken: env.PANEL_API_TOKEN,
  },
  security: {
    ownerIds: env.OWNER_IDS.split(',').filter(Boolean).map(id => BigInt(id.trim())),
    encryptionKey: env.ENCRYPTION_KEY,
  },
  rateLimit: {
    points: env.RATE_LIMIT_POINTS,
    duration: env.RATE_LIMIT_DURATION,
    blockDuration: env.RATE_LIMIT_BLOCK_DURATION,
  },
  logging: {
    level: env.LOG_LEVEL,
    dir: env.LOG_DIR,
  },
  isDev: env.NODE_ENV === 'development',
  isProd: env.NODE_ENV === 'production',
} as const;
