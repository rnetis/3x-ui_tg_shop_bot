// ================================================================
// src/bot/index.ts  – Bot assembly and startup
// ================================================================
import { Bot, session, GrammyError, HttpError } from 'grammy';
import { run } from '@grammyjs/runner';
import { config } from '../config';
import { logger } from '../utils/logger';
import type { BotContext, BotSession } from './middlewares';
import {
  authMiddleware, rateLimitMiddleware, loggingMiddleware,
  errorHandler, requireAdmin, requireOwner,
} from './middlewares';
import { registerUserHandlers } from './handlers/user';
import { registerAdminHandlers } from './handlers/admin';

function createInitialSession(): BotSession {
  return {};
}

export async function createBot(): Promise<Bot<BotContext>> {
  const bot = new Bot<BotContext>(config.bot.token);

  // ── Error handling ────────────────────────────────────────
  bot.catch(async ({ ctx, error }) => {
    if (error instanceof GrammyError) {
      logger.error('[Bot] Grammy error', {
        message: error.message,
        description: error.description,
        error_code: error.error_code,
      });
    } else if (error instanceof HttpError) {
      logger.error('[Bot] HTTP error', { message: error.message });
    } else {
      await errorHandler(error, ctx);
    }
  });

  // ── Global middlewares ────────────────────────────────────
  bot.use(loggingMiddleware);

  bot.use(session({
    initial: createInitialSession,
    getSessionKey: ctx => ctx.from?.id.toString(),
  }));

  bot.use(rateLimitMiddleware);
  bot.use(authMiddleware);

  // ── Maintenance mode check ────────────────────────────────
  bot.use(async (ctx, next) => {
    const { SettingRepo } = await import('../db/repositories');
    const maintenance = await SettingRepo.get('maintenance_mode');
    if (maintenance === 'true') {
      const user = ctx.dbUser;
      if (!user || !['owner'].includes(user.role)) {
        await ctx.reply('🔧 ربات در حال حاضر در دست تعمیر است. لطفاً بعداً مراجعه کنید.');
        return;
      }
    }
    return next();
  });

  // ── Register route handlers ───────────────────────────────
  registerUserHandlers(bot);

  // Admin-only router
  const adminRouter = bot.filter(ctx => {
    const role = ctx.dbUser?.role;
    return role === 'owner' || role === 'admin' || role === 'support';
  });
  registerAdminHandlers(adminRouter as unknown as Bot<BotContext>);

  // ── Owner-only commands ───────────────────────────────────
  bot.command('broadcast', requireOwner, async ctx => {
    const text = ctx.message?.text?.replace('/broadcast ', '').trim();
    if (!text || text === '/broadcast') {
      await ctx.reply('Usage: /broadcast <message>');
      return;
    }
    const { db } = await import('../db/connection');
    const users = await db('users').where('is_banned', false).select('telegram_id');
    let sent = 0, failed = 0;
    for (const user of users) {
      try {
        await bot.api.sendMessage(Number(user.telegram_id), text, { parse_mode: 'Markdown' });
        sent++;
        await new Promise(r => setTimeout(r, 35));
      } catch { failed++; }
    }
    await ctx.reply(`📢 پیام ارسال شد.\n✅ موفق: ${sent}\n❌ ناموفق: ${failed}`);
  });

  bot.command('setadmin', requireOwner, async ctx => {
    const args = ctx.message?.text?.split(' ');
    if (!args || args.length < 2) {
      await ctx.reply('Usage: /setadmin <telegram_id>');
      return;
    }
    const { UserRepo } = await import('../db/repositories');
    const user = await UserRepo.findByTelegramId(BigInt(args[1]));
    if (!user) { await ctx.reply('کاربر یافت نشد.'); return; }
    await UserRepo.setRole(user.id, 'admin');
    await ctx.reply(`✅ کاربر ${user.first_name} به ادمین ارتقا یافت.`);
  });

  bot.command('maintenance', requireOwner, async ctx => {
    const { SettingRepo } = await import('../db/repositories');
    const current = await SettingRepo.get('maintenance_mode');
    const newVal = current === 'true' ? 'false' : 'true';
    await SettingRepo.set('maintenance_mode', newVal);
    await ctx.reply(`🔧 حالت تعمیر: ${newVal === 'true' ? '✅ فعال' : '❌ غیرفعال'}`);
  });

  return bot;
}

export async function startBot(bot: Bot<BotContext>): Promise<void> {
  if (config.bot.useWebhook && config.bot.webhookUrl) {
    logger.info('[Bot] Starting in webhook mode...');
    await bot.api.setWebhook(config.bot.webhookUrl, {
      secret_token: config.bot.webhookSecret,
      allowed_updates: ['message', 'callback_query', 'inline_query'],
    });
    logger.info(`[Bot] Webhook set to ${config.bot.webhookUrl}`);
  } else {
    logger.info('[Bot] Starting in long-polling mode...');
    await bot.api.deleteWebhook();
    const runner = run(bot);
    process.once('SIGINT', () => runner.stop());
    process.once('SIGTERM', () => runner.stop());
    logger.info('[Bot] Long-polling started ✅');
  }
}
