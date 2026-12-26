import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Info, RefreshCw, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';

import { getConversation, streamChat } from '@client/src/api/chat';
import { listModels } from '@client/src/api/ai';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useAuth } from '@client/src/contexts/AuthContext';
import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import { useNoIndex } from '@client/src/hooks/useNoIndex';
import { MobileMenuButton } from '@client/src/components/layout/AppLayout';
import { ModelSelector } from '@client/src/components/layout/ModelSelector';
import { UserMenu } from '@client/src/components/layout/UserMenu';
import { ChatComposer } from '@client/src/components/chat/ChatComposer';
import { ChatMessageView } from '@client/src/components/chat/ChatMessageView';
import { Alert, AlertDescription, AlertTitle } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@client/src/lib/utils';
import type {
  ChatMessageItem,
  ChatRequest,
  MessageStatus,
  PublicModel,
} from '@shared/api.interface';

interface OptimisticPayload {
  userContent?: string;
  editMessageId?: string;
  regenerate?: boolean;
}

const MODEL_STORAGE_KEY = 'aiqa_chat_model';

const DEFAULT_PROMPTS = [
  { label: 'AI写作', prompt: '请帮我写一篇关于高效工作方法的短文，语言流畅、结构清晰。' },
  { label: '学习答疑', prompt: '请用通俗易懂的方式解释一下什么是大语言模型。' },
  { label: '代码编程', prompt: '请帮我用 TypeScript 写一个防抖函数，并说明实现思路。' },
  { label: '办公助手', prompt: '请帮我整理一份周例会会议纪要模板。' },
];

const ChatPage: React.FC = () => {
  const { id: routeId } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, initializing } = useAuth();
  const { config } = useSiteConfig();
  useNoIndex(Boolean(routeId));

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [conversationTitle, setConversationTitle] = useState('');
  const [input, setInput] = useState('');
  const [generating, setGenerating] = useState(false);
  const [selectedModelId, setSelectedModelId] = useState<string>(() => {
    try {
      return localStorage.getItem(MODEL_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [loadError, setLoadError] = useState('');
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const streamingConversationIdRef = useRef('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const newChatStamp = (location.state as { newChat?: number } | null)?.newChat;

  const modelsQuery = useQuery({
    queryKey: ['models', 'chat'],
    queryFn: () => listModels('chat'),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const models: PublicModel[] = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);

  useEffect(() => {
    if (!modelsQuery.data) return;
    if (modelsQuery.data.length === 0) return;
    setSelectedModelId((prev) => {
      if (prev && modelsQuery.data.some((item) => item.id === prev)) return prev;
      const fallback = modelsQuery.data.find((item) => item.isDefault) ?? modelsQuery.data[0];
      try {
        localStorage.setItem(MODEL_STORAGE_KEY, fallback.id);
      } catch {
        // ignore
      }
      return fallback.id;
    });
  }, [modelsQuery.data]);

  const detailQuery = useQuery({
    queryKey: ['conversation', routeId],
    queryFn: () => getConversation(routeId as string),
    enabled: Boolean(routeId && user && !initializing),
    retry: false,
  });

  useEffect(() => {
    if (!routeId) {
      if (streamingConversationIdRef.current) return;
      setMessages([]);
      setConversationTitle('');
      setLoadError('');
      return;
    }
    if (streamingConversationIdRef.current === routeId) return;
    setMessages([]);
    setLoadError('');
  }, [routeId]);

  useEffect(() => {
    if (!routeId) return;
    const data = detailQuery.data;
    if (!data || data.conversation.id !== routeId) return;
    if (streamingConversationIdRef.current === routeId) return;
    setMessages(data.messages);
    setConversationTitle(data.conversation.title);
    setLoadError('');
  }, [detailQuery.data, routeId]);

  useEffect(() => {
    if (!routeId) return;
    if (detailQuery.isError) {
      setLoadError(extractErrorMessage(detailQuery.error, '对话加载失败'));
    }
  }, [detailQuery.isError, detailQuery.error, routeId]);

  useEffect(() => {
    if (!newChatStamp) return;
    abortRef.current?.abort();
    abortRef.current = null;
    streamingConversationIdRef.current = '';
    setMessages([]);
    setConversationTitle('');
    setInput('');
    setGenerating(false);
    setLoadError('');
  }, [newChatStamp]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, generating]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const selectedModel = useMemo(
    () => models.find((item) => item.id === selectedModelId),
    [models, selectedModelId],
  );

  const handleModelChange = useCallback((value: string): void => {
    setSelectedModelId(value);
    try {
      localStorage.setItem(MODEL_STORAGE_KEY, value);
    } catch {
      // ignore
    }
  }, []);

  const runStream = useCallback(
    async (payload: ChatRequest, optimistic: OptimisticPayload): Promise<void> => {
      if (!selectedModelId) {
        toast.error('暂无可用模型，请联系管理员配置');
        return;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setGenerating(true);
      setLoadError('');

      const tempAssistantId = `temp-assistant-${Date.now()}`;
      const tempUserId = `temp-user-${Date.now()}`;
      const modelName = selectedModel?.displayName ?? '';

      setMessages((prev) => {
        let next = [...prev];
        if (optimistic.regenerate) {
          while (next.length > 0 && next[next.length - 1].role === 'assistant') {
            next = next.slice(0, -1);
          }
        } else if (optimistic.editMessageId && optimistic.userContent !== undefined) {
          const index = next.findIndex((item) => item.id === optimistic.editMessageId);
          if (index >= 0) {
            next = next.slice(0, index + 1);
            next[index] = { ...next[index], content: optimistic.userContent };
          }
        } else if (optimistic.userContent !== undefined) {
          next.push({
            id: tempUserId,
            conversationId: routeId ?? '',
            role: 'user',
            content: optimistic.userContent,
            modelName,
            status: 'done',
            promptTokens: null,
            completionTokens: null,
            errorMessage: null,
            createdAt: new Date().toISOString(),
          });
        }
        next.push({
          id: tempAssistantId,
          conversationId: routeId ?? '',
          role: 'assistant',
          content: '',
          modelName,
          status: 'streaming',
          promptTokens: null,
          completionTokens: null,
          errorMessage: null,
          createdAt: new Date().toISOString(),
        });
        return next;
      });

      let currentConversationId = routeId ?? '';
      try {
        await streamChat(payload, {
          signal: controller.signal,
          onEvent: (event) => {
            if (event.type === 'meta') {
              currentConversationId = event.conversationId;
              streamingConversationIdRef.current = event.conversationId;
              setConversationTitle(event.title);
              setMessages((prev) =>
                prev.map((item) => {
                  if (item.id === tempAssistantId) {
                    return { ...item, conversationId: event.conversationId, modelName: event.modelName };
                  }
                  if (item.id === tempUserId) {
                    return {
                      ...item,
                      id: event.userMessage?.id ?? item.id,
                      conversationId: event.conversationId,
                    };
                  }
                  if (optimistic.editMessageId && item.id === optimistic.editMessageId && event.userMessage) {
                    return { ...item, content: event.userMessage.content };
                  }
                  return item;
                }),
              );
              if (routeId !== event.conversationId) {
                navigate(`/chat/${event.conversationId}`, { replace: true, state: { streaming: true } });
              }
            } else if (event.type === 'delta') {
              setMessages((prev) =>
                prev.map((item) =>
                  item.id === tempAssistantId
                    ? { ...item, content: item.content + event.content }
                    : item,
                ),
              );
            } else if (event.type === 'done') {
              setMessages((prev) =>
                prev.map((item) =>
                  item.id === tempAssistantId
                    ? {
                        ...item,
                        content: event.content || item.content,
                        status: event.status,
                        promptTokens: event.promptTokens,
                        completionTokens: event.completionTokens,
                      }
                    : item,
                ),
              );
            } else if (event.type === 'error') {
              setMessages((prev) =>
                prev.map((item) =>
                  item.id === tempAssistantId
                    ? { ...item, status: 'error' as MessageStatus, errorMessage: event.message }
                    : item,
                ),
              );
            }
          },
        });
      } catch (error) {
        const message = extractErrorMessage(error, '发送失败，请稍后重试');
        toast.error(message);
        setMessages((prev) =>
          prev.map((item) =>
            item.id === tempAssistantId
              ? { ...item, status: 'error' as MessageStatus, errorMessage: message }
              : item,
          ),
        );
      } finally {
        if (controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((item) =>
              item.id === tempAssistantId && item.status === 'streaming'
                ? { ...item, status: 'stopped' as MessageStatus }
                : item,
            ),
          );
        }
        setGenerating(false);
        abortRef.current = null;
        void queryClient.invalidateQueries({ queryKey: ['conversations'] });
        void queryClient.invalidateQueries({ queryKey: ['usage-today'] });
        const convId = currentConversationId;
        window.setTimeout(() => {
          if (!convId) return;
          if (streamingConversationIdRef.current === convId) {
            streamingConversationIdRef.current = '';
          }
          void queryClient.invalidateQueries({ queryKey: ['conversation', convId] });
        }, 400);
      }
    },
    [navigate, queryClient, routeId, selectedModel, selectedModelId],
  );

  const handleSubmit = useCallback((): void => {
    const content = input.trim();
    if (!content || generating) return;
    if (!user) {
      navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return;
    }
    if (!config?.chatEnabled) {
      toast.error('AI 问答功能暂未开放');
      return;
    }
    if (!selectedModelId) {
      toast.error('暂无可用模型，请联系管理员配置');
      return;
    }
    setInput('');
    void runStream(
      { conversationId: routeId || undefined, modelId: selectedModelId, content },
      { userContent: content },
    );
  }, [config, generating, input, location.pathname, location.search, navigate, routeId, runStream, selectedModelId, user]);

  const handleStop = useCallback((): void => {
    abortRef.current?.abort();
  }, []);

  const handleRegenerate = useCallback((): void => {
    if (!routeId || generating || !selectedModelId) return;
    void runStream(
      { conversationId: routeId, modelId: selectedModelId, regenerate: true },
      { regenerate: true },
    );
  }, [generating, routeId, runStream, selectedModelId]);

  const handleEdit = useCallback(
    (messageId: string, content: string): void => {
      if (!routeId || generating || !selectedModelId) return;
      void runStream(
        { conversationId: routeId, modelId: selectedModelId, editMessageId: messageId, content },
        { editMessageId: messageId, userContent: content },
      );
    },
    [generating, routeId, runStream, selectedModelId],
  );

  const quickPrompts =
    config?.quickPrompts && config.quickPrompts.length > 0 ? config.quickPrompts : DEFAULT_PROMPTS;
  const welcomeText = config?.welcomeText || '今天想聊些什么？';
  const siteName = config?.siteName || 'AI问答';
  const showWelcome = !routeId && messages.length === 0 && !generating;
  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return '';
  }, [messages]);
  const hasAssistant = messages.some((item) => item.role === 'assistant');

  const header = (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/80 px-3 backdrop-blur md:px-6">
      <div className="flex min-w-0 items-center gap-1">
        <MobileMenuButton />
        <ModelSelector
          models={models}
          value={selectedModelId}
          onChange={handleModelChange}
          loading={modelsQuery.isLoading}
        />
        {routeId && conversationTitle ? (
          <span className="hidden truncate text-sm text-muted-foreground lg:inline">
            / {conversationTitle}
          </span>
        ) : null}
      </div>
      <UserMenu />
    </header>
  );

  const composer = (
    <ChatComposer
      value={input}
      onChange={setInput}
      onSubmit={handleSubmit}
      onStop={handleStop}
      generating={generating}
      disabled={!config?.chatEnabled || models.length === 0}
      modelSelector={
        <ModelSelector
          models={models}
          value={selectedModelId}
          onChange={handleModelChange}
          loading={modelsQuery.isLoading}
          className="h-8 w-auto max-w-[240px] rounded-full bg-muted/60 px-2.5 text-xs hover:bg-muted"
        />
      }
      autoFocus={showWelcome}
      placeholder={
        !config?.chatEnabled
          ? 'AI 问答功能暂未开放'
          : models.length === 0
            ? '暂无可用模型，请联系管理员配置'
            : user
              ? '输入你的问题，按 Enter 发送，Shift + Enter 换行'
              : '登录后即可开始提问'
      }
    />
  );

  const announcement =
    config?.announcement && !announcementDismissed ? (
      <div className="mx-auto mb-4 flex w-full max-w-3xl items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-foreground/90">
          {config.announcement}
        </p>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => setAnnouncementDismissed(true)}
          aria-label="关闭公告"
        >
          <X className="size-4" />
        </button>
      </div>
    ) : null;

  const maintenance =
    config?.maintenanceMode ? (
      <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-4 text-center">
        <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <AlertTriangle className="size-7" />
        </span>
        <h1 className="text-xl font-semibold">网站维护中</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          我们正在进行系统维护，请稍后再访问。{config.contact ? `如有疑问请联系：${config.contact}` : ''}
        </p>
      </div>
    ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {header}

      {maintenance ? (
        maintenance
      ) : showWelcome ? (
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-4 py-8 md:px-6">
            {announcement}
            <div className="mb-6 flex flex-col items-center text-center">
              <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Sparkles className="size-6" />
              </span>
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{welcomeText}</h1>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
                {config?.siteDescription || '集 AI 智能问答与 AI 绘画于一体的轻量级 AI 工作台'}
              </p>
            </div>

            {composer}

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {quickPrompts.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setInput(item.prompt)}
                  className="rounded-full border bg-background px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                >
                  {item.label}
                </button>
              ))}
            </div>

            {models.length === 0 && !modelsQuery.isLoading ? (
              <Alert variant="warning" className="mt-5">
                <AlertTriangle className="size-4" />
                <AlertTitle>暂无可用对话模型</AlertTitle>
                <AlertDescription>
                  请管理员进入管理后台，在「API 与模型」中填写 API 密钥并启用模型。
                </AlertDescription>
              </Alert>
            ) : null}

            {!user && !initializing ? (
              <div className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <span>登录后即可开始对话并保存历史记录</span>
                <Button
                  variant="ghost"
                  className="h-auto px-1 text-primary"
                  onClick={() => navigate('/login')}
                >
                  去登录
                </Button>
              </div>
            ) : null}
            <p className="mt-8 text-center text-xs text-muted-foreground">{siteName}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-6">
              {announcement}
              {detailQuery.isLoading && routeId && messages.length === 0 ? (
                <div className="space-y-6">
                  {Array.from({ length: 3 }).map((_, index) => (
                    <div key={index} className="space-y-3">
                      <div className="flex justify-end">
                        <Skeleton className="h-10 w-2/3 rounded-2xl" />
                      </div>
                      <div className="flex gap-3">
                        <Skeleton className="size-8 shrink-0 rounded-full" />
                        <div className="flex-1 space-y-2">
                          <Skeleton className="h-4 w-1/4" />
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-5/6" />
                          <Skeleton className="h-4 w-2/3" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <AlertTriangle className="mb-3 size-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">{loadError}</p>
                  <div className="mt-4 flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => void detailQuery.refetch()}>
                      <RefreshCw className="size-3.5" />
                      重试
                    </Button>
                    <Button size="sm" onClick={() => navigate('/')}>
                      <ArrowLeft className="size-3.5" />
                      返回新对话
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((message) => (
                    <ChatMessageView
                      key={message.id}
                      message={message}
                      streaming={generating && message.status === 'streaming'}
                      isLastAssistant={message.id === lastAssistantId}
                      onRegenerate={message.role === 'assistant' ? handleRegenerate : undefined}
                      onEdit={message.role === 'user' ? (content) => handleEdit(message.id, content) : undefined}
                      editable={message.role === 'user' && !generating}
                      busy={generating}
                    />
                  ))}
                  {generating && !hasAssistant ? null : null}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>
          </div>

          <div className={cn('shrink-0 border-t bg-background/95 px-4 pt-3 backdrop-blur md:px-6')}>
            <div className="mx-auto w-full max-w-3xl pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {composer}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default ChatPage;
