import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Loader2, LogIn } from 'lucide-react';
import { toast } from 'sonner';

import { login } from '@client/src/api/auth';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useAuth } from '@client/src/contexts/AuthContext';
import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { AuthShell } from './AuthShell';

const LoginPage: React.FC = () => {
  const { user, loginWithToken } = useAuth();
  const { config } = useSiteConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) return <Navigate to={from} replace />;

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    if (!email.trim() || !password) {
      setError('请输入邮箱和密码');
      return;
    }
    setSubmitting(true);
    try {
      const result = await login({ email: email.trim(), password });
      loginWithToken(result.token, result.user);
      toast.success('登录成功');
      navigate(from, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, '登录失败，请检查邮箱和密码'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="登录账号" description="登录后即可使用 AI 问答、AI 绘画并保存历史记录">
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        {error ? (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="login-email">邮箱地址</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">密码</Label>
            <Link
              to="/forgot-password"
              className="text-xs text-primary underline-offset-2 hover:underline"
            >
              忘记密码？
            </Link>
          </div>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="请输入密码"
          />
        </div>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? <Loader2 className="size-4 animate-spin" /> : <LogIn className="size-4" />}
          登录
        </Button>

        {config && !config.hasAdmin ? (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            首次使用？请先注册，第一个注册的账号将自动成为管理员。
          </p>
        ) : null}

        <p className="text-center text-sm text-muted-foreground">
          还没有账号？
          <Link to="/register" className="ml-1 text-primary underline-offset-2 hover:underline">
            立即注册
          </Link>
        </p>
      </form>
    </AuthShell>
  );
};

export default LoginPage;
