/* 前后端共享的类型与固定取值 */

export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export const isThemeMode = (v: string): v is ThemeMode =>
  (THEME_MODES as readonly string[]).includes(v);

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const USER_ROLE_LABELS: Record<UserRole, string> = {
  user: '普通用户',
  admin: '管理员',
};

export const MODEL_KINDS = ['chat', 'image'] as const;
export type ModelKind = (typeof MODEL_KINDS)[number];
export const MODEL_KIND_LABELS: Record<ModelKind, string> = {
  chat: '对话模型',
  image: '绘画模型',
};

export const PROVIDER_TYPES = ['deepseek', 'grsai'] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];
export const PROVIDER_TYPE_LABELS: Record<ProviderType, string> = {
  deepseek: 'DeepSeek',
  grsai: 'GRSAI',
};

export const IMAGE_API_STYLES = ['unified', 'nano-banana', 'gpt-image'] as const;
export type ImageApiStyle = (typeof IMAGE_API_STYLES)[number];
export const IMAGE_API_STYLE_LABELS: Record<ImageApiStyle, string> = {
  unified: '新版统一接口 /v1/api/generate',
  'nano-banana': '旧版香蕉接口 /v1/draw/nano-banana',
  'gpt-image': '旧版 GPT Image 接口 /v1/draw/completions',
};

export const IMAGE_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9'] as const;
export type ImageRatio = (typeof IMAGE_RATIOS)[number];

export const IMAGE_SIZES = ['1K', '2K', '4K'] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];

export const MESSAGE_ROLES = ['user', 'assistant'] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export const MESSAGE_STATUSES = ['streaming', 'done', 'stopped', 'error'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const TASK_STATUSES = ['pending', 'running', 'succeeded', 'failed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: '排队中',
  running: '生成中',
  succeeded: '已完成',
  failed: '生成失败',
};

export const EMAIL_CODE_PURPOSES = ['register', 'reset'] as const;
export type EmailCodePurpose = (typeof EMAIL_CODE_PURPOSES)[number];

export const MODEL_CONFIG_DEFAULT_RATIOS: string[] = [...IMAGE_RATIOS];

export interface QuickPrompt {
  label: string;
  prompt: string;
}

export interface SeoSettings {
  title: string;
  description: string;
  keywords: string;
  shareTitle: string;
  shareDescription: string;
  shareCover: string;
  siteUrl: string;
}

export interface SiteSettings {
  siteName: string;
  siteLogo: string;
  favicon: string;
  welcomeText: string;
  siteDescription: string;
  quickPrompts: QuickPrompt[];
  announcement: string;
  defaultTheme: ThemeMode;
  registrationOpen: boolean;
  requireEmailVerification: boolean;
  chatEnabled: boolean;
  imageEnabled: boolean;
  maintenanceMode: boolean;
  contact: string;
}

export interface QuotaSettings {
  allowGuest: boolean;
  dailyChatLimit: number;
  dailyImageLimit: number;
  globalDailyApiLimit: number;
  globalDailyCostLimit: number;
  maxConcurrentRequests: number;
  modelDailyLimits: Record<string, number>;
}

export interface SmtpSettingsView {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromEmail: string;
  fromName: string;
  hasPassword: boolean;
  enabled: boolean;
  configured: boolean;
}

export interface SecuritySettings {
  maxLoginAttempts: number;
  loginLockMinutes: number;
  maxUploadSizeMb: number;
}

export interface SmtpSettingsInput {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass?: string;
  fromEmail: string;
  fromName: string;
  enabled: boolean;
}

export interface PublicSiteConfig {
  siteName: string;
  siteLogo: string;
  favicon: string;
  welcomeText: string;
  siteDescription: string;
  quickPrompts: QuickPrompt[];
  announcement: string;
  defaultTheme: ThemeMode;
  registrationOpen: boolean;
  requireEmailVerification: boolean;
  chatEnabled: boolean;
  imageEnabled: boolean;
  maintenanceMode: boolean;
  contact: string;
  seo: SeoSettings;
  smtpConfigured: boolean;
  hasAdmin: boolean;
}

export interface ModelConfig {
  apiStyle?: ImageApiStyle;
  ratios?: string[];
  imageSizes?: string[];
  maxRefImages?: number;
  supportsAuto?: boolean;
  costPerImage?: number;
  costInputPerM?: number;
  costOutputPerM?: number;
}

export interface PublicModel {
  id: string;
  modelId: string;
  displayName: string;
  description: string;
  kind: ModelKind;
  isDefault: boolean;
  sortOrder: number;
  config: ModelConfig;
}

export interface AuthUser {
  id: string;
  email: string;
  nickname: string;
  avatarUrl: string | null;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  dailyChatLimit: number | null;
  dailyImageLimit: number | null;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface RegisterRequest {
  email: string;
  nickname: string;
  password: string;
  confirmPassword: string;
  code?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface SendCodeRequest {
  email: string;
  purpose: EmailCodePurpose;
}

export interface ResetPasswordRequest {
  email: string;
  code: string;
  password: string;
  confirmPassword: string;
}

export interface UpdateProfileRequest {
  nickname?: string;
  avatarUrl?: string | null;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface DeleteAccountRequest {
  password: string;
}

export interface ConversationItem {
  id: string;
  title: string;
  modelName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageItem {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  modelName: string | null;
  status: MessageStatus;
  promptTokens: number | null;
  completionTokens: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface ConversationDetail {
  conversation: ConversationItem;
  messages: ChatMessageItem[];
}

export interface ChatRequest {
  conversationId?: string;
  modelId: string;
  content?: string;
  regenerate?: boolean;
  editMessageId?: string;
}

export type ChatStreamEvent =
  | {
      type: 'meta';
      conversationId: string;
      title: string;
      userMessage: ChatMessageItem | null;
      assistantMessageId: string;
      modelName: string;
    }
  | { type: 'delta'; content: string }
  | {
      type: 'done';
      assistantMessageId: string;
      content: string;
      status: MessageStatus;
      promptTokens: number | null;
      completionTokens: number | null;
    }
  | { type: 'error'; message: string; assistantMessageId: string };

export interface ImageTaskResult {
  url: string;
  filePath?: string;
  width?: number;
  height?: number;
}

export interface ImageTaskItem {
  id: string;
  prompt: string;
  modelName: string | null;
  aspectRatio: string | null;
  imageSize: string | null;
  count: number;
  refUrls: string[];
  status: TaskStatus;
  progress: number | null;
  results: ImageTaskResult[];
  errorMessage: string | null;
  createdAt: string;
}

export interface ArtworkItem {
  id: string;
  prompt: string;
  modelName: string | null;
  aspectRatio: string | null;
  imageSize: string | null;
  refUrls: string[];
  imageUrl: string;
  filePath: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  createdAt: string;
}

export interface ArtworkListResponse {
  items: ArtworkItem[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface GenerateImageRequest {
  modelId: string;
  prompt: string;
  aspectRatio?: string;
  imageSize?: string;
  count: number;
  refUrls?: string[];
}

export interface UsageToday {
  date: string;
  chatCount: number;
  imageCount: number;
  chatLimit: number;
  imageLimit: number;
  chatRemaining: number;
  imageRemaining: number;
  chatEnabled: boolean;
  imageEnabled: boolean;
  unlimited: boolean;
}

export interface AdminStats {
  totalUsers: number;
  todayNewUsers: number;
  todayChats: number;
  todayImages: number;
  totalChats: number;
  totalImages: number;
  apiSuccessCount: number;
  apiFailureCount: number;
  totalTokens: number;
  estimatedCostToday: number;
  estimatedCostTotal: number;
}

export interface AdminUserItem extends AuthUser {
  todayChatCount: number;
  todayImageCount: number;
  totalChatCount: number;
  totalImageCount: number;
}

export interface AdminUserListResponse {
  items: AdminUserItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminUpdateUserRequest {
  nickname?: string;
  role?: UserRole;
  disabled?: boolean;
  dailyChatLimit?: number | null;
  dailyImageLimit?: number | null;
}

export interface AdminProvider {
  id: string;
  name: string;
  providerType: ProviderType;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  enabled: boolean;
  timeoutMs: number;
  maxTokens: number;
  supportsImage: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderInput {
  name: string;
  providerType: ProviderType;
  baseUrl: string;
  apiKey?: string;
  clearApiKey?: boolean;
  enabled: boolean;
  timeoutMs: number;
  maxTokens: number;
}

export interface AdminModel {
  id: string;
  providerId: string;
  providerName: string;
  providerType: ProviderType;
  modelId: string;
  displayName: string;
  description: string | null;
  kind: ModelKind;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  config: ModelConfig;
  createdAt: string;
}

export interface ModelInput {
  providerId: string;
  modelId: string;
  displayName: string;
  description?: string;
  kind: ModelKind;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
  config: ModelConfig;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface AdminModelSaveResult {
  model: AdminModel;
  autoEnabled: boolean;
  defaultChanged: boolean;
  newDefaultName: string | null;
}

export interface AdminSettingsResponse {
  site: SiteSettings;
  seo: SeoSettings;
  quota: QuotaSettings;
  smtp: SmtpSettingsView;
  security: SecuritySettings;
}

export interface AdminSettingsUpdateRequest {
  site?: Partial<SiteSettings>;
  seo?: Partial<SeoSettings>;
  quota?: Partial<QuotaSettings>;
  smtp?: Partial<SmtpSettingsInput>;
  security?: Partial<SecuritySettings>;
}

export interface ApiCallLogItem {
  id: string;
  userId: string | null;
  kind: string;
  provider: string | null;
  model: string | null;
  status: string;
  durationMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  errorType: string | null;
  errorMessage: string | null;
  estimatedCost: number;
  createdAt: string;
}

export interface ApiCallLogListResponse {
  items: ApiCallLogItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SystemErrorLogItem {
  id: string;
  source: string;
  message: string;
  detail: string | null;
  path: string | null;
  createdAt: string;
}

export interface SystemErrorLogListResponse {
  items: SystemErrorLogItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SimpleMessageResponse {
  message: string;
}

export interface RegisterResponse {
  token: string;
  user: AuthUser;
  isFirstAdmin: boolean;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    fieldErrors?: Record<string, string[]>;
  };
}
