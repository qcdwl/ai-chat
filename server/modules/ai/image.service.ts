import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FileService,
  PG_DATABASE,
  RequestContextService,
  type PostgresJsDatabase,
  type RequestContextState,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, count, desc, eq } from 'drizzle-orm';
import axios from 'axios';

import { artwork, imageTask } from '@server/database/schema';
import { probeImageDimensions } from '@server/common/utils/image-dimension.util';
import { SettingsService } from '@server/modules/settings/settings.service';
import type { AuthedUser } from '@server/modules/auth/app-auth.guard';
import type {
  ArtworkItem,
  ArtworkListResponse,
  ImageTaskItem,
  ImageTaskResult,
  TaskStatus,
} from '@shared/api.interface';
import { TASK_STATUSES } from '@shared/api.interface';
import { ModelsService } from './models.service';
import { UpstreamError, UpstreamService, mapUpstreamError } from './upstream.service';
import { UsageService } from './usage.service';
import { LogsService } from './logs.service';
import type { GenerateImageDto } from './ai.dto';

type ImageTaskRow = typeof imageTask.$inferSelect;
type ArtworkRow = typeof artwork.$inferSelect;

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function parseResults(value: unknown): ImageTaskResult[] {
  if (!Array.isArray(value)) return [];
  const results: ImageTaskResult[] = [];
  for (const item of value) {
    if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (typeof obj.url === 'string' && obj.url) {
        results.push({
          url: obj.url,
          filePath: typeof obj.filePath === 'string' ? obj.filePath : undefined,
          width: typeof obj.width === 'number' ? obj.width : undefined,
          height: typeof obj.height === 'number' ? obj.height : undefined,
        });
      }
    }
  }
  return results;
}

function normalizeTaskStatus(value: string): TaskStatus {
  return (TASK_STATUSES as readonly string[]).includes(value)
    ? (value as TaskStatus)
    : 'pending';
}

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);

  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settingsService: SettingsService,
    private readonly modelsService: ModelsService,
    private readonly upstreamService: UpstreamService,
    private readonly usageService: UsageService,
    private readonly logsService: LogsService,
    private readonly fileService: FileService,
    private readonly requestContextService: RequestContextService,
  ) {}

  private mapTask(row: ImageTaskRow): ImageTaskItem {
    return {
      id: row.id,
      prompt: row.prompt,
      modelName: row.modelName ?? null,
      aspectRatio: row.aspectRatio ?? null,
      imageSize: row.imageSize ?? null,
      count: row.count,
      refUrls: parseStringArray(row.refUrls),
      status: normalizeTaskStatus(row.status),
      progress: row.progress ?? null,
      results: parseResults(row.results),
      errorMessage: row.errorMessage ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapArtwork(row: ArtworkRow): ArtworkItem {
    return {
      id: row.id,
      prompt: row.prompt,
      modelName: row.modelName ?? null,
      aspectRatio: row.aspectRatio ?? null,
      imageSize: row.imageSize ?? null,
      refUrls: parseStringArray(row.refUrls),
      imageUrl: row.imageUrl,
      filePath: row.filePath ?? null,
      imageWidth: row.imageWidth ?? null,
      imageHeight: row.imageHeight ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async generate(user: AuthedUser, dto: GenerateImageDto): Promise<ImageTaskItem> {
    const site = await this.settingsService.getSiteSettings();
    if (site.maintenanceMode) throw new BadRequestException('网站正在维护中，请稍后再试');
    if (!site.imageEnabled) throw new BadRequestException('AI 绘画功能暂未开放');

    const prompt = (dto.prompt ?? '').trim();
    if (prompt.length < 1 || prompt.length > 2000) {
      throw new BadRequestException('绘画提示词需为 1-2000 个字符');
    }
    if (!dto.modelId) throw new BadRequestException('请选择绘画模型');
    const runtime = await this.modelsService.getRuntimeModel(dto.modelId, 'image');
    const model = runtime.model;
    const config = runtime.config;

    const countValue = Math.floor(Number(dto.count) || 1);
    if (countValue < 1 || countValue > 4) {
      throw new BadRequestException('生成数量需在 1-4 之间');
    }

    const ratios = config.ratios ?? [];
    const sizes = config.imageSizes ?? [];
    let aspectRatio: string | null = dto.aspectRatio?.trim() || ratios[0] || '1:1';
    if (aspectRatio === 'auto') {
      if (!config.supportsAuto) throw new BadRequestException('当前模型不支持 auto 比例');
    } else if (ratios.length > 0 && !ratios.includes(aspectRatio)) {
      throw new BadRequestException('当前模型不支持所选图片比例');
    }
    let imageSize: string | null = dto.imageSize?.trim() || sizes[0] || null;
    if (imageSize && sizes.length > 0 && !sizes.includes(imageSize)) {
      throw new BadRequestException('当前模型不支持所选图片尺寸');
    }

    const refUrls = Array.isArray(dto.refUrls)
      ? dto.refUrls.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean)
      : [];
    const maxRefImages = config.maxRefImages ?? 0;
    if (refUrls.length > maxRefImages) {
      throw new BadRequestException(`当前模型最多支持 ${maxRefImages} 张参考图`);
    }
    for (const url of refUrls) {
      if (!/^https?:\/\/\S+$/i.test(url) || url.length > 1500) {
        throw new BadRequestException('参考图地址不合法');
      }
    }

    const quota = await this.settingsService.getQuotaSettings();
    const release = this.usageService.acquireConcurrency(
      quota.maxConcurrentRequests,
      user.role === 'admin',
    );
    let inserted: ImageTaskRow;
    try {
      await this.usageService.consumeImages(user, countValue, model.modelId);
      const rows = await this.db
        .insert(imageTask)
        .values({
          userId: user.id,
          modelRef: model.id,
          modelName: model.displayName,
          prompt,
          aspectRatio,
          imageSize,
          count: countValue,
          refUrls,
          status: 'pending',
          progress: 0,
        })
        .returning();
      inserted = rows[0];
    } catch (error) {
      release();
      throw error;
    }

    const requestContext = this.requestContextService.getContext();
    void this.runTask(inserted.id, release, requestContext);
    return this.mapTask(inserted);
  }

  private async persistImage(url: string, index: number): Promise<ImageTaskResult> {
    try {
      const response = await axios.get<ArrayBuffer>(url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        maxContentLength: 30 * 1024 * 1024,
        maxBodyLength: 30 * 1024 * 1024,
      });
      const contentTypeHeader = String(response.headers['content-type'] ?? 'image/png');
      const contentType = contentTypeHeader.split(';')[0].trim() || 'image/png';
      if (!contentType.startsWith('image/')) {
        throw new Error(`返回内容不是图片：${contentType}`);
      }
      const buffer = Buffer.from(response.data);
      if (buffer.length === 0) throw new Error('图片内容为空');
      const dimensions = probeImageDimensions(buffer);
      const ext = contentType.includes('jpeg')
        ? 'jpg'
        : contentType.includes('webp')
          ? 'webp'
          : contentType.includes('gif')
            ? 'gif'
            : 'png';
      const meta = await this.fileService.upload(buffer, {
        fileName: `artwork-${Date.now()}-${index}.${ext}`,
        contentType,
        cacheControl: 'public, max-age=31536000',
      });
      return {
        url: meta.downloadURL,
        filePath: meta.filePath,
        width: dimensions?.width,
        height: dimensions?.height,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`持久化生成图片失败: ${message}`);
      await this.logsService.logError('image_persist', '生成图片持久化失败，已保留临时地址', message);
      return { url };
    }
  }

  private async runTask(
    taskId: string,
    release: () => void,
    requestContext?: RequestContextState,
  ): Promise<void> {
    const startedAt = Date.now();
    let task: ImageTaskRow | null = null;
    let failureProvider: string | null = null;
    let failureModel: string | null = null;
    try {
      const rows = await this.db.select().from(imageTask).where(eq(imageTask.id, taskId)).limit(1);
      if (rows.length === 0) return;
      task = rows[0];
      await this.db
        .update(imageTask)
        .set({ status: 'running', progress: 1, updatedAt: new Date() })
        .where(eq(imageTask.id, taskId));

      if (!task.modelRef) throw new Error('任务缺少模型信息');
      const runtime = await this.modelsService.getRuntimeModel(task.modelRef, 'image');
      failureProvider = runtime.provider.name;
      failureModel = runtime.model.modelId;
      const config = runtime.config;
      const refUrls = parseStringArray(task.refUrls);
      const collectedUrls: string[] = [];
      let lastProgress = 1;

      for (let i = 0; i < task.count; i += 1) {
        const urls = await this.upstreamService.generateOneImage({
          providerType: runtime.provider.providerType as 'deepseek' | 'grsai',
          baseUrl: runtime.provider.baseUrl,
          apiKey: runtime.apiKey,
          modelId: runtime.model.modelId,
          prompt: task.prompt,
          aspectRatio: task.aspectRatio ?? undefined,
          imageSize: task.imageSize ?? undefined,
          refUrls,
          apiStyle: config.apiStyle ?? 'unified',
          timeoutMs: runtime.provider.timeoutMs || 120000,
          onProgress: (progress: number) => {
            const overall = Math.min(
              99,
              Math.round(((i + progress / 100) / task.count) * 100),
            );
            if (overall >= lastProgress + 5) {
              lastProgress = overall;
              void this.db
                .update(imageTask)
                .set({ progress: overall, updatedAt: new Date() })
                .where(eq(imageTask.id, taskId))
                .catch(() => undefined);
            }
          },
        });
        collectedUrls.push(...urls);
        const baseProgress = Math.min(99, Math.round(((i + 1) / task.count) * 100));
        if (baseProgress > lastProgress) {
          lastProgress = baseProgress;
          await this.db
            .update(imageTask)
            .set({ progress: baseProgress, updatedAt: new Date() })
            .where(eq(imageTask.id, taskId));
        }
        if (collectedUrls.length >= task.count) break;
      }

      if (collectedUrls.length === 0) {
        throw new Error('图片服务未返回任何图片');
      }

      const uniqueUrls = Array.from(new Set(collectedUrls)).slice(0, task.count);
      const results: ImageTaskResult[] = [];
      for (let i = 0; i < uniqueUrls.length; i += 1) {
        const persisted = requestContext
          ? await this.requestContextService.run(requestContext, () =>
              this.persistImage(uniqueUrls[i], i),
            )
          : await this.persistImage(uniqueUrls[i], i);
        results.push(persisted);
        const progress = Math.min(99, Math.round(((i + 1) / uniqueUrls.length) * 100));
        await this.db
          .update(imageTask)
          .set({ progress, updatedAt: new Date() })
          .where(eq(imageTask.id, taskId));
      }

      await this.db
        .update(imageTask)
        .set({ status: 'succeeded', progress: 100, results, errorMessage: null, updatedAt: new Date() })
        .where(eq(imageTask.id, taskId));

      for (const item of results) {
        await this.db.insert(artwork).values({
          userId: task.userId,
          taskId: task.id,
          prompt: task.prompt,
          modelName: task.modelName,
          aspectRatio: task.aspectRatio,
          imageSize: task.imageSize,
          refUrls,
          imageUrl: item.url,
          filePath: item.filePath ?? null,
          imageWidth: item.width ?? null,
          imageHeight: item.height ?? null,
        });
      }

      const estimatedCost = (config.costPerImage ?? 0) * results.length;
      await this.logsService.logApiCall({
        userId: task.userId,
        kind: 'image',
        provider: runtime.provider.name,
        model: runtime.model.modelId,
        status: 'success',
        durationMs: Date.now() - startedAt,
        estimatedCost,
      });
    } catch (error) {
      const mapped =
        error instanceof HttpException
          ? new UpstreamError(
              'config',
              this.extractHttpMessage(error),
              this.extractHttpMessage(error),
            )
          : mapUpstreamError(error, 'image');
      if (task) {
        await this.db
          .update(imageTask)
          .set({
            status: 'failed',
            errorMessage: mapped.userMessage,
            updatedAt: new Date(),
          })
          .where(eq(imageTask.id, taskId));
        await this.usageService.refundImages(task.userId, task.count);
        await this.logsService.logApiCall({
          userId: task.userId,
          kind: 'image',
          provider: failureProvider,
          model: failureModel ?? task.modelName,
          status: 'failed',
          durationMs: Date.now() - startedAt,
          errorType: mapped.errorType,
          errorMessage: mapped.detail || mapped.userMessage,
        });
      }
      await this.logsService.logError('image', mapped.userMessage, mapped.detail, '/api/images/generate');
    } finally {
      release();
    }
  }

  private extractHttpMessage(error: HttpException): string {
    const response = error.getResponse();
    if (typeof response === 'string') return response;
    if (response && typeof response === 'object') {
      const message = (response as { message?: unknown }).message;
      if (Array.isArray(message)) return message.map(String).join('；');
      if (typeof message === 'string' && message) return message;
    }
    return error.message || '图片生成配置异常，请联系管理员';
  }

  async getTask(userId: string, id: string): Promise<ImageTaskItem> {
    const rows = await this.db
      .select()
      .from(imageTask)
      .where(and(eq(imageTask.id, id), eq(imageTask.userId, userId)))
      .limit(1);
    if (rows.length === 0) throw new NotFoundException('生成任务不存在');
    return this.mapTask(rows[0]);
  }

  async listArtworks(
    userId: string,
    pageInput?: number,
    pageSizeInput?: number,
  ): Promise<ArtworkListResponse> {
    const page = Math.max(1, Math.floor(Number(pageInput) || 1));
    const pageSize = Math.min(48, Math.max(1, Math.floor(Number(pageSizeInput) || 24)));
    const rows = await this.db
      .select()
      .from(artwork)
      .where(eq(artwork.userId, userId))
      .orderBy(desc(artwork.createdAt), desc(artwork.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const totalRows = await this.db
      .select({ total: count() })
      .from(artwork)
      .where(eq(artwork.userId, userId));
    const total = Number(totalRows[0]?.total ?? 0);
    return {
      items: rows.map((row) => this.mapArtwork(row)),
      page,
      pageSize,
      total,
      hasMore: page * pageSize < total,
    };
  }

  async deleteArtwork(userId: string, id: string): Promise<{ message: string }> {
    const rows = await this.db
      .delete(artwork)
      .where(and(eq(artwork.id, id), eq(artwork.userId, userId)))
      .returning({ id: artwork.id, filePath: artwork.filePath });
    if (rows.length === 0) throw new NotFoundException('作品不存在');
    const filePath = rows[0].filePath;
    if (filePath) {
      try {
        await this.fileService.remove([filePath]);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`删除作品文件失败: ${message}`);
      }
    }
    return { message: '作品已删除' };
  }
}
