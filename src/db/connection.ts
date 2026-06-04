// ================================================================
// src/db/connection.ts  – Knex PostgreSQL connection
// ================================================================
import Knex from 'knex';
import { config } from '../config';
import { logger } from '../utils/logger';

export const db = Knex({
  client: 'pg',
  connection: {
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.db.user,
    password: config.db.password,
  },
  pool: {
    min: config.db.pool.min,
    max: config.db.pool.max,
    afterCreate(conn: { query: (sql: string, cb: (err: Error | null) => void) => void }, done: (err: Error | null, conn: unknown) => void) {
      conn.query("SET timezone='Asia/Tehran'", (err) => done(err, conn));
    },
  },
  log: {
    warn(msg) { logger.warn('[DB]', { msg }); },
    error(msg) { logger.error('[DB]', { msg }); },
    debug(msg) { logger.debug('[DB]', { msg }); },
  },
});

export async function testConnection(): Promise<void> {
  await db.raw('SELECT 1');
  logger.info('✅ Database connection established');
}
