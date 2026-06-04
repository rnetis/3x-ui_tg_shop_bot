// ================================================================
// src/bot/keyboards/index.ts  – Reusable InlineKeyboard builders
// ================================================================
import { InlineKeyboard } from 'grammy';
import { BTN } from '../../utils/persian';
import type { DbPlan, DbPaymentMethod, DbOrder, DbSubscription, DbConfigTemplate } from '../../types';

// ── Main menu ─────────────────────────────────────────────────

export function mainMenuKeyboard(isAdmin = false): InlineKeyboard {
  const kb = new InlineKeyboard()
    .text(BTN.buyVpn, 'buy').row()
    .text(BTN.userPanel, 'user_panel').row()
    .text(BTN.support, 'support');

  if (isAdmin) {
    kb.row().text(BTN.adminPanel, 'admin_panel');
  }
  return kb;
}

// ── Plans ─────────────────────────────────────────────────────

export function plansKeyboard(plans: DbPlan[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const plan of plans) {
    kb.text(`📦 ${plan.name} — ${(plan.price / 1000).toFixed(0)}K`, `plan:${plan.id}`).row();
  }
  kb.text(BTN.back, 'main_menu');
  return kb;
}

export function planConfirmKeyboard(planId: number): InlineKeyboard {
  return new InlineKeyboard()
    .text(BTN.confirm, `confirm_plan:${planId}`)
    .text(BTN.cancel, 'buy');
}

// ── Payment methods ───────────────────────────────────────────

export function paymentMethodsKeyboard(methods: DbPaymentMethod[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const method of methods) {
    kb.text(`💳 ${method.name}`, `payment:${method.id}`).row();
  }
  kb.text(BTN.back, 'buy');
  return kb;
}

// ── User panel ────────────────────────────────────────────────

export function userPanelKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text(BTN.mySubscriptions, 'my_subs').row()
    .text(BTN.orderHistory, 'my_orders').row()
    .text(BTN.support, 'support').row()
    .text(BTN.back, 'main_menu');
}

export function subscriptionsKeyboard(subs: DbSubscription[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const sub of subs) {
    kb.text(`🌐 اشتراک #${sub.id}`, `sub:${sub.id}`).row();
  }
  kb.text(BTN.back, 'user_panel');
  return kb;
}

export function subscriptionDetailKeyboard(sub: DbSubscription): InlineKeyboard {
  const kb = new InlineKeyboard();
  if (sub.config_link) {
    kb.text('📥 دریافت پیکربندی', `get_config:${sub.id}`).row();
  }
  kb.text('🔄 تمدید', `renew:${sub.id}`).row();
  kb.text(BTN.back, 'my_subs');
  return kb;
}

export function ordersKeyboard(orders: DbOrder[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const order of orders) {
    kb.text(`🛍 سفارش #${order.id}`, `order:${order.id}`).row();
  }
  kb.text(BTN.back, 'user_panel');
  return kb;
}

// ── Admin panel ───────────────────────────────────────────────

export function adminPanelKeyboard(pendingCount: number): InlineKeyboard {
  const badge = pendingCount > 0 ? ` (${pendingCount})` : '';
  return new InlineKeyboard()
    .text(`📬 سفارش‌های در انتظار${badge}`, 'admin_pending').row()
    .text(BTN.statistics, 'admin_stats').row()
    .text(BTN.managePlans, 'admin_plans').row()
    .text(BTN.managePayments, 'admin_payments').row()
    .text(BTN.manageTemplates, 'admin_templates').row()
    .text(BTN.manageUsers, 'admin_users').row()
    .text(BTN.back, 'main_menu');
}

export function pendingOrdersKeyboard(orders: DbOrder[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const order of orders) {
    kb.text(`📋 سفارش #${order.id}`, `admin_order:${order.id}`).row();
  }
  kb.text(BTN.back, 'admin_panel');
  return kb;
}

export function orderReviewKeyboard(orderId: number, templates: DbConfigTemplate[]): InlineKeyboard {
  const kb = new InlineKeyboard();

  if (templates.length === 0) {
    kb.text(BTN.approve, `approve:${orderId}:0`);
  } else if (templates.length === 1) {
    kb.text(BTN.approve, `approve:${orderId}:${templates[0].id}`);
  } else {
    // Multiple templates - let admin choose
    for (const tmpl of templates) {
      kb.text(`✅ تأیید با ${tmpl.name}`, `approve:${orderId}:${tmpl.id}`).row();
    }
  }

  kb.text(BTN.reject, `reject:${orderId}`).row();
  kb.text(BTN.back, 'admin_pending');
  return kb;
}

export function adminPlansKeyboard(plans: DbPlan[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const plan of plans) {
    const status = plan.is_active ? '🟢' : '🔴';
    kb.text(`${status} ${plan.name}`, `admin_plan:${plan.id}`).row();
  }
  kb.text('➕ پلن جدید', 'admin_plan_new').row();
  kb.text(BTN.back, 'admin_panel');
  return kb;
}

export function adminPlanActionsKeyboard(planId: number, isActive: boolean): InlineKeyboard {
  return new InlineKeyboard()
    .text(isActive ? '🔴 غیرفعال کردن' : '🟢 فعال کردن', `admin_plan_toggle:${planId}`).row()
    .text('✏️ ویرایش', `admin_plan_edit:${planId}`).row()
    .text('🗑 حذف', `admin_plan_delete:${planId}`).row()
    .text(BTN.back, 'admin_plans');
}

export function adminPaymentsKeyboard(methods: DbPaymentMethod[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const m of methods) {
    const status = m.is_active ? '🟢' : '🔴';
    kb.text(`${status} ${m.name}`, `admin_pm:${m.id}`).row();
  }
  kb.text('➕ روش جدید', 'admin_pm_new').row();
  kb.text(BTN.back, 'admin_panel');
  return kb;
}

export function adminTemplatesKeyboard(templates: DbConfigTemplate[]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const t of templates) {
    const status = t.is_active ? '🟢' : '🔴';
    kb.text(`${status} ${t.name} (${t.protocol})`, `admin_tmpl:${t.id}`).row();
  }
  kb.text('➕ قالب جدید', 'admin_tmpl_new').row();
  kb.text(BTN.back, 'admin_panel');
  return kb;
}

export function confirmDeleteKeyboard(action: string): InlineKeyboard {
  return new InlineKeyboard()
    .text('✅ بله، حذف شود', action)
    .text('❌ خیر', 'admin_panel');
}

export function backKeyboard(action: string): InlineKeyboard {
  return new InlineKeyboard().text(BTN.back, action);
}

export function cancelKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text(BTN.cancel, 'cancel');
}
