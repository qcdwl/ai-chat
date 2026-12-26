import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { MessageSquare, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import {
  deleteConversation,
  listConversations,
  renameConversation,
} from '@client/src/api/chat';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useAuth } from '@client/src/contexts/AuthContext';
import { cn } from '@client/src/lib/utils';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@client/src/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@client/src/components/ui/dropdown-menu';
import { Skeleton } from '@client/src/components/ui/skeleton';
import type { ConversationItem } from '@shared/api.interface';

interface ConversationListProps {
  search: string;
  onNavigate?: () => void;
  collapsed?: boolean;
}

interface GroupedConversations {
  label: string;
  items: ConversationItem[];
}

function groupConversations(items: ConversationItem[]): GroupedConversations[] {
  const today = dayjs().startOf('day');
  const yesterday = today.subtract(1, 'day');
  const weekAgo = today.subtract(7, 'day');
  const groups: GroupedConversations[] = [
    { label: '今天', items: [] },
    { label: '昨天', items: [] },
    { label: '最近 7 天', items: [] },
    { label: '更早', items: [] },
  ];
  for (const item of items) {
    const updated = dayjs(item.updatedAt);
    if (updated.isAfter(today) || updated.isSame(today, 'day')) groups[0].items.push(item);
    else if (updated.isSame(yesterday, 'day')) groups[1].items.push(item);
    else if (updated.isAfter(weekAgo)) groups[2].items.push(item);
    else groups[3].items.push(item);
  }
  return groups.filter((group) => group.items.length > 0);
}

export const ConversationList: React.FC<ConversationListProps> = ({
  search,
  onNavigate,
  collapsed,
}) => {
  const { user, initializing } = useAuth();
  const navigate = useNavigate();
  const { id: activeId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [renameTarget, setRenameTarget] = useState<ConversationItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<ConversationItem | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ['conversations'],
    queryFn: () => listConversations(),
    enabled: Boolean(user),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      renameConversation(id, title),
    retry: false,
    onSuccess: () => {
      toast.success('对话标题已修改');
      setRenameTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['conversation'] });
    },
    onError: (error) => toast.error(extractErrorMessage(error, '修改标题失败')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteConversation(id),
    retry: false,
    onSuccess: (_data, deletedId) => {
      toast.success('对话已删除');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (activeId === deletedId) navigate('/');
    },
    onError: (error) => toast.error(extractErrorMessage(error, '删除对话失败')),
  });

  const filtered = useMemo(() => {
    const list = conversationsQuery.data ?? [];
    const keyword = search.trim().toLowerCase();
    if (!keyword) return list;
    return list.filter((item) => item.title.toLowerCase().includes(keyword));
  }, [conversationsQuery.data, search]);

  const groups = useMemo(() => groupConversations(filtered), [filtered]);

  if (collapsed) return null;

  if (initializing || (user && conversationsQuery.isLoading)) {
    return (
      <div className="space-y-2 px-2 py-1">
        {Array.from({ length: 5 }).map((_, index) => (
          <div key={index} className="flex items-center gap-2 px-2 py-2">
            <Skeleton className="size-4 rounded" />
            <Skeleton className="h-4 flex-1 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (!user) {
    return (
      <p className="px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        登录后可保存对话历史，并在不同设备查看。
      </p>
    );
  }

  if (conversationsQuery.isError) {
    return (
      <div className="px-3 py-2 text-xs text-muted-foreground">
        历史对话加载失败，
        <button
          type="button"
          className="text-primary underline-offset-2 hover:underline"
          onClick={() => void conversationsQuery.refetch()}
        >
          重试
        </button>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <p className="px-3 py-2 text-xs text-muted-foreground">
        {search.trim() ? '没有找到匹配的对话' : '暂无历史对话，开始你的第一次提问吧'}
      </p>
    );
  }

  return (
    <div className="space-y-3 px-2 pb-2">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground">
            {group.label}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const active = item.id === activeId;
              return (
                <div
                  key={item.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-lg px-1 transition-colors',
                    active
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'hover:bg-sidebar-accent/60',
                  )}
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm"
                    onClick={() => {
                      navigate(`/chat/${item.id}`);
                      onNavigate?.();
                    }}
                    aria-label={`打开对话 ${item.title}`}
                  >
                    <MessageSquare className="size-4 shrink-0 opacity-60" />
                    <span className="truncate">{item.title}</span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                        aria-label={`对话 ${item.title} 的更多操作`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          setRenameTarget(item);
                          setRenameValue(item.title);
                        }}
                      >
                        <Pencil className="size-4" />
                        重命名
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setDeleteTarget(item)}
                      >
                        <Trash2 className="size-4" />
                        删除
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>重命名对话</DialogTitle>
            <DialogDescription>输入新的对话标题，最多 100 个字符。</DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            maxLength={100}
            aria-label="对话标题"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>
              取消
            </Button>
            <Button
              disabled={!renameValue.trim() || renameMutation.isPending}
              onClick={() => {
                if (renameTarget) {
                  renameMutation.mutate({ id: renameTarget.id, title: renameValue.trim() });
                }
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
            <DialogTitle>删除对话</DialogTitle>
            <DialogDescription>
              删除后该对话及其全部消息将无法恢复，确定要删除「{deleteTarget?.title}」吗？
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
