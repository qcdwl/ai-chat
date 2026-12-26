import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PG_DATABASE, type PostgresJsDatabase } from '@lark-apaas/fullstack-nestjs-core';
import { and, asc, count, eq, ne } from 'drizzle-orm';
import axios from 'axios';

import { aiModel, apiProvider } from '@server/database/schema';
import { decryptText, maskSecret } from '@server/common/utils/crypto.util';
import { SettingsService } from '@server/modules/settings/settings.service';
import type {
  AdminModel,
  AdminModelSaveResult,
  AdminProvider,
  ConnectionTestResult,
  ImageApiStyle,
  ModelConfig,
  ModelInput,
  ModelKind,
  ProviderInput,
  ProviderType,
  PublicModel,
} from '@shared/api.interface';
import {
  IMAGE_API_STYLES,
  IMAGE_RATIOS,
  IMAGE_SIZES,
  MODEL_KINDS,
  PROVIDER_TYPES,
} from '@shared/api.interface';

export type ProviderRow = typeof apiProvider.$inferSelect;
export type ModelRow = typeof aiModel.$inferSelect;

export interface RuntimeModel {
  model: ModelRow;
  provider: ProviderRow;
  apiKey: string;
  config: ModelConfig;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export function normalizeImageConfig(config: ModelConfig): ModelConfig {
  return {
    apiStyle: config.apiStyle ?? 'unified',
    ratios: config.ratios && config.ratios.length > 0 ? config.ratios : [...IMAGE_RATIOS],
    imageSizes: config.imageSizes && config.imageSizes.length > 0 ? config.imageSizes : [...IMAGE_SIZES],
    maxRefImages: config.maxRefImages ?? 3,
    supportsAuto: config.supportsAuto ?? false,
    costPerImage: config.costPerImage ?? 0,
    costInputPerM: config.costInputPerM ?? 0,
    costOutputPerM: config.costOutputPerM ?? 0,
  };
}

export function parseModelConfig(value: unknown): ModelConfig {
  const obj =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const config: ModelConfig = {};
  if (
    typeof obj.apiStyle === 'string' &&
    (IMAGE_API_STYLES as readonly string[]).includes(obj.apiStyle)
  ) {
    config.apiStyle = obj.apiStyle as ImageApiStyle;
  }
  if (Array.isArray(obj.ratios)) {
    config.ratios = obj.ratios.filter((item): item is string => typeof item === 'string');
  }
  if (Array.isArray(obj.imageSizes)) {
    config.imageSizes = obj.imageSizes.filter((item): item is string => typeof item === 'string');
  }
  if (typeof obj.maxRefImages === 'number' && Number.isFinite(obj.maxRefImages)) {
    config.maxRefImages = Math.max(0, Math.min(8, Math.floor(obj.maxRefImages)));
  }
  if (typeof obj.supportsAuto === 'boolean') config.supportsAuto = obj.supportsAuto;
  for (const key of ['costPerImage', 'costInputPerM', 'costOutputPerM'] as const) {
    if (typeof obj[key] === 'number' && Number.isFinite(obj[key])) {
      config[key] = Math.max(0, Number(obj[key]));
    }
  }
  return config;
}

export function buildChatUrl(providerType: ProviderType, baseUrl: string): string {
  const base = trimSlash(baseUrl);
  if (providerType === 'deepseek') {
    return `${base}/chat/completions`;
  }
  return base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
}

export function buildImageUrl(
  providerType: ProviderType,
  baseUrl: string,
  path: string,
): string {
  const base = trimSlash(baseUrl);
  if (providerType === 'deepseek') return `${base}${path}`;
  return base.endsWith('/v1') ? `${base}${path.replace(/^\/v1/, '')}` : `${base}${path}`;
}

export function providerSupportsKind(providerType: string, kind: ModelKind): boolean {
  if (kind === 'chat') return true;
  return providerType === 'grsai';
}

@Injectable()
export class ModelsService {
  constructor(
    @Inject(PG_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly settingsService: SettingsService,
  ) {}

  private toPublicModel(row: ModelRow): PublicModel {
    const parsed = parseModelConfig(row.config);
    const kind: ModelKind = row.kind === 'image' ? 'image' : 'chat';
    return {
      id: row.id,
      modelId: row.modelId,
      displayName: row.displayName,
      description: row.description ?? '',
      kind,
      isDefault: row.isDefault,
      sortOrder: row.sortOrder,
      config: kind === 'image' ? normalizeImageConfig(parsed) : parsed,
    };
  }

  async getPublicModels(kind?: ModelKind): Promise<PublicModel[]> {
    const rows = await this.db
      .select({ model: aiModel })
      .from(aiModel)
      .innerJoin(apiProvider, eq(aiModel.providerId, apiProvider.id))
      .where(
        kind
          ? and(eq(aiModel.enabled, true), eq(apiProvider.enabled, true), eq(aiModel.kind, kind))
          : and(eq(aiModel.enabled, true), eq(apiProvider.enabled, true)),
      )
      .orderBy(asc(aiModel.sortOrder), asc(aiModel.createdAt));
    return rows.map((row) => this.toPublicModel(row.model));
  }

  async getRuntimeModel(modelId: string, expectedKind?: ModelKind): Promise<RuntimeModel> {
    const rows = await this.db
      .select({ model: aiModel, provider: apiProvider })
      .from(aiModel)
      .innerJoin(apiProvider, eq(aiModel.providerId, apiProvider.id))
      .where(eq(aiModel.id, modelId))
      .limit(1);
    if (rows.length === 0) throw new BadRequestException('模型不存在或已停用');
    const { model, provider } = rows[0];
    if (!model.enabled) throw new BadRequestException('模型不存在或已停用');
    if (expectedKind && model.kind !== expectedKind) {
      throw new BadRequestException('模型类型不匹配');
    }
    if (!provider.enabled) throw new BadRequestException('模型服务商已停用，请联系管理员');
    if (expectedKind === 'image' && !providerSupportsKind(provider.providerType, expectedKind)) {
      throw new BadRequestException(
        `当前绘画模型所属服务商「${provider.name}」不支持图片生成，请管理员在后台将模型改挂到支持图片生成的服务商（如 GRSAI）`,
      );
    }
    const apiKey = await this.settingsService.decryptSecret(provider.apiKey);
    if (!apiKey) {
      throw new BadRequestException(
        `服务商「${provider.name}」尚未配置 API Key，请联系管理员在后台「API 与模型」中完成配置`,
      );
    }
    const parsed = parseModelConfig(model.config);
    return {
      model,
      provider,
      apiKey,
      config: model.kind === 'image' ? normalizeImageConfig(parsed) : parsed,
    };
  }

  private async toProviderView(row: ProviderRow): Promise<AdminProvider> {
    const apiKey = await this.settingsService.decryptSecret(row.apiKey);
    return {
      id: row.id,
      name: row.name,
      providerType: (PROVIDER_TYPES as readonly string[]).includes(row.providerType)
        ? (row.providerType as ProviderType)
        : 'grsai',
      baseUrl: row.baseUrl,
      hasApiKey: Boolean(apiKey),
      apiKeyMasked: apiKey ? maskSecret(apiKey) : '',
      enabled: row.enabled,
      timeoutMs: row.timeoutMs,
      maxTokens: row.maxTokens,
      supportsImage: providerSupportsKind(row.providerType, 'image'),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listAdminProviders(): Promise<AdminProvider[]> {
    const rows = await this.db.select().from(apiProvider).orderBy(asc(apiProvider.createdAt));
    return Promise.all(rows.map((row) => this.toProviderView(row)));
  }

  private validateProviderInput(dto: ProviderInput): void {
    if (!dto.name || dto.name.trim().length < 1 || dto.name.trim().length > 50) {
      throw new BadRequestException('服务商名称长度需为 1-50 个字符');
    }
    if (!(PROVIDER_TYPES as readonly string[]).includes(dto.providerType)) {
      throw new BadRequestException('服务商类型不合法');
    }
    const baseUrl = (dto.baseUrl ?? '').trim();
    if (!/^https?:\/\/[^\s]+$/i.test(baseUrl)) {
      throw new BadRequestException('Base URL 需为 http(s) 开头的合法地址');
    }
    const timeout = Number(dto.timeoutMs);
    if (!Number.isFinite(timeout) || timeout < 5000 || timeout > 600000) {
      throw new BadRequestException('请求超时时间需在 5000-600000 毫秒之间');
    }
    const maxTokens = Number(dto.maxTokens);
    if (!Number.isFinite(maxTokens) || maxTokens < 1 || maxTokens > 200000) {
      throw new BadRequestException('最大输出长度需在 1-200000 之间');
    }
  }

  async createProvider(dto: ProviderInput): Promise<AdminProvider> {
    this.validateProviderInput(dto);
    const apiKeyEnc = dto.apiKey && dto.apiKey.trim() ? await this.settingsService.encryptSecret(dto.apiKey.trim()) : null;
    const rows = await this.db
      .insert(apiProvider)
      .values({
        name: dto.name.trim(),
        providerType: dto.providerType,
        baseUrl: trimSlash(dto.baseUrl.trim()),
        apiKey: apiKeyEnc,
        enabled: Boolean(dto.enabled),
        timeoutMs: Math.floor(Number(dto.timeoutMs)),
        maxTokens: Math.floor(Number(dto.maxTokens)),
      })
      .returning();
    return this.toProviderView(rows[0]);
  }

  async updateProvider(id: string, dto: ProviderInput): Promise<AdminProvider> {
    const existing = await this.db.select().from(apiProvider).where(eq(apiProvider.id, id)).limit(1);
    if (existing.length === 0) throw new NotFoundException('服务商不存在');
    this.validateProviderInput(dto);
    const patch: Partial<typeof apiProvider.$inferInsert> = {
      name: dto.name.trim(),
      providerType: dto.providerType,
      baseUrl: trimSlash(dto.baseUrl.trim()),
      enabled: Boolean(dto.enabled),
      timeoutMs: Math.floor(Number(dto.timeoutMs)),
      maxTokens: Math.floor(Number(dto.maxTokens)),
      updatedAt: new Date(),
    };
    if (dto.clearApiKey) {
      patch.apiKey = null;
    } else if (dto.apiKey && dto.apiKey.trim()) {
      patch.apiKey = await this.settingsService.encryptSecret(dto.apiKey.trim());
    }
    const rows = await this.db
      .update(apiProvider)
      .set(patch)
      .where(eq(apiProvider.id, id))
      .returning();
    return this.toProviderView(rows[0]);
  }

  async deleteProvider(id: string): Promise<{ message: string }> {
    const rows = await this.db
      .delete(apiProvider)
      .where(eq(apiProvider.id, id))
      .returning({ id: apiProvider.id });
    if (rows.length === 0) throw new NotFoundException('服务商不存在');
    return { message: '服务商已删除' };
  }

  async testProvider(id: string): Promise<ConnectionTestResult> {
    const rows = await this.db.select().from(apiProvider).where(eq(apiProvider.id, id)).limit(1);
    if (rows.length === 0) throw new NotFoundException('服务商不存在');
    const provider = rows[0];
    const apiKey = await this.settingsService.decryptSecret(provider.apiKey);
    if (!apiKey) {
      return { ok: false, message: '尚未配置 API 密钥，请先填写并保存 API Key' };
    }
    const providerType = provider.providerType as ProviderType;
    const timeout = Math.min(provider.timeoutMs || 30000, 30000);
    const models = await this.db
      .select()
      .from(aiModel)
      .where(eq(aiModel.providerId, id))
      .orderBy(asc(aiModel.sortOrder))
      .limit(10);

    const chatModel = models.find((item) => item.kind === 'chat');
    try {
      if (chatModel) {
        const url = buildChatUrl(providerType, provider.baseUrl);
        const response = await axios.post(
          url,
          {
            model: chatModel.modelId,
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 1,
            stream: false,
          },
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            timeout,
            validateStatus: () => true,
          },
        );
        if (response.status >= 200 && response.status < 300) {
          return { ok: true, message: `连接成功（使用模型 ${chatModel.modelId}）` };
        }
        return { ok: false, message: this.describeTestFailure(response.status) };
      }
      const modelsUrl = providerType === 'deepseek'
        ? `${trimSlash(provider.baseUrl)}/models`
        : buildImageUrl(providerType, provider.baseUrl, '/v1/models');
      const response = await axios.get(modelsUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
        timeout,
        validateStatus: () => true,
      });
      if (response.status >= 200 && response.status < 300) {
        return { ok: true, message: '连接成功（模型列表接口可访问）' };
      }
      if (response.status === 404 || response.status === 405) {
        return {
          ok: false,
          message: '服务商未提供模型列表接口，无法自动测试；请添加模型后通过实际调用验证',
        };
      }
      return { ok: false, message: this.describeTestFailure(response.status) };
    } catch (error) {
      const code = axios.isAxiosError(error) ? error.code : '';
      if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
        return { ok: false, message: '连接超时，请检查 Base URL 或网络' };
      }
      return { ok: false, message: '无法连接到服务商，请检查 Base URL 和网络' };
    }
  }

  private describeTestFailure(status: number): string {
    if (status === 401 || status === 403) return 'API 密钥无效或无权限，请检查 API Key';
    if (status === 404) return '接口地址不存在，请检查 Base URL 与模型 ID';
    if (status === 429) return '请求过于频繁或额度不足（429）';
    if (status >= 500) return `服务商暂时不可用（${status}）`;
    return `连接失败（HTTP ${status}），请检查配置`;
  }

  async listAdminModels(): Promise<AdminModel[]> {
    const rows = await this.db
      .select({ model: aiModel, provider: apiProvider })
      .from(aiModel)
      .innerJoin(apiProvider, eq(aiModel.providerId, apiProvider.id))
      .orderBy(asc(aiModel.kind), asc(aiModel.sortOrder), asc(aiModel.createdAt));
    return rows.map(({ model, provider }) => ({
      id: model.id,
      providerId: model.providerId,
      providerName: provider.name,
      providerType: (provider.providerType as ProviderType) ?? 'grsai',
      modelId: model.modelId,
      displayName: model.displayName,
      description: model.description ?? null,
      kind: model.kind === 'image' ? 'image' : 'chat',
      enabled: model.enabled,
      isDefault: model.isDefault,
      sortOrder: model.sortOrder,
      config: parseModelConfig(model.config),
      createdAt: model.createdAt.toISOString(),
    }));
  }

  private validateModelInput(dto: ModelInput): void {
    if (!dto.providerId) throw new BadRequestException('请选择服务商');
    if (!dto.modelId || dto.modelId.trim().length < 1 || dto.modelId.trim().length > 100) {
      throw new BadRequestException('模型 ID 长度需为 1-100 个字符');
    }
    if (!dto.displayName || dto.displayName.trim().length < 1 || dto.displayName.trim().length > 50) {
      throw new BadRequestException('模型显示名称长度需为 1-50 个字符');
    }
    if (!(MODEL_KINDS as readonly string[]).includes(dto.kind)) {
      throw new BadRequestException('模型类型不合法');
    }
    const config = dto.config ?? {};
    if (config.apiStyle && !(IMAGE_API_STYLES as readonly string[]).includes(config.apiStyle)) {
      throw new BadRequestException('绘画接口风格不合法');
    }
    if (config.ratios && (!Array.isArray(config.ratios) || config.ratios.some((r) => typeof r !== 'string'))) {
      throw new BadRequestException('支持的图片比例格式不合法');
    }
    if (config.imageSizes && (!Array.isArray(config.imageSizes) || config.imageSizes.some((s) => typeof s !== 'string'))) {
      throw new BadRequestException('支持的图片尺寸格式不合法');
    }
  }

  private sanitizeModelConfig(dto: ModelInput): ModelConfig {
    const config = parseModelConfig(dto.config);
    if (dto.kind === 'image') {
      return normalizeImageConfig(config);
    }
    return {
      costInputPerM: config.costInputPerM ?? 0,
      costOutputPerM: config.costOutputPerM ?? 0,
    };
  }

  private async clearOtherDefaults(kind: string, excludeId?: string): Promise<void> {
    const rows = await this.db
      .select({ id: aiModel.id })
      .from(aiModel)
      .where(and(eq(aiModel.kind, kind), eq(aiModel.isDefault, true)));
    for (const row of rows) {
      if (excludeId && row.id === excludeId) continue;
      await this.db
        .update(aiModel)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(aiModel.id, row.id));
    }
  }

  private async getModelProvider(providerId: string): Promise<ProviderRow> {
    const rows = await this.db
      .select()
      .from(apiProvider)
      .where(eq(apiProvider.id, providerId))
      .limit(1);
    if (rows.length === 0) throw new BadRequestException('服务商不存在');
    return rows[0];
  }

  private assertProviderSupportsKind(provider: ProviderRow, kind: ModelKind): void {
    if (!providerSupportsKind(provider.providerType, kind)) {
      throw new BadRequestException(
        `服务商「${provider.name}」不支持图片生成，请选择支持图片生成的服务商（如 GRSAI）`,
      );
    }
  }

  async createModel(dto: ModelInput): Promise<AdminModelSaveResult> {
    this.validateModelInput(dto);
    const provider = await this.getModelProvider(dto.providerId);
    this.assertProviderSupportsKind(provider, dto.kind);
    const desiredDefault = Boolean(dto.isDefault);
    const autoEnabled = desiredDefault && !dto.enabled;
    const desiredEnabled = desiredDefault ? true : Boolean(dto.enabled);
    if (desiredDefault) {
      await this.clearOtherDefaults(dto.kind);
    }
    const rows = await this.db
      .insert(aiModel)
      .values({
        providerId: dto.providerId,
        modelId: dto.modelId.trim(),
        displayName: dto.displayName.trim(),
        description: dto.description?.trim() ? dto.description.trim().slice(0, 500) : null,
        kind: dto.kind,
        enabled: desiredEnabled,
        isDefault: desiredDefault,
        sortOrder: Math.floor(Number(dto.sortOrder) || 0),
        config: this.sanitizeModelConfig(dto),
      })
      .returning({ id: aiModel.id });
    const list = await this.listAdminModels();
    const created = list.find((item) => item.id === rows[0].id);
    if (!created) throw new BadRequestException('创建模型失败');
    return { model: created, autoEnabled, defaultChanged: false, newDefaultName: null };
  }

  private async findDefaultReplacement(
    kind: string,
    excludeId: string,
  ): Promise<{ id: string; displayName: string } | null> {
    const rows = await this.db
      .select({ id: aiModel.id, displayName: aiModel.displayName })
      .from(aiModel)
      .where(and(eq(aiModel.kind, kind), eq(aiModel.enabled, true), ne(aiModel.id, excludeId)))
      .orderBy(asc(aiModel.sortOrder), asc(aiModel.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  async updateModel(id: string, dto: ModelInput): Promise<AdminModelSaveResult> {
    const existingRows = await this.db.select().from(aiModel).where(eq(aiModel.id, id)).limit(1);
    if (existingRows.length === 0) throw new NotFoundException('模型不存在');
    const existing = existingRows[0];
    this.validateModelInput(dto);
    const provider = await this.getModelProvider(dto.providerId);
    this.assertProviderSupportsKind(provider, dto.kind);

    const wasDefault = existing.isDefault;
    const wantsDisable = !dto.enabled;
    let desiredEnabled = Boolean(dto.enabled);
    let desiredDefault = Boolean(dto.isDefault);
    let autoEnabled = false;
    let disablingDefault = false;

    if (wasDefault && wantsDisable) {
      // 停用当前默认模型：自动取消默认并改选排序最前的已启用同类型模型
      desiredEnabled = false;
      desiredDefault = false;
      disablingDefault = true;
    } else if (dto.isDefault) {
      desiredDefault = true;
      desiredEnabled = true;
      if (!wasDefault && wantsDisable) autoEnabled = true;
    }

    if (desiredDefault) {
      await this.clearOtherDefaults(dto.kind, id);
    }
    await this.db
      .update(aiModel)
      .set({
        providerId: dto.providerId,
        modelId: dto.modelId.trim(),
        displayName: dto.displayName.trim(),
        description: dto.description?.trim() ? dto.description.trim().slice(0, 500) : null,
        kind: dto.kind,
        enabled: desiredEnabled,
        isDefault: desiredDefault,
        sortOrder: Math.floor(Number(dto.sortOrder) || 0),
        config: this.sanitizeModelConfig(dto),
        updatedAt: new Date(),
      })
      .where(eq(aiModel.id, id));

    let defaultChanged = false;
    let newDefaultName: string | null = null;
    if (disablingDefault) {
      defaultChanged = true;
      const replacement = await this.findDefaultReplacement(dto.kind, id);
      if (replacement) {
        await this.clearOtherDefaults(dto.kind, replacement.id);
        await this.db
          .update(aiModel)
          .set({ isDefault: true, enabled: true, updatedAt: new Date() })
          .where(eq(aiModel.id, replacement.id));
        newDefaultName = replacement.displayName;
      }
    }

    const list = await this.listAdminModels();
    const updated = list.find((item) => item.id === id);
    if (!updated) throw new NotFoundException('模型不存在');
    return { model: updated, autoEnabled, defaultChanged, newDefaultName };
  }

  async deleteModel(id: string): Promise<{ message: string }> {
    const rows = await this.db
      .delete(aiModel)
      .where(eq(aiModel.id, id))
      .returning({ id: aiModel.id });
    if (rows.length === 0) throw new NotFoundException('模型不存在');
    return { message: '模型已删除' };
  }
}
