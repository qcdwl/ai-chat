import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import type { Readable } from 'stream';
import { StringDecoder } from 'string_decoder';

import type { ImageApiStyle, ProviderType } from '@shared/api.interface';
import { isGptImageSeriesModel, resolveImagePixels } from '@shared/image-dimensions';
import { buildChatUrl, buildImageUrl } from './models.service';

export interface ChatUpstreamParams {
  providerType: ProviderType;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}

export interface ChatUpstreamResult {
  content: string;
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface ImageUpstreamParams {
  providerType: ProviderType;
  baseUrl: string;
  apiKey: string;
  modelId: string;
  prompt: string;
  aspectRatio?: string;
  imageSize?: string;
  refUrls: string[];
  apiStyle: ImageApiStyle;
  timeoutMs: number;
  onProgress?: (progress: number) => void;
}

export class UpstreamError extends Error {
  readonly errorType: string;
  readonly userMessage: string;
  readonly detail: string;

  constructor(errorType: string, userMessage: string, detail = '') {
    super(userMessage);
    this.name = 'UpstreamError';
    this.errorType = errorType;
    this.userMessage = userMessage;
    this.detail = detail;
  }
}

function readErrorStatus(error: unknown): number | null {
  if (axios.isAxiosError(error)) {
    return error.response?.status ?? null;
  }
  return null;
}

function sanitizeUpstreamMessage(value: string): string {
  return value
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, '***')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer ***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function readUpstreamMessage(error: unknown): string {
  if (!axios.isAxiosError(error)) return '';
  const data = error.response?.data;
  if (typeof data === 'string') {
    return sanitizeUpstreamMessage(data);
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const nestedError = obj.error;
    if (typeof nestedError === 'string') return sanitizeUpstreamMessage(nestedError);
    if (nestedError && typeof nestedError === 'object') {
      const nested = nestedError as Record<string, unknown>;
      const message = nested.message ?? nested.msg ?? nested.code;
      if (typeof message === 'string') return sanitizeUpstreamMessage(message);
    }
    const candidates = [obj.message, obj.msg, obj.failure_reason, obj.failureReason, obj.detail];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        return sanitizeUpstreamMessage(candidate);
      }
    }
  }
  return '';
}

function serializeRawBody(data: unknown): string {
  let text = '';
  if (typeof data === 'string') text = data;
  else if (data !== undefined && data !== null) {
    try {
      text = JSON.stringify(data);
    } catch {
      text = String(data);
    }
  }
  return text
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, '***')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer ***')
    .slice(0, 8000);
}

function readErrorDetail(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 'no-status';
    const code = error.code ?? 'unknown';
    const bodyText = serializeRawBody(error.response?.data);
    return `status=${status} code=${code} ${bodyText}`.slice(0, 8000);
  }
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 8000);
  return serializeRawBody(error);
}

interface ImageFailureMapping {
  errorType: string;
  userMessage: string;
}

function mapImageFailure(reason: string): ImageFailureMapping {
  const lower = reason.toLowerCase();
  const hasAny = (keywords: string[]): boolean => keywords.some((item) => lower.includes(item));
  if (
    hasAny([
      'moderation',
      'safety',
      'policy',
      'sensitive',
      'nsfw',
      'blocked',
      'prohibited',
      'copyright',
      'violat',
      '审核',
      '违规',
      '敏感',
    ])
  ) {
    return {
      errorType: 'content_policy',
      userMessage: '图片内容未通过服务商审核，请调整提示词或参考图后重试',
    };
  }
  if (
    hasAny(['insufficient', 'balance', 'quota', '余额']) ||
    hasAny(['rate limit', 'too many', 'frequent', 'busy', 'throttle', '限流', '频繁', '排队'])
  ) {
    return {
      errorType: 'rate_limit',
      userMessage: '图片服务请求频繁或额度不足，请稍后重试',
    };
  }
  if (
    hasAny(['model not found', 'model_not_found', 'no such model', 'model does not exist']) ||
    (lower.includes('model') &&
      hasAny(['not found', 'not exist', 'does not exist', 'not available', 'unsupported', 'invalid', '不存在', '不可用']))
  ) {
    return {
      errorType: 'model_not_found',
      userMessage: '模型 ID 不存在或当前不可用，请管理员在后台核对模型配置',
    };
  }
  if (
    hasAny([
      'parameter',
      'invalid',
      'unsupported',
      'not support',
      'quality',
      'format',
      'aspect',
      'resolution',
      'size',
      '参数',
    ])
  ) {
    return {
      errorType: 'invalid_params',
      userMessage: '当前模型不支持所选参数，请管理员检查模型的接口风格与尺寸配置后重试',
    };
  }
  return {
    errorType: 'generation_failed',
    userMessage: '图片生成失败，请稍后重试；管理员可在调用日志查看上游原始错误',
  };
}

function looksLikeModelNotFound(upstreamMessage: string): boolean {
  if (!upstreamMessage) return false;
  const lower = upstreamMessage.toLowerCase();
  if (!lower.includes('model')) return false;
  return (
    lower.includes('not found') ||
    lower.includes('not exist') ||
    lower.includes('does not exist') ||
    lower.includes('invalid') ||
    lower.includes('unsupported') ||
    lower.includes('no such') ||
    lower.includes('不存在') ||
    lower.includes('不可用')
  );
}

export type UpstreamKind = 'chat' | 'image';

export function mapUpstreamError(error: unknown, kind: UpstreamKind = 'chat'): UpstreamError {
  if (error instanceof UpstreamError) return error;
  const status = readErrorStatus(error);
  const detail = readErrorDetail(error);
  const upstreamMessage = readUpstreamMessage(error);
  if (axios.isAxiosError(error)) {
    const code = error.code ?? '';
    if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || code === 'ERR_CANCELED') {
      if (code === 'ERR_CANCELED') {
        return new UpstreamError('canceled', '已停止生成', detail);
      }
      return new UpstreamError('timeout', '请求超时，请稍后重试', detail);
    }
    if (status === 401 || status === 403) {
      return kind === 'image'
        ? new UpstreamError(
            'auth',
            '服务商 API Key 无效或无权限，请联系管理员在后台检查 API Key 配置',
            detail,
          )
        : new UpstreamError('auth', 'API 密钥无效或无权限，请联系管理员检查配置', detail);
    }
    if (status === 402) {
      return new UpstreamError('balance', 'API 余额不足，请联系管理员', detail);
    }
    if (kind === 'image') {
      if (looksLikeModelNotFound(upstreamMessage)) {
        return new UpstreamError(
          'model_not_found',
          '模型 ID 不存在或当前不可用，请管理员在后台核对模型配置',
          detail,
        );
      }
      if (status === 404) {
        return new UpstreamError(
          'endpoint_not_found',
          '图片生成接口地址不存在，请检查服务商 Base URL 与接口风格配置',
          detail,
        );
      }
      if (status === 429) {
        return new UpstreamError('rate_limit', '图片请求过于频繁或额度不足，请稍后重试', detail);
      }
      if (status && status >= 500) {
        return new UpstreamError('server_error', '图片服务暂时不可用，请稍后重试', detail);
      }
      if (status && status >= 400) {
        const mapped = mapImageFailure(upstreamMessage || detail);
        return new UpstreamError(mapped.errorType, mapped.userMessage, detail);
      }
      return new UpstreamError('network', '网络异常，无法连接到图片服务，请稍后重试', detail);
    }
    if (status === 404) {
      return new UpstreamError('model_unavailable', '模型不可用，请联系管理员检查模型配置', detail);
    }
    if (status === 429) {
      return new UpstreamError('rate_limit', '请求过于频繁或额度不足，请稍后重试', detail);
    }
    if (status && status >= 500) {
      return new UpstreamError('server_error', 'AI 服务暂时不可用，请稍后重试', detail);
    }
    if (status === 400) {
      return new UpstreamError('bad_request', '请求参数不被模型支持，请调整后重试', detail);
    }
    return new UpstreamError('network', '网络异常，请稍后重试', detail);
  }
  return new UpstreamError('unknown', 'AI 服务暂时不可用，请稍后重试', detail);
}

function toNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

@Injectable()
export class UpstreamService {
  private readonly logger = new Logger(UpstreamService.name);

  async streamChat(params: ChatUpstreamParams): Promise<ChatUpstreamResult> {
    const url = buildChatUrl(params.providerType, params.baseUrl);
    const response = await axios.post(
      url,
      {
        model: params.modelId,
        messages: params.messages,
        stream: true,
        max_tokens: params.maxTokens,
        stream_options: { include_usage: true },
      },
      {
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          'Content-Type': 'application/json',
        },
        responseType: 'stream',
        timeout: params.timeoutMs,
        signal: params.signal,
      },
    );

    const contentType = String(response.headers['content-type'] ?? '');
    if (contentType.includes('application/json')) {
      const raw = await this.readAll(response.data as Readable);
      let content = '';
      let promptTokens: number | null = null;
      let completionTokens: number | null = null;
      try {
        const parsed = JSON.parse(raw) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        content = parsed.choices?.[0]?.message?.content ?? '';
        promptTokens = toNumberOrNull(parsed.usage?.prompt_tokens);
        completionTokens = toNumberOrNull(parsed.usage?.completion_tokens);
      } catch {
        throw new UpstreamError('parse', 'AI 服务返回格式异常，请稍后重试', raw.slice(0, 200));
      }
      if (content) params.onDelta(content);
      return { content, promptTokens, completionTokens };
    }

    return this.readSseStream(response.data as Readable, params.onDelta);
  }

  private async readAll(stream: Readable): Promise<string> {
    let text = '';
    for await (const chunk of stream) {
      text += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    }
    return text;
  }

  private async readSseStream(
    stream: Readable,
    onDelta: (text: string) => void,
  ): Promise<ChatUpstreamResult> {
    const decoder = new StringDecoder('utf8');
    let buffer = '';
    let content = '';
    let promptTokens: number | null = null;
    let completionTokens: number | null = null;

    const handleLine = (rawLine: string): void => {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          error?: { message?: string };
        };
        if (parsed.error?.message) {
          throw new UpstreamError('upstream_error', 'AI 服务返回错误，请稍后重试', parsed.error.message);
        }
        const delta = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          content += delta;
          onDelta(delta);
        }
        if (parsed.usage) {
          promptTokens = toNumberOrNull(parsed.usage.prompt_tokens) ?? promptTokens;
          completionTokens = toNumberOrNull(parsed.usage.completion_tokens) ?? completionTokens;
        }
      } catch (error) {
        if (error instanceof UpstreamError) throw error;
      }
    };

    for await (const chunk of stream) {
      const text = Buffer.isBuffer(chunk) ? decoder.write(chunk) : String(chunk);
      buffer += text;
      let index = buffer.indexOf('\n');
      while (index !== -1) {
        handleLine(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf('\n');
      }
    }
    buffer += decoder.end();
    if (buffer.trim()) handleLine(buffer);

    return { content, promptTokens, completionTokens };
  }

  private extractUrls(data: unknown): string[] {
    if (!data || typeof data !== 'object') return [];
    const obj = data as Record<string, unknown>;
    const candidates: unknown[] = [];
    if (Array.isArray(obj.results)) candidates.push(...obj.results);
    if (Array.isArray(obj.urls)) candidates.push(...obj.urls);
    if (Array.isArray(obj.images)) candidates.push(...obj.images);
    if (Array.isArray(obj.data)) candidates.push(...obj.data);
    if (obj.url) candidates.push(obj.url);
    const urls: string[] = [];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) {
        urls.push(candidate);
      } else if (candidate && typeof candidate === 'object') {
        const item = candidate as Record<string, unknown>;
        const value = item.url ?? item.imageUrl ?? item.image_url;
        if (typeof value === 'string' && /^https?:\/\//i.test(value)) urls.push(value);
      }
    }
    return Array.from(new Set(urls));
  }

  private extractFailure(data: unknown): string | null {
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    const status = String(obj.status ?? '').toLowerCase();
    if (status === 'failed' || status === 'error' || status === 'failure') {
      const reason =
        obj.failure_reason ?? obj.failureReason ?? obj.error ?? obj.message ?? obj.msg ?? '未知原因';
      if (typeof reason === 'string') return reason;
      const nested = reason as Record<string, unknown>;
      const nestedMessage = nested.message ?? nested.msg ?? nested.code;
      return typeof nestedMessage === 'string' ? nestedMessage : JSON.stringify(reason);
    }
    return null;
  }

  private createFailureError(data: unknown): UpstreamError | null {
    const reason = this.extractFailure(data);
    if (!reason) return null;
    const mapped = mapImageFailure(reason);
    return new UpstreamError(mapped.errorType, mapped.userMessage, serializeRawBody(data));
  }

  private extractTaskId(data: unknown): string | null {
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    const candidate = obj.id ?? obj.taskId ?? obj.task_id;
    if (typeof candidate === 'string' && candidate) return candidate;
    if (typeof candidate === 'number') return String(candidate);
    if (obj.data && typeof obj.data === 'object') {
      const nested = obj.data as Record<string, unknown>;
      const nestedId = nested.id ?? nested.taskId ?? nested.task_id;
      if (typeof nestedId === 'string' && nestedId) return nestedId;
      if (typeof nestedId === 'number') return String(nestedId);
    }
    return null;
  }

  private extractProgress(data: unknown): number | null {
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    const raw = obj.progress ?? obj.percent ?? obj.percentage;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const percent = raw <= 1 ? raw * 100 : raw;
      return Math.max(0, Math.min(99, Math.round(percent)));
    }
    if (typeof raw === 'string') {
      const parsed = Number(raw.replace('%', ''));
      if (Number.isFinite(parsed)) {
        const percent = parsed <= 1 ? parsed * 100 : parsed;
        return Math.max(0, Math.min(99, Math.round(percent)));
      }
    }
    return null;
  }

  private async postImageApi(
    url: string,
    body: Record<string, unknown>,
    apiKey: string,
    timeoutMs: number,
  ): Promise<unknown> {
    const response = await axios.post(url, body, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: timeoutMs,
    });
    return response.data;
  }

  async generateOneImage(params: ImageUpstreamParams): Promise<string[]> {
    const timeoutMs = Math.max(params.timeoutMs || 60000, 30000);
    const isGptImage = isGptImageSeriesModel(params.modelId, params.apiStyle);
    const pixels = isGptImage ? resolveImagePixels(params.aspectRatio, params.imageSize) : null;
    const aspectRatio = isGptImage
      ? pixels
        ? `${pixels.width}x${pixels.height}`
        : undefined
      : params.aspectRatio;
    if (params.apiStyle === 'unified') {
      const url = buildImageUrl(params.providerType, params.baseUrl, '/v1/api/generate');
      const body: Record<string, unknown> = {
        model: params.modelId,
        prompt: params.prompt,
        replyType: 'async',
      };
      if (aspectRatio) body.aspectRatio = aspectRatio;
      if (!isGptImage && params.imageSize) body.imageSize = params.imageSize;
      if (params.refUrls.length > 0) body.urls = params.refUrls;
      const data = await this.postImageApi(url, body, params.apiKey, timeoutMs);
      const immediate = this.extractUrls(data);
      if (immediate.length > 0) return immediate;
      const failure = this.createFailureError(data);
      if (failure) throw failure;
      const taskId = this.extractTaskId(data);
      if (!taskId) {
        throw new UpstreamError('bad_response', '图片服务未返回任务 ID 或图片结果', serializeRawBody(data));
      }
      const pollUrl = buildImageUrl(params.providerType, params.baseUrl, '/v1/api/result');
      return this.pollImageResult(pollUrl, taskId, params.apiKey, timeoutMs, params.onProgress);
    }

    const endpoint =
      params.apiStyle === 'nano-banana' ? '/v1/draw/nano-banana' : '/v1/draw/completions';
    const url = buildImageUrl(params.providerType, params.baseUrl, endpoint);
    const body: Record<string, unknown> = {
      model: params.modelId,
      prompt: params.prompt,
      webHook: '-1',
      shutProgress: true,
    };
    if (aspectRatio) body.aspectRatio = aspectRatio;
    if (!isGptImage && params.imageSize) body.imageSize = params.imageSize;
    if (params.refUrls.length > 0) body.urls = params.refUrls;
    const data = await this.postImageApi(url, body, params.apiKey, timeoutMs);
    const immediate = this.extractUrls(data);
    if (immediate.length > 0) return immediate;
    const failure = this.createFailureError(data);
    if (failure) throw failure;
    const taskId = this.extractTaskId(data);
    if (!taskId) {
      throw new UpstreamError('bad_response', '图片服务未返回任务 ID 或图片结果', serializeRawBody(data));
    }
    const pollUrl = buildImageUrl(params.providerType, params.baseUrl, '/v1/draw/result');
    return this.pollImageResult(pollUrl, taskId, params.apiKey, timeoutMs, params.onProgress);
  }

  private async pollImageResult(
    pollUrl: string,
    taskId: string,
    apiKey: string,
    timeoutMs: number,
    onProgress?: (progress: number) => void,
  ): Promise<string[]> {
    const deadline = Date.now() + 5 * 60 * 1000;
    let lastProgress = 0;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const data = await this.postImageApi(pollUrl, { id: taskId }, apiKey, timeoutMs);
      const progress = this.extractProgress(data);
      if (progress !== null && progress > lastProgress) {
        lastProgress = progress;
        onProgress?.(progress);
      }
      const failure = this.createFailureError(data);
      if (failure) throw failure;
      const urls = this.extractUrls(data);
      if (urls.length > 0) {
        onProgress?.(99);
        return urls;
      }
      const status = data && typeof data === 'object'
        ? String((data as Record<string, unknown>).status ?? '').toLowerCase()
        : '';
      if (status === 'succeeded' || status === 'success' || status === 'completed') {
        const retryUrls = this.extractUrls(data);
        if (retryUrls.length > 0) return retryUrls;
        throw new UpstreamError('bad_response', '图片任务已完成但未返回图片地址', serializeRawBody(data));
      }
    }
    throw new UpstreamError('timeout', '图片生成超时，请稍后重试', `taskId=${taskId}`);
  }
}
