import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Save, Trash2 } from 'lucide-react';

import { listModels } from '@client/src/api/admin';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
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
import { useAdminSettings } from './useAdminSettings';
import { MODEL_KIND_LABELS } from '@shared/api.interface';
import type { ModelKind, QuotaSettings } from '@shared/api.interface';

interface ModelLimitRow {
  modelKey: string;
  limit: string;
}

const QuotaPage: React.FC = () => {
  const { query, save } = useAdminSettings();
  const modelsQuery = useQuery({
    queryKey: ['admin', 'models'],
    queryFn: listModels,
    retry: false,
  });

  const [allowGuest, setAllowGuest] = useState(false);
  const [dailyChatLimit, setDailyChatLimit] = useState('20');
  const [dailyImageLimit, setDailyImageLimit] = useState('2');
  const [globalDailyApiLimit, setGlobalDailyApiLimit] = useState('2000');
  const [globalDailyCostLimit, setGlobalDailyCostLimit] = useState('50');
  const [maxConcurrentRequests, setMaxConcurrentRequests] = useState('3');
  const [modelLimits, setModelLimits] = useState<ModelLimitRow[]>([]);

  useEffect(() => {
    const quota = query.data?.quota;
    if (!quota) return;
    setAllowGuest(quota.allowGuest);
    setDailyChatLimit(String(quota.dailyChatLimit));
    setDailyImageLimit(String(quota.dailyImageLimit));
    setGlobalDailyApiLimit(String(quota.globalDailyApiLimit));
    setGlobalDailyCostLimit(String(quota.globalDailyCostLimit));
    setMaxConcurrentRequests(String(quota.maxConcurrentRequests));
    setModelLimits(
      Object.entries(quota.modelDailyLimits ?? {}).map(([modelKey, limit]) => ({
        modelKey,
        limit: String(limit),
      })),
    );
  }, [query.data]);

  const modelOptions = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data]);

  const handleSave = (): void => {
    const modelDailyLimits: Record<string, number> = {};
    for (const row of modelLimits) {
      const key = row.modelKey.trim();
      const limit = Number(row.limit);
      if (key && Number.isFinite(limit) && limit > 0) {
        modelDailyLimits[key] = Math.floor(limit);
      }
    }
    const payload: QuotaSettings = {
      allowGuest,
      dailyChatLimit: Number(dailyChatLimit) || 0,
      dailyImageLimit: Number(dailyImageLimit) || 0,
      globalDailyApiLimit: Number(globalDailyApiLimit) || 0,
      globalDailyCostLimit: Number(globalDailyCostLimit) || 0,
      maxConcurrentRequests: Number(maxConcurrentRequests) || 1,
      modelDailyLimits,
    };
    save.mutate({ quota: payload });
  };

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">使用额度</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          额度校验在服务端执行并处理并发请求，达到上限后会提示今日额度已用完；失败且未产生消耗的请求会自动退还额度。
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">每日免费额度</CardTitle>
          <p className="text-xs text-muted-foreground">
            管理员账号不受次数限制，仍计入用量统计；以下额度、单模型限额、全站调用/成本上限与并发限制仅对普通用户生效。
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="quota-chat">每位用户每日问答次数</Label>
              <Input
                id="quota-chat"
                type="number"
                min={0}
                value={dailyChatLimit}
                onChange={(event) => setDailyChatLimit(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">填 0 表示关闭免费问答</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quota-image">每位用户每日绘画数量</Label>
              <Input
                id="quota-image"
                type="number"
                min={0}
                value={dailyImageLimit}
                onChange={(event) => setDailyImageLimit(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">填 0 表示暂时关闭免费绘画</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3.5 py-3">
            <div>
              <p className="text-sm font-medium">允许游客体验</p>
              <p className="text-xs text-muted-foreground">
                默认关闭：游客只能浏览页面，登录后才能使用 AI 功能。当前版本游客使用仍需登录，该开关保留用于后续扩展。
              </p>
            </div>
            <Switch checked={allowGuest} onCheckedChange={setAllowGuest} aria-label="允许游客体验" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">全站与并发限制</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="quota-global-api">全站每日 API 调用上限</Label>
            <Input
              id="quota-global-api"
              type="number"
              min={0}
              value={globalDailyApiLimit}
              onChange={(event) => setGlobalDailyApiLimit(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">0 表示不限制</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quota-global-cost">全站每日预计成本上限（元）</Label>
            <Input
              id="quota-global-cost"
              type="number"
              min={0}
              step="0.01"
              value={globalDailyCostLimit}
              onChange={(event) => setGlobalDailyCostLimit(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">按模型成本配置估算，0 表示不限制</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quota-concurrency">并发请求数量限制</Label>
            <Input
              id="quota-concurrency"
              type="number"
              min={1}
              value={maxConcurrentRequests}
              onChange={(event) => setMaxConcurrentRequests(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">超过限制时提示稍后再试</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">单模型每日使用限制</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {modelLimits.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              暂未设置单模型限制。点击下方按钮为指定模型添加每日调用上限。
            </p>
          ) : (
            <div className="space-y-2">
              {modelLimits.map((row, index) => (
                <div key={`${row.modelKey}-${index}`} className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[200px] flex-1 space-y-1.5">
                    <Label>模型</Label>
                    <Select
                      value={row.modelKey}
                      onValueChange={(value) =>
                        setModelLimits((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, modelKey: value } : item,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="w-full" aria-label="限制模型">
                        <SelectValue placeholder="选择模型" />
                      </SelectTrigger>
                      <SelectContent>
                        {modelOptions.map((model) => (
                          <SelectItem key={model.id} value={model.modelId}>
                            {model.displayName}（{MODEL_KIND_LABELS[model.kind as ModelKind]}）
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-36 space-y-1.5">
                    <Label>每日上限（次）</Label>
                    <Input
                      type="number"
                      min={1}
                      value={row.limit}
                      onChange={(event) =>
                        setModelLimits((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, limit: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setModelLimits((prev) => prev.filter((_, i) => i !== index))}
                    aria-label="删除该模型限制"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setModelLimits((prev) => [
                ...prev,
                { modelKey: modelOptions[0]?.modelId ?? '', limit: '50' },
              ])
            }
          >
            <Plus className="size-3.5" />
            添加模型限制
          </Button>
        </CardContent>
      </Card>

      <Alert>
        <AlertDescription>
          额度按北京时间自然日统计；管理员可在「用户管理」中为单个用户单独设置每日问答/绘画额度，优先于全局额度。
        </AlertDescription>
      </Alert>

      <div className="flex justify-end">
        <Button disabled={save.isPending} onClick={handleSave}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          保存额度设置
        </Button>
      </div>
    </div>
  );
};

export default QuotaPage;
