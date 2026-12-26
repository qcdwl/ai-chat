import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, eq, gte, sql } from 'drizzle-orm';

import { apiCallLog, usageDaily } from '@server/database/schema';
import { getBusinessDate, getBusinessDayRange } from '@server/common/utils/date.util';
import { SettingsService } from '@server/modules/settings/settings.service';
import type { UsageToday } from '@shared/api.interface';

type UsageUser = {
  id: string;
  role: string;
  dailyChatLimit: number | null;
  dailyImageLimit: number | null;
};

@Injectable()
export class UsageService {
  private activeRequests = 0;

  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settingsService: SettingsService,
  ) {}

  acquireConcurrency(limit: number, unlimited = false): () => void {
    if (unlimited) return () => {};
    const max = Math.max(1, limit || 1);
    if (this.activeRequests >= max) {
      throw new HttpException('当前使用人数较多，请稍后再试', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.activeRequests += 1;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.activeRequests = Math.max(0, this.activeRequests - 1);
      }
    };
  }

  private async checkGlobalLimits(quota: {
    globalDailyApiLimit: number;
    globalDailyCostLimit: number;
  }): Promise<void> {
    const { start, end } = getBusinessDayRange();
    const todayRange = sql`${apiCallLog.createdAt} >= ${start.toISOString()} AND ${apiCallLog.createdAt} < ${end.toISOString()}`;

    if (quota.globalDailyApiLimit > 0) {
      const rows = await this.db
        .select({ total: count() })
        .from(apiCallLog)
        .where(todayRange);
      if (Number(rows[0]?.total ?? 0) >= quota.globalDailyApiLimit) {
        throw new BadRequestException('全站今日 API 调用次数已达上限，请明天再试');
      }
    }
    if (quota.globalDailyCostLimit > 0) {
      const rows = await this.db
        .select({ total: sql<string>`coalesce(sum(${apiCallLog.estimatedCost}), 0)` })
        .from(apiCallLog)
        .where(todayRange);
      if (Number(rows[0]?.total ?? 0) >= quota.globalDailyCostLimit) {
        throw new BadRequestException('全站今日 API 成本已达上限，请明天再试');
      }
    }
  }

  private async checkModelLimit(
    userId: string,
    kind: 'chat' | 'image',
    modelKey: string,
    limit: number | undefined,
  ): Promise<void> {
    if (!limit || limit <= 0) return;
    const { start, end } = getBusinessDayRange();
    const rows = await this.db
      .select({ total: count() })
      .from(apiCallLog)
      .where(
        and(
          eq(apiCallLog.userId, userId),
          eq(apiCallLog.kind, kind),
          eq(apiCallLog.model, modelKey),
          sql`${apiCallLog.createdAt} >= ${start.toISOString()} AND ${apiCallLog.createdAt} < ${end.toISOString()}`,
        ),
      );
    if (Number(rows[0]?.total ?? 0) >= limit) {
      throw new BadRequestException(`该模型今日使用次数已达上限（${limit} 次）`);
    }
  }

  async consumeChat(user: UsageUser, modelKey: string): Promise<void> {
    const quota = await this.settingsService.getQuotaSettings();
    const isAdmin = user.role === 'admin';
    const limit = user.dailyChatLimit ?? quota.dailyChatLimit;
    if (!isAdmin) {
      if (limit <= 0) {
        throw new BadRequestException('今日问答额度已用完，请联系管理员或明天再试');
      }
      await this.checkGlobalLimits(quota);
      await this.checkModelLimit(user.id, 'chat', modelKey, quota.modelDailyLimits[modelKey]);
    }

    const today = getBusinessDate();
    const now = new Date();
    const rows = await this.db
      .insert(usageDaily)
      .values({ userId: user.id, usageDate: today, chatCount: 1 })
      .onConflictDoUpdate({
        target: [usageDaily.userId, usageDaily.usageDate],
        set: {
          chatCount: sql`${usageDaily.chatCount} + 1`,
          updatedAt: now,
        },
        setWhere: isAdmin ? undefined : sql`${usageDaily.chatCount} < ${limit}`,
      })
      .returning({ chatCount: usageDaily.chatCount });
    if (rows.length === 0) {
      throw new BadRequestException('今日问答额度已用完，请联系管理员或明天再试');
    }
  }

  async refundChat(userId: string): Promise<void> {
    const today = getBusinessDate();
    await this.db
      .update(usageDaily)
      .set({
        chatCount: sql`greatest(${usageDaily.chatCount} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(and(eq(usageDaily.userId, userId), eq(usageDaily.usageDate, today)));
  }

  async consumeImages(user: UsageUser, count: number, modelKey: string): Promise<void> {
    const quota = await this.settingsService.getQuotaSettings();
    const isAdmin = user.role === 'admin';
    const limit = user.dailyImageLimit ?? quota.dailyImageLimit;
    if (!isAdmin) {
      if (limit <= 0) {
        throw new BadRequestException('今日绘画额度已用完，请联系管理员或明天再试');
      }
      if (count > limit) {
        throw new BadRequestException(`今日剩余绘画额度不足（每日上限 ${limit} 张）`);
      }
      await this.checkGlobalLimits(quota);
      await this.checkModelLimit(user.id, 'image', modelKey, quota.modelDailyLimits[modelKey]);
    }

    const today = getBusinessDate();
    const now = new Date();
    const rows = await this.db
      .insert(usageDaily)
      .values({ userId: user.id, usageDate: today, imageCount: count })
      .onConflictDoUpdate({
        target: [usageDaily.userId, usageDaily.usageDate],
        set: {
          imageCount: sql`${usageDaily.imageCount} + ${count}`,
          updatedAt: now,
        },
        setWhere: isAdmin ? undefined : sql`${usageDaily.imageCount} + ${count} <= ${limit}`,
      })
      .returning({ imageCount: usageDaily.imageCount });
    if (rows.length === 0) {
      throw new BadRequestException('今日绘画额度已用完，请联系管理员或明天再试');
    }
  }

  async refundImages(userId: string, count: number): Promise<void> {
    const today = getBusinessDate();
    await this.db
      .update(usageDaily)
      .set({
        imageCount: sql`greatest(${usageDaily.imageCount} - ${count}, 0)`,
        updatedAt: new Date(),
      })
      .where(and(eq(usageDaily.userId, userId), eq(usageDaily.usageDate, today)));
  }

  async getUsageToday(user: UsageUser): Promise<UsageToday> {
    const [quota, site] = await Promise.all([
      this.settingsService.getQuotaSettings(),
      this.settingsService.getSiteSettings(),
    ]);
    const today = getBusinessDate();
    const rows = await this.db
      .select({ chatCount: usageDaily.chatCount, imageCount: usageDaily.imageCount })
      .from(usageDaily)
      .where(and(eq(usageDaily.userId, user.id), eq(usageDaily.usageDate, today)))
      .limit(1);
    const chatCount = rows[0]?.chatCount ?? 0;
    const imageCount = rows[0]?.imageCount ?? 0;
    const chatLimit = user.dailyChatLimit ?? quota.dailyChatLimit;
    const imageLimit = user.dailyImageLimit ?? quota.dailyImageLimit;
    return {
      date: today,
      chatCount,
      imageCount,
      chatLimit,
      imageLimit,
      chatRemaining: Math.max(0, chatLimit - chatCount),
      imageRemaining: Math.max(0, imageLimit - imageCount),
      chatEnabled: site.chatEnabled,
      imageEnabled: site.imageEnabled,
      unlimited: user.role === 'admin',
    };
  }
}
