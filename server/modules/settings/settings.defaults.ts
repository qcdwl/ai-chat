import type {
  QuotaSettings,
  SecuritySettings,
  SeoSettings,
  SiteSettings,
  SmtpSettingsInput,
} from '@shared/api.interface';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'AI问答',
  siteLogo: '',
  favicon: '',
  welcomeText: '今天想聊些什么？',
  siteDescription: '集 AI 智能问答与 AI 绘画于一体的轻量级 AI 工作台',
  quickPrompts: [
    {
      label: 'AI写作',
      prompt: '请帮我写一篇关于高效工作方法的短文，语言流畅、结构清晰。',
    },
    {
      label: '学习答疑',
      prompt: '请用通俗易懂的方式解释一下什么是大语言模型，并举一个生活中的例子。',
    },
    {
      label: '代码编程',
      prompt: '请帮我用 TypeScript 写一个防抖函数，并说明实现思路和使用示例。',
    },
    {
      label: '办公助手',
      prompt: '请帮我整理一份周例会会议纪要模板，包含议题、结论和待办事项。',
    },
  ],
  announcement: '',
  defaultTheme: 'system',
  registrationOpen: true,
  requireEmailVerification: true,
  chatEnabled: true,
  imageEnabled: true,
  maintenanceMode: false,
  contact: '',
};

export const DEFAULT_SEO_SETTINGS: SeoSettings = {
  title: 'AI问答 - 智能问答与 AI 绘画工作台',
  description:
    'AI问答是一个集 AI 智能问答与 AI 绘画于一体的轻量级 AI 应用平台，支持多模型对话、流式输出与 AI 图片生成。',
  keywords: 'AI问答,AI绘画,DeepSeek,ChatGPT,AI工作台',
  shareTitle: 'AI问答 - 智能问答与 AI 绘画工作台',
  shareDescription: '多模型 AI 问答与 AI 绘画，一站式智能工作台。',
  shareCover: '',
  siteUrl: '',
};

export const DEFAULT_QUOTA_SETTINGS: QuotaSettings = {
  allowGuest: false,
  dailyChatLimit: 20,
  dailyImageLimit: 2,
  globalDailyApiLimit: 2000,
  globalDailyCostLimit: 50,
  maxConcurrentRequests: 3,
  modelDailyLimits: {},
};

export const DEFAULT_SMTP_SETTINGS: SmtpSettingsInput = {
  host: '',
  port: 465,
  secure: true,
  user: '',
  pass: '',
  fromEmail: '',
  fromName: 'AI问答',
  enabled: false,
};

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  maxLoginAttempts: 10,
  loginLockMinutes: 15,
  maxUploadSizeMb: 10,
};
