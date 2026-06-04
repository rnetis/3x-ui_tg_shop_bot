// ================================================================
// src/db/repositories/index.ts  – Data-access layer
// ================================================================
import { db } from '../connection';
import type {
  DbUser, DbPlan, DbPaymentMethod, DbOrder, DbSubscription,
  DbConfigTemplate, DbAuditLog, DbSetting, BotStats,
  CreateUserDto, CreateOrderDto, CreateSubscriptionDto, AuditAction,
} from '../../types';

// ── Users ─────────────────────────────────────────────────────

export const UserRepo = {
  async upsert(dto: CreateUserDto): Promise<DbUser> {
    const [user] = await db('users')
      .insert({
        telegram_id: dto.telegram_id,
        username: dto.username ?? null,
        first_name: dto.first_name,
        last_name: dto.last_name ?? null,
        updated_at: db.fn.now(),
      })
      .onConflict('telegram_id')
      .merge(['username', 'first_name', 'last_name', 'updated_at'])
      .returning('*');
    return user as DbUser;
  },

  async findByTelegramId(telegramId: bigint): Promise<DbUser | null> {
    const user = await db('users').where('telegram_id', telegramId.toString()).first();
    return (user as DbUser) ?? null;
  },

  async findById(id: number): Promise<DbUser | null> {
    const user = await db('users').where('id', id).first();
    return (user as DbUser) ?? null;
  },

  async findAll(limit = 50, offset = 0): Promise<DbUser[]> {
    return db('users').orderBy('created_at', 'desc').limit(limit).offset(offset) as Promise<DbUser[]>;
  },

  async setRole(id: number, role: DbUser['role']): Promise<void> {
    await db('users').where('id', id).update({ role, updated_at: db.fn.now() });
  },

  async setBan(id: number, banned: boolean, reason?: string): Promise<void> {
    await db('users').where('id', id).update({
      is_banned: banned,
      ban_reason: banned ? (reason ?? null) : null,
      updated_at: db.fn.now(),
    });
  },

  async count(): Promise<number> {
    const [{ count }] = await db('users').count('id as count');
    return Number(count);
  },

  async search(query: string): Promise<DbUser[]> {
    return db('users')
      .where('username', 'ilike', `%${query}%`)
      .orWhere('first_name', 'ilike', `%${query}%`)
      .orWhere('telegram_id', query)
      .limit(20) as Promise<DbUser[]>;
  },
};

// ── Plans ─────────────────────────────────────────────────────

export const PlanRepo = {
  async findAll(activeOnly = true): Promise<DbPlan[]> {
    const q = db('plans').orderBy('sort_order');
    if (activeOnly) q.where('is_active', true);
    return q as Promise<DbPlan[]>;
  },

  async findById(id: number): Promise<DbPlan | null> {
    const plan = await db('plans').where('id', id).first();
    return (plan as DbPlan) ?? null;
  },

  async create(data: Omit<DbPlan, 'id' | 'created_at' | 'updated_at'>): Promise<DbPlan> {
    const [plan] = await db('plans').insert(data).returning('*');
    return plan as DbPlan;
  },

  async update(id: number, data: Partial<DbPlan>): Promise<void> {
    await db('plans').where('id', id).update({ ...data, updated_at: db.fn.now() });
  },

  async delete(id: number): Promise<void> {
    await db('plans').where('id', id).update({ is_active: false, updated_at: db.fn.now() });
  },
};

// ── Payment Methods ───────────────────────────────────────────

export const PaymentMethodRepo = {
  async findAll(activeOnly = true): Promise<DbPaymentMethod[]> {
    const q = db('payment_methods').orderBy('sort_order');
    if (activeOnly) q.where('is_active', true);
    return q as Promise<DbPaymentMethod[]>;
  },

  async findById(id: number): Promise<DbPaymentMethod | null> {
    const pm = await db('payment_methods').where('id', id).first();
    return (pm as DbPaymentMethod) ?? null;
  },

  async create(data: Omit<DbPaymentMethod, 'id' | 'created_at' | 'updated_at'>): Promise<DbPaymentMethod> {
    const [pm] = await db('payment_methods').insert(data).returning('*');
    return pm as DbPaymentMethod;
  },

  async update(id: number, data: Partial<DbPaymentMethod>): Promise<void> {
    await db('payment_methods').where('id', id).update({ ...data, updated_at: db.fn.now() });
  },

  async delete(id: number): Promise<void> {
    await db('payment_methods').where('id', id).update({ is_active: false, updated_at: db.fn.now() });
  },
};

// ── Orders ────────────────────────────────────────────────────

export const OrderRepo = {
  async create(dto: CreateOrderDto): Promise<DbOrder> {
    return db.transaction(async trx => {
      // Duplicate receipt guard
      const existing = await trx('used_receipts').where('file_id', dto.receipt_file_id).first();
      if (existing) throw new Error('DUPLICATE_RECEIPT');

      const [order] = await trx('orders').insert({
        user_id: dto.user_id,
        plan_id: dto.plan_id,
        payment_method_id: dto.payment_method_id,
        amount: dto.amount,
        receipt_file_id: dto.receipt_file_id,
        receipt_message_id: dto.receipt_message_id ?? null,
        status: 'pending',
      }).returning('*');

      await trx('used_receipts').insert({
        file_id: dto.receipt_file_id,
        order_id: order.id,
      });

      return order as DbOrder;
    });
  },

  async findById(id: number): Promise<DbOrder | null> {
    const order = await db('orders').where('id', id).first();
    return (order as DbOrder) ?? null;
  },

  async findByUser(userId: number): Promise<DbOrder[]> {
    return db('orders')
      .where('user_id', userId)
      .orderBy('created_at', 'desc')
      .limit(20) as Promise<DbOrder[]>;
  },

  async findPending(): Promise<DbOrder[]> {
    return db('orders')
      .where('status', 'pending')
      .orderBy('created_at', 'asc') as Promise<DbOrder[]>;
  },

  async approve(orderId: number, adminId: number, subscriptionId: number, note?: string): Promise<void> {
    await db('orders').where('id', orderId).update({
      status: 'approved',
      reviewed_by: adminId,
      reviewed_at: db.fn.now(),
      subscription_id: subscriptionId,
      admin_note: note ?? null,
      updated_at: db.fn.now(),
    });
  },

  async reject(orderId: number, adminId: number, note?: string): Promise<void> {
    await db('orders').where('id', orderId).update({
      status: 'rejected',
      reviewed_by: adminId,
      reviewed_at: db.fn.now(),
      admin_note: note ?? null,
      updated_at: db.fn.now(),
    });
  },

  async countPending(): Promise<number> {
    const [{ count }] = await db('orders').where('status', 'pending').count('id as count');
    return Number(count);
  },

  async getRevenueStats(): Promise<{ total: number; today: number; month: number }> {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [{ total }] = await db('orders').where('status', 'approved').sum('amount as total');
    const [{ today }] = await db('orders')
      .where('status', 'approved')
      .where('reviewed_at', '>=', todayStart)
      .sum('amount as today');
    const [{ month }] = await db('orders')
      .where('status', 'approved')
      .where('reviewed_at', '>=', monthStart)
      .sum('amount as month');

    return {
      total: Number(total) || 0,
      today: Number(today) || 0,
      month: Number(month) || 0,
    };
  },
};

// ── Subscriptions ─────────────────────────────────────────────

export const SubscriptionRepo = {
  async create(dto: CreateSubscriptionDto): Promise<DbSubscription> {
    const plan = await PlanRepo.findById(dto.plan_id);
    if (!plan) throw new Error('Plan not found');

    const startedAt = new Date();
    const expiresAt = new Date(startedAt);
    expiresAt.setDate(expiresAt.getDate() + plan.duration_days);

    const [sub] = await db('subscriptions').insert({
      user_id: dto.user_id,
      plan_id: dto.plan_id,
      order_id: dto.order_id,
      panel_client_id: dto.panel_client_id ?? null,
      panel_client_email: dto.panel_client_email ?? null,
      panel_inbound_id: dto.panel_inbound_id ?? null,
      config_link: dto.config_link ?? null,
      config_json: dto.config_json ? JSON.stringify(dto.config_json) : null,
      status: 'active',
      started_at: startedAt,
      expires_at: expiresAt,
      traffic_total_gb: dto.traffic_total_gb ?? plan.traffic_gb ?? null,
    }).returning('*');

    return sub as DbSubscription;
  },

  async findById(id: number): Promise<DbSubscription | null> {
    const sub = await db('subscriptions').where('id', id).first();
    return (sub as DbSubscription) ?? null;
  },

  async findByUser(userId: number): Promise<DbSubscription[]> {
    return db('subscriptions')
      .where('user_id', userId)
      .whereIn('status', ['active', 'suspended'])
      .orderBy('created_at', 'desc') as Promise<DbSubscription[]>;
  },

  async findByPanelClientId(clientId: string): Promise<DbSubscription | null> {
    const sub = await db('subscriptions').where('panel_client_id', clientId).first();
    return (sub as DbSubscription) ?? null;
  },

  async findExpiringSoon(days = 3): Promise<DbSubscription[]> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() + days);
    return db('subscriptions')
      .where('status', 'active')
      .where('expires_at', '<=', cutoff)
      .where('expires_at', '>', new Date()) as Promise<DbSubscription[]>;
  },

  async findExpired(): Promise<DbSubscription[]> {
    return db('subscriptions')
      .where('status', 'active')
      .where('expires_at', '<', new Date()) as Promise<DbSubscription[]>;
  },

  async updateStatus(id: number, status: DbSubscription['status']): Promise<void> {
    await db('subscriptions').where('id', id).update({ status, updated_at: db.fn.now() });
  },

  async updateTraffic(id: number, usedGb: number): Promise<void> {
    await db('subscriptions').where('id', id).update({ traffic_used_gb: usedGb, updated_at: db.fn.now() });
  },

  async updateConfigLink(id: number, configLink: string): Promise<void> {
    await db('subscriptions').where('id', id).update({ config_link: configLink, updated_at: db.fn.now() });
  },

  async countActive(): Promise<number> {
    const [{ count }] = await db('subscriptions').where('status', 'active').count('id as count');
    return Number(count);
  },
};

// ── Config Templates ──────────────────────────────────────────

export const TemplateRepo = {
  async findAll(activeOnly = false): Promise<DbConfigTemplate[]> {
    const q = db('config_templates').orderBy('id');
    if (activeOnly) q.where('is_active', true);
    return q as Promise<DbConfigTemplate[]>;
  },

  async findById(id: number): Promise<DbConfigTemplate | null> {
    const t = await db('config_templates').where('id', id).first();
    return (t as DbConfigTemplate) ?? null;
  },

  async create(data: Omit<DbConfigTemplate, 'id' | 'created_at' | 'updated_at'>): Promise<DbConfigTemplate> {
    const [t] = await db('config_templates').insert(data).returning('*');
    return t as DbConfigTemplate;
  },

  async update(id: number, data: Partial<DbConfigTemplate>): Promise<void> {
    await db('config_templates').where('id', id).update({ ...data, updated_at: db.fn.now() });
  },

  async delete(id: number): Promise<void> {
    await db('config_templates').where('id', id).del();
  },
};

// ── Audit Logs ────────────────────────────────────────────────

export const AuditRepo = {
  async log(actorId: number | null, action: AuditAction, details?: Record<string, unknown>, targetId?: number): Promise<void> {
    await db('audit_logs').insert({
      actor_id: actorId ?? null,
      target_id: targetId ?? null,
      action,
      details: details ? JSON.stringify(details) : null,
    });
  },

  async findRecent(limit = 50): Promise<DbAuditLog[]> {
    return db('audit_logs').orderBy('created_at', 'desc').limit(limit) as Promise<DbAuditLog[]>;
  },
};

// ── Settings ──────────────────────────────────────────────────

export const SettingRepo = {
  async get(key: string): Promise<string | null> {
    const setting = await db('settings').where('key', key).first() as DbSetting | undefined;
    return setting?.value ?? null;
  },

  async set(key: string, value: string): Promise<void> {
    await db('settings')
      .insert({ key, value })
      .onConflict('key')
      .merge(['value', 'updated_at']);
  },

  async getAll(): Promise<DbSetting[]> {
    return db('settings').orderBy('key') as Promise<DbSetting[]>;
  },
};

// ── Statistics ────────────────────────────────────────────────

export const StatsRepo = {
  async getStats(): Promise<BotStats> {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - 7);

    const [totalUsers] = await db('users').count('id as count');
    const [activeToday] = await db('users')
      .where('updated_at', '>=', todayStart).count('id as count');
    const [activeWeek] = await db('users')
      .where('updated_at', '>=', weekStart).count('id as count');
    const [totalOrders] = await db('orders').count('id as count');
    const [pendingOrders] = await db('orders').where('status', 'pending').count('id as count');
    const [approvedOrders] = await db('orders').where('status', 'approved').count('id as count');
    const revenue = await OrderRepo.getRevenueStats();
    const [activeSubs] = await db('subscriptions').where('status', 'active').count('id as count');

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 3);
    const [expiringSoon] = await db('subscriptions')
      .where('status', 'active')
      .where('expires_at', '<=', expiryDate)
      .count('id as count');

    return {
      total_users: Number(totalUsers.count),
      active_users_today: Number(activeToday.count),
      active_users_week: Number(activeWeek.count),
      total_orders: Number(totalOrders.count),
      pending_orders: Number(pendingOrders.count),
      approved_orders: Number(approvedOrders.count),
      total_revenue: revenue.total,
      revenue_today: revenue.today,
      revenue_month: revenue.month,
      active_subscriptions: Number(activeSubs.count),
      expiring_soon: Number(expiringSoon.count),
    };
  },
};
