import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { AxiosHeaders, type AxiosRequestConfig } from 'axios';

import type {
  ApiErrorBody,
  ChatRequest,
  ChatStreamEvent,
} from '@shared/api.interface';

const TOKEN_KEY = 'aiqa_token';

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setToken(token: string): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface ErrorResponseShape {
  response?: {
    status?: number;
    data?: unknown;
  };
}

export function extractErrorMessage(error: unknown, fallback = '操作失败，请稍后重试'): string {
  if (error instanceof ApiError) return error.message;
  const response = (error as ErrorResponseShape | null)?.response;
  const data = response?.data;
  if (data && typeof data === 'object') {
    const body = data as ApiErrorBody & { message?: unknown };
    const nested = body.error?.message;
    if (typeof nested === 'string' && nested) return nested;
    const fieldErrors = body.error?.fieldErrors;
    if (fieldErrors) {
      for (const messages of Object.values(fieldErrors)) {
        if (Array.isArray(messages) && messages.length > 0 && typeof messages[0] === 'string') {
          return messages[0];
        }
      }
    }
    if (typeof body.message === 'string' && body.message) return body.message;
  }
  if (typeof data === 'string' && data && data.length < 200 && !data.trim().startsWith('<')) {
    return data;
  }
  return fallback;
}

type AppRequestConfig = AxiosRequestConfig & { meta?: { autoJumpToLogin?: boolean } };

function buildConfig(config: AppRequestConfig): AppRequestConfig {
  const token = getToken();
  const headers = AxiosHeaders.from(config.headers);
  if (token) headers.set('X-App-Auth-Token', `Bearer ${token}`);
  return {
    ...config,
    meta: { autoJumpToLogin: false },
    headers,
  };
}

function handleUnauthorized(): void {
  setToken('');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('aiqa:unauthorized'));
  }
}

async function request<T>(config: AppRequestConfig): Promise<T> {
  try {
    const response = await axiosForBackend(buildConfig(config));
    if (response.status === 401) {
      handleUnauthorized();
      throw new ApiError(extractErrorMessage({ response }, '登录已失效，请重新登录'), 401);
    }
    if (response.status === 403) {
      throw new ApiError(extractErrorMessage({ response }, '无操作权限'), 403);
    }
    return response.data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const status = (error as ErrorResponseShape)?.response?.status ?? 0;
    if (status === 401) handleUnauthorized();
    const message = extractErrorMessage(error);
    logger.warn('API 请求失败', message);
    throw new ApiError(message, status);
  }
}

export function apiGet<T>(url: string, config?: AppRequestConfig): Promise<T> {
  return request<T>({ ...config, url, method: 'GET' });
}

export function apiPost<T>(url: string, data?: unknown, config?: AppRequestConfig): Promise<T> {
  return request<T>({ ...config, url, method: 'POST', data });
}

export function apiPatch<T>(url: string, data?: unknown, config?: AppRequestConfig): Promise<T> {
  return request<T>({ ...config, url, method: 'PATCH', data });
}

export function apiPut<T>(url: string, data?: unknown, config?: AppRequestConfig): Promise<T> {
  return request<T>({ ...config, url, method: 'PUT', data });
}

export function apiDelete<T>(url: string, data?: unknown, config?: AppRequestConfig): Promise<T> {
  return request<T>({ ...config, url, method: 'DELETE', data });
}

export interface StreamChatOptions {
  signal?: AbortSignal;
  onEvent: (event: ChatStreamEvent) => void;
}

export async function streamChatApi(
  body: ChatRequest,
  options: StreamChatOptions,
): Promise<void> {
  let processed = 0;
  let buffer = '';

  const handleText = (text: string): void => {
    if (!text || text.length <= processed) return;
    buffer += text.slice(processed);
    processed = text.length;
    let index = buffer.indexOf('\n');
    while (index !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) {
        try {
          options.onEvent(JSON.parse(line) as ChatStreamEvent);
        } catch {
          // ignore malformed partial chunk
        }
      }
      index = buffer.indexOf('\n');
    }
  };

  try {
    const response = await axiosForBackend(
      buildConfig({
        url: '/api/chat/completions',
        method: 'POST',
        data: body,
        responseType: 'text',
        signal: options.signal,
        onDownloadProgress: (event: { event?: unknown }) => {
          const target = (event.event as { target?: XMLHttpRequest } | undefined)?.target;
          if (target && typeof target.responseText === 'string') {
            handleText(target.responseText);
          }
        },
      }),
    );
    if (response.status === 401 || response.status === 403) {
      throw new ApiError(extractErrorMessage({ response }, '无法发起对话'), response.status);
    }
    if (typeof response.data === 'string') {
      handleText(response.data);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const code = (error as { code?: string })?.code;
    if (code === 'ERR_CANCELED') return;
    const status = (error as ErrorResponseShape)?.response?.status ?? 0;
    throw new ApiError(extractErrorMessage(error, '请求失败，请稍后重试'), status);
  }
}
