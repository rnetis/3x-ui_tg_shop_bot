// ================================================================
// src/bot/handlers/user.ts  – User-facing flow handlers
// ================================================================
import { Bot, InlineKeyboard } from 'grammy';
import { logger } from '../../utils/logger';
import { OrderService } from '../../services';
import {
  PlanRepo, PaymentMethodRepo, OrderRepo, SubscriptionRepo,
} from '../../db/repositories';
import {
  mainMenuKeyboard, plansKeyboard, planConfirmKeyboard,
  paymentMethodsKeyboard, userPanelKeyboard, subscriptionsKeyboard,
  subscriptionDetailKeyboard, ordersKeyboard, backKeyboard,
} from '../keyboards';
import { MSG, BTN, formatPrice } from '../../utils/persian';
import type { BotContext } from '../middlewares';

export function registerUserHandlers(bot: Bot<BotContext>): void {

  // ── /start command ────────────────────────────────────────
  bot.command('start', async ctx => {
    const user = ctx.dbUser!;
    const isAdmin = ['owner', 'admin', 'support'].includes(user.role);
    const firstName = ctx.from?.first_name ?? 'کاربر';

    await ctx.reply(MSG.welcome(firstName), {
      parse_mode: 'Markdown',
      reply_markup: mainMenuKeyboard(isAdmin),
    });
  });

  // ── Main menu ─────────────────────────────────────────────
  bot.callbackQuery('main_menu', async ctx => {
    await ctx.answerCallbackQuery();
    const user = ctx.dbUser!;
    const isAdmin = ['owner', 'admin', 'support'].includes(user.role);
    await ctx.editMessageText(MSG.mainMenu, {
      parse_mode: 'Markdown',
      reply_markup: mainMenuKeyboard(isAdmin),
    });
  });

  // ── Buy flow ──────────────────────────────────────────────
  bot.callbackQuery('buy', async ctx => {
    await ctx.answerCallbackQuery();
    const plans = await PlanRepo.findAll(true);
    if (plans.length === 0) {
      await ctx.editMessageText('❌ هیچ پلن فعالی وجود ندارد. لطفاً بعداً امتحان کنید.');
      return;
    }
    await ctx.editMessageText(MSG.plansList, {
      parse_mode: 'Markdown',
      reply_markup: plansKeyboard(plans),
    });
  });

  // Plan detail
  bot.callbackQuery(/^plan:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const planId = Number(ctx.match[1]);
    const plan = await PlanRepo.findById(planId);
    if (!plan || !plan.is_active) {
      await ctx.answerCallbackQuery('این پلن دیگر موجود نیست');
      return;
    }
    await ctx.editMessageText(MSG.planDetail(plan), {
      parse_mode: 'Markdown',
      reply_markup: planConfirmKeyboard(planId),
    });
  });

  // Confirm plan → select payment method
  bot.callbackQuery(/^confirm_plan:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const planId = Number(ctx.match[1]);
    ctx.session.selectedPlanId = planId;

    const methods = await PaymentMethodRepo.findAll(true);
    if (methods.length === 0) {
      await ctx.editMessageText('❌ هیچ روش پرداختی تنظیم نشده. لطفاً بعداً امتحان کنید.');
      return;
    }
    await ctx.editMessageText(MSG.paymentMethodSelect, {
      parse_mode: 'Markdown',
      reply_markup: paymentMethodsKeyboard(methods),
    });
  });

  // Select payment method → instructions
  bot.callbackQuery(/^payment:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const methodId = Number(ctx.match[1]);
    const planId = ctx.session.selectedPlanId;

    if (!planId) {
      await ctx.editMessageText('⚠️ لطفاً ابتدا یک پلن انتخاب کنید.', {
        reply_markup: backKeyboard('buy'),
      });
      return;
    }

    const [plan, method] = await Promise.all([
      PlanRepo.findById(planId),
      PaymentMethodRepo.findById(methodId),
    ]);

    if (!plan || !method) {
      await ctx.editMessageText(MSG.error);
      return;
    }

    ctx.session.selectedPaymentMethodId = methodId;
    ctx.session.step = 'awaiting_receipt';

    await ctx.editMessageText(MSG.paymentInstructions(method, plan.price), {
      parse_mode: 'Markdown',
      reply_markup: new InlineKeyboard().text(BTN.cancel, 'buy'),
    });
  });

  // Handle receipt photo/document upload
  bot.on(['message:photo', 'message:document'], async ctx => {
    if (ctx.session.step !== 'awaiting_receipt') return;

    const user = ctx.dbUser!;
    const planId = ctx.session.selectedPlanId;
    const methodId = ctx.session.selectedPaymentMethodId;

    if (!planId || !methodId) {
      await ctx.reply('⚠️ لطفاً از ابتدا شروع کنید.', {
        reply_markup: mainMenuKeyboard(false),
      });
      ctx.session.step = undefined;
      return;
    }

    const plan = await PlanRepo.findById(planId);
    if (!plan) {
      await ctx.reply(MSG.error);
      return;
    }

    // Get file_id
    let fileId: string;
    if (ctx.message.photo) {
      const photos = ctx.message.photo;
      fileId = photos[photos.length - 1].file_id;
    } else if (ctx.message.document) {
      fileId = ctx.message.document.file_id;
    } else {
      await ctx.reply('⚠️ لطفاً یک تصویر یا فایل ارسال کنید.');
      return;
    }

    try {
      const order = await OrderService.createOrder({
        user_id: user.id,
        plan_id: planId,
        payment_method_id: methodId,
        amount: plan.price,
        receipt_file_id: fileId,
        receipt_message_id: ctx.message.message_id,
      });

      ctx.session.step = undefined;
      ctx.session.selectedPlanId = undefined;
      ctx.session.selectedPaymentMethodId = undefined;

      await ctx.reply(MSG.receiptReceived(order.id), {
        parse_mode: 'Markdown',
        reply_markup: mainMenuKeyboard(['owner', 'admin', 'support'].includes(user.role)),
      });

    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'DUPLICATE_RECEIPT') {
        await ctx.reply('⚠️ این رسید قبلاً استفاده شده است. لطفاً رسید جدیدی ارسال کنید.');
      } else {
        logger.error('[User] Failed to create order', { err });
        await ctx.reply(MSG.error);
      }
    }
  });

  // ── User panel ────────────────────────────────────────────
  bot.callbackQuery('user_panel', async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(MSG.userPanel, {
      parse_mode: 'Markdown',
      reply_markup: userPanelKeyboard(),
    });
  });

  // My subscriptions
  bot.callbackQuery('my_subs', async ctx => {
    await ctx.answerCallbackQuery();
    const user = ctx.dbUser!;
    const subs = await SubscriptionRepo.findByUser(user.id);

    if (subs.length === 0) {
      await ctx.editMessageText(MSG.noSubscriptions, {
        reply_markup: backKeyboard('user_panel'),
      });
      return;
    }

    await ctx.editMessageText(MSG.subscriptionsList, {
      parse_mode: 'Markdown',
      reply_markup: subscriptionsKeyboard(subs),
    });
  });

  // Subscription detail
  bot.callbackQuery(/^sub:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const user = ctx.dbUser!;
    const subId = Number(ctx.match[1]);
    const sub = await SubscriptionRepo.findById(subId);

    if (!sub || sub.user_id !== user.id) {
      await ctx.answerCallbackQuery('اشتراک یافت نشد');
      return;
    }

    const plan = await PlanRepo.findById(sub.plan_id);
    await ctx.editMessageText(MSG.subscriptionDetail(sub, plan?.name ?? '—'), {
      parse_mode: 'Markdown',
      reply_markup: subscriptionDetailKeyboard(sub),
    });
  });

  // Get config
  bot.callbackQuery(/^get_config:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const user = ctx.dbUser!;
    const subId = Number(ctx.match[1]);
    const sub = await SubscriptionRepo.findById(subId);

    if (!sub || sub.user_id !== user.id) {
      await ctx.answerCallbackQuery('اشتراک یافت نشد');
      return;
    }

    if (!sub.config_link) {
      await ctx.reply('⚠️ پیکربندی برای این اشتراک در دسترس نیست. لطفاً با پشتیبانی تماس بگیرید.');
      return;
    }

    await ctx.reply(MSG.configLink(sub.config_link), {
      parse_mode: 'Markdown',
    });
  });

  // My orders
  bot.callbackQuery('my_orders', async ctx => {
    await ctx.answerCallbackQuery();
    const user = ctx.dbUser!;
    const orders = await OrderRepo.findByUser(user.id);

    if (orders.length === 0) {
      await ctx.editMessageText(MSG.noOrders, {
        reply_markup: backKeyboard('user_panel'),
      });
      return;
    }

    await ctx.editMessageText(MSG.orderHistory, {
      parse_mode: 'Markdown',
      reply_markup: ordersKeyboard(orders),
    });
  });

  // Order detail
  bot.callbackQuery(/^order:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery();
    const user = ctx.dbUser!;
    const orderId = Number(ctx.match[1]);
    const order = await OrderRepo.findById(orderId);

    if (!order || order.user_id !== user.id) {
      await ctx.answerCallbackQuery('سفارش یافت نشد');
      return;
    }

    const [plan, method] = await Promise.all([
      PlanRepo.findById(order.plan_id),
      PaymentMethodRepo.findById(order.payment_method_id),
    ]);

    await ctx.editMessageText(
      MSG.orderDetail(order, plan?.name ?? '—', method?.name ?? '—'),
      {
        parse_mode: 'Markdown',
        reply_markup: backKeyboard('my_orders'),
      },
    );
  });

  // ── Support ───────────────────────────────────────────────
  bot.callbackQuery('support', async ctx => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(MSG.supportMessage, {
      parse_mode: 'Markdown',
      reply_markup: backKeyboard('main_menu'),
    });
  });

  // Cancel
  bot.callbackQuery('cancel', async ctx => {
    await ctx.answerCallbackQuery();
    ctx.session.step = undefined;
    ctx.session.selectedPlanId = undefined;
    ctx.session.selectedPaymentMethodId = undefined;
    await ctx.editMessageText(MSG.cancelled);
  });

  // ── /menu fallback ────────────────────────────────────────
  bot.command('menu', async ctx => {
    const user = ctx.dbUser!;
    const isAdmin = ['owner', 'admin', 'support'].includes(user.role);
    await ctx.reply(MSG.mainMenu, {
      parse_mode: 'Markdown',
      reply_markup: mainMenuKeyboard(isAdmin),
    });
  });
}
