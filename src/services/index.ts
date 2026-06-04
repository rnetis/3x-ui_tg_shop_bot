// ================================================================
// src/services/index.ts  – Business logic services
// ================================================================
import { logger } from '../utils/logger';
import { panelApi } from '../api/panel';
import {
  UserRepo, PlanRepo, PaymentMethodRepo, OrderRepo,
  SubscriptionRepo, TemplateRepo, AuditRepo, SettingRepo,
} from '../db/repositories';
import type {
  DbUser, DbOrder, DbSubscription, DbConfigTemplate,
  CreateUserDto, CreateOrderDto, ReviewOrderDto,
} from '../types';

// ── User Service ──────────────────────────────────────────────

export const UserService = {
  async registerOrUpdate(dto: CreateUserDto): Promise<DbUser> {
    const user = await UserRepo.upsert(dto);
    return user;
  },

  async getOrCreate(dto: CreateUserDto): Promise<{ user: DbUser; isNew: boolean }> {
    const existing = await UserRepo.findByTelegramId(dto.telegram_id);
    if (existing) {
      // Update info in case name/username changed
      const updated = await UserRepo.upsert(dto);
      return { user: updated, isNew: false };
    }
    const user = await UserRepo.upsert(dto);
    await AuditRepo.log(user.id, 'user_registered', {
      telegram_id: dto.telegram_id.toString(),
      username: dto.username,
    });
    return { user, isNew: true };
  },
};

// ── Order Service ─────────────────────────────────────────────

export const OrderService = {
  async createOrder(dto: CreateOrderDto): Promise<DbOrder> {
    const plan = await PlanRepo.findById(dto.plan_id);
    if (!plan) throw new Error('Plan not found');
    if (!plan.is_active) throw new Error('Plan is not available');

    const order = await OrderRepo.create(dto);
    await AuditRepo.log(dto.user_id, 'order_created', {
      order_id: order.id,
      plan_id: dto.plan_id,
      amount: dto.amount,
    });

    logger.info(`[Order] Created #${order.id} for user ${dto.user_id}`);
    return order;
  },

  async approveOrder(dto: ReviewOrderDto): Promise<{ order: DbOrder; subscription: DbSubscription }> {
    const order = await OrderRepo.findById(dto.order_id);
    if (!order) throw new Error('Order not found');
    if (order.status !== 'pending') throw new Error('Order is not pending');

    const plan = await PlanRepo.findById(order.plan_id);
    if (!plan) throw new Error('Plan not found');

    const user = await UserRepo.findById(order.user_id);
    if (!user) throw new Error('User not found');

    // Generate config on the panel
    let subscription: DbSubscription;

    if (dto.template_id) {
      // Use a specific template
      const template = await TemplateRepo.findById(dto.template_id);
      if (!template) throw new Error('Template not found');
      subscription = await ConfigService.generateWithTemplate(template, order, user, plan);
    } else {
      // Try to find any active template
      const templates = await TemplateRepo.findAll(true);
      if (templates.length > 0) {
        subscription = await ConfigService.generateWithTemplate(templates[0], order, user, plan);
      } else {
        // Create subscription without panel config (manual delivery)
        subscription = await SubscriptionRepo.create({
          user_id: order.user_id,
          plan_id: order.plan_id,
          order_id: order.id,
          traffic_total_gb: plan.traffic_gb ?? undefined,
        });
      }
    }

    await OrderRepo.approve(dto.order_id, dto.admin_id, subscription.id, dto.note);

    await AuditRepo.log(dto.admin_id, 'order_approved', {
      order_id: order.id,
      subscription_id: subscription.id,
      note: dto.note,
    }, order.user_id);

    const updatedOrder = await OrderRepo.findById(dto.order_id) as DbOrder;
    logger.info(`[Order] #${order.id} approved by admin ${dto.admin_id}`);
    return { order: updatedOrder, subscription };
  },

  async rejectOrder(dto: ReviewOrderDto): Promise<DbOrder> {
    const order = await OrderRepo.findById(dto.order_id);
    if (!order) throw new Error('Order not found');
    if (order.status !== 'pending') throw new Error('Order is not pending');

    await OrderRepo.reject(dto.order_id, dto.admin_id, dto.note);
    await AuditRepo.log(dto.admin_id, 'order_rejected', {
      order_id: order.id,
      reason: dto.note,
    }, order.user_id);

    logger.info(`[Order] #${order.id} rejected by admin ${dto.admin_id}`);
    return (await OrderRepo.findById(dto.order_id)) as DbOrder;
  },
};

// ── Config Service ────────────────────────────────────────────

export const ConfigService = {
  async generateWithTemplate(
    template: DbConfigTemplate,
    order: DbOrder,
    user: DbUser,
    plan: { traffic_gb: number | null; duration_days: number; max_connections: number; name: string },
  ): Promise<DbSubscription> {
    const email = `user_${user.id}_${Date.now()}`;

    let configLink: string | undefined;
    let configJson: string | undefined;
    let panelClientId: string | undefined;

    try {
      // Add client to 3X-UI panel
      const result = await panelApi.addClient({
        inboundIds: [template.inbound_id],
        email,
        totalGb: plan.traffic_gb ?? 0,
        expiryDays: plan.duration_days,
        limitIp: plan.max_connections,
        tgId: user.telegram_id.toString(),
        comment: `Plan: ${plan.name} | Order #${order.id}`,
      });
      panelClientId = result.uuid;

      // Apply template placeholders
      const placeholders: Record<string, string> = {
        UUID: result.uuid,
        EMAIL: email,
        USER_ID: user.id.toString(),
        ORDER_ID: order.id.toString(),
        PLAN_NAME: plan.name,
        TELEGRAM_ID: user.telegram_id.toString(),
      };

      const renderedJson = panelApi.applyTemplate(template.template_json, placeholders);
      configJson = renderedJson;

      // Parse inbound to build config link
      const inbound = await panelApi.getInbound(template.inbound_id);
      const streamSettings = inbound.streamSettings ?? {};

      if (template.protocol === 'vless') {
        configLink = panelApi.generateVlessLink({
          uuid: result.uuid,
          address: config_extractAddress(inbound),
          port: inbound.port,
          remark: `${plan.name} | Bot`,
          network: streamSettings.network,
          security: streamSettings.security,
          sni: streamSettings.tlsSettings?.serverName,
          fingerprint: streamSettings.tlsSettings?.fingerprint,
          path: streamSettings.wsSettings?.path,
          host: streamSettings.wsSettings?.headers?.Host,
        });
      } else if (template.protocol === 'vmess') {
        const vmessConfig = {
          v: '2',
          ps: `${plan.name} | Bot`,
          add: config_extractAddress(inbound),
          port: inbound.port.toString(),
          id: result.uuid,
          aid: '0',
          scy: 'auto',
          net: streamSettings.network ?? 'tcp',
          type: 'none',
          host: '',
          path: streamSettings.wsSettings?.path ?? '',
          tls: streamSettings.security === 'tls' ? 'tls' : '',
          sni: streamSettings.tlsSettings?.serverName ?? '',
          alpn: '',
          fp: '',
        };
        configLink = panelApi.generateVmessLink(vmessConfig);
      }

      await AuditRepo.log(null, 'config_generated', {
        uuid: result.uuid,
        email,
        order_id: order.id,
        inbound_id: template.inbound_id,
      }, user.id);
    } catch (err) {
      logger.error(`[Config] Failed to generate panel config for order #${order.id}, creating subscription without it`, { err });
    }

    const subscription = await SubscriptionRepo.create({
      user_id: order.user_id,
      plan_id: order.plan_id,
      order_id: order.id,
      panel_client_id: panelClientId,
      panel_client_email: email,
      panel_inbound_id: template.inbound_id,
      config_link: configLink,
      config_json: configJson,
      traffic_total_gb: plan.traffic_gb ?? undefined,
    });

    return subscription;
  },

  async suspendSubscription(subscriptionId: number, adminId: number): Promise<void> {
    const sub = await SubscriptionRepo.findById(subscriptionId);
    if (!sub) throw new Error('Subscription not found');

    if (sub.panel_client_email) {
      await panelApi.updateClient(sub.panel_client_email, { enable: false } as Partial<import('../types').PanelClient>);
    }

    await SubscriptionRepo.updateStatus(subscriptionId, 'suspended');
    await AuditRepo.log(adminId, 'subscription_suspended', { subscription_id: subscriptionId }, sub.user_id);
    logger.info(`[Sub] #${subscriptionId} suspended`);
  },

  async expireSubscription(subscriptionId: number): Promise<void> {
    const sub = await SubscriptionRepo.findById(subscriptionId);
    if (!sub) throw new Error('Subscription not found');

    if (sub.panel_client_email) {
      try {
        await panelApi.deleteClient(sub.panel_client_email);
      } catch (err) {
        logger.warn(`[Sub] Failed to delete panel client for #${subscriptionId}`, { err });
      }
    }

    await SubscriptionRepo.updateStatus(subscriptionId, 'expired');
    await AuditRepo.log(null, 'subscription_deleted', { subscription_id: subscriptionId }, sub.user_id);
  },
};

// ── Setting Service ───────────────────────────────────────────

export const SettingService = {
  get: SettingRepo.get,
  set: SettingRepo.set,
  getAll: SettingRepo.getAll,
};

// helpers
function config_extractAddress(inbound: import('../types').PanelInbound): string {
  // Try to get the server address from listen field or use a configured domain
  if (inbound.listen && inbound.listen !== '0.0.0.0') return inbound.listen;
  // Fall back to panel URL hostname
  const panelUrl = require('../config').config.panel.url;
  try { return new URL(panelUrl).hostname; } catch { return panelUrl; }
}
