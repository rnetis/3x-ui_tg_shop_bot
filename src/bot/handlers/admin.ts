// ================================================================
// src/bot/handlers/admin.ts  – Admin flow handlers
// ================================================================
import { Bot } from 'grammy';
import { logger } from '../../utils/logger';
import { OrderService, ConfigService } from '../../services';
import {
  OrderRepo, PlanRepo, PaymentMethodRepo, TemplateRepo,
  UserRepo, SubscriptionRepo, StatsRepo,
} from '../../db/repositories';
import {
  adminPanelKeyboard, pendingOrdersKeyboard, orderReviewKeyboard,
  adminPlansKeyboard, adminPlanActionsKeyboard, adminPaymentsKeyboard,
  adminTemplatesKeyboard, backKeyboard, cancelKeyboard, confirmDeleteKeyboard,
} from '../keyboards';
import { MSG, formatPrice, formatDate, formatDuration, formatTraffic } from '../../utils/persian';
import type { BotContext } from '../middlewares';
import type { DbPlan, DbPaymentMethod, DbConfigTemplate } from '../../types';

export function registerAdminHandlers(bot: Bot<BotContext>): void {

  // ── Admin panel entry ─────────────────────────────────────
  bot.callbackQuery('admin_panel', async ctx => {
    await ctx.answerCallbackQuery();
    const pendingCount = await OrderRepo.countPending();
    await ctx.editMessageText(MSG.adminPanel, {
      parse_mode: 'Markdown',
      reply_markup: adminPanelKeyboard(pendingCount),
    });
  });

  bot.command('admin', async ctx => {
    const pendingCount = await OrderRepo.countPending();
    await ctx.reply(MSG.adminPanel, {
      parse_mode: 'Markdown',
      reply_markup: adminPanelKeyboard(pendingCount),
    });
  });

  // ── Statistics ────────────────────────────────────────────
  bot.callbackQuery('admin_stats', async ctx => {
    await ctx.answerCallbackQuery();
    const stats = await StatsRepo.getStats();
    await ctx.editMessageText(MSG.adminStats(stats), {
      parse_mode: 'Markdown',
      reply_markup: backKeyboard('admin_panel'),
    });
  });

  // ── Pending orders ────────────────────────────────────────
  bot.callbackQuery('admin_pending', async ctx => {
    await ctx.answerCallbackQuery();
    const orders = await OrderRepo.findPending();
    const count = orders.length;

    if (count === 0) {
      await ctx.editMessageText('📭 هیچ سفارش در انتظاری وجود ندارد.', {
        reply_markup: backKeyboard('admin_panel'),
      });
      return;
    }

    await ctx.editMessageText(MSG.adminPendingOrders(count), {
      parse_mode: 'Markdown',
      reply_markup: pendingOrdersKeyboard(orders),
    });
  });

  // Order review detail
  bot.callbackQuery(/^admin_order:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const orderId = Number(ctx.match[1]);
    const order = await OrderRepo.findById(orderId);

    if (!order || order.status !== 'pending') {
      await ctx.editMessageText('این سفارش دیگر در انتظار بررسی نیست.', {
        reply_markup: backKeyboard('admin_pending'),
      });
      return;
    }

    const [plan, method, user] = await Promise.all([
      PlanRepo.findById(order.plan_id),
      PaymentMethodRepo.findById(order.payment_method_id),
      UserRepo.findById(order.user_id),
    ]);

    const userName = user
      ? `${user.first_name}${user.last_name ? ' ' + user.last_name : ''}${user.username ? ' (@' + user.username + ')' : ''}`
      : '—';

    // Show receipt
    if (order.receipt_file_id) {
      try {
        await ctx.replyWithPhoto(order.receipt_file_id, {
          caption: `🧾 رسید پرداخت | سفارش #${orderId}`,
        });
      } catch (e) {
        logger.warn('[Admin] Failed to send receipt photo', { orderId, e });
      }
    }

    const templates = await TemplateRepo.findAll(true);
    await ctx.reply(
      MSG.adminOrderReview(order, plan?.name ?? '—', method?.name ?? '—', userName),
      {
        parse_mode: 'Markdown',
        reply_markup: orderReviewKeyboard(orderId, templates),
      },
    );
  });

  // Approve order
  bot.callbackQuery(/^approve:(\d+):(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery('⏳ در حال پردازش...');
    const orderId = Number(ctx.match[1]);
    const templateId = Number(ctx.match[2]);
    const admin = ctx.dbUser!;

    try {
      const { subscription } = await OrderService.approveOrder({
        order_id: orderId,
        admin_id: admin.id,
        approved: true,
        template_id: templateId || undefined,
      });

      await ctx.editMessageText(MSG.adminOrderApproved(orderId), { parse_mode: 'Markdown' });

      // Notify user
      const order = await OrderRepo.findById(orderId);
      if (order) {
        const user = await UserRepo.findById(order.user_id);
        const plan = await PlanRepo.findById(order.plan_id);
        if (user) {
          try {
            await ctx.api.sendMessage(
              Number(user.telegram_id),
              MSG.notifyUserApproved(plan?.name ?? '—'),
              { parse_mode: 'Markdown' },
            );

            // Send config if available
            if (subscription.config_link) {
              await ctx.api.sendMessage(
                Number(user.telegram_id),
                MSG.configDelivery(subscription),
                { parse_mode: 'Markdown' },
              );
              await ctx.api.sendMessage(
                Number(user.telegram_id),
                MSG.configLink(subscription.config_link),
                { parse_mode: 'Markdown' },
              );
            }
          } catch (e) {
            logger.warn('[Admin] Failed to notify user', { userId: user.id, e });
          }
        }
      }
    } catch (err) {
      logger.error('[Admin] Failed to approve order', { orderId, err });
      await ctx.reply(`❌ خطا در تأیید سفارش: ${(err as Error).message}`);
    }
  });

  // Reject order – ask for reason
  bot.callbackQuery(/^reject:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const orderId = Number(ctx.match[1]);
    ctx.session.step = 'admin_reject_reason';
    ctx.session.pendingOrderForReview = orderId;

    await ctx.reply(
      `❌ *رد سفارش #${orderId}*\n\nدلیل رد را بنویسید (یا /skip برای رد بدون دلیل):`,
      { parse_mode: 'Markdown', reply_markup: cancelKeyboard() },
    );
  });

  // Handle rejection reason text
  bot.on('message:text', async (ctx, next) => {
    if (ctx.session.step !== 'admin_reject_reason') return next();
    const admin = ctx.dbUser!;
    const orderId = ctx.session.pendingOrderForReview;
    if (!orderId) return next();

    const reason = ctx.message.text === '/skip' ? undefined : ctx.message.text;
    ctx.session.step = undefined;
    ctx.session.pendingOrderForReview = undefined;

    try {
      await OrderService.rejectOrder({
        order_id: orderId,
        admin_id: admin.id,
        approved: false,
        note: reason,
      });

      await ctx.reply(MSG.adminOrderRejected(orderId), { parse_mode: 'Markdown' });

      // Notify user
      const order = await OrderRepo.findById(orderId);
      if (order) {
        const user = await UserRepo.findById(order.user_id);
        if (user) {
          try {
            await ctx.api.sendMessage(
              Number(user.telegram_id),
              MSG.notifyUserRejected(reason),
              { parse_mode: 'Markdown' },
            );
          } catch (e) {
            logger.warn('[Admin] Failed to notify user of rejection', { userId: user.id, e });
          }
        }
      }
    } catch (err) {
      logger.error('[Admin] Failed to reject order', { orderId, err });
      await ctx.reply(`❌ خطا: ${(err as Error).message}`);
    }
  });

  // ── Manage Plans ──────────────────────────────────────────
  bot.callbackQuery('admin_plans', async ctx => {
    await ctx.answerCallbackQuery();
    const plans = await PlanRepo.findAll(false);
    await ctx.editMessageText('📦 *مدیریت پلن‌ها*', {
      parse_mode: 'Markdown',
      reply_markup: adminPlansKeyboard(plans),
    });
  });

  bot.callbackQuery(/^admin_plan:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const plan = await PlanRepo.findById(Number(ctx.match[1]));
    if (!plan) return;

    await ctx.editMessageText(
      `📦 *${plan.name}*\n\n` +
      `⏱ مدت: ${formatDuration(plan.duration_days)}\n` +
      `📊 ترافیک: ${formatTraffic(plan.traffic_gb)}\n` +
      `👥 اتصال: ${plan.max_connections}\n` +
      `💰 قیمت: ${formatPrice(plan.price)}\n` +
      `🔘 وضعیت: ${plan.is_active ? '🟢 فعال' : '🔴 غیرفعال'}`,
      {
        parse_mode: 'Markdown',
        reply_markup: adminPlanActionsKeyboard(plan.id, plan.is_active),
      },
    );
  });

  bot.callbackQuery(/^admin_plan_toggle:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const plan = await PlanRepo.findById(Number(ctx.match[1]));
    if (!plan) return;
    await PlanRepo.update(plan.id, { is_active: !plan.is_active });
    await ctx.editMessageText(`✅ پلن «${plan.name}» ${!plan.is_active ? 'فعال' : 'غیرفعال'} شد.`, {
      reply_markup: backKeyboard('admin_plans'),
    });
  });

  // New plan wizard
  bot.callbackQuery('admin_plan_new', async ctx => {
    await ctx.answerCallbackQuery();
    ctx.session.step = 'admin_plan_name';
    ctx.session.tempData = {};
    await ctx.reply(
      '📦 *افزودن پلن جدید*\n\nنام پلن را وارد کنید:',
      { parse_mode: 'Markdown', reply_markup: cancelKeyboard() },
    );
  });

  // Delete plan
  bot.callbackQuery(/^admin_plan_delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const planId = Number(ctx.match[1]);
    await ctx.editMessageText('آیا مطمئنید؟ این عملیات غیرقابل بازگشت است.', {
      reply_markup: confirmDeleteKeyboard(`confirm_plan_delete:${planId}`),
    });
  });

  bot.callbackQuery(/^confirm_plan_delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await PlanRepo.delete(Number(ctx.match[1]));
    await ctx.editMessageText('🗑 پلن حذف شد.', { reply_markup: backKeyboard('admin_plans') });
  });

  // ── Manage Payment Methods ────────────────────────────────
  bot.callbackQuery('admin_payments', async ctx => {
    await ctx.answerCallbackQuery();
    const methods = await PaymentMethodRepo.findAll(false);
    await ctx.editMessageText('💳 *مدیریت روش‌های پرداخت*', {
      parse_mode: 'Markdown',
      reply_markup: adminPaymentsKeyboard(methods),
    });
  });

  bot.callbackQuery(/^admin_pm:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const pm = await PaymentMethodRepo.findById(Number(ctx.match[1]));
    if (!pm) return;
    await ctx.editMessageText(
      `💳 *${pm.name}*\n\n📋 ${pm.description}\n\n📝 ${pm.instructions}\n\n🔘 ${pm.is_active ? '🟢 فعال' : '🔴 غیرفعال'}`,
      {
        parse_mode: 'Markdown',
        reply_markup: new (await import('grammy')).InlineKeyboard()
          .text(pm.is_active ? '🔴 غیرفعال' : '🟢 فعال', `admin_pm_toggle:${pm.id}`).row()
          .text('🗑 حذف', `admin_pm_delete:${pm.id}`).row()
          .text('◀️ بازگشت', 'admin_payments'),
      },
    );
  });

  bot.callbackQuery(/^admin_pm_toggle:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const pm = await PaymentMethodRepo.findById(Number(ctx.match[1]));
    if (!pm) return;
    await PaymentMethodRepo.update(pm.id, { is_active: !pm.is_active });
    await ctx.editMessageText(`✅ روش پرداخت «${pm.name}» ${!pm.is_active ? 'فعال' : 'غیرفعال'} شد.`, {
      reply_markup: backKeyboard('admin_payments'),
    });
  });

  bot.callbackQuery('admin_pm_new', async ctx => {
    await ctx.answerCallbackQuery();
    ctx.session.step = 'admin_pm_name';
    ctx.session.tempData = {};
    await ctx.reply('💳 *افزودن روش پرداخت جدید*\n\nنام روش پرداخت را وارد کنید:', {
      parse_mode: 'Markdown',
      reply_markup: cancelKeyboard(),
    });
  });

  bot.callbackQuery(/^admin_pm_delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const pmId = Number(ctx.match[1]);
    await ctx.editMessageText('آیا مطمئنید؟', {
      reply_markup: confirmDeleteKeyboard(`confirm_pm_delete:${pmId}`),
    });
  });

  bot.callbackQuery(/^confirm_pm_delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await PaymentMethodRepo.delete(Number(ctx.match[1]));
    await ctx.editMessageText('🗑 روش پرداخت حذف شد.', { reply_markup: backKeyboard('admin_payments') });
  });

  // ── Manage Templates ──────────────────────────────────────
  bot.callbackQuery('admin_templates', async ctx => {
    await ctx.answerCallbackQuery();
    const templates = await TemplateRepo.findAll();
    await ctx.editMessageText('📋 *مدیریت قالب‌های پیکربندی*', {
      parse_mode: 'Markdown',
      reply_markup: adminTemplatesKeyboard(templates),
    });
  });

  bot.callbackQuery(/^admin_tmpl:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const tmpl = await TemplateRepo.findById(Number(ctx.match[1]));
    if (!tmpl) return;
    const { InlineKeyboard } = await import('grammy');
    await ctx.editMessageText(
      `📋 *${tmpl.name}*\n\n🔗 پروتکل: ${tmpl.protocol}\n🆔 Inbound ID: ${tmpl.inbound_id}\n🔘 ${tmpl.is_active ? '🟢 فعال' : '🔴 غیرفعال'}`,
      {
        parse_mode: 'Markdown',
        reply_markup: new InlineKeyboard()
          .text(tmpl.is_active ? '🔴 غیرفعال' : '🟢 فعال', `admin_tmpl_toggle:${tmpl.id}`).row()
          .text('🗑 حذف', `admin_tmpl_delete:${tmpl.id}`).row()
          .text('◀️ بازگشت', 'admin_templates'),
      },
    );
  });

  bot.callbackQuery(/^admin_tmpl_toggle:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const tmpl = await TemplateRepo.findById(Number(ctx.match[1]));
    if (!tmpl) return;
    await TemplateRepo.update(tmpl.id, { is_active: !tmpl.is_active });
    await ctx.editMessageText(`✅ قالب «${tmpl.name}» ${!tmpl.is_active ? 'فعال' : 'غیرفعال'} شد.`, {
      reply_markup: backKeyboard('admin_templates'),
    });
  });

  bot.callbackQuery('admin_tmpl_new', async ctx => {
    await ctx.answerCallbackQuery();
    ctx.session.step = 'admin_tmpl_name';
    ctx.session.tempData = {};
    await ctx.reply(
      '📋 *افزودن قالب پیکربندی جدید*\n\nنام قالب را وارد کنید:',
      { parse_mode: 'Markdown', reply_markup: cancelKeyboard() },
    );
  });

  bot.callbackQuery(/^admin_tmpl_delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const tmplId = Number(ctx.match[1]);
    await ctx.editMessageText('آیا مطمئنید؟', {
      reply_markup: confirmDeleteKeyboard(`confirm_tmpl_delete:${tmplId}`),
    });
  });

  bot.callbackQuery(/^confirm_tmpl_delete:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await TemplateRepo.delete(Number(ctx.match[1]));
    await ctx.editMessageText('🗑 قالب حذف شد.', { reply_markup: backKeyboard('admin_templates') });
  });

  // ── Manage Users ──────────────────────────────────────────
  bot.callbackQuery('admin_users', async ctx => {
    await ctx.answerCallbackQuery();
    ctx.session.step = 'admin_user_search';
    await ctx.reply(
      '👥 *مدیریت کاربران*\n\nیوزرنیم، نام، یا شناسه کاربر را جستجو کنید:',
      { parse_mode: 'Markdown', reply_markup: backKeyboard('admin_panel') },
    );
  });

  // ── Wizard text handler ───────────────────────────────────
  bot.on('message:text', async (ctx, next) => {
    const step = ctx.session.step;
    if (!step?.startsWith('admin_')) return next();

    const text = ctx.message.text;
    if (text === '/cancel') {
      ctx.session.step = undefined;
      ctx.session.tempData = {};
      await ctx.reply(MSG.cancelled);
      return;
    }

    const temp = ctx.session.tempData as Record<string, unknown>;

    // ── Plan wizard ───────────────────────────────────────
    if (step === 'admin_plan_name') {
      temp.name = text;
      ctx.session.step = 'admin_plan_price';
      await ctx.reply('💰 قیمت پلن را به تومان وارد کنید (مثال: 150000):', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_plan_price') {
      const price = parseInt(text.replace(/,/g, ''));
      if (isNaN(price) || price <= 0) { await ctx.reply('⚠️ عدد صحیح وارد کنید:'); return; }
      temp.price = price;
      ctx.session.step = 'admin_plan_duration';
      await ctx.reply('⏱ مدت اشتراک را به روز وارد کنید (مثال: 30):', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_plan_duration') {
      const days = parseInt(text);
      if (isNaN(days) || days <= 0) { await ctx.reply('⚠️ عدد صحیح وارد کنید:'); return; }
      temp.duration_days = days;
      ctx.session.step = 'admin_plan_traffic';
      await ctx.reply('📊 حجم ترافیک را به GB وارد کنید (0 = نامحدود):', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_plan_traffic') {
      const gb = parseFloat(text);
      if (isNaN(gb) || gb < 0) { await ctx.reply('⚠️ عدد معتبر وارد کنید:'); return; }
      temp.traffic_gb = gb === 0 ? null : gb;
      ctx.session.step = 'admin_plan_connections';
      await ctx.reply('👥 حداکثر تعداد اتصال همزمان:', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_plan_connections') {
      const limit = parseInt(text);
      if (isNaN(limit) || limit <= 0) { await ctx.reply('⚠️ عدد صحیح وارد کنید:'); return; }
      temp.max_connections = limit;
      ctx.session.step = 'admin_plan_desc';
      await ctx.reply('📝 توضیحات پلن را وارد کنید (یا /skip):', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_plan_desc') {
      temp.description = text === '/skip' ? null : text;
      ctx.session.step = undefined;

      await PlanRepo.create({
        name: temp.name as string,
        price: temp.price as number,
        duration_days: temp.duration_days as number,
        traffic_gb: temp.traffic_gb as number | null,
        max_connections: temp.max_connections as number,
        description: temp.description as string | null,
        is_active: true,
        sort_order: 0,
      });
      ctx.session.tempData = {};
      await ctx.reply(`✅ پلن «${temp.name}» با موفقیت ایجاد شد!`, { reply_markup: backKeyboard('admin_plans') });
    }

    // ── Payment method wizard ─────────────────────────────
    else if (step === 'admin_pm_name') {
      temp.name = text;
      ctx.session.step = 'admin_pm_desc';
      await ctx.reply('📋 اطلاعات پرداخت (مثلاً شماره کارت) را وارد کنید:', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_pm_desc') {
      temp.description = text;
      ctx.session.step = 'admin_pm_instructions';
      await ctx.reply('📝 راهنمای مرحله‌به‌مرحله پرداخت را وارد کنید:', { reply_markup: cancelKeyboard() });
    } else if (step === 'admin_pm_instructions') {
      temp.instructions = text;
      ctx.session.step = undefined;
      await PaymentMethodRepo.create({
        name: temp.name as string,
        description: temp.description as string,
        instructions: temp.instructions as string,
        type: 'custom',
        is_active: true,
        sort_order: 0,
      });
      ctx.session.tempData = {};
      await ctx.reply(`✅ روش پرداخت «${temp.name}» ایجاد شد!`, { reply_markup: backKeyboard('admin_payments') });
    }

    // ── Template wizard ───────────────────────────────────
    else if (step === 'admin_tmpl_name') {
      temp.name = text;
      ctx.session.step = 'admin_tmpl_protocol';
      const { InlineKeyboard } = await import('grammy');
      await ctx.reply('🔗 پروتکل را انتخاب کنید:', {
        reply_markup: new InlineKeyboard()
          .text('VLESS', 'set_proto:vless')
          .text('VMess', 'set_proto:vmess')
          .row()
          .text('Trojan', 'set_proto:trojan')
          .text('SS', 'set_proto:shadowsocks'),
      });
    } else if (step === 'admin_tmpl_inbound') {
      const inboundId = parseInt(text);
      if (isNaN(inboundId)) { await ctx.reply('⚠️ شناسه عددی وارد کنید:'); return; }
      temp.inbound_id = inboundId;
      ctx.session.step = 'admin_tmpl_json';
      await ctx.reply(
        '📄 JSON قالب را ارسال کنید.\n\nمتغیرهای مجاز:\n`{{UUID}}` `{{EMAIL}}` `{{USER_ID}}` `{{ORDER_ID}}`',
        { parse_mode: 'Markdown', reply_markup: cancelKeyboard() },
      );
    } else if (step === 'admin_tmpl_json') {
      try {
        JSON.parse(text);  // Validate JSON
        temp.template_json = text;
        ctx.session.step = undefined;
        await TemplateRepo.create({
          name: temp.name as string,
          protocol: temp.protocol as DbConfigTemplate['protocol'],
          inbound_id: temp.inbound_id as number,
          template_json: temp.template_json as string,
          is_active: true,
        });
        ctx.session.tempData = {};
        await ctx.reply(`✅ قالب «${temp.name}» ایجاد شد!`, { reply_markup: backKeyboard('admin_templates') });
      } catch {
        await ctx.reply('⚠️ JSON نامعتبر است. دوباره ارسال کنید:');
      }
    }

    // ── User search ───────────────────────────────────────
    else if (step === 'admin_user_search') {
      const users = await UserRepo.search(text);
      if (users.length === 0) {
        await ctx.reply('🔍 کاربری یافت نشد.');
        return;
      }
      const { InlineKeyboard } = await import('grammy');
      const kb = new InlineKeyboard();
      for (const u of users) {
        const label = `${u.first_name}${u.username ? ' @' + u.username : ''} (#${u.id})`;
        kb.text(label, `admin_userinfo:${u.id}`).row();
      }
      await ctx.reply('نتایج:', { reply_markup: kb });
    }
  });

  // Protocol selection callback for template wizard
  bot.callbackQuery(/^set_proto:(.+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    ctx.session.tempData = ctx.session.tempData ?? {};
    (ctx.session.tempData as Record<string, unknown>).protocol = ctx.match[1];
    ctx.session.step = 'admin_tmpl_inbound';
    await ctx.reply('🆔 شناسه Inbound در پنل 3X-UI را وارد کنید:');
  });

  // User info
  bot.callbackQuery(/^admin_userinfo:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const user = await UserRepo.findById(Number(ctx.match[1]));
    if (!user) return;
    const subs = await SubscriptionRepo.findByUser(user.id);
    const { InlineKeyboard } = await import('grammy');
    const text =
      `👤 *کاربر #${user.id}*\n\n` +
      `نام: ${user.first_name}${user.last_name ? ' ' + user.last_name : ''}\n` +
      `یوزرنیم: ${user.username ? '@' + user.username : '—'}\n` +
      `نقش: ${user.role}\n` +
      `وضعیت: ${user.is_banned ? '🚫 مسدود' : '✅ فعال'}\n` +
      `اشتراک فعال: ${subs.length}\n` +
      `تاریخ ثبت: ${formatDate(user.created_at)}`;

    const kb = new InlineKeyboard();
    if (user.is_banned) {
      kb.text('✅ رفع مسدودیت', `admin_unban:${user.id}`).row();
    } else {
      kb.text('🚫 مسدود کردن', `admin_ban:${user.id}`).row();
    }
    if (user.role === 'user') {
      kb.text('⬆️ ارتقا به ادمین', `admin_promote:${user.id}`).row();
    } else if (user.role === 'admin') {
      kb.text('⬇️ کاهش به کاربر', `admin_demote:${user.id}`).row();
    }
    kb.text('◀️ بازگشت', 'admin_users');

    await ctx.reply(text, { parse_mode: 'Markdown', reply_markup: kb });
  });

  bot.callbackQuery(/^admin_ban:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await UserRepo.setBan(Number(ctx.match[1]), true, 'مسدود توسط ادمین');
    await ctx.editMessageText('🚫 کاربر مسدود شد.', { reply_markup: backKeyboard('admin_users') });
  });

  bot.callbackQuery(/^admin_unban:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await UserRepo.setBan(Number(ctx.match[1]), false);
    await ctx.editMessageText('✅ مسدودیت رفع شد.', { reply_markup: backKeyboard('admin_users') });
  });

  bot.callbackQuery(/^admin_promote:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await UserRepo.setRole(Number(ctx.match[1]), 'admin');
    await ctx.editMessageText('✅ نقش کاربر به ادمین ارتقا یافت.', { reply_markup: backKeyboard('admin_users') });
  });

  bot.callbackQuery(/^admin_demote:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    await UserRepo.setRole(Number(ctx.match[1]), 'user');
    await ctx.editMessageText('✅ نقش کاربر کاهش یافت.', { reply_markup: backKeyboard('admin_users') });
  });
}
