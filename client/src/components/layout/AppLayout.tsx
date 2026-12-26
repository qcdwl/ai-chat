import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';

import { cn } from '@client/src/lib/utils';
import { Button } from '@client/src/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@client/src/components/ui/sheet';
import { SidebarContent } from './SidebarContent';

interface AppShellContextValue {
  openMobileSidebar: () => void;
}

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) return { openMobileSidebar: () => undefined };
  return ctx;
}

export const MobileMenuButton: React.FC<{ className?: string }> = ({ className }) => {
  const { openMobileSidebar } = useAppShell();
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn('size-9 shrink-0 md:hidden', className)}
      onClick={openMobileSidebar}
      aria-label="打开导航菜单"
    >
      <Menu className="size-5" />
    </Button>
  );
};

const SIDEBAR_KEY = 'aiqa_sidebar_collapsed';

const AppLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggleCollapse = useCallback((): void => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const shellValue = useMemo<AppShellContextValue>(
    () => ({ openMobileSidebar: () => setMobileOpen(true) }),
    [],
  );

  return (
    <AppShellContext.Provider value={shellValue}>
      <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
        <aside
          className={cn(
            'hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out md:flex',
            collapsed ? 'w-16' : 'w-[260px]',
          )}
        >
          <SidebarContent collapsed={collapsed} onToggleCollapse={toggleCollapse} />
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[280px] border-sidebar-border bg-sidebar p-0">
            <SheetTitle className="sr-only">导航菜单</SheetTitle>
            <SidebarContent collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Outlet />
        </main>
      </div>
    </AppShellContext.Provider>
  );
};

export default AppLayout;
