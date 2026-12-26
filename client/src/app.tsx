import React, { lazy } from 'react';
import { Route, Routes } from 'react-router-dom';

import AppLayout from '@client/src/components/layout/AppLayout';
import ChatPage from '@client/src/pages/chat/ChatPage';
import NotFound from '@client/src/pages/NotFound/NotFound';
import { ThemeProvider } from '@client/src/contexts/ThemeContext';
import { AuthProvider } from '@client/src/contexts/AuthContext';
import { SiteConfigProvider } from '@client/src/contexts/SiteConfigContext';
import { Skeleton } from '@client/src/components/ui/skeleton';

const DrawPage = lazy(() => import('@client/src/pages/draw/DrawPage'));
const SettingsPage = lazy(() => import('@client/src/pages/settings/SettingsPage'));
const LoginPage = lazy(() => import('@client/src/pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('@client/src/pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@client/src/pages/auth/ForgotPasswordPage'));
const AdminLayout = lazy(() => import('@client/src/pages/admin/AdminLayout'));
const AdminOverviewPage = lazy(() => import('@client/src/pages/admin/OverviewPage'));
const AdminUsersPage = lazy(() => import('@client/src/pages/admin/UsersPage'));
const AdminModelsPage = lazy(() => import('@client/src/pages/admin/ModelsPage'));
const AdminQuotaPage = lazy(() => import('@client/src/pages/admin/QuotaPage'));
const AdminSitePage = lazy(() => import('@client/src/pages/admin/SitePage'));
const AdminSeoPage = lazy(() => import('@client/src/pages/admin/SeoPage'));
const AdminSystemPage = lazy(() => import('@client/src/pages/admin/SystemPage'));

const PageFallback: React.FC = () => (
  <div className="flex h-full min-h-[320px] w-full flex-col gap-4 p-6">
    <Skeleton className="h-8 w-48" />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-24 rounded-xl" />
      ))}
    </div>
    <Skeleton className="h-64 w-full rounded-xl" />
  </div>
);

const page = (element: React.ReactNode): React.ReactElement => (
  <React.Suspense fallback={<PageFallback />}>{element}</React.Suspense>
);

const RoutesComponent: React.FC = () => {
  return (
    <ThemeProvider>
      <SiteConfigProvider>
        <AuthProvider>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<ChatPage />} />
              <Route path="chat/:id" element={<ChatPage />} />
              <Route path="draw" element={page(<DrawPage />)} />
              <Route path="settings" element={page(<SettingsPage />)} />
            </Route>

            <Route path="login" element={page(<LoginPage />)} />
            <Route path="register" element={page(<RegisterPage />)} />
            <Route path="forgot-password" element={page(<ForgotPasswordPage />)} />

            <Route path="admin" element={page(<AdminLayout />)}>
              <Route index element={page(<AdminOverviewPage />)} />
              <Route path="users" element={page(<AdminUsersPage />)} />
              <Route path="models" element={page(<AdminModelsPage />)} />
              <Route path="quota" element={page(<AdminQuotaPage />)} />
              <Route path="site" element={page(<AdminSitePage />)} />
              <Route path="seo" element={page(<AdminSeoPage />)} />
              <Route path="system" element={page(<AdminSystemPage />)} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </SiteConfigProvider>
    </ThemeProvider>
  );
};

export default RoutesComponent;
