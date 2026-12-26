import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Save, Trash2 } from 'lucide-react';

import { Button } from '@client/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Skeleton } from '@client/src/components/ui/skeleton';
import { Switch } from '@client/src/components/ui/switch';
import { Textarea } from '@client/src/components/ui/textarea';
import { useAdminSettings } from './useAdminSettings';
import type { QuickPrompt, SiteSettings, ThemeMode } from '@shared/api.interface';
import { THEME_MODES } from '@shared/api.interface';

const THEME_LABELS: Record<ThemeMode, string> = {
  light: '浅色模式',
  dark: '深色模式',
  system: '跟随系统',
};

const SitePage: React.FC = () => {
  const { query, save } = useAdminSettings();

  const [siteName, setSiteName] = useState('');
  const [siteLogo, setSiteLogo] = useState('');
  const [favicon, setFavicon] = useState('');
  const [welcomeText, setWelcomeText] = useState('');
  const [siteDescription, setSiteDescription] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [contact, setContact] = useState('');
  const [defaultTheme, setDefaultTheme] = useState<ThemeMode>('system');
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [requireEmailVerification, setRequireEmailVerification] = useState(true);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [imageEnabled, setImageEnabled] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[]>([]);

  useEffect(() => {
    const site = query.data?.site;
    if (!site) return;
    setSiteName(site.siteName);
    setSiteLogo(site.siteLogo);
    setFavicon(site.favicon);
    setWelcomeText(site.welcomeText);
    setSiteDescription(site.siteDescription);
    setAnnouncement(site.announcement);
    setContact(site.contact);
    setDefaultTheme(site.defaultTheme);
    setRegistrationOpen(site.registrationOpen);
    setRequireEmailVerification(site.requireEmailVerification);
    setChatEnabled(site.chatEnabled);
    setImageEnabled(site.imageEnabled);
    setMaintenanceMode(site.maintenanceMode);
    setQuickPrompts(site.quickPrompts.map((item) => ({ ...item })));
  }, [query.data]);

  const handleSave = (): void => {
    const payload: SiteSettings = {
      siteName: siteName.trim() || 'AI问答',
      siteLogo: siteLogo.trim(),
      favicon: favicon.trim(),
      welcomeText: welcomeText.trim() || '今天想聊些什么？',
      siteDescription: siteDescription.trim(),
      quickPrompts: quickPrompts.filter((item) => item.label.trim()),
      announcement: announcement.trim(),
      defaultTheme,
      registrationOpen,
      requireEmailVerification,
      chatEnabled,
      imageEnabled,
      maintenanceMode,
      contact: contact.trim(),
    };
    save.mutate({ site: payload });
  };

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">网站设置</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          修改并保存后，前台立即更新，无需重新修改源码。
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">基础信息</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="site-name">网站名称</Label>
              <Input
                id="site-name"
                value={siteName}
                maxLength={40}
                onChange={(event) => setSiteName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="site-welcome">首页欢迎语</Label>
              <Input
                id="site-welcome"
                value={welcomeText}
                maxLength={60}
                onChange={(event) => setWelcomeText(event.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="site-logo">网站 Logo 地址</Label>
              <Input
                id="site-logo"
                value={siteLogo}
                onChange={(event) => setSiteLogo(event.target.value)}
                placeholder="https://...（留空使用默认图标）"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="site-favicon">Favicon 地址</Label>
              <Input
                id="site-favicon"
                value={favicon}
                onChange={(event) => setFavicon(event.target.value)}
                placeholder="https://...（留空沿用 Logo）"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="site-description">网站简介</Label>
            <Textarea
              id="site-description"
              value={siteDescription}
              rows={2}
              maxLength={200}
              onChange={(event) => setSiteDescription(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="site-announcement">网站公告</Label>
            <Textarea
              id="site-announcement"
              value={announcement}
              rows={2}
              maxLength={500}
              placeholder="显示在 AI 问答首页顶部，留空则不展示"
              onChange={(event) => setAnnouncement(event.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="site-contact">联系方式</Label>
              <Input
                id="site-contact"
                value={contact}
                maxLength={100}
                placeholder="邮箱或群号，用于维护提示展示"
                onChange={(event) => setContact(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>默认主题</Label>
              <Select value={defaultTheme} onValueChange={(value) => setDefaultTheme(value as ThemeMode)}>
                <SelectTrigger className="w-full" aria-label="默认主题">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {THEME_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {THEME_LABELS[mode]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">首页快捷指令</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {quickPrompts.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无快捷指令，可点击下方按钮添加。</p>
          ) : null}
          {quickPrompts.map((item, index) => (
            <div key={index} className="flex flex-wrap items-end gap-2">
              <div className="w-32 space-y-1.5">
                <Label>按钮名称</Label>
                <Input
                  value={item.label}
                  maxLength={12}
                  onChange={(event) =>
                    setQuickPrompts((prev) =>
                      prev.map((row, i) =>
                        i === index ? { ...row, label: event.target.value } : row,
                      ),
                    )
                  }
                />
              </div>
              <div className="min-w-[220px] flex-1 space-y-1.5">
                <Label>示例指令</Label>
                <Input
                  value={item.prompt}
                  maxLength={500}
                  onChange={(event) =>
                    setQuickPrompts((prev) =>
                      prev.map((row, i) =>
                        i === index ? { ...row, prompt: event.target.value } : row,
                      ),
                    )
                  }
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-destructive hover:text-destructive"
                onClick={() => setQuickPrompts((prev) => prev.filter((_, i) => i !== index))}
                aria-label="删除快捷指令"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setQuickPrompts((prev) => [...prev, { label: '', prompt: '' }])}
          >
            <Plus className="size-3.5" />
            添加快捷指令
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">功能开关</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1">
          {[
            {
              label: '开放注册',
              desc: '关闭后新用户无法注册，已注册用户仍可登录',
              checked: registrationOpen,
              onChange: setRegistrationOpen,
            },
            {
              label: '要求邮箱验证',
              desc: '开启后注册需要邮箱验证码（需先配置 SMTP；首个管理员账号初始化时无需验证码）',
              checked: requireEmailVerification,
              onChange: setRequireEmailVerification,
            },
            {
              label: '开放 AI 问答',
              desc: '关闭后前台 AI 问答功能不可用',
              checked: chatEnabled,
              onChange: setChatEnabled,
            },
            {
              label: '开放 AI 绘画',
              desc: '关闭后前台 AI 绘画功能不可用',
              checked: imageEnabled,
              onChange: setImageEnabled,
            },
            {
              label: '维护模式',
              desc: '开启后前台仅展示维护提示',
              checked: maintenanceMode,
              onChange: setMaintenanceMode,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between gap-3 border-b py-3 last:border-b-0"
            >
              <div>
                <p className="text-sm font-medium">{item.label}</p>
                <p className="text-xs text-muted-foreground">{item.desc}</p>
              </div>
              <Switch
                checked={item.checked}
                onCheckedChange={item.onChange}
                aria-label={item.label}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button disabled={save.isPending} onClick={handleSave}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          保存网站设置
        </Button>
      </div>
    </div>
  );
};

export default SitePage;
