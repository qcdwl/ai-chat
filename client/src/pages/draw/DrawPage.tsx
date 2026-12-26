import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Brush,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Maximize2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  deleteArtwork,
  generateImage,
  getImageTask,
  getUsageToday,
  listArtworks,
  listModels,
} from '@client/src/api/ai';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useAuth } from '@client/src/contexts/AuthContext';
import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import { MobileMenuButton } from '@client/src/components/layout/AppLayout';
import { UserMenu } from '@client/src/components/layout/UserMenu';
import ImageLightbox, { type LightboxImage } from '@client/src/components/ImageLightbox';
import { Alert, AlertDescription, AlertTitle } from '@client/src/components/ui/alert';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@client/src/components/ui/empty';
import { Image } from '@client/src/components/ui/image';
import { Progress } from '@client/src/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Textarea } from '@client/src/components/ui/textarea';
import { cn, toAbsoluteUrl } from '@client/src/lib/utils';
import type {
  ArtworkItem,
  GenerateImageRequest,
  ImageTaskItem,
  PublicModel,
  TaskStatus,
} from '@shared/api.interface';
import { IMAGE_RATIOS, IMAGE_SIZES, TASK_STATUS_LABELS } from '@shared/api.interface';
import { resolveImagePixels } from '@shared/image-dimensions';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface RefImage {
  url: string;
  filePath?: string;
  name: string;
}

const DRAW_MODEL_KEY = 'aiqa_draw_model';
const MAX_UPLOAD_MB = 10;

type LightboxState =
  | { kind: 'artwork'; index: number }
  | { kind: 'task'; index: number }
  | { kind: 'ref'; index: number };

function isDimensionMismatch(
  width: number | null | undefined,
  height: number | null | undefined,
  expected: { width: number; height: number } | null,
): boolean {
  if (!width || !height || !expected) return false;
  return width !== expected.width || height !== expected.height;
}

const statusBadgeVariant: Record<TaskStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  running: 'secondary',
  succeeded: 'default',
  failed: 'destructive',
};

const DrawPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { config } = useSiteConfig();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [prompt, setPrompt] = useState('');
  const [selectedModelId, setSelectedModelId] = useState<string>(() => {
    try {
      return localStorage.getItem(DRAW_MODEL_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [imageSize, setImageSize] = useState<string>('1K');
  const [count, setCount] = useState<number>(1);
  const [refImages, setRefImages] = useState<RefImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [activeTask, setActiveTask] = useState<ImageTaskItem | null>(null);
  const [lastPayload, setLastPayload] = useState<GenerateImageRequest | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArtworkItem | null>(null);

  const modelsQuery = useQuery({
    queryKey: ['models', 'image'],
    queryFn: () => listModels('image'),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  const models: PublicModel[] = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);

  const usageQuery = useQuery({
    queryKey: ['usage-today'],
    queryFn: getUsageToday,
    enabled: Boolean(user),
    retry: false,
  });

  const artworksQuery = useInfiniteQuery({
    queryKey: ['artworks'],
    queryFn: ({ pageParam }) => listArtworks(pageParam, 24),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled: Boolean(user),
    retry: false,
  });
  const artworks = useMemo(
    () => artworksQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [artworksQuery.data],
  );

  const selectedModel = useMemo(
    () => models.find((item) => item.id === selectedModelId),
    [models, selectedModelId],
  );

  useEffect(() => {
    if (models.length === 0) return;
    setSelectedModelId((prev) => {
      if (prev && models.some((item) => item.id === prev)) return prev;
      const fallback = models.find((item) => item.isDefault) ?? models[0];
      try {
        localStorage.setItem(DRAW_MODEL_KEY, fallback.id);
      } catch {
        // ignore
      }
      return fallback.id;
    });
  }, [models]);

  useEffect(() => {
    if (!selectedModel) return;
    const ratios = selectedModel.config.ratios ?? [...IMAGE_RATIOS];
    const sizes = selectedModel.config.imageSizes ?? [...IMAGE_SIZES];
    setAspectRatio((prev) => {
      if (prev === 'auto' && selectedModel.config.supportsAuto) return prev;
      return ratios.includes(prev) ? prev : ratios[0];
    });
    setImageSize((prev) => (sizes.includes(prev) ? prev : sizes[0]));
  }, [selectedModel]);

  const generateMutation = useMutation({
    mutationFn: (payload: GenerateImageRequest) => generateImage(payload),
    retry: false,
    onSuccess: (task) => {
      setActiveTask(task);
      void queryClient.invalidateQueries({ queryKey: ['usage-today'] });
    },
    onError: (error) => {
      toast.error(extractErrorMessage(error, '提交生成任务失败'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteArtwork(id),
    retry: false,
    onSuccess: () => {
      toast.success('作品已删除');
      setDeleteTarget(null);
      setLightbox(null);
      void queryClient.invalidateQueries({ queryKey: ['artworks'] });
    },
    onError: (error) => toast.error(extractErrorMessage(error, '删除作品失败')),
  });

  const taskRunning =
    activeTask !== null && (activeTask.status === 'pending' || activeTask.status === 'running');
  const activeTaskId = activeTask?.id ?? '';
  const activeTaskStatus = activeTask?.status ?? '';

  useEffect(() => {
    if (!activeTaskId) return;
    if (activeTaskStatus !== 'pending' && activeTaskStatus !== 'running') return;
    const taskId = activeTaskId;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const next = await getImageTask(taskId);
        if (cancelled) return;
        setActiveTask(next);
        if (next.status === 'succeeded' || next.status === 'failed') {
          window.clearInterval(timer);
          void queryClient.invalidateQueries({ queryKey: ['artworks'] });
          void queryClient.invalidateQueries({ queryKey: ['usage-today'] });
          if (next.status === 'succeeded') toast.success('图片生成完成');
          else toast.error(next.errorMessage || '图片生成失败');
        }
      } catch (error) {
        if (cancelled) return;
        window.clearInterval(timer);
        toast.error(extractErrorMessage(error, '查询生成状态失败'));
      }
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTaskId, activeTaskStatus, queryClient]);

  const handleModelChange = useCallback((value: string): void => {
    setSelectedModelId(value);
    try {
      localStorage.setItem(DRAW_MODEL_KEY, value);
    } catch {
      // ignore
    }
  }, []);

  const uploadFiles = useCallback(
    async (files: File[]): Promise<void> => {
      if (!selectedModel) return;
      const maxRefImages = selectedModel.config.maxRefImages ?? 0;
      if (maxRefImages <= 0) {
        toast.error('当前模型不支持参考图');
        return;
      }
      const remaining = maxRefImages - refImages.length;
      if (remaining <= 0) {
        toast.error(`最多上传 ${maxRefImages} 张参考图`);
        return;
      }
      const validFiles: File[] = [];
      for (const file of files.slice(0, remaining)) {
        if (!file.type.startsWith('image/')) {
          toast.error(`${file.name} 不是图片文件`);
          continue;
        }
        if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
          toast.error(`${file.name} 超过 ${MAX_UPLOAD_MB}MB 限制`);
          continue;
        }
        validFiles.push(file);
      }
      if (validFiles.length === 0) return;
      setUploading(true);
      try {
        const [{ getDataloom }, { getDefaultBucketId }] = await Promise.all([
          import('@lark-apaas/client-toolkit/dataloom'),
          import('@lark-apaas/client-toolkit/tools/storage'),
        ]);
        const dataloom = await getDataloom();
        const bucket = dataloom.storage.from(getDefaultBucketId());
        const uploaded: RefImage[] = [];
        for (const file of validFiles) {
          const { data, error } = await bucket.uploadFile(file);
          if (error || !data) {
            throw new Error(error && 'error_msg' in error ? String(error.error_msg) : '上传失败');
          }
          uploaded.push({ url: data.download_url, filePath: data.file_path, name: file.name });
          await new Promise((resolve) => window.setTimeout(resolve, 200));
        }
        setRefImages((prev) => [...prev, ...uploaded].slice(0, maxRefImages));
        toast.success(`已上传 ${uploaded.length} 张参考图`);
      } catch (error) {
        toast.error(extractErrorMessage(error, '参考图上传失败，请稍后重试'));
      } finally {
        setUploading(false);
      }
    },
    [refImages.length, selectedModel],
  );

  const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) void uploadFiles(files);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDragOver(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) void uploadFiles(files);
  };

  const submitGenerate = useCallback(
    (payload: GenerateImageRequest): void => {
      if (!user) {
        navigate('/login', { state: { from: '/draw' } });
        return;
      }
      if (!config?.imageEnabled) {
        toast.error('AI 绘画功能暂未开放');
        return;
      }
      setLastPayload(payload);
      generateMutation.mutate(payload);
    },
    [config, generateMutation, navigate, user],
  );

  const handleGenerate = (): void => {
    const text = prompt.trim();
    if (!text) {
      toast.error('请输入绘画提示词');
      return;
    }
    if (!selectedModel) {
      toast.error('请选择绘画模型');
      return;
    }
    const maxRefImages = selectedModel.config.maxRefImages ?? 0;
    if (refImages.length > maxRefImages) {
      toast.error(`当前模型最多支持 ${maxRefImages} 张参考图`);
      return;
    }
    submitGenerate({
      modelId: selectedModel.id,
      prompt: text,
      aspectRatio: aspectRatio === 'auto' ? undefined : aspectRatio,
      imageSize: imageSize || undefined,
      count,
      refUrls: refImages.map((item) => item.url),
    });
  };

  const copyPrompt = async (text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('提示词已复制');
    } catch {
      toast.error('复制失败，请手动选择文本复制');
    }
  };

  const regenerateFromPayload = (): void => {
    if (!lastPayload) return;
    submitGenerate(lastPayload);
  };

  const regenerateFromArtwork = (artwork: ArtworkItem): void => {
    const matched =
      models.find((item) => item.displayName === artwork.modelName) ?? selectedModel;
    if (!matched) {
      toast.error('对应模型已不可用，请重新选择模型');
      return;
    }
    const ratios = matched.config.ratios ?? [...IMAGE_RATIOS];
    const sizes = matched.config.imageSizes ?? [...IMAGE_SIZES];
    const nextRatio =
      artwork.aspectRatio && ratios.includes(artwork.aspectRatio) ? artwork.aspectRatio : ratios[0];
    const nextSize =
      artwork.imageSize && sizes.includes(artwork.imageSize) ? artwork.imageSize : sizes[0];
    setSelectedModelId(matched.id);
    setPrompt(artwork.prompt);
    setAspectRatio(nextRatio);
    setImageSize(nextSize);
    setCount(1);
    setRefImages(artwork.refUrls.map((url, index) => ({ url, name: `参考图 ${index + 1}` })));
    setLightbox(null);
    submitGenerate({
      modelId: matched.id,
      prompt: artwork.prompt,
      aspectRatio: nextRatio,
      imageSize: nextSize,
      count: 1,
      refUrls: artwork.refUrls,
    });
  };

  const lightboxImages: LightboxImage[] = useMemo(() => {
    if (!lightbox) return [];
    if (lightbox.kind === 'artwork') {
      return artworks.map((item) => ({
        url: item.imageUrl,
        alt: item.prompt.slice(0, 30),
        width: item.imageWidth ?? undefined,
        height: item.imageHeight ?? undefined,
      }));
    }
    if (lightbox.kind === 'task') {
      return (
        activeTask?.results.map((item, index) => ({
          url: item.url,
          alt: `生成结果 ${index + 1}`,
          width: item.width ?? undefined,
          height: item.height ?? undefined,
        })) ?? []
      );
    }
    return refImages.map((item, index) => ({
      url: item.url,
      alt: item.name || `参考图 ${index + 1}`,
    }));
  }, [activeTask, artworks, lightbox, refImages]);
  const taskExpectedPixels = activeTask
    ? resolveImagePixels(activeTask.aspectRatio, activeTask.imageSize)
    : null;

  const ratios = selectedModel?.config.ratios ?? [...IMAGE_RATIOS];
  const sizes = selectedModel?.config.imageSizes ?? [...IMAGE_SIZES];
  const maxRefImages = selectedModel?.config.maxRefImages ?? 0;
  const supportsAuto = selectedModel?.config.supportsAuto ?? false;
  const ratioOptions = supportsAuto ? [...ratios, 'auto'] : ratios;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/80 px-3 backdrop-blur md:px-6">
        <div className="flex items-center gap-2">
          <MobileMenuButton />
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Brush className="size-[18px]" />
          </span>
          <h1 className="text-base font-semibold">AI 绘画</h1>
        </div>
        <UserMenu />
      </header>

      {config?.maintenanceMode ? (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
          网站正在维护中，请稍后再试。
        </div>
      ) : (
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-6">
            {!config?.imageEnabled ? (
              <Alert variant="warning" className="mb-4">
                <AlertTriangle className="size-4" />
                <AlertTitle>AI 绘画功能暂未开放</AlertTitle>
                <AlertDescription>管理员开启后即可使用。</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
              <Card className="h-fit lg:sticky lg:top-4">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">创作设置</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="draw-prompt" className="text-sm font-medium">
                        绘画提示词
                      </label>
                      <span className="text-xs text-muted-foreground">{prompt.length}/2000</span>
                    </div>
                    <Textarea
                      id="draw-prompt"
                      value={prompt}
                      onChange={(event) => setPrompt(event.target.value)}
                      maxLength={2000}
                      rows={5}
                      placeholder="描述你想要的画面，例如：一只橘猫坐在窗台上看日落，温暖的光线，胶片质感"
                      className="resize-y"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">参考图片</span>
                      <span className="text-xs text-muted-foreground">
                        {refImages.length}/{maxRefImages}
                      </span>
                    </div>
                    {maxRefImages > 0 ? (
                      <>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => fileInputRef.current?.click()}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              fileInputRef.current?.click();
                            }
                          }}
                          onDragOver={(event) => {
                            event.preventDefault();
                            setDragOver(true);
                          }}
                          onDragLeave={() => setDragOver(false)}
                          onDrop={handleDrop}
                          className={cn(
                            'flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-5 text-center transition-colors',
                            dragOver ? 'border-primary bg-primary/5' : 'hover:border-primary/50 hover:bg-muted/40',
                          )}
                          aria-label="上传参考图片"
                        >
                          {uploading ? (
                            <Loader2 className="size-5 animate-spin text-muted-foreground" />
                          ) : (
                            <ImagePlus className="size-5 text-muted-foreground" />
                          )}
                          <p className="text-xs text-muted-foreground">
                            点击上传或拖拽图片到此处（最多 {maxRefImages} 张，单张 ≤ {MAX_UPLOAD_MB}MB）
                          </p>
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={handleFileInputChange}
                        />
                      </>
                    ) : (
                      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                        当前模型不支持参考图
                      </p>
                    )}
                    {refImages.length > 0 ? (
                      <div className="grid grid-cols-3 gap-2">
                        {refImages.map((item, index) => (
                          <div key={`${item.url}-${index}`} className="group relative aspect-square overflow-hidden rounded-lg border">
                            <button
                              type="button"
                              className="block size-full cursor-zoom-in"
                              onClick={() => setLightbox({ kind: 'ref', index })}
                              aria-label={`查看参考图 ${index + 1}`}
                            >
                              <Image
                                src={item.url}
                                alt={item.name}
                                width={640}
                                breakpoints={[]}
                                quality={80}
                                format="webp"
                                className="size-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setRefImages((prev) => prev.filter((_, i) => i !== index))}
                              className="absolute right-1 top-1 z-10 flex size-6 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm"
                              aria-label={`删除参考图 ${index + 1}`}
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">绘画模型</label>
                    {modelsQuery.isLoading ? (
                      <Skeleton className="h-9 w-full rounded-md" />
                    ) : models.length === 0 ? (
                      <Alert variant="warning">
                        <AlertTriangle className="size-4" />
                        <AlertTitle>暂无可用绘画模型</AlertTitle>
                        <AlertDescription>
                          请管理员在管理后台「API 与模型」中添加并启用绘画模型。
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <Select value={selectedModelId} onValueChange={handleModelChange}>
                        <SelectTrigger className="w-full" aria-label="选择绘画模型">
                          <SelectValue placeholder="选择绘画模型" />
                        </SelectTrigger>
                        <SelectContent>
                          {models.map((model) => (
                            <SelectItem key={model.id} value={model.id}>
                              {model.displayName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-sm font-medium">图片比例</span>
                    <div className="flex flex-wrap gap-2">
                      {ratioOptions.map((ratio) => (
                        <Button
                          key={ratio}
                          type="button"
                          size="sm"
                          variant={aspectRatio === ratio ? 'default' : 'outline'}
                          onClick={() => setAspectRatio(ratio)}
                          aria-pressed={aspectRatio === ratio}
                        >
                          {ratio === 'auto' ? '自动' : ratio}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {sizes.length > 0 ? (
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">图片尺寸</span>
                      <div className="flex flex-wrap gap-2">
                        {sizes.map((size) => (
                          <Button
                            key={size}
                            type="button"
                            size="sm"
                            variant={imageSize === size ? 'default' : 'outline'}
                            onClick={() => setImageSize(size)}
                            aria-pressed={imageSize === size}
                          >
                            {size}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <span className="text-sm font-medium">生成数量</span>
                    <Select value={String(count)} onValueChange={(value) => setCount(Number(value))}>
                      <SelectTrigger className="w-full" aria-label="生成数量">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 2, 3, 4].map((value) => (
                          <SelectItem key={value} value={String(value)}>
                            {value} 张
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    type="button"
                    className="w-full"
                    disabled={
                      generateMutation.isPending ||
                      taskRunning ||
                      !config?.imageEnabled ||
                      models.length === 0
                    }
                    onClick={handleGenerate}
                  >
                    {generateMutation.isPending || taskRunning ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        生成中...
                      </>
                    ) : (
                      <>
                        <Brush className="size-4" />
                        生成图片
                      </>
                    )}
                  </Button>

                  {user && usageQuery.data ? (
                    <p className="text-center text-xs text-muted-foreground">
                      今日已生成 {usageQuery.data.imageCount} 张
                      {usageQuery.data.unlimited
                        ? '（管理员不受次数限制）'
                        : `，剩余 ${usageQuery.data.imageRemaining} / ${usageQuery.data.imageLimit} 张`}
                    </p>
                  ) : null}
                  {!user ? (
                    <p className="text-center text-xs text-muted-foreground">
                      <button
                        type="button"
                        className="text-primary underline-offset-2 hover:underline"
                        onClick={() => navigate('/login', { state: { from: '/draw' } })}
                      >
                        登录
                      </button>{' '}
                      后即可生成图片并保存历史作品
                    </p>
                  ) : null}
                </CardContent>
              </Card>

              <div className="min-w-0 space-y-6">
                {activeTask ? (
                  <Card>
                    <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 pb-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <CardTitle className="text-base">当前任务</CardTitle>
                        <Badge variant={statusBadgeVariant[activeTask.status]}>
                          {TASK_STATUS_LABELS[activeTask.status]}
                        </Badge>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {activeTask.modelName} · {activeTask.aspectRatio || '自动'}
                        {activeTask.imageSize ? ` · ${activeTask.imageSize}` : ''}
                      </span>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="whitespace-pre-wrap break-words rounded-lg bg-muted/50 px-3 py-2 text-sm text-foreground/90">
                        {activeTask.prompt}
                      </p>

                      {taskRunning ? (
                        <div className="space-y-2">
                          <Progress value={activeTask.progress ?? 0} />
                          <p className="text-xs text-muted-foreground">
                            {activeTask.progress !== null
                              ? `生成进度 ${activeTask.progress}%`
                              : '任务已提交，等待图片服务处理...'}
                          </p>
                        </div>
                      ) : null}

                      {activeTask.status === 'failed' ? (
                        <Alert variant="destructive">
                          <AlertTriangle className="size-4" />
                          <AlertTitle>生成失败</AlertTitle>
                          <AlertDescription className="space-y-2">
                            <p>{activeTask.errorMessage || '图片生成失败，请稍后重试'}</p>
                            {lastPayload ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={generateMutation.isPending}
                                onClick={regenerateFromPayload}
                              >
                                <RefreshCw className="size-3.5" />
                                重新生成
                              </Button>
                            ) : null}
                          </AlertDescription>
                        </Alert>
                      ) : null}

                      {activeTask.results.length > 0 ? (
                        <div
                          className={cn(
                            'grid gap-3',
                            activeTask.results.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
                          )}
                        >
                          {activeTask.results.map((result, index) => {
                            const mismatch = isDimensionMismatch(
                              result.width,
                              result.height,
                              taskExpectedPixels,
                            );
                            return (
                              <div key={`${result.url}-${index}`} className="overflow-hidden rounded-xl border bg-muted/30">
                                <button
                                  type="button"
                                  className="block w-full cursor-zoom-in"
                                  onClick={() => setLightbox({ kind: 'task', index })}
                                  aria-label={`放大查看生成结果 ${index + 1}`}
                                >
                                  <Image
                                    src={result.url}
                                    alt={`生成结果 ${index + 1}`}
                                    width={640}
                                    breakpoints={[]}
                                    quality={80}
                                    format="webp"
                                    className="max-h-[420px] w-full object-contain"
                                  />
                                </button>
                                <div className="flex flex-wrap items-center justify-between gap-1 border-t px-3 py-2 text-xs">
                                  <span className="text-muted-foreground">
                                    {result.width && result.height
                                      ? `实际尺寸 ${result.width}x${result.height}`
                                      : '实际尺寸待获取'}
                                  </span>
                                  {mismatch && taskExpectedPixels ? (
                                    <span className="text-destructive">
                                      与所选 {activeTask.aspectRatio || '自动'}{' '}
                                      {activeTask.imageSize || ''}（期望{' '}
                                      {taskExpectedPixels.width}x{taskExpectedPixels.height}）不一致
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {activeTask.status === 'succeeded' ? (
                        <div className="flex flex-wrap gap-2">
                          {lastPayload ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={generateMutation.isPending || taskRunning}
                              onClick={regenerateFromPayload}
                            >
                              <RefreshCw className="size-3.5" />
                              使用原参数再次生成
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => void copyPrompt(activeTask.prompt)}
                          >
                            <Copy className="size-3.5" />
                            复制提示词
                          </Button>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                ) : null}

                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-semibold">历史作品</h2>
                    {user && artworks.length > 0 ? (
                      <span className="text-xs text-muted-foreground">共 {artworks.length} 张</span>
                    ) : null}
                  </div>

                  {!user ? (
                    <Empty className="border">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Brush className="size-5" />
                        </EmptyMedia>
                        <EmptyTitle>登录后查看历史作品</EmptyTitle>
                        <EmptyDescription>
                          你的每一幅 AI 绘画作品都会保存在个人作品中，仅自己可见。
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : artworksQuery.isLoading ? (
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                      {Array.from({ length: 8 }).map((_, index) => (
                        <Skeleton key={index} className="aspect-square w-full rounded-xl" />
                      ))}
                    </div>
                  ) : artworksQuery.isError ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl border py-10 text-sm text-muted-foreground">
                      作品加载失败
                      <Button variant="outline" size="sm" onClick={() => void artworksQuery.refetch()}>
                        <RefreshCw className="size-3.5" />
                        重试
                      </Button>
                    </div>
                  ) : artworks.length === 0 ? (
                    <Empty className="border">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Brush className="size-5" />
                        </EmptyMedia>
                        <EmptyTitle>还没有生成过作品</EmptyTitle>
                        <EmptyDescription>在左侧输入提示词，开始创作你的第一幅 AI 绘画。</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                        {artworks.map((artwork, artworkIndex) => (
                          <div
                            key={artwork.id}
                            className="group relative overflow-hidden rounded-xl border bg-muted/30"
                          >
                            <button
                              type="button"
                              className="block aspect-square w-full cursor-zoom-in"
                              onClick={() => setLightbox({ kind: 'artwork', index: artworkIndex })}
                              aria-label={`查看作品：${artwork.prompt.slice(0, 20)}`}
                            >
                              <Image
                                src={artwork.imageUrl}
                                alt={artwork.prompt.slice(0, 30)}
                                width={640}
                                breakpoints={[]}
                                quality={80}
                                format="webp"
                                className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                              />
                            </button>
                            <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/10 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                              <p className="line-clamp-2 text-xs text-white">{artwork.prompt}</p>
                              <div className="pointer-events-auto mt-2 flex flex-wrap justify-end gap-1">
                                <button
                                  type="button"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"
                                  onClick={() => setLightbox({ kind: 'artwork', index: artworkIndex })}
                                  aria-label={`放大预览作品：${artwork.prompt.slice(0, 20)}`}
                                >
                                  <Maximize2 className="size-3.5" />
                                </button>
                                <UniversalLink
                                  to={toAbsoluteUrl(artwork.imageUrl)}
                                  download
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"
                                  aria-label={`下载作品：${artwork.prompt.slice(0, 20)}`}
                                >
                                  <Download className="size-3.5" />
                                </UniversalLink>
                                <button
                                  type="button"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"
                                  onClick={() => void copyPrompt(artwork.prompt)}
                                  aria-label={`复制提示词：${artwork.prompt.slice(0, 20)}`}
                                >
                                  <Copy className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"
                                  disabled={generateMutation.isPending || taskRunning}
                                  onClick={() => regenerateFromArtwork(artwork)}
                                  aria-label={`使用原参数再次生成：${artwork.prompt.slice(0, 20)}`}
                                >
                                  <RefreshCw className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="flex size-7 items-center justify-center rounded-full bg-white/90 text-destructive shadow-sm hover:bg-white"
                                  onClick={() => setDeleteTarget(artwork)}
                                  aria-label={`删除作品：${artwork.prompt.slice(0, 20)}`}
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {artworksQuery.hasNextPage ? (
                        <div className="mt-4 flex justify-center">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={artworksQuery.isFetchingNextPage}
                            onClick={() => void artworksQuery.fetchNextPage()}
                          >
                            {artworksQuery.isFetchingNextPage ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : null}
                            加载更多
                          </Button>
                        </div>
                      ) : null}
                    </>
                  )}
                </section>
              </div>
            </div>
          </div>
        </div>
      )}

      <ImageLightbox
        open={Boolean(lightbox)}
        images={lightboxImages}
        index={lightbox?.index ?? 0}
        onIndexChange={(index) => {
          setLightbox((prev) => {
            if (!prev) return prev;
            return { kind: prev.kind, index };
          });
        }}
        onClose={() => setLightbox(null)}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除作品</DialogTitle>
            <DialogDescription>删除后该作品将无法恢复，确定要删除吗？</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
              }}
            >
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DrawPage;
