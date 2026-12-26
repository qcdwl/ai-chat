import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bot,
  Brush,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SquarePen,
} from 'lucide-react';

import { useAuth } from '@client/src/contexts/AuthContext';
import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import { cn } from '@client/src/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@client/src/components/ui/avatar';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Image } from '@client/src/components/ui/image';
import { ConversationList } from './ConversationList';

interface SidebarContentProps {
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  cn(
    'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
      : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
  );

export const SidebarContent: React.FC<SidebarContentProps> = ({
  collapsed,
  onToggleCollapse,
  onNavigate,
}) => {
  const { user } = useAuth();
  const { config } = useSiteConfig();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const siteName = config?.siteName || 'AI问答';
  const initial = (user?.nickname || user?.email || 'U').slice(0, 1).toUpperCase();

  const startNewChat = (): void => {
    navigate('/', { state: { newChat: Date.now() } });
    setSearch('');
    onNavigate?.();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={cn(
          'flex h-14 shrink-0 items-center gap-2 px-3',
          collapsed ? 'justify-center' : 'justify-between',
        )}
      >
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2"
          onClick={onNavigate}
          aria-label={`${siteName} 首页`}
        >
          {config?.siteLogo ? (
            <Image
              src={config.siteLogo}
              alt={siteName}
              width={32}
              height={32}
              className="size-8 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Bot className="size-[18px]" />
            </span>
          )}
          {!collapsed ? (
            <span className="truncate text-[15px] font-semibold tracking-tight">{siteName}</span>
          ) : null}
        </Link>
        {!collapsed && onToggleCollapse ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-muted-foreground"
            onClick={onToggleCollapse}
            aria-label="收起侧边栏"
          >
            <PanelLeftClose className="size-4" />
          </Button>
        ) : null}
      </div>

      <div className={cn('shrink-0 px-3', collapsed ? 'flex justify-center' : '')}>
        {collapsed ? (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="size-9"
              onClick={startNewChat}
              aria-label="新建对话"
            >
              <SquarePen className="size-4" />
            </Button>
            {onToggleCollapse ? (
              <Button
                variant="ghost"
                size="icon"
                className="mt-1 size-9"
                onClick={onToggleCollapse}
                aria-label="展开侧边栏"
              >
                <PanelLeftOpen className="size-4" />
              </Button>
            ) : null}
          </>
        ) : (
          <Button
            variant="outline"
            className="w-full justify-start gap-2 border-sidebar-border bg-background/60 shadow-none hover:bg-background"
            onClick={startNewChat}
          >
            <SquarePen className="size-4" />
            新建对话
          </Button>
        )}
      </div>

      <div className={cn('mt-3 shrink-0 space-y-1 px-3', collapsed && 'flex flex-col items-center px-2')}>
        {collapsed ? (
          <>
            <NavLink to="/" end className={({ isActive }) => navLinkClass({ isActive }) + ' justify-center px-0 py-2 w-9'} aria-label="AI问答">
              <MessageSquare className="size-4" />
            </NavLink>
            <NavLink to="/draw" className={({ isActive }) => navLinkClass({ isActive }) + ' justify-center px-0 py-2 w-9'} aria-label="AI绘画">
              <Brush className="size-4" />
            </NavLink>
          </>
        ) : (
          <>
            <NavLink to="/" end className={navLinkClass}>
              <MessageSquare className="size-4" />
              AI问答
            </NavLink>
            <NavLink to="/draw" className={navLinkClass}>
              <Brush className="size-4" />
              AI绘画
            </NavLink>
          </>
        )}
      </div>

      {!collapsed ? (
        <div className="mt-4 min-h-0 flex-1 px-3">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索对话"
              aria-label="搜索对话"
              className="h-8 bg-background/60 pl-8 text-sm shadow-none"
            />
          </div>
          <div className="scrollbar-thin -mx-2 max-h-full overflow-y-auto pb-2">
            <ConversationList search={search} onNavigate={onNavigate} />
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1" />
      )}

      <div className="mt-auto shrink-0 border-t border-sidebar-border p-2.5">
        {user ? (
          <Link
            to="/settings"
            onClick={onNavigate}
            className={cn(
              'flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-sidebar-accent/60',
              collapsed && 'justify-center',
            )}
            aria-label="个人中心"
          >
            <Avatar className="size-8 shrink-0 border">
              {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt={user.nickname} /> : null}
              <AvatarFallback className="bg-primary/10 text-xs font-medium text-primary">
                {initial}
              </AvatarFallback>
            </Avatar>
            {!collapsed ? (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user.nickname}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {user.role === 'admin' ? '管理员' : '个人设置'}
                  </p>
                </div>
                <Settings className="size-4 shrink-0 text-muted-foreground" />
              </>
            ) : null}
          </Link>
        ) : (
          <div className={cn('flex flex-col gap-2', collapsed && 'items-center')}>
            {collapsed ? (
              <Button variant="ghost" size="icon" className="size-9" asChild>
                <Link to="/login" aria-label="登录">
                  <Settings className="size-4" />
                </Link>
              </Button>
            ) : (
              <>
                <Button variant="outline" size="sm" className="w-full" asChild>
                  <Link to="/login" onClick={onNavigate}>
                    登录
                  </Link>
                </Button>
                <Button size="sm" className="w-full" asChild>
                  <Link to="/register" onClick={onNavigate}>
                    注册账号
                  </Link>
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
