// ================================================================
// src/bot/middlewares/index.ts  – Grammy middlewares
// ================================================================
import { Context, NextFunction, SessionFlavor } from 'grammy';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { config } from '../../config';
import { logger } from '../../utils/logger';
import { UserRepo } from '../../db/repositories';
import { UserService } from '../../services';
import { MSG } from '../../utils/persian';
import type { DbUser, BotSession } from '../../types';

// Quick lookup of configured owner Telegram IDs
const OWNER_ID_SET = new Set(config.security.ownerIds.map(id => id.toString()));

export type { BotSession };

// ── Extended Context ──────────────────────────────────────────

export type BotContext = Context & SessionFlavor<BotSession> & {
  dbUser?: DbUser;
};

// ── Rate limiter ──────────────────────────────────────────────

const rateLimiter = new RateLimiterMemory({
  points: config.rateLimit.points,
  duration: config.rateLimit.duration,
  blockDuration: config.rateLimit.blockDuration,
});

export async function rateLimitMiddleware(ctx: BotContext, next: NextFunction): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId) return next();

  try {
    await rateLimiter.consume(userId.toString());
    return next();
  } catch {
    logger.warn('[RateLimit] User throttled', { userId });
    await ctx.reply('⚠️ درخواست‌های شما زیاد است. لطفاً کمی صبر کنید.');
  }
}

// ── Auth middleware ───────────────────────────────────────────

export async function authMiddleware(ctx: BotContext, next: NextFunction): Promise<void> {
  const tgUser = ctx.from;
  if (!tgUser) return next();

  try {
    const { user } = await UserService.getOrCreate({
      telegram_id: BigInt(tgUser.id),
      username: tgUser.username,
      first_name: tgUser.first_name,
      last_name: tgUser.last_name,
    });

    // Auto-promote configured owners. Runs whenever a user that is
    // listed in OWNER_IDS does not already have the 'owner' role –
    // this also covers the case where the owner messaged the bot
    // before bootstrap had a chance to seed an existing row.
    if (user.role !== 'owner' && OWNER_ID_SET.has(tgUser.id.toString())) {
      await UserRepo.setRole(user.id, 'owner');
      user.role = 'owner';
      logger.info('[Auth] Promoted user to owner', { userId: tgUser.id });
    }

    ctx.dbUser = user;

    if (user.is_banned) {
      await ctx.reply(MSG.banned);
      return;
    }

    return next();
  } catch (err) {
    logger.error('[Auth] Failed to authenticate user', { err, userId: tgUser.id });
    await ctx.reply(MSG.error);
  }
}

// ── Admin guard ───────────────────────────────────────────────

export function requireRole(...roles: DbUser['role'][]) {
  return async (ctx: BotContext, next: NextFunction): Promise<void> => {
    const user = ctx.dbUser;
    if (!user) {
      await ctx.reply(MSG.forbidden);
      return;
    }
    if (roles.includes(user.role)) {
      return next();
    }
    await ctx.reply(MSG.forbidden);
  };
}

export const requireAdmin = requireRole('owner', 'admin');
export const requireOwner = requireRole('owner');
export const requireSupport = requireRole('owner', 'admin', 'support');

// ── Logging middleware ────────────────────────────────────────

export async function loggingMiddleware(ctx: BotContext, next: NextFunction): Promise<void> {
  const start = Date.now();
  const userId = ctx.from?.id;
  const updateType = Object.keys(ctx.update).find(k => k !== 'update_id') ?? 'unknown';
  const text = ctx.message?.text?.substring(0, 50);
  const data = ctx.callbackQuery?.data?.substring(0, 50);

  try {
    await next();
  } finally {
    const ms = Date.now() - start;
    logger.debug('[Bot] Update processed', { userId, updateType, text, data, ms });
  }
}

// ── Error handler ─────────────────────────────────────────────

export async function errorHandler(err: unknown, ctx: BotContext): Promise<void> {
  const error = err as Error;
  const updateType = Object.keys(ctx.update).find(k => k !== 'update_id') ?? 'unknown';
  logger.error('[Bot] Unhandled error', {
    error: error.message,
    stack: error.stack,
    userId: ctx.from?.id,
    updateType,
  });

  try {
    await ctx.reply(MSG.error);
  } catch (e) {
    logger.error('[Bot] Failed to send error message', { e });
  }
}
