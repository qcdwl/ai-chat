import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, desc, eq, ilike, inArray } from 'drizzle-orm';
import type { Response } from 'express';

import { conversation, message } from '@server/database/schema';
import { SettingsService } from '@server/modules/settings/settings.service';
import type { AuthedUser } from '@server/modules/auth/app-auth.guard';
import type {
  ChatMessageItem,
  ChatStreamEvent,
  ConversationDetail,
  ConversationItem,
  MessageRole,
  MessageStatus,
  ModelConfig,
} from '@shared/api.interface';
import { MESSAGE_ROLES, MESSAGE_STATUSES } from '@shared/api.interface';
import { ModelsService } from './models.service';
import { UpstreamService, mapUpstreamError } from './upstream.service';
import { UsageService } from './usage.service';
import { LogsService } from './logs.service';
import type { ChatDto } from './ai.dto';

type ConversationRow = typeof conversation.$inferSelect;
type MessageRow = typeof message.$inferSelect;

function normalizeStatus(value: string): MessageStatus {
  return (MESSAGE_STATUSES as readonly string[]).includes(value)
    ? (value as MessageStatus)
    : 'done';
}

@Injectable()
export class ChatService {
  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settingsService: SettingsService,
    private readonly modelsService: ModelsService,
    private readonly upstreamService: UpstreamService,
    private readonly usageService: UsageService,
    private readonly logsService: LogsService,
  ) {}

  private mapConversation(row: ConversationRow): ConversationItem {
    return {
      id: row.id,
      title: row.title,
      modelName: row.modelName ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapMessage(row: MessageRow): ChatMessageItem {
    return {
      id: row.id,
      conversationId: row.conversationId,
      role: (MESSAGE_ROLES as readonly string[]).includes(row.role)
        ? (row.role as MessageRole)
        : 'assistant',
      content: row.content,
      modelName: row.modelName ?? null,
      status: normalizeStatus(row.status),
      promptTokens: row.promptTokens ?? null,
      completionTokens: row.completionTokens ?? null,
      errorMessage: row.errorMessage ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapMessageForRead(row: MessageRow): ChatMessageItem {
    const item = this.mapMessage(row);
    if (item.status === 'streaming') {
      item.status = item.content ? 'stopped' : 'error';
      if (!item.content) item.errorMessage = item.errorMessage ?? '生成已中断，请重新生成';
    }
    return item;
  }

  private async loadMessages(conversationId: string): Promise<MessageRow[]> {
    return this.db
      .select()
      .from(message)
      .where(eq(message.conversationId, conversationId))
      .orderBy(asc(message.createdAt), asc(message.id));
  }

  async listConversations(userId: string, search?: string): Promise<ConversationItem[]> {
    const keyword = (search ?? '').trim();
    const where = keyword
      ? and(eq(conversation.userId, userId), ilike(conversation.title, `%${keyword}%`))
      : eq(conversation.userId, userId);
    const rows = await this.db
      .select()
      .from(conversation)
      .where(where)
      .orderBy(desc(conversation.updatedAt))
      .limit(200);
    return rows.map((row) => this.mapConversation(row));
  }

  async getConversationDetail(userId: string, id: string): Promise<ConversationDetail> {
    const rows = await this.db
      .select()
      .from(conversation)
      .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('对话不存在');
    const messages = await this.loadMessages(id);
    return {
      conversation: this.mapConversation(rows[0]),
      messages: messages.map((row) => this.mapMessageForRead(row)),
    };
  }

  async updateTitle(userId: string, id: string, titleInput: string): Promise<ConversationItem> {
    const title = (titleInput ?? '').trim();
    if (title.length < 1 || title.length > 100) {
      throw new BadRequestException('标题长度需为 1-100 个字符');
    }
    const rows = await this.db
      .update(conversation)
      .set({ title, updatedAt: new Date() })
      .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
      .returning();
    if (rows.length === 0) throw new NotFoundException('对话不存在');
    return this.mapConversation(rows[0]);
  }

  async deleteConversation(userId: string, id: string): Promise<{ message: string }> {
    const rows = await this.db
      .delete(conversation)
      .where(and(eq(conversation.id, id), eq(conversation.userId, userId)))
      .returning({ id: conversation.id });
    if (rows.length === 0) throw new NotFoundException('对话不存在');
    return { message: '对话已删除' };
  }

  private estimateChatCost(
    config: ModelConfig,
    promptTokens: number | null,
    completionTokens: number | null,
  ): number {
    const inputCost = ((promptTokens ?? 0) / 1_000_000) * (config.costInputPerM ?? 0);
    const outputCost = ((completionTokens ?? 0) / 1_000_000) * (config.costOutputPerM ?? 0);
    return Number((inputCost + outputCost).toFixed(6));
  }

  private writeEvent(res: Response, event: ChatStreamEvent): void {
    if (res.writableEnded || res.destroyed) return;
    res.write(`${JSON.stringify(event)}\n`);
  }

  async streamChat(user: AuthedUser, dto: ChatDto, res: Response): Promise<void> {
    const startedAt = Date.now();
    const site = await this.settingsService.getSiteSettings();
    if (site.maintenanceMode) {
      throw new BadRequestException('网站正在维护中，请稍后再试');
    }
    if (!site.chatEnabled) {
      throw new BadRequestException('AI 问答功能暂未开放');
    }
    if (!dto.modelId) throw new BadRequestException('请选择模型');
    const runtime = await this.modelsService.getRuntimeModel(dto.modelId, 'chat');
    const model = runtime.model;
    const modelName = model.displayName;
    const now = new Date();

    let conversationRow: ConversationRow;
    if (dto.conversationId) {
      const rows = await this.db
        .select()
        .from(conversation)
        .where(and(eq(conversation.id, dto.conversationId), eq(conversation.userId, user.id)))
        .limit(1);
      if (rows.length === 0) throw new NotFoundException('对话不存在');
      conversationRow = rows[0];
    } else {
      if (dto.regenerate || dto.editMessageId) {
        throw new BadRequestException('缺少对话标识');
      }
      const inserted = await this.db
        .insert(conversation)
        .values({ userId: user.id, title: '新对话', modelRef: model.id, modelName })
        .returning();
      conversationRow = inserted[0];
    }

    let title = conversationRow.title;
    let userMessage: ChatMessageItem | null = null;

    if (dto.editMessageId) {
      const rows = await this.loadMessages(conversationRow.id);
      const targetIndex = rows.findIndex(
        (row) => row.id === dto.editMessageId && row.role === 'user',
      );
      if (targetIndex < 0) throw new BadRequestException('待编辑的消息不存在');
      const content = (dto.content ?? '').trim();
      if (content.length < 1 || content.length > 8000) {
        throw new BadRequestException('问题内容需为 1-8000 个字符');
      }
      const target = rows[targetIndex];
      await this.db
        .update(message)
        .set({ content, updatedAt: now })
        .where(eq(message.id, target.id));
      const toDelete = rows.slice(targetIndex + 1).map((row) => row.id);
      if (toDelete.length > 0) {
        await this.db.delete(message).where(inArray(message.id, toDelete));
      }
      userMessage = this.mapMessage({ ...target, content });
    } else if (dto.regenerate) {
      const rows = await this.loadMessages(conversationRow.id);
      if (rows.length === 0) throw new BadRequestException('当前对话暂无可重新生成的内容');
      let lastAssistantIndex = -1;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (rows[i].role === 'assistant') {
          lastAssistantIndex = i;
          break;
        }
      }
      if (lastAssistantIndex >= 0) {
        const tail = rows.slice(lastAssistantIndex);
        if (tail.some((row) => row.role === 'user')) {
          throw new BadRequestException('请先发送问题后再重新生成');
        }
        const toDelete = tail.map((row) => row.id);
        if (toDelete.length > 0) {
          await this.db.delete(message).where(inArray(message.id, toDelete));
        }
      } else if (rows[rows.length - 1].role !== 'user') {
        throw new BadRequestException('当前对话暂无可重新生成的内容');
      }
    } else {
      const content = (dto.content ?? '').trim();
      if (content.length < 1 || content.length > 8000) {
        throw new BadRequestException('问题内容需为 1-8000 个字符');
      }
      const inserted = await this.db
        .insert(message)
        .values({
          conversationId: conversationRow.id,
          userId: user.id,
          role: 'user',
          content,
          modelRef: model.id,
          modelName,
          status: 'done',
        })
        .returning();
      userMessage = this.mapMessage(inserted[0]);
      if (!title || title === '新对话') {
        const compact = content.replace(/\s+/g, ' ').trim();
        title = compact.length > 24 ? `${compact.slice(0, 24)}…` : compact;
      }
    }

    await this.db
      .update(conversation)
      .set({ title, modelRef: model.id, modelName, updatedAt: now })
      .where(eq(conversation.id, conversationRow.id));

    const historyRows = await this.loadMessages(conversationRow.id);
    const history = historyRows
      .filter(
        (row) =>
          (row.role === 'user' || row.role === 'assistant') &&
          row.content.trim().length > 0 &&
          row.status !== 'error',
      )
      .slice(-30)
      .map((row) => ({
        role: row.role as 'user' | 'assistant',
        content: row.content,
      }));

    const quota = await this.settingsService.getQuotaSettings();
    const release = this.usageService.acquireConcurrency(
      quota.maxConcurrentRequests,
      user.role === 'admin',
    );
    try {
      await this.usageService.consumeChat(user, model.modelId);
    } catch (error) {
      release();
      throw error;
    }

    let assistantId = '';
    try {
      const assistantRows = await this.db
        .insert(message)
        .values({
          conversationId: conversationRow.id,
          userId: user.id,
          role: 'assistant',
          content: '',
          modelRef: model.id,
          modelName,
          status: 'streaming',
        })
        .returning({ id: message.id });
      assistantId = assistantRows[0].id;
    } catch (error) {
      await this.usageService.refundChat(user.id);
      release();
      throw error;
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    this.writeEvent(res, {
      type: 'meta',
      conversationId: conversationRow.id,
      title,
      userMessage,
      assistantMessageId: assistantId,
      modelName,
    });

    let content = '';
    let aborted = false;
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
        controller.abort();
      }
    });

    try {
      const result = await this.upstreamService.streamChat({
        providerType: runtime.provider.providerType as 'deepseek' | 'grsai',
        baseUrl: runtime.provider.baseUrl,
        apiKey: runtime.apiKey,
        modelId: model.modelId,
        messages: history,
        maxTokens: runtime.provider.maxTokens || 2048,
        timeoutMs: runtime.provider.timeoutMs || 60000,
        signal: controller.signal,
        onDelta: (delta: string) => {
          content += delta;
          this.writeEvent(res, { type: 'delta', content: delta });
        },
      });
      if (result.content) content = result.content;
      const finalStatus: MessageStatus = aborted ? 'stopped' : 'done';
      const promptTokens = result.promptTokens;
      const completionTokens = result.completionTokens;
      await this.db
        .update(message)
        .set({
          content,
          status: finalStatus,
          promptTokens,
          completionTokens,
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(eq(message.id, assistantId));
      await this.db
        .update(conversation)
        .set({ updatedAt: new Date() })
        .where(eq(conversation.id, conversationRow.id));
      if (finalStatus === 'stopped' && !content) {
        await this.usageService.refundChat(user.id);
      }
      const totalTokens =
        promptTokens !== null || completionTokens !== null
          ? (promptTokens ?? 0) + (completionTokens ?? 0)
          : null;
      await this.logsService.logApiCall({
        userId: user.id,
        kind: 'chat',
        provider: runtime.provider.name,
        model: model.modelId,
        status: 'success',
        durationMs: Date.now() - startedAt,
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCost: this.estimateChatCost(runtime.config, promptTokens, completionTokens),
      });
      this.writeEvent(res, {
        type: 'done',
        assistantMessageId: assistantId,
        content,
        status: finalStatus,
        promptTokens,
        completionTokens,
      });
    } catch (error) {
      const mapped = mapUpstreamError(error);
      const stopped = aborted || mapped.errorType === 'canceled';
      if (stopped) {
        await this.db
          .update(message)
          .set({ content, status: 'stopped', errorMessage: null, updatedAt: new Date() })
          .where(eq(message.id, assistantId));
        if (!content) await this.usageService.refundChat(user.id);
      } else {
        await this.db
          .update(message)
          .set({
            content,
            status: 'error',
            errorMessage: mapped.userMessage,
            updatedAt: new Date(),
          })
          .where(eq(message.id, assistantId));
        if (!content) await this.usageService.refundChat(user.id);
        await this.logsService.logError(
          'chat',
          mapped.userMessage,
          mapped.detail,
          '/api/chat/completions',
        );
      }
      await this.db
        .update(conversation)
        .set({ updatedAt: new Date() })
        .where(eq(conversation.id, conversationRow.id));
      await this.logsService.logApiCall({
        userId: user.id,
        kind: 'chat',
        provider: runtime.provider.name,
        model: model.modelId,
        status: 'failed',
        durationMs: Date.now() - startedAt,
        errorType: stopped ? 'stopped' : mapped.errorType,
        errorMessage: stopped ? '用户停止生成' : mapped.detail || mapped.userMessage,
      });
      if (stopped) {
        this.writeEvent(res, {
          type: 'done',
          assistantMessageId: assistantId,
          content,
          status: 'stopped',
          promptTokens: null,
          completionTokens: null,
        });
      } else {
        this.writeEvent(res, {
          type: 'error',
          message: mapped.userMessage,
          assistantMessageId: assistantId,
        });
      }
    } finally {
      release();
      if (!res.writableEnded && !res.destroyed) res.end();
    }
  }
}
