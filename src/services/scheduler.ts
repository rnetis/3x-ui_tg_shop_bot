// ================================================================
// src/services/scheduler.ts  – Background cron jobs
// ================================================================
import cron from 'node-cron';
import { logger } from '../utils/logger';
import { SubscriptionRepo, OrderRepo, UserRepo, SettingRepo } from '../db/repositories';
import { ConfigService } from './index';

let botApiRef: import('grammy').Api | null = null;

export function initScheduler(botApi: import('grammy').Api): void {
  botApiRef = botApi;
  logger.info('[Scheduler] Initializing background jobs...');

  // ── Every hour: expire old subscriptions ─────────────────
  cron.schedule('0 * * * *', async () => {
    try {
      const expired = await SubscriptionRepo.findExpired();
      for (const sub of expired) {
        await ConfigService.expireSubscription(sub.id);
        logger.info(`[Scheduler] Expired subscription #${sub.id}`);

        // Notify user
        if (botApiRef) {
          const user = await UserRepo.findById(sub.user_id);
          if (user) {
            try {
              await botApiRef.sendMessage(
                Number(user.telegram_id),
                `⚠️ *اشتراک #${sub.id} شما منقضی شد*\n\nبرای تمدید از پنل کاربری اقدام کنید.`,
                { parse_mode: 'Markdown' },
              );
            } catch { /* user may have blocked bot */ }
          }
        }
      }
      if (expired.length > 0) {
        logger.info(`[Scheduler] Expired ${expired.length} subscription(s)`);
      }
    } catch (err) {
      logger.error('[Scheduler] Error in expire job', { err });
    }
  });

  // ── Daily at 10:00: notify expiring soon ─────────────────
  cron.schedule('0 10 * * *', async () => {
    try {
      const notifyDaysStr = await SettingRepo.get('notify_expiry_days');
      const notifyDays = parseInt(notifyDaysStr ?? '3');
      const expiring = await SubscriptionRepo.findExpiringSoon(notifyDays);

      for (const sub of expiring) {
        if (!botApiRef) break;
        const user = await UserRepo.findById(sub.user_id);
        if (!user) continue;

        const now = Date.now();
        const expiresMs = new Date(sub.expires_at).getTime();
        const daysLeft = Math.ceil((expiresMs - now) / 86_400_000);

        try {
          const { MSG } = await import('../utils/persian');
          await botApiRef.sendMessage(
            Number(user.telegram_id),
            MSG.expiringNotification(sub, daysLeft),
            { parse_mode: 'Markdown' },
          );
        } catch { /* user may have blocked bot */ }
      }

      if (expiring.length > 0) {
        logger.info(`[Scheduler] Sent ${expiring.length} expiry notification(s)`);
      }
    } catch (err) {
      logger.error('[Scheduler] Error in expiry notification job', { err });
    }
  });

  // ── Every 6 hours: auto-reject stale pending orders ──────
  cron.schedule('0 */6 * * *', async () => {
    try {
      const autoRejectHoursStr = await SettingRepo.get('auto_reject_hours');
      const autoRejectHours = parseInt(autoRejectHoursStr ?? '48');
      const cutoff = new Date(Date.now() - autoRejectHours * 3_600_000);

      const { db } = await import('../db/connection');
      const stale = await db('orders')
        .where('status', 'pending')
        .where('created_at', '<', cutoff)
        .select('id');

      for (const { id } of stale) {
        await OrderRepo.reject(id, 0, 'رد خودکار: مهلت بررسی گذشت');
        logger.info(`[Scheduler] Auto-rejected order #${id}`);
      }

      if (stale.length > 0) {
        logger.info(`[Scheduler] Auto-rejected ${stale.length} stale order(s)`);
      }
    } catch (err) {
      logger.error('[Scheduler] Error in auto-reject job', { err });
    }
  });

  // ── Every 4 hours: sync traffic stats from panel ─────────
  cron.schedule('0 */4 * * *', async () => {
    try {
      const { panelApi } = await import('../api/panel');
      const activeSubs = await SubscriptionRepo.findByUser(-1); // get by panel
      // Only sync if there are active subs
      const allSubs = await import('../db/connection').then(({ db }) =>
        db('subscriptions').where('status', 'active').whereNotNull('panel_client_id').limit(100),
      );

      for (const sub of allSubs) {
        try {
          const email = sub.panel_client_email ?? `user_${sub.user_id}_${new Date(sub.created_at).getTime()}`;
          const stat = await panelApi.getClientStat(email);
          if (stat) {
            const usedBytes = (stat.up ?? 0) + (stat.down ?? 0);
            const usedGb = usedBytes / (1024 ** 3);
            await SubscriptionRepo.updateTraffic(sub.id, usedGb);
          }
        } catch { /* individual fail OK */ }
      }
    } catch (err) {
      logger.error('[Scheduler] Error in traffic sync job', { err });
    }
  });

  logger.info('[Scheduler] All jobs scheduled ✅');
}
