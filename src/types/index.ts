// ================================================================
// src/types/index.ts  – Shared domain types
// ================================================================

export type UserRole = 'owner' | 'admin' | 'support' | 'user';
export type OrderStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
export type SubscriptionStatus = 'active' | 'suspended' | 'expired' | 'cancelled';
export type PaymentMethodType = 'card' | 'crypto' | 'transfer' | 'custom';
export type TemplateProtocol = 'vless' | 'vmess' | 'trojan' | 'shadowsocks' | 'custom';
export type AuditAction =
  | 'user_registered'
  | 'order_created'
  | 'order_approved'
  | 'order_rejected'
  | 'subscription_created'
  | 'subscription_renewed'
  | 'subscription_suspended'
  | 'subscription_deleted'
  | 'plan_created'
  | 'plan_updated'
  | 'plan_deleted'
  | 'payment_method_created'
  | 'payment_method_updated'
  | 'payment_method_deleted'
  | 'template_created'
  | 'template_updated'
  | 'template_deleted'
  | 'admin_granted'
  | 'admin_revoked'
  | 'config_generated';

// ── Database row types ────────────────────────────────────────

export interface DbUser {
  id: number;
  telegram_id: bigint;
  username: string | null;
  first_name: string;
  last_name: string | null;
  phone: string | null;
  role: UserRole;
  is_banned: boolean;
  ban_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface DbPlan {
  id: number;
  name: string;
  description: string | null;
  duration_days: number;
  traffic_gb: number | null;  // null = unlimited
  price: number;              // in Tomans (IRR/10)
  max_connections: number;
  is_active: boolean;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

export interface DbPaymentMethod {
  id: number;
  name: string;
  type: PaymentMethodType;
  description: string;          // shown to user, e.g. card number
  instructions: string;         // step-by-step payment instructions
  is_active: boolean;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

export interface DbOrder {
  id: number;
  user_id: number;
  plan_id: number;
  payment_method_id: number;
  status: OrderStatus;
  amount: number;
  receipt_file_id: string | null;
  receipt_message_id: number | null;  // Telegram message id of receipt
  admin_note: string | null;
  reviewed_by: number | null;        // admin user id
  reviewed_at: Date | null;
  subscription_id: number | null;    // created after approval
  created_at: Date;
  updated_at: Date;
}

export interface DbSubscription {
  id: number;
  user_id: number;
  plan_id: number;
  order_id: number;
  panel_client_id: string | null;    // UUID on 3X-UI panel
  panel_client_email: string | null; // email on 3X-UI panel
  panel_inbound_id: number | null;
  config_link: string | null;        // vmess:// or vless:// link
  config_json: string | null;        // full config JSON
  status: SubscriptionStatus;
  started_at: Date;
  expires_at: Date;
  traffic_used_gb: number;
  traffic_total_gb: number | null;
  created_at: Date;
  updated_at: Date;
}

export interface DbConfigTemplate {
  id: number;
  name: string;
  protocol: TemplateProtocol;
  inbound_id: number;               // 3X-UI inbound ID
  template_json: string;            // JSON with {{UUID}}, {{EMAIL}}, etc.
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface DbAuditLog {
  id: number;
  actor_id: number | null;          // user who performed action
  target_id: number | null;         // user affected
  action: AuditAction;
  details: Record<string, unknown> | null;
  created_at: Date;
}

export interface DbSetting {
  key: string;
  value: string;
  description: string | null;
  updated_at: Date;
}

// ── Service/DTO types ─────────────────────────────────────────

export interface CreateUserDto {
  telegram_id: bigint;
  username?: string;
  first_name: string;
  last_name?: string;
}

export interface CreateOrderDto {
  user_id: number;
  plan_id: number;
  payment_method_id: number;
  amount: number;
  receipt_file_id: string;
  receipt_message_id?: number;
}

export interface ReviewOrderDto {
  order_id: number;
  admin_id: number;
  approved: boolean;
  note?: string;
  template_id?: number;
}

export interface CreateSubscriptionDto {
  user_id: number;
  plan_id: number;
  order_id: number;
  panel_client_id?: string;
  panel_client_email?: string;
  panel_inbound_id?: number;
  config_link?: string;
  config_json?: string;
  traffic_total_gb?: number;
}

// ── 3X-UI API types ───────────────────────────────────────────

export interface PanelLoginResponse {
  success: boolean;
  msg: string;
}

export interface PanelInbound {
  id: number;
  userId: number;
  up: number;
  down: number;
  total: number;
  remark: string;
  enable: boolean;
  expiryTime: number;
  clientStats: PanelClientStat[];
  listen: string;
  port: number;
  protocol: string;
  settings: Record<string, any>;
  streamSettings: Record<string, any>;
  tag: string;
  sniffing: Record<string, any>;
}

export interface PanelClientStat {
  email: string;
  up: number;
  down: number;
  total: number;
  expiryTime: number;
}

export interface PanelClient {
  id: string;          // UUID
  alterId: number;
  email: string;
  limitIp: number;
  totalGB: number;
  expiryTime: number;  // Unix timestamp ms
  enable: boolean;
  tgId: string;
  subId: string;
  flow?: string;       // VLESS flow control
  security?: string;
  comment: string;
}

export interface AddClientRequest {
  id: number;           // inbound id
  settings: {
    clients: PanelClient[];
  };
}

// ── Bot session / state ───────────────────────────────────────

export interface BotSession {
  step?: string;
  selectedPlanId?: number;
  selectedPaymentMethodId?: number;
  selectedOrderId?: number;
  selectedSubscriptionId?: number;
  selectedTemplateId?: number;
  adminTarget?: number;           // target user id for admin actions
  pendingOrderForReview?: number; // order id being reviewed
  tempData?: Record<string, unknown>;
}

// ── Statistics ────────────────────────────────────────────────

export interface BotStats {
  total_users: number;
  active_users_today: number;
  active_users_week: number;
  total_orders: number;
  pending_orders: number;
  approved_orders: number;
  total_revenue: number;
  revenue_today: number;
  revenue_month: number;
  active_subscriptions: number;
  expiring_soon: number;   // expires in 3 days
}
