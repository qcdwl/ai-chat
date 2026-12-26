import type {
  ChatRequest,
  GenerateImageRequest,
  ModelConfig,
  ModelInput,
  ProviderInput,
} from '@shared/api.interface';

export class ChatDto implements ChatRequest {
  conversationId?: string;
  modelId!: string;
  content?: string;
  regenerate?: boolean;
  editMessageId?: string;
}

export class UpdateConversationDto {
  title!: string;
}

export class GenerateImageDto implements GenerateImageRequest {
  modelId!: string;
  prompt!: string;
  aspectRatio?: string;
  imageSize?: string;
  count!: number;
  refUrls?: string[];
}

export class ProviderDto implements ProviderInput {
  name!: string;
  providerType!: 'deepseek' | 'grsai';
  baseUrl!: string;
  apiKey?: string;
  clearApiKey?: boolean;
  enabled!: boolean;
  timeoutMs!: number;
  maxTokens!: number;
}

export class ModelDto implements ModelInput {
  providerId!: string;
  modelId!: string;
  displayName!: string;
  description?: string;
  kind!: 'chat' | 'image';
  enabled!: boolean;
  isDefault!: boolean;
  sortOrder!: number;
  config!: ModelConfig;
}
