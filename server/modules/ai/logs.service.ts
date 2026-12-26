import { Inject, Injectable, Logger } from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq, sql } from 'drizzle-orm';

import {
  apiCallLog,
  appUser,
  systemErrorLog,
  usageDaily,
} from '@server/database/schema';
import { getBusinessDayRange, getBusinessDate } from '@server/common/utils/date.util';
import type {
  AdminStats,
  ApiCallLogItem,
  ApiCallLogListResponse,
  SystemErrorLogItem,
  SystemErrorLogListResponse,
} from '@shared/api.interface';

export interface ApiCallLogInput {
  userId: string | null;
  kind: 'chat' | 'image' | 'email' | 'test';
  provider: string | null;
  model: string | null;
  status: 'success' | 'failed';
  durationMs?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  errorType?: string | null;
  errorMessage?: string | null;
  estimatedCost?: number;
}

@Injectable()
export class LogsService {
  private readonly logger = new Logger(LogsService.name);

  constructor(@Inject(PG_DATABASE) private readonly db: PostgresJsDatabase) {}

  async logApiCall(input: ApiCallLogInput): Promise<void> {
    try {
      await this.db.insert(apiCallLog).values({
        userId: input.userId,
        kind: input.kind,
        provider: input.provider,
        model: input.model,
        status: input.status,
        durationMs: input.durationMs ?? null,
        promptTokens: input.promptTokens ?? null,
        completionTokens: input.completionTokens ?? null,
        totalTokens: input.totalTokens ?? null,
        errorType: input.errorType ?? null,
        errorMessage: input.errorMessage ? input.errorMessage.slice(0, 8000) : null,
        estimatedCost: String(input.estimatedCost ?? 0),
      });
    } catch (error) {
      this.logger.error(`写入 API 调用日志失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async logError(source: string, message: string, detail?: string, path?: string): Promise<void> {
    try {
      await this.db.insert(systemErrorLog).values({
        source: source.slice(0, 60),
        message: message.slice(0, 2000),
        detail: detail ? detail.slice(0, 8000) : null,
        path: path ? path.slice(0, 300) : null,
      });
    } catch (error) {
      this.logger.error(`写入系统错误日志失败: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async listApiLogs(
    pageInput?: number,
    pageSizeInput?: number,
    kind?: string,
    status?: string,
  ): Promise<ApiCallLogListResponse> {
    const page = Math.max(1, Math.floor(Number(pageInput) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(pageSizeInput) || 20)));
    const conditions = [];
    if (kind) conditions.push(eq(apiCallLog.kind, kind));
    if (status) conditions.push(eq(apiCallLog.status, status));
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await this.db
      .select()
      .from(apiCallLog)
      .where(where)
      .orderBy(desc(apiCallLog.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const totalRows = await this.db.select({ total: count() }).from(apiCallLog).where(where);
    const items: ApiCallLogItem[] = rows.map((row) => ({
      id: row.id,
      userId: row.userId ?? null,
      kind: row.kind,
      provider: row.provider ?? null,
      model: row.model ?? null,
      status: row.status,
      durationMs: row.durationMs ?? null,
      promptTokens: row.promptTokens ?? null,
      completionTokens: row.completionTokens ?? null,
      totalTokens: row.totalTokens ?? null,
      errorType: row.errorType ?? null,
      errorMessage: row.errorMessage ?? null,
      estimatedCost: Number(row.estimatedCost ?? 0),
      createdAt: row.createdAt.toISOString(),
    }));
    return { items, total: Number(totalRows[0]?.total ?? 0), page, pageSize };
  }

  async listErrorLogs(pageInput?: number, pageSizeInput?: number): Promise<SystemErrorLogListResponse> {
    const page = Math.max(1, Math.floor(Number(pageInput) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(pageSizeInput) || 20)));
    const rows = await this.db
      .select()
      .from(systemErrorLog)
      .orderBy(desc(systemErrorLog.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const totalRows = await this.db.select({ total: count() }).from(systemErrorLog);
    const items: SystemErrorLogItem[] = rows.map((row) => ({
      id: row.id,
      source: row.source,
      message: row.message,
      detail: row.detail ?? null,
      path: row.path ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
    return { items, total: Number(totalRows[0]?.total ?? 0), page, pageSize };
  }

  async getAdminStats(): Promise<AdminStats> {
    const today = getBusinessDate();
    const { start, end } = getBusinessDayRange();

    const [
      userTotalRows,
      todayUserRows,
      usageTotalRows,
      usageTodayRows,
      apiStatusRows,
      tokenRows,
      costTodayRows,
      costTotalRows,
    ] = await Promise.all([
      this.db.select({ total: count() }).from(appUser),
      this.db
        .select({ total: count() })
        .from(appUser)
        .where(sql`${appUser.createdAt} >= ${start.toISOString()} AND ${appUser.createdAt} < ${end.toISOString()}`),
      this.db
        .select({
          chat: sql<number>`coalesce(sum(${usageDaily.chatCount}), 0)::int`,
          image: sql<number>`coalesce(sum(${usageDaily.imageCount}), 0)::int`,
        })
        .from(usageDaily),
      this.db
        .select({
          chat: usageDaily.chatCount,
          image: usageDaily.imageCount,
        })
        .from(usageDaily)
        .where(eq(usageDaily.usageDate, today)),
      this.db
        .select({ status: apiCallLog.status, total: count() })
        .from(apiCallLog)
        .groupBy(apiCallLog.status),
      this.db
        .select({
          total: sql<number>`coalesce(sum(${apiCallLog.totalTokens}), 0)::bigint`,
        })
        .from(apiCallLog),
      this.db
        .select({
          total: sql<string>`coalesce(sum(${apiCallLog.estimatedCost}), 0)`,
        })
        .from(apiCallLog)
        .where(sql`${apiCallLog.createdAt} >= ${start.toISOString()} AND ${apiCallLog.createdAt} < ${end.toISOString()}`),
      this.db
        .select({
          total: sql<string>`coalesce(sum(${apiCallLog.estimatedCost}), 0)`,
        })
        .from(apiCallLog),
    ]);

    let todayChats = 0;
    let todayImages = 0;
    for (const row of usageTodayRows) {
      todayChats += row.chat;
      todayImages += row.image;
    }
    let apiSuccessCount = 0;
    let apiFailureCount = 0;
    for (const row of apiStatusRows) {
      if (row.status === 'success') apiSuccessCount += Number(row.total);
      else apiFailureCount += Number(row.total);
    }

    return {
      totalUsers: Number(userTotalRows[0]?.total ?? 0),
      todayNewUsers: Number(todayUserRows[0]?.total ?? 0),
      todayChats,
      todayImages,
      totalChats: Number(usageTotalRows[0]?.chat ?? 0),
      totalImages: Number(usageTotalRows[0]?.image ?? 0),
      apiSuccessCount,
      apiFailureCount,
      totalTokens: Number(tokenRows[0]?.total ?? 0),
      estimatedCostToday: Number(costTodayRows[0]?.total ?? 0),
      estimatedCostTotal: Number(costTotalRows[0]?.total ?? 0),
    };
  }
}
