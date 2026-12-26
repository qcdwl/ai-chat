import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Brush,
  Coins,
  MessageSquare,
  RefreshCw,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';

import { getStats } from '@client/src/api/admin';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { Button } from '@client/src/components/ui/button';
import { Card, CardContent } from '@client/src/components/ui/card';
import { Skeleton } from '@client/src/components/ui/skeleton';

interface StatItem {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
}

const OverviewPage: React.FC = () => {
  const statsQuery = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: getStats,
    retry: false,
  });

  const stats = statsQuery.data;

  const items: StatItem[] = stats
    ? [
        {
          label: '注册用户总数',
          value: stats.totalUsers.toLocaleString('zh-CN'),
          icon: <Users className="size-4" />,
        },
        {
          label: '今日新增用户',
          value: stats.todayNewUsers.toLocaleString('zh-CN'),
          icon: <UserPlus className="size-4" />,
        },
        {
          label: '今日 AI 问答次数',
          value: stats.todayChats.toLocaleString('zh-CN'),
          icon: <MessageSquare className="size-4" />,
        },
        {
          label: '今日图片生成数量',
          value: stats.todayImages.toLocaleString('zh-CN'),
          icon: <Brush className="size-4" />,
        },
        {
          label: '累计问答次数',
          value: stats.totalChats.toLocaleString('zh-CN'),
          icon: <MessageSquare className="size-4" />,
        },
        {
          label: '累计图片生成数量',
          value: stats.totalImages.toLocaleString('zh-CN'),
          icon: <Brush className="size-4" />,
        },
        {
          label: 'API 调用成功次数',
          value: stats.apiSuccessCount.toLocaleString('zh-CN'),
          icon: <Activity className="size-4" />,
        },
        {
          label: 'API 调用失败次数',
          value: stats.apiFailureCount.toLocaleString('zh-CN'),
          icon: <AlertTriangle className="size-4" />,
        },
        {
          label: 'Token 使用量',
          value: stats.totalTokens.toLocaleString('zh-CN'),
          hint: '接口返回 usage 时统计',
          icon: <Zap className="size-4" />,
        },
        {
          label: '今日预计 API 成本',
          value: `¥ ${stats.estimatedCostToday.toFixed(4)}`,
          hint: '按模型成本配置估算',
          icon: <Coins className="size-4" />,
        },
        {
          label: '累计预计 API 成本',
          value: `¥ ${stats.estimatedCostTotal.toFixed(4)}`,
          hint: '按模型成本配置估算',
          icon: <Coins className="size-4" />,
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">数据概览</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            展示真实统计数据，无数据时显示 0；成本按后台配置的模型单价估算。
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={statsQuery.isFetching}
          onClick={() => void statsQuery.refetch()}
        >
          <RefreshCw className={statsQuery.isFetching ? 'size-4 animate-spin' : 'size-4'} />
          刷新数据
        </Button>
      </div>

      {statsQuery.isError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card py-12 text-sm text-muted-foreground">
          {extractErrorMessage(statsQuery.error, '统计数据加载失败')}
          <Button variant="outline" size="sm" onClick={() => void statsQuery.refetch()}>
            重试
          </Button>
        </div>
      ) : statsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-ai-section-type="card-stat">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-[104px] rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-ai-section-type="card-stat">
          {items.map((item) => (
            <Card key={item.label}>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">{item.label}</span>
                  <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    {item.icon}
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold tracking-tight">{item.value}</p>
                {item.hint ? (
                  <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default OverviewPage;
