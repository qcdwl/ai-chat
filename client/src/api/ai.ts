import { apiDelete, apiGet, apiPost } from '@client/src/lib/api-client';
import type {
  ArtworkListResponse,
  GenerateImageRequest,
  ImageTaskItem,
  ModelKind,
  PublicModel,
  SimpleMessageResponse,
  UsageToday,
} from '@shared/api.interface';

export function listModels(kind?: ModelKind): Promise<PublicModel[]> {
  return apiGet<PublicModel[]>(`/api/models${kind ? `?kind=${kind}` : ''}`);
}

export function getUsageToday(): Promise<UsageToday> {
  return apiGet<UsageToday>('/api/usage/today');
}

export function generateImage(payload: GenerateImageRequest): Promise<ImageTaskItem> {
  return apiPost<ImageTaskItem>('/api/images/generate', payload);
}

export function getImageTask(id: string): Promise<ImageTaskItem> {
  return apiGet<ImageTaskItem>(`/api/images/tasks/${id}`);
}

export function listArtworks(page: number, pageSize = 24): Promise<ArtworkListResponse> {
  return apiGet<ArtworkListResponse>(`/api/images/artworks?page=${page}&pageSize=${pageSize}`);
}

export function deleteArtwork(id: string): Promise<SimpleMessageResponse> {
  return apiDelete<SimpleMessageResponse>(`/api/images/artworks/${id}`);
}
