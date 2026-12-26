import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@client/src/lib/api-client';
import type {
  AdminModel,
  AdminModelSaveResult,
  AdminProvider,
  AdminSettingsResponse,
  AdminSettingsUpdateRequest,
  AdminStats,
  ApiCallLogListResponse,
  ConnectionTestResult,
  ModelInput,
  ProviderInput,
  SimpleMessageResponse,
  SystemErrorLogListResponse,
} from '@shared/api.interface';

export function getStats(): Promise<AdminStats> {
  return apiGet<AdminStats>('/api/admin/stats');
}

export function listProviders(): Promise<AdminProvider[]> {
  return apiGet<AdminProvider[]>('/api/admin/providers');
}

export function createProvider(payload: ProviderInput): Promise<AdminProvider> {
  return apiPost<AdminProvider>('/api/admin/providers', payload);
}

export function updateProvider(id: string, payload: ProviderInput): Promise<AdminProvider> {
  return apiPatch<AdminProvider>(`/api/admin/providers/${id}`, payload);
}

export function deleteProvider(id: string): Promise<SimpleMessageResponse> {
  return apiDelete<SimpleMessageResponse>(`/api/admin/providers/${id}`);
}

export function testProvider(id: string): Promise<ConnectionTestResult> {
  return apiPost<ConnectionTestResult>(`/api/admin/providers/${id}/test`);
}

export function listModels(): Promise<AdminModel[]> {
  return apiGet<AdminModel[]>('/api/admin/models');
}

export function createModel(payload: ModelInput): Promise<AdminModelSaveResult> {
  return apiPost<AdminModelSaveResult>('/api/admin/models', payload);
}

export function updateModel(id: string, payload: ModelInput): Promise<AdminModelSaveResult> {
  return apiPatch<AdminModelSaveResult>(`/api/admin/models/${id}`, payload);
}

export function deleteModel(id: string): Promise<SimpleMessageResponse> {
  return apiDelete<SimpleMessageResponse>(`/api/admin/models/${id}`);
}

export function getSettings(): Promise<AdminSettingsResponse> {
  return apiGet<AdminSettingsResponse>('/api/admin/settings');
}

export function updateSettings(payload: AdminSettingsUpdateRequest): Promise<AdminSettingsResponse> {
  return apiPut<AdminSettingsResponse>('/api/admin/settings', payload);
}

export function testSmtp(to: string): Promise<ConnectionTestResult> {
  return apiPost<ConnectionTestResult>('/api/admin/smtp/test', { to });
}

export function listLogs(
  page: number,
  pageSize: number,
  kind?: string,
  status?: string,
): Promise<ApiCallLogListResponse> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (kind) params.set('kind', kind);
  if (status) params.set('status', status);
  return apiGet<ApiCallLogListResponse>(`/api/admin/logs?${params.toString()}`);
}

export function listErrors(page: number, pageSize: number): Promise<SystemErrorLogListResponse> {
  return apiGet<SystemErrorLogListResponse>(`/api/admin/errors?page=${page}&pageSize=${pageSize}`);
}
