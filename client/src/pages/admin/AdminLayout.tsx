import React from 'react';
import { Link, Navigate, NavLink, Outlet } from 'react-router-dom';
import {
  ArrowLeft,
  Cpu,
  Gauge,
  Globe,
  LayoutDashboard,
  Search,
  Settings2,
  ShieldAlert,
  Users,
} from 'lucide-react';

import { useAuth } from '@client/src/contexts/AuthContext';
import { useNoIndex } from '@client/src/hooks/useNoIndex';
import { UserMenu } from '@client/src/components/layout/UserMenu';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { cn } from '@client/src/lib/utils';

interface AdminNavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
}

const NAV_ITEMS: AdminNavItem[] = [
  { to: '/admin', label: '数据概览', icon: <LayoutDashboard className="size-4" />, end: true },
  { to: '/admin/users', label: '用户管理', icon: <Users className="size-4" /> },
  { to: '/admin/models', label: 'API 与模型', icon: <Cpu className="size-4" /> },
  { to: '/admin/quota', label: '使用额度', icon: <Gauge className="size-4" /> },
  { to: '/admin/site', label: '网站设置', icon: <Globe className="size-4" /> },
  { to: '/admin/seo', label: 'SEO 设置', icon: <Search className="size-4" /> },
  { to: '/admin/system', label: '系统设置', icon: <Settings2 className="size-4" /> },
];

const navClass = ({ isActive }: { isActive: boolean }): string =>
  cn(
    'flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-primary/10 text-primary'
      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );

const AdminLayout: React.FC = () => {
  const { user, initializing } = useAuth();
  useNoIndex();

  if (initializing) {
    return (
      <div className="flex h-dvh">
        <div className="hidden w-[220px] border-r bg-card p-4 md:block">
          <Skeleton className="mb-6 h-8 w-32" />
          <div className="space-y-2">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="h-9 w-full rounded-lg" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6">
          <Skeleton className="mb-6 h-8 w-48" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-28 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: '/admin' }} />;
  }

  if (user.role !== 'admin') {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldAlert className="size-7" />
        </span>
        <h1 className="text-xl font-semibold">无访问权限</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          管理后台仅限管理员账号访问。如需权限，请联系当前管理员在「用户管理」中调整角色。
        </p>
        <Button asChild variant="outline">
          <Link to="/">
            <ArrowLeft className="size-4" />
            返回前台
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-muted/20">
      <aside className="hidden w-[220px] shrink-0 flex-col border-r bg-card md:flex">
        <div className="flex h-14 items-center gap-2 border-b px-4">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LayoutDashboard className="size-4" />
          </span>
          <span className="text-sm font-semibold">管理后台</span>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t p-3">
          <Button variant="outline" size="sm" className="w-full" asChild>
            <Link to="/">
              <ArrowLeft className="size-4" />
              返回前台
            </Link>
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background px-3 md:px-6">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold md:hidden">管理后台</span>
            <span className="hidden text-sm text-muted-foreground md:inline">
              管理员：{user.nickname}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="hidden md:inline-flex" asChild>
              <Link to="/">
                <ArrowLeft className="size-4" />
                返回前台
              </Link>
            </Button>
            <UserMenu />
          </div>
        </header>

        <div className="flex gap-1 overflow-x-auto border-b bg-background px-3 py-2 md:hidden">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </div>

        <main className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl p-4 md:p-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
