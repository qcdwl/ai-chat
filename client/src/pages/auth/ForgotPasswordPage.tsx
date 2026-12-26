import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { forgotPassword, resetPassword } from '@client/src/api/auth';
import { extractErrorMessage } from '@client/src/lib/api-client';
import { useCountdown } from '@client/src/hooks/useCountdown';
import { Alert, AlertDescription } from '@client/src/components/ui/alert';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { AuthShell } from './AuthShell';

const ForgotPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { seconds, start } = useCountdown(60);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSendCode = async (): Promise<void> => {
    if (sending || seconds > 0) return;
    setError('');
    if (!email.trim()) {
      setError('请先输入注册邮箱');
      return;
    }
    setSending(true);
    try {
      await forgotPassword(email.trim());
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
    if (!email.trim() || !code.trim() || !password || !confirmPassword) {
      setError('请完整填写邮箱、验证码和新密码');
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword({
        email: email.trim(),
        code: code.trim(),
        password,
        confirmPassword,
      });
      toast.success('密码已重置，请使用新密码登录');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, '密码重置失败，请检查验证码'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="重置密码" description="通过注册邮箱验证码重新设置登录密码">
      <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
        {error ? (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="forgot-email">注册邮箱</Label>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="forgot-code">邮箱验证码</Label>
          <div className="flex gap-2">
            <Input
              id="forgot-code"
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

        <div className="space-y-1.5">
          <Label htmlFor="forgot-password">新密码</Label>
          <Input
            id="forgot-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="8-64 位，需包含字母和数字"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="forgot-confirm">确认新密码</Label>
          <Input
            id="forgot-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="再次输入新密码"
          />
        </div>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
          重置密码
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          想起密码了？
          <Link to="/login" className="ml-1 text-primary underline-offset-2 hover:underline">
            返回登录
          </Link>
        </p>
      </form>
    </AuthShell>
  );
};

export default ForgotPasswordPage;
