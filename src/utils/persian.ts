// ================================================================
// src/utils/persian.ts  – All Persian UI strings and formatters
// ================================================================
import dayjs from 'dayjs';
import type { DbPlan, DbPaymentMethod, DbOrder, DbSubscription, BotStats } from '../types';

// ── Number formatting ─────────────────────────────────────────

export function formatPrice(amount: number): string {
  return new Intl.NumberFormat('fa-IR').format(amount) + ' تومان';
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('fa-IR').format(n);
}

export function formatDate(date: Date | string): string {
  return dayjs(date).format('YYYY/MM/DD – HH:mm');
}

export function formatDateShort(date: Date | string): string {
  return dayjs(date).format('YYYY/MM/DD');
}

export function formatTraffic(gb: number | null): string {
  if (gb === null || gb === 0) return '♾ نامحدود';
  if (gb >= 1024) return formatNumber(gb / 1024) + ' TB';
  return formatNumber(gb) + ' GB';
}

export function formatDuration(days: number): string {
  if (days === 30) return '۱ ماه';
  if (days === 60) return '۲ ماه';
  if (days === 90) return '۳ ماه';
  if (days === 180) return '۶ ماه';
  if (days === 365) return '۱ سال';
  return `${formatNumber(days)} روز`;
}

// ── Status badges ─────────────────────────────────────────────

export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending: '⏳ در انتظار بررسی',
  approved: '✅ تأیید شده',
  rejected: '❌ رد شده',
  cancelled: '🚫 لغو شده',
  expired: '⌛ منقضی شده',
};

export const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  active: '🟢 فعال',
  suspended: '🟡 معلق',
  expired: '🔴 منقضی',
  cancelled: '⚫ لغو شده',
};

// ── Message builders ──────────────────────────────────────────

export const MSG = {
  // ── General ──────────────────────────────────────────────
  welcome: (firstName: string) => `
🎉 *خوش آمدید، ${firstName} عزیز!*

به ربات فروش سرویس VPN خوش آمدید.
ما بهترین و سریع‌ترین اتصال‌ها را برای شما فراهم می‌کنیم.

از منوی زیر اقدام کنید:
`,
  mainMenu: `🏠 *منوی اصلی*\n\nلطفاً یکی از گزینه‌های زیر را انتخاب کنید:`,

  loading: '⏳ در حال پردازش...',
  error: '❌ خطایی رخ داد. لطفاً دوباره تلاش کنید.',
  cancelled: '❌ عملیات لغو شد.',
  notFound: '🔍 موردی یافت نشد.',
  forbidden: '⛔ شما دسترسی به این بخش را ندارید.',
  banned: '🚫 حساب کاربری شما مسدود شده است.',

  // ── Plans ─────────────────────────────────────────────────
  plansList: `📦 *پلن‌های موجود*\n\nیکی از پلن‌های زیر را انتخاب کنید:`,

  planDetail: (plan: DbPlan) => `
📦 *${plan.name}*

${plan.description ? `📋 ${plan.description}\n` : ''}
⏱ مدت: ${formatDuration(plan.duration_days)}
📊 ترافیک: ${formatTraffic(plan.traffic_gb)}
👥 اتصال همزمان: ${formatNumber(plan.max_connections)} دستگاه
💰 قیمت: *${formatPrice(plan.price)}*

آیا می‌خواهید این پلن را خریداری کنید؟
`,

  // ── Payment ───────────────────────────────────────────────
  paymentMethodSelect: `💳 *انتخاب روش پرداخت*\n\nروش پرداخت خود را انتخاب کنید:`,

  paymentInstructions: (method: DbPaymentMethod, amount: number) => `
💳 *راهنمای پرداخت*

مبلغ: *${formatPrice(amount)}*
روش پرداخت: *${method.name}*

📋 *اطلاعات پرداخت:*
${method.description}

📝 *مراحل پرداخت:*
${method.instructions}

─────────────────────────
پس از پرداخت، فیش یا رسید خود را در اینجا ارسال کنید.
`,

  receiptRequest: `
📎 *ارسال رسید پرداخت*

لطفاً تصویر رسید پرداخت خود را ارسال کنید.

⚠️ توجه:
• تصویر باید خوانا و واضح باشد
• اطلاعات تراکنش باید مشخص باشد
• هر رسید فقط یک‌بار قابل استفاده است
`,

  receiptReceived: (orderId: number) => `
✅ *رسید شما دریافت شد*

🔢 شماره سفارش: \`#${orderId}\`

سفارش شما ثبت شد و در انتظار بررسی توسط ادمین است.
معمولاً بررسی در کمتر از ۱ ساعت انجام می‌شود.

می‌توانید وضعیت سفارش را از «پنل کاربری» پیگیری کنید.
`,

  // ── User panel ────────────────────────────────────────────
  userPanel: `👤 *پنل کاربری*\n\nاز بخش‌های زیر انتخاب کنید:`,

  subscriptionsList: `📋 *اشتراک‌های فعال*\n\n`,

  noSubscriptions: `📭 شما هیچ اشتراک فعالی ندارید.\n\nبرای خرید اشتراک جدید از منوی اصلی اقدام کنید.`,

  subscriptionDetail: (sub: DbSubscription, planName: string) => `
🌐 *اشتراک #${sub.id}*

📦 پلن: ${planName}
📊 وضعیت: ${SUBSCRIPTION_STATUS_LABEL[sub.status]}
📅 شروع: ${formatDate(sub.started_at)}
📅 انقضا: ${formatDate(sub.expires_at)}
📈 ترافیک مصرفی: ${formatTraffic(sub.traffic_used_gb)}
📊 ترافیک کل: ${formatTraffic(sub.traffic_total_gb)}
`,

  orderHistory: `📜 *تاریخچه سفارش‌ها*\n\n`,

  noOrders: `📭 شما هیچ سفارشی ثبت نکرده‌اید.`,

  orderDetail: (order: DbOrder, planName: string, methodName: string) => `
🛍 *سفارش #${order.id}*

📦 پلن: ${planName}
💳 روش پرداخت: ${methodName}
💰 مبلغ: ${formatPrice(order.amount)}
📊 وضعیت: ${ORDER_STATUS_LABEL[order.status]}
📅 تاریخ: ${formatDate(order.created_at)}
${order.admin_note ? `\n💬 یادداشت: ${order.admin_note}` : ''}
`,

  // ── Config delivery ───────────────────────────────────────
  configDelivery: (sub: DbSubscription) => `
🎉 *پیکربندی VPN شما آماده است!*

✅ پرداخت شما تأیید شد و اشتراک فعال گردید.

📅 انقضا: ${formatDate(sub.expires_at)}
📊 ترافیک: ${formatTraffic(sub.traffic_total_gb)}

پیکربندی شما در پیام بعدی ارسال می‌شود.
`,

  configLink: (link: string) => `
🔗 *لینک اتصال:*

\`${link}\`

─────────────────────────
📱 *روش استفاده:*
۱. لینک بالا را کپی کنید
۲. برنامه V2rayNG / Nekobox / Streisand را باز کنید
۳. گزینه «Import from clipboard» را انتخاب کنید
۴. اتصال را برقرار کنید

❓ در صورت مشکل با پشتیبانی تماس بگیرید.
`,

  // ── Support ───────────────────────────────────────────────
  supportMessage: `
📞 *پشتیبانی*

برای ارتباط با تیم پشتیبانی می‌توانید:
• پیام خود را اینجا ارسال کنید
• از ادمین‌های زیر کمک بگیرید

⏰ ساعات پاسخ‌گویی: ۹ صبح تا ۱۱ شب
`,

  // ── Admin panel messages ──────────────────────────────────
  adminPanel: `⚙️ *پنل مدیریت*\n\nبه پنل ادمین خوش آمدید:`,

  adminPendingOrders: (count: number) => `
📬 *سفارش‌های در انتظار بررسی*

تعداد: ${formatNumber(count)} سفارش

`,

  adminOrderReview: (order: DbOrder, planName: string, methodName: string, userName: string) => `
📋 *بررسی سفارش #${order.id}*

👤 کاربر: ${userName}
📦 پلن: ${planName}
💳 روش پرداخت: ${methodName}
💰 مبلغ: ${formatPrice(order.amount)}
📅 تاریخ ثبت: ${formatDate(order.created_at)}
`,

  adminOrderApproved: (orderId: number) => `✅ سفارش #${orderId} با موفقیت تأیید شد.`,
  adminOrderRejected: (orderId: number) => `❌ سفارش #${orderId} رد شد.`,

  adminStats: (stats: BotStats) => `
📊 *آمار کلی ربات*

👥 *کاربران:*
• کل: ${formatNumber(stats.total_users)}
• امروز: ${formatNumber(stats.active_users_today)}
• این هفته: ${formatNumber(stats.active_users_week)}

💰 *فروش:*
• کل درآمد: ${formatPrice(stats.total_revenue)}
• امروز: ${formatPrice(stats.revenue_today)}
• این ماه: ${formatPrice(stats.revenue_month)}

📦 *سفارش‌ها:*
• کل: ${formatNumber(stats.total_orders)}
• در انتظار: ${formatNumber(stats.pending_orders)}
• تأیید شده: ${formatNumber(stats.approved_orders)}

🌐 *اشتراک‌ها:*
• فعال: ${formatNumber(stats.active_subscriptions)}
• رو به انقضا (۳ روز): ${formatNumber(stats.expiring_soon)}
`,

  notifyUserApproved: (planName: string) => `
🎉 *پرداخت شما تأیید شد!*

✅ سفارش پلن «${planName}» تأیید گردید.
پیکربندی VPN شما بلافاصله ارسال می‌شود.
`,

  notifyUserRejected: (reason?: string) => `
❌ *سفارش شما رد شد*

متأسفانه سفارش شما تأیید نشد.
${reason ? `\n💬 دلیل: ${reason}` : ''}

در صورت داشتن سؤال با پشتیبانی تماس بگیرید.
`,

  expiringNotification: (sub: DbSubscription, daysLeft: number) => `
⚠️ *اشتراک رو به انقضا*

اشتراک #${sub.id} شما تا ${formatNumber(daysLeft)} روز دیگر منقضی می‌شود.
📅 تاریخ انقضا: ${formatDate(sub.expires_at)}

برای تمدید از بخش «پنل کاربری» اقدام کنید.
`,
};

// ── Button labels ─────────────────────────────────────────────

export const BTN = {
  // Navigation
  mainMenu: '🏠 منوی اصلی',
  back: '◀️ بازگشت',
  cancel: '❌ لغو',
  confirm: '✅ تأیید',
  close: '✖️ بستن',

  // Main menu
  buyVpn: '🛒 خرید VPN',
  userPanel: '👤 پنل کاربری',
  support: '📞 پشتیبانی',

  // User panel
  mySubscriptions: '🌐 اشتراک‌های من',
  orderHistory: '📜 تاریخچه سفارش‌ها',
  renewSubscription: '🔄 تمدید اشتراک',
  getConfig: '📥 دریافت پیکربندی',

  // Admin
  adminPanel: '⚙️ پنل ادمین',
  manageUsers: '👥 مدیریت کاربران',
  managePlans: '📦 مدیریت پلن‌ها',
  managePayments: '💳 روش‌های پرداخت',
  manageTemplates: '📋 قالب‌های پیکربندی',
  pendingOrders: '📬 سفارش‌های در انتظار',
  statistics: '📊 آمار و گزارش',

  // Order review
  approve: '✅ تأیید',
  reject: '❌ رد',
  approveWithTemplate: (id: number) => `✅ تأیید با قالب #${id}`,

  // Status
  active: '🟢 فعال',
  inactive: '🔴 غیرفعال',
};
