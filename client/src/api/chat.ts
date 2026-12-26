import { apiDelete, apiGet, apiPatch, streamChatApi } from '@client/src/lib/api-client';
import type {
  ChatRequest,
  ConversationDetail,
  ConversationItem,
  SimpleMessageResponse,
} from '@shared/api.interface';

export function listConversations(search?: string): Promise<ConversationItem[]> {
  const params = new URLSearchParams();
  if (search && search.trim()) params.set('search', search.trim());
  const query = params.toString();
  return apiGet<ConversationItem[]>(`/api/conversations${query ? `?${query}` : ''}`);
}

export function getConversation(id: string): Promise<ConversationDetail> {
  return apiGet<ConversationDetail>(`/api/conversations/${id}`);
}

export function renameConversation(id: string, title: string): Promise<ConversationItem> {
  return apiPatch<ConversationItem>(`/api/conversations/${id}`, { title });
}

export function deleteConversation(id: string): Promise<SimpleMessageResponse> {
  return apiDelete<SimpleMessageResponse>(`/api/conversations/${id}`);
}

export function streamChat(
  payload: ChatRequest,
  options: Parameters<typeof streamChatApi>[1],
): Promise<void> {
  return streamChatApi(payload, options);
}
