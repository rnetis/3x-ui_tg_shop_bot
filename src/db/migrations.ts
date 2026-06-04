// ================================================================
// src/db/migrate.ts  – Run all migrations
// ================================================================
import { db } from './connection';
import { logger } from '../utils/logger';

// Helper: only create the table if it doesn't already exist.
// We avoid knex's `createTableIfNotExists` because it issues plain
// `CREATE INDEX` / `ALTER TABLE` statements afterwards (without
// IF NOT EXISTS), which fails with 42P07 if a previous partial run
// already created the table.
async function createIfMissing(
  name: string,
  builder: (t: import('knex').Knex.CreateTableBuilder) => void,
): Promise<void> {
  if (await db.schema.hasTable(name)) return;
  await db.schema.createTable(name, builder);
}

const MIGRATIONS: { name: string; up: () => Promise<void> }[] = [
  {
    name: '001_create_migrations_table',
    up: async () => {
      await createIfMissing('_migrations', t => {
        t.increments('id');
        t.string('name').notNullable().unique();
        t.timestamp('run_at').defaultTo(db.fn.now());
      });
    },
  },
  {
    name: '002_create_users',
    up: async () => {
      await createIfMissing('users', t => {
        t.increments('id');
        t.bigInteger('telegram_id').notNullable().unique();
        t.string('username', 64);
        t.string('first_name', 128).notNullable();
        t.string('last_name', 128);
        t.string('phone', 20);
        t.enum('role', ['owner', 'admin', 'support', 'user']).notNullable().defaultTo('user');
        t.boolean('is_banned').notNullable().defaultTo(false);
        t.text('ban_reason');
        t.timestamps(true, true);
        t.index(['telegram_id']);
        t.index(['role']);
      });
    },
  },
  {
    name: '003_create_plans',
    up: async () => {
      await createIfMissing('plans', t => {
        t.increments('id');
        t.string('name', 128).notNullable();
        t.text('description');
        t.integer('duration_days').notNullable();
        t.float('traffic_gb');          // null = unlimited
        t.integer('price').notNullable();
        t.integer('max_connections').notNullable().defaultTo(1);
        t.boolean('is_active').notNullable().defaultTo(true);
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamps(true, true);
      });
    },
  },
  {
    name: '004_create_payment_methods',
    up: async () => {
      await createIfMissing('payment_methods', t => {
        t.increments('id');
        t.string('name', 128).notNullable();
        t.enum('type', ['card', 'crypto', 'transfer', 'custom']).notNullable().defaultTo('custom');
        t.text('description').notNullable();
        t.text('instructions').notNullable();
        t.boolean('is_active').notNullable().defaultTo(true);
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamps(true, true);
      });
    },
  },
  {
    name: '005_create_orders',
    up: async () => {
      await createIfMissing('orders', t => {
        t.increments('id');
        t.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
        t.integer('plan_id').notNullable().references('id').inTable('plans');
        t.integer('payment_method_id').notNullable().references('id').inTable('payment_methods');
        t.enum('status', ['pending', 'approved', 'rejected', 'cancelled', 'expired'])
          .notNullable().defaultTo('pending');
        t.integer('amount').notNullable();
        t.string('receipt_file_id', 256);
        t.bigInteger('receipt_message_id');
        t.text('admin_note');
        t.integer('reviewed_by').references('id').inTable('users');
        t.timestamp('reviewed_at');
        t.integer('subscription_id');
        t.timestamps(true, true);
        t.index(['user_id']);
        t.index(['status']);
        t.index(['created_at']);
      });
    },
  },
  {
    name: '006_create_subscriptions',
    up: async () => {
      await createIfMissing('subscriptions', t => {
        t.increments('id');
        t.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
        t.integer('plan_id').notNullable().references('id').inTable('plans');
        t.integer('order_id').notNullable().references('id').inTable('orders');
        t.string('panel_client_id', 128);    // UUID
        t.integer('panel_inbound_id');
        t.text('config_link');
        t.jsonb('config_json');
        t.enum('status', ['active', 'suspended', 'expired', 'cancelled'])
          .notNullable().defaultTo('active');
        t.timestamp('started_at').notNullable().defaultTo(db.fn.now());
        t.timestamp('expires_at').notNullable();
        t.float('traffic_used_gb').notNullable().defaultTo(0);
        t.float('traffic_total_gb');
        t.timestamps(true, true);
        t.index(['user_id']);
        t.index(['status']);
        t.index(['expires_at']);
        t.index(['panel_client_id']);
      });
    },
  },
  {
    name: '007_add_subscription_fk_to_orders',
    up: async () => {
      // Skip if the FK already exists (idempotent).
      const exists = await db.raw(
        `SELECT 1 FROM information_schema.table_constraints
         WHERE table_name = 'orders'
           AND constraint_name = 'orders_subscription_id_foreign'`,
      );
      if (exists.rowCount && exists.rowCount > 0) return;

      await db.schema.alterTable('orders', t => {
        t.foreign('subscription_id').references('id').inTable('subscriptions');
      });
    },
  },
  {
    name: '008_create_config_templates',
    up: async () => {
      await createIfMissing('config_templates', t => {
        t.increments('id');
        t.string('name', 128).notNullable();
        t.enum('protocol', ['vless', 'vmess', 'trojan', 'shadowsocks', 'custom'])
          .notNullable().defaultTo('vless');
        t.integer('inbound_id').notNullable();
        t.jsonb('template_json').notNullable();
        t.boolean('is_active').notNullable().defaultTo(true);
        t.timestamps(true, true);
      });
    },
  },
  {
    name: '009_create_audit_logs',
    up: async () => {
      await createIfMissing('audit_logs', t => {
        t.increments('id');
        t.integer('actor_id').references('id').inTable('users');
        t.integer('target_id').references('id').inTable('users');
        t.string('action', 64).notNullable();
        t.jsonb('details');
        t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
        t.index(['actor_id']);
        t.index(['action']);
        t.index(['created_at']);
      });
    },
  },
  {
    name: '010_create_settings',
    up: async () => {
      await createIfMissing('settings', t => {
        t.string('key', 128).primary();
        t.text('value').notNullable();
        t.text('description');
        t.timestamp('updated_at').notNullable().defaultTo(db.fn.now());
      });

      // Default settings
      await db('settings').insert([
        { key: 'bot_name', value: 'VPN Bot', description: 'نام ربات' },
        { key: 'support_username', value: '@support', description: 'یوزرنیم پشتیبانی' },
        { key: 'notify_expiry_days', value: '3', description: 'روزهای هشدار انقضا' },
        { key: 'auto_reject_hours', value: '48', description: 'ساعت رد خودکار سفارش بدون بررسی' },
        { key: 'maintenance_mode', value: 'false', description: 'حالت تعمیر و نگهداری' },
      ]).onConflict('key').ignore();
    },
  },
  {
    name: '011_create_rate_limit_store',
    up: async () => {
      await createIfMissing('rate_limit_store', t => {
        t.string('key', 256).primary();
        t.integer('points').notNullable().defaultTo(0);
        t.timestamp('expire').notNullable();
      });
    },
  },
  {
    name: '012_create_receipt_dedup',
    up: async () => {
      // Prevents same file_id from being used multiple times
      await createIfMissing('used_receipts', t => {
        t.string('file_id', 256).primary();
        t.integer('order_id').notNullable().references('id').inTable('orders');
        t.timestamp('created_at').notNullable().defaultTo(db.fn.now());
      });
    },
  },
  {
    name: '013_add_panel_client_email',
    up: async () => {
      const exists = await db.schema.hasColumn('subscriptions', 'panel_client_email');
      if (!exists) {
        await db.schema.alterTable('subscriptions', t => {
          t.string('panel_client_email', 256);
        });
      }
    },
  },
];

export async function runMigrations(): Promise<void> {
  logger.info('🔄 Running database migrations...');

  // Ensure _migrations table exists first
  await MIGRATIONS[0].up();

  const ran = await db('_migrations').pluck('name') as string[];

  for (const migration of MIGRATIONS.slice(1)) {
    if (ran.includes(migration.name)) continue;

    logger.info(`  ↳ Running: ${migration.name}`);
    await migration.up();
    await db('_migrations').insert({ name: migration.name });
    logger.info(`  ✅ Done: ${migration.name}`);
  }

  logger.info('✅ All migrations complete');
}

// Run standalone: npx ts-node src/db/migrate.ts
if (require.main === module) {
  import('./connection').then(({ testConnection }) => {
    testConnection().then(() => runMigrations()).then(() => process.exit(0)).catch(e => {
      logger.error('Migration failed', e);
      process.exit(1);
    });
  });
}
