import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  PlugZap,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Table, type TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';

import {
  createModel,
  createProvider,
  deleteModel,
  deleteProvider,
  listModels,
  listProviders,
  testProvider,
  updateModel,
  updateProvider,
} from '@client/src/api/admin';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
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
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Switch } from '@client/src/components/ui/switch';
import { Textarea } from '@client/src/components/ui/textarea';
import { cn } from '@client/src/lib/utils';
import {
  IMAGE_API_STYLES,
  IMAGE_API_STYLE_LABELS,
  IMAGE_RATIOS,
  IMAGE_SIZES,
  MODEL_KIND_LABELS,
  PROVIDER_TYPES,
  PROVIDER_TYPE_LABELS,
} from '@shared/api.interface';
import type {
  AdminModel,
  AdminProvider,
  ConnectionTestResult,
  ImageApiStyle,
  ModelConfig,
  ModelInput,
  ModelKind,
  ProviderInput,
  ProviderType,
} from '@shared/api.interface';

interface ProviderFormState {
  name: string;
  providerType: ProviderType;
  baseUrl: string;
  apiKey: string;
  clearApiKey: boolean;
  enabled: boolean;
  timeoutMs: string;
  maxTokens: string;
}

interface ModelFormState {
  providerId: string;
  modelId: string;
  displayName: string;
  description: string;
  kind: ModelKind;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: string;
  apiStyle: ImageApiStyle;
  ratios: string[];
  imageSizes: string[];
  maxRefImages: string;
  supportsAuto: boolean;
  costPerImage: string;
  costInputPerM: string;
  costOutputPerM: string;
}

const DEFAULT_PROVIDER_FORM: ProviderFormState = {
  name: '',
  providerType: 'grsai',
  baseUrl: '',
  apiKey: '',
  clearApiKey: false,
  enabled: true,
  timeoutMs: '60000',
  maxTokens: '4096',
};

const DEFAULT_MODEL_FORM: ModelFormState = {
  providerId: '',
  modelId: '',
  displayName: '',
  description: '',
  kind: 'chat',
  enabled: false,
  isDefault: false,
  sortOrder: '0',
  apiStyle: 'unified',
  ratios: [...IMAGE_RATIOS],
  imageSizes: [...IMAGE_SIZES],
  maxRefImages: '3',
  supportsAuto: false,
  costPerImage: '0',
  costInputPerM: '0',
  costOutputPerM: '0',
};

function toggleItem(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

const ModelsPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [providerDialogOpen, setProviderDialogOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AdminProvider | null>(null);
  const [providerForm, setProviderForm] = useState<ProviderFormState>(DEFAULT_PROVIDER_FORM);
  const [deleteProviderTarget, setDeleteProviderTarget] = useState<AdminProvider | null>(null);
  const [testingProviderId, setTestingProviderId] = useState('');
  const [testResults, setTestResults] = useState<Record<string, ConnectionTestResult>>({});

  const [modelDialogOpen, setModelDialogOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<AdminModel | null>(null);
  const [modelForm, setModelForm] = useState<ModelFormState>(DEFAULT_MODEL_FORM);
  const [deleteModelTarget, setDeleteModelTarget] = useState<AdminModel | null>(null);
  const [kindFilter, setKindFilter] = useState<'all' | ModelKind>('all');

  const providersQuery = useQuery({
    queryKey: ['admin', 'providers'],
    queryFn: listProviders,
    retry: false,
  });
  const modelsQuery = useQuery({
    queryKey: ['admin', 'models'],
    queryFn: listModels,
    retry: false,
  });
  const providers = useMemo(() => providersQuery.data ?? [], [providersQuery.data]);
  const models = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);

  const refreshAll = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'providers'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'models'] });
    void queryClient.invalidateQueries({ queryKey: ['models'] });
  };

  const providerSaveMutation = useMutation({
    mutationFn: (payload: ProviderInput) =>
      editingProvider ? updateProvider(editingProvider.id, payload) : createProvider(payload),
    retry: false,
    onSuccess: () => {
      toast.success(editingProvider ? '服务商已更新' : '服务商已创建');
      setProviderDialogOpen(false);
      refreshAll();
    },
    onError: (error) => toast.error(extractErrorMessage(error, '保存服务商失败')),
  });

  const providerDeleteMutation = useMutation({
    mutationFn: (id: string) => deleteProvider(id),
    retry: false,
    onSuccess: () => {
      toast.success('服务商已删除');
      setDeleteProviderTarget(null);
      refreshAll();
    },
    onError: (error) => toast.error(extractErrorMessage(error, '删除服务商失败')),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => testProvider(id),
    retry: false,
    onSuccess: (result, id) => {
      setTestResults((prev) => ({ ...prev, [id]: result }));
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    },
    onError: (error, id) => {
      const message = extractErrorMessage(error, '测试连接失败');
      setTestResults((prev) => ({ ...prev, [id]: { ok: false, message } }));
      toast.error(message);
    },
    onSettled: () => setTestingProviderId(''),
  });

  const modelSaveMutation = useMutation({
    mutationFn: (payload: ModelInput) =>
      editingModel ? updateModel(editingModel.id, payload) : createModel(payload),
    retry: false,
    onSuccess: (result) => {
      const parts: string[] = [editingModel ? '模型已更新' : '模型已添加'];
      if (result.autoEnabled) parts.push('已设为默认并自动启用该模型');
      if (result.defaultChanged) {
        parts.push(
          result.newDefaultName
            ? `原默认模型已停用，默认模型已切换为「${result.newDefaultName}」`
            : '原默认模型已停用，当前没有其他已启用模型，已取消默认标记',
        );
      }
      toast.success(parts.join('，'));
      setModelDialogOpen(false);
      refreshAll();
    },
    onError: (error) => toast.error(extractErrorMessage(error, '保存模型失败')),
  });

  const modelDeleteMutation = useMutation({
    mutationFn: (id: string) => deleteModel(id),
    retry: false,
    onSuccess: () => {
      toast.success('模型已删除');
      setDeleteModelTarget(null);
      refreshAll();
    },
    onError: (error) => toast.error(extractErrorMessage(error, '删除模型失败')),
  });

  const openProviderDialog = (provider: AdminProvider | null): void => {
    setEditingProvider(provider);
    if (provider) {
      setProviderForm({
        name: provider.name,
        providerType: provider.providerType,
        baseUrl: provider.baseUrl,
        apiKey: '',
        clearApiKey: false,
        enabled: provider.enabled,
        timeoutMs: String(provider.timeoutMs),
        maxTokens: String(provider.maxTokens),
      });
    } else {
      setProviderForm(DEFAULT_PROVIDER_FORM);
    }
    setProviderDialogOpen(true);
  };

  const openModelDialog = (model: AdminModel | null): void => {
    setEditingModel(model);
    if (model) {
      const config = model.config;
      setModelForm({
        providerId: model.providerId,
        modelId: model.modelId,
        displayName: model.displayName,
        description: model.description ?? '',
        kind: model.kind,
        enabled: model.enabled,
        isDefault: model.isDefault,
        sortOrder: String(model.sortOrder),
        apiStyle: config.apiStyle ?? 'unified',
        ratios: config.ratios && config.ratios.length > 0 ? config.ratios : [...IMAGE_RATIOS],
        imageSizes:
          config.imageSizes && config.imageSizes.length > 0 ? config.imageSizes : [...IMAGE_SIZES],
        maxRefImages: String(config.maxRefImages ?? 3),
        supportsAuto: config.supportsAuto ?? false,
        costPerImage: String(config.costPerImage ?? 0),
        costInputPerM: String(config.costInputPerM ?? 0),
        costOutputPerM: String(config.costOutputPerM ?? 0),
      });
    } else {
      setModelForm({
        ...DEFAULT_MODEL_FORM,
        providerId: '',
        kind: kindFilter === 'image' ? 'image' : 'chat',
      });
    }
    setModelDialogOpen(true);
  };

  const handleSaveProvider = (): void => {
    const payload: ProviderInput = {
      name: providerForm.name.trim(),
      providerType: providerForm.providerType,
      baseUrl: providerForm.baseUrl.trim(),
      enabled: providerForm.enabled,
      timeoutMs: Number(providerForm.timeoutMs),
      maxTokens: Number(providerForm.maxTokens),
    };
    if (providerForm.clearApiKey) payload.clearApiKey = true;
    else if (providerForm.apiKey.trim()) payload.apiKey = providerForm.apiKey.trim();
    providerSaveMutation.mutate(payload);
  };

  const selectedModelProvider = useMemo(
    () => providers.find((item) => item.id === modelForm.providerId) ?? null,
    [modelForm.providerId, providers],
  );
  const imageProviderUnsupported =
    modelForm.kind === 'image' &&
    selectedModelProvider !== null &&
    !selectedModelProvider.supportsImage;

  const handleModelKindChange = (value: string): void => {
    const nextKind: ModelKind = value === 'image' ? 'image' : 'chat';
    setModelForm((prev) => {
      const provider = providers.find((item) => item.id === prev.providerId);
      const needsReset =
        nextKind === 'image' && provider !== undefined && !provider.supportsImage;
      return { ...prev, kind: nextKind, providerId: needsReset ? '' : prev.providerId };
    });
  };

  const handleSaveModel = (): void => {
    if (!modelForm.providerId) {
      toast.error('请选择所属服务商');
      return;
    }
    if (imageProviderUnsupported && selectedModelProvider) {
      toast.error(`服务商「${selectedModelProvider.name}」不支持图片生成，请改选 GRSAI 服务商`);
      return;
    }
    const config: ModelConfig =
      modelForm.kind === 'image'
        ? {
            apiStyle: modelForm.apiStyle,
            ratios: modelForm.ratios,
            imageSizes: modelForm.imageSizes,
            maxRefImages: Number(modelForm.maxRefImages) || 0,
            supportsAuto: modelForm.supportsAuto,
            costPerImage: Number(modelForm.costPerImage) || 0,
          }
        : {
            costInputPerM: Number(modelForm.costInputPerM) || 0,
            costOutputPerM: Number(modelForm.costOutputPerM) || 0,
          };
    const payload: ModelInput = {
      providerId: modelForm.providerId,
      modelId: modelForm.modelId.trim(),
      displayName: modelForm.displayName.trim(),
      description: modelForm.description.trim() || undefined,
      kind: modelForm.kind,
      enabled: modelForm.enabled,
      isDefault: modelForm.isDefault,
      sortOrder: Number(modelForm.sortOrder) || 0,
      config,
    };
    modelSaveMutation.mutate(payload);
  };

  const filteredModels = useMemo(
    () => (kindFilter === 'all' ? models : models.filter((item) => item.kind === kindFilter)),
    [kindFilter, models],
  );

  const modelColumns: TableColumnsType<AdminModel> = [
    {
      title: '模型',
      key: 'model',
      fixed: 'left',
      width: 220,
      render: (_value, record) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{record.displayName}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{record.modelId}</p>
        </div>
      ),
    },
    {
      title: '服务商',
      dataIndex: 'providerName',
      width: 130,
    },
    {
      title: '类型',
      dataIndex: 'kind',
      width: 100,
      render: (kind: ModelKind) => (
        <Badge variant={kind === 'image' ? 'secondary' : 'outline'}>{MODEL_KIND_LABELS[kind]}</Badge>
      ),
    },
    {
      title: '启用',
      dataIndex: 'enabled',
      width: 80,
      render: (enabled: boolean) => (
        <Badge variant={enabled ? 'default' : 'secondary'}>{enabled ? '已启用' : '未启用'}</Badge>
      ),
    },
    {
      title: '默认',
      dataIndex: 'isDefault',
      width: 70,
      render: (isDefault: boolean) => (isDefault ? <Badge>默认</Badge> : '—'),
    },
    {
      title: '排序',
      dataIndex: 'sortOrder',
      width: 70,
    },
    {
      title: '配置摘要',
      key: 'config',
      width: 260,
      render: (_value, record) => {
        if (record.kind === 'image') {
          const config = record.config;
          return (
            <div className="text-xs leading-relaxed text-muted-foreground">
              <p>{IMAGE_API_STYLE_LABELS[config.apiStyle ?? 'unified']}</p>
              <p>
                比例：{(config.ratios ?? IMAGE_RATIOS).join(' / ')}；参考图上限：
                {config.maxRefImages ?? 3}；尺寸：{(config.imageSizes ?? IMAGE_SIZES).join('/')}
              </p>
            </div>
          );
        }
        return (
          <div className="text-xs leading-relaxed text-muted-foreground">
            输入 ¥{record.config.costInputPerM ?? 0}/M · 输出 ¥{record.config.costOutputPerM ?? 0}/M
          </div>
        );
      },
    },
    {
      title: '操作',
      key: 'action',
      fixed: 'right',
      width: 150,
      render: (_value, record) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => openModelDialog(record)}>
            <Pencil className="size-3.5" />
            编辑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => setDeleteModelTarget(record)}
          >
            <Trash2 className="size-3.5" />
            删除
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">API 与模型</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          统一管理 DeepSeek 与 GRSAI 接口。API Key 加密保存在服务端，页面仅显示脱敏信息，不会返回给前台。
        </p>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">API 服务商</h2>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refreshAll}>
              <RefreshCw className="size-3.5" />
              刷新
            </Button>
            <Button size="sm" onClick={() => openProviderDialog(null)}>
              <Plus className="size-3.5" />
              新增服务商
            </Button>
          </div>
        </div>

        {providersQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-48 rounded-xl" />
            <Skeleton className="h-48 rounded-xl" />
          </div>
        ) : providersQuery.isError ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border bg-card py-10 text-sm text-muted-foreground">
            {extractErrorMessage(providersQuery.error, '服务商加载失败')}
            <Button variant="outline" size="sm" onClick={() => void providersQuery.refetch()}>
              重试
            </Button>
          </div>
        ) : providers.length === 0 ? (
          <p className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            还没有配置 API 服务商，点击「新增服务商」开始配置。
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {providers.map((provider) => {
              const testResult = testResults[provider.id];
              return (
                <Card key={provider.id}>
                  <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base">{provider.name}</CardTitle>
                      <Badge variant="outline">{PROVIDER_TYPE_LABELS[provider.providerType]}</Badge>
                      <Badge variant={provider.enabled ? 'default' : 'secondary'}>
                        {provider.enabled ? '启用' : '停用'}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1 text-sm">
                      <p className="break-all text-muted-foreground">
                        Base URL：<span className="font-mono text-foreground">{provider.baseUrl}</span>
                      </p>
                      <p className="text-muted-foreground">
                        API Key：
                        {provider.hasApiKey ? (
                          <span className="font-mono text-foreground">{provider.apiKeyMasked}</span>
                        ) : (
                          <span className="text-warning">未配置</span>
                        )}
                      </p>
                      <p className="text-muted-foreground">
                        超时 {provider.timeoutMs} ms · 最大输出 {provider.maxTokens} tokens
                      </p>
                    </div>
                    {testResult ? (
                      <Alert variant={testResult.ok ? 'success' : 'destructive'}>
                        {testResult.ok ? (
                          <CheckCircle2 className="size-4" />
                        ) : (
                          <XCircle className="size-4" />
                        )}
                        <AlertDescription>{testResult.message}</AlertDescription>
                      </Alert>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={testingProviderId === provider.id}
                        onClick={() => {
                          setTestingProviderId(provider.id);
                          testMutation.mutate(provider.id);
                        }}
                      >
                        {testingProviderId === provider.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="size-3.5" />
                        )}
                        测试连接
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openProviderDialog(provider)}>
                        <Pencil className="size-3.5" />
                        编辑
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDeleteProviderTarget(provider)}
                      >
                        <Trash2 className="size-3.5" />
                        删除
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">模型列表</h2>
            <div className="flex gap-1">
              {(
                [
                  { value: 'all', label: '全部' },
                  { value: 'chat', label: '对话模型' },
                  { value: 'image', label: '绘画模型' },
                ] as Array<{ value: 'all' | ModelKind; label: string }>
              ).map((item) => (
                <Button
                  key={item.value}
                  size="sm"
                  variant={kindFilter === item.value ? 'default' : 'ghost'}
                  onClick={() => setKindFilter(item.value)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
          <Button size="sm" onClick={() => openModelDialog(null)} disabled={providers.length === 0}>
            <Plus className="size-3.5" />
            添加模型
          </Button>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card p-1">
          <Table<AdminModel>
            columns={modelColumns}
            dataSource={filteredModels}
            loading={modelsQuery.isLoading}
            rowKey="id"
            size="middle"
            pagination={false}
            scroll={{ x: 1100, y: 500 }}
          />
        </div>
        {models.length === 0 && !modelsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">
            暂无模型。已预置 DeepSeek 与 GRSAI 的常用对话模型，填写 API Key 后启用即可；绘画模型请按
            GRSAI 文档填写实际模型 ID 与接口风格。
          </p>
        ) : null}
      </section>

      <Dialog open={providerDialogOpen} onOpenChange={setProviderDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingProvider ? '编辑服务商' : '新增服务商'}</DialogTitle>
            <DialogDescription>
              DeepSeek Base URL：https://api.deepseek.com；GRSAI 海外节点：https://grsaiapi.com，国内节点：https://grsaia.dakka.com.cn。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="provider-name">服务商名称</Label>
                <Input
                  id="provider-name"
                  value={providerForm.name}
                  onChange={(event) => setProviderForm((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="如 DeepSeek 官方"
                />
              </div>
              <div className="space-y-1.5">
                <Label>服务商类型</Label>
                <Select
                  value={providerForm.providerType}
                  onValueChange={(value) =>
                    setProviderForm((prev) => ({
                      ...prev,
                      providerType: value as ProviderType,
                    }))
                  }
                >
                  <SelectTrigger className="w-full" aria-label="服务商类型">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDER_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {PROVIDER_TYPE_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="provider-base-url">API Base URL</Label>
              <Input
                id="provider-base-url"
                value={providerForm.baseUrl}
                onChange={(event) => setProviderForm((prev) => ({ ...prev, baseUrl: event.target.value }))}
                placeholder="https://api.deepseek.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="provider-api-key">API Key</Label>
              <Input
                id="provider-api-key"
                type="password"
                autoComplete="off"
                value={providerForm.apiKey}
                onChange={(event) => setProviderForm((prev) => ({ ...prev, apiKey: event.target.value }))}
                placeholder={
                  editingProvider?.hasApiKey
                    ? `已配置 ${editingProvider.apiKeyMasked}，留空保持不变`
                    : '输入 API Key，仅保存在服务端'
                }
              />
              {editingProvider?.hasApiKey ? (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={providerForm.clearApiKey}
                    onChange={(event) =>
                      setProviderForm((prev) => ({ ...prev, clearApiKey: event.target.checked }))
                    }
                  />
                  清除已保存的 API Key
                </label>
              ) : null}
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="provider-timeout">超时（毫秒）</Label>
                <Input
                  id="provider-timeout"
                  type="number"
                  min={5000}
                  max={600000}
                  value={providerForm.timeoutMs}
                  onChange={(event) =>
                    setProviderForm((prev) => ({ ...prev, timeoutMs: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="provider-max-tokens">最大输出长度</Label>
                <Input
                  id="provider-max-tokens"
                  type="number"
                  min={1}
                  value={providerForm.maxTokens}
                  onChange={(event) =>
                    setProviderForm((prev) => ({ ...prev, maxTokens: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>启用状态</Label>
                <div className="flex h-9 items-center gap-2">
                  <Switch
                    checked={providerForm.enabled}
                    onCheckedChange={(checked) =>
                      setProviderForm((prev) => ({ ...prev, enabled: checked }))
                    }
                    aria-label="启用服务商"
                  />
                  <span className="text-sm">{providerForm.enabled ? '启用' : '停用'}</span>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProviderDialogOpen(false)}>
              取消
            </Button>
            <Button disabled={providerSaveMutation.isPending} onClick={handleSaveProvider}>
              {providerSaveMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modelDialogOpen} onOpenChange={setModelDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingModel ? '编辑模型' : '添加模型'}</DialogTitle>
            <DialogDescription>
              模型 ID 请以服务商文档为准；绘画模型需选择对应的接口风格与支持的参数。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>所属服务商</Label>
                <Select
                  value={modelForm.providerId}
                  onValueChange={(value) => setModelForm((prev) => ({ ...prev, providerId: value }))}
                >
                  <SelectTrigger className="w-full" aria-label="所属服务商">
                    <SelectValue placeholder="请选择服务商" />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map((provider) => {
                      const unsupported =
                        modelForm.kind === 'image' && !provider.supportsImage;
                      return (
                        <SelectItem
                          key={provider.id}
                          value={provider.id}
                          disabled={unsupported}
                        >
                          {provider.name}
                          {unsupported ? '（不支持图片生成）' : ''}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                {modelForm.kind === 'image' ? (
                  <p className="text-xs text-muted-foreground">
                    绘画模型仅支持挂在支持图片生成的服务商（如 GRSAI）下
                  </p>
                ) : null}
                {imageProviderUnsupported && selectedModelProvider ? (
                  <p className="text-xs text-destructive">
                    「{selectedModelProvider.name}」不支持图片生成，请改选 GRSAI 服务商后再保存
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label>模型类型</Label>
                <Select value={modelForm.kind} onValueChange={handleModelKindChange}>
                  <SelectTrigger className="w-full" aria-label="模型类型">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="chat">对话模型</SelectItem>
                    <SelectItem value="image">绘画模型</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="model-id">实际模型 ID</Label>
                <Input
                  id="model-id"
                  value={modelForm.modelId}
                  onChange={(event) => setModelForm((prev) => ({ ...prev, modelId: event.target.value }))}
                  placeholder="如 deepseek-chat"
                />
                {modelForm.kind === 'image' && /sunburst|flare/i.test(modelForm.modelId) ? (
                  <p className="text-xs text-muted-foreground">
                    gpt-image-2.6-sunburst / flare 等模型对输出格式与 quality 取值有限制（仅 png/gif/svg，quality 仅 low/medium/high）。若上游提示模型不可用，可改用 gpt-image-2.6 或 gpt-image-2-vip。
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="model-display-name">显示名称</Label>
                <Input
                  id="model-display-name"
                  value={modelForm.displayName}
                  onChange={(event) =>
                    setModelForm((prev) => ({ ...prev, displayName: event.target.value }))
                  }
                  placeholder="如 DeepSeek Chat"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="model-description">模型描述</Label>
              <Textarea
                id="model-description"
                value={modelForm.description}
                onChange={(event) =>
                  setModelForm((prev) => ({ ...prev, description: event.target.value }))
                }
                rows={2}
                placeholder="展示在模型选择器中的简短说明"
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="model-sort">排序（越小越靠前）</Label>
                <Input
                  id="model-sort"
                  type="number"
                  value={modelForm.sortOrder}
                  onChange={(event) =>
                    setModelForm((prev) => ({ ...prev, sortOrder: event.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>启用状态</Label>
                <div className="flex h-9 items-center gap-2">
                  <Switch
                    checked={modelForm.enabled}
                    onCheckedChange={(checked) => setModelForm((prev) => ({ ...prev, enabled: checked }))}
                    aria-label="启用模型"
                  />
                  <span className="text-sm">{modelForm.enabled ? '启用' : '停用'}</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>设为默认</Label>
                <div className="flex h-9 items-center gap-2">
                  <Switch
                    checked={modelForm.isDefault}
                    onCheckedChange={(checked) =>
                      setModelForm((prev) => ({ ...prev, isDefault: checked }))
                    }
                    aria-label="设为默认模型"
                  />
                  <span className="text-sm">{modelForm.isDefault ? '默认' : '否'}</span>
                </div>
              </div>
            </div>

            {modelForm.kind === 'image' ? (
              <div className="space-y-4 rounded-xl border bg-muted/30 p-4">
                <div className="space-y-1.5">
                  <Label>图片生成接口风格</Label>
                  <Select
                    value={modelForm.apiStyle}
                    onValueChange={(value) =>
                      setModelForm((prev) => ({ ...prev, apiStyle: value as ImageApiStyle }))
                    }
                  >
                    <SelectTrigger className="w-full" aria-label="接口风格">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IMAGE_API_STYLES.map((style) => (
                        <SelectItem key={style} value={style}>
                          {IMAGE_API_STYLE_LABELS[style]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>支持的图片比例</Label>
                  <div className="flex flex-wrap gap-2">
                    {IMAGE_RATIOS.map((ratio) => (
                      <Button
                        key={ratio}
                        type="button"
                        size="sm"
                        variant={modelForm.ratios.includes(ratio) ? 'default' : 'outline'}
                        aria-pressed={modelForm.ratios.includes(ratio)}
                        onClick={() =>
                          setModelForm((prev) => ({
                            ...prev,
                            ratios: toggleItem(prev.ratios, ratio),
                          }))
                        }
                      >
                        {ratio}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>支持的图片尺寸</Label>
                  <div className="flex flex-wrap gap-2">
                    {IMAGE_SIZES.map((size) => (
                      <Button
                        key={size}
                        type="button"
                        size="sm"
                        variant={modelForm.imageSizes.includes(size) ? 'default' : 'outline'}
                        aria-pressed={modelForm.imageSizes.includes(size)}
                        onClick={() =>
                          setModelForm((prev) => ({
                            ...prev,
                            imageSizes: toggleItem(prev.imageSizes, size),
                          }))
                        }
                      >
                        {size}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="model-ref-images">参考图数量上限</Label>
                    <Input
                      id="model-ref-images"
                      type="number"
                      min={0}
                      max={8}
                      value={modelForm.maxRefImages}
                      onChange={(event) =>
                        setModelForm((prev) => ({ ...prev, maxRefImages: event.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="model-cost-image">单张成本（元）</Label>
                    <Input
                      id="model-cost-image"
                      type="number"
                      min={0}
                      step="0.0001"
                      value={modelForm.costPerImage}
                      onChange={(event) =>
                        setModelForm((prev) => ({ ...prev, costPerImage: event.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>支持 auto 比例</Label>
                    <div className="flex h-9 items-center gap-2">
                      <Switch
                        checked={modelForm.supportsAuto}
                        onCheckedChange={(checked) =>
                          setModelForm((prev) => ({ ...prev, supportsAuto: checked }))
                        }
                        aria-label="支持 auto 比例"
                      />
                      <span className="text-sm">{modelForm.supportsAuto ? '支持' : '不支持'}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 rounded-xl border bg-muted/30 p-4">
                <div className="space-y-1.5">
                  <Label htmlFor="model-cost-input">输入成本（元 / 百万 tokens）</Label>
                  <Input
                    id="model-cost-input"
                    type="number"
                    min={0}
                    step="0.0001"
                    value={modelForm.costInputPerM}
                    onChange={(event) =>
                      setModelForm((prev) => ({ ...prev, costInputPerM: event.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="model-cost-output">输出成本（元 / 百万 tokens）</Label>
                  <Input
                    id="model-cost-output"
                    type="number"
                    min={0}
                    step="0.0001"
                    value={modelForm.costOutputPerM}
                    onChange={(event) =>
                      setModelForm((prev) => ({ ...prev, costOutputPerM: event.target.value }))
                    }
                  />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModelDialogOpen(false)}>
              取消
            </Button>
            <Button
              disabled={
                modelSaveMutation.isPending ||
                !modelForm.providerId ||
                imageProviderUnsupported
              }
              onClick={handleSaveModel}
            >
              {modelSaveMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteProviderTarget)}
        onOpenChange={(open) => !open && setDeleteProviderTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除服务商</DialogTitle>
            <DialogDescription>
              删除「{deleteProviderTarget?.name}」会同时删除其下的所有模型，相关模型将立即不可用。确定删除吗？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteProviderTarget(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={providerDeleteMutation.isPending}
              onClick={() => {
                if (deleteProviderTarget) providerDeleteMutation.mutate(deleteProviderTarget.id);
              }}
            >
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteModelTarget)}
        onOpenChange={(open) => !open && setDeleteModelTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除模型</DialogTitle>
            <DialogDescription>
              确定删除模型「{deleteModelTarget?.displayName}」吗？删除后前台将不再展示该模型。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteModelTarget(null)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={modelDeleteMutation.isPending}
              onClick={() => {
                if (deleteModelTarget) modelDeleteMutation.mutate(deleteModelTarget.id);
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

export default ModelsPage;
