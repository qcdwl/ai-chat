import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  changePassword,
  deleteAccount,
  fetchMe,
  updateProfile,
} from '@client/src/api/auth';
import { getUsageToday } from '@client/src/api/ai';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useAuth } from '@client/src/contexts/AuthContext';
import { useTheme } from '@client/src/contexts/ThemeContext';
import { useNoIndex } from '@client/src/hooks/useNoIndex';
import { MobileMenuButton } from '@client/src/components/layout/AppLayout';
import { UserMenu } from '@client/src/components/layout/UserMenu';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Avatar, AvatarFallback, AvatarImage } from '@client/src/components/ui/avatar';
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
import { Progress } from '@client/src/components/ui/progress';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@client/src/lib/utils';
import type { ThemeMode } from '@shared/api.interface';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: React.ReactNode }> = [
  { value: 'light', label: '浅色', icon: <Sun className="size-4" /> },
  { value: 'dark', label: '深色', icon: <Moon className="size-4" /> },
  { value: 'system', label: '跟随系统', icon: <Monitor className="size-4" /> },
];

const SettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, initializing, logout, setUser, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  useNoIndex();

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (user) setNickname(user.nickname);
  }, [user]);

  const usageQuery = useQuery({
    queryKey: ['usage-today'],
    queryFn: getUsageToday,
    enabled: Boolean(user),
    retry: false,
  });

  const profileMutation = useMutation({
    mutationFn: (payload: { nickname?: string; avatarUrl?: string | null }) => updateProfile(payload),
    retry: false,
    onSuccess: (updated) => {
      setUser(updated);
      toast.success('个人资料已更新');
    },
    onError: (error) => toast.error(extractErrorMessage(error, '保存失败')),
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      changePassword({ currentPassword, newPassword, confirmPassword }),
    retry: false,
    onSuccess: () => {
      toast.success('密码修改成功，请重新登录');
      logout();
      navigate('/login', { replace: true });
    },
    onError: (error) => setPasswordError(extractErrorMessage(error, '密码修改失败')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAccount({ password: deletePassword }),
    retry: false,
    onSuccess: () => {
      toast.success('账号已注销');
      setDeleteDialogOpen(false);
      logout();
      navigate('/', { replace: true });
    },
    onError: (error) => setDeleteError(extractErrorMessage(error, '注销失败')),
  });

  if (initializing) {
    return (
      <div className="p-6">
        <Skeleton className="mb-6 h-8 w-40" />
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: '/settings' }} />;
  }

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('头像图片不能超过 5MB');
      return;
    }
    setAvatarUploading(true);
    try {
      const [{ getDataloom }, { getDefaultBucketId }] = await Promise.all([
        import('@lark-apaas/client-toolkit/dataloom'),
        import('@lark-apaas/client-toolkit/tools/storage'),
      ]);
      const dataloom = await getDataloom();
      const { data, error } = await dataloom.storage
        .from(getDefaultBucketId())
        .uploadFile(file);
      if (error || !data) {
        throw new Error(error && 'error_msg' in error ? String(error.error_msg) : '上传失败');
      }
      await profileMutation.mutateAsync({ avatarUrl: data.download_url });
    } catch (error) {
      toast.error(extractErrorMessage(error, '头像上传失败，请稍后重试'));
    } finally {
      setAvatarUploading(false);
    }
  };

  const usage = usageQuery.data;
  const chatPercent =
    usage && usage.chatLimit > 0 ? Math.min(100, Math.round((usage.chatCount / usage.chatLimit) * 100)) : 100;
  const imagePercent =
    usage && usage.imageLimit > 0 ? Math.min(100, Math.round((usage.imageCount / usage.imageLimit) * 100)) : 100;
  const initial = (user.nickname || user.email).slice(0, 1).toUpperCase();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/80 px-3 backdrop-blur md:px-6">
        <div className="flex items-center gap-2">
          <MobileMenuButton />
          <h1 className="text-base font-semibold">个人中心</h1>
        </div>
        <UserMenu />
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:px-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">个人资料</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="relative">
                  <Avatar className="size-16 border">
                    {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt={user.nickname} /> : null}
                    <AvatarFallback className="bg-primary/10 text-lg font-medium text-primary">
                      {initial}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    type="button"
                    className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border bg-background shadow-sm hover:bg-muted"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={avatarUploading}
                    aria-label="更换头像"
                  >
                    {avatarUploading ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Camera className="size-3.5" />
                    )}
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => void handleAvatarChange(event)}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{user.nickname}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {user.role === 'admin' ? '管理员账号' : '普通用户'}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-nickname">昵称</Label>
                  <Input
                    id="settings-nickname"
                    value={nickname}
                    maxLength={30}
                    onChange={(event) => setNickname(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settings-email">注册邮箱</Label>
                  <Input id="settings-email" value={user.email} disabled readOnly />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  disabled={
                    profileMutation.isPending ||
                    !nickname.trim() ||
                    nickname.trim() === user.nickname
                  }
                  onClick={() => profileMutation.mutate({ nickname: nickname.trim() })}
                >
                  {profileMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                  保存资料
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">今日使用情况</CardTitle>
            </CardHeader>
            <CardContent>
              {usageQuery.isLoading ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Skeleton className="h-20 rounded-lg" />
                  <Skeleton className="h-20 rounded-lg" />
                </div>
              ) : usageQuery.isError || !usage ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  使用额度加载失败
                  <Button variant="outline" size="sm" onClick={() => void usageQuery.refetch()}>
                    重试
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border p-3.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm text-muted-foreground">今日 AI 问答</span>
                      <span className="text-xs text-muted-foreground">
                        {usage.unlimited ? '管理员不受次数限制' : `剩余 ${usage.chatRemaining} 次`}
                      </span>
                    </div>
                    <p className="mt-1.5 text-2xl font-semibold">
                      {usage.chatCount}
                      <span className="ml-1 text-sm font-normal text-muted-foreground">
                        {usage.unlimited ? '次（仍计入统计）' : `/ ${usage.chatLimit} 次`}
                      </span>
                    </p>
                    {usage.unlimited ? null : <Progress value={chatPercent} className="mt-3" />}
                  </div>
                  <div className="rounded-xl border p-3.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm text-muted-foreground">今日 AI 绘画</span>
                      <span className="text-xs text-muted-foreground">
                        {usage.unlimited ? '管理员不受次数限制' : `剩余 ${usage.imageRemaining} 张`}
                      </span>
                    </div>
                    <p className="mt-1.5 text-2xl font-semibold">
                      {usage.imageCount}
                      <span className="ml-1 text-sm font-normal text-muted-foreground">
                        {usage.unlimited ? '张（仍计入统计）' : `/ ${usage.imageLimit} 张`}
                      </span>
                    </p>
                    {usage.unlimited ? null : <Progress value={imagePercent} className="mt-3" />}
                  </div>
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                免费额度每日 0 点（北京时间）重置，管理员可为单个账号单独设置额度。
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">外观主题</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((option) => {
                  const active = theme === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setTheme(option.value)}
                      aria-pressed={active}
                      className={cn(
                        'flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-sm transition-colors',
                        active
                          ? 'border-primary bg-primary/5 text-primary'
                          : 'hover:bg-muted/60',
                      )}
                    >
                      {option.icon}
                      <span>{option.label}</span>
                      {active ? <Check className="size-3.5" /> : null}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">修改密码</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {passwordError ? (
                <Alert variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertDescription>{passwordError}</AlertDescription>
                </Alert>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="current-password">当前密码</Label>
                  <Input
                    id="current-password"
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">新密码</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="8-64 位，含字母和数字"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-new-password">确认新密码</Label>
                  <Input
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  disabled={
                    passwordMutation.isPending ||
                    !currentPassword ||
                    !newPassword ||
                    !confirmPassword
                  }
                  onClick={() => {
                    setPasswordError('');
                    passwordMutation.mutate();
                  }}
                >
                  {passwordMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                  修改密码
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">账号操作</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
              >
                <LogOut className="size-4" />
                退出登录
              </Button>
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  setDeletePassword('');
                  setDeleteError('');
                  setDeleteDialogOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                注销账号
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>注销账号</DialogTitle>
            <DialogDescription>
              注销后，你的对话历史、绘画记录、个人作品和使用统计将被永久删除且无法恢复。请输入登录密码确认。
            </DialogDescription>
          </DialogHeader>
          {deleteError ? (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}
          <Input
            type="password"
            value={deletePassword}
            onChange={(event) => setDeletePassword(event.target.value)}
            placeholder="请输入登录密码"
            aria-label="登录密码"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={!deletePassword || deleteMutation.isPending}
              onClick={() => {
                setDeleteError('');
                deleteMutation.mutate();
              }}
            >
              {deleteMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              确认注销
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SettingsPage;
