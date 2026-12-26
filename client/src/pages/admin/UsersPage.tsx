import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { Pencil, RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Table, type TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';

import {
  adminDeleteUser,
  adminListUsers,
  adminUpdateUser,
} from '@client/src/api/auth';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { Badge } from '@client/src/components/ui/badge';
import { Button } from '@client/src/components/ui/button';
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
import { Switch } from '@client/src/components/ui/switch';
import { USER_ROLE_LABELS } from '@shared/api.interface';
import type { AdminUpdateUserRequest, AdminUserItem } from '@shared/api.interface';

const UsersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchInput, setSearchInput] = useState('');
  const [searchKeyword, setSearchKeyword] = useState('');
  const [editTarget, setEditTarget] = useState<AdminUserItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUserItem | null>(null);

  const [editNickname, setEditNickname] = useState('');
  const [editRole, setEditRole] = useState<'user' | 'admin'>('user');
  const [editDisabled, setEditDisabled] = useState(false);
  const [editChatLimit, setEditChatLimit] = useState('');
  const [editImageLimit, setEditImageLimit] = useState('');

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', page, pageSize, searchKeyword],
    queryFn: () => adminListUsers(page, pageSize, searchKeyword),
    retry: false,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AdminUpdateUserRequest }) =>
      adminUpdateUser(id, payload),
    retry: false,
    onSuccess: () => {
      toast.success('用户信息已更新');
      setEditTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
    onError: (error) => toast.error(extractErrorMessage(error, '更新用户失败')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminDeleteUser(id),
    retry: false,
    onSuccess: () => {
      toast.success('用户已删除');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    },
    onError: (error) => toast.error(extractErrorMessage(error, '删除用户失败')),
  });

  const openEdit = (user: AdminUserItem): void => {
    setEditTarget(user);
    setEditNickname(user.nickname);
    setEditRole(user.role);
    setEditDisabled(user.disabled);
    setEditChatLimit(user.dailyChatLimit === null ? '' : String(user.dailyChatLimit));
    setEditImageLimit(user.dailyImageLimit === null ? '' : String(user.dailyImageLimit));
  };

  const parseLimit = (value: string): number | null => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.floor(num);
  };

  const columns: TableColumnsType<AdminUserItem> = [
    {
      title: '用户',
      key: 'user',
      fixed: 'left',
      width: 240,
      render: (_value, record) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{record.nickname}</p>
          <p className="truncate text-xs text-muted-foreground">{record.email}</p>
        </div>
      ),
    },
    {
      title: '角色',
      dataIndex: 'role',
      width: 100,
      render: (role: AdminUserItem['role']) => (
        <Badge variant={role === 'admin' ? 'default' : 'secondary'}>
          {USER_ROLE_LABELS[role] ?? role}
        </Badge>
      ),
    },
    {
      title: '状态',
      dataIndex: 'disabled',
      width: 90,
      render: (disabled: boolean) => (
        <Badge variant={disabled ? 'destructive' : 'outline'}>
          {disabled ? '已禁用' : '正常'}
        </Badge>
      ),
    },
    {
      title: '今日问答 / 绘画',
      key: 'todayUsage',
      width: 150,
      render: (_value, record) => `${record.todayChatCount} 次 / ${record.todayImageCount} 张`,
    },
    {
      title: '累计问答 / 绘画',
      key: 'totalUsage',
      width: 150,
      render: (_value, record) => `${record.totalChatCount} 次 / ${record.totalImageCount} 张`,
    },
    {
      title: '注册时间',
      dataIndex: 'createdAt',
      width: 150,
      render: (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm'),
    },
    {
      title: '最近登录',
      dataIndex: 'lastLoginAt',
      width: 150,
      render: (value: string | null) =>
        value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '从未登录',
    },
    {
      title: '操作',
      key: 'action',
      fixed: 'right',
      width: 160,
      render: (_value, record) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => openEdit(record)}>
            <Pencil className="size-3.5" />
            编辑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => setDeleteTarget(record)}
          >
            <Trash2 className="size-3.5" />
            删除
          </Button>
        </div>
      ),
    },
  ];

  const handleSearch = (): void => {
    setPage(1);
    setSearchKeyword(searchInput.trim());
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">用户管理</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          查看用户列表、使用次数与登录信息，设置单个用户的每日额度，启用/禁用或删除账号。
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleSearch();
            }}
            placeholder="搜索邮箱或昵称"
            aria-label="搜索用户"
            className="pl-8"
          />
        </div>
        <Button onClick={handleSearch}>搜索</Button>
        {searchKeyword ? (
          <Button
            variant="ghost"
            onClick={() => {
              setSearchInput('');
              setSearchKeyword('');
              setPage(1);
            }}
          >
            清除搜索
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={() => void usersQuery.refetch()}
        >
          <RefreshCw className={usersQuery.isFetching ? 'size-4 animate-spin' : 'size-4'} />
          刷新
        </Button>
      </div>

      {usersQuery.isError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card py-10 text-sm text-muted-foreground">
          {extractErrorMessage(usersQuery.error, '用户列表加载失败')}
          <Button variant="outline" size="sm" onClick={() => void usersQuery.refetch()}>
            重试
          </Button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card p-1">
          <Table<AdminUserItem>
            columns={columns}
            dataSource={usersQuery.data?.items ?? []}
            loading={usersQuery.isLoading}
            rowKey="id"
            size="middle"
            scroll={{ x: 1200, y: 500 }}
            pagination={{
              current: page,
              pageSize,
              total: usersQuery.data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              showTotal: (total) => `共 ${total} 位用户`,
              onChange: (nextPage, nextPageSize) => {
                setPage(nextPage);
                setPageSize(nextPageSize);
              },
            }}
          />
        </div>
      )}

      <Dialog open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>编辑用户</DialogTitle>
            <DialogDescription>{editTarget?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-nickname">昵称</Label>
              <Input
                id="edit-nickname"
                value={editNickname}
                maxLength={30}
                onChange={(event) => setEditNickname(event.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>角色</Label>
                <Select
                  value={editRole}
                  onValueChange={(value) => setEditRole(value === 'admin' ? 'admin' : 'user')}
                >
                  <SelectTrigger className="w-full" aria-label="角色">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">普通用户</SelectItem>
                    <SelectItem value="admin">管理员</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>账号状态</Label>
                <div className="flex h-9 items-center gap-2">
                  <Switch
                    checked={!editDisabled}
                    onCheckedChange={(checked) => setEditDisabled(!checked)}
                    aria-label="启用账号"
                  />
                  <span className="text-sm">{editDisabled ? '已禁用' : '正常'}</span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-chat-limit">每日问答额度</Label>
                <Input
                  id="edit-chat-limit"
                  type="number"
                  min={0}
                  value={editChatLimit}
                  onChange={(event) => setEditChatLimit(event.target.value)}
                  placeholder="留空跟随全局"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-image-limit">每日绘画额度</Label>
                <Input
                  id="edit-image-limit"
                  type="number"
                  min={0}
                  value={editImageLimit}
                  onChange={(event) => setEditImageLimit(event.target.value)}
                  placeholder="留空跟随全局"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              留空表示使用全局每日额度；填写 0 表示禁止该用户使用对应功能。
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              取消
            </Button>
            <Button
              disabled={updateMutation.isPending || !editNickname.trim()}
              onClick={() => {
                if (!editTarget) return;
                updateMutation.mutate({
                  id: editTarget.id,
                  payload: {
                    nickname: editNickname.trim(),
                    role: editRole,
                    disabled: editDisabled,
                    dailyChatLimit: parseLimit(editChatLimit),
                    dailyImageLimit: parseLimit(editImageLimit),
                  },
                });
              }}
            >
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>删除用户</DialogTitle>
            <DialogDescription>
              删除后该用户的对话、绘画记录和个人作品将一并永久删除，无法恢复。确定删除「
              {deleteTarget?.nickname}（{deleteTarget?.email}）」吗？
            </DialogDescription>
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

export default UsersPage;
