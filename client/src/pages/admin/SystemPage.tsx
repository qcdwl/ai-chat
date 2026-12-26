import React, { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { CheckCircle2, Loader2, RefreshCw, Save, Send, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Table, type TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';

import { listErrors, listLogs, testSmtp } from '@client/src/api/admin';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Badge } from '@client/src/components/ui/badge';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@client/src/components/ui/tabs';
import { useAdminSettings } from './useAdminSettings';
import type {
  ApiCallLogItem,
  ConnectionTestResult,
  SystemErrorLogItem,
} from '@shared/api.interface';

const KIND_LABELS: Record<string, string> = {
  chat: 'AI 问答',
  image: 'AI 绘画',
  email: '邮件',
  test: '连接测试',
};

const SmtpPanel: React.FC = () => {
  const { query, save } = useAdminSettings();
  const [host, setHost] = useState('');
  const [port, setPort] = useState('465');
  const [secure, setSecure] = useState(true);
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [testTo, setTestTo] = useState('');
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    const smtp = query.data?.smtp;
    if (!smtp) return;
    setHost(smtp.host);
    setPort(String(smtp.port));
    setSecure(smtp.secure);
    setUser(smtp.user);
    setFromEmail(smtp.fromEmail);
    setFromName(smtp.fromName);
    setEnabled(smtp.enabled);
  }, [query.data]);

  const testMutation = useMutation({
    mutationFn: (to: string) => testSmtp(to),
    retry: false,
    onSuccess: (result) => {
      setTestResult(result);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    },
    onError: (error) => {
      const message = extractErrorMessage(error, '测试邮件发送失败');
      setTestResult({ ok: false, message });
      toast.error(message);
    },
  });

  const handleSave = (): void => {
    save.mutate({
      smtp: {
        host: host.trim(),
        port: Number(port) || 465,
        secure,
        user: user.trim(),
        pass: pass.trim() ? pass.trim() : undefined,
        fromEmail: fromEmail.trim(),
        fromName: fromName.trim(),
        enabled,
      },
    });
    setPass('');
  };

  if (query.isLoading) return <Skeleton className="h-80 w-full rounded-xl" />;
  const smtpView = query.data?.smtp;

  return (
    <div className="space-y-4">
      <Alert variant={smtpView?.configured ? 'success' : 'warning'}>
        {smtpView?.configured ? (
          <CheckCircle2 className="size-4" />
        ) : (
          <XCircle className="size-4" />
        )}
        <AlertDescription>
          {smtpView?.configured
            ? '邮件服务已配置，注册验证码与找回密码邮件可正常发送。'
            : '邮件服务尚未配置完整。未配置时无法发送验证码，注册与找回密码功能不可用（首个管理员账号初始化除外）。'}
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">SMTP 邮件配置</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="smtp-host">SMTP 服务器地址</Label>
              <Input
                id="smtp-host"
                value={host}
                placeholder="如 smtp.qq.com / smtp.exmail.qq.com"
                onChange={(event) => setHost(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="smtp-port">SMTP 端口</Label>
              <Input
                id="smtp-port"
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(event) => setPort(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="smtp-user">发件邮箱账号</Label>
              <Input
                id="smtp-user"
                value={user}
                placeholder="通常与发件邮箱一致"
                onChange={(event) => setUser(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="smtp-pass">邮箱授权码</Label>
              <Input
                id="smtp-pass"
                type="password"
                autoComplete="off"
                value={pass}
                placeholder={smtpView?.hasPassword ? '已配置，留空保持不变' : '请输入邮箱授权码'}
                onChange={(event) => setPass(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="smtp-from-email">发件邮箱</Label>
              <Input
                id="smtp-from-email"
                value={fromEmail}
                placeholder="noreply@example.com"
                onChange={(event) => setFromEmail(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="smtp-from-name">发件人名称</Label>
              <Input
                id="smtp-from-name"
                value={fromName}
                maxLength={50}
                onChange={(event) => setFromName(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3.5 py-3">
              <div>
                <p className="text-sm font-medium">SSL/TLS 加密连接</p>
                <p className="text-xs text-muted-foreground">端口 465 通常开启，端口 587 通常关闭</p>
              </div>
              <Switch checked={secure} onCheckedChange={setSecure} aria-label="SSL/TLS 加密连接" />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 px-3.5 py-3">
              <div>
                <p className="text-sm font-medium">启用邮件服务</p>
                <p className="text-xs text-muted-foreground">关闭后验证码邮件不会发送</p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="启用邮件服务" />
            </div>
          </div>
          <div className="flex justify-end">
            <Button disabled={save.isPending} onClick={handleSave}>
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              保存邮件配置
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">测试邮件发送</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            请先保存配置，再向指定邮箱发送一封测试邮件以验证 SMTP 是否可用。
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              value={testTo}
              onChange={(event) => setTestTo(event.target.value)}
              placeholder="收件邮箱地址"
              aria-label="测试收件邮箱"
              className="max-w-xs"
            />
            <Button
              variant="outline"
              disabled={!testTo.trim() || testMutation.isPending}
              onClick={() => {
                setTestResult(null);
                testMutation.mutate(testTo.trim());
              }}
            >
              {testMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
              发送测试邮件
            </Button>
          </div>
          {testResult ? (
            <Alert variant={testResult.ok ? 'success' : 'destructive'}>
              {testResult.ok ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
              <AlertDescription>{testResult.message}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
};

const SecurityPanel: React.FC = () => {
  const { query, save } = useAdminSettings();
  const [maxLoginAttempts, setMaxLoginAttempts] = useState('10');
  const [loginLockMinutes, setLoginLockMinutes] = useState('15');
  const [maxUploadSizeMb, setMaxUploadSizeMb] = useState('10');

  useEffect(() => {
    const security = query.data?.security;
    if (!security) return;
    setMaxLoginAttempts(String(security.maxLoginAttempts));
    setLoginLockMinutes(String(security.loginLockMinutes));
    setMaxUploadSizeMb(String(security.maxUploadSizeMb));
  }, [query.data]);

  if (query.isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">基础安全设置</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="security-attempts">登录失败锁定次数</Label>
            <Input
              id="security-attempts"
              type="number"
              min={3}
              max={100}
              value={maxLoginAttempts}
              onChange={(event) => setMaxLoginAttempts(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="security-lock">锁定时长（分钟）</Label>
            <Input
              id="security-lock"
              type="number"
              min={1}
              max={1440}
              value={loginLockMinutes}
              onChange={(event) => setLoginLockMinutes(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="security-upload">参考图大小上限（MB）</Label>
            <Input
              id="security-upload"
              type="number"
              min={1}
              max={50}
              value={maxUploadSizeMb}
              onChange={(event) => setMaxUploadSizeMb(event.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          登录密码采用 scrypt 加盐哈希保存；业务 JWT 通过 X-App-Auth-Token 传输，修改密码后旧登录凭证自动失效。
        </p>
        <div className="flex justify-end">
          <Button
            disabled={save.isPending}
            onClick={() =>
              save.mutate({
                security: {
                  maxLoginAttempts: Number(maxLoginAttempts) || 10,
                  loginLockMinutes: Number(loginLockMinutes) || 15,
                  maxUploadSizeMb: Number(maxUploadSizeMb) || 10,
                },
              })
            }
          >
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            保存安全设置
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

const LogsPanel: React.FC = () => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [kind, setKind] = useState('all');
  const [status, setStatus] = useState('all');

  const logsQuery = useQuery({
    queryKey: ['admin', 'logs', page, pageSize, kind, status],
    queryFn: () =>
      listLogs(
        page,
        pageSize,
        kind === 'all' ? undefined : kind,
        status === 'all' ? undefined : status,
      ),
    retry: false,
  });

  const columns: TableColumnsType<ApiCallLogItem> = [
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 160,
      fixed: 'left',
      render: (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm:ss'),
    },
    {
      title: '类型',
      dataIndex: 'kind',
      width: 100,
      render: (value: string) => KIND_LABELS[value] ?? value,
    },
    { title: '服务商', dataIndex: 'provider', width: 140, render: (v: string | null) => v || '—' },
    { title: '模型', dataIndex: 'model', width: 170, render: (v: string | null) => v || '—' },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (value: string) => (
        <Badge variant={value === 'success' ? 'default' : 'destructive'}>
          {value === 'success' ? '成功' : '失败'}
        </Badge>
      ),
    },
    {
      title: '耗时',
      dataIndex: 'durationMs',
      width: 90,
      render: (value: number | null) => (value !== null ? `${value} ms` : '—'),
    },
    {
      title: 'Tokens',
      key: 'tokens',
      width: 160,
      render: (_value, record) =>
        record.totalTokens !== null
          ? `${record.promptTokens ?? 0} / ${record.completionTokens ?? 0} / ${record.totalTokens}`
          : '—',
    },
    {
      title: '预计成本',
      dataIndex: 'estimatedCost',
      width: 100,
      render: (value: number) => `¥ ${Number(value).toFixed(4)}`,
    },
    {
      title: '错误信息',
      key: 'error',
      width: 260,
      render: (_value, record) =>
        record.errorMessage ? (
          <span className="text-xs text-destructive" title={record.errorMessage}>
            {record.errorType ? `[${record.errorType}] ` : ''}
            {record.errorMessage}
          </span>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={kind}
          onValueChange={(value) => {
            setKind(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[140px]" aria-label="日志类型筛选">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部类型</SelectItem>
            <SelectItem value="chat">AI 问答</SelectItem>
            <SelectItem value="image">AI 绘画</SelectItem>
            <SelectItem value="email">邮件</SelectItem>
            <SelectItem value="test">连接测试</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={status}
          onValueChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-[140px]" aria-label="日志状态筛选">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="success">成功</SelectItem>
            <SelectItem value="failed">失败</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={() => void logsQuery.refetch()}
        >
          <RefreshCw className={logsQuery.isFetching ? 'size-4 animate-spin' : 'size-4'} />
          刷新
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        调用日志仅记录模型、时间、状态、用量与错误类型，不记录用户完整私人对话内容。
      </p>
      {logsQuery.isError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card py-10 text-sm text-muted-foreground">
          {extractErrorMessage(logsQuery.error, '日志加载失败')}
          <Button variant="outline" size="sm" onClick={() => void logsQuery.refetch()}>
            重试
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card p-1">
          <Table<ApiCallLogItem>
            columns={columns}
            dataSource={logsQuery.data?.items ?? []}
            loading={logsQuery.isLoading}
            rowKey="id"
            size="middle"
            scroll={{ x: 1300, y: 480 }}
            pagination={{
              current: page,
              pageSize,
              total: logsQuery.data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              },
            }}
          />
        </div>
      )}
    </div>
  );
};

const ErrorsPanel: React.FC = () => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const errorsQuery = useQuery({
    queryKey: ['admin', 'errors', page, pageSize],
    queryFn: () => listErrors(page, pageSize),
    retry: false,
  });

  const columns: TableColumnsType<SystemErrorLogItem> = [
    {
      title: '时间',
      dataIndex: 'createdAt',
      width: 160,
      fixed: 'left',
      render: (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm:ss'),
    },
    { title: '来源', dataIndex: 'source', width: 120 },
    {
      title: '错误消息',
      dataIndex: 'message',
      width: 260,
      render: (value: string) => <span className="break-words">{value}</span>,
    },
    { title: '路径', dataIndex: 'path', width: 180, render: (v: string | null) => v || '—' },
    {
      title: '详情',
      dataIndex: 'detail',
      width: 320,
      render: (value: string | null) =>
        value ? (
          <span className="line-clamp-3 text-xs text-muted-foreground" title={value}>
            {value}
          </span>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => void errorsQuery.refetch()}>
          <RefreshCw className={errorsQuery.isFetching ? 'size-4 animate-spin' : 'size-4'} />
          刷新
        </Button>
      </div>
      {errorsQuery.isError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card py-10 text-sm text-muted-foreground">
          {extractErrorMessage(errorsQuery.error, '错误日志加载失败')}
          <Button variant="outline" size="sm" onClick={() => void errorsQuery.refetch()}>
            重试
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card p-1">
          <Table<SystemErrorLogItem>
            columns={columns}
            dataSource={errorsQuery.data?.items ?? []}
            loading={errorsQuery.isLoading}
            rowKey="id"
            size="middle"
            scroll={{ x: 1000, y: 480 }}
            pagination={{
              current: page,
              pageSize,
              total: errorsQuery.data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              },
            }}
          />
        </div>
      )}
    </div>
  );
};

const SystemPage: React.FC = () => {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">系统设置</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          管理邮件服务、基础安全设置，以及查看 API 调用日志与系统错误日志。
        </p>
      </div>

      <Tabs defaultValue="smtp" className="space-y-4">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-transparent p-0">
          <TabsTrigger value="smtp" className="data-[state=active]:bg-muted">
            邮件服务
          </TabsTrigger>
          <TabsTrigger value="security" className="data-[state=active]:bg-muted">
            安全设置
          </TabsTrigger>
          <TabsTrigger value="logs" className="data-[state=active]:bg-muted">
            API 调用日志
          </TabsTrigger>
          <TabsTrigger value="errors" className="data-[state=active]:bg-muted">
            系统错误日志
          </TabsTrigger>
        </TabsList>
        <TabsContent value="smtp">
          <SmtpPanel />
        </TabsContent>
        <TabsContent value="security">
          <SecurityPanel />
        </TabsContent>
        <TabsContent value="logs">
          <LogsPanel />
        </TabsContent>
        <TabsContent value="errors">
          <ErrorsPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default SystemPage;
