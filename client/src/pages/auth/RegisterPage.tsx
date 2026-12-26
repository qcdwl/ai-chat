import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertTriangle, Loader2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';

import { register, sendCode } from '@client/src/api/auth';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useAuth } from '@client/src/contexts/AuthContext';
import { useSiteConfig } from '@client/src/contexts/SiteConfigContext';
import { useCountdown } from '@client/src/hooks/useCountdown';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { AuthShell } from './AuthShell';

const RegisterPage: React.FC = () => {
  const { user, loginWithToken } = useAuth();
  const { config } = useSiteConfig();
  const navigate = useNavigate();
  const { seconds, start } = useCountdown(60);
  const [email, setEmail] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) return <Navigate to="/" replace />;

  const needVerification = config?.requireEmailVerification ?? true;
  const smtpConfigured = config?.smtpConfigured ?? false;
  const hasAdmin = config?.hasAdmin ?? false;
  const registrationOpen = config?.registrationOpen ?? true;
  const codeRequired = needVerification && smtpConfigured;
  const bootstrapNoVerify = needVerification && !smtpConfigured && !hasAdmin;
  const blockedBySmtp = needVerification && !smtpConfigured && hasAdmin;

  const handleSendCode = async (): Promise<void> => {
    if (sending || seconds > 0) return;
    setError('');
    if (!email.trim()) {
      setError('请先输入邮箱地址');
      return;
    }
    setSending(true);
    try {
      await sendCode(email.trim(), 'register');
      toast.success('验证码已发送，请查收邮箱');
      start();
    } catch (err) {
      setError(extractErrorMessage(err, '验证码发送失败'));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    if (blockedBySmtp) {
      setError('邮箱验证服务尚未配置，暂时无法注册，请联系管理员');
      return;
    }
    if (!email.trim() || !nickname.trim() || !password || !confirmPassword) {
      setError('请完整填写注册信息');
      return;
    }
    if (codeRequired && !code.trim()) {
      setError('请输入邮箱验证码');
      return;
    }
    setSubmitting(true);
    try {
      const result = await register({
        email: email.trim(),
        nickname: nickname.trim(),
        password,
        confirmPassword,
        code: codeRequired ? code.trim() : undefined,
      });
      loginWithToken(result.token, result.user);
      toast.success(result.isFirstAdmin ? '管理员账号创建成功' : '注册成功');
      navigate(result.isFirstAdmin ? '/admin' : '/', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, '注册失败，请检查填写内容'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="注册账号" description="使用邮箱注册，创建属于你的 AI 工作台账号">
      {!registrationOpen ? (
        <div className="space-y-4">
          <Alert variant="warning">
            <AlertTriangle className="size-4" />
            <AlertDescription>当前暂未开放注册，请稍后再试。</AlertDescription>
          </Alert>
          <p className="text-center text-sm text-muted-foreground">
            已有账号？
            <Link to="/login" className="ml-1 text-primary underline-offset-2 hover:underline">
              去登录
            </Link>
          </p>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
          {error ? (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {blockedBySmtp ? (
            <Alert variant="warning">
              <AlertTriangle className="size-4" />
              <AlertDescription>
                邮箱验证服务尚未配置，暂时无法注册，请联系管理员在管理后台完成 SMTP 设置。
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="register-email">邮箱地址</Label>
            <Input
              id="register-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-nickname">用户昵称</Label>
            <Input
              id="register-nickname"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              maxLength={30}
              placeholder="1-30 个字符"
            />
          </div>

          {codeRequired ? (
            <div className="space-y-1.5">
              <Label htmlFor="register-code">邮箱验证码</Label>
              <div className="flex gap-2">
                <Input
                  id="register-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  maxLength={6}
                  inputMode="numeric"
                  placeholder="6 位验证码"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  disabled={sending || seconds > 0}
                  onClick={() => void handleSendCode()}
                >
                  {sending ? <Loader2 className="size-4 animate-spin" /> : null}
                  {seconds > 0 ? `${seconds}s 后重发` : '发送验证码'}
                </Button>
              </div>
            </div>
          ) : bootstrapNoVerify ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              首次初始化：当前为第一个注册账号，无需邮箱验证码，将自动成为管理员。
            </p>
          ) : !needVerification ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
              当前无需邮箱验证码，填写信息即可注册。
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="register-password">登录密码</Label>
            <Input
              id="register-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="8-64 位，需包含字母和数字"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="register-confirm">确认密码</Label>
            <Input
              id="register-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="再次输入密码"
            />
          </div>

          <Button type="submit" className="w-full" disabled={submitting || blockedBySmtp}>
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
            注册
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            已有账号？
            <Link to="/login" className="ml-1 text-primary underline-offset-2 hover:underline">
              去登录
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
};

export default RegisterPage;
